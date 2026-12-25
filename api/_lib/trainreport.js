// Báo cáo đào tạo gửi quản lí sau mỗi buổi: đăng ký, tham dự (làm bài kiểm tra của buổi) và kết quả.
// - Quản lí thường (người xem trong danh sách quản lí): chỉ nhận phần nhân viên thuộc phạm vi của mình (theo tên quản lí ghi trong danh sách nhân viên).
// - Quản trị viên (isAdmin): nhận bản tổng hợp toàn chương trình, có bảng theo từng quản lí.
// Việc gửi do quản trị viên bấm thủ công (xem trước rồi mới gửi), không tự gửi.
const store = require("./store");
const quiz = require("./quiz");
const P = require("./programs");

const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const up = (c) => String(c || "").trim().toUpperCase();
const pct = (a, b) => (b > 0 ? Math.round((100 * a) / b) : null);
const SENT_KEY = (id) => "kt/report-sent-" + String(id).replace(/[^\w-]/g, "") + ".json";

// Dữ liệu buổi đào tạo: mỗi dòng là một người được mời hoặc đã đăng ký
async function collect(p, opt) {
  const R = await P.regs(p.id), cands = await quiz.getCandidates(), settings = await quiz.getSettings();
  const testCodes = new Set((await quiz.getTestAccounts().catch(() => [])).map((t) => up(t.code)).filter(Boolean)), TEST_NAME = /^\s*test\s+h(ệ|e)\s+th(ố|o)ng/i; // tài khoản thử nghiệm không tính vào báo cáo
  const cmap = new Map(cands.filter((c) => !quiz.isLeft(c)).map((c) => [up(c.code), c]));
  const taken = {};
  if (p.examId) (await quiz.getIndex()).filter((r) => r.status === "submitted" && String(r.period || "") === String(p.examId)).forEach((r) => { const k = up(r.code), o = taken[k]; if (!o || quiz.betterResult(r, o)) taken[k] = r; });
  const codes = Array.from(new Set(Object.keys(R.invited).map(up).concat(Object.keys(R.regs).map(up))));
  const rows = codes.map((k) => {
    const c = cmap.get(k) || {}, inv = R.invited[k] || R.invited[k.toLowerCase()] || {}, reg = R.regs[k] || R.regs[k.toLowerCase()], t = taken[k], cancelled = !!(R.cancels[k] || R.cancels[k.toLowerCase()]) && !reg;
    return { code: k, name: c.name || inv.name || (reg && reg.name) || k, manager: c.manager || "", province: c.province || "", title: c.title ? quiz.titleOf(c) : "", registered: !!reg, cancelled, taken: !!t, pct: t && t.pct != null ? Math.round(t.pct) : null, passed: t ? (typeof t.passed === "boolean" || t.passed === null ? t.passed : quiz.passState(t.pct, settings)) : null }; // dùng kết quả đạt/chưa đạt đã chấm theo ngưỡng của chính đề thi, không tính lại bằng cài đặt chung
  }).filter((r) => cmap.has(r.code) && !(p.excluded && p.excluded[r.code]) && (opt && opt.keepTest ? true : !testCodes.has(r.code) && !TEST_NAME.test(r.name)));
  const topics = {}; Object.keys(R.answers || {}).forEach((k) => { if (R.regs[k] || R.regs[k.toLowerCase()]) ((R.answers[k] || {}).opts || []).forEach((o) => { topics[o] = (topics[o] || 0) + 1; }); });
  const inCodes = new Set(rows.map((r) => r.code)); // chỉ tính kỳ vọng của người trong báo cáo
  const tmap = {}; Object.keys(R.answers || {}).forEach((k) => { if (inCodes.has(up(k))) ((R.answers[k] || {}).opts || []).forEach((o) => { tmap[o] = (tmap[o] || 0) + 1; }); });
  rows.forEach((r) => { r.opts = (R.answers[r.code] || R.answers[r.code.toLowerCase()] || {}).opts || []; });
  const survey = await surveyRows(p).catch(() => []);
  return { program: p, rows, survey, passScore: settings && quiz.passScoreOf ? quiz.passScoreOf(settings) : null };
}
function stats(rows) {
  const n = rows.length, reg = rows.filter((r) => r.registered), tk = rows.filter((r) => r.taken), scored = tk.filter((r) => r.pct != null), pass = tk.filter((r) => r.passed === true);
  return {
    invited: n, registered: reg.length, taken: tk.length, regRate: pct(reg.length, n), takeRate: pct(tk.length, reg.length || n),
    avg: scored.length ? Math.round(scored.reduce((a, r) => a + r.pct, 0) / scored.length) : null,
    pass: pass.length, graded: tk.filter((r) => typeof r.passed === "boolean").length, passRate: tk.some((r) => typeof r.passed === "boolean") ? pct(pass.length, tk.filter((r) => typeof r.passed === "boolean").length) : null, // bài không đặt ngưỡng đạt: không có tỷ lệ đạt (không hiện 0%)
    notReg: rows.filter((r) => !r.registered && !r.cancelled), notTaken: reg.filter((r) => !r.taken), failed: tk.filter((r) => r.passed === false), cancelled: rows.filter((r) => r.cancelled)
  };
}
// Người nhận: TOÀN BỘ ASM của ngành mà chương trình nhắm tới (đối tượng SR1/ASM1 -> ASM 1; SR2/ASM2 -> ASM 2), lấy từ Hồ sơ
// nhân viên (còn làm việc, có email). Chương trình không gắn ngành (vd PC, tất cả nhân viên): như cũ, mọi quản lí trong danh sách người xem.
// Mọi người nhận đều nhận bản tổng hợp toàn chương trình.
const REPORT_CC = ["hoan.hoang@karofi.vn", "tuan.pham@karofi.com"]; // luôn CC khi gửi báo cáo cho quản lí
const RP_MAIL = /^\S+@\S+\.\S+$/;
function reportNganh(p) { return Array.from(new Set(((p && p.target) || []).map((t) => (/^(?:SR|ASM)([12])$/.exec(String(t)) || [])[1]).filter(Boolean))).sort(); }
async function recipients(data) {
  const ng = reportNganh(data && data.program), want = new Set(ng.map((n) => "ASM" + n));
  const viewers = ng.length
    ? (await quiz.getCandidates()).filter((c) => c && !quiz.isLeft(c) && want.has(P.titleKey(c.title)) && RP_MAIL.test(String(c.email || "").trim())).map((c) => ({ email: c.email, name: c.name || "", title: quiz.titleOf(c) }))
    : (await quiz.getViewers()).filter((v) => v && RP_MAIL.test(String(v.email || "").trim()));
  const cands = new Map((await quiz.getCandidates()).map((c) => [up(c.code), c]));
  const out = [];
  // Mọi người nhận cùng một bản nên chỉ nhờ AI gom phản hồi MỘT lần (trước đây gọi lại cho từng người, 6 ASM là quá 45 giây và máy chủ ngắt)
  const survey = viewers.length ? await enrich(surveyStats(data.survey || [], null)) : null;
  for (const v of viewers) {
    const admin = true; // mọi quản lí nhận bản toàn chương trình (có bảng theo từng quản lí)
    const rows = data.rows;
    out.push({ email: String(v.email).trim().toLowerCase(), name: v.name || "", title: v.title || "", admin, rows, n: rows.length, survey });
  }
  const seen = new Set(); return out.filter((r) => (seen.has(r.email) ? false : (seen.add(r.email), true)));
}


// ---- Khảo sát sau đào tạo (dùng hệ thống khảo sát có sẵn /kiemtra/ks=<mã>) ----
const surveyCode = (p) => "dt-" + String(p.id).toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 30);
function surveyTemplate(p) {
  const q = (id, type, text, extra) => Object.assign({ id, type, text, required: true }, extra || {});
  const reason = (id, of, label) => q(id, "text", "Lý do Anh/Chị chấm từ 3 điểm trở xuống cho mục “" + label + "” là gì?", { multiline: true, maxLen: 500, minWords: 10, placeholder: "Nhập ít nhất 10 từ", showIf: { mode: "all", rules: [{ q: of, op: "lte", v: 3 }] } }); // chấm từ 3 điểm trở xuống: bắt buộc nhập lý do
  const sp = String(p.speaker || "").split(/[,;\n]| và /).map((x) => x.trim()).filter(Boolean).slice(0, 8);
  // Cùng bộ câu hỏi với phiếu "[KDGT] KHẢO SÁT SAU ĐÀO TẠO" đang dùng
  return {
    code: surveyCode(p), title: "[KDGT] Khảo sát sau đào tạo: " + (p.title || ""), identity: "none", showProgress: true, flow: "auto", open: true,
    description: "Cảm ơn Anh/Chị đã tham gia chương trình. Khảo sát chỉ mất khoảng 2 phút; ý kiến của Anh/Chị giúp Phòng Đào tạo cải thiện các chương trình tiếp theo.",
    thanks: "Cảm ơn Anh/Chị đã dành thời gian đánh giá chương trình!",
    questions: [
      q("q1", "multi", "Tên giảng viên/người hướng dẫn:", sp.length >= 2 ? { options: sp, allowOther: true, min: 1 } : { options: [sp[0] || "Đào tạo Kinh doanh", "Giảng viên khác"], allowOther: false, min: 1 }),
      q("q2", "single", "Tên chương trình:", { options: [p.title || "Chương trình đào tạo", "Chương trình khác"], allowOther: false }),
      q("q3", "date", "Ngày tổ chức chương trình:"),
      q("q4", "rating", "Anh/Chị đánh giá công tác tổ chức khóa học (thời gian, tài liệu, hậu cần…) như thế nào?", { max: 5, low: "Chưa tốt", high: "Rất tốt" }),
      reason("q4r", "q4", "Công tác tổ chức"),
      q("q5", "rating", "Anh/Chị đánh giá giảng viên về khả năng truyền đạt, tính thực tế và mức độ tương tác như thế nào?", { max: 5, low: "Chưa tốt", high: "Rất tốt" }),
      reason("q5r", "q5", "Giảng viên"),
      q("q6", "rating", "Anh/Chị đánh giá mức độ hữu ích của nội dung đào tạo đối với công việc như thế nào?", { max: 5, low: "Ít hữu ích", high: "Rất hữu ích" }),
      reason("q6r", "q6", "Nội dung đào tạo"),
      q("q7", "text", "Nội dung nào anh/chị thấy áp dụng được vào công việc?", { multiline: true, maxLen: 800 }),
      q("q8", "text", "Một điểm Anh/chị cảm thấy cần cải thiện nhất trong chương trình:", { multiline: true, maxLen: 800 }),
      q("q9", "text", "Chủ đề đào tạo anh/chị mong muốn tiếp theo?", { maxLen: 200 })
    ]
  };
}
// Tự tạo khảo sát sau đào tạo cho chương trình (không ghi đè nếu đã có). Gọi khi lưu chương trình mới và khi mở chi tiết chương trình cũ.
async function ensureSurvey(p) {
  const ks = require("./survey"), t = surveyTemplate(p), old = await ks.getSurvey(t.code);
  if (old) {
    if (String(old.updatedBy || "").indexOf("program:") === 0 && old.tv !== 2 && !(await ks.countResponses(t.code).catch(() => 1))) { // bản mẫu cũ chưa có phiếu nào: cập nhật câu hỏi theo mẫu mới
      old.questions = ks.cleanQuestions(t.questions); old.title = t.title; old.tv = 2; old.updatedAt = Date.now(); await store.put(ks.surveyKey(t.code), old);
    }
    if (old.identity === "emp") { // khảo sát tự tạo trước đây hỏi mã nhân viên: chuyển sang ẩn danh (phiếu đã gửi giữ nguyên)
      old.identity = "none"; old.updatedAt = Date.now(); await store.put(ks.surveyKey(t.code), old);
    }
    const have = new Set((old.questions || []).map((x) => x.id)), miss = t.questions.filter((x) => /^q[456]r$/.test(x.id) && !have.has(x.id));
    if (miss.length && String(old.updatedBy || "").indexOf("program:") === 0) { // khảo sát đã tạo từ trước: chèn câu lý do ngay sau câu chấm điểm, không đụng phiếu đã nộp
      const qs = (old.questions || []).slice();
      miss.forEach((m) => { const at = qs.findIndex((x) => x.id === m.id.replace("r", "")); qs.splice(at < 0 ? qs.length : at + 1, 0, m); });
      old.questions = ks.cleanQuestions(qs); old.updatedAt = Date.now(); await store.put(ks.surveyKey(t.code), old);
    }
    return { code: t.code, existed: true };
  }
  const questions = ks.cleanQuestions(t.questions);
  await store.put(ks.surveyKey(t.code), { code: t.code, title: t.title, questions, description: t.description, thanks: t.thanks, identity: "none", audience: null, showProgress: true, flow: "auto", open: true, openAt: 0, closeAt: 0, maxResponses: 1000000, createdAt: Date.now(), updatedAt: Date.now(), updatedBy: "program:" + p.id, tv: 2 });
  return { code: t.code, existed: false };
}
// Khảo sát sau đào tạo KHÔNG hỏi lại tên giảng viên, tên chương trình, ngày tổ chức: hệ thống lấy từ chính chương trình và tự ghi vào phiếu.
// Câu hỏi vẫn nằm trong cấu hình (kết quả và phiếu cũ giữ nguyên), chỉ không hiện cho người làm.
// Trả về { hide: [id câu ẩn], answers, others, facts: [[nhãn, giá trị]] } hoặc null nếu khảo sát không thuộc chương trình nào.
async function surveyAuto(s) {
  const code = String((s && s.code) || ""); if (code.indexOf("dt-") !== 0) return null;
  const p = (await P.list()).find((x) => surveyCode(x) === code); if (!p) return null;
  const qs = s.questions || [], used = new Set(), out = { hide: [], answers: {}, others: {}, facts: [] }, lc = (v) => String(v || "").replace(/\s+/g, " ").trim().toLowerCase();
  qs.forEach((q) => ["showIf", "endIf"].forEach((k) => ((q[k] && q[k].rules) || []).forEach((r) => used.add(r.q)))); // câu đang làm điều kiện cho câu khác thì vẫn phải hỏi
  const speakers = String(p.speaker || "").split(/[,;\n]| và /).map((x) => x.trim()).filter(Boolean).slice(0, 8), names = speakers.length ? speakers : ["Đào tạo Kinh doanh"];
  const date = p.startAt ? new Date(p.startAt + 7 * 3600e3).toISOString().slice(0, 10) : ""; // ngày theo giờ Việt Nam
  qs.forEach((q) => {
    if (used.has(q.id)) return;
    const text = lc(q.text), choice = q.type === "single" || q.type === "multi", at = (n) => (q.options || []).findIndex((o) => lc(o) === lc(n));
    if ((choice || q.type === "text") && /^(họ )?tên (giảng viên|người hướng dẫn)/.test(text)) {
      out.hide.push(q.id);
      if (q.type === "text") { out.answers[q.id] = names.join(", "); return; }
      const hit = names.map(at).filter((i) => i >= 0), miss = names.filter((n) => at(n) < 0);
      if (miss.length && q.allowOther && (q.type === "multi" || !hit.length)) { hit.push(q.options.length); out.others[q.id] = miss.join(", ").slice(0, 200); }
      if (hit.length) out.answers[q.id] = q.type === "multi" ? Array.from(new Set(hit)).sort((a, b) => a - b) : hit[0];
    } else if ((choice || q.type === "text") && /^tên (chương trình|khóa|khoá)/.test(text)) {
      out.hide.push(q.id);
      if (q.type === "text") { out.answers[q.id] = p.title || ""; return; }
      const i = Math.max(0, at(p.title)); out.answers[q.id] = q.type === "multi" ? [i] : i; // chương trình đổi tên sau khi tạo khảo sát: mục đầu vẫn là chương trình này
    } else if (q.type === "date" && /^ngày (tổ chức|khảo sát|đào tạo|học|diễn ra)/.test(text)) {
      out.hide.push(q.id); if (date) out.answers[q.id] = date;
    }
  });
  if (qs.filter((q) => q.type !== "section" && !out.hide.includes(q.id)).length < 1) return null; // không để phiếu trống
  if (out.hide.length) out.facts = [["Chương trình", p.title || ""], ["Giảng viên", names.join(", ")], ["Ngày tổ chức", date ? date.split("-").reverse().join("/") : ""]].filter((x) => x[1]);
  return out;
}
// Link khảo sát sau đào tạo để MỜI thí sinh ngay sau khi nộp bài kiểm tra của chương trình (màn kết quả /kiemtra/).
// Đề thuộc chương trình nào thì mời khảo sát của chính chương trình đó (p.examId === examId; mã khảo sát dt-<id chương trình>).
// Khảo sát chưa có thì tạo theo mẫu; khảo sát đang đóng / chưa mở thì không mời (trả ""). Đề không gắn chương trình: "".
async function surveyUrlForExam(examId, empCode) { // empCode: mã NV người vừa làm bài -> link mang mã nhận diện (ks.whoToken)
  const id = String(examId || "").trim(); if (!id) return "";
  let p = (await P.list()).find((x) => String(x.examId || "") === id);
  if (!p) { // đề tạo từ luồng kế hoạch tháng (dt-YYYY-MM-n): tìm chương trình qua luồng
    const m = /^dt-(\d{4}-\d{2})-(\d+)$/.exec(id);
    if (m) { try { const fl = await require("./trainflow").load(m[1]), it = fl && (fl.items || []).find((x) => x && x.examId === id); if (it && it.programId) p = await P.get(it.programId); } catch (e) { /* bỏ qua */ } }
  }
  if (!p) return "";
  await ensureSurvey(p);
  const ks = require("./survey"), code = surveyCode(p), s = await ks.getSurvey(code);
  if (!s || ks.state(s) !== "open") return "";
  const w = empCode ? ks.whoToken(code, empCode) : "";
  return (require("./config").cfg().appUrl || "https://kh.io.vn").replace(/\/+$/, "") + "/kiemtra/ks=" + code + (w ? "?w=" + w : "");
}
async function surveyRows(p) {
  const ks = require("./survey"), code = surveyCode(p), pre = ks.respPrefix(code), names = await store.list(pre).catch(() => []), rows = [];
  for (let i = 0; i < names.length; i += 25) (await Promise.all(names.slice(i, i + 25).map((n) => store.get(n).catch(() => null)))).forEach((x) => x && !x.excluded && rows.push(x)); // phiếu bị ẩn (thiếu dữ liệu) không tính vào điểm báo cáo
  return rows;
}
// Tổng hợp theo tập mã nhân viên (quản lí chỉ thấy phản hồi của nhân viên mình)
function surveyStats(resp, codeSet) {
  const rs = resp.filter((r) => !codeSet || !r.empId || codeSet.has(up(r.empId))), A = (r, id) => (r.answers || {})[id];
  const avg = (id) => { const v = rs.map((r) => A(r, id)).filter((x) => Number.isFinite(x)); return v.length ? Math.round((100 * v.reduce((a, b) => a + b, 0)) / v.length) / 100 : null; };
  const txt = (id) => rs.map((r) => String(A(r, id) || "").replace(/\s+/g, " ").trim()).filter((x) => x.length > 1);
  const tally = (arr) => { const t = {}, nm = {}; arr.forEach((x) => { const k = x.toLowerCase().replace(/[.,;!]+$/g, ""); t[k] = (t[k] || 0) + 1; nm[k] = nm[k] || x; }); return Object.keys(t).map((k) => [nm[k], t[k]]).sort((a, b) => b[1] - a[1]); };
  return { n: rs.length, org: avg("q4"), ins: avg("q5"), use: avg("q6"), apply: tally(txt("q7")).slice(0, 6), improve: tally(txt("q8").concat(txt("q4r"), txt("q5r"), txt("q6r"))).slice(0, 6), next: tally(txt("q9")).slice(0, 8), raw: { apply: txt("q7").slice(0, 60), improve: txt("q8").concat(txt("q4r"), txt("q5r"), txt("q6r")).slice(0, 60), next: txt("q9").slice(0, 60) } };
}

// Gom phản hồi tự do thành nhóm chủ đề (tiêu đề + mô tả + biểu tượng) để thư đúng mẫu. AI chỉ GOM và VIẾT LẠI ý đã có, số người tính từ chỉ số phiếu (không để AI tự đếm); lỗi AI thì dùng bản đếm chữ.
const GICONS = ["clock", "chat", "book", "wifi", "thumb", "cap", "drop", "users", "board", "star", "heart", "box", "home", "snow", "chart", "shield", "grid"];
const ICKEY = [[/thời lượng|dài|thời gian|giờ/i, "clock"], [/tương tác|hỏi đáp|trao đổi|thảo luận|giải đáp/i, "chat"], [/chuyên sâu|tài liệu|kiến thức|bài giảng/i, "book"], [/âm thanh|đường truyền|mạng|kỹ thuật|kết nối/i, "wifi"], [/nước|lọc|hydro|kiềm/i, "drop"], [/mới|model/i, "box"], [/gia dụng|nồi|quạt|máy sinh tố/i, "home"], [/điều hòa|điều hoà|lạnh/i, "snow"], [/kỹ năng|bán hàng|doanh số|tư vấn/i, "chart"], [/bảo hành|an toàn/i, "shield"], [/bếp/i, "grid"], [/giảng viên|truyền đạt/i, "board"], [/tổ chức|chu đáo/i, "heart"]];
const iconFor = (t, i) => { const x = ICKEY.find((k) => k[0].test(t)); return x ? x[1] : GICONS[(i * 3 + 1) % GICONS.length]; };
async function enrich(sv) {
  if (!sv || !sv.n || !sv.raw) return sv;
  const R = sv.raw, mk = (a) => a.map((x, i) => (i + 1) + ". " + x.slice(0, 220)).join("\n");
  const fb = (arr, d) => arr.map((x, i) => ({ t: x[0].slice(0, 90), d: "", n: x[1], ic: iconFor(x[0], i) })).slice(0, d);
  sv.th = { improve: fb(sv.improve, 5), apply: fb(sv.apply, 6), next: sv.next.map((x, i) => ({ l: x[0].slice(0, 60), n: x[1], ic: iconFor(x[0], i) })).slice(0, 8) };
  if (!R.apply.length && !R.improve.length && !R.next.length) return sv;
  try {
    const llm = require("./llm");
    const raw = await llm.chat([{ role: "system", content: "Bạn tổng hợp phản hồi khảo sát sau đào tạo bằng tiếng Việt. Chỉ dùng ý có trong phản hồi, không bịa. CHỈ trả về JSON: {\"improve\":[{\"t\":\"tiêu đề 2-6 từ\",\"d\":\"mô tả 1 câu ngắn dưới 20 từ\",\"ic\":\"một trong: " + GICONS.join(",") + "\",\"idx\":[số thứ tự phản hồi thuộc nhóm]}],\"apply\":[...cùng dạng],\"next\":[{\"l\":\"tên chủ đề ngắn\",\"ic\":\"...\",\"idx\":[...]}]}. improve tối đa 3 nhóm, apply tối đa 3, next tối đa 3, sắp theo số phản hồi giảm dần. Mỗi phản hồi thuộc tối đa một nhóm; bỏ phản hồi vô nghĩa. Không dùng từ 'học viên', dùng 'người tham gia' hoặc 'nhân viên'." },
      { role: "user", content: "PHẢN HỒI VỀ ĐIỂM CẦN CẢI THIỆN:\n" + mk(R.improve) + "\n\nNỘI DUNG ÁP DỤNG ĐƯỢC VÀO CÔNG VIỆC:\n" + mk(R.apply) + "\n\nCHỦ ĐỀ MONG MUỐN TIẾP THEO:\n" + mk(R.next) }], { temperature: 0.2, max_tokens: 1800, json: true, timeoutMs: 25000, task: "report" });
    const j = JSON.parse((/\{[\s\S]*\}/.exec(raw) || ["{}"])[0]), ok = (ic, t, i) => (GICONS.indexOf(ic) >= 0 ? ic : iconFor(t, i));
    const cnt = (g, src) => new Set((Array.isArray(g.idx) ? g.idx : []).map(Number).filter((k) => k >= 1 && k <= src.length)).size;
    const conv = (arr, src, max, wd) => (Array.isArray(arr) ? arr : []).map((g, i) => ({ t: String((wd ? g.t : g.l) || "").slice(0, 90), d: wd ? String(g.d || "").slice(0, 160) : "", n: cnt(g, src), ic: ok(g.ic, String(g.t || g.l || ""), i) })).filter((x) => x.t && x.n > 0).sort((a, b) => b.n - a.n).slice(0, max);
    const im = conv(j.improve, R.improve, 3, true), ap = conv(j.apply, R.apply, 3, true), nx = conv(j.next, R.next, 3, false).map((x) => ({ l: x.t, n: x.n, ic: x.ic }));
    if (im.length) sv.th.improve = im; if (ap.length) sv.th.apply = ap; if (nx.length) sv.th.next = nx;
  } catch (e) { /* giữ bản đếm chữ */ }
  return sv;
}
// ---- Giao diện thư: theo mẫu "Thư cảm ơn" (nền xanh nhạt, dải KẾT QUẢ xanh đậm, 3 ô thông tin) ----
const BR = { navy: "#0A3D91", brand: "#0F58C0", soft: "#EAF3FF", line: "#D5E4F7", ink: "#1B2F55", muted: "#5B6F8F", ok: "#12A05A", bad: "#D23A3A", warn: "#E08A00" };
const FONT = "'Be Vietnam Pro','Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif";
const dateVN = (ms) => { const d = new Date(ms + 7 * 3600e3), q = (n) => String(n).padStart(2, "0"); return q(d.getUTCDate()) + "/" + q(d.getUTCMonth() + 1) + "/" + d.getUTCFullYear(); };
// SVG icon bị nhiều ứng dụng thư chặn, nên dùng chữ số lớn + vòng tròn màu (an toàn mọi ứng dụng thư)
const kpiCell = (label, sub, val, unit, color, last) => '<td width="25%" valign="top" align="center" style="padding:18px 8px 16px;' + (last ? "" : "border-right:1px solid " + BR.line + ";") + '"><div style="width:34px;height:4px;border-radius:2px;background:' + BR.brand + ';margin:0 auto 12px"></div><div style="font-size:13px;font-weight:700;color:' + BR.ink + ';line-height:1.35">' + esc(label) + '</div><div style="font-size:11.5px;color:' + BR.muted + ';min-height:30px;line-height:1.35;margin-top:2px">' + esc(sub) + '</div><div style="margin-top:6px;font-size:34px;font-weight:800;color:' + (color || BR.brand) + ';line-height:1">' + esc(val) + (unit ? '<span style="font-size:14px;font-weight:600;color:' + BR.muted + '"> ' + esc(unit) + "</span>" : "") + "</div></td>";
const panel = (title, body) => '<div style="background:#fff;border:1px solid ' + BR.line + ';border-radius:14px;overflow:hidden;margin:16px 0 0"><div style="background:' + BR.brand + ';color:#fff;font-size:13px;font-weight:800;letter-spacing:.03em;padding:10px 16px;text-transform:uppercase">' + title + '</div><div style="padding:6px 16px 12px">' + body + "</div></div>";
const who = (r) => '<b style="color:' + BR.brand + '">' + esc(r.name) + '</b> <span style="color:' + BR.muted + ';font-size:12.5px">· ' + esc(r.code) + (r.manager ? " · " + esc(r.manager) : "") + (r.province ? " · " + esc(r.province) : "") + "</span>";
const listRows = (arr, extra) => arr.slice(0, 40).map((r) => '<div style="padding:8px 0;border-bottom:1px solid ' + BR.line + ';font-size:13.5px;color:' + BR.ink + '">' + who(r) + (extra ? extra(r) : "") + "</div>").join("") + (arr.length > 40 ? '<div style="font-size:12px;color:' + BR.muted + ';padding-top:8px">… và ' + (arr.length - 40) + " người khác.</div>" : "");
const cell = (t, o) => '<td ' + (o && o.c ? 'align="center" ' : "") + 'style="padding:9px 6px;border-bottom:1px solid ' + BR.line + ";" + ((o && o.s) || "") + '">' + t + "</td>";

// Chương trình do Đào tạo Kinh doanh GT tự tổ chức: chỉ gửi báo cáo (không có phần cảm ơn). Do đơn vị khác tổ chức: dùng đúng mẫu thư cảm ơn.
const isInternal = (p) => !p.org || /đ(à|a)o\s*t(ạ|a)o\s*kinh\s*doanh|d?đtkd|ddtkd/i.test(String(p.org));
function render(p, rcp) {
  const s = stats(rcp.rows), title = p.title || "Chương trình đào tạo", internal = isInternal(p), gr = internal ? "Kính gửi Anh/Chị," : "Thân gửi Anh/Chị,";
  const date = p.startAt ? dateVN(p.startAt) : "", speaker = String(p.speaker || "").trim(), orgName = String(p.org || "").trim();
  const scope = rcp.admin ? "toàn chương trình" : "nhân viên thuộc phạm vi của " + (rcp.name || "bạn");
  const subject = (internal ? "Báo cáo kết quả đào tạo: " : "Thư cảm ơn và báo cáo đào tạo: ") + title;
  const head = internal ? '<div style="text-align:center;font-size:25px;font-weight:800;letter-spacing:.04em;color:' + BR.navy + ';line-height:1.3;margin:0 0 16px">BÁO CÁO KẾT QUẢ ĐÀO TẠO</div>' : '<div style="text-align:center;font-family:Georgia,\'Times New Roman\',serif;font-style:italic;font-size:44px;color:#1E8FB5;line-height:1.2;margin:0 0 14px">Thư cảm ơn</div>';
  const avg10 = s.avg != null ? (s.avg / 10).toFixed(1).replace(/\.0$/, "") : "—";
  const intro = internal
    ? (date ? "Ngày " + date + ", " : "") + "ĐTKD đã tổ chức chương trình đào tạo <b><i>“" + esc(title) + "”</i></b>.<br><br>Nhằm tổng hợp kết quả triển khai và đánh giá hiệu quả chương trình, ĐTKD xin gửi Anh/Chị báo cáo với các nội dung cụ thể như sau:"
    : (date ? "Ngày " + date + ", c" : "C") + "hương trình đào tạo <b><i>“" + esc(title) + "”</i></b> đã được triển khai thành công" + (orgName ? " với sự hỗ trợ từ <b>" + esc(orgName) + "</b>" : "") + ".<br>Phòng Kinh doanh GT xin chân thành cảm ơn " + (speaker ? "<b>" + esc(speaker) + "</b> cùng " : "") + "các Anh/Chị đã hỗ trợ đào tạo nhiệt tình, góp phần giúp chương trình đạt hiệu quả tích cực.<br><br>Dưới đây là báo cáo chi tiết về chương trình:";
  // Ô số liệu kiểu thẻ: nhãn nhỏ, số lớn, thanh tiến độ mảnh (nếu có tỷ lệ), chú thích
  const bar = (v, color) => v == null ? '<div style="height:6px;line-height:6px;font-size:0;margin:9px 0 0">&nbsp;</div>' : '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:9px 0 0"><tr><td height="6" style="height:6px;line-height:6px;font-size:0;background:#E3EDFB;border-radius:3px"><table role="presentation" cellspacing="0" cellpadding="0" style="width:' + Math.max(3, Math.min(100, Math.round(v))) + '%"><tr><td height="6" style="height:6px;line-height:6px;font-size:0;background:' + (color || BR.brand) + ';border-radius:3px">&nbsp;</td></tr></table></td></tr></table>';
  const tile = (label, valHtml, sub, pctv, color, icon) => '<td class="kt" width="25%" valign="top" style="padding:5px"><div style="background:#fff;border:1px solid ' + BR.line + ';border-radius:14px;padding:14px 14px 13px">' + (icon ? '<img src="https://kh.io.vn/kiemtra/rp-ic' + icon + '.png" width="34" height="34" alt="" style="display:block;border:0;margin:0 0 8px">' : "") + '<div style="font-size:11.5px;font-weight:800;letter-spacing:.04em;text-transform:uppercase;color:' + BR.muted + ';line-height:1.35;height:32px">' + label + '</div><div style="margin-top:4px;font-size:32px;font-weight:800;color:' + (color || BR.brand) + ';line-height:1.05">' + valHtml + "</div>" + bar(pctv, color) + '<div style="margin-top:7px;font-size:12px;color:' + BR.muted + ';line-height:1.4;min-height:34px">' + sub + "</div></div></td>";
  const unit = (t) => '<span style="font-size:13px;font-weight:600;color:' + BR.muted + '"> ' + t + "</span>";
  const secHead = (t, sub) => '<table role="presentation" cellspacing="0" cellpadding="0" style="margin:22px 0 4px"><tr><td width="5" style="width:5px;background:' + BR.brand + ';border-radius:3px">&nbsp;</td><td style="padding-left:10px"><div style="font-size:16px;font-weight:800;letter-spacing:.03em;color:' + BR.navy + ';text-transform:uppercase;line-height:1.3">' + t + "</div>" + (sub ? '<div style="font-size:12px;color:' + BR.muted + ';margin-top:2px">' + sub + "</div>" : "") + "</td></tr></table>";
  const grid = (cells) => '<style>@media(max-width:600px){.kt{display:inline-block!important;vertical-align:top!important;width:50%!important;box-sizing:border-box!important}}</style><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 -5px;width:calc(100% + 10px)"><tr>' + cells + "</tr></table>";
  const stat = (label, valHtml, sub, color, last) => '<td class="ks" width="33%" valign="top" align="center" style="padding:16px 8px 14px;' + (last ? "" : "border-right:1px solid " + BR.line + ";") + '"><div style="font-size:11.5px;font-weight:800;letter-spacing:.04em;text-transform:uppercase;color:' + BR.muted + ';line-height:1.35;height:32px">' + label + '</div><div style="margin-top:4px;font-size:32px;font-weight:800;color:' + (color || BR.brand) + ';line-height:1.05">' + valHtml + '</div><div style="margin-top:6px;font-size:12px;color:' + BR.muted + ';line-height:1.4;min-height:34px">' + sub + "</div></td>";
  const kpis = secHead("Kết quả chương trình", "Tổng quan số lượng tham gia và bài kiểm tra") +
    '<style>@media(max-width:600px){.ks{display:block!important;width:100%!important;box-sizing:border-box!important;border-right:0!important;border-bottom:1px solid ' + BR.line + '!important}}</style><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#fff;border:1px solid ' + BR.line + ';border-radius:14px"><tr>' +
    stat("Số đăng ký", esc(String(s.registered)) + unit("người"), s.regRate != null ? s.regRate + "% số được mời" : "") +
    stat("Số tham gia thực tế", esc(String(s.taken)) + unit("người"), s.takeRate != null ? s.takeRate + "% số đăng ký (đã làm bài kiểm tra)" : "") +
    stat("Điểm trung bình bài kiểm tra", avg10 + unit("/ 10"), s.passRate != null ? s.passRate + "% đạt yêu cầu (" + s.pass + "/" + s.graded + " người)" : "bài không đặt điểm đạt", s.passRate != null && s.passRate < 60 ? BR.bad : BR.brand, true) + "</tr></table>";
  let byMgr = "";
  if (rcp.admin) {
    const g = {}; rcp.rows.forEach((r) => { const m = r.manager || "(chưa có quản lí)"; (g[m] = g[m] || []).push(r); });
    const lines = Object.keys(g).sort().map((m) => "<tr>" + cell("<b>" + esc(m) + "</b>") + cell('<b style="color:' + BR.brand + '">' + stats(g[m]).taken + "</b>", { c: 1 }) + "</tr>").join("");
    byMgr = panel("Số lượng tham gia theo từng quản lí", '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="font-size:13.5px;color:' + BR.ink + '"><tr style="font-size:12px;color:' + BR.muted + '"><td style="padding:8px 6px">Quản lí</td><td align="center">Số lượng tham gia</td></tr>' + lines + "</table>");
  }
  const hasSv = !!(rcp.survey && rcp.survey.n), sv = hasSv ? rcp.survey : { n: 0, org: null, ins: null, use: null, th: null }, stars = (v) => { const k = Math.max(0, Math.min(5, Math.round(v))); return '<div style="margin-top:8px;font-size:17px;letter-spacing:3px;color:' + BR.brand + '">' + "★".repeat(k) + '<span style="color:#C5D6EE">' + "★".repeat(5 - k) + "</span></div>"; };
  const IC = (n) => n;
  const r5 = (v) => (v != null ? v.toFixed(2) : "—") + unit("/ 5");
  const svVals = [sv.org, sv.ins, sv.use].filter((v) => v != null), svAvg = svVals.length ? svVals.reduce((x, y) => x + y, 0) / svVals.length : null; // điểm trung bình của 3 tiêu chí đánh giá khóa đào tạo
  const crit = (label, sub, v) => '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 14px"><tr><td style="font-size:13.5px;font-weight:700;color:' + BR.ink + '">' + label + ' <span style="font-weight:400;font-size:12px;color:' + BR.muted + '">' + sub + '</span></td><td align="right" style="font-size:18px;font-weight:800;color:' + BR.brand + ';white-space:nowrap">' + (v != null ? v.toFixed(2) : "—") + unit("/ 5") + "</td></tr></table>" + bar(v != null ? v * 20 : null).replace("margin:9px 0 0", "margin:-6px 0 16px");
  const evalBlock = secHead("Kết quả đánh giá chung", "Điểm từ phiếu khảo sát, thang 5") +
    '<style>@media(max-width:600px){.ev{display:block!important;width:100%!important;box-sizing:border-box!important}}</style><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#fff;border:1px solid ' + BR.line + ';border-radius:14px"><tr>' +
    '<td class="ev" width="34%" valign="middle" align="center" style="padding:20px 14px;background:' + BR.brand + ';background-image:linear-gradient(135deg,#0A3D91 0%,#2896FD 100%);border-radius:13px 0 0 13px;color:#fff"><div style="font-size:11.5px;font-weight:800;letter-spacing:.04em;text-transform:uppercase;line-height:1.35">Điểm trung bình khóa đào tạo</div><div style="margin-top:8px;font-size:44px;font-weight:800;line-height:1">' + (svAvg != null ? svAvg.toFixed(2) : "—") + '</div><div style="font-size:13px;opacity:.9;margin-top:4px">trên thang 5</div></td>' +
    '<td class="ev" valign="middle" style="padding:20px 20px 6px">' + crit("Công tác tổ chức", "thời gian, tài liệu, hậu cần", sv.org) + crit("Giảng viên", "truyền đạt, thực tế, tương tác", sv.ins) + crit("Nội dung", "hữu ích với công việc", sv.use) + "</td></tr></table>" +
    '<div style="font-size:12px;color:' + BR.muted + ';text-align:center;margin-top:6px">' + (hasSv ? "": "Chưa có phiếu khảo sát nào, các điểm đánh giá sẽ cập nhật khi có phản hồi.") + "</div>";
  const tp = {}; rcp.rows.forEach((r) => (r.opts || []).forEach((o) => { tp[o] = (tp[o] || 0) + 1; }));
  const tk = Object.keys(tp).sort((a, b) => tp[b] - tp[a]).slice(0, 6), mx = tk.length ? tp[tk[0]] : 1;
  const G = (n, w) => '<img src="https://kh.io.vn/kiemtra/rp-g-' + n + '.png" width="' + (w || 30) + '" height="' + (w || 30) + '" alt="" style="display:block;border:0">';
  const th = (sv && sv.th) || { improve: [], apply: [], next: [] };
  const col = (title, body) => '<td class="rc" width="33%" valign="top" style="background:#fff;border:1px solid ' + BR.line + ';border-radius:14px;padding:0"><div style="background:' + BR.brand + ';color:#fff;font-size:12.5px;font-weight:800;padding:11px 12px;text-transform:uppercase;line-height:1.35;height:36px;border-radius:13px 13px 0 0">' + title + '</div><div style="padding:6px 12px 10px">' + body + "</div></td>"; // cả 3 ô nằm cùng một hàng bảng nên tự cao bằng nhau
  const items = (arr) => (arr && arr.length ? arr.map((x, k) => '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="' + (k ? "border-top:1px solid " + BR.line + ";" : "") + '"><tr><td width="42" valign="top" style="padding:11px 0">' + G(x.ic, 30) + '</td><td valign="top" style="padding:10px 0 10px 8px"><div style="font-size:13.5px;font-weight:800;color:' + BR.brand + ';line-height:1.35;text-transform:uppercase">' + esc(x.t) + "</div>" + (x.d ? '<div style="font-size:12.5px;line-height:1.5;color:' + BR.ink + ';margin-top:2px">' + esc(x.d) + "</div>" : "") + "</td></tr></table>").join("") : '<div style="padding:14px 0;font-size:13px;color:' + BR.muted + '">Chưa có phản hồi.</div>');
  const bars = (arr) => (arr && arr.length ? arr.map((x) => '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:6px 0"><tr><td width="34" valign="middle" style="padding:4px 0">' + G(x.ic, 24) + '</td><td valign="middle" style="font-size:12.5px;line-height:1.4;color:' + BR.ink + ';padding:0 4px">' + esc(x.l) + "</td></tr></table>").join("") : '<div style="padding:14px 0;font-size:13px;color:' + BR.muted + '">Chưa có phản hồi.</div>');
  const svPanels = '<style>@media(max-width:600px){.rc{display:block!important;width:100%!important;box-sizing:border-box!important;margin:0 0 12px!important}}</style><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:16px -10px 0;width:calc(100% + 20px);border-collapse:separate;border-spacing:10px 0"><tr>' + col("Điểm cần cải thiện <span style=\"font-size:10.5px;text-transform:none;font-weight:600\">(phản hồi từ người tham gia)</span>", items(th.improve.slice(0, 3))) + col("Nội dung người tham gia tâm đắc nhất", items(th.apply.slice(0, 3))) + col("Chủ đề đào tạo mong muốn tiếp theo", bars((th.next && th.next.length ? th.next : tk.map((o, i) => ({ l: o, n: tp[o], ic: iconFor(o, i) }))).slice(0, 3))) + "</tr></table>";
  const topics = tk.length && !sv ? panel("Điều người tham gia kỳ vọng nhất", tk.map((o) => '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:8px 0;font-size:13px;color:' + BR.ink + '"><tr><td width="46%" style="padding-right:8px">' + esc(o) + '</td><td><div style="background:' + BR.brand + ';height:10px;border-radius:5px;width:' + Math.max(8, Math.round((100 * tp[o]) / mx)) + '%"></div></td><td width="28" align="right" style="font-weight:800;color:' + BR.brand + '">' + tp[o] + "</td></tr></table>").join("")) : "";
  const ptc = (t, c, a, ex) => (a.length ? panel('<span style="color:#fff">' + t + " (" + a.length + ")</span>", listRows(a, ex)).replace(BR.brand + ";color:#fff", c + ";color:#fff") : "");

  // Thông tin chương trình: thời gian, hình thức/địa điểm, giảng viên, đối tượng, mục tiêu và nội dung chính (lấy từ mô tả chương trình)
  const plain = (t) => String(t || "").replace(/\*\*(.+?)\*\*|~~(.+?)~~|__(.+?)__|_(.+?)_/g, (m, a, b, c, d) => a || b || c || d).trim();
  const lines = String(p.desc || "").split(/\r?\n/).map((x) => plain(x)).filter(Boolean), goal = (lines.find((l) => /^mục tiêu\s*:/i.test(l)) || "").replace(/^mục tiêu\s*:\s*/i, ""), bullets = lines.filter((l) => /^[-•+*✓✔]\s*/.test(l)).map((l) => l.replace(/^[-•+*✓✔]\s*/, "")).slice(0, 6);
  const aud = p.audience || (p.target && p.target.length ? P.targetText(p) : "");
  const irow = (k, v) => (v ? '<tr><td width="150" valign="top" style="padding:9px 14px;border-bottom:1px solid ' + BR.line + ';font-size:12.5px;font-weight:800;color:' + BR.brand + ';text-transform:uppercase;letter-spacing:.02em">' + k + '</td><td style="padding:9px 14px;border-bottom:1px solid ' + BR.line + ';font-size:13.5px;line-height:1.55;color:' + BR.ink + '">' + v + "</td></tr>" : "");
  const infoRows = irow("Thời gian", esc(p.when || (date ? "Ngày " + date : ""))) + irow("Hình thức / địa điểm", esc(String(p.where || "").replace(/\s*\|\s*/g, " · "))) + irow("Giảng viên", esc(speaker)) + irow("Đối tượng", esc(aud)) + irow("Mục tiêu", esc(goal)) + irow("Nội dung chính", bullets.length ? bullets.map((b) => '<div style="padding:2px 0">• ' + esc(b) + "</div>").join("") : "");
  const info = infoRows ? '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#fff;border:1px solid ' + BR.line + ';border-radius:14px;margin:0 0 18px;overflow:hidden">' + infoRows + "</table>" : "";
  const followUp = !internal && speaker ? '<p style="margin:22px 0 0;font-size:14.5px;line-height:1.65;color:' + BR.ink + '">Để hỗ trợ đội ngũ nhân sự có thêm tài liệu học tập và chủ động tra cứu sau đào tạo, rất mong <b>' + esc(speaker) + "</b> hỗ trợ đóng gói và chia sẻ bộ tài liệu chương trình để mọi người thuận tiện tham khảo và áp dụng trong công việc.</p>" : "";
  const closing = internal ? "" : "Chân thành cảm ơn và mong tiếp tục nhận được đồng hành của anh chị trong những chương trình tiếp theo!";
  const viewUrl = ((require("./config").cfg().appUrl || "https://kh.io.vn").replace(/\/+$/, "")) + "/kiemtra/ks-admin?xem=" + surveyCode(p);
  const viewLine = hasSv ? '<p style="margin:8px 0 0;font-size:12px;line-height:1.6;color:' + BR.muted + ';text-align:center">Xem kết quả khảo sát chi tiết: <a href="' + esc(viewUrl) + '" style="color:' + BR.brand + ';font-weight:700;text-decoration:underline">Mở kết quả khảo sát</a></p>' : "";
  const html = '<!doctype html><html><body style="margin:0;background:#E6F0FC;font-family:' + FONT + ';color:' + BR.ink + '"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:22px 10px"><table role="presentation" width="760" cellspacing="0" cellpadding="0" style="max-width:760px;width:100%;background:linear-gradient(180deg,#F4F9FF,#DCEBFB);border:2px solid #9CC4F2;border-radius:22px"><tr><td style="padding:26px 28px 28px">' +
    (rcp.demo ? '<div style="margin:0 0 12px;padding:8px 12px;border:1px dashed #E08A00;border-radius:10px;background:#FFF6E6;color:#8A5A00;font-size:12.5px;text-align:center">BẢN DỰNG MẪU: phần đánh giá khảo sát đang dùng số liệu minh hoạ vì chương trình chưa có phiếu nào. Thư gửi thật dùng số liệu thật.</div>' : "") + head +
    '<p style="margin:0 0 12px;font-size:15px;font-weight:700;font-style:italic;color:' + BR.navy + '">' + esc(gr) + '</p><p style="margin:0 0 18px;font-size:14.5px;line-height:1.65;color:' + BR.ink + '">' + intro + "</p>" + info +
    kpis +
    evalBlock + svPanels + '<p style="margin:16px 0 0;font-size:14px;line-height:1.6;color:' + BR.ink + ';text-align:center;font-weight:700;font-style:italic">Thông tin chi tiết về kết quả chương trình, Anh/Chị vui lòng tham khảo tại file báo cáo đính kèm.</p>' + viewLine + topics +
    (rcp.admin ? "" : '<p style="margin:16px 0 0;font-size:12px;color:' + BR.muted + '">Số liệu đăng ký, làm bài tính cho ' + esc(scope) + ". Khảo sát sau đào tạo là ẩn danh nên điểm đánh giá tính chung cho cả chương trình.</p>") + followUp + (closing ? '<p style="margin:22px 0 0;font-size:14.5px;line-height:1.65;font-weight:700;font-style:italic;color:' + BR.navy + '">' + closing + '</p>' : "") + '<p style="margin:14px 0 0;font-size:13.5px;font-weight:700;color:' + BR.ink + '">Trân trọng,<br>ĐÀO TẠO KINH DOANH – KÊNH GT</p>' + '<p style="margin:22px 0 0;padding-top:12px;border-top:1px solid ' + BR.line + ';font-size:11.5px;line-height:1.5;color:' + BR.muted + ';text-align:center">Email được gửi tự động từ hệ thống đào tạo. Anh/Chị vui lòng không phản hồi (Reply) email này.</p>' +
    "</td></tr></table></td></tr></table></body></html>";
  const L = (t, arr) => (arr.length ? "\n" + t + " (" + arr.length + "): " + arr.slice(0, 40).map((r) => r.name + " (" + r.code + ")").join(", ") : "");
  const text = gr + "\n" + (internal ? "Báo cáo chương trình \"" + title + "\"" : "Cảm ơn Anh/Chị đã đồng hành chương trình \"" + title + "\"") + ", tính cho " + scope + ":\n- Nhân sự thuộc đối tượng: " + s.invited + "\n- Số đăng ký: " + s.registered + "\n- Số tham gia thực tế (đã làm bài): " + s.taken + "\n- Điểm trung bình: " + (s.avg != null ? avg10 + "/10" : "chưa có") + (s.passRate != null ? " (" + s.passRate + "% đạt)" : "") + "\nThông tin chi tiết về kết quả chương trình, Anh/Chị vui lòng tham khảo tại file báo cáo đính kèm.\n\nTrân trọng,\nĐÀO TẠO KINH DOANH – KÊNH GT\n\nEmail được gửi tự động từ hệ thống đào tạo. Anh/Chị vui lòng không phản hồi (Reply) email này.";
  return { subject, html, text, internal, stats: { invited: s.invited, registered: s.registered, taken: s.taken, avg: s.avg } };
}

// File Excel chi tiết đính kèm thư (mỗi người nhận một file đúng phạm vi của mình)
function xlsx(p, rcp) {
  const xm = require("./xlsxmini"), st = stats(rcp.rows), pad = (n) => String(n).padStart(2, "0");
  const d = new Date(Date.now() + 7 * 3600e3), stamp = pad(d.getUTCDate()) + "/" + pad(d.getUTCMonth() + 1) + "/" + d.getUTCFullYear();
  const table = (title, sheetName, head, rows, centerFrom) => {
    const n = head.length, w = head.map((h, c) => { let m = String(h).length; rows.slice(0, 300).forEach((r) => { m = Math.max(m, String(r[c] == null ? "" : r[c]).length); }); return Math.max(8, Math.min(44, m + 3)); });
    const cn = (i) => String.fromCharCode(65 + i), last = cn(n - 1);
    const out = [{ h: 34, cells: [{ v: title, s: 1 }].concat(Array.from({ length: n - 1 }, () => ({ s: 1 }))) }, { h: 20, cells: [{ v: "Cập nhật " + stamp + " · " + (rcp.admin ? "toàn chương trình" : "phạm vi " + (rcp.name || "quản lí")), s: 9 }] }, {}, { h: 30, cells: head.map((h) => ({ v: h, s: 6 })) }];
    rows.forEach((r, i) => out.push({ cells: r.map((v, c) => ({ v: v == null ? "" : String(v), s: i % 2 ? (c >= centerFrom ? 8 : 7) : (c >= centerFrom ? 5 : 4) })) }));
    return { name: sheetName, widths: w, rows: out, merges: n > 1 ? ["A1:" + last + "1", "A2:" + last + "2"] : [], freeze: 4, filter: "A4:" + last + (4 + Math.max(rows.length, 1)) };
  };
  const sorted = rcp.rows.slice().sort((a, b) => String(a.manager).localeCompare(String(b.manager), "vi") || String(a.name).localeCompare(String(b.name), "vi"));
  const detail = table("Chi tiết tham gia: " + (p.title || ""), "Chi tiết", ["STT", "Mã NV", "Họ tên", "Chức danh", "Quản lí", "Tỉnh / Khu vực", "Đăng ký", "Tham gia (làm bài)", "Điểm (%)", "Kết quả"],
    sorted.map((r, i) => [i + 1, r.code, r.name, r.title, r.manager, r.province, r.registered ? "Có" : (r.cancelled ? "Đã hủy" : "Chưa"), r.taken ? "Có" : "Chưa", r.pct != null ? r.pct : "", r.passed === true ? "Đạt" : r.passed === false ? "Chưa đạt" : ""]), 6);
  const sheets = [detail];
  if (rcp.admin) {
    const g = {}; rcp.rows.forEach((r) => { const m = r.manager || "(chưa có quản lí)"; (g[m] = g[m] || []).push(r); });
    sheets.unshift(table("Số lượng tham gia theo quản lí: " + (p.title || ""), "Theo quản lí", ["Quản lí", "Thuộc đối tượng", "Số đăng ký", "Số tham gia thực tế"], Object.keys(g).sort((a, b) => a.localeCompare(b, "vi")).map((m) => { const x = stats(g[m]); return [m, x.invited, x.registered, x.taken]; }).concat([["Tổng", st.invited, st.registered, st.taken]]), 1));
  }
  const safe = String(p.title || "chuong-trinh").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50);
  return { filename: "Bao-cao-" + safe + ".xlsx", content: xm.build(sheets), contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" };
}
// File đính kèm thư báo cáo: "Danh sách tham gia" (những người đã làm bài), giống file xuất ở trang chương trình
function attendXlsx(p, rcp) {
  const xm = require("./xlsxmini"), pad = (n) => String(n).padStart(2, "0"), d = new Date(Date.now() + 7 * 3600e3);
  const stamp = pad(d.getUTCDate()) + "/" + pad(d.getUTCMonth() + 1) + "/" + d.getUTCFullYear() + " " + pad(d.getUTCHours()) + ":" + pad(d.getUTCMinutes());
  const taken = rcp.rows.filter((r) => r.taken), N = 6;
  const info = [["Chương trình", p.title || ""], ["Thời gian", p.when || ""], ["Hình thức / địa điểm", p.where || ""], ["Người chia sẻ", p.speaker || ""], ["Số người tham gia", taken.length]];
  const blank = () => ({ cells: [] }), fill = (n, s) => Array.from({ length: n }, () => ({ s }));
  const rows = [{ h: 34, cells: [{ v: "DANH SÁCH THAM GIA CHƯƠNG TRÌNH ĐÀO TẠO", s: 1 }].concat(fill(N - 1, 1)) }, { cells: [{ v: "Ngày xuất: " + stamp, s: 9 }] }, blank()];
  const merges = ["A1:F1"];
  info.forEach((x, i) => { rows.push({ h: 22, cells: [{ v: x[0], s: 3 }, { s: 3 }, { v: String(x[1]), s: 4 }].concat(fill(N - 3, 4)) }); merges.push("A" + (4 + i) + ":B" + (4 + i), "C" + (4 + i) + ":F" + (4 + i)); });
  rows.push(blank());
  rows.push({ h: 26, cells: ["STT", "Mã nhân viên", "Họ tên", "Khu vực", "Quản lý", "Ghi chú"].map((v) => ({ v, s: 6 })) });
  taken.forEach((r, i) => { const z = i % 2, L = z ? 7 : 4, C = z ? 8 : 5; rows.push({ cells: [{ v: String(i + 1), s: C }, { v: r.code, s: C }, { v: r.name, s: L }, { v: r.province || "", s: L }, { v: r.manager || "", s: L }, { v: "", s: L }] }); });
  const hr = 4 + info.length + 1;
  const key = String(p.examId || p.id || "").replace(/[^A-Za-z0-9_-]/g, "");
  return { filename: "Danh sach tham gia " + key + ".xlsx", content: xm.build([{ name: "Điểm danh", widths: [7, 16, 30, 20, 26, 28], rows, merges, freeze: hr, filter: "A" + hr + ":F" + (hr + Math.max(taken.length, 1)) }]), contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" };
}
async function sentLog(id) { return (await store.get(SENT_KEY(id)).catch(() => null)) || { sent: {} }; }
async function markSent(id, emails, by) { await store.update(SENT_KEY(id), (cur) => { const c = cur && cur.sent ? cur : { sent: {} }; emails.forEach((e) => { c.sent[e] = { at: Date.now(), by }; }); return c; }); }
// Số liệu khảo sát MẪU, chỉ dùng cho bản xem trước khi chưa có phiếu thật
function sampleSurvey() {
  return { n: 20, org: 4.91, ins: 4.96, use: 4.92, apply: [], improve: [], next: [], raw: { apply: [], improve: [], next: [] }, th: {
    improve: [{ t: "Thời lượng đào tạo", d: "Nhiều người tham gia góp ý thời gian đào tạo còn dài, ảnh hưởng đến công việc bán hàng tại cửa hàng.", n: 6, ic: "clock" }, { t: "Tăng tương tác & hỏi đáp", d: "Mong muốn có thêm thời gian trao đổi, giải đáp thắc mắc và tình huống thực tế.", n: 4, ic: "chat" }, { t: "Đào tạo chuyên sâu hơn", d: "Đề xuất đào sâu hơn về tính năng sản phẩm, công nghệ và các dòng sản phẩm mới.", n: 3, ic: "book" }, { t: "Chất lượng kỹ thuật", d: "Một số ý kiến về âm thanh, đường truyền mạng cần được cải thiện.", n: 2, ic: "wifi" }],
    apply: [{ t: "Kiến thức sản phẩm chuyên sâu", d: "Hiểu chi tiết về tính năng, công nghệ và hệ lõi lọc.", n: 8, ic: "cap" }, { t: "Hỗ trợ bán hàng thực tế", d: "Biết cách tư vấn cho khách, thêm kiến thức để bán hàng tốt hơn.", n: 6, ic: "users" }, { t: "Giảng viên tận tâm, nhiệt tình", d: "Truyền đạt dễ hiểu, chuyên sâu, giải thích rõ ràng, dễ áp dụng.", n: 5, ic: "board" }, { t: "Nội dung dễ hiểu, dễ áp dụng", d: "Ngắn gọn, dễ hiểu, nhiều kiến thức mới, tiếp thu khá tốt.", n: 4, ic: "star" }],
    next: [{ l: "Máy lọc nước / Hydro-ion kiềm", n: 21, ic: "drop" }, { l: "Sản phẩm mới / Model mới", n: 12, ic: "box" }, { l: "Gia dụng", n: 9, ic: "home" }, { l: "Điều hòa", n: 7, ic: "snow" }, { l: "Kỹ năng bán hàng", n: 7, ic: "chart" }, { l: "Bảo hành & kiến thức kỹ thuật", n: 6, ic: "shield" }] } };
}
module.exports = { surveyAuto, sampleSurvey, enrich, xlsx, attendXlsx, ensureSurvey, surveyUrlForExam, reportNganh, REPORT_CC, surveyTemplate, surveyCode, surveyStats, collect, recipients, render, stats, sentLog, markSent };
