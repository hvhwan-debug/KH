// Phiếu kết quả thử nghiệm (QCVN 6-1:2010/BYT) của từng model. Tệp PDF nằm trong api/_lib/assets/certs, danh sách ở manifest.json.
// Ghép vào sản phẩm theo mã model (khi chạy), nên khi dữ liệu sản phẩm thêm model mới có phiếu thì tự hiện, không phải làm lại.
const fs = require("fs"), path = require("path");
const DIR = path.join(__dirname, "assets", "certs");
const noTone = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D");
const key = (s) => noTone(s).toUpperCase().replace(/[^A-Z0-9]/g, "");
// phiếu dùng chung cho nhiều model (ghi theo tên tệp)
const MULTI = [[/S2-S6-S22-S66/i, ["PLATINUMS2", "PLATINUMS6", "PLATINUMS22", "PLATINUMS66"]], [/^L56,\s*L36/i, ["L56", "L36", "K20", "SA5"]]];
let cache = null;
function all() {
  if (cache) return cache;
  let man = []; try { man = JSON.parse(fs.readFileSync(path.join(DIR, "manifest.json"), "utf8")); } catch (e) { man = []; }
  cache = man.map((m) => {
    const multi = MULTI.find((x) => x[0].test(m.label));
    const keys = Array.isArray(m.models) ? m.models.map(key) : multi ? multi[1] : [key(m.label)];
    // "T69", "638"... trong giấy chứng nhận là mã Livotec: thêm dạng đầy đủ để khớp "Livotec T69"
    if (Array.isArray(m.models)) m.models.forEach((x) => { if (/^livotec/i.test(x)) { const k = key(x); keys.push(k.replace(/^LIVOTEC/, "")); } });
    const ks = keys.slice(); keys.forEach((k) => { if (/^CAFE/.test(k)) ks.push("KAFE" + k.slice(4)); });   // "CAFÉ" / "KAFÉ" là một
    return { id: m.id, brand: m.brand, label: m.label, pages: m.pages, keys: ks, title: m.title || ("Phiếu thử nghiệm " + m.label), note: m.note || "Kết quả thử nghiệm chất lượng nước theo QCVN 6-1:2010/BYT.", kind: m.kind || "ptn" };
  });
  return cache;
}
const COLOR = /(XANH|TRANG|DEN|VANG|HONG|XAM|DO)$/;
function match(item) {
  const k = key(item.model), k2 = k.replace(COLOR, "");
  if (!k) return [];
  return all().filter((c) => c.keys.some((t) => k === t || k2 === t || (t.length >= 3 && /[A-Z]/.test(t) && /\d/.test(t) && (k.endsWith(t) || k2.endsWith(t)) && !/^\d+$/.test(t))));
}
const pub = (c) => ({ id: c.id, label: c.label, pages: c.pages, title: c.title, note: c.note, kind: c.kind });
function forItem(item) { return match(item).map(pub); }
function file(id) { const c = all().find((x) => x.id === id); if (!c) return null; try { return { c, buf: fs.readFileSync(path.join(DIR, c.id + ".pdf")) }; } catch (e) { return null; } }
module.exports = { all, forItem, file, key };
