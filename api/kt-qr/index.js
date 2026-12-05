// Ảnh mã QR (PNG) cho đường dẫn công khai của hệ thống, dùng trong thư mời làm bài. Chỉ mã hoá link bắt đầu bằng địa chỉ ứng dụng + /kiemtra/.
const zlib = require("zlib");
const qrcode = require("../_lib/qrmake");
const { cfg } = require("../_lib/config");
const CRC = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc = (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]), c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
function png(url) {
  const q = qrcode(0, "M"); q.addData(url); q.make();
  const n = q.getModuleCount(), S = 8, Q = 2, W = (n + 2 * Q) * S, raw = Buffer.alloc((W + 1) * W, 255);
  for (let y = 0; y < W; y++) { raw[y * (W + 1)] = 0; for (let x = 0; x < W; x++) { const mx = Math.floor(x / S) - Q, my = Math.floor(y / S) - Q; if (mx >= 0 && my >= 0 && mx < n && my < n && q.isDark(my, mx)) raw[y * (W + 1) + 1 + x] = 0; } }
  const ih = Buffer.alloc(13); ih.writeUInt32BE(W, 0); ih.writeUInt32BE(W, 4); ih[8] = 8; ih[9] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ih), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
module.exports = async function (context, req) {
  const u = String((req.query && req.query.u) || ""), base = String(cfg().appUrl || "").replace(/\/+$/, "") + "/kiemtra/";
  if (!u || u.length > 300 || u.indexOf(base) !== 0) { context.res = { status: 400, body: "bad" }; return; }
  try { context.res = { status: 200, headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=86400" }, body: png(u), isRaw: true }; }
  catch (e) { context.res = { status: 500, body: "err" }; }
};
