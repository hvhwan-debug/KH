// Chương trình MỜI THEO DANH SÁCH, nhiều buổi (mỗi sheet trong file Excel = một tuần = một buổi đào tạo).
// Dữ liệu tách riêng khỏi dữ liệu đăng ký:  kt/program/<id>.sess.json  { sessions: { <sid>: { id, date, label, sheet, week, people:{MÃ:{name,email,title}}, att:{MÃ:{st,at,by}} } } }
// Quy ước lịch: đào tạo vào thứ Tư của tuần thứ 2 và tuần thứ 4 mỗi tháng (thứ Tư thứ 2 / thứ 4 của tháng).
const store = require("./store");
const llm = require("./llm");

const key = (id) => "kt/program/" + id + ".sess.json";
const up = (s) => String(s || "").trim().toUpperCase();
const pad = (n) => String(n).padStart(2, "0");
const VN = 7 * 3600e3;
const noTone = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
const dmy = (ms) => { const d = new Date(ms + VN); return pad(d.getUTCDate()) + "/" + pad(d.getUTCMonth() + 1) + "/" + d.getUTCFullYear(); };

async function load(id) { const d = (await store.get(key(id))) || {}; return d.sessions && typeof d.sessions === "object" ? d.sessions : {}; }
async function saveAll(id, sessions) { await store.put(key(id), { sessions }); }

// Thứ Tư thứ n của tháng (n = 1..5) -> mốc 00:00 giờ Việt Nam của ngày đó; 0 nếu tháng không có
function nthWed(y, m, n) {
  const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(); // 0 = Chủ nhật
  const day = 1 + ((3 - first + 7) % 7) + (n - 1) * 7;
  if (day > new Date(Date.UTC(y, m, 0)).getUTCDate()) return 0;
  return Date.UTC(y, m - 1, day) - VN;
}
const isWed = (ms) => new Date(ms + VN).getUTCDay() === 3;

// ---- nhận diện cột ----
const HDR = {
  code: /^(m[aã]\s*(nv|nh[aâ]n\s*vi[eê]n|nd)?|ma\s*nv|employee\s*(id|code)?|code|id)$/i,
  name: /^(h[oọ]\s*(v[aà])?\s*t[eê]n|t[eê]n(\s*nh[aâ]n\s*vi[eê]n)?|name|full\s*name)$/i,
  email: /e-?mail|th[uư]\s*[dđ]i[eệ]n\s*t[uử]/i,
  title: /ch[uứ]c\s*danh|v[iị]\s*tr[ií]|position|title/i,
};
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
function detectCols(rows, candCodes) {
  const lim = Math.min(rows.length, 15);
  for (let i = 0; i < lim; i++) {
    const r = rows[i] || [], col = {};
    r.forEach((c, j) => { const t = String(c || "").replace(/\s+/g, " ").trim(); if (!t) return; Object.keys(HDR).forEach((k) => { if (col[k] == null && HDR[k].test(t)) col[k] = j; }); });
    if (Object.keys(col).length >= 2 || (Object.keys(col).length === 1 && (col.code != null || col.email != null))) return { col, start: i + 1 };
  }
  // Không có dòng tiêu đề: đoán theo dữ liệu
  const col = {}, n = Math.min(rows.length, 60), w = Math.max.apply(null, rows.slice(0, n).map((r) => (r || []).length).concat([1]));
  for (let j = 0; j < w; j++) {
    let hitC = 0, hitE = 0, tot = 0;
    for (let i = 0; i < n; i++) { const v = String((rows[i] || [])[j] || "").trim(); if (!v) continue; tot++; if (candCodes.has(up(v))) hitC++; else if (EMAIL_RE.test(v)) hitE++; }
    if (tot && hitC / tot > 0.5 && col.code == null) col.code = j;
    else if (tot && hitE / tot > 0.5 && col.email == null) col.email = j;
  }
  if (col.code == null && col.email == null) return null;
  return { col, start: 0 };
}

// ---- nhận diện tuần / tháng / năm từ tên sheet (và vài dòng đầu) ----
function metaFromText(txt, nowY) {
  const t = String(txt || ""), o = {};
  let m = /(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/.exec(t);
  if (m) { const ms = Date.UTC(+m[3], +m[2] - 1, +m[1]) - VN; if (+m[2] >= 1 && +m[2] <= 12 && +m[1] >= 1 && +m[1] <= 31) o.date = ms; }
  m = /\b(?:tuan|week|w)\s*(?:thu\s*)?0?([1-5])\b/.exec(noTone(t));
  if (m) o.week = +m[1];
  m = /th[aá]ng\s*(\d{1,2})(?:\s*[\/\-.]\s*(\d{4}))?/i.exec(t) || /\bT(\d{1,2})(?:\s*[\/\-.]\s*(\d{4}))?\b/.exec(t) || /\b(\d{1,2})\s*[\/\-.]\s*(20\d{2})\b/.exec(t);
  if (m && +m[1] >= 1 && +m[1] <= 12) { o.month = +m[1]; if (m[2]) o.year = +m[2]; }
  if (o.month && !o.year) o.year = nowY;
  return o;
}
async function aiMeta(name, head, nowY) {
  try {
    const sys = "Bạn đọc tên một sheet Excel và vài dòng đầu của nó để xác định đây là danh sách của tuần thứ mấy trong tháng nào. CHỈ trả về JSON: {\"week\":số 1-5 hoặc null,\"month\":số 1-12 hoặc null,\"year\":số hoặc null}. Không đoán nếu không có dấu hiệu rõ.";
    const out = await llm.chat([{ role: "system", content: sys }, { role: "user", content: "Tên sheet: " + name + "\nCác dòng đầu:\n" + head }], { temperature: 0, max_tokens: 120, timeoutMs: 9000 });
    const j = JSON.parse(String(out).replace(/^[^{]*/, "").replace(/[^}]*$/, ""));
    const o = {};
    if (j.week >= 1 && j.week <= 5) o.week = Math.round(j.week);
    if (j.month >= 1 && j.month <= 12) { o.month = Math.round(j.month); o.year = j.year >= 2020 && j.year <= 2100 ? Math.round(j.year) : nowY; }
    return o;
  } catch (e) { return {}; }
}

// Buổi gần nhất từ hôm nay trở đi của tuần thứ w (khi file không ghi tháng)
function upcoming(w, now) {
  const d = new Date(now + VN);
  for (let k = 0; k < 14; k++) { const y = d.getUTCFullYear() + Math.floor((d.getUTCMonth() + k) / 12), m = (d.getUTCMonth() + k) % 12 + 1, ms = nthWed(y, m, w); if (ms && ms + 86400e3 > now) return ms; }
  return 0;
}

// Văn bản (Word, PDF, ảnh chụp đã nhận dạng chữ, PowerPoint...) -> các "sheet" gồm dòng [mã, họ tên, email].
// AI trích danh sách theo từng đoạn; nếu AI không dùng được thì tách dòng theo dấu | , tab hoặc 2 dấu cách trở lên.
function textRows(txt) {
  const sheets = []; let cur = null;
  String(txt || "").split(/\r?\n/).forEach((ln) => {
    const m = /^#\s+(.+)$/.exec(ln.trim());
    if (m) { cur = { name: m[1].slice(0, 80), rows: [] }; sheets.push(cur); return; }
    if (!ln.trim()) return;
    if (!cur) { cur = { name: "", rows: [] }; sheets.push(cur); }
    cur.rows.push(ln.split(/\s*\|\s*|\t+|\s{2,}/).map((c) => c.trim()));
  });
  return sheets.filter((x) => x.rows.length);
}
async function extractText(text, fileName) {
  const t = String(text || "").slice(0, 120000), chunks = [];
  for (let i = 0; i < t.length && chunks.length < 12; ) { let j = Math.min(t.length, i + 7000); if (j < t.length) { const k = t.lastIndexOf("\n", j); if (k > i + 2000) j = k; } chunks.push(t.slice(i, j)); i = j; }
  const sys = "Bạn trích DANH SÁCH NHÂN VIÊN từ văn bản (có thể là chữ nhận dạng từ ảnh nên có lỗi nhỏ). Văn bản có thể chia nhiều danh sách theo tuần/ngày/tháng (tiêu đề dòng '# ...', hoặc dòng như 'Tuần 2 tháng 12'). CHỈ trả JSON: {\"sheets\":[{\"name\":\"tên danh sách, ghi rõ tuần/tháng/ngày nếu có\",\"rows\":[[\"mã NV hoặc rỗng\",\"họ và tên\",\"email hoặc rỗng\"]]}]}. Mỗi người một dòng, giữ nguyên chữ trong văn bản, không bịa thêm người, bỏ qua dòng tiêu đề đơn vị và cột không phải mã/tên/email.";
  const out = {}; let ai = true;
  for (const ch of chunks) {
    let got = null;
    if (ai) {
      try {
        const r = await llm.chat([{ role: "system", content: sys }, { role: "user", content: ch }], { temperature: 0, max_tokens: 6000, timeoutMs: 40000 });
        const j = JSON.parse(String(r).replace(/^[^{]*/, "").replace(/[^}]*$/, ""));
        got = (j.sheets || []).map((x) => ({ name: String(x.name || "").slice(0, 80), rows: (x.rows || []).map((r) => [String(r[0] || ""), String(r[1] || ""), String(r[2] || "")]) }));
      } catch (e) { ai = false; }
    }
    if (!got) got = textRows(ch).map((x) => ({ name: x.name, rows: x.rows.map((r) => { let c = "", n = "", e = ""; r.forEach((v) => { if (!v) return; if (EMAIL_RE.test(v)) e = e || v; else if (/^[A-Za-z]{1,3}\d{5,}$/.test(v)) c = c || v; else if (/[^\W\d_]{2,}/u.test(v) && !/^\d+$/.test(v) && v.length > n.length) n = v; }); return [c, n, e]; }) }));
    got.forEach((x) => { const k = x.name || fileName || "Danh sách"; if (!out[k]) out[k] = { name: k, rows: [["Mã NV", "Họ và tên", "Email"]] }; x.rows.forEach((r) => { if (r.some(Boolean) && !(r[0] === "Mã NV")) out[k].rows.push(r); }); });
  }
  return { sheets: Object.keys(out).map((k) => out[k]), ai };
}

// Phân tích file: mỗi sheet -> một buổi; ghép người với danh sách nhân viên của hệ thống (mã -> email -> họ tên duy nhất)
async function analyze(sheets, cands, now, isSR) {
  isSR = typeof isSR === "function" ? isSR : () => true;
  const byCode = new Map(), byMail = new Map(), byName = new Map();
  cands.forEach((c) => { byCode.set(up(c.code), c); if (c.email) byMail.set(String(c.email).trim().toLowerCase(), c); const k = noTone(c.name); if (k) byName.set(k, byName.has(k) ? null : c); });
  const codes = new Set(byCode.keys()), nowY = new Date(now + VN).getUTCFullYear(), out = [], warnings = [];
  for (const sh of (Array.isArray(sheets) ? sheets : []).slice(0, 40)) {
    const rows = (Array.isArray(sh.rows) ? sh.rows : []).slice(0, 3000).map((r) => (Array.isArray(r) ? r : []).map((c) => String(c == null ? "" : c).trim()));
    const name = String(sh.name || "").slice(0, 80);
    if (!rows.length) continue;
    const dc = detectCols(rows, codes);
    if (!dc) { warnings.push("Sheet \"" + name + "\": không tìm thấy cột Mã NV / Email nên bỏ qua."); continue; }
    const col = dc.col, ppl = [], seen = new Set(), un = [], skipped = [];
    for (let i = dc.start; i < rows.length; i++) {
      const r = rows[i], g = (k) => (col[k] != null ? r[col[k]] || "" : "");
      const code = up(g("code")), nm = g("name"), em = g("email").toLowerCase();
      if (!code && !nm && !em) continue;
      let c = null, via = "";
      if (code && byCode.has(code)) { c = byCode.get(code); via = "mã NV"; }
      else if (em && byMail.has(em)) { c = byMail.get(em); via = "email"; }
      else if (nm && byName.get(noTone(nm))) { c = byName.get(noTone(nm)); via = "họ tên"; }
      if (!c) { un.push({ row: i + 1, code, name: nm, email: em }); continue; }
      const cc = up(c.code); if (seen.has(cc)) continue; seen.add(cc);
      if (!isSR(c)) { skipped.push({ row: i + 1, code: cc, name: c.name || nm, title: c.title || "" }); continue; }
      ppl.push({ code: cc, name: c.name || nm, email: c.email || em, title: c.title || "", via });
    }
    // tuần / tháng / ngày
    const head = rows.slice(0, 6).map((r) => r.filter(Boolean).join(" | ")).join("\n");
    let meta = Object.assign({}, metaFromText(head, nowY), metaFromText(name, nowY));
    if (!meta.date && (!meta.week || !meta.month)) { const a = await aiMeta(name, head, nowY); meta = Object.assign({}, a, meta); }
    let date = meta.date || 0, assumed = false;
    if (!date && meta.week && meta.month) date = nthWed(meta.year || nowY, meta.month, meta.week);
    if (!date && meta.week) { date = upcoming(meta.week, now); assumed = !!date; }
    const w = meta.week || 0, notWed = date && !isWed(date);
    out.push({ sheet: name, week: w, date, assumed, notWed: !!notWed, label: "", people: ppl, unmatched: un.slice(0, 200), nUnmatched: un.length, skipped: skipped.slice(0, 300), nSkipped: skipped.length });
    if (!date) warnings.push("Sheet \"" + name + "\": chưa xác định được ngày đào tạo, hãy chọn ngày trước khi lưu.");
  }
  return { sessions: out, warnings };
}

const sidOf = (ms) => "d" + new Date(ms + VN).toISOString().slice(0, 10).replace(/-/g, "");
const label = (ms, week) => "Buổi " + (week ? "tuần " + week + " · " : "") + "thứ Tư " + dmy(ms);

// Lưu (ghi đè danh sách của buổi cùng ngày nhưng GIỮ tình trạng điểm danh của người còn trong danh sách)
async function saveSessions(id, items, cands, by, isSR) {
  isSR = typeof isSR === "function" ? isSR : () => true;
  const cmap = new Map(); cands.forEach((c) => cmap.set(up(c.code), c));
  const all = await load(id), saved = [];
  for (const it of (Array.isArray(items) ? items : []).slice(0, 60)) {
    const date = Math.round(Number(it.date)); if (!(date > 1e12)) continue;
    const sid = sidOf(date), old = all[sid] || { att: {} }, people = {};
    (Array.isArray(it.people) ? it.people : []).forEach((x) => { const c = cmap.get(up(x.code)); if (c && isSR(c)) people[up(c.code)] = { name: c.name || "", email: c.email || "", title: c.title || "" }; });
    const att = {}; Object.keys(old.att || {}).forEach((k) => { if (people[k]) att[k] = old.att[k]; });
    const week = Math.round(Number(it.week)) || 0;
    all[sid] = { id: sid, date, week, sheet: String(it.sheet || "").slice(0, 80), label: label(date, week), people, att, by, at: Date.now() };
    saved.push(sid);
  }
  await saveAll(id, all);
  return { saved, sessions: all };
}
async function setAtt(id, sid, codes, st, by) {
  const all = await load(id), s = all[sid]; if (!s) return null;
  (codes || []).map(up).forEach((c) => { if (!s.people[c]) return; if (st === "present" || st === "absent") s.att[c] = { st, at: Date.now(), by }; else delete s.att[c]; });
  await saveAll(id, all); return all;
}
// Tự điểm danh: người có tên trong danh sách buổi và đã NỘP bài kiểm tra của chương trình trong đúng ngày của buổi (giờ VN) -> "Có mặt".
// Không đè lên điểm danh thủ công của quản trị viên (đã chọn Có mặt / Vắng thì giữ nguyên).
async function autoMark(id, subs) {
  const all = await load(id); let ch = 0;
  Object.keys(all).forEach((sid) => {
    const s = all[sid], a = s.date, b = s.date + 86400e3;
    Object.keys(s.people || {}).forEach((c) => {
      if (s.att && s.att[c]) return;
      const t = (subs[c] || []).filter((x) => x >= a && x < b).sort((x, y) => x - y)[0];
      if (t) { s.att = s.att || {}; s.att[c] = { st: "present", at: t, by: "auto", auto: true }; ch++; }
    });
  });
  if (ch) await saveAll(id, all);
  return ch;
}
async function removeSession(id, sid) { const all = await load(id); if (!all[sid]) return null; delete all[sid]; await saveAll(id, all); return all; }

module.exports = { extractText, autoMark, load, analyze, saveSessions, setAtt, removeSession, nthWed, sidOf };
