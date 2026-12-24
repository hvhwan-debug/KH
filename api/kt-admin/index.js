// Chỉ ADMIN_EMAILS: quản lý ngân hàng đề, danh sách thí sinh, cài đặt bài kiểm tra, xem kết quả.
const { reply, guardConfigured, requireAjax, requireUserActive } = require("../_lib/http");
const { isAdmin, isOwner, validEmail, emailAllowed } = require("../_lib/config");
const quiz = require("../_lib/quiz");
const { modelName } = require("../_lib/devicename");
const store = require("../_lib/store");
const pwdlib = require("../_lib/pwd");
const crypto = require("crypto");
const { uidOf } = require("../_lib/session");
const { inviteManager } = require("../_lib/invite");
const permsLib = require("../_lib/perms");

// ---------- Tự chấm lại khi SỬA câu hỏi trong ngân hàng ----------
// Bài đã nộp lưu sẵn điểm + bản sao đề lúc nộp, nên trước đây sửa đáp án trong ngân hàng không làm các nơi đó đổi theo.
// Nay: sửa câu hỏi xong thì mọi bài ĐÃ NỘP có chứa câu đó được chấm lại ngay (điểm, %, đạt/chưa đạt, điểm tuân thủ,
// bản sao bài làm, dòng trong bảng chỉ số) -> kết quả, hồ sơ, trang xác thực, thống kê đều khớp đáp án mới.
// An toàn: bài nào đổi số phương án / đổi loại câu hỏi (không còn khớp thứ tự thí sinh đã thấy) hoặc có câu đã xoá thì KHÔNG đụng tới.
const REGRADE_BUDGET_MS = 25000; // quá thời gian này thì dừng và báo "chưa xong"
function gradingSig(q) { // phần của câu hỏi mà bản sao bài làm / điểm phụ thuộc vào
  if (!q) return "";
  return JSON.stringify([q.text, q.category || "", quiz.qType(q), q.options || [], q.correctIndex, q.correctIndexes || [], q.accepted || []]);
}
// Thứ tự phương án thí sinh đã thấy còn khớp với câu hỏi hiện tại không (cùng loại, cùng số phương án)
function structureOk(a, qid, q) {
  const t = quiz.qType(q);
  const i = (a.questionIds || []).indexOf(qid);
  const old = Array.isArray(a.paper) ? a.paper.find((x) => x && x.n === i + 1) : null;
  if (old && old.type && old.type !== t) return false;                  // đổi loại câu (vd. chọn 1 -> điền từ)
  if (t === "fill") return true;
  const n = (q.options || []).length, order = a.orders && a.orders[qid];
  if (Array.isArray(order)) return order.length === n && order.every((k) => Number.isInteger(k) && k >= 0 && k < n);
  return !(old && Array.isArray(old.options) && old.options.length !== n);
}
// Khi số phương án đã đổi: đối chiếu theo NỘI DUNG phương án thí sinh đã chọn (lấy từ bản sao bài làm) với câu hỏi hiện tại.
// Chỉ kết luận khi lựa chọn cũ vẫn còn nguyên văn trong câu hỏi mới; không thì trả null (giữ kết quả cũ của câu đó).
function textGrade(q, old) {
  const t = quiz.qType(q);
  if (!old || old.type !== t || t === "fill" || !Array.isArray(old.options)) return null;
  const chosenIdx = (old.chosenList && old.chosenList.length) ? old.chosenList : (old.chosen >= 0 ? [old.chosen] : []);
  const want = t === "multi" ? (q.correctIndexes || []).slice() : [q.correctIndex];
  const correctText = want.map((i) => q.options[i]).join("; ");
  if (!chosenIdx.length) return { state: "blank", ok: false, chosenText: null, correctText, want };
  const chosenTexts = chosenIdx.map((i) => old.options[i]);
  if (chosenTexts.some((x) => x == null)) return null;
  const nt = (q.options || []).map(quiz.normText);
  const idxs = chosenTexts.map((x) => nt.indexOf(quiz.normText(x)));
  if (idxs.some((i) => i < 0)) return null;
  const w = want.slice().sort((x, y) => x - y), c = idxs.slice().sort((x, y) => x - y);
  const ok = c.length === w.length && c.every((v, k) => v === w[k]);
  return { state: ok ? "correct" : "wrong", ok, chosenText: chosenTexts.join("; "), correctText, want };
}
// Chấm lại MỘT bài theo từng câu: câu còn hợp lệ -> chấm theo đáp án hiện tại; câu đã bị xoá / đổi cấu trúc mà không đối chiếu
// được -> GIỮ kết quả cũ trong bản sao bài làm. Trả null nếu không có gì để dựa vào (bài cũ không có bản sao).
function evalAttempt(a, byId, settings) {
  const qids = a.questionIds || [], oldPaper = Array.isArray(a.paper) ? a.paper : [];
  let correct = 0, wrongN = 0, frozen = 0, text = 0;
  const paper = [];
  for (let i = 0; i < qids.length; i++) {
    const qid = qids[i], q = byId[qid], old = oldPaper.find((x) => x && x.n === i + 1) || null;
    if (q && structureOk(a, qid, q)) {
      const g = quiz.gradeAnswer(q, a.answers && a.answers[qid], a.orders && a.orders[qid]);
      if (g.state === "correct") correct++; else if (g.state === "wrong") wrongN++;
      const e = quiz.buildPaper({ questionIds: [qid], answers: a.answers, orders: a.orders }, byId)[0];
      if (e) { e.n = i + 1; paper.push(e); }
      continue;
    }
    const t = q && old ? textGrade(q, old) : null;
    if (t) {
      text++;
      if (t.state === "correct") correct++; else if (t.state === "wrong") wrongN++;
      const wantTexts = t.want.map((k) => quiz.normText(q.options[k]));
      const correctList = (old.options || []).map((o, k) => (wantTexts.indexOf(quiz.normText(o)) >= 0 ? k : -1)).filter((k) => k >= 0);
      paper.push(Object.assign({}, old, { text: q.text, category: q.category || "", ok: t.ok, answerText: t.correctText, chosenText: t.chosenText, correct: correctList[0], correctList }));
      continue;
    }
    if (old) { frozen++; if (old.ok) correct++; else if (old.chosenText != null) wrongN++; paper.push(old); continue; }
    return null;
  }
  return { sc: quiz.summarize(correct, wrongN, qids.length, settings), paper, frozen, text };
}
// Lõi chấm lại dùng chung cho: tự chấm lại khi sửa câu hỏi, nút "Chấm lại bài có câu này", và "Chấm lại đề này".
// o: { want: Set mã câu (null = mọi câu), by, apply, auto }. apply=false chỉ tính thử, không ghi gì.
async function regradeCore(rows, byId, o) {
  const advice = require("../_lib/advice"), settingsOf = {}, started = Date.now(), patches = {}, changes = [];
  const st = { scanned: 0, examined: 0, changed: 0, up: 0, down: 0, unchanged: 0, paperUpdated: 0, skipped: 0, partial: 0, frozen: 0, textGraded: 0, incomplete: false };
  for (let i = 0; i < rows.length; i += 20) {
    if (Date.now() - started > REGRADE_BUDGET_MS) { st.incomplete = true; break; }
    const atts = await Promise.all(rows.slice(i, i + 20).map((r) => quiz.getAttempt(r.id).catch(() => null)));
    for (const a of atts) {
      if (!a || a.status !== "submitted") continue;
      st.scanned++;
      const qids = a.questionIds || [];
      if (o.want && !qids.some((id) => o.want.has(id))) continue;
      const per = a.period || "";
      const settings = settingsOf[per] || (settingsOf[per] = await quiz.getExamSettings(per));
      const ev = evalAttempt(a, byId, settings);
      if (!ev) { st.skipped++; continue; }
      st.examined++; st.frozen += ev.frozen; st.textGraded += ev.text; if (ev.frozen || ev.text) st.partial++;
      const sc = ev.sc;
      const same = a.score === sc.correct && a.pct === sc.pct && a.wrong === sc.wrongN && (a.compliancePoints == null ? null : a.compliancePoints) === (sc.compliance == null ? null : sc.compliance);
      const paperChanged = JSON.stringify(ev.paper) !== JSON.stringify(a.paper || []);
      if (same && !paperChanged) { st.unchanged++; continue; }
      if (!same) {
        st.changed++; if (sc.pct > a.pct) st.up++; else if (sc.pct < a.pct) st.down++;
        changes.push({ id: a.id, code: a.code, name: a.name || "", scoreBefore: a.score, scoreAfter: sc.correct, total: sc.total, pctBefore: a.pct, pctAfter: sc.pct,
          complianceBefore: a.compliancePoints == null ? null : a.compliancePoints, complianceAfter: sc.compliance, passedBefore: a.passed == null ? null : a.passed, passedAfter: sc.passed });
        if (o.apply) {
          (a.regrade = a.regrade || []).push({ at: Date.now(), by: o.by, auto: !!o.auto, scoreBefore: a.score, pctBefore: a.pct, complianceBefore: a.compliancePoints == null ? null : a.compliancePoints, passedBefore: a.passed == null ? null : a.passed });
          Object.assign(a, { score: sc.correct, total: sc.total, pct: sc.pct, passed: sc.passed, scoreOutOf10: sc.scoreOutOf10, compliancePoints: sc.compliance, wrong: sc.wrongN, blank: sc.blank, regradedAt: Date.now() });
          a.advice = advice.rulesAdvice(advice.facts(a, settings, null)); // điểm đã đổi nên lời khuyên cũ không còn đúng: dựng lại theo luật
          patches[a.id] = { score: sc.correct, total: sc.total, pct: sc.pct, passed: sc.passed, scoreOutOf10: sc.scoreOutOf10, compliancePoints: sc.compliance, wrong: sc.wrongN, blank: sc.blank, regradedAt: a.regradedAt };
        }
      } else st.paperUpdated++;
      if (o.apply) { a.paper = ev.paper; await quiz.putAttempt(a); }
    }
  }
  if (o.apply && Object.keys(patches).length) await quiz.patchIndex(patches);
  st.changes = changes;
  return st;
}
// Sửa câu hỏi -> chấm lại mọi bài ĐÃ NỘP có câu đó (mọi kỳ)
async function regradeAffected(qids, by) {
  const rows = (await quiz.getIndex()).filter((r) => r.status === "submitted");
  const byId = {}; (await quiz.getQuestions()).forEach((q) => { byId[q.id] = q; });
  const st = await regradeCore(rows, byId, { want: new Set(qids), by, apply: true, auto: true });
  delete st.changes;
  return st;
}

const handler = async function (context, req) {
  try {
    if (guardConfigured(context)) return;
    const u = await requireUserActive(context, req);
    if (!u) return;
    if (!isAdmin(u.email)) return reply(context, 403, { ok: false, error: "Bạn không có quyền quản trị." });
    await quiz.runMigrations(context.log);

    if (req.method === "GET") {
      const op = (req.query && req.query.op) || "";
      if (op === "questions") {
        await quiz.ensureBankPeriods();
        const st = await quiz.getSettings();
        return reply(context, 200, { ok: true, questions: await quiz.getQuestions(), banks: await quiz.getBanks(), currentPeriod: st.examPeriod, questionCount: st.questionCount, bothGiaDungCount: st.bothGiaDungCount });
      }
      // Danh sách ngân hàng kèm thống kê (số câu, theo độ khó, danh mục, thẻ) để dựng cấu trúc đề.
      if (op === "banks") {
        const [banks, qs] = await Promise.all([quiz.getBanks(), quiz.getQuestions()]);
        const stat = (b) => {
          const l = qs.filter((q) => quiz.bankOf(q) === b.id && quiz.usableQ(q));
          const cnt = (f) => l.reduce((m, q) => { const k = f(q); if (k) m[k] = (m[k] || 0) + 1; return m; }, {});
          const tags = {}; l.forEach((q) => (q.tags || []).forEach((t) => { tags[t] = (tags[t] || 0) + 1; }));
          return Object.assign({}, b, { total: qs.filter((q) => quiz.bankOf(q) === b.id).length, usable: l.length, byDifficulty: cnt((q) => q.difficulty), byCategory: cnt((q) => q.category), byTag: tags });
        };
        return reply(context, 200, { ok: true, banks: banks.map(stat) });
      }
      // Phân tích chất lượng câu hỏi của một đề thi: độ khó thực tế, độ phân biệt, phương án gây nhiễu.
      if (op === "itemAnalysis") {
        const examId = String((req.query && req.query.exam) || "");
        const latest = {};
        (await quiz.getIndex()).filter((r) => r.status === "submitted" && (r.period || "") === examId).forEach((r) => {
          const k = quiz.normCode(r.code); if (!latest[k] || (r.submittedAt || 0) > (latest[k].submittedAt || 0)) latest[k] = r; // mỗi người tính bài mới nhất
        });
        const rows = Object.values(latest).sort((a, b) => (b.submittedAt || 0) - (a.submittedAt || 0)).slice(0, 500);
        const atts = [];
        for (let i = 0; i < rows.length; i += 25) { // đọc từng nhóm nhỏ: bài làm có kèm ảnh nên khá nặng
          const chunk = await Promise.all(rows.slice(i, i + 25).map((r) => quiz.getAttempt(r.id).catch(() => null)));
          chunk.forEach((a) => { if (a && a.status === "submitted") atts.push({ questionIds: a.questionIds, answers: a.answers, orders: a.orders, startedAt: a.startedAt, secondsPerQuestion: a.secondsPerQuestion }); });
        }
        const byId = {}; (await quiz.getQuestions()).forEach((q) => { byId[q.id] = q; });
        const r = require("../_lib/itemstats").analyze(atts, byId);
        // Thời gian trả lời: tổng quan đề, theo mảng, theo vị trí câu, theo tốc độ, và từng câu hỏi
        let timing = null;
        try { timing = require("../_lib/timestats").analyze(atts, byId, (q, ans, order) => quiz.gradeAnswer(q, ans, order)); } catch (e) { timing = null; }
        // Theo dõi AI: bao nhiêu bài nhận lời khuyên do AI viết, bao nhiêu rơi về bản luật và vì sao
        const ai = {}; rows.forEach((x) => { const k = x.aiStatus || "unknown"; ai[k] = (ai[k] || 0) + 1; });
        return reply(context, 200, { ok: true, exam: examId, capped: rows.length >= 500, summary: r.summary, items: r.items, timing, ai });
      }
      // Dữ liệu HÀNH VI làm bài từng câu của từng người (để xuất Excel): thời gian mỗi câu, đúng/sai/hết giờ,
      // và (với bài làm sau khi trang thi ghi thêm) lần chọn đầu, số lần đổi đáp án, rời trang trong từng câu.
      if (op === "behavior") {
        const period = String((req.query && req.query.period) || "");
        const rows = (await quiz.getIndex()).filter((r) => r.status === "submitted" && (r.period || "") === period)
          .sort((a, b) => (a.submittedAt || 0) - (b.submittedAt || 0)).slice(0, 800);
        const byId = {}; (await quiz.getQuestions()).forEach((q) => { byId[q.id] = q; });
        const candBy = {}; (await quiz.getCandidates()).forEach((c) => { candBy[quiz.normCode(c.code)] = c; });
        const best = {}; rows.forEach((r) => { const k = quiz.normCode(r.code); if (quiz.betterResult(r, best[k])) best[k] = r; });
        const bestIds = new Set(Object.values(best).map((r) => r.id)), nth = {};
        const out = [];
        for (let i = 0; i < rows.length; i += 25) {
          const chunk = await Promise.all(rows.slice(i, i + 25).map((r) => quiz.getAttempt(r.id).catch(() => null)));
          chunk.forEach((a, j) => {
            if (!a || a.status !== "submitted") return;
            const r = rows[i + j], k = quiz.normCode(a.code), c = candBy[k] || {};
            nth[k] = (nth[k] || 0) + 1;
            const S = Math.max(10, a.secondsPerQuestion || 60);
            const paper = a.paper && a.paper.length ? a.paper : quiz.buildPaper(a, byId);
            const pm = {}; paper.forEach((p) => { pm[p.n] = p; });
            let prevT = a.startedAt || null;
            const qs = (a.questionIds || []).map((qid, idx) => {
              const ans = (a.answers || {})[qid] || null, p = pm[idx + 1] || {}, q = byId[qid] || {};
              const auto = !!(ans && ans.auto), at = ans ? ans.answeredAt || null : null;
              const shown = ans && ans.shownAt ? ans.shownAt : prevT;
              let ms = null;
              if (ans && !auto && at && shown) ms = Math.max(0, Math.min(S * 1000 + 3000, at - shown));
              if (at) prevT = at;
              const blank = !ans || auto || p.chosen === -1 || p.chosenText == null;
              return { pos: idx + 1, qid, cat: p.category || q.category || "", text: String(p.text || q.text || "").slice(0, 300), type: p.type || quiz.qType(q),
                state: auto ? "timeout" : blank ? "blank" : p.ok ? "ok" : "wrong", ok: !!p.ok,
                chosen: p.chosenText == null ? "" : String(p.chosenText).slice(0, 200), answer: p.answerText == null ? "" : String(p.answerText).slice(0, 200),
                shownAt: shown || null, answeredAt: at, sec: ms == null ? null : Math.round(ms / 100) / 10, beh: ans && ans.beh ? ans.beh : null };
            });
            out.push({ id: a.id, code: a.code, name: a.name || c.name || "", manager: c.manager || a.manager || "", title: c ? quiz.titleOf(c) : "",
              province: c.province || "", nth: nth[k], best: bestIds.has(a.id), startedAt: a.startedAt || null, submittedAt: a.submittedAt || null,
              limit: S, score: a.score, total: a.total, pct: a.pct, auto: !!a.auto, flags: a.flags || {}, device: a.device ? [a.device.type, a.device.os, a.device.browser].filter(Boolean).join(" · ").slice(0, 80) : "", devices: Array.isArray(a.devices) ? a.devices.length : (a.device ? 1 : 0), questions: qs });
          });
        }
        return reply(context, 200, { ok: true, period, attempts: out, capped: rows.length >= 800 });
      }
      // Kiểm tra AI của lời khuyên: chạy THẬT đường AI trên số liệu mẫu để biết vì sao lời khuyên có thể đang dùng bản dự phòng.
      // Chỉ trả về trạng thái (không lộ khóa hay tên nhà cung cấp).
      if (op === "aiCheck") {
        const adv = require("../_lib/advice"), env = process.env;
        const r = await adv.selfTest(15000);
        return reply(context, 200, { ok: true, status: r.status, ms: r.ms, timeoutMs: Math.max(1000, parseInt(env.ADVICE_TIMEOUT_MS, 10) || 7000),
          configured: { azure: !!(env.AZURE_OPENAI_ENDPOINT && env.AZURE_OPENAI_KEY && env.AZURE_OPENAI_DEPLOYMENT), groq: !!env.GROQ_API_KEY, mock: env.AI_MODE === "mock", off: env.ADVICE_AI === "off" } });
      }
      // Chẩn đoán cả nhóm cho một đề: hành vi làm bài, mảng yếu, chất lượng câu hỏi, nhóm quản lí, rồi đề xuất khắc phục.
      if (op === "cohortInsight") {
        const st = await quiz.getSettings();
        const reqP = String((req.query && req.query.period) || "");
        const period = reqP && quiz.validPeriod(reqP) ? reqP : st.examPeriod;
        const exSt = await quiz.getExamSettings(period);
        const r = await require("../_lib/behavior").forCohort(period, (await quiz.getCandidates()).filter((c) => quiz.inAudience(exSt, c)), { ai: req.query.ai !== "0" });
        return reply(context, 200, Object.assign({ ok: true }, r));
      }
      // Xem trước cấu trúc đề: mỗi quy tắc có bao nhiêu câu khả dụng, có thiếu không.
      // Xem trước đề SẼ PHÁT cho từng nhóm ngành, theo đúng logic tạo đề thật (quiz.planExam).
      // Nhận cài đặt đang nhập trên form (chưa lưu) để quản trị viên kiểm tra trước khi bấm Lưu.
      if (op === "previewPlan") {
        let draft = {}; try { draft = JSON.parse(String(req.query.exam || "{}")) || {}; } catch (e) { draft = {}; }
        const id = String(draft.id || "");
        const eff = Object.assign({}, await quiz.getExamSettings(id || (await quiz.getSettings()).examPeriod));
        ["questionCount", "bothGiaDungCount"].forEach((k) => { if (draft[k] !== undefined && draft[k] !== "") eff[k] = draft[k]; });
        if (draft.segmentPlans !== undefined) {
          const sp = draft.segmentPlans ? quiz.cleanSegmentPlans(draft.segmentPlans) : {};
          if (sp.error) return reply(context, 400, { ok: false, error: sp.error });
          eff.segmentPlans = Object.keys(sp).length ? sp : ((await quiz.getSettings()).segmentPlans || {});
        }
        if (draft.sharedUniform !== undefined) { eff.sharedUniform = !!draft.sharedUniform; if (eff.sharedUniform) eff.segmentPlans = {}; }
        if (draft.blueprint !== undefined) { const bp = quiz.cleanBlueprint(draft.blueprint); if (bp && bp.error) return reply(context, 400, { ok: false, error: bp.error }); eff.blueprint = bp; }
        const err = quiz.validateCounts({ questionCount: eff.questionCount, bothGiaDungCount: eff.bothGiaDungCount, blueprint: eff.blueprint }, 0);
        const all = await quiz.getQuestions();
        const hasBp = eff.blueprint && eff.blueprint.rules && eff.blueprint.rules.length, spx = eff.segmentPlans || {};
        // Xem trước đúng đề từng ô ngành × miền (mỗi miền chỉ rút câu của miền mình + câu dùng chung)
        const segs = hasBp ? [["*", "Mọi thí sinh"]] : eff.sharedUniform ? [["*", "Dùng chung (mọi nhân viên)"]] :
          [["both", "Bán cả 2 ngành"], ["may_loc", "Bán Máy lọc nước"], ["gia_dung", "Bán Gia dụng"]].flatMap(([seg, label]) => [[seg, label + " · Miền Bắc", "bac"], [seg, label + " · Miền Nam", "nam"]]);
        const plans = segs.map(([seg, label, rg]) => { const p = quiz.planExam(all, eff, seg, rg); return { segment: seg + (rg ? "_" + rg : ""), label, target: p.target, got: p.picked.length, short: p.short, pool: p.pool, mode: p.mode, source: p.source, parts: p.parts, error: p.error }; });
        return reply(context, 200, { ok: true, max: quiz.MAX_QUESTION_COUNT, invalid: err || "", plans });
      }
      if (op === "previewBlueprint") {
        let bp; try { bp = quiz.cleanBlueprint(JSON.parse(String(req.query.blueprint || "null"))); } catch (e) { bp = { error: "Cấu trúc đề không hợp lệ." }; }
        if (!bp) return reply(context, 200, { ok: true, report: [], total: 0 });
        if (bp.error) return reply(context, 400, { ok: false, error: bp.error });
        const r = quiz.buildFromBlueprint(await quiz.getQuestions(), bp);
        return reply(context, 200, { ok: true, report: r.report, total: r.picked.length, wanted: quiz.blueprintTotal(bp) });
      }
      if (op === "questionsBackup") {
        const bk = await quiz.getQuestionsBackup();
        return reply(context, 200, { ok: true, backup: bk && Array.isArray(bk.questions) ? { count: bk.questions.length, at: bk.at } : null });
      }
      if (op === "deleteAllPreview") {
        const bk = await quiz.getQuestionsBackup();
        return reply(context, 200, {
          ok: true, count: (await quiz.getQuestions()).filter((q) => typeof req.query.period !== "string" || (q.period || "") === req.query.period).length, inProgress: await quiz.countInProgress(),
          backup: bk && Array.isArray(bk.questions) ? { count: bk.questions.length, at: bk.at } : null
        });
      }
      if (op === "viewers") {
        const cands = await quiz.getCandidates();
        const viewers = (await quiz.getViewers()).map((v) => Object.assign({}, v, { perms: permsLib.permsOf(v), legacyPerms: !v.perms, employees: cands.filter((c) => quiz.inScope(v, c)).length }));
        const managers = Array.from(new Set(cands.map((c) => String(c.manager || "").trim()).filter(Boolean))).sort();
        return reply(context, 200, { ok: true, viewers, managers, permKeys: permsLib.KEYS, permLabels: permsLib.LABELS, presets: permsLib.PRESETS });
      }
      // Danh sách gọn cho màn "Gán nhân viên làm đề": chỉ các trường cần để tìm/lọc, không đọc lịch sử đăng nhập
      // nên trả về nhanh hơn nhiều so với op=candidates (dùng khi mở đề mà danh sách đầy đủ chưa tải xong).
      if (op === "people") {
        return reply(context, 200, { ok: true, people: (await quiz.getCandidates()).map((c) => ({ code: c.code, name: c.name || "", title: quiz.titleOf(c), manager: c.manager || "", segment: c.segment || "", province: c.province || "", left: c.left || false })) });
      }
      if (op === "candidates") {
        const LL = {}; // lần đăng nhập gần nhất + tổng số lượt của từng người (lịch sử đăng nhập)
        (await require("../_lib/loginlog").read()).forEach((v) => { const k = String(v.code || "").toUpperCase(), o = LL[k] || (LL[k] = { at: 0, method: "", page: "", n: 0 }); o.n += v.n || 1; if (v.at > o.at) { o.at = v.at; o.method = v.method; o.page = v.page; } });
        const TBM = {}; // ngày sinh khai qua tài khoản thử nghiệm (cùng mã NV) nằm trong kt/testaccounts.json: bổ sung khi hồ sơ chính còn trống
        (await quiz.getTestAccounts()).forEach((t) => { if (t && t.birthDate) TBM[quiz.normCode(t.code)] = t.birthDate; });
        return reply(context, 200, { ok: true, candidates: (await quiz.getCandidates()).map((c) => { const o = Object.assign({}, c); delete o.audit; if (!o.birthDate && TBM[quiz.normCode(c.code)]) o.birthDate = TBM[quiz.normCode(c.code)]; o.lastLogin = LL[String(c.code || "").toUpperCase()] || null; o.title = quiz.titleOf(c); const prob = require("../_lib/probation"); o.joinDate = prob.joinDateOf(c.code, c.joinDate); o.probation = prob.probationOf(c.code, undefined, o.joinDate); return o; }) });
      }
      if (op === "driveStatus") return reply(context, 200, Object.assign({ ok: true }, await require("../_lib/gdrive").status()));
      if (op === "testAccounts") return reply(context, 200, { ok: true, accounts: await quiz.getTestAccounts() });
      if (op === "hrAnalytics") { // phân tích nhân lực (giai đoạn 3): chỉ số tổng hợp, không có tên / mã / email
        const H = require("../_lib/hranalytics"), rq = req.query || {}, per = typeof rq.period === "string" ? rq.period.slice(0, 40) : undefined;
        const a = H.analyze(await H.gather({ period: per }));
        return reply(context, 200, { ok: true, analysis: a, summary: H.aiSummary(a) });
      }
      if (op === "hrCompetency") { // hồ sơ năng lực toàn hệ thống (mọi bài kiểm tra, số bán, KAI, học liệu, kho tri thức); lưu tạm 20 phút
        const rq = req.query || {};
        return reply(context, 200, Object.assign({ ok: true }, await require("../_lib/hrcompetency").build({ refresh: rq.refresh === "1" })));
      }
      if (op === "trainPlanGet") { // kế hoạch đào tạo tháng đã lưu + danh sách các tháng đã có
        const TP = require("../_lib/trainplan"), rq = req.query || {};
        const plan = await TP.get(rq.month); if (plan && plan.history) plan.history = plan.history.map((h) => ({ at: h.at, by: h.by, status: h.status, approvalStatus: h.approvalStatus, count: h.count }));
        return reply(context, 200, { ok: true, plan, months: await TP.list(), framework: await TP.getFramework(), suggested: TP.SUGGESTED, formats: TP.FORMATS, statuses: TP.STATUSES, biz: await TP.getBiz(rq.month), sales: await TP.salesContext(String(rq.month || "").slice(0, 7)) });
      }
      if (op === "trainFrameworkPropose") { // đề xuất khung năng lực SMART từ dữ liệu hệ thống; KHÔNG ghi vào khung
        const rq = req.query || {}, r = await require("../_lib/trainframe").propose({ month: String(rq.month || ""), months: rq.months, horizon: rq.horizon }); return reply(context, r.ok ? 200 : 400, r);
      }
      if (op === "trainPlanHistory") { const rq = req.query || {}; return reply(context, 200, { ok: true, history: await require("../_lib/trainplan").history(rq.month) }); }
      if (op === "trainPlanRestore") { const rq = req.query || {}, r = await require("../_lib/trainplan").restore(rq.month, rq.at); return reply(context, r.ok ? 200 : 404, r); }
      if (op === "trainFlowEffect") { const rq = req.query || {}; return reply(context, 200, await require("../_lib/trainstat").effectiveness(String(rq.month || ""))); }
      if (op === "trainFlowStatus") { // bảng theo dõi luồng đào tạo của tháng (chương trình, người nhận, đã mời / đăng ký, câu hỏi, khảo sát)
        const rq = req.query || {}; return reply(context, 200, Object.assign({ ok: true }, await require("../_lib/trainflow").status(String(rq.month || ""))));
      }
      if (op === "trainPlanAnalysis") { // khoảng cách năng lực theo vị trí (luật minh bạch, không dùng AI)
        const TP = require("../_lib/trainplan"), rq = req.query || {}, m = typeof rq.month === "string" ? rq.month.slice(0, 7) : "";
        if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(m)) return reply(context, 400, { ok: false, error: "Tháng không hợp lệ." });
        const HC = require("../_lib/hrcompetency"), amap = await HC.getAreaMap(), fw = await TP.getFramework(), months = [3, 6, 12].indexOf(Number(rq.months)) >= 0 ? Number(rq.months) : 0;
        const aud = typeof rq.aud === "string" && rq.aud ? rq.aud.split(",").filter((k) => TP.SHORT[k]) : null;
        let hard = {}; try { hard = (await require("../_lib/trainstat").hardQuestions({ budgetMs: 6000 })).byAudience; } catch (e) { hard = {}; }
        return reply(context, 200, { ok: true, analysis: TP.analyse(await HC.build({ refresh: rq.refresh === "1", months }), m, { biz: await TP.getBiz(m), sales: await TP.salesContext(m), areaMap: amap, framework: fw, audiences: aud, hard, months }), framework: fw, suggested: TP.SUGGESTED, areas: HC.AREA_NAME });
      }
      if (op === "hrDims") { // nhận định theo từng người / quản lí / tỉnh / ngành (luật minh bạch), chỉ quản trị viên
        const rq = req.query || {}, per = typeof rq.period === "string" ? rq.period.slice(0, 40) : undefined;
        return reply(context, 200, Object.assign({ ok: true }, await require("../_lib/hrdims").build({ period: per })));
      }
      if (op === "hrDiscovery") { const D = require("../_lib/hrdiscovery"); return reply(context, 200, { ok: true, report: D.build(await D.load()) }); } // rà soát dữ liệu nhân sự: chỉ số tổng hợp, quản trị viên xem
      if (op === "pcIncome") { // ước tính thu nhập PC theo chính sách (chỉ quản trị viên, chỉ chức danh PC)
        const rq = req.query || {};
        const r = await require("../_lib/pcincome").build(String(rq.code || "").slice(0, 40), { month: String(rq.month || "").slice(0, 7) });
        return reply(context, r.ok ? 200 : 404, r);
      }
      if (op === "maillog") return reply(context, 200, Object.assign({ ok: true }, await require("../_lib/maillog").list(String(req.query.month || "").slice(0, 6), String(req.query.q || "").slice(0, 80))));
      if (op === "mailbody") { const mb = await require("../_lib/maillog").body(String(req.query.id || "").slice(0, 40)); return reply(context, mb ? 200 : 404, mb ? Object.assign({ ok: true }, mb) : { ok: false, error: "Không tìm thấy nội dung thư (thư gửi trước khi có sổ ghi, hoặc chưa lưu được)." }); }
      if (op === "notifications") { // chuông thông báo: việc nhân viên gửi lên (thắc mắc điểm, yêu cầu điều chỉnh thông tin, xác nhận điểm mới)
        const FL = { name: "họ tên", email: "email", manager: "quản lí", title: "chức danh", segment: "nhóm ngành", phone: "số điện thoại", province: "tỉnh/thành", region: "miền" };
        let items = []; try { items = await require("../_lib/scoreconfirm").notifications(); } catch (e) { items = []; }
        let reqs = []; try { reqs = (await require("../_lib/changereq").getAll()).filter((r) => r.status === "pending"); } catch (e) { reqs = []; }
        reqs.forEach((r) => items.push({ kind: "request", act: true, id: "req:" + r.id, at: r.at || 0, code: r.code,
          title: (r.name || r.code) + " (" + r.code + ") yêu cầu điều chỉnh thông tin",
          detail: Object.keys(r.changes || {}).map((k) => FL[k] || k).join(", ") + (r.note ? (Object.keys(r.changes || {}).length ? " · " : "") + String(r.note).slice(0, 160) : "") }));
        let faceApps = []; try { faceApps = (await require("../_lib/faceapply").getAll()).filter((r) => r.status === "pending"); } catch (e) { faceApps = []; }
        faceApps.forEach((r) => items.push({ kind: "faceApply", act: true, id: "fa:" + r.id, at: r.at || 0, code: r.code,
          title: (r.name || r.email) + (r.source === "login" ? " gửi thông tin đăng ký (không đăng nhập được, chờ duyệt)" : " đăng ký bằng khuôn mặt (nhân viên mới, chờ duyệt)"),
          detail: [r.title, r.phone, r.email, "chương trình: " + r.programTitle].filter(Boolean).join(" · ") }));
        // Đăng ký / huỷ đăng ký chương trình (nhân viên tự làm bên ngoài, không cần duyệt nhưng vẫn nên hiện để quản trị viên biết)
        try { items = items.concat(await require("../_lib/programs").notifications()); } catch (e) { /* bỏ qua nếu lỗi */ }
        // Việc AI chạy ngầm (soạn outline, thiết kế slide): đang chạy, xong, thất bại
        try { items = items.concat(await require("../_lib/aijobs").notifications()); } catch (e) { /* bỏ qua nếu lỗi */ }
        // Bài kiểm tra mới tạo (7 ngày) và người vừa nộp bài (3 ngày, 30 lượt mới nhất): chỉ để biết
        try {
          const exams = await quiz.getExams(), names = {}, now = Date.now();
          exams.forEach((e) => { names[e.id] = String(e.title || e.id); if ((e.createdAt || 0) > now - 7 * 864e5) items.push({ kind: "exNew", act: false, id: "exnew:" + e.id, at: e.createdAt, title: "Bài kiểm tra mới: " + names[e.id], examId: e.id }); });
          (await quiz.getIndex()).filter((r) => (r.submittedAt || 0) > now - 3 * 864e5).sort((a, b) => b.submittedAt - a.submittedAt).slice(0, 30)
            .forEach((r) => items.push({ kind: "exDone", act: false, id: "exdone:" + r.id, at: r.submittedAt, code: r.code, examId: r.period || "",
              title: (r.name || r.code) + " đã hoàn thành bài kiểm tra", detail: r.score != null && r.total ? r.score + "/" + r.total + " câu · " + r.pct + "%" : "", sub: names[r.period] || r.period || "" }));
        } catch (e) { /* bỏ qua nếu lỗi */ }
        items.sort((a, b) => (b.act - a.act) || (b.at - a.at));
        return reply(context, 200, { ok: true, items: items.slice(0, 60), actionable: items.filter((i) => i.act).length });
      }
      if (op === "changeRequests") return reply(context, 200, { ok: true, requests: (await require("../_lib/changereq").getAll()).filter((r) => r.status === "pending") });
      // Đơn đăng ký chương trình bằng khuôn mặt của nhân viên MỚI (chưa có trong hệ thống), chờ duyệt — xem api/program-facejoin op "applyNew"
      if (op === "faceApplications") {
      const existing = {}; (await quiz.getCandidates()).forEach((c) => { existing[quiz.normCode(c.code)] = { name: c.name || "", email: c.email || "" }; });
      return reply(context, 200, { ok: true, applications: (await require("../_lib/faceapply").getAll()).filter((r) => r.status === "pending")
        .map((r) => ({ id: r.id, at: r.at, programId: r.programId, programTitle: r.programTitle, name: r.name, email: r.email, phone: r.phone, title: r.title, code: r.code, photo: r.photo,
        source: r.source, manager: r.manager, segment: r.segment, province: r.province, region: r.region, birthDate: r.birthDate,
        // Mã đã có hồ sơ: cho quản trị viên thấy để đối chiếu trước khi duyệt
        existing: existing[quiz.normCode(r.code || "")] || null })) });
      }
      if (op === "notifyData") {
        // Dữ liệu cho màn Gửi thông báo: thí sinh thuộc đối tượng của đề, đã làm / chưa làm, số điện thoại, liên kết kết quả
        const id = String((req.query && req.query.exam) || "").trim();
        const base = await quiz.getSettings();
        if (!id || !(await quiz.examKnown(id, base))) return reply(context, 404, { ok: false, error: "Không tìm thấy đề thi." });
        const exSt = await quiz.getExamSettings(id);
        const cands = await quiz.getCandidates();
        const latest = {};
        (await quiz.getIndex()).filter((a) => a.status === "submitted" && (a.period || "") === exSt.examPeriod).forEach((a) => { const k = quiz.normCode(a.code); if (quiz.betterResult(a, latest[k])) latest[k] = a; });
        const { normPhone } = require("../_lib/phone");
        const recipients = cands.map((c) => {
          const r = latest[quiz.normCode(c.code)];
          return { code: c.code, name: c.name || "", email: c.email || "", phone: normPhone(c.phone), manager: c.manager || "", eligible: quiz.inAudience(exSt, c), status: r ? "done" : "none",
            result: r ? { score: r.score, total: r.total, pct: r.pct, verify: quiz.verifyToken(r.id) } : null };
        });
        return reply(context, 200, { ok: true, exam: { id, title: exSt.examTitle || id, openAt: exSt.openAt || 0, closeAt: exSt.closeAt || 0 }, recipients });
      }
      if (op === "settings") return reply(context, 200, { ok: true, settings: await quiz.getSettings(), isOwner: isOwner(u.email) });

      // Danh sách sinh nhật hôm nay, hiện ở banner trang quản trị (chỉ xem, không gửi email ở đây).
      if (op === "birthdaysToday") return reply(context, 200, { ok: true, people: await require("../_lib/birthday").today() });

      // Ảnh đại diện (rõ nhất theo kỹ thuật, từ ảnh xác thực làm bài) — chỉ dành cho OWNER_EMAILS, hẹp hơn admin thường.
      if (op === "profilePhoto") {
        if (!isOwner(u.email)) return reply(context, 403, { ok: false, error: "Bạn không có quyền xem ảnh đại diện." });
        const code = String(b.code || "").trim();
        if (!code) return reply(context, 400, { ok: false, error: "Thiếu mã nhân viên." });
        const r = await require("../_lib/profilephoto").bestPhotoFor(code);
        return reply(context, 200, { ok: true, photo: r ? r.photo : null, at: r ? r.at : 0, period: r ? r.period : "" });
      }
      // Ảnh thu nhỏ hàng loạt cho danh sách theo dõi (ô tròn đại diện): cùng quyền với profilePhoto (OWNER_EMAILS), mỗi ảnh hiển thị đều ghi sổ truy cập.
      if (op === "profilePhotos") {
        if (!isOwner(u.email)) return reply(context, 403, { ok: false, error: "Bạn không có quyền xem ảnh đại diện." });
        const codes = (Array.isArray(b.codes) ? b.codes : []).map((c) => String(c || "").trim().slice(0, 50)).filter(Boolean).slice(0, 40);
        const got = await require("../_lib/profilephoto").thumbsFor(codes), thumbs = {}, logs = [];
        Object.keys(got).forEach((c) => { thumbs[c] = got[c].img; logs.push({ kind: "photo", role: "admin", attempt: got[c].attempt, by: u.email, byName: u.name, via: "Danh sách theo dõi (ảnh thu nhỏ)" }); });
        await require("../_lib/accesslog").writeMany(req, logs);
        return reply(context, 200, { ok: true, thumbs });
      }
      if (op === "securityAlerts") { // cảnh báo có người cố xem lại bài của người khác (mới nhất trước)
        const sa = require("../_lib/securityalert");
        return reply(context, 200, { ok: true, alerts: (await sa.list()).slice().reverse() });
      }
      if (op === "faceRejections") {
        const list = (await require("../_lib/facecheck").getRejections()).slice().reverse();
        return reply(context, 200, { ok: true, rejections: list });
      }
      if (op === "exams") return reply(context, 200, { ok: true, exams: await quiz.listExamsSummary(), currentPeriod: (await quiz.getSettings()).examPeriod, maxQuestions: quiz.MAX_QUESTION_COUNT });
      // Tra cứu bài kiểm tra trên MỌI đề: theo tên, mã NV, email, số điện thoại hoặc mã minh chứng KT-…; kèm số lượt đã xem
      if (op === "lookup") {
        const raw = String((req.query && req.query.q) || "").trim().slice(0, 80);
        const norm = (x) => String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();
        const q = norm(raw), qd = raw.replace(/\D/g, "");
        const candBy = {}; (await quiz.getCandidates()).forEach((c) => { candBy[quiz.normCode(c.code)] = c; });
        const titles = {}; (await quiz.getExams()).forEach((e) => { titles[e.id] = String(e.examTitle || e.title || e.id); });
        const views = {}; (await require("../_lib/accesslog").read()).forEach((v) => { const k = v.id; if (!k) return; const o = views[k] || (views[k] = { score: 0, paper: 0, photo: 0, last: 0 }); o[v.kind] = (o[v.kind] || 0) + (v.n || 1); o.last = Math.max(o.last, v.at); });
        const all = await quiz.getIndex();
        const hit = all.filter((r) => {
          if (!raw) return true;
          const c = candBy[quiz.normCode(r.code)] || {};
          const hay = norm([r.name, r.code, r.email, r.manager, r.proof || quiz.proofCode(r.id), c.phone, titles[r.period] || r.period].join(" "));
          return hay.indexOf(q) >= 0 || (qd.length >= 6 && String(c.phone || "").replace(/\D/g, "").indexOf(qd) >= 0);
        }).sort((a, b) => (b.submittedAt || b.startedAt || 0) - (a.submittedAt || a.startedAt || 0));
        const rows = hit.slice(0, 200).map((r) => ({ id: r.id, code: r.code, name: r.name, manager: r.manager || "", period: r.period || "", examTitle: titles[r.period] || r.period || "",
          status: r.status, score: r.score, total: r.total, pct: r.pct, compliancePoints: r.compliancePoints, submittedAt: r.submittedAt, startedAt: r.startedAt, practice: !!r.practice,
          proof: r.proof || quiz.proofCode(r.id), flags: r.flags || null, faceId: r.faceId ? { s: r.faceId.s, d: r.faceId.d } : null, views: views[r.id] || null }));
        return reply(context, 200, { ok: true, q: raw, total: hit.length, rows });
      }
      // Nhật ký xem điểm / xem lại đề. id = chỉ một bài làm; không có id = các lượt gần nhất (lọc theo loại, vai trò, từ khoá)
      // Nhật ký lỗi & lần vào không được của thí sinh (lọc theo nơi xảy ra, loại, từ khoá)
      if (op === "entrylog") {
        const area = String(req.query.area || ""), kind = String(req.query.kind || "");
        const norm = (x) => String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").toLowerCase();
        const q = norm(String(req.query.q || "").trim().slice(0, 80));
        let list = (await require("../_lib/entrylog").read()).slice().reverse();
        const since = Date.now() - 24 * 3600 * 1000, last24 = list.filter((x) => x.at >= since).reduce((a, x) => a + (x.n || 1), 0);
        if (area) list = list.filter((v) => v.area === area);
        if (kind) list = list.filter((v) => v.kind === kind);
        if (q) list = list.filter((v) => norm([v.code, v.email, v.msg, v.detail, v.ip, v.dev, v.exam].join(" ")).indexOf(q) >= 0);
        return reply(context, 200, { ok: true, total: list.length, last24, items: list.slice(0, 400) });
      }
      if (op === "logins") {
        // Lịch sử đăng nhập: từng lượt + tổng hợp theo nhân viên (cách đăng nhập hay dùng, lần gần nhất)
        const norm = (x) => String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").toLowerCase();
        const q = norm(String(req.query.q || "").trim().slice(0, 80)), method = String(req.query.method || ""), page = String(req.query.page || "");
        const days = Math.max(0, Math.min(365, parseInt(req.query.days, 10) || 0)), from = days ? Date.now() - days * 86400e3 : 0;
        let list = (await require("../_lib/loginlog").read()).slice().reverse();
        if (from) list = list.filter((v) => v.at >= from);
        if (method) list = list.filter((v) => v.method === method);
        if (page) list = list.filter((v) => v.page === page);
        if (q) list = list.filter((v) => norm([v.code, v.name, v.manager, v.ip, v.dev, v.exam].join(" ")).indexOf(q) >= 0);
        const people = {}, stat = { face: 0, manual: 0, manual_face: 0 };
        list.forEach((v) => {
          const n = v.n || 1; stat[v.method] = (stat[v.method] || 0) + n;
          const o = people[v.code] || (people[v.code] = { code: v.code, name: v.name, manager: v.manager, test: v.test, last: 0, lastMethod: "", lastPage: "", lastDev: "", face: 0, manual: 0, manual_face: 0, total: 0 });
          o[v.method] = (o[v.method] || 0) + n; o.total += n;
          if (v.at > o.last) { o.last = v.at; o.lastMethod = v.method; o.lastPage = v.page; o.lastDev = v.dev; if (v.name) o.name = v.name; }
        });
        const titles = {}; (await quiz.getExams()).forEach((e) => { titles[e.id] = e.title || e.id; });
        const ppl = Object.values(people).sort((a, b) => b.last - a.last);
        return reply(context, 200, { ok: true, total: list.length, stat, people: ppl.slice(0, 1000), peopleTotal: ppl.length, items: list.slice(0, 500), titles });
      }
      if (op === "loginphoto") { // ảnh khuôn mặt thu nhỏ của một lượt đăng nhập; mỗi lần xem được ghi nhật ký truy cập
        // quản trị viên xem được; mỗi lần xem đều ghi sổ truy cập bên dưới
        const id = String(req.query.id || ""), d = await require("../_lib/loginphoto").get(id);
        if (!d) return reply(context, 404, { ok: false, error: "Ảnh không còn (đã quá thời hạn lưu) hoặc chưa được lưu." });
        await require("../_lib/accesslog").write(req, { kind: "photo", role: "admin", attempt: { id: "login:" + id }, by: u.email, byName: u.name, via: "Lịch sử đăng nhập", note: "xem ảnh đăng nhập" });
        return reply(context, 200, { ok: true, photo: d, days: require("../_lib/loginphoto").days() });
      }
      if (op === "activity") { // nhật ký thao tác trên Học liệu / Tra cứu sản phẩm, gộp theo người
        const norm = (x) => String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").toLowerCase();
        const q = norm(String(req.query.q || "").trim().slice(0, 80)), page = String(req.query.page || ""), action = String(req.query.action || "");
        const days = Math.max(0, Math.min(365, parseInt(req.query.days, 10) || 0)), from = days ? Date.now() - days * 86400e3 : 0;
        let list = (await require("../_lib/activity").read()).slice().reverse();
        if (from) list = list.filter((v) => v.at >= from);
        if (page) list = list.filter((v) => v.page === page);
        if (action) list = list.filter((v) => v.action === action);
        if (q) list = list.filter((v) => norm([v.code, v.name, v.target, v.detail, v.ip, v.dev].join(" ")).indexOf(q) >= 0);
        const anon = list.filter((v) => !v.code).reduce((n, v) => n + (v.n || 1), 0);
        return reply(context, 200, { ok: true, total: list.length, anon, items: list.slice(0, 600) });
      }
      if (op === "access") {
        const id = String((req.query && req.query.id) || ""), kind = String(req.query.kind || ""), role = String(req.query.role || "");
        const norm = (x) => String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").toLowerCase();
        const q = norm(String(req.query.q || "").trim().slice(0, 80));
        let list = (await require("../_lib/accesslog").read()).slice().reverse();
        if (id) list = list.filter((v) => v.id === id);
        if (kind) list = list.filter((v) => v.kind === kind);
        if (role) list = list.filter((v) => v.role === role);
        if (q) list = list.filter((v) => norm([v.name, v.code, v.by, v.byName, v.ip, v.via, v.note].join(" ")).indexOf(q) >= 0);
        return reply(context, 200, { ok: true, total: list.length, items: list.slice(0, id ? 500 : 300) });
      }
      if (op === "results") {
        const st = await quiz.getSettings();
        const all = await quiz.getIndex();
        const periods = Array.from(new Set(all.map((r) => r.period || "(chưa gắn kỳ)"))).sort().reverse();
        const wantPeriod = (req.query && req.query.period) || "";
        const candBy = {}; (await quiz.getCandidates()).forEach((c) => { candBy[quiz.normCode(c.code)] = c; });
        const list = all.filter((r) => !wantPeriod || (r.period || "(chưa gắn kỳ)") === wantPeriod)
          .sort((a, b) => (b.submittedAt || 0) - (a.submittedAt || 0))
          .map((r) => { const c = candBy[quiz.normCode(r.code)]; return Object.assign({}, r, { passed: quiz.passState(r.pct, st), title: c ? quiz.titleOf(c) : "", segment: c ? quiz.normSegment(c.segment) : (r.segment || ""), verify: r.status === "submitted" ? quiz.verifyToken(r.id) : "", probation: require("../_lib/probation").probationOf(r.code, r.submittedAt || Date.now(), c && c.joinDate) }); }); // passed: luôn theo cài đặt hiện tại (null = bài không có ngưỡng); title: chức danh hiện tại của nhân viên
        return reply(context, 200, { ok: true, results: list, periods, currentPeriod: st.examPeriod });
      }
      if (op === "benchList") return reply(context, 200, Object.assign({ ok: true }, await require("../_lib/benchlib").list())); // thư viện benchmark ngành
      if (op === "person360") { // nhận định đa chiều cho một nhân sự (theo luật, có so sánh đồng nghiệp / đội / xu hướng / bán hàng)
        const r = await require("../_lib/person360").analyze(String(req.query.code || "").slice(0, 60), { refresh: req.query.refresh === "1" });
        return reply(context, r.ok ? 200 : 404, r);
      }
      if (op === "personHistory") {
        // Lịch sử thay đổi của MỘT nhân sự: bản ghi riêng theo người (mới) + dòng audit cũ trên hồ sơ (trước khi có tính năng này)
        const code = String(req.query.code || "").trim().slice(0, 60);
        if (!code) return reply(context, 400, { ok: false, error: "Thiếu mã nhân viên." });
        const items = await require("../_lib/personlog").read(code, 500);
        const c = (await quiz.getCandidates()).find((x) => quiz.normCode(x.code) === quiz.normCode(code));
        const first = items.length ? items[items.length - 1].at : Infinity;
        const legacy = ((c && c.audit) || []).filter((x) => x && (x.at || 0) < first - 2000).slice().reverse();
        return reply(context, 200, { ok: true, code, items, legacy });
      }
      if (op === "audit") {
        // Nhật ký thao tác theo ngày (giờ Việt Nam). Chỉ quản trị viên xem được; không có thao tác xoá.
        const al = require("../_lib/auditlog");
        const day = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.day || "")) ? String(req.query.day) : al.vnDay(Date.now());
        const r = await al.readDay(day, 3000);
        return reply(context, 200, { ok: true, day, items: r.items, total: r.total });
      }
      // Tình trạng làm bài của từng thí sinh trong một đề: Đã làm / Đang làm / Chưa làm (đúng đối tượng của đề)
      if (op === "progress") {
        const st = await quiz.getSettings();
        const reqP = String((req.query && req.query.period) || "");
        const period = reqP && quiz.validPeriod(reqP) ? reqP : st.examPeriod;
        const exSt = await quiz.getExamSettings(period);
        // Hết giờ mà thí sinh đã thoát trang: hệ thống tự thu bài để không treo ở "Đang làm"
        let swept = 0; try { swept = await require("../_lib/finalize").sweepOverdue(context, { period }); } catch (e) { (context.log.warn || context.log)("progress sweep", e && e.message); }
        const cands = (await quiz.getCandidates()).filter((c) => quiz.inAudience(exSt, c));
        const idx = (await quiz.getIndex()).filter((r) => r.status === "submitted" && (r.period || "") === period);
        const best = {}, tries = {};
        idx.forEach((r) => { const k = quiz.normCode(r.code); tries[k] = (tries[k] || 0) + 1; if (quiz.betterResult(r, best[k])) best[k] = r; });
        const now = Date.now();
        const list = await Promise.all(cands.map(async (c) => {
          const k = quiz.normCode(c.code), b = best[k];
          // CHỈ ĐỌC: không dùng activeForPeriod (hàm đó huỷ bài dở của đề khác) — chỉ xem, không thay đổi gì
          let act = null; try { act = await quiz.getActive(c.code); } catch (e) { act = null; }
          if (act && ((act.period || "") !== period || act.status !== "in_progress")) act = null;
          const o = { code: c.code, name: c.name || "", manager: c.manager || "", phone: c.phone || "", province: c.province || "", region: quiz.normRegion(c.region) };
          if (b) o.done = { score: b.score, total: b.total, pct: b.pct, submittedAt: b.submittedAt, id: b.id, tries: tries[k], auto: !!b.auto };
          if (act) {
            const t = Object.assign({}, act); quiz.syncAttempt(t, now);
            const total = (t.questionIds || []).length, at = Math.min(t.cursor || 0, total);
            o.doing = { answered: at, total, startedAt: t.startedAt, finished: at >= total, endsAt: Math.round(require("../_lib/finalize").deadlineOf(act)) };
          }
          o.status = o.doing ? "doing" : o.done ? "done" : "none";
          return o;
        }));
        const count = { done: 0, doing: 0, none: 0 }; list.forEach((x) => { count[x.status]++; });
        return reply(context, 200, { ok: true, period, title: exSt.examTitle || period, list, count, total: list.length, serverNow: now, swept });
      }
      if (op === "dashboard") {
        // Tổng quan để đánh giá một kỳ: hoàn thành, phân bố điểm, điểm tuân thủ, theo quản lí / nhóm ngành,
        // ai chưa làm, cảnh báo gian lận, câu hỏi sai nhiều nhất, so sánh với kỳ trước.
        const st = await quiz.getSettings();
        const all = (await quiz.getIndex()).filter((r) => r.status === "submitted");
        let cands = await quiz.getCandidates();
        const reqP = String((req.query && req.query.period) || "");
        const period = reqP && quiz.validPeriod(reqP) ? reqP : st.examPeriod; // nhận cả mã đề tự đặt (vd thi-thu), không chỉ YYYY-MM
        const exSt = await quiz.getExamSettings(period);
        const allCands = cands;
        cands = cands.filter((c) => quiz.inAudience(exSt, c)); // "chưa làm" chỉ tính trên đúng đối tượng của đề
        const periods = Array.from(new Set(all.map((r) => r.period).filter(Boolean).concat([st.examPeriod]))).sort();
        const untagged = all.filter((r) => !r.period).length;
        const latestOf = (p) => { const m = {}; all.filter((r) => (r.period || "") === p).forEach((r) => { const k = quiz.normCode(r.code); if (quiz.betterResult(r, m[k])) m[k] = r; }); return m; }; // mỗi người: lần điểm cao nhất
        const cur = latestOf(period);
        // Chỉ tính những bài làm của người HIỆN vẫn thuộc đúng đối tượng đề này (cands đã lọc theo inAudience).
        // Nếu không lọc, người đã bị xoá hoặc đổi chức danh/quản lí sau khi nộp bài vẫn bị tính vào "đã nộp", khiến
        // tổng có thể vượt quá số thí sinh hiện có (vd 62/61 = 102%), vô lý.
        const curCodes = new Set(cands.map((c) => quiz.normCode(c.code)));
        const rows = Object.values(cur).filter((r) => curCodes.has(quiz.normCode(r.code)));
        const candBy = {}; allCands.forEach((c) => { candBy[quiz.normCode(c.code)] = c; });
        const segOf = (code) => { const c = candBy[quiz.normCode(code)]; return c ? quiz.normSegment(c.segment) : ""; };
        const pcts = rows.map((r) => r.pct || 0).sort((a, b) => a - b);
        const avg = (a) => a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length * 10) / 10 : null;
        const median = pcts.length ? (pcts.length % 2 ? pcts[(pcts.length - 1) / 2] : (pcts[pcts.length / 2 - 1] + pcts[pcts.length / 2]) / 2) : null;
        const lo = st.complianceLowMin * 10, mid = st.complianceMidMin * 10, hi = st.complianceHighMin * 10;
        const bands = [
          { key: "lt", label: "Dưới " + st.complianceLowMin + " điểm", pts: 0, n: 0 },
          { key: "low", label: st.complianceLowMin + " – dưới " + st.complianceMidMin, pts: 10, n: 0 },
          { key: "mid", label: st.complianceMidMin + " – dưới " + st.complianceHighMin, pts: 15, n: 0 },
          { key: "hi", label: "Từ " + st.complianceHighMin + " điểm", pts: 20, n: 0 }
        ];
        rows.forEach((r) => { const p = r.pct || 0; bands[p >= hi ? 3 : p >= mid ? 2 : p >= lo ? 1 : 0].n++; });
        const group = (keyOf, nameOf) => {
          const g = {};
          const get = (k) => (g[k] = g[k] || { name: nameOf(k), total: 0, done: 0, pcts: [], weak: 0 });
          cands.forEach((c) => { get(keyOf(c)).total++; });
          rows.forEach((r) => { const c = candBy[quiz.normCode(r.code)] || { manager: r.manager, segment: "" }; const x = get(keyOf(c)); x.done++; x.pcts.push(r.pct || 0); if ((r.pct || 0) < lo) x.weak++; if (!candBy[quiz.normCode(r.code)]) x.total++; });
          return Object.values(g).map((x) => ({ name: x.name, total: x.total, done: x.done, avgPct: avg(x.pcts), weak: x.weak })).sort((a, b) => b.total - a.total);
        };
        const SEGN = { both: "Cả hai ngành", gia_dung: "Gia dụng", may_loc: "Máy lọc nước" };
        const byManager = group((c) => (c.manager || "").trim() || "(chưa có quản lí)", (k) => k);
        const bySegment = group((c) => quiz.normSegment(c.segment) || "both", (k) => SEGN[k] || k);
        const notDone = cands.filter((c) => !cur[quiz.normCode(c.code)]).map((c) => ({ code: c.code, name: c.name || "", manager: c.manager || "" }));
        const durs = rows.map((r) => r.durationSec).filter((d) => d > 0);
        const flags = {
          blur: rows.filter((r) => r.flags && r.flags.blur).length, shot: rows.filter((r) => r.flags && r.flags.shot).length,
          devChanged: rows.filter((r) => r.device && r.device.changed).length, locDenied: rows.filter((r) => r.device && !r.device.loc && r.device.locErr === "denied").length,
          moved: rows.filter((r) => r.device && r.device.movedKm > 2).length, noDevice: rows.filter((r) => !r.device).length,
          faceUnverified: rows.filter((r) => r.face && r.face !== "ok").length
        };
        const MONTH = /^\d{4}-\d{2}$/; // so sánh "kỳ trước" chỉ có nghĩa giữa các kỳ theo tháng, không so đề mã tự đặt với kỳ tháng
        const prevP = MONTH.test(period) ? periods.filter((p) => MONTH.test(p) && p < period).pop() || "" : "";
        let prev = null;
        if (prevP) { const pr = Object.values(latestOf(prevP)); prev = { period: prevP, submitted: pr.length, avgPct: avg(pr.map((r) => r.pct || 0)), weak: pr.filter((r) => (r.pct || 0) < lo).length }; }
        // Câu hỏi sai nhiều nhất: đọc bản sao bài làm (tối đa 400 bài gần nhất của kỳ)
        const qs = {}, cs = {};
        const sample = rows.slice().sort((a, b) => (b.submittedAt || 0) - (a.submittedAt || 0)).slice(0, 400);
        const atts = await Promise.all(sample.map((r) => quiz.getAttempt(r.id).catch(() => null)));
        atts.forEach((a) => { if (!a || !Array.isArray(a.paper)) return; a.paper.forEach((q) => {
          const k = q.text; const x = (qs[k] = qs[k] || { text: q.text, answer: q.answerText || (q.options || [])[q.correct] || "", n: 0, wrong: 0, blank: 0 });
          x.n++; if (q.chosen < 0) x.blank++; else if (!q.ok) x.wrong++;
          const ck = (q.category || "").trim() || "Kiến thức chung", cx = (cs[ck] = cs[ck] || { name: ck, n: 0, miss: 0 });
          cx.n++; if (!q.ok) cx.miss++; }); });
        // Mảng kiến thức cả nhóm làm yếu nhất (tỉ lệ sai + bỏ trống), chỉ xét mảng đủ số lượt để đáng tin
        const weakCats = Object.values(cs).filter((c) => c.n >= 5 && c.miss > 0).map((c) => Object.assign(c, { rate: Math.round(c.miss / c.n * 100) })).sort((a, b) => b.rate - a.rate || b.n - a.n).slice(0, 6);
        const topWrong = Object.values(qs).filter((x) => x.n >= Math.min(3, rows.length)).map((x) => Object.assign(x, { rate: Math.round((x.wrong + x.blank) / x.n * 100) }))
          .filter((x) => x.rate > 0).sort((a, b) => b.rate - a.rate || b.n - a.n).slice(0, 8);
        return reply(context, 200, { ok: true, period, currentPeriod: st.examPeriod, periods, untagged,
          candidates: cands.length, submitted: rows.length, avgPct: avg(pcts), medianPct: median, minPct: pcts[0] == null ? null : pcts[0], maxPct: pcts.length ? pcts[pcts.length - 1] : null,
          avgDurationSec: durs.length ? Math.round(durs.reduce((a, b) => a + b, 0) / durs.length) : null,
          passEnabled: !!st.passEnabled, passed: st.passEnabled ? rows.filter((r) => quiz.passState(r.pct, st) === true).length : null,
          complianceEnabled: !!st.complianceEnabled, lowPct: st.complianceLowMin * 10, bands, byManager, bySegment, notDone: notDone.slice(0, 1000), notDoneCount: notDone.length, flags, prev, topWrong, weakCats, papersRead: atts.filter(Boolean).length });
      }
      if (op === "result") {
        const a = await quiz.getAttempt(String(req.query.id || ""));
        if (!a) return reply(context, 404, { ok: false, error: "Không tìm thấy." });
        await require("../_lib/accesslog").write(req, { kind: "paper", role: "admin", attempt: a, by: u.email, byName: u.name, via: "Trang quản trị" });
        const allQ = await quiz.getQuestions();
        const byId = {}; allQ.forEach((q) => { byId[q.id] = q; });
        const detail = a.questionIds.map((qid) => {
          const q = byId[qid] || { text: "(câu hỏi đã bị xoá)", options: [] };
          const ans = a.answers[qid];
          const order = a.orders[qid] || (q.options || []).map((_, i) => i);
          const type = quiz.qType(q), g = byId[qid] ? quiz.gradeAnswer(q, ans, a.orders[qid]) : null;
          const chosenIndex = type === "single" && ans && ans.answerIndex >= 0 ? order[ans.answerIndex] : -1;
          return { text: q.text, type, options: q.options || [], correctIndex: q.correctIndex, correctIndexes: q.correctIndexes || [], accepted: q.accepted || [],
            chosenIndex, chosenIndexes: g ? g.chosenOrig : [], chosenText: g ? g.chosenText : "", answerText: g ? g.correctText : "", ok: g ? g.ok : false,
            answered: g ? g.state !== "blank" : !!ans };
        });
        if (Array.isArray(a.devices)) a.devices = a.devices.map((d) => Object.assign({}, d, { model: modelName(d.model, d.screen) || d.model }));
        // Các lần làm khác của cùng người trong cùng đề: tóm tắt + tỉ lệ đúng theo từng danh mục để so sánh tiến bộ
        let attempts = [];
        try {
          const subs = quiz.submittedOf(await quiz.getIndex(), a.code, a.period || "");
          if (subs.length > 1) {
            let best = null; subs.forEach((r) => { if (quiz.betterResult(r, best)) best = r; });
            for (let i = 0; i < subs.length; i++) {
              const r = subs[i], full = r.id === a.id ? a : await quiz.getAttempt(r.id).catch(() => null), cats = {};
              if (full && Array.isArray(full.questionIds)) full.questionIds.forEach((qid) => {
                const q = byId[qid]; if (!q) return;
                const c = String(q.category || "Khác").trim() || "Khác", g = quiz.gradeAnswer(q, full.answers[qid], (full.orders || {})[qid]);
                const x = cats[c] = cats[c] || { n: 0, ok: 0 }; x.n++; if (g.ok) x.ok++;
              });
              attempts.push({ id: r.id, n: i + 1, score: r.score, total: r.total, pct: r.pct, wrong: r.wrong, blank: r.blank, submittedAt: r.submittedAt,
                durationSec: r.durationSec != null ? r.durationSec : (r.startedAt ? Math.round(((r.submittedAt || 0) - r.startedAt) / 1000) : null),
                blur: (r.flags && r.flags.blur) || 0, shot: (r.flags && r.flags.shot) || 0, official: !!best && best.id === r.id, current: r.id === a.id, cats });
            }
          }
        } catch (e) { attempts = []; }
        return reply(context, 200, { ok: true, attempt: a, detail, attempts });
      }
      return reply(context, 400, { ok: false, error: "Thiếu tham số op." });
    }

    if (!requireAjax(context, req)) return;
    const b = req.body || {};
    const op = b.op || "";

    if (op === "saveQuestion") {
      const list = await quiz.getQuestions();
      const q = b.question || {};
      if (q.image && !quiz.validImageUrl(String(q.image).trim())) return reply(context, 400, { ok: false, error: "Link hình phải bắt đầu bằng https:// và không chứa khoảng trắng." });
      const nq = quiz.normalizeQuestionInput(q);
      if (nq.error) return reply(context, 400, { ok: false, error: nq.error });
      const base = Object.assign({ category: String(q.category || "").slice(0, 100) }, nq.fields);
      // Kỳ của câu hỏi: lấy theo yêu cầu; câu mới không nêu kỳ thì vào kỳ hiện tại
      const per = quiz.validPeriod(q.period) && typeof q.period === "string" ? q.period : undefined;
      let editedId = "", gradingChanged = false;
      if (q.id) {
        const i = list.findIndex((x) => x.id === q.id);
        if (i < 0) return reply(context, 404, { ok: false, error: "Không tìm thấy câu hỏi." });
        const prev = Object.assign({}, list[i]);
        const sigBefore = gradingSig(list[i]);
        if (nq.fields.type !== "multi") delete prev.correctIndexes;   // đổi loại: bỏ dữ liệu của loại cũ
        if (nq.fields.type !== "fill") delete prev.accepted;
        list[i] = Object.assign({}, prev, base, { active: q.active !== false }, quiz.cleanQuestionMeta(q, list[i]), per !== undefined ? { period: per } : {});
        editedId = q.id; gradingChanged = sigBefore !== gradingSig(list[i]);
      } else {
        list.push(Object.assign({ id: quiz.genId(), active: true, period: per !== undefined ? per : (await quiz.getSettings()).examPeriod }, base, quiz.cleanQuestionMeta(q)));
      }
      await quiz.saveQuestions(list);
      // Sửa đáp án / nội dung câu đã có: chấm lại ngay các bài đã nộp có câu này để mọi nơi đổi theo
      let regrade = null;
      if (editedId && gradingChanged) {
        try { regrade = await regradeAffected([editedId], u.email); }
        catch (e) { context.log.error("regradeAffected", e && e.message); regrade = { failed: true }; }
      }
      return reply(context, 200, { ok: true, questions: list, regrade });
    }

    if (op === "inviteTest") {
      // Gửi THỬ email mời của một đề tới một địa chỉ bất kỳ (chỉ quản trị viên): đúng nội dung thật, tiêu đề có [Gửi thử]
      const id = String(b.examId || ""), to = String(b.to || "").trim().toLowerCase();
      if (!id) return reply(context, 400, { ok: false, error: "Thiếu mã đề." });
      if (!/^[^\s@<>,;]+@[^\s@<>,;]+\.[a-z]{2,}$/i.test(to) || to.length > 120) return reply(context, 400, { ok: false, error: "Địa chỉ email không hợp lệ." });
      if (!require("../_lib/config").mailConfigured()) return reply(context, 200, { ok: false, error: "Chưa cấu hình gửi email (SMTP) trên máy chủ." });
      const d = b.draft && typeof b.draft === "object" ? { inviteNote: String(b.draft.inviteNote || "").slice(0, 1000), inviteClosing: String(b.draft.inviteClosing || "").slice(0, 300), description: String(b.draft.description || "").slice(0, 500) } : null;
      const p = await require("../_lib/examnotify").preview(id, d);
      const M = require("../_lib/mail");
      const ok = await M.send({ fromName: M.KT_NAME, to, subject: "[Gửi thử] " + p.subject, html: p.html, text: p.text || "" });
      if (ok === false) return reply(context, 200, { ok: false, error: "Máy chủ chưa gửi được email (SMTP)." });
      return reply(context, 200, { ok: true, to, subject: "[Gửi thử] " + p.subject, sampleName: p.sampleName });
    }
    if (op === "invitePreview") {
      const id = String(b.examId || "");
      if (!id) return reply(context, 400, { ok: false, error: "Thiếu mã đề." });
      const d = b.draft && typeof b.draft === "object" ? { inviteNote: String(b.draft.inviteNote || "").slice(0, 1000), inviteClosing: String(b.draft.inviteClosing || "").slice(0, 300), description: String(b.draft.description || "").slice(0, 500) } : null;
      return reply(context, 200, await require("../_lib/examnotify").preview(id, d));
    }
    if (op === "genQuestions") {
      const r = await require("../_lib/examai").generateDraft(b.topic, b.count, b.category, (await quiz.getQuestions()).map((q) => q.text), b.doc && typeof b.doc === "object" ? b.doc : null);
      return reply(context, 200, r);
    }

    if (op === "addQuestions") {
      const incoming = Array.isArray(b.questions) ? b.questions : [];
      const list = await quiz.getQuestions();
      const per = typeof b.period === "string" && quiz.validPeriod(b.period) ? b.period : (await quiz.getSettings()).examPeriod;
      // Chống nhập trùng (lỡ bấm nhập 2 lần, mở 2 tab...): bỏ qua câu có nội dung giống hệt câu đã có trong CÙNG kỳ này,
      // kể cả trùng ngay trong chính danh sách đang nhập.
      const seen = new Set(list.filter((q) => (q.period || "") === per).map((q) => quiz.normText(q.text)));
      let added = 0, skipped = 0, dup = 0;
      incoming.forEach((q) => {
        const nq = quiz.normalizeQuestionInput(q);
        if (nq.error) { skipped++; return; }
        const key = quiz.normText(nq.fields.text);
        if (seen.has(key)) { dup++; return; }
        seen.add(key);
        list.push(Object.assign({ id: quiz.genId(), category: String(q.category || "").trim().slice(0, 100), active: true, period: per }, nq.fields,
          quiz.cleanQuestionMeta(Object.assign({}, q, b.bankId !== undefined && q.bankId === undefined ? { bankId: b.bankId } : {}))));
        added++;
      });
      await quiz.saveQuestions(list);
      return reply(context, 200, { ok: true, questions: list, added, skipped, dup });
    }

    if (op === "deleteQuestion") {
      let list = await quiz.getQuestions();
      list = list.filter((x) => x.id !== b.id);
      await quiz.saveQuestions(list);
      return reply(context, 200, { ok: true, questions: list });
    }

    // Loại NHANH một người khỏi một đề cụ thể, tự nhận biết đề đang ở chế độ nào để xử lý đúng cách:
    // - "Tất cả nhân viên" (chưa có danh sách) -> tự chuyển sang "Tất cả trừ một số người" với đúng người này.
    // - "Tất cả trừ một số người" -> thêm người này vào danh sách loại trừ.
    // - "Chỉ những nhân viên được chọn" -> bỏ người này khỏi danh sách được chọn.
    if (op === "removeFromExam") {
      const id = String(b.examId || "").trim(), code = quiz.normCode(b.code);
      if (!id || !code) return reply(context, 400, { ok: false, error: "Thiếu mã đề hoặc mã nhân viên." });
      const exams = await quiz.getExams();
      const ex = exams.find((e) => e.id === id);
      if (!ex) return reply(context, 400, { ok: false, error: "Không tìm thấy đề." });
      const mode = quiz.asgModeOf(ex);
      let codes = Array.isArray(ex.codes) ? ex.codes.map(quiz.normCode).filter(Boolean) : [];
      if (mode === "all") { ex.asgMode = "exclude"; ex.codesExclude = true; codes = [code]; }
      else if (mode === "exclude") { ex.asgMode = "exclude"; if (codes.indexOf(code) < 0) codes.push(code); }
      else { ex.asgMode = "pick"; ex.codesExclude = false; codes = codes.filter((c) => c !== code); } // rỗng sau khi lọc = KHÔNG AI được thi, không phải mọi người
      ex.codes = codes;
      await quiz.saveExams(exams);
      return reply(context, 200, { ok: true, exam: ex });
    }

    // Xoá hàng loạt toàn bộ câu hỏi của MỘT danh mục trong MỘT kỳ — dùng để dọn câu nhập trùng/sai danh mục.
    if (op === "deleteQuestionsByCategory") {
      const period = typeof b.period === "string" ? b.period : "";
      const category = String(b.category || "").trim();
      if (!category) return reply(context, 400, { ok: false, error: "Thiếu danh mục cần xoá." });
      let list = await quiz.getQuestions();
      const before = list.length;
      list = list.filter((q) => !((q.period || "") === period && (q.category || "") === category));
      const deleted = before - list.length;
      await quiz.saveQuestions(list);
      return reply(context, 200, { ok: true, questions: list, deleted });
    }

    // Xoá TẤT CẢ câu hỏi: bắt buộc xác nhận bằng cụm chữ + số lượng đang thấy; tự sao lưu trước khi xoá.
    if (op === "deleteAllQuestions") {
      // Theo kỳ: chỉ xoá câu hỏi của kỳ được chọn (period); các kỳ khác giữ nguyên
      const all = await quiz.getQuestions();
      const byP = typeof b.period === "string" && quiz.validPeriod(b.period);
      const list = byP ? all.filter((q) => (q.period || "") === b.period) : all;
      if (b.confirm !== "XOA TAT CA") return reply(context, 400, { ok: false, error: "Chưa xác nhận đúng cụm 'XOA TAT CA'." });
      if (!list.length) return reply(context, 400, { ok: false, error: "Ngân hàng đề " + (byP ? "của kỳ này " : "") + "đang trống." });
      if (b.expected !== list.length) return reply(context, 409, { ok: false, error: "Danh sách câu hỏi vừa thay đổi (" + list.length + " câu). Hãy tải lại trang rồi thử lại." });
      await quiz.backupQuestions(list);
      const kept = byP ? all.filter((q) => (q.period || "") !== b.period) : [];
      await quiz.saveQuestions(kept);
      return reply(context, 200, { ok: true, deleted: list.length, questions: kept, backup: { count: list.length, at: Date.now() } });
    }

    // Sao chép đề từ kỳ này sang kỳ khác (tạo câu mới, bỏ qua câu trùng nội dung đã có ở kỳ đích)
    // Đổi tên một danh mục cho TẤT CẢ câu hỏi của một kỳ đang dùng đúng tên cũ - dùng khi câu hỏi nhập vào
    // có tên danh mục khác với tên "phân bổ riêng" của đề đang cấu hình (gõ sai/khác cách đặt tên).
    // Gắn nhãn miền hàng loạt: thêm tag "Miền Bắc"/"Miền Nam" cho mọi câu (mọi kỳ/đề) thuộc các danh mục đã chọn
    // mà CHƯA thuộc miền nào. dryRun = chỉ đếm để xem trước. Sao lưu ngân hàng đề trước khi ghi (khôi phục được).
    if (op === "tagRegion") {
      const rg = quiz.normRegion(b.region);
      if (!rg) return reply(context, 400, { ok: false, error: "Chọn miền: Miền Bắc hoặc Miền Nam." });
      const label = quiz.REGION_LABEL[rg];
      const nc = (c) => String(c || "").normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();
      const cats = (Array.isArray(b.categories) ? b.categories : []).map(nc).filter(Boolean);
      if (!cats.length) return reply(context, 400, { ok: false, error: "Chọn ít nhất một danh mục." });
      const list = await quiz.getQuestions();
      const before = JSON.parse(JSON.stringify(list)); // bản gốc để sao lưu
      const byCat = {}; let changed = 0;
      const isRgTag = (t) => quiz.questionRegion({ tags: [t] }) === rg;
      list.forEach((q) => {
        if (cats.indexOf(nc(q.category)) < 0) return;
        if (b.remove) { // gỡ nhãn (hoàn tác)
          if (!(q.tags || []).some(isRgTag)) return;
          byCat[q.category] = (byCat[q.category] || 0) + 1; changed++;
          if (!b.dryRun) q.tags = q.tags.filter((t) => !isRgTag(t));
          return;
        }
        if (quiz.questionRegion(q)) return; // câu đã thuộc một miền: giữ nguyên
        byCat[q.category] = (byCat[q.category] || 0) + 1; changed++;
        if (!b.dryRun) q.tags = (Array.isArray(q.tags) ? q.tags : []).concat([label]).slice(-12);
      });
      if (b.dryRun || !changed) return reply(context, 200, { ok: true, dryRun: true, changed, byCat, label });
      await quiz.backupQuestions(before);
      await quiz.saveQuestions(list);
      return reply(context, 200, { ok: true, changed, byCat, label, questions: list });
    }

    if (op === "renameCategory") {
      const per = typeof b.period === "string" ? b.period : "";
      const from = String(b.from || "").trim(), to = String(b.to || "").trim();
      if (!from || !to) return reply(context, 400, { ok: false, error: "Thiếu tên danh mục cũ hoặc mới." });
      if (from === to) return reply(context, 400, { ok: false, error: "Tên mới trùng với tên cũ." });
      const list = await quiz.getQuestions();
      let changed = 0;
      list.forEach((q) => { if ((q.period || "") === per && (q.category || "") === from) { q.category = to; changed++; } });
      if (!changed) return reply(context, 404, { ok: false, error: "Không có câu hỏi nào của kỳ này đang dùng danh mục \"" + from + "\"." });
      await quiz.saveQuestions(list);
      return reply(context, 200, { ok: true, changed, questions: list });
    }

    if (op === "copyQuestions") {
      const from = String(b.from == null ? "" : b.from), to = String(b.to || "");
      // Kỳ đích chấp nhận mọi mã đề hợp lệ (chữ/số/gạch ngang hoặc dạng năm-tháng), không chỉ riêng dạng năm-tháng.
      if (!quiz.validPeriod(from) || !to || !quiz.validPeriod(to) || from === to) return reply(context, 400, { ok: false, error: "Chọn kỳ nguồn và kỳ đích hợp lệ (khác nhau)." });
      // category (tuỳ chọn): chỉ chép câu thuộc ĐÚNG danh mục này; để trống = chép toàn bộ danh mục như cũ.
      const cat = b.category !== undefined ? String(b.category || "").trim() : null;
      const list = await quiz.getQuestions();
      const norm = (t) => String(t || "").trim().toLowerCase().replace(/\s+/g, " ");
      const normCat = (t) => String(t || "").trim().toLowerCase();
      const have = new Set(list.filter((q) => (q.period || "") === to).map((q) => norm(q.text)));
      let added = 0, skipped = 0;
      list.filter((q) => (q.period || "") === from && (cat === null || cat === "" ? true : normCat(q.category) === normCat(cat))).forEach((q) => {
        if (have.has(norm(q.text))) { skipped++; return; }
        list.push({ id: quiz.genId(), text: q.text, options: (q.options || []).slice(), correctIndex: q.correctIndex, category: q.category || "", active: q.active !== false, period: to, copiedFrom: q.id, type: q.type, correctIndexes: q.correctIndexes, accepted: q.accepted, bankId: q.bankId, difficulty: q.difficulty || "", tags: (q.tags || []).slice(), explanation: q.explanation || "" });
        have.add(norm(q.text)); added++;
      });
      await quiz.saveQuestions(list);
      return reply(context, 200, { ok: true, added, skipped, questions: list });
    }
    // Chuyển toàn bộ câu hỏi của một kỳ (thường là "chưa gắn kỳ") sang kỳ khác
    if (op === "moveQuestions") {
      const from = String(b.from == null ? "" : b.from), to = String(b.to || "");
      if (!quiz.validPeriod(from) || !/^\d{4}-\d{2}$/.test(to) || from === to) return reply(context, 400, { ok: false, error: "Chọn kỳ nguồn và kỳ đích hợp lệ (khác nhau)." });
      const list = await quiz.getQuestions(); let moved = 0;
      list.forEach((q) => { if ((q.period || "") === from) { q.period = to; moved++; } });
      await quiz.saveQuestions(list);
      return reply(context, 200, { ok: true, moved, questions: list });
    }

    // Khôi phục từ bản sao lưu gần nhất: chỉ thêm lại câu chưa có (không ghi đè câu hiện tại).
    if (op === "restoreQuestions") {
      const bk = await quiz.getQuestionsBackup();
      if (!bk || !Array.isArray(bk.questions) || !bk.questions.length) return reply(context, 404, { ok: false, error: "Không có bản sao lưu để khôi phục." });
      const list = await quiz.getQuestions();
      const have = new Set(list.map((q) => q.id));
      let restored = 0;
      bk.questions.forEach((q) => { if (!have.has(q.id)) { list.push(q); restored++; } });
      await quiz.saveQuestions(list);
      return reply(context, 200, { ok: true, restored, questions: list });
    }

    // Chấm lại toàn bộ bài đã nộp của một đề theo ngân hàng câu hỏi HIỆN TẠI (dùng sau khi sửa đáp án đúng bị gắn sai).
    // apply=false: chỉ xem trước (không ghi gì). Bài có câu đã bị xoá khỏi ngân hàng sẽ được bỏ qua để không bị hạ điểm oan.
    if (op === "regrade") {
      const examId = String(b.exam == null ? "" : b.exam);
      const apply = b.apply === true;
      const rows = (await quiz.getIndex()).filter((r) => r.status === "submitted" && (r.period || "") === examId).slice(0, 1000);
      if (!rows.length) return reply(context, 400, { ok: false, error: "Đề này chưa có bài nộp nào để chấm lại." });
      const byId = {}; (await quiz.getQuestions()).forEach((q) => { byId[q.id] = q; });
      const st = await regradeCore(rows, byId, { want: null, by: u.email, apply, auto: false });
      return reply(context, 200, { ok: true, apply, exam: examId, examined: st.examined, skipped: st.skipped, unchanged: st.unchanged, changed: st.changed, paperUpdated: st.paperUpdated,
        partial: st.partial, frozen: st.frozen, textGraded: st.textGraded, incomplete: st.incomplete,
        up: st.up, down: st.down, changes: st.changes.slice(0, 100), truncated: st.changes.length > 100 });
    }

    // Chấm lại ngay các bài đã nộp có MỘT câu hỏi (dùng khi câu đã được sửa từ trước, hoặc lần tự chấm lại trước bị bỏ sót)
    if (op === "regradeQuestion") {
      const id = String(b.id || "");
      if (!(await quiz.getQuestions()).some((x) => x.id === id)) return reply(context, 404, { ok: false, error: "Không tìm thấy câu hỏi." });
      let regrade;
      try { regrade = await regradeAffected([id], u.email); } catch (e) { context.log.error("regradeQuestion", e && e.message); return reply(context, 500, { ok: false, error: "Không chấm lại được, vui lòng thử lại." }); }
      return reply(context, 200, { ok: true, regrade });
    }

    // Ẩn / hiện nhanh một câu hỏi (câu ẩn không được rút vào đề mới; bài đã làm vẫn giữ nguyên)
    if (op === "setQuestionActive") {
      const list = await quiz.getQuestions();
      const q = list.find((x) => x.id === b.id);
      if (!q) return reply(context, 404, { ok: false, error: "Không tìm thấy câu hỏi." });
      q.active = !!b.active;
      await quiz.saveQuestions(list);
      return reply(context, 200, { ok: true, id: q.id, active: q.active });
    }

    // ---------- Ngân hàng câu hỏi ----------
    if (op === "saveBank") {
      const name = String(b.name || "").trim().slice(0, 100);
      if (!name) return reply(context, 400, { ok: false, error: "Nhập tên ngân hàng câu hỏi." });
      const banks = (await quiz.getBanks()).filter((x) => x.id !== quiz.DEFAULT_BANK);
      const description = String(b.description || "").trim().slice(0, 300);
      if (b.id) {
        const i = banks.findIndex((x) => x.id === b.id);
        if (i < 0) return reply(context, 404, { ok: false, error: "Không tìm thấy ngân hàng." });
        banks[i] = Object.assign({}, banks[i], { name, description });
      } else {
        let id = quiz.slugify(name), n = 2;
        while (id === quiz.DEFAULT_BANK || banks.some((x) => x.id === id)) id = quiz.slugify(name) + "-" + n++;
        banks.push({ id, name, description, createdAt: Date.now() });
      }
      await quiz.saveBanks(banks);
      return reply(context, 200, { ok: true, banks: await quiz.getBanks() });
    }
    if (op === "deleteBank") {
      const id = String(b.id || "");
      if (!id || id === quiz.DEFAULT_BANK) return reply(context, 400, { ok: false, error: "Không thể xoá ngân hàng chung." });
      const qs = await quiz.getQuestions();
      const used = qs.filter((q) => quiz.bankOf(q) === id).length;
      if (used && b.moveTo !== quiz.DEFAULT_BANK) return reply(context, 409, { ok: false, error: "Ngân hàng còn " + used + " câu hỏi. Chọn chuyển các câu về Ngân hàng chung rồi xoá.", used });
      qs.forEach((q) => { if (quiz.bankOf(q) === id) q.bankId = quiz.DEFAULT_BANK; });
      if (used) await quiz.saveQuestions(qs);
      await quiz.saveBanks((await quiz.getBanks()).filter((x) => x.id !== id));
      return reply(context, 200, { ok: true, moved: used, banks: await quiz.getBanks() });
    }
    // Chuyển nhiều câu hỏi sang một ngân hàng khác
    if (op === "moveToBank") {
      const to = String(b.to || ""), ids = new Set(Array.isArray(b.ids) ? b.ids : []);
      const banks = await quiz.getBanks();
      if (!banks.some((x) => x.id === to)) return reply(context, 400, { ok: false, error: "Ngân hàng đích không tồn tại." });
      const qs = await quiz.getQuestions(); let moved = 0;
      qs.forEach((q) => { if (ids.has(q.id)) { q.bankId = to; moved++; } });
      await quiz.saveQuestions(qs);
      return reply(context, 200, { ok: true, moved, questions: qs });
    }

    // Tài khoản quản lí (chỉ xem kết quả + chỉnh thông tin nhân viên của mình, không xoá được gì)
    if (op === "saveViewer") {
      const email = quiz.normEmail(b.email);
      if (!validEmail(email)) return reply(context, 400, { ok: false, error: "Email quản lí không hợp lệ." });
      if (!emailAllowed(email)) return reply(context, 400, { ok: false, error: "Email này chưa được phép dùng ứng dụng (kiểm tra ALLOWED_EMAILS / tên miền cho phép), quản lí sẽ không đăng nhập được." });
      const raw = Array.isArray(b.scopes) ? b.scopes : String(b.scopes || "").split(/[;\n]/);
      const seen = new Set(); const scopes = [];
      raw.forEach((x) => { const t = String(x || "").trim().slice(0, 100); const k = quiz.normPerson(t); if (t && !seen.has(k)) { seen.add(k); scopes.push(t); } });
      if (!scopes.length) return reply(context, 400, { ok: false, error: "Nhập ít nhất một tên quản lí (đúng như cột 'Quản lí' trong danh sách thí sinh)." });
      const list = await quiz.getViewers();
      const name = String(b.name || "").trim().slice(0, 100);
      const k = list.findIndex((v) => quiz.normEmail(v.email) === email);
      // Quyền chi tiết: nhận từ b.perms (chỉ các khoá hợp lệ). Không gửi = giữ nguyên quyền cũ; người mới mặc định theo mẫu "Quản lí".
      // Không có quyền xem ảnh thí sinh trong danh mục này: ảnh chỉ quản trị viên xem được.
      const perms = b.perms && typeof b.perms === "object" ? permsLib.clean(b.perms) : (k >= 0 ? list[k].perms : Object.assign({}, permsLib.PRESETS.manager));
      const entry = { email, name, scopes, addedAt: k >= 0 ? list[k].addedAt : Date.now(), addedBy: k >= 0 ? list[k].addedBy : u.email, permsAt: Date.now(), permsBy: u.email };
      if (perms) entry.perms = perms;
      if (k >= 0) list[k] = entry; else list.push(entry);
      await quiz.saveViewers(list);
      const cands = await quiz.getCandidates();
      // Cấp quyền lần đầu: tạo tài khoản (nếu chưa có) và gửi email kèm liên kết cho quản lí
      let invite = null;
      if (k < 0) { try { invite = await inviteManager(email, name); } catch (e) { invite = { mailed: false, reason: "Không tạo/gửi được lời mời: " + String((e && e.message) || e).slice(0, 120) }; } }
      return reply(context, 200, { ok: true, viewer: Object.assign({}, entry, { perms: permsLib.permsOf(entry), employees: cands.filter((c) => quiz.inScope(entry, c)).length }), created: k < 0, invite });
    }

    // Gửi lại email kèm liên kết đặt mật khẩu cho một quản lí đã được cấp quyền
    if (op === "sendViewerInvite") {
      const email = quiz.normEmail(b.email);
      const v = (await quiz.getViewers()).find((x) => quiz.normEmail(x.email) === email);
      if (!v) return reply(context, 404, { ok: false, error: "Email này chưa được cấp quyền quản lí." });
      const invite = await inviteManager(email, v.name, { forceLink: true });
      return reply(context, 200, { ok: !!invite.mailed, error: invite.mailed ? undefined : invite.reason, invite });
    }

    // Tạo/đặt lại mật khẩu đăng nhập cho quản lí: quản lí không cần tự đăng ký (qua OTP) nữa,
    // quản trị viên đưa thẳng mật khẩu (hoặc để trống cho hệ thống tự sinh 1 lần, hiện ra để gửi cho họ).
    if (op === "setViewerPassword") {
      const email = quiz.normEmail(b.email);
      if (!validEmail(email)) return reply(context, 400, { ok: false, error: "Email không hợp lệ." });
      if (!emailAllowed(email)) return reply(context, 400, { ok: false, error: "Email này chưa được phép dùng ứng dụng (kiểm tra ALLOWED_EMAILS / tên miền cho phép)." });
      let pw = String(b.password || "");
      if (pw && (pw.length < 8 || pw.length > 200)) return reply(context, 400, { ok: false, error: "Mật khẩu cần từ 8 đến 200 ký tự (hoặc để trống để hệ thống tự tạo)." });
      const uid = uidOf(email), ukey = "user/" + uid + ".json";
      let ud = await store.get(ukey), created = false, tempPassword = "";
      if (!pw) {
        const chars = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";
        pw = Array.from(crypto.randomBytes(10)).map((x) => chars[x % chars.length]).join("");
        tempPassword = pw;
      }
      if (!ud) {
        ud = { v: 1, uid, email, name: String(b.name || "").trim().slice(0, 80), rev: 0, state: null, digest: null, prefs: {}, sent: {}, pwd: pwdlib.hash(pw), verified: true };
        await store.put(ukey, ud); created = true;
      } else {
        ud.pwd = pwdlib.hash(pw); ud.verified = true; ud.failTimes = []; ud.otp = ""; ud.otpExp = 0; ud.sessAfter = Date.now();
        if (b.name) ud.name = String(b.name).trim().slice(0, 80);
        await store.put(ukey, ud);
      }
      return reply(context, 200, { ok: true, created, tempPassword });
    }

    if (op === "deleteViewer") {
      const email = quiz.normEmail(b.email);
      const list = (await quiz.getViewers()).filter((v) => quiz.normEmail(v.email) !== email);
      await quiz.saveViewers(list);
      return reply(context, 200, { ok: true });
    }

    if (op === "addCandidates") {
      let rows = Array.isArray(b.rows) ? b.rows : [];
      if (!rows.length && b.text) {
        rows = String(b.text).split("\n").map((line) => {
          const parts = line.split(",").map((s) => s.trim());
          return { code: parts[0] || "", name: parts[1] || "", email: parts[2] || "", manager: parts[3] || "", segment: parts[4] || "", title: parts[5] || "", phone: parts[6] || "" };
        }).filter((r) => r.code && r.email);
      }
      // Ngày sinh (sửa từ form quản trị): chỉ nhận dạng đủ ngày/tháng/năm hợp lệ; chuỗi rỗng = xoá
      for (const r of rows) if (r && r.birthDate !== undefined && String(r.birthDate).trim() && !quiz.normBirthDate(r.birthDate, true)) return reply(context, 400, { ok: false, error: "Ngày sinh không hợp lệ (cần đủ ngày/tháng/năm, từ năm 1940, tối thiểu 15 tuổi)." });
      const list = await quiz.getCandidates();
      const byCode = {}, canonMgr = quiz.managerCanon(list); // tên quản lí gõ tay: không phân biệt hoa/thường, dấu, khoảng trắng
      list.forEach((c, i) => { byCode[quiz.normCode(c.code)] = i; });
      let added = 0, updated = 0, skipped = 0;
      const skipExisting = b.skipExisting === true; // true = người đã có (trùng mã NV) giữ nguyên, không cập nhật
      rows.forEach((r) => {
        const code = quiz.normCode(r.code);
        const email = quiz.normEmail(r.email);
        if (!code || !email) return;
        const seg = quiz.normSegment(r.segment);
        const titleIn = quiz.normTitle(r.title);   // trống = giữ chức danh hiện có (người mới thì mặc định PC)
        const phoneIn = require("../_lib/phone").normPhone(r.phone);   // trống / không hợp lệ = giữ số hiện có
        const entry = Object.assign({ code: String(r.code).trim().slice(0, 50), name: String(r.name || "").trim().slice(0, 100), email, manager: canonMgr(r.manager), segment: seg }, titleIn ? { title: titleIn } : {}, phoneIn ? { phone: phoneIn } : {});
        // Tỉnh / miền: chỉ đổi khi có gửi (sửa từ form quản trị); chuỗi rỗng = xoá để thí sinh tự chọn lại khi vào thi
        if (r.province !== undefined) entry.province = require("../_lib/provinces").canonProvince(r.province);
        if (r.region !== undefined) entry.region = quiz.normRegion(r.region);
        if (r.birthDate !== undefined) entry.birthDate = quiz.normBirthDate(r.birthDate, true); // "" = xoá ngày sinh
        if (r.profile !== undefined) { const pf = require("../_lib/profile").cleanProfile(r.profile); if (pf) entry.profile = pf; } // hồ sơ nhân sự: chỉ trường công việc đã làm sạch
        if (byCode[code] != null && skipExisting) { skipped++; return; }
        if (byCode[code] != null) {
          const old = list[byCode[code]];
          const merged = Object.assign({}, old, entry);
          const same = quiz.normEmail(old.email) === entry.email && String(old.name || "") === entry.name && quiz.normSegment(old.segment) === entry.segment && quiz.normPerson(old.manager) === quiz.normPerson(entry.manager) && (!titleIn || quiz.titleOf(old) === titleIn);
          if (!same) {
            delete merged.confirmed; // thông tin đổi => cần xác nhận lại
            merged.audit = (old.audit || []).concat([{ at: Date.now(), kind: "edit", by: u.email, byName: "Quản trị viên", changes: { admin: { from: "", to: "cập nhật qua danh sách" } } }]).slice(-30);
          }
          list[byCode[code]] = merged; updated++;
        }
        else { list.push(Object.assign({ title: quiz.DEFAULT_TITLE }, entry)); byCode[code] = list.length - 1; added++; }
      });
      await quiz.saveCandidates(list);
      return reply(context, 200, { ok: true, candidates: list, added, updated, skipped });
    }

    // Gắn / cập nhật HỒ SƠ NHÂN SỰ cho người đã có trong danh sách (chỉ sửa trường profile, không đụng email, tên, chức danh...)
    if (op === "benchSearch" || op === "benchSet" || op === "benchDelete" || op === "benchAdd" || op === "benchDesign") { // thư viện benchmark ngành (_lib/benchlib.js)
      const BL = require("../_lib/benchlib");
      let r;
      if (op === "benchSearch") r = await BL.research(String(b.topic || ""), String(b.focus || "").slice(0, 160), u.email);
      else if (op === "benchSet") r = await BL.setStatus(String(b.id || ""), String(b.status || ""), u.email, b.note);
      else if (op === "benchDelete") r = await BL.remove(String(b.id || ""));
      else if (op === "benchAdd") r = await BL.addManual(b.item || {}, u.email);
      else {
        let internal = null;
        if (b.ai === true) { try { const H = await require("../_lib/hrcompetency").build({}); const sy = H.system || {}; internal = { so_nguoi: H.meta && H.meta.population, da_kiem_tra: H.meta && H.meta.tested, chi_so_nang_luc_tb: sy.index, duoi_60: sy.below60, mang_nang_luc: (sy.areaMap || []).map((a) => ({ mang: a.name, tb: a.pct, so_nguoi_yeu: a.weakPeople })), kien_thuc_x_ban_hang: sy.quad, du_lieu_cu_hon_4_thang: sy.staleTests }; } catch (e) { internal = null; } }
        r = await BL.design({ ai: b.ai === true, internal });
      }
      return reply(context, r.ok ? 200 : (r.needConfig ? 503 : 400), r);
    }
    if (op === "person360Ai") { // AI viết phân tích đa chiều từ gói bằng chứng ẩn danh của một nhân sự
      const r = await require("../_lib/person360").ai(String(b.code || "").slice(0, 60));
      return reply(context, r.ok ? 200 : 502, r);
    }
    if (op === "hrCompetencyAi") { // AI: toàn hệ thống / đối tượng / quản lí / tỉnh / ngành / từng người; máy chủ tự dựng dữ liệu ẩn danh
      const r = await require("../_lib/hrcompetency").ai({ kind: String(b.kind || ""), key: String(b.key || "").slice(0, 60) });
      return reply(context, r.ok ? 200 : 502, r);
    }
    if (op === "hrDimsAi") { // nhận định bằng AI cho một người hoặc từng nhóm; máy chủ tự dựng dữ liệu, không nhận số liệu từ trình duyệt
      const r = await require("../_lib/hrdims").ai({ kind: String(b.kind || ""), key: String(b.key || "").slice(0, 60), period: typeof b.period === "string" ? b.period.slice(0, 40) : undefined });
      return reply(context, r.ok ? 200 : 502, r);
    }
    if (op === "trainPlanGenerate") { // AI (hoặc luật) lập kế hoạch đào tạo tháng từ khoảng cách năng lực; chưa lưu, quản trị viên xem và sửa rồi mới lưu
      const r = await require("../_lib/trainplan").generate({ month: String(b.month || ""), mode: b.mode === "rules" ? "rules" : "ai", refresh: b.refresh === true, months: b.months, audiences: Array.isArray(b.audiences) ? b.audiences.map((x) => String(x).slice(0, 8)) : null });
      return reply(context, r.ok ? 200 : 400, r);
    }
    if (op === "trainAreaMapSave") { // gắn danh mục câu hỏi vào mảng năng lực (khi tên danh mục không khớp nên bị xếp vào "Kiến thức chung")
      const HC = require("../_lib/hrcompetency"), e = b.map && typeof b.map === "object" ? b.map : {}, bad = Object.keys(e).filter((k) => e[k] !== "" && !HC.AREA_NAME[e[k]]);
      if (bad.length) return reply(context, 400, { ok: false, error: "Mảng năng lực không hợp lệ." });
      await HC.setAreaMap(e, u.email); return reply(context, 200, { ok: true });
    }
    if (op === "trainFrameworkSave") { // khung năng lực yêu cầu theo vị trí do quản trị viên khai báo (hệ thống không tự đặt điểm yêu cầu)
      const d = await require("../_lib/trainplan").saveFramework(b.min, u.email); return reply(context, 200, { ok: true, framework: { min: d.min, updatedAt: d.updatedAt, by: d.by } });
    }
    if (op === "trainPlanBizSave") { // mục tiêu kinh doanh và chiến lược của tháng: đầu vào bắt buộc để lập kế hoạch đào tạo
      try { return reply(context, 200, { ok: true, biz: await require("../_lib/trainplan").saveBiz(String(b.month || ""), b, u.email) }); } catch (e) { return reply(context, 400, { ok: false, error: e.message }); }
    }
    if (op === "pcIncomeCalc" || op === "pcIncomeSave") { // tính thử (không lưu) / lưu dữ liệu nhập tay theo tháng cho ước tính thu nhập PC
      const PI = require("../_lib/pcincome"), code = String(b.code || "").slice(0, 40), month = String(b.month || "").slice(0, 7);
      if (op === "pcIncomeSave") { const sv = await PI.saveInputs(code, month, b.inputs); if (!sv.ok) return reply(context, 400, sv); }
      const r = await PI.build(code, { month, override: op === "pcIncomeCalc" ? { [month]: b.inputs || {} } : null });
      return reply(context, r.ok ? 200 : 404, r);
    }
    if (op === "scoreConfirmList" || op === "scoreConfirmCreate" || op === "scoreConfirmFromResults" || op === "scoreConfirmResolve" || op === "scoreConfirmHandle" || op === "scoreConfirmPreview" || op === "scoreConfirmSend" || op === "scoreConfirmStatus" || op === "scoreConfirmDelete") { // xác nhận điểm qua email: tạo đợt / xem trước / gửi theo đợt (có xác nhận số người) / theo dõi
      const SC = require("../_lib/scoreconfirm"), id = String(b.id || "").slice(0, 40);
      let r;
      if (op === "scoreConfirmList") r = { ok: true, list: await SC.list() };
      else if (op === "scoreConfirmCreate") r = await SC.create(b, String(u.email).toLowerCase());
      else if (op === "scoreConfirmFromResults") r = await SC.fromResults(Object.assign({}, b, { dry: b.dry === true }), String(u.email).toLowerCase());
      else if (op === "scoreConfirmResolve") r = await SC.resolveDispute(id, b.code, String(u.email).toLowerCase());
      else if (op === "scoreConfirmHandle") r = await SC.handleDispute(id, b.code, { outcome: b.outcome, reply: b.reply, vals: b.vals, notify: b.notify === false ? false : true, dry: b.dry === true }, String(u.email).toLowerCase());
      else if (op === "scoreConfirmPreview") r = await SC.preview(id, b.code);
      else if (op === "scoreConfirmSend") r = await SC.send(id, { expect: b.expect, resend: b.resend === true, since: b.since });
      else if (op === "scoreConfirmStatus") r = await SC.status(id);
      else r = (await SC.remove(id)) ? { ok: true } : { ok: false, error: "Không tìm thấy đợt này." };
      return reply(context, r.ok ? 200 : 400, r);
    }
    if (op === "trainFlowCreate" || op === "trainFlowQuestions" || op === "trainFlowInvite" || op === "trainFlowExam") { // luồng đào tạo: tạo (không gửi email) / soạn câu hỏi nháp / gửi thư có xem trước + xác nhận
      const TF = require("../_lib/trainflow"), m = String(b.month || ""), ix = Math.max(0, parseInt(b.index, 10) || 0), by = String(u.email).toLowerCase();
      let r;
      if (op === "trainFlowCreate") r = await TF.createFlow(m, by);
      else if (op === "trainFlowQuestions") r = await TF.genQuestions(m, ix, { count: b.count });
      else if (op === "trainFlowInvite") r = await TF.inviteProgram(m, ix, { mode: b.mode === "send" ? "send" : "dry", expect: b.expect });
      else r = await TF.examMail(m, ix, { kind: b.kind === "remind" ? "remind" : "invite", mode: b.mode === "send" ? "send" : "dry", expect: b.expect });
      return reply(context, r.ok ? 200 : 400, r);
    }
    if (op === "trainPlanSave" || op === "trainPlanDelete") { // lưu / xoá kế hoạch đào tạo của một tháng
      const TP = require("../_lib/trainplan");
      try {
        if (op === "trainPlanDelete") { await TP.remove(String(b.month || ""), u.email); return reply(context, 200, { ok: true }); }
        const plan = await TP.save(String(b.month || ""), b, u.email);
        return reply(context, 200, { ok: true, plan });
      } catch (e) { return reply(context, 400, { ok: false, error: e.message }); }
    }
    if (op === "hrAi") { // khuyến nghị đào tạo bằng AI (giai đoạn 4): chỉ nhận bản tóm tắt tổng hợp ẩn danh, đã lọc lại ở máy chủ
      const r = await require("../_lib/hrai").report(b.summary);
      return reply(context, r.ok ? 200 : 502, r);
    }
    if (op === "setProfiles") {
      const rows = Array.isArray(b.rows) ? b.rows.slice(0, 2000) : [];
      const list = await quiz.getCandidates(), byCode = {};
      list.forEach((c, i) => { byCode[quiz.normCode(c.code)] = i; });
      let updated = 0, notFound = 0, invalid = 0;
      rows.forEach((r) => {
        const i = byCode[quiz.normCode(r && r.code)];
        if (i == null) { notFound++; return; }
        const pf = require("../_lib/profile").cleanProfile(r.profile);
        if (!pf) { invalid++; return; }
        // Gộp vào hồ sơ hiện có: chỉ cập nhật các trường được gửi, KHÔNG xoá trường đã có khi file nhập chỉ có vài cột (b.replace = true mới thay cả hồ sơ)
        list[i] = Object.assign({}, list[i], { profile: b.replace === true ? pf : Object.assign({}, list[i].profile || {}, pf) }); updated++;
      });
      if (updated) await quiz.saveCandidates(list);
      return reply(context, 200, { ok: true, updated, notFound, invalid });
    }

    if (op === "faceScan") {
      // Đối chiếu khuôn mặt giữa các lần kiểm tra cho các bài chưa đối chiếu. Mỗi lần gọi chạy tối đa ~20 giây;
      // giao diện gọi lặp lại tới khi left = 0.
      const period = typeof b.period === "string" && quiz.validPeriod(b.period) ? b.period : "";
      const r = await require("../_lib/faceid").scan({ period, ms: 20000 });
      return reply(context, 200, Object.assign({ ok: true }, r));
    }
    if (op === "assignPeriod") {
      // Gắn kỳ cho các bài đã nộp nhưng chưa có kỳ (nộp trước khi có tính năng kỳ). Sau khi gắn,
      // thí sinh không làm lại được trong kỳ đó (trừ khi quản trị viên bấm "Làm lại").
      const period = String(b.period || "").trim();
      if (!/^\d{4}-\d{2}$/.test(period)) return reply(context, 400, { ok: false, error: "Kỳ phải theo định dạng năm-tháng, ví dụ 2026-10." });
      const idx = await quiz.getIndex();
      const ids = idx.filter((r) => r.status === "submitted" && !r.period).map((r) => r.id);
      for (const id of ids) { const a = await quiz.getAttempt(id); if (a && !a.period) { a.period = period; await quiz.putAttempt(a); } }
      const fresh = await quiz.getIndex(); let n = 0;
      fresh.forEach((r) => { if (ids.indexOf(r.id) >= 0 && !r.period) { r.period = period; n++; } });
      await quiz.saveIndex(fresh);
      return reply(context, 200, { ok: true, assigned: n, period });
    }

    // Ẩn / hiện lại / xoá MỘT bài làm đã nộp (từ bảng "Lịch sử từng kỳ" trong hồ sơ nhân viên).
    if (op === "hideAttempt" || op === "deleteAttempt") {
      const id = String(b.id || "").trim().slice(0, 80);
      const a = await quiz.getAttempt(id);
      if (!a || a.status !== "submitted") return reply(context, 404, { ok: false, error: "Không tìm thấy bài làm đã nộp này." });
      const info = { code: a.code, name: a.name || "", period: a.period || "", score: a.score + "/" + a.total };
      if (op === "hideAttempt") {
        const hide = b.hidden !== false;
        await quiz.setAttemptHidden(id, hide, u.email);
        return reply(context, 200, Object.assign({ ok: true, hidden: hide }, info));
      }
      await quiz.deleteSubmittedAttempt(id, u.email);
      try { await require("../_lib/facegallery").dropSrc(quiz.normCode(a.code), id); } catch (e) { /* không chặn */ }
      return reply(context, 200, Object.assign({ ok: true, deleted: true }, info));
    }

    if (op === "resetAttempt") {
      // Làm lại theo kỳ: chỉ xoá kết quả của kỳ được chọn (period = "" là bài chưa gắn kỳ).
      const removed = await quiz.resetByCode(b.code, typeof b.period === "string" ? b.period : undefined);
      return reply(context, 200, { ok: true, removed });
    }

    // Đổi mã nhân viên: mã là khoá nối thí sinh với kết quả, nên chuyển theo cả bài đã nộp, bảng chỉ số và bài đang làm dở.
    // Thứ tự: bài làm -> bảng chỉ số -> con trỏ bài dở -> hồ sơ thí sinh (bước CUỐI mới là lúc "chốt"). Gián đoạn giữa chừng
    // thì bấm đổi lại đúng mã cũ -> mã mới là chạy tiếp được (từng bước đều đặt lại về cùng một giá trị).
    if (op === "renameCandidate") {
      const oldN = quiz.normCode(b.from), rawNew = String(b.to == null ? "" : b.to).trim(), newN = quiz.normCode(rawNew);
      if (!oldN) return reply(context, 400, { ok: false, error: "Thiếu mã nhân viên cần đổi." });
      if (!/^[A-Za-z0-9._-]{1,50}$/.test(rawNew)) return reply(context, 400, { ok: false, error: "Mã mới chỉ gồm chữ, số và các dấu . _ - (tối đa 50 ký tự), không có khoảng trắng." });
      const list = await quiz.getCandidates();
      const i = list.findIndex((c) => quiz.normCode(c.code) === oldN);
      if (i < 0) return reply(context, 404, { ok: false, error: "Không tìm thấy thí sinh có mã này." });
      const cur = list[i], sameRecord = oldN === newN;
      if (String(cur.code) === rawNew) return reply(context, 400, { ok: false, error: "Mã mới trùng với mã hiện tại." });
      if (!sameRecord && list.some((c, k) => k !== i && quiz.normCode(c.code) === newN)) return reply(context, 409, { ok: false, error: "Mã " + rawNew + " đã có thí sinh khác dùng." });
      const idx = await quiz.getIndex();
      const oldRows = idx.filter((r) => quiz.normCode(r.code) === oldN);
      const act = await quiz.getActive(cur.code);                       // bài đang làm dở của mã cũ (nếu có)
      let leftover = 0;
      if (!sameRecord) {
        leftover = idx.filter((r) => quiz.normCode(r.code) === newN).length;
        const actNew = await quiz.getActive(rawNew);
        if (act && actNew) return reply(context, 409, { ok: false, error: "Cả hai mã đều đang có bài làm dở, hãy huỷ bớt một bài rồi đổi lại." });
        if ((leftover || actNew) && b.merge !== true) return reply(context, 409, { ok: false, needMerge: true, leftover, error: "Mã " + rawNew + " hiện chưa có thí sinh nhưng còn " + (leftover + (actNew ? 1 : 0)) + " bài kiểm tra cũ gắn với mã này (có thể của một thí sinh đã bị xoá)." });
      }
      const ids = new Set(oldRows.map((r) => r.id)); if (act) ids.add(act.id);
      let moved = 0;
      for (const id of ids) {
        const a = await quiz.getAttempt(id).catch(() => null);
        if (!a) continue;
        const ac = quiz.normCode(a.code);
        if (ac !== oldN && ac !== newN) continue;                         // an toàn: không đụng bài của người khác
        if (a.code !== rawNew) { a.code = rawNew; await quiz.putAttempt(a); }
        moved++;
      }
      const patches = {}; oldRows.forEach((r) => { patches[r.id] = { code: rawNew }; });
      if (oldRows.length) await quiz.patchIndex(patches);
      if (!sameRecord && act) await quiz.moveActive(cur.code, rawNew);
      // Ngày vào làm / thử việc tra theo mã băm của MÃ CŨ trong file dữ liệu cố định -> ghi riêng lên hồ sơ để không mất
      const jd = require("../_lib/probation").joinDateOf(cur.code, cur.joinDate);
      list[i] = Object.assign({}, cur, { code: rawNew }, jd ? { joinDate: jd } : {}, {
        audit: (cur.audit || []).concat([{ at: Date.now(), kind: "edit", by: u.email, byName: "Quản trị viên", changes: { code: { from: String(cur.code), to: rawNew } } }]).slice(-30)
      });
      await quiz.saveCandidates(list);
      return reply(context, 200, { ok: true, from: String(cur.code), to: rawNew, moved, candidates: list.map((c) => { const o = Object.assign({}, c); delete o.audit; return o; }) });
    }

    // Tình trạng làm việc: left = true -> đã nghỉ việc (không gán đề, không thông báo, không tính vào "chưa làm", không vào thi); false -> làm việc lại.
    // Không xoá hồ sơ và kết quả cũ. Nhập lại danh sách (addCandidates) không tự bật lại người đã nghỉ.
    if (op === "setEmployment") {
      const k = quiz.normCode(b.code), left = b.left === true;
      const list = await quiz.getCandidates();
      const i = list.findIndex((c) => quiz.normCode(c.code) === k);
      if (i < 0) return reply(context, 404, { ok: false, error: "Không tìm thấy thí sinh có mã này." });
      const cur = list[i];
      if (!!cur.left === left) return reply(context, 200, { ok: true, left, leftAt: cur.leftAt || 0, unchanged: true });
      const next = Object.assign({}, cur);
      if (left) { next.left = true; next.leftAt = Date.now(); } else { delete next.left; delete next.leftAt; }
      next.audit = (cur.audit || []).concat([{ at: Date.now(), kind: "edit", by: u.email, byName: "Quản trị viên", changes: { admin: { from: "", to: left ? "đánh dấu đã nghỉ việc" : "đánh dấu đang làm việc trở lại" } } }]).slice(-30);
      list[i] = next;
      await quiz.saveCandidates(list);
      return reply(context, 200, { ok: true, left, leftAt: next.leftAt || 0 });
    }

    // Tài khoản thử nghiệm: thi không giới hạn, KHÔNG ghi vào kết quả / dashboard / xuất dữ liệu (xem quiz.findTestAccount).
    // Kết nối Drive bằng đăng nhập Google của quản trị: trả về địa chỉ trang "Cho phép" của Google
    if (op === "driveConnectUrl") {
      const gd = require("../_lib/gdrive");
      if (!gd.oauthClient()) return reply(context, 503, { ok: false, error: (await gd.status()).error });
      const state = require("../_lib/session").sign({ k: "gdrive", email: String(u.email).toLowerCase(), n: require("crypto").randomBytes(8).toString("hex"), read: b.read === true, exp: Date.now() + 10 * 60 * 1000 });
      return reply(context, 200, { ok: true, url: gd.authUrl(state, { read: b.read === true }) });
    }
    // Đồng bộ TOÀN BỘ dữ liệu vào thư mục "Lưu KH" trên Google Drive (Google Sheets) ngay lập tức, để Gemini đọc.
    if (op === "gexportPlan" || op === "gexportOne" || op === "gexportDone") {
      const gd = require("../_lib/gdrive"), ge = require("../_lib/gexport");
      if (!(await gd.ready())) return reply(context, 503, { ok: false, needConnect: !!gd.oauthClient(), error: (await gd.status()).error });
      try {
        if (op === "gexportPlan") return reply(context, 200, { ok: true, list: await ge.plan() });
        if (op === "gexportOne") return reply(context, 200, Object.assign({ ok: true }, await ge.one(String(b.key || ""))));
        return reply(context, 200, await ge.done(Array.isArray(b.keys) ? b.keys.map(String) : null));
      } catch (e) { return reply(context, 500, { ok: false, error: String(e && e.message || e).slice(0, 200) }); }
    }
    if (op === "gexportRun") {
      const gd = require("../_lib/gdrive");
      if (!(await gd.ready())) return reply(context, 503, { ok: false, needConnect: !!gd.oauthClient(), error: (await gd.status()).error });
      const r = await require("../_lib/gexport").run({ force: true });
      return reply(context, 200, Object.assign({ ok: true }, r, await require("../_lib/gexport").status()));
    }
    if (op === "driveDisconnect") { await require("../_lib/gdrive").disconnect(); return reply(context, 200, { ok: true }); }
    // Lưu file (Excel kết quả + tổng quan) lên Google Drive; file được dựng ở trình duyệt của quản trị, máy chủ chỉ chuyển lên Drive.
    if (op === "driveUpload") {
      const gd = require("../_lib/gdrive");
      if (!(await gd.ready())) return reply(context, 503, { ok: false, needConnect: !!gd.oauthClient(), error: (await gd.status()).error });
      const buf = Buffer.from(String(b.dataBase64 || ""), "base64");
      if (!buf.length) return reply(context, 400, { ok: false, error: "Không có dữ liệu để lưu." });
      if (buf.length > 20 * 1024 * 1024) return reply(context, 413, { ok: false, error: "File quá lớn (tối đa 20 MB)." });
      const name = String(b.name || "ket-qua-kiem-tra").replace(/[\\/:*?"<>|\r\n]+/g, " ").trim().slice(0, 120) || "ket-qua-kiem-tra";
      try {
        const KIND = { pptx: { mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation", to: "application/vnd.google-apps.presentation" }, html: { mime: "text/html", to: "application/vnd.google-apps.document" } }[String(b.kind || "")];
        const f = KIND ? await gd.upload({ name, buffer: buf, mime: KIND.mime, convertTo: KIND.to }) : await gd.upload({ name, buffer: buf, mime: gd.XLSX_MIME, convert: b.convert !== false });
        return reply(context, 200, { ok: true, id: f.id, name: f.name, link: f.link });
      } catch (e) { return reply(context, 502, { ok: false, error: String(e && e.message || e).slice(0, 300) }); }
    }

    // Ô tích "Tài khoản thử nghiệm" trên hồ sơ thí sinh: chuyển sang / khỏi danh sách tài khoản thử nghiệm (xem api/_lib/testmode.js)
    if (op === "setTestMode") {
      const tm = require("../_lib/testmode"), code = String(b.code || "").trim().slice(0, 50);
      const r = b.test === true ? await tm.toTest(code) : await tm.toCandidate(code);
      if (!r.ok) return reply(context, r.status || 400, { ok: false, error: r.error });
      return reply(context, 200, { ok: true });
    }

    if (op === "saveTestAccounts") {
      const raw = Array.isArray(b.accounts) ? b.accounts : [];
      if (raw.length > 20) return reply(context, 400, { ok: false, error: "Tối đa 20 tài khoản thử nghiệm." });
      const cands = await quiz.getCandidates(), out = [], seen = new Set(), prev = {};
      (await quiz.getTestAccounts()).forEach((t) => { prev[quiz.normCode(t.code)] = t; });
      for (const r of raw) {
        const code = String(r && r.code || "").trim(), email = String(r && r.email || "").trim().toLowerCase();
        if (!code && !email) continue;
        if (!code || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return reply(context, 400, { ok: false, error: "Mỗi tài khoản cần mã và email hợp lệ." });
        if (seen.has(quiz.normCode(code))) return reply(context, 400, { ok: false, error: "Mã \"" + code + "\" bị trùng trong danh sách." });
        seen.add(quiz.normCode(code));
        // Không cho trùng người thật: tài khoản thử nghiệm được ưu tiên khi đăng nhập nên sẽ làm bài của người đó không được ghi nhận.
        if (cands.some((c) => quiz.normCode(c.code) === quiz.normCode(code) || quiz.normEmail(c.email) === email)) {
          return reply(context, 400, { ok: false, error: "Mã hoặc email \"" + code + " / " + email + "\" đang là của một thí sinh thật trong danh sách. Hãy dùng mã và email khác, hoặc xoá thí sinh đó trước." });
        }
        const old = prev[quiz.normCode(code)] || {};
        // Giữ lại số điện thoại / tỉnh / bài thử gần nhất đã có; đổi email thì vẫn giữ (cùng một tài khoản theo mã).
        out.push(Object.assign({}, old, { code, email, name: String(r.name || "").trim().slice(0, 80) || "Tài khoản thử nghiệm",
          manager: String(r.manager || "").trim().slice(0, 80), title: quiz.normTitle(r.title) || "", phone: String(r.phone || "").trim().slice(0, 30),
          segment: quiz.normSegment(r.segment), region: quiz.normRegion(r.region) || old.region || ""}));
      }
      await quiz.saveTestAccounts(out);
      // Dòng bị xoá mà vốn là thí sinh thật (đã tích "Tài khoản thử nghiệm") thì trả về danh sách thí sinh, không để mất người
      const restored = await require("../_lib/testmode").restoreMany(Object.keys(prev).filter((k) => !seen.has(k)).map((k) => prev[k]));
      return reply(context, 200, { ok: true, accounts: out, restored });
    }

    if (op === "deleteCandidate") {
      let list = await quiz.getCandidates();
      list = list.filter((c) => quiz.normCode(c.code) !== quiz.normCode(b.code));
      await quiz.saveCandidates(list);
      return reply(context, 200, { ok: true, candidates: list });
    }

    if (op === "unlockPaper") { // mở khoá xem lại cho một bài làm (khi chính chủ bị nhận nhầm)
      const aid = String(b.attemptId || "").trim().slice(0, 80);
      if (!aid) return reply(context, 400, { ok: false, error: "Thiếu mã bài làm." });
      const had = await require("../_lib/securityalert").unlock(aid);
      return reply(context, 200, { ok: true, unlocked: had });
    }

    if (op === "saveSettings") {
      const cur = await quiz.getSettings();
      const verr = quiz.validateCounts({ questionCount: b.questionCount, bothGiaDungCount: b.bothGiaDungCount }, quiz.targetCount(cur));
      if (verr) return reply(context, 400, { ok: false, error: verr });
      const sp = b.segmentPlans === undefined ? (cur.segmentPlans || {}) : quiz.cleanSegmentPlans(b.segmentPlans);
      if (sp.error) return reply(context, 400, { ok: false, error: sp.error });
      const next = Object.assign({}, cur, {
        examTitle: String(b.examTitle || cur.examTitle || "").slice(0, 200),
        shareTitle: String(b.shareTitle == null ? cur.shareTitle || "" : b.shareTitle).trim().slice(0, 80),
        questionCount: Math.min(quiz.MAX_QUESTION_COUNT, Math.max(1, parseInt(b.questionCount, 10) || quiz.targetCount(cur))),
        bothGiaDungCount: Math.max(0, parseInt(b.bothGiaDungCount, 10) || 0),
        secondsPerQuestion: Math.max(10, parseInt(b.secondsPerQuestion, 10) || cur.secondsPerQuestion),
        timeMode: b.timeMode === "total" ? "total" : "perQuestion",
        totalMinutes: Math.min(300, Math.max(1, parseInt(b.totalMinutes, 10) || cur.totalMinutes || 30)),
        passEnabled: !!b.passEnabled,
        passScore: Math.min(100, Math.max(0, parseInt(b.passScore, 10) || 0)),
        allowRetake: !!b.allowRetake,
        complianceEnabled: !!b.complianceEnabled,
        complianceHighMin: Math.min(10, Math.max(0, parseFloat(b.complianceHighMin) || 0)),
        complianceMidMin: Math.min(10, Math.max(0, parseFloat(b.complianceMidMin) || 0)),
        complianceLowMin: Math.min(10, Math.max(0, parseFloat(b.complianceLowMin) || 0)),
        examPeriod: quiz.validPeriod(String(b.examPeriod || "").trim()) && String(b.examPeriod || "").trim() ? String(b.examPeriod).trim() : cur.examPeriod,
        requireBirthDate: !!b.requireBirthDate,
        askBirthDate: b.askBirthDate !== false,
        hideResultScore: !!b.hideResultScore,
        segmentPlans: sp
      });
      // Giữ nguyên cài đặt của các đề đã có: đóng băng chúng bằng cài đặt mặc định CŨ trước khi lưu cái mới,
      // để sửa Cài đặt mặc định chỉ áp dụng cho đề tạo mới, không đổi hàng loạt đề cũ.
      const frozen = await quiz.freezeAllExams(cur);
      await quiz.saveSettings(next);
      return reply(context, 200, { ok: true, settings: next, frozenExams: frozen });
    }

    // ---------- Nhiều đề thi độc lập ----------
    if (op === "saveExam") {
      const r = await quiz.upsertExam(b.exam || b);
      if (!r.ok) return reply(context, 400, r);
      // ĐÃ TẮT (sự cố 11/2026: một lỗi khác khiến đề bị gán nhầm cho toàn bộ nhân viên, và vì bước này tự động
      // gửi email ngay khi lưu đề nên đã gửi nhầm cho tất cả mọi người). Giờ chỉ gửi mời qua nút "Gửi lại thư mời"
      // ở trang quản trị (có xem trước số người + xác nhận trước khi gửi), không tự động gửi nữa.
      // try { await require("../_lib/examnotify").run({ examId: r.exam.id }); } catch (e) { context.log.error("saveExam examnotify", e && e.message); }
      return reply(context, 200, { ok: true, exam: r.exam, exams: await quiz.listExamsSummary() });
    }

    if (op === "deleteExam") {
      const id = String(b.id || "");
      if (!id) return reply(context, 400, { ok: false, error: "Thiếu mã đề thi." });
      if (id === (await quiz.getSettings()).examPeriod) return reply(context, 400, { ok: false, error: "Không thể xoá đề đang đặt làm mặc định. Hãy đặt đề khác làm mặc định trước." });
      await quiz.deleteExam(id);
      return reply(context, 200, { ok: true, exams: await quiz.listExamsSummary() });
    }

    // Thí sinh gửi yêu cầu điều chỉnh thông tin: chỉ khi quản trị viên xác nhận đúng thì mới cập nhật vào hồ sơ
    if (op === "approveChange" || op === "rejectChange") {
      const crl = require("../_lib/changereq");
      const all = await crl.getAll();
      const rq = all.find((r) => r.id === String(b.id || "") && r.status === "pending");
      if (!rq) return reply(context, 404, { ok: false, error: "Không tìm thấy yêu cầu (có thể đã được xử lý)." });
      if (op === "rejectChange") {
        rq.status = "rejected"; rq.doneAt = Date.now(); rq.by = u.email; rq.reason = String(b.reason || "").trim().slice(0, 300);
        await crl.saveAll(all);
        return reply(context, 200, { ok: true, requests: all.filter((r) => r.status === "pending") });
      }
      const list = await quiz.getCandidates();
      const i = list.findIndex((c) => quiz.normCode(c.code) === quiz.normCode(rq.code));
      if (i < 0) return reply(context, 404, { ok: false, error: "Thí sinh này không còn trong danh sách." });
      const { normPhone: np } = require("../_lib/phone");
      const old = list[i], ch = rq.changes || {}, merged = Object.assign({}, old), applied = {};
      Object.keys(ch).forEach((k) => {
        const to = ch[k] && ch[k].to;
        if (k === "name") merged.name = String(to).slice(0, 100);
        else if (k === "email") merged.email = quiz.normEmail(to);
        else if (k === "manager") merged.manager = String(to).slice(0, 100);
        else if (k === "title") merged.title = quiz.normTitle(to) || quiz.DEFAULT_TITLE;
        else if (k === "segment") merged.segment = quiz.normSegment(to);
        else if (k === "phone") { const p = np(to); if (!p) return; merged.phone = p; }
        else if (k === "province") { const pv = require("../_lib/provinces").canonProvince(to); if (!pv) return; merged.province = pv; }
        else if (k === "region") { const rg = quiz.normRegion(to); if (!rg) return; merged.region = rg; }
        else return;
        applied[k] = { from: String((ch[k] && ch[k].from) || ""), to: String(to) };
      });
      delete merged.confirmed; // thông tin đổi => cần xác nhận lại
      merged.audit = (old.audit || []).concat([{ at: Date.now(), kind: "edit", by: u.email, byName: "Quản trị viên (duyệt yêu cầu của thí sinh)", changes: applied }]).slice(-30);
      list[i] = merged;
      await quiz.saveCandidates(list);
      rq.status = "approved"; rq.doneAt = Date.now(); rq.by = u.email;
      await crl.saveAll(all);
      return reply(context, 200, { ok: true, candidates: list, requests: all.filter((r) => r.status === "pending") });
    }

    // Duyệt / từ chối đơn đăng ký chương trình bằng khuôn mặt của nhân viên MỚI (api/program-facejoin op "applyNew").
    // Duyệt: quản trị viên xác nhận/sửa lại thông tin trước khi tạo hồ sơ (mã NV, họ tên, email, chức danh phải khớp
    // đúng danh mục chức danh của hệ thống để các chương trình/đề thi theo đối tượng gán đúng) -> tạo hồ sơ nhân viên,
    // lưu khuôn mặt đã quét vào kho nhận diện chung, rồi tự ghi danh họ vào đúng chương trình họ đã đăng ký.
    if (op === "approveFaceApp" || op === "rejectFaceApp") {
      const FA = require("../_lib/faceapply");
      const all = await FA.getAll();
      const app = all.find((r) => r.id === String(b.id || "") && r.status === "pending");
      if (!app) return reply(context, 404, { ok: false, error: "Không tìm thấy đơn (có thể đã được xử lý)." });
      if (op === "rejectFaceApp") {
        app.status = "rejected"; app.doneAt = Date.now(); app.by = u.email; app.reason = String(b.reason || "").trim().slice(0, 300);
        await FA.saveAll(all);
        return reply(context, 200, { ok: true, applications: all.filter((r) => r.status === "pending") });
      }
      const code = quiz.normCode(b.code || app.code || "");
      if (!code) return reply(context, 400, { ok: false, error: "Vui lòng nhập mã nhân viên." });
      const email = quiz.normEmail(b.email || app.email || "");
      if (!email) return reply(context, 400, { ok: false, error: "Email không hợp lệ." });
      const name = String(b.name || app.name || "").trim().slice(0, 100);
      if (!name) return reply(context, 400, { ok: false, error: "Vui lòng nhập họ tên." });
      const title = quiz.normTitle(b.title || app.title) || quiz.DEFAULT_TITLE;
      const { normPhone: np } = require("../_lib/phone");
      const phone = np(b.phone || app.phone || "");
      const manager = String(b.manager || app.manager || "").trim().slice(0, 100);
      const list = await quiz.getCandidates();
      const exist = list.find((c) => quiz.normCode(c.code) === code);
      if (exist) {
        // Mã đã có hồ sơ: không tạo mới, chỉ gắn khuôn mặt đã quét vào hồ sơ đó (sau khi quản trị viên xác nhận đúng người).
        if (b.link !== true) return reply(context, 409, { ok: false, exists: true, existing: { code: exist.code, name: exist.name || "", email: exist.email || "", title: exist.title || "" }, error: "Mã " + code + " đã có hồ sơ trong hệ thống." });
        const rc = app.desc ? await require("../_lib/facegallery").identify(app.desc) : { ok: false };
        if (rc.ok && quiz.normCode(rc.code || "") !== code) return reply(context, 409, { ok: false, error: "Khuôn mặt này đã được lưu dưới một mã khác. Vui lòng kiểm tra lại trước khi gắn." });
        if (app.desc) { try { await require("../_lib/facegallery").enrol(code, app.desc, "face-apply"); } catch (e) { return reply(context, 500, { ok: false, error: "Chưa lưu được khuôn mặt, vui lòng thử lại." }); } }
        // Đơn từ màn đăng nhập: cập nhật email (cái người đó đang dùng) để đăng nhập được, bổ sung các ô còn trống
        if (app.source === "login") {
          const changes = {};
          if (quiz.normEmail(exist.email) !== email) { changes.email = { from: exist.email || "", to: email }; exist.email = email; }
          [["phone", phone], ["manager", manager], ["province", app.province], ["region", app.region], ["birthDate", app.birthDate]].forEach(([k, v]) => { if (v && !exist[k]) { changes[k] = { from: "", to: v }; exist[k] = v; } });
          exist.audit = (exist.audit || []).concat([{ at: Date.now(), kind: "edit", by: u.email, byName: "Quản trị viên (duyệt đăng ký từ màn đăng nhập)", changes }]).slice(-30);
          await quiz.saveCandidates(list);
        }
        app.status = "approved"; app.doneAt = Date.now(); app.by = u.email; app.linked = code;
        await FA.saveAll(all);
        const mailed1 = await require("../_lib/facewelcome").notify({ name: exist.name || app.name, email: exist.email || app.email, code: exist.code, title: exist.title, source: app.source });
        return reply(context, 200, { ok: true, linked: true, mailed: mailed1, mailTo: exist.email || app.email || "", candidate: exist, applications: all.filter((r) => r.status === "pending") });
      }
      // Khuôn mặt đã dùng cho mã khác trong lúc chờ duyệt (hiếm, nhưng kiểm tra lại cho chắc trước khi tạo hồ sơ)
      const recheck = app.desc ? await require("../_lib/facegallery").identify(app.desc) : { ok: false };
      if (recheck.ok) return reply(context, 409, { ok: false, error: "Khuôn mặt trong đơn này đã được lưu dưới một mã khác trong lúc chờ duyệt. Vui lòng kiểm tra lại trước khi duyệt." });
      const entry = { code, name, email, manager, segment: quiz.normSegment(app.segment), title,
        audit: [{ at: Date.now(), kind: "create", by: u.email, byName: app.source === "login" ? "Quản trị viên (duyệt đăng ký từ màn đăng nhập)" : "Quản trị viên (duyệt đăng ký bằng khuôn mặt)", changes: { admin: { from: "", to: app.source === "login" ? "tạo từ đơn gửi ở màn đăng nhập" : "tạo từ đơn đăng ký bằng khuôn mặt" } } }] };
      if (phone) entry.phone = phone;
      if (app.province) entry.province = app.province;
      if (app.region) entry.region = app.region;
      if (app.birthDate) entry.birthDate = app.birthDate;
      list.push(entry);
      await quiz.saveCandidates(list);
      if (app.desc) { try { await require("../_lib/facegallery").enrol(code, app.desc, "prog-" + app.programId); } catch (e) { /* hồ sơ đã tạo; không chặn, admin có thể nhờ nhân viên quét lại sau */ } }
      const Prog = require("../_lib/programs"), prog = await Prog.get(app.programId);
      if (prog && app.photo) { try { await Prog.savePhoto(prog.id, code, app.photo, "apply"); } catch (e) { /* không chặn việc duyệt */ } }
      if (prog) { try { await Prog.act(prog.id, code, "join", { ua: "", via: "face-apply-approved", name, email }); } catch (e) { /* không chặn việc duyệt hồ sơ */ } }
      app.status = "approved"; app.doneAt = Date.now(); app.by = u.email;
      await FA.saveAll(all);
      const mailed2 = await require("../_lib/facewelcome").notify({ name: entry.name, email: entry.email, code: entry.code, title: entry.title, source: app.source });
      return reply(context, 200, { ok: true, mailed: mailed2, mailTo: entry.email, candidate: entry, applications: all.filter((r) => r.status === "pending") });
    }

    { // Gửi thông báo: gửi email, lịch sử nhắc, báo cáo đợt, gửi thử, mẫu dùng chung (xem _lib/notifyops.js)
      const nr = await require("../_lib/notifyops").handle(op, b, { email: u.email, name: u.name || "Quản trị viên", isAdmin: true, allowed: null });
      if (nr) return reply(context, nr.status, nr.body);
    }

    if (op === "resendInvites") { // gửi lại thư mời cho người chưa làm bài (xem trước bằng dry, gửi thật cần confirm)
      const r = await require("../_lib/examnotify").resend(String(b.examId || "").trim(), { dry: b.dry === true, confirm: b.confirm === true, fresh: b.fresh === true });
      return reply(context, r.ok ? 200 : 400, r);
    }

    if (op === "inviteExam") { // MỜI làm bài cho người chưa nhận thư mời, chưa nộp (xem thử bằng dry, gửi thật cần confirm)
      const r = await require("../_lib/examnotify").invite(String(b.examId || "").trim(), { dry: b.dry === true, confirm: b.confirm === true, fresh: b.fresh === true });
      return reply(context, r.ok ? 200 : 400, r);
    }

    if (op === "xmasSend") { // gửi thư chúc Giáng sinh ngay (không chờ lịch tự động); mỗi người 1 thư, gọi lặp tới khi remaining = 0
      if (b.confirm !== true) return reply(context, 400, { ok: false, error: "Cần xác nhận trước khi gửi." });
      return reply(context, 200, { ok: true, christmas: await require("../_lib/christmas").run({ ms: 20000 }) });
    }
    if (op === "remindExam") { // nhắc làm bài cho người chưa nộp (xem trước bằng dry, gửi thật cần confirm) — chỉ thủ công
      const r = await require("../_lib/examnotify").remind(String(b.examId || "").trim(), { dry: b.dry === true, confirm: b.confirm === true, fresh: b.fresh === true });
      return reply(context, r.ok ? 200 : 400, r);
    }

    if (op === "setDefaultExam") {
      const id = String(b.id || "").trim();
      if (!quiz.validPeriod(id) || !id) return reply(context, 400, { ok: false, error: "Mã đề thi không hợp lệ." });
      const cur = await quiz.getSettings();
      await quiz.saveSettings(Object.assign({}, cur, { examPeriod: id }));
      return reply(context, 200, { ok: true, examPeriod: id });
    }

    return reply(context, 400, { ok: false, error: "Thao tác không hợp lệ." });
  } catch (e) {
    context.log.error("kt-admin", e && e.message);
    return reply(context, 500, { ok: false, error: "Có lỗi xảy ra." });
  }
};

// Mọi thao tác qua API này đều được ghi vào nhật ký (xem _lib/auditlog.js)
module.exports = require("../_lib/auditlog").wrap(handler, "admin");
