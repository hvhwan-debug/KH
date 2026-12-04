// Công khai nhưng có kiểm soát: thí sinh xem lại ĐÚNG đề mình đã làm, từ link/QR trên thẻ kết quả.
// Các lớp bảo vệ: (1) phải đúng mã nhân viên + email của chính bài làm đó, (2) quét khuôn mặt đối chiếu ảnh đã lưu, (3) đề chỉ xem lại được
// SAU KHI đã đóng (có "Thời gian đóng" và đã qua) - tránh lộ đề/đáp án cho người khác khi kỳ thi còn mở.
const _http = require("../_lib/http");
const { guardConfigured, requireAjax } = _http;
const __reply = (ctx, status, body) => _http.reply(ctx, status, require("../_lib/profile").stripProfile(body)); // không bao giờ trả hồ sơ nhân sự ra ngoài kt-admin
const quiz = require("../_lib/quiz");
const { cleanText, cleanList } = require("../_lib/cleantext");
const { userFromReq } = require("../_lib/session");
const { isAdmin } = require("../_lib/config");
const auditlog = require("../_lib/auditlog");
const device = require("../_lib/device");
const facecheck = require("../_lib/facecheck");
const facematch = require("../_lib/facematch");
const secalert = require("../_lib/securityalert");
const { normPhone } = require("../_lib/phone");

// Quản trị viên đang đăng nhập (cookie phiên) được xem mọi bài mà không cần mã NV + email của chủ bài.
function adminOf(req) {
  try { const u = userFromReq(req); return u && u.email && isAdmin(u.email) ? u : null; } catch (e) { return null; }
}

// Ghi nhật ký mỗi lần xem lại đề của người thường (kể cả bị từ chối). Không lưu ảnh vừa chụp.
async function logView(req, attempt, result, why, detail) {
  try {
    await auditlog.write({ area: "verify", role: "candidate", by: String(attempt.code || "").toLowerCase(), name: attempt.name || "", op: "viewPaper", label: "Thí sinh xem lại đề (đối chiếu khuôn mặt)",
      kind: result === "ok" ? "read" : "denied", status: result === "ok" ? 200 : 403, ok: result === "ok", details: { attempt: attempt.id, result: why, note: detail || "" }, ip: device.ipOf(req) });
    await require("../_lib/accesslog").write(req, { kind: "paper", role: "candidate", attempt, by: attempt.code, byName: attempt.name, ok: result === "ok", via: "Trang xem lại đề (quét khuôn mặt)", note: result === "ok" ? "" : ({ "face:mismatch": "Khuôn mặt không khớp", "face:noref": "Chưa có ảnh gốc", live: "Ảnh không chụp trực tiếp" }[why] || why) });
  } catch (e) { /* không chặn luồng chính */ }
}

const handler = async function (context, req) {
  const reply = require("../_lib/entrylog").wrap(req, "paper", __reply); // lỗi / lần vào không được -> nhật ký
  try {
    if (guardConfigured(context)) return;
    if (req.method !== "POST") return reply(context, 405, { ok: false, error: "Phương thức không hợp lệ." });
    if (!requireAjax(context, req)) return;
    if (quiz.tooManyFails(req, 8, 10 * 60 * 1000)) {
      return reply(context, 429, { ok: false, error: "Bạn đã thử quá nhiều lần. Vui lòng đợi vài phút rồi thử lại." });
    }
    const b = req.body || {};
    const adminU = adminOf(req);
    if (b.probe) return reply(context, 200, { ok: true, admin: !!adminU }); // trang kết quả hỏi: có phải quản trị viên không
    const id = quiz.checkVerifyToken(b.t);
    const attempt = id ? await quiz.getAttempt(id) : null;
    if (!attempt || attempt.status !== "submitted" || attempt.hidden) { quiz.noteFail(req); return reply(context, 404, { ok: false, error: "Không tìm thấy kết quả. Mã QR không hợp lệ." }); }

    const code = quiz.normCode(b.code), email = quiz.normEmail(b.email);
    const master = !!(adminU && b.admin === true);
    // Không bắt nhập mã NV + email: link/QR đã chỉ đúng bài, quét khuôn mặt (bắt buộc, bên dưới) phải khớp ảnh đã lưu của chủ bài.
    // Nếu giao diện cũ vẫn gửi mã NV + email thì vẫn phải khớp.
    if (!master && (code || email) && (quiz.normCode(attempt.code) !== code || quiz.normEmail(attempt.email) !== email)) {
      quiz.noteFail(req);
      return reply(context, 403, { ok: false, error: "Mã nhân viên hoặc email không khớp với bài làm này." });
    }

    const settings = await quiz.getExamSettings(attempt.period || "");
    if (!master && !attempt.test && (!settings.closeAt || Date.now() <= settings.closeAt)) {
      return reply(context, 403, { ok: false, error: "Đề chỉ xem lại được sau khi bài kiểm tra đã kết thúc" + (settings.closeAt ? " (dự kiến " + quiz.fmtVN(settings.closeAt) + ")" : "") + "." });
    }
    let paper = Array.isArray(attempt.paper) ? attempt.paper : [];
    if (master && !paper.length) { // bài cũ chưa có bản lưu đề: dựng lại từ ngân hàng câu hỏi hiện tại
      try { const byId = {}; (await quiz.getQuestions()).forEach((q) => { byId[q.id] = q; }); paper = quiz.buildPaper(attempt, byId) || []; } catch (e) { paper = []; }
    }
    if (!paper.length) {
      return reply(context, 404, { ok: false, error: "Bài làm này chưa có bản lưu đề để xem lại." });
    }

    // Người thường: (1) bước "check": đúng mã NV + email, kiểm tra hồ sơ đã có số điện thoại chưa (chưa có thì giao diện bắt điền);
    // (2) bước xác thực: đối chiếu khuôn mặt với ảnh đã lưu của chủ bài. Số điện thoại mới chỉ được lưu SAU KHI khuôn mặt khớp.
    if (!master) {
      // Bài này đã bị khoá xem lại (nhiều lần quét khuôn mặt không khớp): chặn ngay, kể cả khi người xem nhập đúng mã NV + email.
      const lk = await secalert.lockState(attempt.id);
      if (lk.locked) {
        await logView(req, attempt, "denied", "locked", "khoá đến " + quiz.fmtVN(lk.until));
        return reply(context, 403, { ok: false, locked: true, error: "Việc xem lại bài làm này đang bị tạm khoá vì có nhiều lần xác thực khuôn mặt không khớp. Quản trị viên đã được báo. Vui lòng liên hệ quản lý hoặc quản trị viên để được hỗ trợ." });
      }
      const cands = await quiz.getCandidates();
      const prof = attempt.test ? await quiz.findTestByCode(attempt.code) : cands.find((c) => quiz.normCode(c.code) === quiz.normCode(attempt.code));
      const onFile = prof ? normPhone(prof.phone) : "";
      // Ảnh đã lưu của chủ hồ sơ: ảnh của bài này trước, rồi các bài khác cùng mã nhân viên (mới nhất trước).
      // Dấu vân khuôn mặt của ảnh đã lưu được tính một lần rồi ghi vào bài làm (faceDesc) để lần sau xem nhanh hơn.
      const refs = [];
      const addRef = (a) => { if (a && a.photo && refs.length < 3) refs.push({ photo: a.photo, desc: a.faceDesc, save: async (d) => { a.faceDesc = d; await quiz.putAttempt(a); } }); };
      addRef(attempt);
      const rows = (await quiz.getIndexAll()).filter((r) => quiz.normCode(r.code) === quiz.normCode(attempt.code) && r.id !== attempt.id).sort((a, c) => (c.startedAt || 0) - (a.startedAt || 0)).slice(0, 4);
      for (const r of rows) { if (refs.length >= 3) break; addRef(await quiz.getAttempt(r.id)); }
      if (!refs.length) {
        await logView(req, attempt, "denied", "face:noref");
        return reply(context, 403, { ok: false, error: "Hồ sơ chưa có ảnh khuôn mặt đã lưu để đối chiếu. Vui lòng liên hệ quản trị viên." });
      }
      if (b.step === "check") return reply(context, 200, { ok: true, needPhone: !onFile, birth: await require("../_lib/birthask").forCandidate(prof) });

      const phone = onFile || normPhone(b.phone);
      if (!phone) return reply(context, 400, { ok: false, needPhone: true, error: "Vui lòng nhập số điện thoại hoặc Zalo (10 số, bắt đầu bằng 0)." });
      const selfie = typeof b.photo === "string" ? b.photo : "";
      if (!selfie.startsWith("data:image/") || selfie.length > 350000) return reply(context, 400, { ok: false, error: "Cần quét khuôn mặt bằng máy ảnh để xác thực." });
      // 0) Thử thách sống (nhìn thẳng + quay trái + quay phải): chặn giơ ảnh / màn hình người khác để xem bài
      const FL = require("../_lib/facelive");
      if (FL.mode() === "on") {
        const lv = await FL.verify(b.live, selfie);
        if (!lv.ok) {
          if (!lv.unavailable) quiz.noteFail(req);
          await logView(req, attempt, "denied", "liveness:" + lv.code, lv.message);
          return reply(context, lv.unavailable ? 503 : 403, { ok: false, liveFailed: true, error: lv.message });
        }
      }
      // 1) Ảnh phải chụp trực tiếp, không phải chụp lại từ màn hình / ảnh in (AI nhìn ảnh; AI không trả lời được thì bỏ qua bước này)
      const live = await facecheck.verify(selfie, null, attempt.code, "xem-lai-de");
      if (!live.allow) {
        quiz.noteFail(req);
        await logView(req, attempt, "denied", "live", live.message);
        // Dấu hiệu chụp lại từ màn hình / ảnh in = cố tình qua mặt hệ thống: báo quản trị viên. (Không thấy mặt / thiếu sáng chỉ là lỗi chụp, không báo.)
        if (live.record && live.record.status === "spoof") {
          const al = await secalert.alertPaperAccess(req, attempt, "spoof", { selfie, refPhoto: refs[0] && refs[0].photo, reason: live.message });
          return reply(context, 403, { ok: false, locked: al.locked, error: live.message + " Sự việc đã được ghi nhận và báo cho quản trị viên." });
        }
        return reply(context, 403, { ok: false, error: live.message });
      }
      // 2) Đối chiếu khuôn mặt bằng mô hình nhận diện chạy trên máy chủ: không chắc chắn thì KHÔNG cho xem
      const cmp = await facematch.compare(selfie, refs);
      if (!cmp.ok) {
        if (cmp.code !== "unavailable") quiz.noteFail(req);
        await logView(req, attempt, "denied", "face:" + cmp.code, cmp.distance != null ? "khoảng cách " + cmp.distance.toFixed(3) + " (ngưỡng " + cmp.threshold + ")" : "");
        // Khuôn mặt KHÁC với ảnh đã lưu của chủ bài: đúng là "không phải người đã làm bài" -> báo quản trị viên (kèm ảnh đối chiếu) và khoá nếu lặp lại.
        // Các lỗi kỹ thuật (không thấy mặt, ảnh hỏng, hệ thống bận) KHÔNG báo vì không phải người lạ.
        if (cmp.code === "mismatch") {
          const al = await secalert.alertPaperAccess(req, attempt, "mismatch", { selfie, refPhoto: refs[0] && refs[0].photo, distance: cmp.distance, threshold: cmp.threshold });
          return reply(context, 403, { ok: false, locked: al.locked, mismatch: true, title: "CẢNH BÁO XÁC THỰC KHUÔN MẶT", error: "Kết quả xác thực cho thấy khuôn mặt hiện tại không trùng khớp với hình ảnh đã đăng ký của chủ tài khoản bài làm. Hệ thống đã ghi nhận sự việc và gửi thông báo đến quản trị viên để kiểm tra, xác minh." + (al.locked ? " Việc xem lại bài này đã bị tạm khoá." : "") });
        }
        return reply(context, cmp.code === "unavailable" ? 503 : 403, { ok: false, error: cmp.message });
      }
      if (prof && !onFile) { prof.phone = phone; if (attempt.test) await quiz.updateTestAccount(attempt.code, { phone }); else await quiz.saveCandidates(cands); } // hồ sơ chưa có số: lưu số vừa nhập sau khi khuôn mặt khớp
      await require("../_lib/loginlog").write(req, { code: attempt.code, name: attempt.name, manager: attempt.manager, method: code ? "manual_face" : "face", page: "paper", exam: attempt.period, test: !!attempt.test, note: "độ lệch " + cmp.distance.toFixed(3) });
      await logView(req, attempt, "ok", "face:ok", "khoảng cách " + cmp.distance.toFixed(3) + " (ngưỡng " + cmp.threshold + ")");
    } else if (b.step === "check") {
      return reply(context, 200, { ok: true, needPhone: false });
    }

    if (master) {
      await require("../_lib/accesslog").write(req, { kind: "paper", role: "admin", attempt, by: adminU.email, byName: adminU.name, via: "Xem đề như thí sinh" });
      await auditlog.write({ area: "admin", role: "admin", by: String(adminU.email).toLowerCase(), name: adminU.name || "", op: "viewPaper", label: "Xem đề như thí sinh", kind: "read", status: 200, ok: true,
        details: { code: attempt.code, name: attempt.name, attempt: attempt.id }, ip: device.ipOf(req) });
    }
    // Giải thích đáp án: lấy theo mã câu hỏi của bài (bản lưu đề cũ chưa có trường này) từ ngân hàng câu hỏi hiện tại
    let expl = {};
    try {
      const ids = attempt.questionIds || [];
      if (ids.length) { const byId = {}; (await quiz.getQuestions()).forEach((q) => { byId[q.id] = q; }); paper.forEach((q) => { const src = byId[ids[q.n - 1]]; if (src && src.explanation) expl[q.n] = String(src.explanation); }); }
    } catch (e) { expl = {}; }
    return reply(context, 200, {
      ok: true,
      title: attempt.examTitle || settings.examTitle || "Bài kiểm tra",
      name: attempt.name || "", code: attempt.code || "",
      score: attempt.score, total: attempt.total, pct: attempt.pct,
      paper: paper.map((q) => ({ n: q.n, text: cleanText(q.text), category: q.category, options: cleanList(q.options), chosen: q.chosen, correct: q.correct, chosenList: q.chosenList, correctList: q.correctList, ok: q.ok, answerText: cleanText(q.answerText), chosenText: cleanText(q.chosenText), type: q.type, explanation: cleanText(q.explanation || expl[q.n] || "") }))
    });
  } catch (e) {
    context.log.error("kt-mypaper", e && e.message);
    return reply(context, 500, { ok: false, error: "Có lỗi xảy ra, thử lại sau." });
  }
};

// Thông tin nhân viên tự cập nhật ở đây được ghi vào lịch sử thay đổi của chính họ (xem _lib/personlog.js)
module.exports = require("../_lib/personlog").bind(handler, { by: "self", byName: "Nhân viên (tự nhập khi xem lại bài)", role: "self" });
