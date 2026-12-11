// THUẬT NGỮ sản phẩm: khi nhân viên bấm vào một thuật ngữ trong chi tiết sản phẩm thì hiện giải thích.
// Nguồn: (1) các dòng chú giải dưới bảng trong file Excel (dạng "- Thuật ngữ: giải thích"), tự rút ra khi nhập file;
//        (2) phần quản trị viên tự soạn trong trang Dữ liệu sản phẩm (ưu tiên hơn nếu trùng tên). Không có nguồn thì không hiện, không tự suy diễn.
const store = require("./store");
const PR = require("./products");
const KEY = "kb/glossary.json";
const clip = (s, n) => String(s == null ? "" : s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, n);
const key = (s) => PR.noTone(String(s || "")).toLowerCase().replace(/[^a-z0-9]+/g, "");

function fromNotes(cats) {
  const out = [];
  (cats || []).forEach((c) => (c.notes || []).forEach((line) => {
    const m = /^\s*[-•]\s*(.{2,70}?)\s*:\s+(.{12,})$/.exec(String(line));
    if (m) out.push({ t: clip(m[1], 70), a: [], x: clip(m[2], 600), src: "excel" });
  }));
  return out;
}
async function stored() { const o = await store.get(KEY); return o && Array.isArray(o.items) ? o : { items: [], updatedAt: 0, by: "" }; }
async function merged() {
  const d = await PR.load(), mine = (await stored()).items, seen = new Set(mine.map((x) => key(x.t)));
  return mine.map((x) => ({ t: x.t, a: x.a || [], x: x.x, src: "admin" })).concat(fromNotes(d.categories).filter((x) => !seen.has(key(x.t))));
}
async function save(items, by) {
  const clean = [], seen = new Set();
  (Array.isArray(items) ? items : []).slice(0, 400).forEach((x) => {
    const t = clip(x && x.t, 70), k = key(t); if (!t || !k || seen.has(k)) return; seen.add(k);
    const text = clip(x.x, 800); if (!text) return;
    clean.push({ t, a: (Array.isArray(x.a) ? x.a : []).map((s) => clip(s, 70)).filter(Boolean).slice(0, 8), x: text });
  });
  await store.put(KEY, { items: clean, updatedAt: Date.now(), by: clip(by, 120) });
  return clean;
}
// Tên thông số (cột) và giá trị hay gặp nhưng chưa có giải thích: gợi ý để quản trị viên soạn
async function suggest(covered) {
  const d = await PR.load(), cnt = {}, have = new Set();
  covered.forEach((x) => { have.add(key(x.t)); (x.a || []).forEach((a) => have.add(key(a))); });
  const lab = {};
  (d.categories || []).forEach((c) => c.items.forEach((it) => { if (!it.active) return; (it.fields || []).forEach((f) => {
    const kk = clip(f.k, 50); if (kk) lab[kk] = (lab[kk] || 0) + 1;
    const v = clip(f.v, 40); if (!v || v.length > 28 || /^[\d.,\s]+$/.test(v) || /^(không|có|không có|tất cả|gt|mt|oem|khác|karofi|livotec)$/i.test(v)) return;
    cnt[v] = (cnt[v] || 0) + 1;
  }); }));
  const labels = Object.keys(lab).filter((v) => !have.has(key(v))).sort((a, b) => lab[b] - lab[a]).slice(0, 40).map((v) => ({ t: v, n: lab[v], label: true }));
  return labels.concat(Object.keys(cnt).filter((v) => !have.has(key(v)) && cnt[v] >= 2).sort((a, b) => cnt[b] - cnt[a]).slice(0, 60).map((v) => ({ t: v, n: cnt[v] })));
}
module.exports = { merged, stored, save, suggest, fromNotes, key };
