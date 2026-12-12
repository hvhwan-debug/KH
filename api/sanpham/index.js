// Nhân viên tra cứu sản phẩm: chỉ cho người đã xác thực khuôn mặt (cùng cookie phiên với trang Học liệu). Chỉ trả cột hiển thị, đã loại cột nội bộ.
const { reply, guardConfigured, requireAjax } = require("../_lib/http");
const PR = require("../_lib/products");
const CK = require("../_lib/candcookie");
const CE = require("../_lib/certs");

// Cá nhân hóa: ngành và chức danh của người đang tra cứu, lấy từ hồ sơ nhân viên (quét mặt xong mới có mã). Link tra cứu thì không có.
// Thâm niên tính bằng tháng từ ngày vào làm trong hồ sơ; không có ngày thì null (trang coi như chưa rõ).
function tenureOf(c) {
  try { const j = c.test ? "" : require("../_lib/probation").joinDateOf(c.code, c.joinDate); if (!j) return null; const m = Math.floor((Date.now() - Date.parse(j + "T00:00:00+07:00")) / (30.44 * 86400000)); return m >= 0 ? m : null; } catch (e) { return null; }
}
async function who(s) {
  if (!s || s.via !== "face") return null;
  try {
    const Q = require("../_lib/quiz"), code = String(s.code || "").trim().toLowerCase();
    let c = (await Q.getCandidates()).find((x) => String(x.code || "").trim().toLowerCase() === code);
    if (!c) { const t = (await Q.getTestAccounts()).find((x) => String(x.code || "").trim().toLowerCase() === code); if (t) c = { code: t.code, segment: t.segment, title: t.title, region: t.region, province: t.province, test: true }; }
    if (!c) return null;
    const seg = ["may_loc", "gia_dung", "both"].includes(c.segment) ? c.segment : "both";
    return { segment: seg, title: String(c.title || "").trim().slice(0, 50) || "PC", region: Q.normRegion(c.region), province: String(c.province || "").trim().slice(0, 40), test: !!c.test, tenure: tenureOf(c) };
  } catch (e) { return null; }
}

module.exports = async function (context, req) {
  try {
    if (guardConfigured(context)) return;
    if (!requireAjax(context, req)) return;
    const s = await require("../_lib/sharelink").session(req);
    if (req.query && req.query.me) return reply(context, 200, s ? Object.assign({ ok: true, name: s.name }, await who(s) || {}) : { ok: false });
    if (!s) return reply(context, 401, { ok: false, error: "Vui lòng xác thực khuôn mặt để tra cứu sản phẩm." });
    const d = await PR.load();
    let gl = []; try { gl = (await require("../_lib/glossary").merged()).map((g) => ({ t: g.t, a: g.a, x: g.x })); } catch (e) { gl = []; }
    return reply(context, 200, {
      ok: true, name: s.name, me: await who(s), canEdit: s.via === "link" && s.perm === "edit", brands: require("../_lib/prodedits").BRANDS, updatedAt: d.updatedAt || 0, glossary: gl,
      categories: (d.categories || []).map((c) => ({ id: c.id, name: c.name, dataDate: c.dataDate || "", items: c.items.map((x) => ({ id: x.id, model: x.model, name: x.name, status: x.status, active: x.active, price: x.price, fields: x.fields, lbBrand: x.lbBrand || "", lbType: x.lbType || "", certs: CE.forItem(x) })) }))
    });
  } catch (e) {
    context.log.error(e);
    return reply(context, 500, { ok: false, error: "Lỗi máy chủ." });
  }
};
