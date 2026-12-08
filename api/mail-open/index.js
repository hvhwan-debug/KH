// Ảnh theo dõi 1x1 trong email: ghi nhận có người mở thư. Luôn trả ảnh, không bao giờ báo lỗi ra ngoài.
const GIF = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");
module.exports = async function (context, req) {
  try { await require("../_lib/maillog").recordOpen(String((req.query && req.query.i) || "")); } catch (e) { /* bỏ qua */ }
  context.res = { status: 200, isRaw: true, headers: { "Content-Type": "image/gif", "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0", Pragma: "no-cache" }, body: GIF };
};
