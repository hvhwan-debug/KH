// Quét người đăng ký của một chương trình (cơ cấu chức danh, địa bàn, kỳ vọng, tình huống họ kể) và gói thành đoạn
// bối cảnh ẩn danh (không tên, không mã nhân viên) để AI đọc TRƯỚC khi thiết kế outline và slide.
const programs = require("./programs");
const quiz = require("./quiz");
const clip = (v, n) => String(v == null ? "" : v).replace(/\s+/g, " ").trim().slice(0, n);
const top = (m, n) => Object.keys(m).sort((a, b) => m[b] - m[a]).slice(0, n).map((k) => k + " (" + m[k] + ")");

async function build(prog) {
  const out = { text: "", facts: [], regCount: 0, answered: 0 };
  if (!prog || !prog.id) return out;
  const R = await programs.regs(prog.id), ex = prog.excluded || {};
  const codes = Object.keys(R.regs || {}).filter((k) => !ex[k]);
  out.regCount = codes.length;
  if (!codes.length) return out;
  let cands = []; try { cands = await quiz.getCandidates(); } catch (e) { /* bỏ qua */ }
  const byC = new Map(cands.map((c) => [String(c.code || "").trim().toUpperCase(), c]));
  const titles = {}, provs = {}, mgrs = new Set();
  codes.forEach((k) => {
    const c = byC.get(k); if (!c) return;
    const t = c.title ? quiz.titleOf(c) : ""; if (t) titles[t] = (titles[t] || 0) + 1;
    if (c.province) provs[c.province] = (provs[c.province] || 0) + 1;
    if (c.manager) mgrs.add(c.manager);
  });
  const opts = {}, exps = [], stories = [];
  codes.forEach((k) => {
    const a = (R.answers || {})[k]; if (!a) return;
    let has = false;
    (a.opts || []).forEach((o) => { opts[o] = (opts[o] || 0) + 1; has = true; });
    if (a.expect && clip(a.expect, 5)) { exps.push(clip(a.expect, 220)); has = true; }
    if (a.story && clip(a.story, 5)) { stories.push(clip(a.story, 380)); has = true; }
    if (has) out.answered++;
  });
  const lines = [];
  lines.push("Số người đã đăng ký: " + codes.length + "; đã trả lời kỳ vọng hoặc tình huống: " + out.answered + ".");
  if (Object.keys(titles).length) lines.push("Cơ cấu chức danh: " + top(titles, 8).join("; ") + ".");
  if (Object.keys(provs).length) lines.push("Địa bàn (tỉnh) nhiều người nhất: " + top(provs, 6).join("; ") + (mgrs.size ? ". Thuộc " + mgrs.size + " quản lý trực tiếp" : "") + ".");
  if (Object.keys(opts).length) lines.push("Kỳ vọng chọn nhanh (số người chọn): " + top(opts, 8).join("; ") + ".");
  if (exps.length) lines.push("Kỳ vọng người tham gia tự viết (" + exps.length + "):\n" + exps.slice(0, 40).map((x) => "- " + x).join("\n"));
  if (stories.length) lines.push("Tình huống thực tế người tham gia muốn được giải đáp (" + stories.length + "):\n" + stories.slice(0, 20).map((x) => "- " + x).join("\n"));
  out.facts.push("Đã quét " + codes.length + " người đăng ký" + (Object.keys(titles).length ? " (" + top(titles, 3).join(", ") + ")" : "") + "; " + out.answered + " người đã nêu kỳ vọng hoặc tình huống");
  out.text = "\nDỮ LIỆU NGƯỜI ĐĂNG KÝ (đã quét trước khi thiết kế, ẩn danh; đây là người sẽ ngồi nghe bài này):\n" + lines.join("\n").slice(0, 7000) +
    "\nCÁCH DÙNG BẮT BUỘC: (1) mục tiêu và thứ tự nội dung ưu tiên đúng kỳ vọng nhiều người nêu; (2) tình huống người tham gia kể thành tình huống đóng vai, câu hỏi thảo luận hoặc dẫn chứng của bài (viết lại gọn, ẩn danh, không nêu tên hay mã nhân viên); (3) độ khó, ví dụ và ngôn ngữ chọn theo cơ cấu chức danh; (4) kỳ vọng nằm ngoài phạm vi bài thì không đưa vào nội dung, chỉ ghi chú cho người giảng là sẽ không bàn trong buổi này; (5) không bịa thêm kỳ vọng hay tình huống, nếu ít người trả lời thì nói rõ trong ghi chú giảng viên.\nHẾT DỮ LIỆU NGƯỜI ĐĂNG KÝ.\n";
  return out;
}
module.exports = { build };
