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
const csv = (head, rows) => ({ head, rows }); // dữ liệu bảng; được dựng thành Sheet có định dạng ở buildTable()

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
const SEGN = { both: "Cả hai ngành", gia_dung: "Gia dụng", may_loc: "Máy lọc nước" };
const segOf = (v) => SEGN[String(v || "").trim().toLowerCase().replace(/\s+/g, "_")] || String(v || "");
const regOf = (v) => ({ bac: "Miền Bắc", nam: "Miền Nam", trung: "Miền Trung", both: "Cả hai miền" }[String(v || "").trim().toLowerCase()] || String(v || ""));
const dmy = (v) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || "")); return m ? m[3] + "/" + m[2] + "/" + m[1] : String(v || ""); };
const LET = "ABCDEFGH";
async function tableProfiles() {
  const rows = (await quiz.getCandidates()).map((c) => { const p = c.profile || {};
    return [c.code, c.name, c.title || "", segOf(c.segment), c.manager || "", regOf(c.region), c.province || "", c.email || "", c.phone || "", dmy(c.birthDate), dmy(c.joinDate || p.vaoCongTy),
      c.left ? "Đã nghỉ" : "Đang làm", c.left && c.leftAt ? vn(c.leftAt).slice(0, 10) : "", c.confirmed && c.confirmed.at ? "Đã xác nhận" : "", p.donVi || "", p.khoi || "", p.phong || "", p.boPhan || "", p.noiLamViec || "", p.loaiNV || "", p.trinhDo || ""]; });
  return csv(["Mã NV", "Họ tên", "Chức danh", "Nhóm ngành", "Quản lí", "Miền", "Tỉnh / thành", "Email", "Số điện thoại", "Ngày sinh", "Ngày vào làm", "Tình trạng", "Ngày nghỉ", "Xác nhận thông tin", "Đơn vị", "Khối", "Phòng", "Bộ phận", "Nơi làm việc", "Loại nhân viên", "Trình độ"], rows);
}
async function tableExams() {
  const rows = (await quiz.listExamsSummary()).map((e) => [e.id, e.title || e.examTitle || e.id, e.bankCount, e.resultCount, e.questionCount || "", e.totalMinutes || e.secondsPerQuestion ? (e.timeMode === "total" ? (e.totalMinutes || "") + " phút" : (e.secondsPerQuestion || "") + " giây/câu") : "", e.passEnabled ? (e.passScore != null ? e.passScore : "Có") : "Không", e.allowRetake ? "Cho làm lại" : "Một lần", vn(e.createdAt).slice(0, 10)]);
  return csv(["Mã đề", "Tên đề thi", "Số câu trong ngân hàng", "Số bài đã làm", "Số câu mỗi đề", "Thời gian", "Điểm đạt", "Làm lại", "Ngày tạo"], rows);
}
async function tableQuestions() {
  const qs = await quiz.getQuestions(), mx = Math.min(6, qs.reduce((m, q) => Math.max(m, (q.options || []).length), 0)) || 4;
  const TYP = { single: "Một đáp án", multi: "Nhiều đáp án", multiple: "Nhiều đáp án", text: "Điền đáp án", fill: "Điền đáp án", truefalse: "Đúng / Sai" };
  const rows = qs.map((q) => { const o = q.options || [], idx = Array.isArray(q.correctIndexes) && q.correctIndexes.length ? q.correctIndexes : (q.correctIndex >= 0 ? [q.correctIndex] : []);
    const ok = o.length ? idx.map((i) => LET[i]).filter(Boolean).join(", ") : (Array.isArray(q.accepted) ? q.accepted.join(" / ") : "");
    return [q.period || "", TYP[q.type] || "Một đáp án", q.text || "", q.category || "", q.difficulty || ""].concat(Array.from({ length: mx }, (_, i) => o[i] || ""), [ok, q.explanation || ""]); });
  return csv(["Kỳ / đề", "Loại câu", "Nội dung câu hỏi", "Chủ đề", "Độ khó"].concat(Array.from({ length: mx }, (_, i) => "Phương án " + LET[i]), ["Đáp án đúng", "Giải thích"]), rows);
}
async function tablePrograms() {
  const rows = (await programs.list()).map((p) => [p.title, programs.targetText(p), p.when || (p.startAt ? vn(p.startAt) : ""), p.where || "", p.speaker || "", p.status === "closed" ? "Đã đóng" : "Đang mở", p.deadline ? vn(p.deadline) : ""]);
  return csv(["Tên chương trình", "Đối tượng", "Thời gian", "Địa điểm", "Giảng viên", "Trạng thái", "Hạn đăng ký"], rows);
}
async function tableAttempts() {
  const rows = (await quiz.getIndexAll()).filter((r) => !r.test).sort((a, b) => (b.submittedAt || b.startedAt || 0) - (a.submittedAt || a.startedAt || 0))
    .map((r) => [r.code, r.name, r.manager || "", r.examTitle || r.period || "", r.status === "submitted" ? "Đã nộp" : "Đang làm", r.practice ? "Luyện tập" : "Chính thức", r.score == null ? "" : r.score, r.total == null ? "" : r.total, r.pct == null ? "" : r.pct + "%", r.compliancePoints == null ? "" : r.compliancePoints, vn(r.startedAt), vn(r.submittedAt)]);
  return csv(["Mã NV", "Họ tên", "Quản lí", "Đề thi", "Trạng thái", "Loại bài", "Điểm", "Tổng", "Phần trăm", "Điểm tuân thủ", "Bắt đầu lúc", "Nộp lúc"], rows);
}
// Dựng một bảng thành sheet gọn đẹp: tiêu đề, dòng cập nhật, tiêu đề cột màu, kẻ viền, dòng xen kẽ, cột vừa nội dung, đóng băng dòng tiêu đề, bộ lọc
const colName = (i) => { let n = i + 1, t = ""; while (n > 0) { const r = (n - 1) % 26; t = String.fromCharCode(65 + r) + t; n = Math.floor((n - 1) / 26); } return t; };
function buildTable(title, sheetName, d, subtitle) {
  const head = d.head, rows = d.rows, n = head.length, xm = require("./xlsxmini");
  const widths = head.map((h, c) => { let m = 0; for (let i = 0; i < Math.min(rows.length, 300); i++) m = Math.max(m, String(rows[i][c] == null ? "" : rows[i][c]).length); return Math.max(9, Math.min(46, Math.max(String(h).length + 3, m + 2))); });
  const center = head.map((h, c) => widths[c] <= 14 && !/tên|họ|chương trình|đề|câu|nội dung|chia sẻ|kỳ vọng|chủ đề/i.test(h));
  const out = [
    { h: 34, cells: [{ v: title, s: 1 }].concat(Array.from({ length: n - 1 }, () => ({ s: 1 }))) },
    { h: 20, cells: [{ v: subtitle, s: 9 }] },
    {},
    { h: 30, cells: head.map((h) => ({ v: h, s: 6 })) }
  ];
  rows.forEach((r, i) => out.push({ cells: r.map((v, c) => ({ v: v == null ? "" : String(v), s: (i % 2 ? (center[c] ? 8 : 7) : (center[c] ? 5 : 4)) })) }));
  const last = colName(n - 1);
  return { name: sheetName, widths, rows: out, merges: n > 1 ? ["A1:" + last + "1", "A2:" + last + "2"] : [], freeze: 4, filter: "A4:" + last + (4 + Math.max(rows.length, 1)) };
}

// Mỗi bài kiểm tra (đề thi) có kết quả = MỘT Google Sheet riêng, mỗi dòng là một bài nộp của một người
const mmss = (a, b) => { if (!a || !b || b < a) return ""; const t = Math.round((b - a) / 1000); return Math.floor(t / 60) + " phút " + pad(t % 60) + " giây"; };
async function examTables(onlyId) {
  const exams = (await quiz.listExamsSummary()).filter((e) => e.resultCount > 0 && (!onlyId || e.id === onlyId)), all = (await quiz.getIndex()).filter((r) => r.status === "submitted" && !r.practice), out = [];
  for (const e of exams) {
    const mine = all.filter((r) => (r.period || "") === e.id); if (!mine.length) continue;
    const nth = {}; mine.slice().sort((a, b) => (a.startedAt || 0) - (b.startedAt || 0)).forEach((r) => { const k = String(r.code); nth[k] = (nth[k] || 0) + 1; r._n = nth[k]; });
    const pass = e.passEnabled && Number(e.passScore) > 0 ? Number(e.passScore) : 0;
    const rows = mine.sort((a, b) => (b.submittedAt || 0) - (a.submittedAt || 0)).map((r, i) => [i + 1, r.code, r.name, r.manager || "", r.score == null ? "" : r.score, r.total == null ? "" : r.total, r.pct == null ? "" : r.pct + "%",
      pass ? (r.pct >= pass ? "Đạt" : "Chưa đạt") : "", r.compliancePoints == null ? "" : r.compliancePoints, r._n > 1 ? "Lần " + r._n : "Lần 1", vn(r.startedAt), vn(r.submittedAt), mmss(r.startedAt, r.submittedAt)]);
    const avg = Math.round(mine.reduce((a, r) => a + (Number(r.pct) || 0), 0) / mine.length * 10) / 10;
    const title = e.title || e.examTitle || e.id;
    out.push({ key: "ex:" + e.id, name: ("KH - Kết quả - " + title).slice(0, 140), tab: "Kết quả", title: "Kết quả: " + title, extra: mine.length + " bài nộp · điểm trung bình " + avg + "%",
      build: async () => csv(["STT", "Mã NV", "Họ tên", "Quản lí", "Điểm", "Tổng", "Tỉ lệ", "Kết quả", "Điểm tuân thủ", "Lần làm", "Bắt đầu lúc", "Nộp lúc", "Thời gian làm"], rows) });
  }
  return out;
}

// Mỗi chương trình đào tạo có bài kiểm tra = MỘT Google Sheet "Danh sách tham gia" (những người đã nộp bài): STT, Mã nhân viên, Họ tên, Khu vực, Quản lý, Ghi chú
async function progTables(onlyId) {
  const progs = (await programs.list()).filter((p) => p.examId && (!onlyId || p.id === onlyId));
  if (!progs.length) return [];
  const all = (await quiz.getIndex()).filter((r) => r.status === "submitted" && !r.practice), cands = {};
  (await quiz.getCandidates()).forEach((c) => { cands[quiz.normCode(c.code)] = c; });
  const out = [];
  for (const p of progs) {
    const by = {};
    all.filter((r) => String(r.period || "") === String(p.examId)).forEach((r) => { const k = quiz.normCode(r.code); if (!by[k] || (r.submittedAt || 0) < (by[k].submittedAt || 0)) by[k] = r; });
    const list = Object.keys(by).map((k) => by[k]).sort((a, b) => (a.submittedAt || 0) - (b.submittedAt || 0)); if (!list.length) continue;
    const rows = list.map((r, i) => { const c = cands[quiz.normCode(r.code)] || {}; return [i + 1, String(r.code || "").toUpperCase(), r.name || c.name || "", c.province || "", c.manager || r.manager || "", ""]; });
    const info = [p.when || (p.startAt ? vn(p.startAt) : ""), p.where || "", p.speaker ? "Người chia sẻ: " + p.speaker : "", rows.length + " người tham gia"].filter(Boolean).join(" · ");
    out.push({ key: "att:" + p.id, name: ("KH - Danh sách tham gia - " + p.title).slice(0, 140), tab: "Tham gia", title: "Danh sách tham gia chương trình đào tạo: " + p.title, extra: info, build: async () => csv(["STT", "MCN", "Họ tên", "Khu vực", "Quản lý", "Ghi chú"], rows) });
  }
  return out;
}
const TABLES = [
  { key: "reg", name: "KH - Đăng ký chương trình đào tạo", tab: "Đăng ký", title: "Đăng ký chương trình đào tạo", build: tableRegistrations },
  { key: "pro", name: "KH - Hồ sơ nhân sự (đầy đủ)", tab: "Hồ sơ", title: "Hồ sơ nhân sự", build: tableProfiles },
  { key: "exm", name: "KH - Đề thi", tab: "Đề thi", title: "Đề thi", build: tableExams },
  { key: "que", name: "KH - Ngân hàng câu hỏi", tab: "Câu hỏi", title: "Ngân hàng câu hỏi", build: tableQuestions },
  { key: "prg", name: "KH - Chương trình đào tạo", tab: "Chương trình", title: "Chương trình đào tạo", build: tablePrograms }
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
async function writeOne(t, files, now) {
  const d = await t.build(), sub = "Cập nhật " + vn(now) + " · " + (t.extra || d.rows.length + " dòng") + " · tự động từ hệ thống kh.io.vn";
  const r = await gd.putXlsx({ name: t.name, buffer: require("./xlsxmini").build([buildTable(t.title, t.tab, d, sub)]), fileId: files[t.key] && files[t.key].id });
  files[t.key] = { id: r.id, link: r.link, name: t.name, at: now };
  return r.created ? "đã tạo" : "đã cập nhật";
}
async function run(opt) {
  const o = opt || {}, now = Date.now();
  if (!(await gd.ready())) return { skipped: "Drive chưa kết nối" };
  const st = (await store.get(KEY)) || {};
  if (!o.force && st.last && now - st.last < EVERY_MS) return { skipped: "chưa đến giờ" };
  const files = Object.assign({}, st.files), out = {}, plan = TABLES.concat(await examTables().catch(() => []), await progTables().catch(() => []));
  for (const t of plan) { try { out[t.key] = await writeOne(t, files, now); } catch (e) { out[t.key] = "lỗi: " + String(e && e.message || e).slice(0, 120); } }
  const keep = {}; plan.forEach((t) => { if (files[t.key]) keep[t.key] = files[t.key]; });
  await store.put(KEY, { last: now, files: keep });
  return { ok: true, files: out };
}
// Chạy từng bảng một (nút bấm có thanh tiến trình): plan() liệt kê, one(key) ghi một bảng, done() chốt thời điểm
async function plan() { const all = TABLES.concat(await examTables().catch(() => []), await progTables().catch(() => [])); return all.map((t) => ({ key: t.key, name: t.name })); }
async function one(key) {
  if (!(await gd.ready())) throw new Error("Drive chưa kết nối");
  const t = key.indexOf("ex:") === 0 ? (await examTables(key.slice(3)))[0] : key.indexOf("att:") === 0 ? (await progTables(key.slice(4)))[0] : TABLES.find((x) => x.key === key);
  if (!t) return { key, skipped: true };
  const st = (await store.get(KEY)) || {}, files = Object.assign({}, st.files), now = Date.now();
  const res = await writeOne(t, files, now);
  await store.put(KEY, { last: st.last || 0, files });
  return { key, name: t.name, res };
}
async function done(keys) {
  const st = (await store.get(KEY)) || {}, keep = {}, set = {}; (keys || []).forEach((k) => { set[k] = 1; });
  Object.keys(st.files || {}).forEach((k) => { if (!keys || set[k]) keep[k] = st.files[k]; });
  await store.put(KEY, { last: Date.now(), files: keep });
  return { ok: true };
}
// Đồng bộ ngay danh sách tham gia của MỘT chương trình (gọi nền khi admin mở trang chi tiết; tối đa 1 lần / 5 phút / chương trình)
async function syncProgram(id) {
  if (!(await gd.ready())) return { skipped: "Drive chưa kết nối" };
  const st = (await store.get(KEY)) || {}, k = "att:" + id, f = (st.files || {})[k];
  if (f && Date.now() - (f.at || 0) < 300000) return { skipped: "mới đồng bộ" };
  const r = await one(k); return r;
}
async function status() { const st = (await store.get(KEY)) || {}; return { last: st.last || 0, files: st.files || {} }; }
module.exports = { syncProgram, run, plan, one, done, status, runMonthly, buildMonth, monthlyStatus, _tables: { csv, cell, flat, buildTable, get TABLES() { return TABLES; }, examTables } };
