// Trợ lý phân tích AI cho quản trị viên: đọc số liệu TỔNG HỢP của toàn hệ thống (chương trình, bài kiểm tra, kết quả, khảo sát,
// lượt xem kết quả) rồi trả lời câu hỏi hoặc tóm tắt trang đang mở. Chỉ ADMIN_EMAILS. Không đưa dữ liệu cá nhân (tên, email, mã NV) vào AI.
const { reply, guardConfigured, requireAjax, requireUserActive } = require("../_lib/http");
const { isAdmin } = require("../_lib/config");
const store = require("../_lib/store");
const quiz = require("../_lib/quiz");
const programs = require("../_lib/programs");
const llm = require("../_lib/llm");

const vn = (ms) => (ms ? new Date(ms + 7 * 3600e3).toISOString().slice(0, 16).replace("T", " ") : "");
const avg = (a) => (a.length ? Math.round((a.reduce((x, y) => x + y, 0) / a.length) * 10) / 10 : null);
const safe = async (fn) => { try { return await fn(); } catch (e) { return null; } };

async function secPrograms() {
  const list = await programs.list();
  const out = [];
  for (const p of list.slice(0, 60)) {
    const R = await programs.regs(p.id);
    const reg = Object.keys(R.regs).length;
    out.push({ ten: p.title, batDau: vn(p.startAt), hanDangKy: vn(p.deadline), soChoToiDa: p.capacity || "không giới hạn", daDangKy: reg, daMoi: Object.keys(R.invited).length, daHuy: Object.keys(R.cancels).length, doiTuong: p.audience || (p.target || []).join("/") || "tất cả", hinhThuc: p.where, trangThai: p.status });
  }
  return out;
}
async function secExams() {
  const [exams, idx] = await Promise.all([quiz.listExamsSummary(), quiz.getIndex()]);
  const sub = idx.filter((r) => r.status === "submitted" && !r.practice);
  return exams.slice(0, 60).map((e) => {
    const rs = sub.filter((r) => r.period === e.id), p = rs.map((r) => Number(r.pct) || 0), pass = rs.filter((r) => r.passed === true).length;
    return { id: e.id, ten: e.title, mo: vn(e.openAt), dong: vn(e.closeAt), soCauNganHang: e.bankCount, soBaiNop: rs.length, diemTBPhanTram: avg(p), tyLeDat: rs.length ? Math.round((pass / rs.length) * 100) : null, thoiGianTBGiay: avg(rs.map((r) => Number(r.durationSec) || 0).filter(Boolean)) };
  });
}
async function secSegments() {
  const idx = (await quiz.getIndex()).filter((r) => r.status === "submitted" && !r.practice);
  const by = (key) => { const m = {}; idx.forEach((r) => { const k = String(r[key] || "(trống)"); (m[k] = m[k] || []).push(Number(r.pct) || 0); }); return Object.keys(m).map((k) => ({ nhom: k, soBai: m[k].length, diemTBPhanTram: avg(m[k]) })).sort((a, b) => b.soBai - a.soBai).slice(0, 25); };
  return { theoNhomNganh: by("segment"), theoQuanLi: by("manager") };
}
async function secPeople() {
  const c = await quiz.getCandidates();
  return { tongNhanVien: Array.isArray(c) ? c.length : null };
}
async function secAccess() {
  const log = (await safe(() => require("../_lib/accesslog").read())) || [];
  const rows = Array.isArray(log) ? log : log.rows || [];
  const since = Date.now() - 7 * 864e5, r = rows.filter((x) => x.at >= since), by = {};
  r.forEach((x) => { const k = x.kind + "/" + x.role; by[k] = (by[k] || 0) + (x.n || 1); });
  return { luotXemKetQua7Ngay: by };
}
async function secSurveys() {
  const list = (await safe(() => store.get("ks/index.json"))) || [];
  return Array.isArray(list) ? list.slice(0, 30).map((s) => ({ ten: s.title, mo: s.open, soPhanHoi: s.count != null ? s.count : undefined })) : [];
}

const PAGE_SECTIONS = {
  chuongtrinh: ["programs"], admin: ["exams", "segments", "people"], quanli: ["exams", "segments"], "ks-admin": ["surveys"], ketqua: ["exams", "segments", "access"]
};
async function snapshot(page, whole) {
  const want = whole ? ["programs", "exams", "segments", "people", "access", "surveys"] : (PAGE_SECTIONS[page] || ["programs", "exams", "segments"]);
  const fn = { programs: secPrograms, exams: secExams, segments: secSegments, people: secPeople, access: secAccess, surveys: secSurveys };
  const res = await Promise.all(want.map((k) => safe(fn[k])));
  const o = { homNay: vn(Date.now()) + " (giờ VN)" };
  want.forEach((k, i) => { if (res[i] != null) o[k] = res[i]; });
  return o;
}

const SYSTEM = "Bạn là trợ lý phân tích dữ liệu cho quản trị viên hệ thống đào tạo và kiểm tra nội bộ. Chỉ dùng số liệu trong DỮ LIỆU được cung cấp, không bịa. " +
  "Trả lời bằng tiếng Việt, ngắn gọn, đi thẳng vào kết luận, kèm con số cụ thể. Nếu dữ liệu không đủ để trả lời thì nói rõ thiếu gì. " +
  "Khi được yêu cầu phân tích: nêu 3-5 điểm chính (xu hướng, điểm bất thường, rủi ro) rồi 2-3 hành động nên làm. Không dùng bảng markdown phức tạp; dùng gạch đầu dòng ngắn.";

module.exports = async function (context, req) {
  try {
    if (guardConfigured(context)) return;
    if (req.method !== "POST") return reply(context, 405, { ok: false, error: "Phương thức không hợp lệ." });
    if (!requireAjax(context, req)) return;
    const u = await requireUserActive(context, req);
    if (!u) return;
    if (!isAdmin(u.email)) return reply(context, 403, { ok: false, error: "Bạn không có quyền quản trị." });
    const b = req.body || {};
    const page = String(b.page || "").replace(/[^a-z0-9-]/gi, "").slice(0, 40);
    const analyze = b.mode === "analyze";
    const q = analyze ? "Phân tích dữ liệu của trang này: điểm chính, bất thường và việc nên làm." : String(b.question || "").trim().slice(0, 800);
    if (!q) return reply(context, 400, { ok: false, error: "Hãy nhập câu hỏi." });
    const hist = (Array.isArray(b.history) ? b.history : []).slice(-6).map((m) => ({ role: m && m.role === "assistant" ? "assistant" : "user", content: String((m && m.content) || "").slice(0, 1500) }));
    const data = await snapshot(page, !analyze && b.scope === "web");
    const messages = [{ role: "system", content: SYSTEM + "\n\nTRANG ĐANG MỞ: " + (page || "không rõ") + "\nDỮ LIỆU (JSON):\n" + JSON.stringify(data).slice(0, 18000) }].concat(hist, [{ role: "user", content: q }]);
    let text = "";
    try { text = await llm.chat(messages, { max_tokens: 1100, temperature: 0.3, timeoutMs: 40000 }); }
    catch (e) { return reply(context, 503, { ok: false, error: e && e.status === 503 ? "Chưa cấu hình AI cho hệ thống." : "AI đang bận, thử lại sau ít phút." }); }
    return reply(context, 200, { ok: true, answer: text, scope: b.scope === "web" ? "web" : "page" });
  } catch (e) {
    context.log.error("ai-analyst", e && e.message);
    return reply(context, 500, { ok: false, error: "Có lỗi, thử lại sau." });
  }
};
