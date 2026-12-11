// Đổi mã trên link có thời hạn lấy phiên chỉ-xem cho trang Tra cứu sản phẩm (cookie kt_sl). Giới hạn số lần thử theo IP để chống dò mã.
const { reply, guardConfigured, requireAjax } = require("../_lib/http");
const SL = require("../_lib/sharelink");
const CK = require("../_lib/candcookie");
const _hits = new Map();
function limited(req) {
  const h = (req && req.headers) || {}, k = String(h["x-azure-clientip"] || h["x-forwarded-for"] || "").split(",")[0].trim() || "unknown", now = Date.now();
  const list = (_hits.get(k) || []).filter((t) => now - t < 10 * 60 * 1000); list.push(now); _hits.set(k, list);
  if (_hits.size > 5000) _hits.clear();
  return list.length > 20;
}
module.exports = async function (context, req) {
  try {
    if (guardConfigured(context)) return;
    if (!requireAjax(context, req)) return;
    if (limited(req)) return reply(context, 429, { ok: false, error: "Thử quá nhiều lần, vui lòng đợi ít phút." });
    const k = String((req.body || {}).k || "").trim();
    if (!/^[A-Za-z0-9_-]{20,60}$/.test(k)) return reply(context, 400, { ok: false, error: "Link không hợp lệ." });
    const e = (req.body || {}).env || {}, cl = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u001f]+/g, " ").trim().slice(0, n);
    const d = require("../_lib/device").capture(req, null, "view");
    const visit = { ip: d.ip || "", dev: [d.type, d.os, d.browser].filter(Boolean).join(" · ").slice(0, 80), lang: cl(e.lang, 20), tz: cl(e.tz, 40), scr: cl(e.scr, 20), ref: cl(e.ref, 80) };
    const r = await SL.redeem(k, visit);
    if (!r) return reply(context, 403, { ok: false, error: "Link đã hết hạn hoặc đã bị thu hồi. Vui lòng liên hệ Đào tạo Kinh doanh để lấy link mới." });
    require("../_lib/activity").write(Object.assign({}, req, { headers: Object.assign({}, req.headers, { cookie: CK.slCookie(r.id, r.name, r.expiresAt, 60).split(";")[0] }) }), { page: "sanpham", action: "gate", detail: "Vào bằng link: " + r.name });
    reply(context, 200, { ok: true, name: "Link: " + r.name, expiresAt: r.expiresAt });
    CK.attach(context, SL.cookieFor(r));
  } catch (e) { context.log.error(e); return reply(context, 500, { ok: false, error: "Lỗi máy chủ." }); }
};
