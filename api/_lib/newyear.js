// Thư chúc mừng năm mới 2027 gửi nhân viên, kèm lời mời xem lại "Hành trình 2026" (cùng tông xanh đêm – vàng với story Hành trình).
// Chữ luôn là chữ thật (đọc được khi tắt ảnh); chỉ dùng ảnh logo có sẵn trong kiemtra/.
const { cfg } = require("./config");

const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const F = "'Be Vietnam Pro',Arial,sans-serif";


function cardHtml(name) {
  const base = cfg().appUrl + "/kiemtra/", nm = esc(String(name || "").trim() || "bạn");
  const p = (t) => '<p style="margin:0 0 14px;font-family:' + F + ';font-size:15px;line-height:1.65;color:#E9E2D0">' + t + "</p>";
  return '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#E9EBF0"><tr><td align="center" style="padding:20px 10px">' +
    '<table role="presentation" width="640" cellpadding="0" cellspacing="0" border="0" bgcolor="#111A31" style="width:100%;max-width:640px;border-radius:20px;border:1px solid #5C5038;background-color:#111A31;background-image:linear-gradient(180deg,#111A31 0%,#0E1730 40%,#0B1428 72%,#0A1020 100%);overflow:hidden">' +
    // Ảnh động đầu thư: pháo hoa vàng + 2027 ánh kim (GIF, chạy được trên Gmail/Outlook)
    '<tr><td style="padding:0;line-height:0;font-size:0"><img src="' + base + 'ny-2027.gif?v=1" width="640" alt="Happy New Year 2027" style="display:block;border:0;width:100%;max-width:640px;height:auto;border-radius:20px 20px 0 0"></td></tr>' +
    '<tr><td style="padding:6px 38px 10px">' +
    // Tiêu đề chữ thật (đọc được khi tắt ảnh)
    '<div style="text-align:center;padding:0 0 4px;font-family:' + F + ';font-size:30px;line-height:1.25;font-weight:600;letter-spacing:-.01em;color:#F6F0E2">Chúc mừng năm mới</div>' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:16px 0 24px"><tr>' +
    '<td width="45%" style="border-bottom:1px solid #5C5038;font-size:0;line-height:0">&nbsp;</td>' +
    '<td width="10%" align="center" style="font-family:' + F + ';font-size:13px;color:#E6C98E;padding:0 8px;line-height:1;position:relative;top:7px">✦</td>' +
    '<td width="45%" style="border-bottom:1px solid #5C5038;font-size:0;line-height:0">&nbsp;</td></tr></table>' +
    '<div style="font-family:' + F + ';font-size:18px;font-weight:500;color:#F6F0E2;padding:0 0 14px">Xin chào <b style="color:#E6C98E">' + nm + ",</b></div>" +
    p("Năm 2026 đã khép lại với những bài kiểm tra, những buổi học và rất nhiều nỗ lực mỗi ngày.") +
    p("Cảm ơn bạn đã luôn đồng hành, chủ động học hỏi và không ngừng làm mới chính mình trên hành trình phát triển.") +
    p("Nhân dịp năm mới 2027, chúc bạn và gia đình thật nhiều sức khỏe, bình an và hạnh phúc. Mong rằng năm mới sẽ mang đến nhiều niềm vui, động lực và những thành công mới.") +
    // Khung Hành trình 2026
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:10px 0 0"><tr><td style="border:1px solid #6E6047;border-radius:18px;padding:26px 24px 26px;background-color:#101A33;background-image:radial-gradient(ellipse at top,#1E2A4D 0%,#101A33 70%)">' +
    '<div style="font-family:' + F + ';font-size:11px;font-weight:700;letter-spacing:4px;color:#E6C98E;padding:0 0 8px;text-align:center">MÓN QUÀ ĐẦU NĂM</div>' +
    '<div style="font-family:' + F + ';font-size:21px;line-height:1.3;font-weight:600;color:#F6F0E2;padding:0 0 18px;text-align:center">Hành trình 2026 của bạn</div>' +
    '<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center"><tr><td bgcolor="#E6C98E" style="background-color:#E6C98E;background-image:linear-gradient(180deg,#FBF1D6 0%,#E6C98E 55%,#C9A061 100%);border-radius:99px;box-shadow:0 8px 24px rgba(230,201,142,.28)"><a href="' + base + 'hanhtrinh.html" style="display:inline-block;padding:16px 34px;font-family:' + F + ';font-size:16px;font-weight:700;letter-spacing:.02em;color:#0B1428;text-decoration:none">✦&nbsp; Xem lại Hành trình 2026</a></td></tr></table>' +
    "</td></tr></table>" +
    '<div style="padding:22px 0 0">' + p("Cảm ơn bạn vì đã là một phần của hành trình phát triển trong năm vừa qua.") + "</div>" +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:2px 0 0"><tr><td align="center" style="font-family:' + F + ';font-size:15px;line-height:1.5;font-weight:600;letter-spacing:.02em;color:#E6C98E">Năm mới vững bước – Hành trình mới nhiều thành công!</td></tr></table>' +
    '<div style="font-family:' + F + ';font-size:14px;line-height:1.6;color:#CFC7B4;padding:24px 0 20px;text-align:center">Trân trọng,<br><b style="color:#F6F0E2">Đào tạo Kinh doanh GT</b></div>' +
    "</td></tr></table>" +
    '<div style="font-family:' + F + ';font-size:11.5px;line-height:1.6;color:#8A8F9C;padding:14px 0 0;text-align:center">Email tự động, vui lòng không trả lời</div>' +
    "</td></tr></table>";
}

function cardText(name) {
  const base = cfg().appUrl + "/kiemtra/", nm = String(name || "").trim() || "bạn";
  return "Xin chào " + nm + ",\n\n" +
    "Năm 2026 đã khép lại với những bài kiểm tra, những buổi học và rất nhiều nỗ lực mỗi ngày.\n" +
    "Cảm ơn bạn đã luôn đồng hành, chủ động học hỏi và không ngừng làm mới chính mình trên hành trình phát triển.\n\n" +
    "Nhân dịp năm mới 2027, chúc bạn và gia đình thật nhiều sức khỏe, bình an và hạnh phúc. Mong rằng năm mới sẽ mang đến nhiều niềm vui, động lực và những thành công mới.\n\n" +
    "MÓN QUÀ ĐẦU NĂM: HÀNH TRÌNH 2026 CỦA BẠN\n\n" +
    "👉 XEM LẠI HÀNH TRÌNH 2026:\n" + base + "hanhtrinh.html\n\n" +
    "Cảm ơn bạn vì đã là một phần của hành trình phát triển trong năm vừa qua.\n" +
    "Năm mới vững bước – Hành trình mới nhiều thành công!\n\nTrân trọng,\nĐào tạo Kinh doanh GT\n\n—\nEmail tự động, vui lòng không trả lời";
}

const subject = (name) => "🎆 Chúc mừng năm mới 2027, " + String(name || "").trim() + "!";
// Gửi: từ 21:00 ngày 31/12/2026 đến hết 02/01/2027 (giờ Việt Nam). Mỗi nhân viên đang làm có email chỉ nhận 1 lần.
// Sổ gửi riêng (LEDGER) giữ chỗ trước khi gửi giống thư Giáng sinh, nên lượt bị ngắt giữa chừng cũng không gửi trùng. Tắt khẩn: NEWYEAR_MAIL=off.
const LEDGER = "kt/newyear-2027.json", BATCH = 8;
async function run(opts) {
  if (String(process.env.NEWYEAR_MAIL || "").toLowerCase() === "off") return { skipped: "off" };
  const t0 = Date.now(), budget = (opts && opts.ms) || 12000;
  const v = new Date(((opts && opts.now) || t0) + 7 * 3600000), ymd = v.toISOString().slice(0, 10), hr = v.getUTCHours();
  if (!(ymd === "2026-12-31" ? hr >= 21 : (ymd === "2027-01-01" || ymd === "2027-01-02"))) return { skipped: "outside-window", date: ymd };
  const quiz = require("./quiz"), mail = require("./mail"), store = require("./store");
  const key = (c) => quiz.normCode(c.code), book0 = await store.get(LEDGER), book = book0 || {};
  if (opts && opts.auto && !book0) return { skipped: "not-started", date: ymd };   // lịch tự động chỉ gửi nốt sau khi quản trị đã bấm gửi
  const todo = (await quiz.getCandidates()).filter((c) => !quiz.isLeft(c) && c.email && !/\basm\b/i.test(String(c.title || "")));   // không gửi ASM
  const wait = todo.filter((c) => !book[key(c)]);
  let sent = 0, failed = 0, i = 0, stop = "";
  while (i < wait.length && !stop && Date.now() - t0 < budget) {
    const part = wait.slice(i, i + BATCH), mine = new Set(), res = {}; i += part.length;
    await store.update(LEDGER, (cur) => { const d = cur || {}; mine.clear(); part.forEach((c) => { const k = key(c); if (!d[k]) { d[k] = { at: Date.now(), st: "claim" }; mine.add(k); } }); return d; });
    await Promise.all(part.filter((c) => mine.has(key(c))).map(async (c) => {
      const name = c.name || c.code;
      try { res[key(c)] = (await mail.send({ fromName: mail.KT_NAME, to: c.email, subject: subject(name), html: cardHtml(name), text: cardText(name) })) !== false; } catch (e) { res[key(c)] = false; }
    }));
    await store.update(LEDGER, (cur) => { const d = cur || {}; Object.keys(res).forEach((k) => { if (res[k]) d[k] = { at: Date.now(), st: "sent" }; else delete d[k]; }); return d; });
    const ok = Object.keys(res).filter((k) => res[k]).length, bad = Object.keys(res).length - ok;
    sent += ok; failed += bad; if (bad && !ok) stop = "mail-error"; // cả nhóm đều lỗi: máy chủ thư có vấn đề, dừng lại
  }
  const end = (await store.get(LEDGER)) || {}, st = (s) => todo.filter((c) => (end[key(c)] || {}).st === s).length;
  return { sent, failed, total: todo.length, done: st("sent"), unsure: st("claim"), remaining: todo.filter((c) => !end[key(c)]).length, stop, date: ymd };
}

module.exports = { cardHtml, cardText, subject, run };
