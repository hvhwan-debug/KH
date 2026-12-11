// Nhân viên (đã quét mặt hoặc cầm link) phản hồi một thông tin sản phẩm chưa đúng: chỉ ghi vào hàng chờ, KHÔNG đổi dữ liệu.
const { reply, guardConfigured, requireAjax } = require("../_lib/http");
const SL = require("../_lib/sharelink");
const PR = require("../_lib/products");
const FB = require("../_lib/prodfeedback");
const _hits = new Map();
function limited(key) { const now = Date.now(), l = (_hits.get(key) || []).filter((t) => now - t < 86400000); l.push(now); _hits.set(key, l); if (_hits.size > 3000) _hits.clear(); return l.length > 40; }
module.exports = async function (context, req) {
  try {
    if (guardConfigured(context)) return;
    if (req.method !== "POST") return reply(context, 405, { ok: false, error: "Phương thức không hợp lệ." });
    if (!requireAjax(context, req)) return;
    const s = await SL.session(req);
    if (!s) return reply(context, 401, { ok: false, error: "Vui lòng xác thực khuôn mặt để gửi phản hồi." });
    if (limited(s.code)) return reply(context, 429, { ok: false, error: "Hôm nay bạn đã gửi quá nhiều phản hồi, vui lòng thử lại ngày mai." });
    const b = req.body || {}, id = String(b.id || "").slice(0, 120), kind = String(b.kind || "field"), key = String(b.key || "").slice(0, 80);
    const d = await PR.load(); let item = null; (d.categories || []).forEach((c) => c.items.forEach((x) => { if (x.id === id) item = x; }));
    if (!item) return reply(context, 404, { ok: false, error: "Không tìm thấy sản phẩm." });
    let current = "";
    if (kind === "field") { const f = item.fields.find((y) => y.k === key); if (!f) return reply(context, 400, { ok: false, error: "Không tìm thấy thông tin này." }); current = f.v; }
    else if (kind === "price") { const p = item.price.find((y) => y.label === key); if (!p) return reply(context, 400, { ok: false, error: "Không tìm thấy mức giá này." }); current = p.value; }
    else if (kind === "name") current = item.name; else if (kind === "status") current = item.status || ""; else return reply(context, 400, { ok: false, error: "Yêu cầu không hợp lệ." });
    let r; try { r = await FB.add({ by: s.name, code: s.code, pid: id, model: item.model, kind, key, current, proposed: b.proposed, note: b.note }); } catch (e) { return reply(context, 400, { ok: false, error: e.message }); }
    require("../_lib/activity").write(req, { page: "sanpham", action: "feedback", target: item.model, detail: (key || kind) });
    return reply(context, 200, { ok: true, duplicate: r.dup });
  } catch (e) { context.log.error(e); return reply(context, 500, { ok: false, error: "Lỗi máy chủ." }); }
};
