// Phát phiếu thử nghiệm (PDF) cho nhân viên đã xác thực khuôn mặt. Chỉ xem trong trình duyệt (inline).
const CK = require("../_lib/candcookie");
const CE = require("../_lib/certs");
function err(context, status, text) { context.res = { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" }, body: text }; }
module.exports = async function (context, req) {
  try {
    if (!CK.hlFromReq(req)) return err(context, 401, "Vui lòng xác thực khuôn mặt để xem phiếu.");
    const id = String((req.query || {}).id || "");
    if (!/^[cg]\d{2,3}$/.test(id)) return err(context, 404, "Không tìm thấy.");
    const f = CE.file(id);
    if (!f) return err(context, 404, "Không tìm thấy.");
    // Chỉ giấy chứng nhận (kind gcn) được tải về; phiếu thử nghiệm chỉ xem.
    const meta = CE.all().find((c) => c.id === id);
    const dl = String((req.query || {}).dl || "") === "1" && meta && meta.kind === "gcn";
    context.res = { status: 200, isRaw: true, body: f.buf, headers: { "Content-Type": "application/pdf", "Content-Disposition": dl ? "attachment; filename=\"Giay-chung-nhan-hop-quy-QCVN-4-2009-BKHCN.pdf\"" : "inline", "Content-Length": String(f.buf.length), "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store" } };
  } catch (e) { context.log.error(e); err(context, 500, "Lỗi máy chủ."); }
};
