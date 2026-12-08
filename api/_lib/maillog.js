// Sổ thư đã gửi: mỗi email gửi đi qua mail.send được ghi 1 dòng (người nhận, tiêu đề, giờ gửi, kết quả) kèm nội dung để xem lại,
// và một ảnh theo dõi 1x1 để biết người nhận đã mở thư chưa. LƯU Ý: lượt mở chỉ mang tính tham khảo (xem chú thích ở trang tra cứu).
// Mọi hàm ở đây KHÔNG được làm hỏng việc gửi thư: lỗi sổ ghi chỉ bị bỏ qua.
const crypto = require("crypto");
const store = require("./store");

const MAX_PER_MONTH = 4000, BODY_MAX = 1500000, PREFETCH_MS = 8000;
const ym = (ms) => new Date(ms + 7 * 3600000).toISOString().slice(0, 7).replace("-", "");
const idxKey = (m) => "kt/maillog/" + m + ".json";
const bodyKey = (id) => "kt/maillog/body/" + id + ".json";
const goodId = (id) => /^\d{6}-[a-f0-9]{12}$/.test(String(id || ""));
const clip = (s, n) => String(s == null ? "" : s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").slice(0, n);
const toText = (to) => (Array.isArray(to) ? to : [to]).map((x) => (x && x.address) || x || "").filter(Boolean).join(", ");

function newId(now) { return ym(now) + "-" + crypto.randomBytes(6).toString("hex"); }

// Chèn ảnh theo dõi vào cuối phần thân HTML.
function withPixel(html, id, appUrl) {
  if (!html || !appUrl || !/<\/body>/i.test(html)) return html;
  return String(html).replace(/<\/body>/i, '<img src="' + appUrl + "/api/mail-open?i=" + id + '" width="1" height="1" alt="" style="display:block;width:1px;height:1px;border:0;opacity:0"></body>');
}
const stripPixel = (html) => String(html || "").replace(/<img src="[^"]*\/api\/mail-open\?i=[^"]*"[^>]*>/g, "");

// Thay cid:xxx bằng ảnh nhúng để xem lại được thư có ảnh đính kèm.
function inlineCids(html, atts) {
  let out = String(html || ""), used = 0;
  (atts || []).forEach((a) => {
    if (!a || !a.cid || !a.content) return;
    const buf = Buffer.isBuffer(a.content) ? a.content : Buffer.from(String(a.content));
    if (used + buf.length > 900000) return; used += buf.length;
    out = out.split("cid:" + a.cid).join("data:" + (a.contentType || "image/png") + ";base64," + buf.toString("base64"));
  });
  return out;
}

async function record(m) {
  try {
    const at = m.at || Date.now(), id = m.id;
    const item = { id, at, to: clip(toText(m.to), 200), subject: clip(m.subject, 240), ok: !!m.ok, err: m.ok ? "" : clip(m.err, 160), kind: clip(m.kind, 30), n: 0, fo: 0, lo: 0, att: (m.attachments || []).filter((a) => a && !a.cid).length };
    let html = inlineCids(m.html, m.attachments);
    if (html.length > BODY_MAX) html = "";
    await store.put(bodyKey(id), { html, text: clip(m.text, 20000), from: clip(m.from, 120) });
    await store.update(idxKey(ym(at)), (cur) => {
      const doc = cur && Array.isArray(cur.items) ? cur : { v: 1, items: [] };
      doc.items.push(item);
      if (doc.items.length > MAX_PER_MONTH) doc.items = doc.items.slice(-MAX_PER_MONTH);
      return doc;
    });
  } catch (e) { /* bỏ qua */ }
}

async function recordOpen(id) {
  try {
    if (!goodId(id)) return;
    const now = Date.now();
    await store.update(idxKey(String(id).slice(0, 6)), (cur) => {
      if (!cur || !Array.isArray(cur.items)) return cur;
      const it = cur.items.find((x) => x.id === id);
      if (!it || now - it.at < PREFETCH_MS) return cur; // máy chủ thư quét ngay lúc nhận: không tính
      it.n = (it.n || 0) + 1; if (!it.fo) it.fo = now; it.lo = now;
      return cur;
    });
  } catch (e) { /* bỏ qua */ }
}

async function list(month, q) {
  const m = /^\d{6}$/.test(String(month || "")) ? month : ym(Date.now());
  let doc = null; try { doc = await store.get(idxKey(m)); } catch (e) { doc = null; }
  let items = ((doc && doc.items) || []).slice().reverse();
  const s = String(q || "").trim().toLowerCase();
  if (s) items = items.filter((x) => (x.to + " " + x.subject).toLowerCase().indexOf(s) >= 0);
  const all = (doc && doc.items) || [];
  return { month: m, total: all.length, sent: all.filter((x) => x.ok).length, opened: all.filter((x) => x.ok && x.n).length, items: items.slice(0, 400) };
}
async function body(id) {
  if (!goodId(id)) return null;
  try { const d = await store.get(bodyKey(id)); return d ? { html: stripPixel(d.html), text: d.text || "", from: d.from || "" } : null; } catch (e) { return null; }
}

module.exports = { newId, withPixel, record, recordOpen, list, body, goodId };
