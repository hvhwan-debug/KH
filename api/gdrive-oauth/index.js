// Địa chỉ Google gọi về sau khi quản trị bấm "Cho phép" (đăng ký trong Google Cloud: <địa chỉ trang>/api/gdrive-oauth).
// Chỉ quản trị viên đang đăng nhập, và state phải khớp mã do chính họ yêu cầu, mới được lưu quyền truy cập Drive.
const { userFromReq, verify } = require("../_lib/session");
const { isAdmin } = require("../_lib/config");
const gd = require("../_lib/gdrive");

module.exports = async function (context, req) {
  const go = (flag, why) => { context.res = { status: 302, headers: { Location: "/kiemtra/admin?drive=" + flag + (why ? "&why=" + encodeURIComponent(String(why).slice(0, 220)) : "") + "#results", "Cache-Control": "no-store" }, body: "" }; };
  const esc = (t) => String(t == null ? "" : t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  // Lỗi hiện thẳng trên một trang riêng (không phụ thuộc trang quản trị) để thấy rõ lý do
  const page = (title, why) => { context.res = { status: 200, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
    body: "<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width,initial-scale=1'><title>Kết nối Google Drive</title><body style='font-family:system-ui,sans-serif;max-width:640px;margin:48px auto;padding:0 18px;color:#0f172a'><h2 style='color:#b91c1c'>" + esc(title) + "</h2><p style='background:#fef2f2;border:1px solid #fecaca;border-radius:10px;padding:14px;word-break:break-word'>" + esc(why) + "</p><p><a href='/kiemtra/admin#results'>← Quay lại trang quản trị</a></p></body>" }; };
  try {
    const q = req.query || {};
    const u = (() => { try { return userFromReq(req); } catch (e) { return null; } })();
    if (!u || !u.email || !isAdmin(u.email)) return go("denied");
    if (q.error) return go("cancel");
    const st = verify(String(q.state || ""));
    if (!st || st.k !== "gdrive" || String(st.email || "").toLowerCase() !== String(u.email).toLowerCase()) return go("state");
    await gd.completeOAuth(String(q.code || ""), u.email, st.read ? { read: true } : undefined);
    const chk = await gd.status();
    if (!chk || !chk.configured || chk.ok === false) return page("Đã cấp quyền nhưng chưa dùng được Drive", (chk && chk.error) || "Hệ thống không đọc lại được quyền vừa lưu (kiểm tra kho lưu trữ).");
    return go("ok");
  } catch (e) {
    context.log.error("gdrive-oauth", e && e.message);
    return page("Không kết nối được Google Drive", e && e.message || "Lỗi không rõ");
  }
};
