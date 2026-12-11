// Nhân viên tra cứu sản phẩm: chỉ cho người đã xác thực khuôn mặt (cùng cookie phiên với trang Học liệu). Chỉ trả cột hiển thị, đã loại cột nội bộ.
const { reply, guardConfigured, requireAjax } = require("../_lib/http");
const PR = require("../_lib/products");
const CK = require("../_lib/candcookie");
const CE = require("../_lib/certs");

module.exports = async function (context, req) {
  try {
    if (guardConfigured(context)) return;
    if (!requireAjax(context, req)) return;
    const s = await require("../_lib/sharelink").session(req);
    if (req.query && req.query.me) return reply(context, 200, s ? { ok: true, name: s.name } : { ok: false });
    if (!s) return reply(context, 401, { ok: false, error: "Vui lòng xác thực khuôn mặt để tra cứu sản phẩm." });
    const d = await PR.load();
    let gl = []; try { gl = (await require("../_lib/glossary").merged()).map((g) => ({ t: g.t, a: g.a, x: g.x })); } catch (e) { gl = []; }
    return reply(context, 200, {
      ok: true, name: s.name, canEdit: s.via === "link" && s.perm === "edit", brands: require("../_lib/prodedits").BRANDS, updatedAt: d.updatedAt || 0, glossary: gl,
      categories: (d.categories || []).map((c) => ({ id: c.id, name: c.name, dataDate: c.dataDate || "", items: c.items.map((x) => ({ id: x.id, model: x.model, name: x.name, status: x.status, active: x.active, price: x.price, fields: x.fields, lbBrand: x.lbBrand || "", lbType: x.lbType || "", certs: CE.forItem(x) })) }))
    });
  } catch (e) {
    context.log.error(e);
    return reply(context, 500, { ok: false, error: "Lỗi máy chủ." });
  }
};
