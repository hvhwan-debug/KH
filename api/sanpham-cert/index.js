// Phát phiếu thử nghiệm / giấy chứng nhận (PDF) cho nhân viên đã xác thực khuôn mặt: xem trong trình duyệt (inline) hoặc tải về (?dl=1).
const CK = require("../_lib/candcookie");
const CE = require("../_lib/certs");
function err(context, status, text) { context.res = { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" }, body: text }; }
module.exports = async function (context, req) {
  try {
    if (!(await require("../_lib/sharelink").session(req))) return err(context, 401, "Vui lòng xác thực khuôn mặt để xem phiếu.");
    const id = String((req.query || {}).id || "");
    if (!/^[cg]\d{2,3}$/.test(id)) return err(context, 404, "Không tìm thấy.");
    const f = CE.file(id);
    if (!f) return err(context, 404, "Không tìm thấy.");
    // Cho tải về mọi tài liệu chứng nhận / phiếu thử nghiệm khi có ?dl=1 (người dùng đã xác thực khuôn mặt).
    const meta = CE.all().find((c) => c.id === id);
    const dl = String((req.query || {}).dl || "") === "1" && !!meta;
    const fname = ((meta && (meta.kind === "gcn" ? "Giay-chung-nhan-QCVN-4-2009-BKHCN" : "Phieu-thu-nghiem-" + String(meta.label || id))) || id).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") + ".pdf";
    context.res = { status: 200, isRaw: true, body: f.buf, headers: { "Content-Type": "application/pdf", "Content-Disposition": dl ? "attachment; filename=\"" + fname + "\"" : "inline", "Content-Length": String(f.buf.length), "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store" } };
  } catch (e) { context.log.error(e); err(context, 500, "Lỗi máy chủ."); }
};
