// Chỉ quản trị viên: chương trình học (tạo / sửa / đóng / xoá), gửi email mời theo từng đợt nhỏ, xem danh sách đăng ký.
const { reply, guardConfigured, requireAjax, requireUserActive } = require("../_lib/http");
const { isAdmin, mailConfigured } = require("../_lib/config");
const store = require("../_lib/store");
const quiz = require("../_lib/quiz");
const P = require("../_lib/programs");
const mail = require("../_lib/mail");
const hisAppr = require("../_lib/hisapproval");
const SS = require("../_lib/sessions");

const BATCH = 25; // số email mỗi lần gọi (trang quản trị tự chia đợt) để không quá thời gian chạy của máy chủ

function counts(R) { return { invited: Object.keys(R.invited).length, regs: Object.keys(R.regs).length, cancels: Object.keys(R.cancels).length, answered: Object.keys(R.answers || {}).filter((k) => R.regs[k]).length }; }

const handler = async function (context, req) {
  try {
    if (guardConfigured(context)) return;
    const u = await requireUserActive(context, req);
    if (!u) return;
    if (!isAdmin(u.email)) return reply(context, 403, { ok: false, error: "Bạn không có quyền quản trị." });

    if (req.method === "GET") {
      const q = req.query || {}, op = q.op || "list";
      if (op === "list") {
        try { await P.seedPlan(String(u.email).toLowerCase()); } catch (e) { context.log.error("seedPlan", e && e.message); }
        const L = await P.list();
        const out = await Promise.all(L.map(async (p) => Object.assign({}, p, counts(await P.regs(p.id)))));
        // Chương trình CŨ (tạo trước khi có đồng bộ lịch lúc lưu) chưa có sự kiện: tự bổ sung dần ở ngầm, không chờ (không làm chậm trang danh sách).
        // Chỉ xử lý chương trình còn sắp diễn ra (startAt ở tương lai) để tránh gọi Google API cho những buổi đã qua không còn ý nghĩa.
        const now = Date.now();
        L.filter((p) => p.startAt && p.startAt > now && (!p.gcalEventId || !p.gcalMeetLink)).forEach((p) => { P.ensureCalendarEvent(p).catch((e) => context.log.error("backfill gcal", p.id, e && e.message)); });
        return reply(context, 200, { ok: true, programs: out.sort((a, b) => b.createdAt - a.createdAt), mail: mailConfigured(), askDefault: P.ASK_DEFAULT });
      }
      if (op === "hisPending") { // yêu cầu xem "Lịch sử tham gia" đang chờ duyệt (người mới lưu khuôn mặt qua trang lịch sử)
        const d = await hisAppr.all();
        const list = Object.keys(d).map((k) => Object.assign({ code: k.toUpperCase() }, d[k])).sort((a, b) => (b.at || 0) - (a.at || 0));
        return reply(context, 200, { ok: true, list });
      }
      if (op === "photo") { // ảnh khuôn mặt lúc đăng ký của một người (chỉ quản trị viên)
        const ph = await P.getPhoto(String(q.id || ""), String(q.code || ""));
        return reply(context, ph ? 200 : 404, ph ? { ok: true, photo: ph.photo, at: ph.at } : { ok: false, error: "Không có ảnh đăng ký của người này (đăng ký trước khi hệ thống lưu ảnh, hoặc đăng ký bằng cách khác)." });
      }
      if (op === "detail") {
        const p = await P.get(String(q.id || ""));
        if (!p) return reply(context, 404, { ok: false, error: "Không tìm thấy chương trình." });
        // Mở trang chi tiết: nếu chương trình này chưa có sự kiện lịch (hoặc chưa có link Meet) thì đồng bộ ngay để admin thấy luôn, không cần đợi.
        try { await require("../_lib/trainreport").ensureSurvey(p); } catch (e) { /* không chặn */ }
        if (p.startAt && (!p.gcalEventId || !p.gcalMeetLink)) { try { await P.ensureCalendarEvent(p); } catch (e) { /* không chặn việc xem chi tiết */ } }
        const R = await P.regs(p.id);
        const cands = (await quiz.getCandidates()).filter((c) => !c.left).map((c) => ({ code: P.up(c.code), name: c.name || "", email: c.email || "", phone: require("../_lib/phone").normPhone(c.phone), title: quiz.titleOf(c), manager: c.manager || "", segment: c.segment || "", province: c.province || "" }));
        const photos = await P.photoCodes(p.id);
        // Điểm danh theo bài kiểm tra: những người đã NỘP bài của đề gắn với chương trình (mỗi người một dòng, lấy lần điểm cao nhất)
        let taken = []; const subs = {};
        if (p.examId) {
          const st = await quiz.getSettings(), by = {};
          (await quiz.getIndex()).filter((r) => r.status === "submitted" && String(r.period || "") === String(p.examId)).forEach((r) => { const k = quiz.normCode(r.code); (subs[P.up(r.code)] = subs[P.up(r.code)] || []).push(r.submittedAt || 0); const o = by[k]; if (!o) by[k] = { r, n: 1 }; else { o.n++; if (quiz.betterResult(r, o.r)) o.r = r; } });
          taken = Object.keys(by).map((k) => { const r = by[k].r; return { code: P.up(r.code), name: r.name || "", pct: r.pct, score: r.score, total: r.total, passed: quiz.passState(r.pct, st), at: r.submittedAt || 0, times: by[k].n }; }).sort((a, b) => a.at - b.at);
        }
        if (taken.length) { try { await Promise.race([require("../_lib/gexport").syncProgram(p.id), new Promise((r) => setTimeout(r, 6000))]); } catch (e) { context.log.error("sync att", e && e.message); } } // tự đồng bộ danh sách tham gia vào Drive
        if (p.examId && Object.keys(subs).length) { try { await SS.autoMark(p.id, subs); } catch (e) { context.log.error("autoMark", e && e.message); } } // người trong danh sách mời đã nộp bài trong ngày của buổi -> tự điểm danh có mặt
        let tests = []; try { tests = (await quiz.getTestAccounts()).map((t) => String(t.code || "").trim().toUpperCase()).filter(Boolean); } catch (e) { /* không chặn */ }
        return reply(context, 200, { ok: true, tests, taken, photos, program: Object.assign({}, p, counts(R)), invited: R.invited, regs: R.regs, cancels: R.cancels, answers: R.answers, attendMail: R.attendMail, postponed: R.postponed, sessions: await SS.load(p.id), conf: await P.getConfirms(p.id), candidates: cands, mail: mailConfigured(), askDefault: P.ASK_DEFAULT });
      }
      // Cả 3 op xem trước bên dưới đều nhận thêm tham số "code" KHÔNG BẮT BUỘC: khi admin xem trước TRƯỚC KHI bấm gửi
      // thật cho một người/một đợt cụ thể (xem trang quản trị — mọi nút gửi email đều mở xem trước trước khi gửi), hệ
      // thống render đúng bằng dữ liệu thật của người đó (tên, thời điểm đăng ký...) thay vì người mẫu, để admin thấy
      // chính xác nội dung sắp gửi. Không có "code" (hoặc không tìm thấy) thì vẫn trả về bản xem trước với người mẫu
      // như trước đây (dùng cho các nút "Xem trước thư mời..." ở đầu trang, không gắn với người cụ thể nào).
      if (op === "preview") { // xem trước thư MỜI ĐĂNG KÝ
        const p = await P.get(String(q.id || ""));
        if (!p) return reply(context, 404, { ok: false, error: "Không tìm thấy chương trình." });
        const R = await P.regs(p.id);
        const code = P.up(q.code || "");
        let cand = { code: "T000000000", name: "Nguyễn Văn An" };
        if (code) { const c = (await quiz.getCandidates()).find((x) => P.up(x.code) === code); if (c) cand = { code, name: c.name || "" }; }
        const m = await P.inviteMail(p, cand, { taken: Object.keys(R.regs).length });
        return reply(context, 200, { ok: true, html: m.previewHtml, subject: m.subject });
      }
      if (op === "surveyInfo") { // trạng thái khảo sát sau đào tạo của chương trình
        const p = await P.get(String(q.id || ""));
        if (!p) return reply(context, 404, { ok: false, error: "Không tìm thấy chương trình." });
        const TR = require("../_lib/trainreport"), ks = require("../_lib/survey"), code = TR.surveyCode(p), sv = await ks.getSurvey(code);
        return reply(context, 200, { ok: true, exists: !!sv, code, link: "/kiemtra/ks=" + code, responses: sv ? await ks.countResponses(code).catch(() => 0) : 0 });
      }
      if (op === "previewReport") { // xem trước BÁO CÁO ĐÀO TẠO gửi quản lí; code = email người nhận để xem (mặc định người đầu tiên)
        const p = await P.get(String(q.id || ""));
        if (!p) return reply(context, 404, { ok: false, error: "Không tìm thấy chương trình." });
        const TR = require("../_lib/trainreport"), data = await TR.collect(p), rcps = await TR.recipients(data), log = await TR.sentLog(p.id);
        if (!rcps.length) return reply(context, 400, { ok: false, error: "Chưa có quản lí nào có email trong danh sách người xem để nhận báo cáo." });
        const want = String(q.code || "").trim().toLowerCase(), r0 = rcps.find((x) => x.email === want) || rcps[0];
        // Chưa có phiếu khảo sát: dựng bản MẪU với số liệu khảo sát minh hoạ (chỉ để xem; thư thật gửi đi vẫn dùng số liệu thật)
        const demo = !(r0.survey && r0.survey.n), m = TR.render(p, demo ? Object.assign({}, r0, { survey: TR.sampleSurvey(), demo: true }) : r0);
        const sentN = rcps.filter((x) => log.sent[x.email]).length;
        return reply(context, 200, { ok: true, html: m.html, subject: m.subject, internal: m.internal, recipients: rcps.map((x) => ({ email: x.email, name: x.name, title: x.title || "", admin: x.admin, n: x.n, sentAt: (log.sent[x.email] || {}).at || 0 })), cc: TR.REPORT_CC.join(", "), nganh: TR.reportNganh(p),
          note: (demo ? "Chưa có phiếu khảo sát nên phần ĐÁNH GIÁ CHUNG và 3 khung bên dưới đang dùng số liệu MẪU để bạn xem thiết kế (thư thật sẽ dùng số liệu khảo sát thật). " : "") + (TR.reportNganh(p).length ? "Gửi toàn bộ ASM ngành " + TR.reportNganh(p).join(", ") + ": " + rcps.length + " người." : rcps.length + " quản lí sẽ nhận báo cáo (" + rcps.filter((x) => x.admin).length + " bản toàn chương trình).") + (sentN ? " Đã gửi trước đó cho " + sentN + " người." : "") + (p.examId ? "" : " Chương trình chưa có bài kiểm tra nên chưa có điểm.") });
      }
      if (op === "previewExclude") { // xem trước thư THÔNG BÁO LOẠI KHỎI chương trình
        const p = await P.get(String(q.id || ""));
        if (!p) return reply(context, 404, { ok: false, error: "Không tìm thấy chương trình." });
        const code = P.up(q.code || ""), c = (await quiz.getCandidates()).find((x) => P.up(x.code) === code) || { code: "T000000000", name: "Nguyễn Văn An" };
        const m = require("../_lib/excludemail").render(p, c, String(q.reason || ""));
        return reply(context, 200, { ok: true, html: m.html, subject: m.subject, note: "Thư gửi tự động tới từng người bị loại (nếu có email); lý do là nội dung bạn nhập." });
      }
      if (op === "previewThanks") { // xem trước THƯ CẢM ƠN + MỜI KHẢO SÁT sau buổi; code = mã NV người nhận để xem (mặc định mẫu)
        const p = await P.get(String(q.id || ""));
        if (!p) return reply(context, 404, { ok: false, error: "Không tìm thấy chương trình." });
        const TM = require("../_lib/thanksmail");
        try { await require("../_lib/trainreport").ensureSurvey(p); } catch (e) { /* khảo sát chưa tạo được thì vẫn cho xem thư */ }
        // scope: taken = đã đăng ký + làm bài (mặc định) · registered = toàn bộ người đăng ký · all = toàn bộ danh sách chương trình
        const scope = TM.SCOPES.indexOf(q.scope) >= 0 ? q.scope : "taken", all = await TM.recipients(p, "all");
        const pend = (sc) => all.filter((x) => x.email && !x.sentAt && (sc === "all" || (sc === "registered" ? x.registered : x.registered && (p.examId ? x.taken : true)))).length;
        const counts = { taken: pend("taken"), registered: pend("registered"), all: pend("all") };
        const rc = await TM.recipients(p, scope), code = P.up(q.code || ""), one = rc.find((x) => x.code === code), m = TM.render(p, one || { code: "T000000000", name: "Nguyễn Văn An" });
        const ok = rc.filter((x) => x.email && !x.sentAt), sent = rc.filter((x) => x.sentAt).length, noMail = rc.filter((x) => !x.email).length;
        const label = { taken: "người đã tham gia (đăng ký" + (p.examId ? " và làm bài kiểm tra)" : ")"), registered: "người đã đăng ký", all: "người trong danh sách chương trình" }[scope];
        return reply(context, 200, { ok: true, html: m.html, subject: m.subject, scope, counts, hasExam: !!p.examId, recipients: ok.map((x) => ({ code: x.code, name: x.name, email: x.email })),
          note: ok.length + " " + label + " sẽ nhận thư" + (sent ? " (bỏ qua " + sent + " người đã nhận trước đó)" : "") + (noMail ? ", " + noMail + " người chưa có email nên không gửi được" : "") + ". Thư kèm đường dẫn khảo sát riêng cho từng người." });
      }
      if (op === "previewRemind") { // xem trước thư NHẮC NHỞ HOÀN TẤT ĐĂNG KÝ (remindMail) — dùng trước khi "Gửi nhắc nhở"
        const p = await P.get(String(q.id || ""));
        if (!p) return reply(context, 404, { ok: false, error: "Không tìm thấy chương trình." });
        const R = await P.regs(p.id);
        const code = P.up(q.code || "");
        let cand = { code: "T000000000", name: "Nguyễn Văn An" };
        if (code) { const c = (await quiz.getCandidates()).find((x) => P.up(x.code) === code); if (c) cand = { code, name: c.name || "" }; }
        const m = await P.remindMail(p, cand, { taken: Object.keys(R.regs).length });
        return reply(context, 200, { ok: true, html: m.previewHtml, subject: m.subject });
      }
      if (op === "previewConfirm") { // xem trước thư XÁC NHẬN ĐĂNG KÝ (successMail) — dùng trước khi "Gửi lại xác nhận"
        const p = await P.get(String(q.id || ""));
        if (!p) return reply(context, 404, { ok: false, error: "Không tìm thấy chương trình." });
        const R = await P.regs(p.id);
        const code = P.up(q.code || "");
        const person = code ? R.regs[code] : null;
        const cand = person ? { code, name: person.name || "" } : { code: "T000000000", name: "Nguyễn Văn An" };
        const m = await P.successMail(p, cand, { regAt: (person && person.at) || Date.now() });
        return reply(context, 200, { ok: true, html: m.previewHtml, subject: m.subject });
      }
      if (op === "previewAttend") { // xem trước thư MỜI THAM GIA ĐÀO TẠO (attendMail)
        const p = await P.get(String(q.id || ""));
        if (!p) return reply(context, 404, { ok: false, error: "Không tìm thấy chương trình." });
        const R = await P.regs(p.id);
        const code = P.up(q.code || "");
        const person = code ? R.regs[code] : null;
        const cand = person ? { code, name: person.name || "" } : { code: "T000000000", name: "Nguyễn Văn An" };
        const m = await P.attendMail(p, cand);
        return reply(context, 200, { ok: true, html: m.previewHtml, subject: m.subject });
      }
      return reply(context, 400, { ok: false, error: "Thao tác không hợp lệ." });
    }

    if (!requireAjax(context, req)) return;
    const b = (req.body && typeof req.body === "object") ? req.body : {};
    if (b.op === "save") {
      const old = (b.program && b.program.id) ? await P.get(String(b.program.id)) : null;
      const r = await P.save(b.program || {}, String(u.email).toLowerCase());
      if (r.error) return reply(context, 400, { ok: false, error: r.error });
      // Đổi giờ chương trình đã có giờ: tự cập nhật lịch Google và gửi thư báo cho người đang đăng ký
      const tn = await require("../_lib/programtime").notifyChange(old, r.program);
      return reply(context, 200, { ok: true, program: r.program, timeNotice: tn.changed ? tn : null });
    }
    if (b.op === "postpone") { // hoãn chương trình, chưa có giờ mới: báo cho người đang đăng ký
      const p = await P.get(String(b.id || ""));
      if (!p) return reply(context, 404, { ok: false, error: "Không tìm thấy chương trình." });
      const r = await require("../_lib/programtime").postpone(p, String(u.email).toLowerCase());
      return reply(context, 200, { ok: true, sent: r.sent, failed: r.failed, total: r.total });
    }
    if (b.op === "hisDecide") {
      const hit = await hisAppr.decide(String(b.code || ""), !!b.approve, String(u.email).toLowerCase());
      return hit ? reply(context, 200, { ok: true }) : reply(context, 404, { ok: false, error: "Không tìm thấy yêu cầu." });
    }
    if (b.op === "delete") {
      return (await P.remove(String(b.id || ""))) ? reply(context, 200, { ok: true }) : reply(context, 404, { ok: false, error: "Không tìm thấy chương trình." });
    }
    if (b.op === "setStatus") {
      const p = await P.get(String(b.id || ""));
      if (!p) return reply(context, 404, { ok: false, error: "Không tìm thấy chương trình." });
      const r = await P.save(Object.assign({}, p, { status: b.status === "closed" ? "closed" : "open" }), p.by);
      return reply(context, 200, { ok: true, program: r.program });
    }
    if (b.op === "removeReg") { // quản trị viên gỡ một người khỏi danh sách đăng ký
      const id = String(b.id || ""), k = P.up(b.code); let found = false;
      await store.update("kt/program/" + id + ".json", (cur) => { const c = cur || {}; c.regs = c.regs || {}; c.cancels = c.cancels || {};
        if (c.regs[k]) { found = true; c.cancels[k] = Object.assign({}, c.regs[k], { at: Date.now(), regAt: c.regs[k].at, byAdmin: String(u.email).toLowerCase() }); delete c.regs[k]; } return c; });
      if (found) { try { await P.syncExam(await P.get(id), k, false); } catch (e) { /* không chặn */ } }
      return found ? reply(context, 200, { ok: true }) : reply(context, 404, { ok: false, error: "Người này chưa đăng ký." });
    }
    if (b.op === "send") {
      const p = await P.get(String(b.id || ""));
      if (!p) return reply(context, 404, { ok: false, error: "Không tìm thấy chương trình." });
      if (p.status === "closed") return reply(context, 400, { ok: false, error: "Chương trình đang đóng đăng ký, hãy mở lại trước khi gửi mời." });
      if (!mailConfigured()) return reply(context, 400, { ok: false, error: "Máy chủ chưa cấu hình gửi email (SMTP)." });
      const codes = (Array.isArray(b.codes) ? b.codes : []).map(P.up).filter(Boolean);
      if (!codes.length) return reply(context, 400, { ok: false, error: "Chưa chọn người nhận." });
      if (codes.length > BATCH) return reply(context, 400, { ok: false, error: "Mỗi lần gửi tối đa " + BATCH + " người." });
      const byCode = {}; (await quiz.getCandidates()).forEach((c) => { byCode[P.up(c.code)] = c; });
      const taken = Object.keys((await P.regs(p.id)).regs).length;
      const sent = [], failed = [];
      for (const code of codes) {
        const c = byCode[code];
        if (!c) { failed.push({ code, reason: "Không có trong danh sách nhân sự" }); continue; }
        if (!c.email) { failed.push({ code, reason: "Chưa có email" }); continue; }
        if (!P.eligible(p, c)) { failed.push({ code, reason: "Không thuộc đối tượng chương trình (" + P.targetText(p) + ")" }); continue; }
        const m = await P.inviteMail(p, { code, name: c.name || "" }, { taken });
        try {
          const ok = await mail.send({ fromName: mail.KT_NAME, to: c.email, subject: m.subject, html: m.html, text: m.text, attachments: m.attachments });
          if (ok) sent.push({ code, name: c.name || "", email: c.email }); else failed.push({ code, reason: "Máy chủ chưa gửi được email" });
        } catch (e) { failed.push({ code, reason: "Gửi thất bại: " + String((e && e.message) || e).slice(0, 80) }); }
      }
      if (sent.length) await P.markInvited(p.id, sent);
      return reply(context, 200, { ok: true, sent: sent.length, failed });
    }
    if (b.op === "surveyCreate") { // tạo khảo sát sau đào tạo (mẫu "[KDGT] KHẢO SÁT SAU ĐÀO TẠO") cho chương trình
      const p = await P.get(String(b.id || ""));
      if (!p) return reply(context, 404, { ok: false, error: "Không tìm thấy chương trình." });
      const TR = require("../_lib/trainreport"), t = TR.surveyTemplate(p);
      try { await TR.ensureSurvey(p); } catch (e) { return reply(context, 400, { ok: false, error: e.message }); }
      return reply(context, 200, { ok: true, code: t.code, link: "/kiemtra/ks=" + t.code });
    }
    if (b.op === "reportSend") { // GỬI báo cáo đào tạo cho quản lí (quản trị viên bấm thủ công sau khi xem trước)
      const p = await P.get(String(b.id || ""));
      if (!p) return reply(context, 404, { ok: false, error: "Không tìm thấy chương trình." });
      if (!mailConfigured()) return reply(context, 400, { ok: false, error: "Máy chủ chưa cấu hình gửi email (SMTP)." });
      const TR = require("../_lib/trainreport"), data = await TR.collect(p), rcps = await TR.recipients(data);
      const want = (Array.isArray(b.emails) ? b.emails : []).map((x) => String(x).trim().toLowerCase()).filter(Boolean);
      // Có gửi danh sách "emails" (kể cả rỗng) thì chỉ gửi người đã chọn; không gửi thì như cũ: mọi quản lí
      const list = Array.isArray(b.emails) ? rcps.filter((x) => want.indexOf(x.email) >= 0) : rcps.slice();
      // Email thêm tay ở cửa sổ xem trước (người ngoài danh sách quản lí): tối đa 10, nhận cùng bản báo cáo toàn chương trình
      const extra = Array.from(new Set((Array.isArray(b.extra) ? b.extra : []).map((x) => String(x).trim().toLowerCase())));
      if (extra.some((e) => !/^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/.test(e) || e.length > 120)) return reply(context, 400, { ok: false, error: "Có email thêm không hợp lệ." });
      if (extra.length > 10) return reply(context, 400, { ok: false, error: "Thêm tối đa 10 email mỗi lần." });
      if (extra.length && !rcps.length) rcps.push({ email: "", name: "", admin: true, rows: data.rows, n: data.rows.length, survey: await TR.enrich(TR.surveyStats(data.survey || [], null)) }); // chưa có quản lí nào: dựng dữ liệu báo cáo cho người nhận thêm
      extra.forEach((e) => { if (!list.some((x) => x.email === e)) list.push(Object.assign({}, rcps.find((x) => x.rows) || {}, { email: e, name: "" })); });
      if (!list.length) return reply(context, 400, { ok: false, error: "Chưa có người nhận." });
      if (list.length > BATCH) return reply(context, 400, { ok: false, error: "Mỗi lần gửi tối đa " + BATCH + " người." });
      // Báo cáo giống nhau cho mọi quản lí: gửi MỘT thư duy nhất, tất cả người nhận cùng nằm ở ô "Đến"
      const sent = [], failed = [], emails = list.map((x) => x.email), cc = TR.REPORT_CC.filter((e) => emails.indexOf(e) < 0); // luôn CC cố định (bỏ người đã nằm ở ô Đến)
      const r0 = list[0], m = TR.render(p, r0);
      try {
        const ok = await mail.send({ fromName: mail.KT_NAME, replyTo: mail.REPLY_TO, to: emails, cc, subject: m.subject, html: m.html, text: m.text, attachments: [TR.attendXlsx(p, r0)] });
        if (ok) emails.forEach((e) => sent.push(e)); else emails.forEach((e) => failed.push({ code: e, reason: "Máy chủ chưa gửi được email" }));
      } catch (e) { emails.forEach((x) => failed.push({ code: x, reason: "Gửi thất bại: " + String((e && e.message) || e).slice(0, 80) })); }
      if (sent.length) await TR.markSent(p.id, sent, String((typeof user !== "undefined" && user && user.email) || "admin"));
      return reply(context, 200, { ok: true, sent: sent.length, failed });
    }
    if (b.op === "exclude" || b.op === "restore") { // LOẠI khỏi chương trình (bắt buộc có lý do, tự gửi thư báo) / KHÔI PHỤC
      const p = await P.get(String(b.id || ""));
      if (!p) return reply(context, 404, { ok: false, error: "Không tìm thấy chương trình." });
      const codes = (Array.isArray(b.codes) ? b.codes : []).map(P.up).filter(Boolean);
      if (!codes.length) return reply(context, 400, { ok: false, error: "Chưa chọn người." });
      if (codes.length > 200) return reply(context, 400, { ok: false, error: "Tối đa 200 người mỗi lần." });
      const who = String((u && u.email) || "admin");
      if (b.op === "restore") { const r = await P.setExcluded(p.id, codes, who, true); return reply(context, 200, { ok: true, restored: codes.length, program: r && r.program }); }
      const reason = String(b.reason || "").trim();
      if (reason.length < 3) return reply(context, 400, { ok: false, error: "Vui lòng nhập lý do loại khỏi chương trình." });
      const EM = require("../_lib/excludemail"), cands = await quiz.getCandidates(), byC = {}; cands.forEach((c) => { byC[P.up(c.code)] = c; });
      const notify = b.notify !== false && mailConfigured(), entries = [], failed = [];
      for (const code of codes) {
        const c = byC[code], e = { code, reason, mailed: false, mailAt: 0 };
        if (notify && c && c.email) {
          const m = EM.render(p, c, reason);
          try { if (await mail.send({ fromName: mail.KT_NAME, to: c.email, subject: m.subject, html: m.html, text: m.text })) { e.mailed = true; e.mailAt = Date.now(); } else failed.push({ code, reason: "Chưa gửi được email" }); }
          catch (er) { failed.push({ code, reason: "Gửi thất bại: " + String((er && er.message) || er).slice(0, 80) }); }
        } else if (notify) failed.push({ code, reason: c ? "Chưa có email" : "Không có trong danh sách nhân sự" });
        entries.push(e);
      }
      // người đã đăng ký thì gỡ luôn đăng ký (lưu vào "đã huỷ" như thao tác Gỡ)
      await store.update("kt/program/" + p.id + ".json", (cur) => { const c = cur || {}; c.regs = c.regs || {}; c.cancels = c.cancels || {};
        codes.forEach((k) => { if (c.regs[k]) { c.cancels[k] = Object.assign({}, c.regs[k], { at: Date.now(), regAt: c.regs[k].at, byAdmin: who }); delete c.regs[k]; } }); return c; });
      for (const k of codes) { try { await P.syncExam(await P.get(p.id), k, false); } catch (e) { /* không chặn */ } }
      const r = await P.setExcluded(p.id, entries, who, false);
      return reply(context, 200, { ok: true, excluded: entries.length, mailed: entries.filter((x) => x.mailed).length, failed, program: r && r.program });
    }
    if (b.op === "thanksSend") { // GỬI thư cảm ơn + mời làm khảo sát (quản trị viên bấm thủ công sau khi xem trước)
      const p = await P.get(String(b.id || ""));
      if (!p) return reply(context, 404, { ok: false, error: "Không tìm thấy chương trình." });
      if (!mailConfigured()) return reply(context, 400, { ok: false, error: "Máy chủ chưa cấu hình gửi email (SMTP)." });
      const TM = require("../_lib/thanksmail"), codes = (Array.isArray(b.codes) ? b.codes : []).map(P.up).filter(Boolean);
      if (!codes.length) return reply(context, 400, { ok: false, error: "Chưa chọn người nhận." });
      if (codes.length > BATCH) return reply(context, 400, { ok: false, error: "Mỗi lần gửi tối đa " + BATCH + " người." });
      try { await require("../_lib/trainreport").ensureSurvey(p); } catch (e) { return reply(context, 400, { ok: false, error: "Chưa tạo được khảo sát: " + e.message }); }
      const scope = TM.SCOPES.indexOf(b.scope) >= 0 ? b.scope : "taken", rc = await TM.recipients(p, scope), byCode = {}; rc.forEach((x) => { byCode[x.code] = x; });
      const sent = [], failed = [];
      for (const code of codes) {
        const x = byCode[code];
        if (!x) { failed.push({ code, reason: scope === "all" ? "Không thuộc danh sách chương trình" : scope === "registered" ? "Chưa đăng ký" : "Chưa tham gia (chưa đăng ký hoặc chưa làm bài)" }); continue; }
        if (!x.email) { failed.push({ code, reason: "Chưa có email" }); continue; }
        if (x.sentAt) { failed.push({ code, reason: "Đã gửi trước đó" }); continue; }
        const m = TM.render(p, x);
        try {
          const ok = await mail.send({ fromName: mail.KT_NAME, to: x.email, subject: m.subject, html: m.html, text: m.text });
          if (ok) sent.push(code); else failed.push({ code, reason: "Máy chủ chưa gửi được email" });
        } catch (e) { failed.push({ code, reason: "Gửi thất bại: " + String((e && e.message) || e).slice(0, 80) }); }
      }
      if (sent.length) await TM.markSent(p.id, sent, String((u && u.email) || "admin"));
      return reply(context, 200, { ok: true, sent: sent.length, failed });
    }
    if (b.op === "remind") { // Thư NHẮC NHỞ HOÀN TẤT ĐĂNG KÝ — dành cho người ĐÃ ĐƯỢC MỜI nhưng CHƯA đăng ký (giống "send" ở trên,
      // chỉ khác nội dung thư + không gửi nhầm cho người đã đăng ký rồi).
      const p = await P.get(String(b.id || ""));
      if (!p) return reply(context, 404, { ok: false, error: "Không tìm thấy chương trình." });
      if (p.status === "closed") return reply(context, 400, { ok: false, error: "Chương trình đang đóng đăng ký, hãy mở lại trước khi gửi nhắc nhở." });
      if (!mailConfigured()) return reply(context, 400, { ok: false, error: "Máy chủ chưa cấu hình gửi email (SMTP)." });
      const codes = (Array.isArray(b.codes) ? b.codes : []).map(P.up).filter(Boolean);
      if (!codes.length) return reply(context, 400, { ok: false, error: "Chưa chọn người nhận." });
      if (codes.length > BATCH) return reply(context, 400, { ok: false, error: "Mỗi lần gửi tối đa " + BATCH + " người." });
      const byCode = {}; (await quiz.getCandidates()).forEach((c) => { byCode[P.up(c.code)] = c; });
      const R0 = await P.regs(p.id), taken = Object.keys(R0.regs).length;
      const sent = [], failed = [];
      for (const code of codes) {
        const c = byCode[code];
        if (!c) { failed.push({ code, reason: "Không có trong danh sách nhân sự" }); continue; }
        if (!c.email) { failed.push({ code, reason: "Chưa có email" }); continue; }
        if (R0.regs[code]) { failed.push({ code, reason: "Người này đã đăng ký rồi — không cần nhắc nhở" }); continue; }
        if (!P.eligible(p, c)) { failed.push({ code, reason: "Không thuộc đối tượng chương trình (" + P.targetText(p) + ")" }); continue; }
        const m = await P.remindMail(p, { code, name: c.name || "" }, { taken });
        try {
          const ok = await mail.send({ fromName: mail.KT_NAME, to: c.email, subject: m.subject, html: m.html, text: m.text, attachments: m.attachments });
          if (ok) sent.push({ code, name: c.name || "", email: c.email }); else failed.push({ code, reason: "Máy chủ chưa gửi được email" });
        } catch (e) { failed.push({ code, reason: "Gửi thất bại: " + String((e && e.message) || e).slice(0, 80) }); }
      }
      if (sent.length) await P.markInvited(p.id, sent); // tính chung với "đã mời" (nhắc nhở cũng là một lượt mời lại)
      return reply(context, 200, { ok: true, sent: sent.length, failed });
    }
    if (b.op === "resend") { // gửi LẠI thư xác nhận (kèm link Meet mới nhất nếu có) cho những người ĐÃ đăng ký rồi
      const p = await P.get(String(b.id || ""));
      if (!p) return reply(context, 404, { ok: false, error: "Không tìm thấy chương trình." });
      if (!mailConfigured()) return reply(context, 400, { ok: false, error: "Máy chủ chưa cấu hình gửi email (SMTP)." });
      const codes = (Array.isArray(b.codes) ? b.codes : []).map(P.up).filter(Boolean);
      if (!codes.length) return reply(context, 400, { ok: false, error: "Chưa chọn người nhận." });
      if (codes.length > BATCH) return reply(context, 400, { ok: false, error: "Mỗi lần gửi tối đa " + BATCH + " người." });
      const R = await P.regs(p.id);
      const sent = [], failed = [];
      for (const code of codes) {
        const person = R.regs[code];
        if (!person) { failed.push({ code, reason: "Người này chưa đăng ký (hoặc đã huỷ)" }); continue; }
        if (!person.email) { failed.push({ code, reason: "Chưa có email" }); continue; }
        try {
          const m = await P.successMail(p, { name: person.name, email: person.email, code }, { regAt: person.at });
          const ok = await mail.send({ fromName: mail.KT_NAME, to: person.email, subject: m.subject, html: m.html, text: m.text, attachments: m.attachments });
          if (ok) sent.push({ code, name: person.name || "", email: person.email }); else failed.push({ code, reason: "Máy chủ chưa gửi được email" });
        } catch (e) { failed.push({ code, reason: "Gửi thất bại: " + String((e && e.message) || e).slice(0, 80) }); }
      }
      return reply(context, 200, { ok: true, sent: sent.length, failed });
    }
    if (b.op === "quizFromDeck") { // Soạn câu hỏi NHÁP cho bài kiểm tra của chương trình, chỉ dựa trên slide đã gắn vào chương trình (không bịa ngoài slide)
      const p = await P.get(String(b.id || ""));
      if (!p) return reply(context, 404, { ok: false, error: "Không tìm thấy chương trình." });
      if (!p.examId) return reply(context, 400, { ok: false, error: "Chương trình chưa có bài kiểm tra đi kèm." });
      const d = await store.get("kt/deck/" + p.id + ".json");
      if (!d || !d.deck || !Array.isArray(d.deck.slides) || !d.deck.slides.length) return reply(context, 400, { ok: false, error: "Chương trình chưa có bộ slide. Hãy tạo slide trước." });
      const L = [], t = (x) => String(x == null ? "" : x).replace(/\*\*/g, "").trim();
      d.deck.slides.forEach((sl, i) => {
        L.push("Slide " + (i + 1) + ": " + t(sl.title) + (sl.sub ? " — " + t(sl.sub) : ""));
        (sl.bullets || []).forEach((x) => L.push("- " + t(x)));
        (sl.cols || []).forEach((c) => { L.push(t(c.h) + ":"); (c.items || []).forEach((x) => L.push("- " + t(x))); });
        if (sl.table && Array.isArray(sl.table.rows)) { L.push((sl.table.head || []).map(t).join(" | ")); sl.table.rows.forEach((r) => L.push((r || []).map(t).join(" | "))); }
        (sl.args || []).forEach((a) => L.push("- " + t(a.t) + (a.e ? " (" + t(a.e) + ")" : "")));
        if (sl.notes) L.push("Ghi chú giảng viên: " + t(sl.notes));
        L.push("");
      });
      const text = L.join("\n").slice(0, 14000);
      if (text.length < 200) return reply(context, 400, { ok: false, error: "Slide quá ngắn để soạn câu hỏi." });
      const per = p.examId, list = await quiz.getQuestions(), existing = list.filter((q) => (q.period || "") === per).map((q) => q.text);
      const r = await require("../_lib/examai").generateDraft(p.title, Math.min(15, Math.max(1, parseInt(b.count, 10) || 8)), p.title, existing, { name: "Slide: " + p.title, text });
      if (!r.ok) return reply(context, 200, { ok: false, error: r.error || "AI chưa soạn được câu hỏi." });
      const seen = new Set(existing.map((x) => quiz.normText(x)));
      let added = 0, dup = 0, bad = 0;
      (r.questions || []).forEach((q) => {
        const nq = quiz.normalizeQuestionInput(q); if (nq.error) { bad++; return; }
        const k = quiz.normText(nq.fields.text); if (seen.has(k)) { dup++; return; } seen.add(k);
        list.push(Object.assign({ id: quiz.genId(), category: p.title, active: false, period: per }, nq.fields, quiz.cleanQuestionMeta(Object.assign({}, q, { bankId: undefined }))));
        list[list.length - 1].active = false; added++;
      });
      if (added) await quiz.saveQuestions(list);
      return reply(context, 200, { ok: true, added, dup, bad, examId: per });
    }
    if (b.op === "sessAnalyze" || b.op === "sessSave" || b.op === "sessAtt" || b.op === "sessDel") { // chương trình mời theo danh sách, nhiều buổi (mỗi sheet = một buổi)
      const p = await P.get(String(b.id || ""));
      if (!p) return reply(context, 404, { ok: false, error: "Không tìm thấy chương trình." });
      const by = String(u.email).toLowerCase();
      const cands = () => quiz.getCandidates().then((a) => a.filter((c) => !c.left).map((c) => ({ code: P.up(c.code), name: c.name || "", email: c.email || "", title: quiz.titleOf(c) })));
      // Chỉ nhận nhân viên đại diện bán hàng (SR) GT: theo đối tượng của chương trình; chưa chọn đối tượng thì lấy chức danh bắt đầu bằng SR
      const isSR = (c) => ((p.target || []).length ? P.eligible(p, c) : /^SR/i.test(String(c.title || "").replace(/\s+/g, "")));
      if (b.op === "sessAnalyze") { let sheets = b.sheets, note = ""; if (!Array.isArray(sheets) && typeof b.text === "string") { const x = await SS.extractText(b.text, String(b.fileName || "")); sheets = x.sheets; if (!x.ai) note = "AI chưa dùng được nên hệ thống tách dòng theo cách đơn giản, hãy kiểm tra kỹ kết quả."; } const r = await SS.analyze(sheets, await cands(), Date.now(), isSR); if (note) r.warnings.unshift(note); return reply(context, 200, Object.assign({ ok: true }, r)); }
      if (b.op === "sessSave") { const r = await SS.saveSessions(p.id, b.sessions, await cands(), by, isSR); return reply(context, 200, { ok: true, saved: r.saved.length, sessions: r.sessions }); }
      if (b.op === "sessAtt") { const r = await SS.setAtt(p.id, String(b.sid || ""), Array.isArray(b.codes) ? b.codes.slice(0, 2000) : [], String(b.st || ""), by); if (!r) return reply(context, 404, { ok: false, error: "Không tìm thấy buổi." }); return reply(context, 200, { ok: true, sessions: r }); }
      const r = await SS.removeSession(p.id, String(b.sid || "")); if (!r) return reply(context, 404, { ok: false, error: "Không tìm thấy buổi." }); return reply(context, 200, { ok: true, sessions: r });
    }
    if (b.op === "attend") { // Thư MỜI THAM GIA ĐÀO TẠO (khác hẳn email xác nhận đăng ký) — chỉ quản trị viên chủ động gửi,
      // dành cho người ĐÃ đăng ký, nhắc lịch học + link Meet mới nhất lấy từ chính thông tin chương trình.
      const p = await P.get(String(b.id || ""));
      if (!p) return reply(context, 404, { ok: false, error: "Không tìm thấy chương trình." });
      if (!mailConfigured()) return reply(context, 400, { ok: false, error: "Máy chủ chưa cấu hình gửi email (SMTP)." });
      const codes = (Array.isArray(b.codes) ? b.codes : []).map(P.up).filter(Boolean);
      if (!codes.length) return reply(context, 400, { ok: false, error: "Chưa chọn người nhận." });
      if (codes.length > BATCH) return reply(context, 400, { ok: false, error: "Mỗi lần gửi tối đa " + BATCH + " người." });
      const R = await P.regs(p.id);
      const sent = [], failed = [];
      for (const code of codes) {
        const person = R.regs[code];
        if (!person) { failed.push({ code, reason: "Người này chưa đăng ký (hoặc đã huỷ) — không gửi nhầm." }); continue; }
        if (!person.email) { failed.push({ code, reason: "Chưa có email" }); continue; }
        try {
          const m = await P.attendMail(p, { name: person.name, email: person.email, code });
          const ok = await mail.send({ fromName: mail.KT_NAME, to: person.email, subject: m.subject, html: m.html, text: m.text, attachments: m.attachments });
          if (ok) sent.push({ code, name: person.name || "", email: person.email }); else failed.push({ code, reason: "Máy chủ chưa gửi được email" });
        } catch (e) { failed.push({ code, reason: "Gửi thất bại: " + String((e && e.message) || e).slice(0, 80) }); }
      }
      await P.markAttendMail(p.id, sent, failed.filter((f) => R.regs[f.code])); // chỉ ghi trạng thái lỗi cho người ĐÃ đăng ký (không ghi người bị loại vì chưa đăng ký)
      return reply(context, 200, { ok: true, sent: sent.length, failed });
    }
    return reply(context, 400, { ok: false, error: "Thao tác không hợp lệ." });
  } catch (e) {
    context.log.error(e);
    return reply(context, 500, { ok: false, error: "Lỗi máy chủ, vui lòng thử lại." });
  }
};
module.exports = require("../_lib/auditlog").wrap(handler, "program");
