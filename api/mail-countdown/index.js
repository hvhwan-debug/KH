// Công khai: đồng hồ đếm ngược trong email nhắc làm bài. Ảnh GIF được vẽ MỖI LẦN ứng dụng mail tải ảnh, nên luôn đếm từ đúng thời điểm mở thư.
// t = giờ đóng bài (mili giây), s = chữ ký: chỉ link do hệ thống tạo mới vẽ được. Ảnh không chứa thông tin cá nhân.
const crypto = require("crypto");
const cd = require("../_lib/countdowngif");

module.exports = async function (context, req) {
  try {
    const q = req.query || {}, t = String(q.t || ""), s = String(q.s || "");
    const want = cd.sig(t), ok = /^\d{12,14}$/.test(t) && Buffer.byteLength(s) === want.length && crypto.timingSafeEqual(Buffer.from(s), Buffer.from(want));
    if (!ok) { context.res = { status: 404, body: "" }; return; }
    const buf = cd.render(Number(t), Date.now());
    context.res = { status: 200, isRaw: true, body: buf, headers: {
      "Content-Type": "image/gif", "Content-Length": String(buf.length),
      "Cache-Control": "no-cache, no-store, must-revalidate, max-age=0", "Pragma": "no-cache", "Expires": "0",
      "Cross-Origin-Resource-Policy": "cross-origin", "X-Content-Type-Options": "nosniff"
    } };
  } catch (e) {
    context.log.error("mail-countdown", e && e.message);
    context.res = { status: 500, body: "" };
  }
};
