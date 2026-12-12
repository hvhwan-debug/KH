// Nhân viên tra cứu sản phẩm: chỉ cho người đã xác thực khuôn mặt (cùng cookie phiên với trang Học liệu). Chỉ trả cột hiển thị, đã loại cột nội bộ.
const { reply, guardConfigured, requireAjax } = require("../_lib/http");
const PR = require("../_lib/products");
const CK = require("../_lib/candcookie");
const CE = require("../_lib/certs");

// Cá nhân hóa: ngành và chức danh của người đang tra cứu, lấy từ hồ sơ nhân viên (quét mặt xong mới có mã). Link tra cứu thì không có.
// Cá nhân hóa: lấy từ đúng các nguồn mà báo cáo nhân sự của hệ thống đang dùng (hồ sơ kiểm tra + hồ sơ nhân sự + bài kiểm tra gần nhất).
// Chỉ trả về cho CHÍNH người đang đăng nhập bằng khuôn mặt. Link tra cứu không gắn với ai nên không có.
function tenureOf(c) {
  try {
    if (c.test) return null;
    const p = c.profile || {}, since = p.vaoLanDau || p.vaoCongTy;
    if (since) { const m = require("../_lib/profile").monthsSince(since, Date.now()); if (m != null) return m; }
    const j = require("../_lib/probation").joinDateOf(c.code, c.joinDate); if (!j) return null;
    const m = Math.floor((Date.now() - Date.parse(j + "T00:00:00+07:00")) / (30.44 * 86400000)); return m >= 0 ? m : null;
  } catch (e) { return null; }
}
// Mảng kiến thức còn yếu trong bài kiểm tra đã nộp gần nhất (tối đa 2 mảng, mỗi mảng có từ 2 câu và đúng dưới 70%).
async function weakOf(Q, code) {
  try {
    const mine = (await Q.getIndex()).filter((r) => r && r.status === "submitted" && Q.normCode(r.code) === code).sort((x, y) => (y.submittedAt || 0) - (x.submittedAt || 0))[0];
    if (!mine) return [];
    const a = await Q.getAttempt(mine.id); if (!a || !Array.isArray(a.paper)) return [];
    const cats = {}; a.paper.forEach((q) => { const cn = String(q.category || "").trim(); if (!cn) return; const x = cats[cn] = cats[cn] || { n: 0, ok: 0 }; x.n++; if (q.ok) x.ok++; });
    return Object.keys(cats).filter((k) => cats[k].n >= 2).map((k) => ({ category: k.slice(0, 60), pct: Math.round(100 * cats[k].ok / cats[k].n), n: cats[k].n })).filter((x) => x.pct < 70).sort((x, y) => x.pct - y.pct).slice(0, 2);
  } catch (e) { return []; }
}
async function who(s) {
  if (!s || s.via !== "face") return null;
  try {
    const Q = require("../_lib/quiz"), PV = require("../_lib/provinces"), code = Q.normCode(s.code);
    let c = (await Q.getCandidates()).find((x) => Q.normCode(x.code) === code);
    if (!c) { const t = (await Q.getTestAccounts()).find((x) => Q.normCode(x.code) === code); if (t) c = { code: t.code, segment: t.segment, title: t.title, region: t.region, province: t.province, test: true }; }
    if (!c) return null;
    const p = c.profile || {}, seg = ["may_loc", "gia_dung", "both"].includes(c.segment) ? c.segment : "both";
    return {
      segment: seg, title: String(c.title || "").trim().slice(0, 50) || "PC",
      region: Q.normRegion(c.region) || Q.normRegion(p.mien),               // miền: lúc vào bài kiểm tra, không có thì theo hồ sơ nhân sự
      province: PV.canonProvince(c.province) || PV.canonProvince(p.tinhPhuTrach) || PV.canonProvince(p.noiLamViec) || String(c.province || "").trim().slice(0, 40),
      test: !!c.test, tenure: tenureOf(c), weak: c.test ? [] : await weakOf(Q, code)
    };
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
