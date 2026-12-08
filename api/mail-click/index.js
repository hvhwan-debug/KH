// Link chuyển tiếp trong email: ghi nhận người nhận có bấm, rồi chuyển tới đúng trang ban đầu.
// Chỉ chuyển tới địa chỉ thuộc chính hệ thống (APP_URL) để không bị lợi dụng làm link chuyển hướng ra ngoài.
module.exports = async function (context, req) {
  const ml = require("../_lib/maillog"), app = require("../_lib/config").cfg().appUrl || "";
  const q = req.query || {};
  let to = ml.unb64(String(q.u || "").slice(0, 2000));
  if (!app || to.indexOf(app + "/") !== 0) to = app || "/";
  try { await ml.recordClick(String(q.i || "")); } catch (e) { /* bỏ qua */ }
  context.res = { status: 302, headers: { Location: to, "Cache-Control": "no-store" }, body: "" };
};
