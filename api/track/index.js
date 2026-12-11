// Trình duyệt báo thao tác (vào trang, tìm kiếm, mở tài liệu...) để ghi vào nhật ký thao tác. Công khai nhưng chỉ nhận danh sách cố định,
// cắt ngắn mọi chuỗi, giới hạn số lần theo IP. Danh tính lấy từ cookie xác thực khuôn mặt, không tin dữ liệu trình duyệt gửi lên.
const { reply, guardConfigured, requireAjax } = require("../_lib/http");
const activity = require("../_lib/activity");
const _hits = new Map();
function limited(req) {
  const h = (req && req.headers) || {}, k = String(h["x-azure-clientip"] || h["x-forwarded-for"] || "").split(",")[0].trim() || "unknown", now = Date.now();
  const list = (_hits.get(k) || []).filter((t) => now - t < 10 * 60 * 1000); list.push(now); _hits.set(k, list);
  if (_hits.size > 5000) _hits.clear();
  return list.length > 200;
}
module.exports = async function (context, req) {
  try {
    if (guardConfigured(context)) return;
    if (!requireAjax(context, req)) return;
    if (limited(req)) return reply(context, 200, { ok: true });
    const b = req.body || {};
    await activity.write(req, { page: b.page, action: b.action, target: b.target, detail: b.detail });
    return reply(context, 200, { ok: true });
  } catch (e) { return reply(context, 200, { ok: true }); }
};
