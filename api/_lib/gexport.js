// Tự động xuất dữ liệu đào tạo sang Google Sheets (trong Drive đã kết nối) theo lịch, để Gemini (trong Sheets / Drive) đọc trực tiếp,
// không cần tải file lên thủ công. Mỗi bảng là MỘT Google Sheet cố định: lần sau chỉ ghi đè nội dung (link không đổi).
// Xuất TOÀN BỘ dữ liệu quản trị (hồ sơ, kết quả, đề thi, câu hỏi, chương trình, đăng ký) vào thư mục "Lưu KH". Chỉ loại ảnh / dữ liệu khuôn mặt và khoá bí mật.
// Cần: Drive đã kết nối (nút "Kết nối Google Drive" ở trang quản trị) — nếu chưa thì bỏ qua êm, không báo lỗi.
const store = require("./store");
const gd = require("./gdrive");
const quiz = require("./quiz");
const programs = require("./programs");

const KEY = "kt/gexport.json", EVERY_MS = 20 * 3600e3;
const pad = (n) => String(n).padStart(2, "0");
const vn = (ms) => { if (!ms) return ""; const d = new Date(Number(ms) + 7 * 3600e3); return pad(d.getUTCDate()) + "/" + pad(d.getUTCMonth() + 1) + "/" + d.getUTCFullYear() + " " + pad(d.getUTCHours()) + ":" + pad(d.getUTCMinutes()); };
// Ô bắt đầu bằng = + - @ bị Sheets coi là công thức: thêm dấu nháy để luôn là chữ (chống chèn công thức)
const cell = (v) => { let t = v == null ? "" : String(v).replace(/\r?\n/g, " ").trim(); if (/^[=+\-@]/.test(t)) t = "'" + t; return '"' + t.replace(/"/g, '""') + '"'; };
const csv = (head, rows) => [head].concat(rows).map((r) => r.map(cell).join(",")).join("\r\n");

async function tableRegistrations() {
  const list = await programs.list(), rows = [];
  for (const p of list) {
    const d = await programs.regs(p.id);
    const codes = Object.keys(d.regs || {});
    for (const k of codes) {
      const r = d.regs[k] || {}, a = (d.answers || {})[k] || {};
      rows.push([p.title, p.status === "closed" ? "Đã đóng" : "Đang mở", programs.targetText(p) || "Mọi nhân viên", k, r.name || "", vn(r.at), (d.cancels || {})[k] ? "Đã hủy" : "Đang đăng ký",
        (a.opts || []).join("; "), a.expect || "", a.story || ""]);
    }
  }
  return csv(["Chương trình", "Trạng thái chương trình", "Đối tượng", "Mã NV", "Họ tên", "Thời điểm đăng ký", "Tình trạng đăng ký", "Chủ đề quan tâm", "Kỳ vọng", "Chia sẻ"], rows);
}
async function tableResults() {
  const rows = (await quiz.getIndex()).filter((r) => r.status === "submitted" && !r.practice)
    .sort((a, b) => (b.submittedAt || 0) - (a.submittedAt || 0))
    .map((r) => [r.code, r.name, r.manager || "", r.period || "", r.score, r.total, r.pct, r.compliancePoints == null ? "" : r.compliancePoints, vn(r.submittedAt)]);
  return csv(["Mã NV", "Họ tên", "Quản lý", "Kỳ / đề", "Điểm", "Tổng", "Phần trăm", "Điểm tuân thủ", "Nộp bài lúc"], rows);
}
// Bảng tổng quát: lấy hợp mọi trường của các bản ghi; mảng nối bằng "; ", đối tượng chuyển JSON; bỏ ảnh / khuôn mặt / khoá bí mật; cắt ô quá dài
const SKIP = /face|photo|descriptor|embedding|token|secret|password|hash|salt|^ua$|useragent|^ip$/i;
const flatVal = (v) => { if (v == null) return ""; if (Array.isArray(v)) return v.map((x) => (x && typeof x === "object" ? JSON.stringify(x) : String(x))).join("; "); if (typeof v === "object") return JSON.stringify(v); return String(v); };
const isTime = (k, v) => /(^|[a-z])(at|time)$/i.test(k) && typeof v === "number" && v > 1e11;
function flat(rows) {
  const list = (Array.isArray(rows) ? rows : []).filter((r) => r && typeof r === "object"), keys = [];
  for (const r of list) for (const k of Object.keys(r)) if (!SKIP.test(k) && keys.indexOf(k) < 0) keys.push(k);
  const body = list.map((r) => keys.map((k) => { let v = r[k]; if (typeof v === "string" && /^data:/.test(v)) return ""; if (isTime(k, v)) return vn(v); v = flatVal(v); return v.length > 3000 ? v.slice(0, 3000) + "…" : v; }));
  return csv(keys, body);
}
async function tableProfiles() { return flat(await quiz.getCandidates()); }
async function tableExams() { return flat(await quiz.getExams()); }
async function tableQuestions() { return flat(await quiz.getQuestions()); }
async function tablePrograms() { return flat(await programs.list()); }
async function tableAttempts() { return flat((await quiz.getIndexAll()).filter((r) => !r.test)); }
const TABLES = [
  { key: "reg", name: "KH - Đăng ký chương trình đào tạo", build: tableRegistrations },
  { key: "res", name: "KH - Kết quả kiểm tra", build: tableResults },
  { key: "att", name: "KH - Mọi lượt làm bài (đầy đủ)", build: tableAttempts },
  { key: "pro", name: "KH - Hồ sơ nhân sự (đầy đủ)", build: tableProfiles },
  { key: "exm", name: "KH - Đề thi", build: tableExams },
  { key: "que", name: "KH - Ngân hàng câu hỏi", build: tableQuestions },
  { key: "prg", name: "KH - Chương trình đào tạo", build: tablePrograms }
];


// ---------- Danh sách nhân sự tham gia đào tạo THEO THÁNG (mỗi buổi 1 sheet: STT, Mã nhân viên, Họ tên, Quản lí) ----------
const MKEY = "kt/gexport-monthly.json", xm = require("./xlsxmini");
const vnNow = () => new Date(Date.now() + 7 * 3600e3);
const lastDayOf = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate(); // m: 1-12
const ymKey = (y, m) => y + "-" + pad(m);
const byName = (a, b) => String(a.name || "").localeCompare(String(b.name || ""), "vi");
async function buildMonth(y, m) {
  const list = (await programs.list()).filter((p) => p.startAt && (() => { const d = new Date(p.startAt + 7 * 3600e3); return d.getUTCFullYear() === y && d.getUTCMonth() + 1 === m; })()).sort((a, b) => a.startAt - b.startAt);
  const cands = await quiz.getCandidates(), byCode = {}; cands.forEach((c) => { byCode[programs.up(c.code)] = c; });
  const sheets = [], used = {};
  for (const p of list) {
    const d = await programs.regs(p.id), ppl = [];
    for (const k of Object.keys(d.regs || {})) { if ((d.cancels || {})[k]) continue; const c = byCode[k] || {}; if (!programs.eligible(p, c)) continue; ppl.push({ code: c.code || k, name: (d.regs[k] && d.regs[k].name) || c.name || "", manager: c.manager || "" }); }
    ppl.sort(byName);
    const dt = new Date(p.startAt + 7 * 3600e3); let nm = pad(dt.getUTCDate()) + "." + pad(dt.getUTCMonth() + 1); if (used[nm]) nm += " (" + (++used[nm]) + ")"; else used[nm] = 1;
    const when = (p.when || vn(p.startAt)).replace(/\s+/g, " ");
    const rows = [{}, { h: 34, cells: [null, { v: "Danh sách tham gia đào tạo", s: 1 }, { s: 1 }, { s: 1 }, { s: 1 }] }, { h: 26, cells: [null, { v: "Tên chương trình: " + p.title + " | Thời gian: " + when, s: 2 }, { s: 2 }, { s: 2 }, { s: 2 }] }, {}, { h: 26, cells: [null, { v: "STT", s: 3 }, { v: "Mã nhân viên", s: 3 }, { v: "Họ tên", s: 3 }, { v: "Quản lí", s: 3 }] }];
    ppl.forEach((x, i) => rows.push({ cells: [null, { v: String(i + 1), s: 5 }, { v: x.code, s: 4 }, { v: x.name, s: 4 }, { v: x.manager, s: 4 }] }));
    sheets.push({ name: nm.slice(0, 31), widths: [3, 8, 17, 34, 28], rows, merges: ["B2:E2", "B3:E3"] });
  }
  if (!sheets.length) sheets.push({ name: "Chưa có buổi", widths: [3, 60], rows: [{}, { cells: [null, { v: "Tháng " + pad(m) + "." + y + " chưa có buổi đào tạo nào được lên lịch.", s: 0 }] }] });
  return { buf: xm.build(sheets), sessions: list.length };
}
// Ngày cuối tháng (giờ VN) chốt danh sách của tháng đó; cron có thể lỡ ngày cuối nên 3 ngày đầu tháng sau sẽ bù nếu chưa có. opt.month = "YYYY-MM" để xuất tay bất kỳ lúc nào.
async function runMonthly(opt) {
  const o = opt || {}, n = vnNow(); let y = n.getUTCFullYear(), m = n.getUTCMonth() + 1, d = n.getUTCDate();
  if (o.month && /^\d{4}-\d{2}$/.test(o.month)) { y = +o.month.slice(0, 4); m = +o.month.slice(5); }
  else if (d === lastDayOf(y, m)) { /* chốt tháng hiện tại */ }
  else if (d <= 3) { m -= 1; if (m < 1) { m = 12; y -= 1; } }
  else return { skipped: "chưa đến ngày cuối tháng" };
  if (!(await gd.ready())) return { skipped: "Drive chưa kết nối" };
  const k = ymKey(y, m), st = (await store.get(MKEY)) || { months: {} };
  st.months = st.months || {};
  const prev = st.months[k];
  const closing = !o.month && d === lastDayOf(y, m);
  if (!o.month && prev && prev.final) return { skipped: "tháng " + k + " đã chốt" };
  const name = "ĐÀO TẠO tháng " + pad(m) + "." + y, built = await buildMonth(y, m);
  const r = await gd.putXlsx({ name, buffer: built.buf, fileId: prev && prev.id });
  st.months[k] = { id: r.id, link: r.link, name, at: Date.now(), sessions: built.sessions, final: !o.month };
  await store.put(MKEY, st);
  return { ok: true, month: k, name, link: r.link, sessions: built.sessions, created: r.created };
}
async function monthlyStatus() { const st = (await store.get(MKEY)) || {}; return st.months || {}; }

// Chạy theo lịch (cron gọi mỗi lần, tự giới hạn ~20 giờ / lần). opt.force = bỏ giới hạn thời gian.
async function run(opt) {
  const o = opt || {}, now = Date.now();
  if (!(await gd.ready())) return { skipped: "Drive chưa kết nối" };
  const st = (await store.get(KEY)) || {};
  if (!o.force && st.last && now - st.last < EVERY_MS) return { skipped: "chưa đến giờ" };
  const files = Object.assign({}, st.files), out = {};
  for (const t of TABLES) {
    try {
      const r = await gd.putSheet({ name: t.name, csv: await t.build(), fileId: files[t.key] && files[t.key].id });
      files[t.key] = { id: r.id, link: r.link, name: t.name, at: now }; out[t.key] = r.created ? "đã tạo" : "đã cập nhật";
    } catch (e) { out[t.key] = "lỗi: " + String(e && e.message || e).slice(0, 120); }
  }
  await store.put(KEY, { last: now, files });
  return { ok: true, files: out };
}
async function status() { const st = (await store.get(KEY)) || {}; return { last: st.last || 0, files: st.files || {} }; }
module.exports = { run, status, runMonthly, buildMonth, monthlyStatus, _tables: { csv, cell, flat } };
