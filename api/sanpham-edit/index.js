// Chỉnh sửa thông tin sản phẩm bằng link có quyền "edit" (tên, tình trạng, nhãn thương hiệu / loại, giá, mọi thông số). Mỗi thay đổi ghi lịch sử, quản trị viên xem và hoàn tác ở trang Dữ liệu sản phẩm.
const { reply, guardConfigured, requireAjax } = require("../_lib/http");
const SL = require("../_lib/sharelink");
const PR = require("../_lib/products");
const PE = require("../_lib/prodedits");
const CE = require("../_lib/certs");
const _hits = new Map();
function limited(key) { const now = Date.now(), l = (_hits.get(key) || []).filter((t) => now - t < 3600000); l.push(now); _hits.set(key, l); if (_hits.size > 2000) _hits.clear(); return l.length > 120; }
module.exports = async function (context, req) {
  try {
    if (guardConfigured(context)) return;
    if (req.method !== "POST") return reply(context, 405, { ok: false, error: "Phương thức không hợp lệ." });
    if (!requireAjax(context, req)) return;
    const s = await SL.session(req);
    if (!s || s.via !== "link" || s.perm !== "edit") return reply(context, 403, { ok: false, error: "Link của bạn chỉ có quyền xem, không có quyền chỉnh sửa." });
    if (limited(s.code)) return reply(context, 429, { ok: false, error: "Bạn lưu quá nhiều lần, vui lòng đợi một lúc." });
    const b = req.body || {}, id = String(b.id || "").slice(0, 120);
    const base = await PR.loadBase();
    let item = null; (base.categories || []).forEach((c) => c.items.forEach((x) => { if (x.id === id) item = x; }));
    if (!item) return reply(context, 404, { ok: false, error: "Không tìm thấy sản phẩm." });
    let rows;
    try { rows = await PE.save(item, id, b.patch || {}, s.name); } catch (e) { return reply(context, 400, { ok: false, error: e.message || "Không lưu được." }); }
    require("../_lib/activity").write(req, { page: "sanpham", action: "edit", target: item.model, detail: rows.length + " thay đổi" });
    const d = await PR.load(); let out = null;
    (d.categories || []).forEach((c) => c.items.forEach((x) => { if (x.id === id) out = { id: x.id, model: x.model, name: x.name, status: x.status, active: x.active, price: x.price, fields: x.fields, lbBrand: x.lbBrand || "", lbType: x.lbType || "", certs: CE.forItem(x) }; }));
    return reply(context, 200, { ok: true, changed: rows.length, item: out });
  } catch (e) { context.log.error(e); return reply(context, 500, { ok: false, error: "Lỗi máy chủ." }); }
};
