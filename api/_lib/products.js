// Dữ liệu sản phẩm (nhập từ file Excel "Bảng tóm tắt thông tin sản phẩm"): chuẩn hoá -> lưu danh mục -> đồng bộ sang kho kiến thức của trợ lí KAI.
// Mỗi sheet = một ngành hàng. Cột nội bộ (kênh phân phối, mã tạm, ghi chú nội bộ...) bị loại, nhân viên không thấy.
const store = require("./store");
const kb = require("./kai-kb");

const KEY = "kb/products.json";
const noTone = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const clip = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, n);
const slug = (s) => noTone(s).replace(/\s+/g, "-").slice(0, 40) || "sp";

// Cột nội bộ: không đưa lên cho nhân viên (so khớp theo tên cột đã bỏ dấu, chữ thường)
const HIDDEN = new Set(["product id", "stt", "dmx", "nk", "cp", "mt mb", "nskx", "gt", "gt 2", "showroom", "loc tong", "sub cat remind", "note", "ghi chu", "van de", "mockup id", "lam moi", "cai tien", "cnhq", "qcvn", "thoi gian ra mat du kien", "tong", "luu y khac"]);
const BAD_VAL = /^(#+|#n\/a|#ref!?|#value!?|#div\/0!?|nan|null|undefined|-|–|—)$/i;
const ACTIVE = /dang kinh doanh|moi|dang ban/;
const EMPTY_HDR = (h) => !String(h || "").trim();

function cleanVal(v) { const t = String(v == null ? "" : v).replace(/\s+/g, " ").trim(); return BAD_VAL.test(t) ? "" : t; }
function fmtPrice(v) {
  const t = cleanVal(v); if (!t) return "";
  const n = Number(t.replace(/[.,\s]/g, ""));
  if (/^\d[\d.,\s]*$/.test(t) && isFinite(n) && n >= 1000) return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ".") + "đ";
  return t;
}
const isModelHdr = (h) => /^(model|ma sp|ma san pham)$/.test(noTone(h));
const isNameHdr = (h) => /^(san pham|ten san pham|ten)$/.test(noTone(h));
const isStatusHdr = (h) => /^tinh trang$/.test(noTone(h));
const isPriceHdr = (h) => /(^| )gia( |$)/.test(noTone(h)) && !/gia ro/.test(noTone(h));

// Tìm dòng tiêu đề: dòng đầu có từ 4 ô trở lên và có cột mã/model, hoặc dòng "Hạng mục" (bảng xoay: mỗi cột là một model)
function findHeader(rows) {
  for (let i = 0; i < Math.min(rows.length, 20); i++) {
    const r = (rows[i] || []).map((c) => String(c || "").trim()), n = r.filter(Boolean).length;
    if (n >= 3 && /^hang muc$/.test(noTone(r[0] || r.find(Boolean)))) return { i, transposed: true };
    if (n >= 4 && r.some(isModelHdr)) return { i, transposed: false };
  }
  return null;
}

// Ngày dữ liệu của sheet: tìm "dd/mm/yyyy" hoặc "yyyy-mm-dd" trong các dòng phía trên bảng
function dataDate(rows, upto) {
  for (let i = 0; i < Math.min(upto, rows.length); i++) {
    const t = (rows[i] || []).join(" "), a = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(t);
    if (a) return String(a[1]).padStart(2, "0") + "/" + String(a[2]).padStart(2, "0") + "/" + a[3];
    const b = /(20\d{2})-(\d{2})-(\d{2})/.exec(t);
    if (b) return "tháng " + Number(b[2]) + "/" + b[1];
  }
  return "";
}
function normSheet(sh, nowDate) {
  const rows = (sh.rows || []).map((r) => (Array.isArray(r) ? r : []).map((c) => String(c == null ? "" : c).trim()));
  const hd = findHeader(rows); if (!hd) return null;
  const id = slug(sh.name), cat = { id, name: clip(sh.name, 60).replace(/\s+/g, " ").toLowerCase().replace(/(^|\s)\S/g, (m) => m.toUpperCase()), sheet: clip(sh.name, 60), shown: [], hidden: [], items: [], notes: [], dataDate: dataDate(rows, hd.i) };
  const brand = /karofi/i.test(sh.name) ? "Karofi" : /livotec/i.test(sh.name) ? "Livotec" : "";
  if (hd.transposed) {
    const H = rows[hd.i], first = H.findIndex(Boolean), cols = [];
    for (let j = first + 1; j < H.length; j++) if (H[j]) cols.push(j);
    cols.forEach((j) => {
      const fields = []; let price = [];
      for (let i = hd.i + 1; i < rows.length; i++) {
        const lab = rows[i][first] || rows[i].find(Boolean); const k = clip(rows[i][first], 80); if (!k) continue;
        if (HIDDEN.has(noTone(k))) continue;
        const v = cleanVal(rows[i][j]); if (!v) continue;
        if (isPriceHdr(k)) price.push({ label: k, value: fmtPrice(v) }); else fields.push({ k, v: clip(v, 600) });
      }
      if (fields.length || price.length) cat.items.push({ id: id + "-" + slug(H[j]), cat: id, brand, model: clip(H[j], 60), name: clip(H[j], 120), status: "", active: true, price, fields });
    });
    const labs = []; for (let i = hd.i + 1; i < rows.length; i++) { const k = clip(rows[i][first], 80); if (k) labs.push(k); }
    cat.shown = labs.filter((k) => !HIDDEN.has(noTone(k))); cat.hidden = labs.filter((k) => HIDDEN.has(noTone(k)));
    return cat;
  }
  const H = rows[hd.i], seen = {}, cols = [];
  H.forEach((h, j) => { let k = clip(h.replace(/\s+/g, " "), 80); if (!k) return; const nk = noTone(k); if (seen[nk]) { k += " (" + (++seen[nk]) + ")"; } else seen[nk] = 1; cols.push({ j, k, hide: HIDDEN.has(noTone(k.replace(/ \(\d+\)$/, ""))) }); });
  cat.shown = cols.filter((c) => !c.hide).map((c) => c.k); cat.hidden = cols.filter((c) => c.hide).map((c) => c.k);
  const mi = cols.find((c) => isModelHdr(c.k)), ni = cols.find((c) => isNameHdr(c.k)), si = cols.find((c) => isStatusHdr(c.k));
  for (let i = hd.i + 1; i < rows.length; i++) {
    const r = rows[i], model = cleanVal(r[mi.j]); if (!model) continue;
    const fields = [], price = []; let status = si ? cleanVal(r[si.j]) : "";
    cols.forEach((c) => {
      if (c.hide || c === mi || c === si) return;
      const v = cleanVal(r[c.j]); if (!v) return;
      if (c === ni) return;
      if (isPriceHdr(c.k)) price.push({ label: c.k, value: fmtPrice(v) }); else fields.push({ k: c.k, v: clip(v, 600) });
    });
    const nm = ni ? cleanVal(r[ni.j]) : "";
    // Dòng chú thích/giải thích phía dưới bảng (không có thông số nào): lưu thành ghi chú, không coi là sản phẩm.
    if ((!fields.length && !price.length) || /^(ma may tuong ung|tinh nang\*?$|may (de gam|tu dung|co tinh nang)|flagship|cay nong lanh hut binh\*|hang nang cap)/.test(noTone(model).toLowerCase())) { (cat.notes = cat.notes || []).push(clip(model, 400)); continue; }
    cat.items.push({ id: id + "-" + slug(model), cat: id, brand: brand || cleanVal((cols.find((c) => noTone(c.k) === "thuong hieu") && r[cols.find((c) => noTone(c.k) === "thuong hieu").j]) || ""), model: clip(model, 60), name: clip(nm || model, 160), status: clip(status, 40), active: !si || !status || ACTIVE.test(noTone(status)), price, fields });
  }
  // trùng model: giữ dòng đầu, đánh số các dòng sau để không đè nhau
  const cnt = {}; cat.items.forEach((x) => { cnt[x.id] = (cnt[x.id] || 0) + 1; if (cnt[x.id] > 1) x.id += "-" + cnt[x.id]; });
  return cat;
}

function normalize(sheets, fileName) {
  const cats = [], skipped = [];
  (Array.isArray(sheets) ? sheets : []).slice(0, 30).forEach((sh) => { const c = normSheet(sh); if (c && c.items.length) cats.push(c); else skipped.push(String(sh.name || "").slice(0, 60)); });
  return { cats, skipped, file: clip(fileName, 120) };
}

// So với danh mục đang dùng: sản phẩm mới / đổi giá / đổi tình trạng / không còn trong file
function diff(oldCat, newCats) {
  const old = {}; ((oldCat && oldCat.categories) || []).forEach((c) => c.items.forEach((x) => { old[x.id] = x; }));
  const out = { added: 0, priceChanged: [], statusChanged: [], removed: 0 }, seen = {};
  newCats.forEach((c) => c.items.forEach((x) => {
    seen[x.id] = 1; const o = old[x.id];
    if (!o) { out.added++; return; }
    const pn = x.price.map((p) => p.value).join("|"), po = o.price.map((p) => p.value).join("|");
    if (pn !== po) out.priceChanged.push({ model: x.model, from: po, to: pn });
    if ((x.status || "") !== (o.status || "")) out.statusChanged.push({ model: x.model, from: o.status || "", to: x.status || "" });
  }));
  Object.keys(old).forEach((k) => { if (!seen[k]) out.removed++; });
  return out;
}

async function load() { return (await store.get(KEY)) || { categories: [], updatedAt: 0 }; }
async function save(cats, meta) {
  const d = { categories: cats, updatedAt: Date.now(), file: meta.file || "", sheetDate: meta.sheetDate || "", by: meta.by || "" };
  await store.put(KEY, d); return d;
}

// ---- đồng bộ sang trợ lí KAI: mỗi ngành hàng thành một hoặc vài tài liệu (tối đa ~50.000 ký tự mỗi tài liệu) ----
const itemText = (x) => "### " + x.model + (x.name && x.name !== x.model ? " — " + x.name : "") + (x.status ? " (" + x.status + ")" : "") + "\n" +
  x.price.map((p) => "- " + p.label + ": " + p.value).join("\n") + (x.price.length ? "\n" : "") + x.fields.map((f) => "- " + f.k + ": " + f.v).join("\n");
function kaiDocs(cats, dateTxt) {
  const docs = [];
  cats.forEach((c) => {
    const act = c.items.filter((x) => x.active), off = c.items.filter((x) => !x.active);
    const head = "Thông tin sản phẩm ngành hàng " + c.name + (dateTxt ? " (dữ liệu cập nhật " + dateTxt + ")" : "") + ". Giá ghi trong tài liệu này là GIÁ NIÊM YẾT (không phải giá thuần đại lý). Chỉ trả lời theo dữ liệu có trong tài liệu, không tự thêm số liệu.\n\n";
    let part = 1, cur = "";
    const flush = () => { if (cur.trim()) { docs.push({ id: "sp-" + c.id + "-" + part, title: "Sản phẩm: " + c.name + (part > 1 || act.length > 40 ? " (phần " + part + ")" : ""), text: head + cur.trim() }); part++; cur = ""; } };
    act.forEach((x) => { const t = itemText(x) + "\n\n"; if ((cur + t).length > 45000) flush(); cur += t; });
    if (off.length) cur += "### Sản phẩm không còn kinh doanh / tạm dừng / đang phát triển (chỉ liệt kê model)\n" + off.map((x) => "- " + x.model + (x.status ? " (" + x.status + ")" : "")).join("\n") + "\n";
    flush();
  });
  return docs;
}
async function syncKai(cats, dateTxt, by) {
  const docs = await kb.getDocs(), now = Date.now(), fresh = kaiDocs(cats, dateTxt), keep = docs.filter((d) => !/^sp-/.test(String(d.id)));
  fresh.forEach((d) => keep.unshift({ id: d.id, title: d.title, text: d.text, enabled: true, createdAt: now, updatedAt: now, updatedBy: by || "" }));
  await kb.saveDocs(keep);
  return fresh.length;
}

// Một sheet có thể chứa cả Karofi lẫn Livotec: tên ngành hàng theo thương hiệu của từng model (model bắt đầu bằng "Livotec" là Livotec)
function catLabel(name, model) { const m = String(model || ""), b = /^livotec\b/i.test(m) ? "Livotec" : /^(kori ?home\b|wpk\b)/i.test(m) ? "Korihome" : ""; return b && /livotec|karofi|kori ?home/i.test(name) ? String(name).replace(/livotec|karofi|kori ?home/ig, b) : name; }

module.exports = { catLabel, normalize, dataDate, diff, load, save, syncKai, kaiDocs, noTone };
