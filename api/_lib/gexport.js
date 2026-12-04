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
module.exports = { run, status, _tables: { csv, cell, flat } };
