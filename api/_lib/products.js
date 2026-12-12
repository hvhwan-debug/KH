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
const ACTIVE = /dang kinh doanh|moi|dang ban|dang xa|xa hang|xa not|thanh ly/;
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

// Sản phẩm bổ sung bằng mã nguồn (kèm nguồn chính thức): chỉ thêm khi chưa có trong dữ liệu đã nhập
function withSeed(d) {
  let sd; try { sd = require("./seed/livotec-bep-noi-com.json"); } catch (e) { return d; }
  const cats = (d.categories || []).map((c) => Object.assign({}, c, { items: c.items.slice() })), have = new Set();
  cats.forEach((c) => c.items.forEach((x) => have.add(x.id)));
  (sd.items || []).forEach((r) => {
    if (have.has(r.item.id)) return;
    let c = cats.find((y) => y.id === r.catId);
    if (!c) { const nm = (sd.cats || {})[r.catId] || r.catId; c = { id: r.catId, name: nm, sheet: nm, shown: [], hidden: [], items: [], notes: [], dataDate: "" }; cats.push(c); }
    c.items.push(JSON.parse(JSON.stringify(r.item)));
  });
  // Bổ sung thông số lấy từ trang chính thức của hãng: chỉ thêm mục mà sản phẩm chưa có, không ghi đè dữ liệu đã nhập
  try {
    const ko = require("./seed/official-specs.json").items || {}, nk = (t) => String(t || "").toUpperCase().replace(/[^A-Z0-9]+/g, "");
    const byKey = {}; Object.keys(ko).forEach((k) => { byKey[nk(k)] = ko[k]; });
    cats.forEach((c) => { c.items = c.items.map((x) => {
      const m = nk(x.model), add = byKey[m] || byKey[m.replace(/(XANH|TRANG|TRẮNG)$/, "")];
      if (!add) return x;
      const keys = new Set((x.fields || []).map((f) => nk(f.k))), extra = add.filter((f) => !keys.has(nk(f[0]))).map((f) => ({ k: f[0], v: f[1] }));
      return extra.length ? Object.assign({}, x, { fields: (x.fields || []).concat(extra) }) : x;
    }); });
  } catch (e) { /* không có tệp bổ sung */ }
  return Object.assign({}, d, { categories: cats });
}
async function loadBase() { return withSeed((await store.get(KEY)) || { categories: [], updatedAt: 0 }); }
// Dữ liệu đang dùng = dữ liệu nhập từ Excel + lớp chỉnh sửa qua link (xem _lib/prodedits.js)
async function load() { const d = await loadBase(); try { const PE = require("./prodedits"); return PE.apply(d, await PE.edits()); } catch (e) { return d; } }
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

// Nhãn ngành hàng theo TỪNG sản phẩm (một sheet có thể chứa nhiều thương hiệu và nhiều loại): thương hiệu lấy từ cột "Thương hiệu"
// (không có thì theo tiền tố model), loại lấy từ cột "Dòng sản phẩm": cây nóng lạnh (hút bình, úp bình, lọc RO) ghi "Cây nóng lạnh", còn lại giữ tên ngành hàng.
const BRANDS = ["Karofi", "Livotec", "Korihome", "Purastar"];
function fieldOf(x, key) { const f = (x.fields || []).find((y) => noTone(y.k).toLowerCase() === key); return f ? String(f.v || "").trim() : ""; }
function brandOf(x, sheetBrand) {
  if (x.lbBrand) return x.lbBrand;
  const m = String(x.model || ""), fb = fieldOf(x, "thuong hieu"), hit = BRANDS.find((b) => b.toLowerCase() === noTone(fb).toLowerCase());
  if (hit) return hit;
  if (/^livotec\b/i.test(m)) return "Livotec";
  if (/^(kori ?home|wpk)\b/i.test(m)) return "Korihome";
  if (/^(lwh|lid|lis)\b/i.test(m)) return "Livotec"; // bình nước nóng, bếp từ đôi / đơn: dòng Livotec
  return x.brand || sheetBrand || "";
}
function catLabel(name, x) {
  const it = x && typeof x === "object" ? x : { model: x, fields: [] };
  const b = brandOf(it, ""), line = noTone(fieldOf(it, "dong san pham")).toLowerCase();
  const base = String(name).replace(/livotec|karofi|kori ?home|purastar/ig, "").replace(/\s+/g, " ").trim();
  const type = it.lbType || (/^cay nong lanh/.test(line) ? "Cây nóng lạnh" : /^may chuyen doi/.test(line) ? "Máy chuyển đổi" : base);
  return { type, brand: b, label: (type + " " + b).trim() };
}

// Tên hiển thị: bỏ tên thương hiệu SAI lẫn trong tên (vd. "Máy lọc nước Karofi Livotec 612" -> "Máy lọc nước Livotec 612") và gọi đúng loại cho cây nóng lạnh
function cleanName(name, x, sheetName) {
  const L = catLabel(sheetName || "", x); let n = String(name || "");
  if (L.brand && n.toLowerCase().indexOf(L.brand.toLowerCase()) >= 0) BRANDS.filter((b) => b !== L.brand).forEach((b) => { n = n.replace(new RegExp("\\b" + b + "\\s*", "ig"), ""); });
  if (L.type === "Cây nóng lạnh") n = n.replace(/^máy lọc nước( nóng lạnh)?/i, "Cây nóng lạnh");
  else if (L.type === "Máy chuyển đổi") n = n.replace(/^máy lọc nước( hydro-ion kiềm)?/i, "Máy chuyển đổi$1");
  return n.replace(/\s+/g, " ").trim();
}

// ---- Thêm tay một sản phẩm (không cần file Excel). Sản phẩm thêm tay có cờ manual:true và được giữ lại khi nhập file Excel mới. ----
async function addItem(b, by) {
  const model = clip(b.model, 60); if (!model) return { error: "Hãy nhập model." };
  const base = await loadBase(), cats = base.categories || [];
  let cat = cats.find((c) => c.id === String(b.catId || ""));
  if (!cat) {
    const nm = clip(b.catName, 60).replace(/\s+/g, " "); if (!nm) return { error: "Hãy chọn ngành hàng hoặc nhập tên ngành hàng mới." };
    cat = cats.find((c) => c.id === slug(nm));
    if (!cat) { cat = { id: slug(nm), name: nm.toLowerCase().replace(/(^|\s)\S/g, (m) => m.toUpperCase()), sheet: nm, shown: [], hidden: [], items: [], notes: [], dataDate: "" }; cats.push(cat); }
  }
  const id = cat.id + "-" + slug(model);
  if (cats.some((c) => c.items.some((x) => x.id === id))) return { error: "Model " + model + " đã có trong ngành hàng này." };
  const fields = (Array.isArray(b.fields) ? b.fields : []).slice(0, 60).map((f) => ({ k: clip(f && f.k, 80), v: clip(cleanVal(f && f.v), 600) })).filter((f) => f.k && f.v);
  const price = (Array.isArray(b.price) ? b.price : []).slice(0, 5).map((p) => ({ label: clip(p && p.label, 80) || "Giá niêm yết (VNĐ)", value: fmtPrice(p && p.value) })).filter((p) => p.value);
  if (!fields.length && !price.length) return { error: "Hãy nhập ít nhất một thông số hoặc giá." };
  const status = clip(b.status, 40), brand = clip(b.brand, 40) || (/karofi/i.test(cat.sheet) ? "Karofi" : /livotec/i.test(cat.sheet) ? "Livotec" : "");
  const item = { id, cat: cat.id, brand, model, name: clip(b.name, 160) || model, status, active: !status || ACTIVE.test(noTone(status)), price, fields, manual: true, addedBy: by, addedAt: Date.now() };
  cat.items.push(item);
  const saved = await save(cats, { file: base.file, sheetDate: base.sheetDate, by: base.by || by });
  const dt = new Date(saved.updatedAt + 7 * 3600e3), dateTxt = String(dt.getUTCDate()).padStart(2, "0") + "/" + String(dt.getUTCMonth() + 1).padStart(2, "0") + "/" + dt.getUTCFullYear();
  await syncKai(cats, dateTxt, by);
  return { ok: true, id, cat: cat.name };
}
async function removeManual(id, by) {
  const base = await loadBase(), cats = base.categories || []; let hit = false;
  cats.forEach((c) => { const n = c.items.length; c.items = c.items.filter((x) => !(x.id === id && x.manual)); if (c.items.length !== n) hit = true; });
  if (!hit) return { error: "Chỉ xóa được sản phẩm thêm tay." };
  const saved = await save(cats.filter((c) => c.items.length), { file: base.file, sheetDate: base.sheetDate, by: base.by || by });
  const dt = new Date(saved.updatedAt + 7 * 3600e3), dateTxt = String(dt.getUTCDate()).padStart(2, "0") + "/" + String(dt.getUTCMonth() + 1).padStart(2, "0") + "/" + dt.getUTCFullYear();
  await syncKai(saved.categories, dateTxt, by);
  return { ok: true };
}
// Khi nhập file Excel mới: giữ lại sản phẩm thêm tay mà file không có
function carryManual(oldCats, newCats) {
  const have = new Set(); newCats.forEach((c) => c.items.forEach((x) => have.add(x.id)));
  (oldCats || []).forEach((c) => c.items.filter((x) => x.manual && !have.has(x.id)).forEach((x) => {
    let t = newCats.find((n) => n.id === c.id); if (!t) { t = Object.assign({}, c, { items: [] }); newCats.push(t); }
    t.items.push(x);
  }));
  return newCats;
}

module.exports = { withSeed, addItem, removeManual, carryManual, loadBase, cleanName, catLabel, normalize, dataDate, diff, load, save, syncKai, kaiDocs, noTone };
