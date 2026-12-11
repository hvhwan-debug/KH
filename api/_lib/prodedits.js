// CHỈNH SỬA SẢN PHẨM QUA LINK: lớp chỉnh sửa nằm RIÊNG, đè lên dữ liệu nhập từ Excel (nhập Excel mới không làm mất chỉnh sửa; sản phẩm giữ nguyên mã id).
// Mọi thay đổi ghi vào sổ lịch sử (ai sửa, lúc nào, trường nào, giá trị trước / sau) và hoàn tác được từng thay đổi.
const store = require("./store");
const KEY = "kb/product-edits.json", LOG = "kb/product-edit-log.json", MAXLOG = 5000;
const clip = (s, n) => String(s == null ? "" : s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ").trim().slice(0, n);
const BRANDS = ["Karofi", "Livotec", "Korihome", "Purastar"];
const noTone = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D");
async function edits() { const v = await store.get(KEY); return v && v.items ? v : { items: {} }; }
// Áp lớp chỉnh sửa vào dữ liệu (trả bản sao cho các sản phẩm bị sửa)
function apply(d, ed) {
  const E = (ed && ed.items) || {}; if (!Object.keys(E).length) return d;
  return Object.assign({}, d, { categories: (d.categories || []).map((c) => Object.assign({}, c, { items: c.items.map((x) => E[x.id] ? merge(x, E[x.id]) : x) })) });
}
function merge(x, e) {
  const o = Object.assign({}, x);
  if (e.name != null) o.name = e.name;
  if (e.status != null) o.status = e.status;
  if (e.brand) o.lbBrand = e.brand;
  if (e.type) o.lbType = e.type;
  if (e.fields) {
    const F = e.fields, seen = {};
    o.fields = x.fields.filter((f) => F[f.k] !== null).map((f) => { seen[f.k] = 1; return F[f.k] !== undefined ? { k: f.k, v: F[f.k] } : f; });
    Object.keys(F).forEach((k) => { if (F[k] !== null && !seen[k] && !x.fields.some((f) => f.k === k)) o.fields.push({ k, v: F[k] }); });
  }
  if (e.price) {
    const P = e.price, seen = {};
    o.price = x.price.filter((p) => P[p.label] !== null).map((p) => { seen[p.label] = 1; return P[p.label] !== undefined ? { label: p.label, value: P[p.label] } : p; });
    Object.keys(P).forEach((k) => { if (P[k] !== null && !seen[k] && !x.price.some((p) => p.label === k)) o.price.push({ label: k, value: P[k] }); });
  }
  return o;
}
// Giá trị cơ sở (từ Excel) của một trường, để so sánh / dọn lớp chỉnh sửa khi giá trị về lại như gốc
function baseVal(x, kind, key) {
  if (kind === "field") { const f = x.fields.find((y) => y.k === key); return f ? f.v : null; }
  if (kind === "price") { const p = x.price.find((y) => y.label === key); return p ? p.value : null; }
  if (kind === "name") return x.name || ""; if (kind === "status") return x.status || "";
  if (kind === "brand" || kind === "type") return "";
  return null;
}
function setOne(E, id, kind, key, val, base) {
  const it = E[id] || (E[id] = {});
  const same = val === base;
  if (kind === "name" || kind === "status" || kind === "brand" || kind === "type") { if (same || (val === "" && (kind === "brand" || kind === "type"))) delete it[kind]; else it[kind] = val; }
  else { const m = kind === "field" ? "fields" : "price"; it[m] = it[m] || {}; if (same) delete it[m][key]; else it[m][key] = val; if (!Object.keys(it[m]).length) delete it[m]; }
  if (!Object.keys(it).length) delete E[id];
}
// patch: { name, status, brand, type, fields:[{k,v}], price:[{label,value}] } -> danh sách thay đổi đã ghi
async function save(base, id, patch, by) {
  const x = base, cur = merge(x, ((await edits()).items || {})[id] || {}), changes = [];
  const want = (kind, key, val) => { const now = kind === "brand" ? (cur.lbBrand || "") : kind === "type" ? (cur.lbType || "") : kind === "field" ? (cur.fields.find((f) => f.k === key) || {}).v : kind === "price" ? (cur.price.find((p) => p.label === key) || {}).value : cur[kind]; if ((now == null ? null : now) !== (val == null ? null : val)) changes.push({ kind, key: key || "", from: now == null ? null : now, to: val }); };
  if (patch.name != null) { const v = clip(patch.name, 200); if (!v) throw new Error("Tên sản phẩm không được để trống."); want("name", "", v); }
  if (patch.status != null) want("status", "", clip(patch.status, 100));
  if (patch.brand != null) { const b = clip(patch.brand, 30); if (b && !BRANDS.includes(b)) throw new Error("Thương hiệu không hợp lệ."); want("brand", "", b); }
  if (patch.type != null) want("type", "", clip(patch.type, 60));
  if (Array.isArray(patch.fields)) {
    if (patch.fields.length > 120) throw new Error("Quá nhiều thông số.");
    const keep = {}; patch.fields.forEach((f) => { const k = clip(f && f.k, 80), v = clip(f && f.v, 1500); if (!k || v === "") return; keep[k] = 1; want("field", k, v); });
    cur.fields.forEach((f) => { if (!keep[f.k]) want("field", f.k, null); });
  }
  if (Array.isArray(patch.price)) patch.price.forEach((p) => { const k = clip(p && p.label, 80); if (k) want("price", k, clip(p.value, 80) || null); });
  if (!changes.length) return [];
  const at = Date.now(), name = x.model;
  await store.update(KEY, (c) => { const d = c && c.items ? c : { items: {} }; changes.forEach((ch) => setOne(d.items, id, ch.kind, ch.key, ch.to, baseVal(x, ch.kind, ch.key))); d.updatedAt = at; return d; });
  const rows = changes.map((ch, i) => ({ id: at.toString(36) + i + Math.random().toString(36).slice(2, 5), at, by: clip(by, 80), pid: id, model: name, kind: ch.kind, key: ch.key, from: ch.from, to: ch.to }));
  await store.update(LOG, (l) => { const a = Array.isArray(l) ? l : []; rows.forEach((r) => a.push(r)); return a.length > MAXLOG ? a.slice(-MAXLOG) : a; });
  return rows;
}
async function log(limit) { const l = (await store.get(LOG)) || []; return (Array.isArray(l) ? l : []).slice(-(limit || 300)).reverse(); }
// Hoàn tác một thay đổi trong lịch sử: đưa trường về giá trị trước đó (ghi thêm một dòng lịch sử mới)
async function revert(base, logId, by) {
  const l = (await store.get(LOG)) || [], r = l.find((x) => x.id === logId);
  if (!r) throw new Error("Không tìm thấy dòng lịch sử.");
  const x = base; if (!x) throw new Error("Sản phẩm không còn trong dữ liệu.");
  const cur = merge(x, ((await edits()).items || {})[r.pid] || {});
  const p = {};
  if (r.kind === "name" || r.kind === "status" || r.kind === "brand" || r.kind === "type") p[r.kind] = r.from == null ? "" : r.from;
  else if (r.kind === "field") p.fields = cur.fields.filter((f) => f.k !== r.key).concat(r.from == null ? [] : [{ k: r.key, v: r.from }]);
  else if (r.kind === "price") p.price = [{ label: r.key, value: r.from == null ? "" : r.from }];
  return save(x, r.pid, p, (by || "") + " (hoàn tác)");
}
// Áp một thay đổi đơn lẻ (dùng khi quản trị viên xác nhận phản hồi của nhân viên)
async function applyOne(base, id, kind, key, value, by) {
  const cur = merge(base, ((await edits()).items || {})[id] || {}), p = {};
  if (kind === "name") p.name = value; else if (kind === "status") p.status = value;
  else if (kind === "price") p.price = [{ label: key, value }];
  else { const has = cur.fields.some((f) => f.k === key); p.fields = (has ? cur.fields.map((f) => f.k === key ? { k: key, v: value } : f) : cur.fields.concat([{ k: key, v: value }])); }
  return save(base, id, p, by);
}
module.exports = { applyOne, edits, apply, merge, save, log, revert, BRANDS, noTone };
