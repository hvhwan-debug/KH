// Ghi nhận ai đã xem "Hành trình 2026": mở story, xem tới trang cuối, tạo video, chia sẻ/tải video.
// Không cần đăng nhập nhưng phải kèm tk do máy chủ ký riêng cho mã NV (chỉ có sau khi đã quét khuôn mặt / tra cứu hợp lệ), nên không ghi hộ người khác được.
const { reply, guardConfigured, requireAjax } = require("../_lib/http");
const recap = require("../_lib/recap");
const quiz = require("../_lib/quiz");

module.exports = async function (context, req) {
  try {
    if (guardConfigured(context)) return;
    if (req.method !== "POST") return reply(context, 405, { ok: false });
    if (!requireAjax(context, req)) return;
    const b = req.body || {};
    const code = quiz.normCode(b.code);
    if (!/^[a-z0-9]{3,30}$/.test(code) || !recap.okTk(code, b.tk)) return reply(context, 403, { ok: false });
    const ok = await recap.track(code, String(b.name || "").replace(/[\r\n\u0000-\u001f<>]+/g, " ").trim(), String(b.ev || ""), String(req.headers["user-agent"] || ""));
    return reply(context, ok ? 200 : 400, { ok });
  } catch (e) {
    context.log.error("recap-seen", e && e.message);
    return reply(context, 500, { ok: false });
  }
};
