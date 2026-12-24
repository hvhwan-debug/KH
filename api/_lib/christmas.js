// Thư chúc mừng Giáng sinh gửi nhân viên (cùng khung với thư chúc mừng sinh nhật: đầu thư, thân thư trên ảnh nền, khung lời chúc, nút).
// Ảnh nằm trong kiemtra/ (logo mũ Noel + nền tuyết email-bg-xmas.jpg), tải từ web; chữ luôn là chữ thật (đọc được khi tắt ảnh).
const { cfg } = require("./config");
const { honorific } = require("./honorific");

const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const F = "'Be Vietnam Pro',Arial,sans-serif";

function who(name) {
  const full = String(name || "").trim(), given = full.split(/\s+/).pop() || full, hon = honorific(full);
  return { who: (hon + " " + given).trim(), hon };
}

function cardHtml(name) {
  const base = cfg().appUrl + "/kiemtra/", img = (f) => base + f + "?v=2", w = who(name), H = esc(w.hon);
  const SERIF = "Georgia,'Times New Roman',serif";
  const para = (ic, text) => '<tr><td width="68" valign="top" style="padding:2px 14px 14px 0"><img src="' + img(ic) + '" width="52" height="52" alt="" style="display:block;border:0;width:52px;height:52px;border-radius:12px"></td>' +
    '<td valign="top" style="padding:0 0 14px;font-family:' + F + ';font-size:15px;line-height:1.55;color:#1E2B45">' + text + '</td></tr>';
  return '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#EAF1FB"><tr><td align="center" style="padding:20px 10px">' +
    '<table role="presentation" width="640" cellpadding="0" cellspacing="0" border="0" background="' + img("xmas-bg.jpg") + '" bgcolor="#EEF3FB" style="width:100%;max-width:640px;border-radius:20px;background-color:#EEF3FB;background-image:url(' + img("xmas-bg.jpg") + ');background-size:cover;background-position:right bottom">' +
    '<tr><td style="padding:22px 38px 8px">' +
    // Đầu thư
    '<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td valign="middle" style="padding-right:14px"><img src="' + img("xmas-logo.png") + '" width="44" alt="" style="display:block;border:0"></td>' +
    '<td valign="middle" style="border-left:1px solid #B9C9E2;padding-left:14px;font-family:' + F + ';font-size:14px;font-weight:700;color:#0B3F94;line-height:1.35">Hệ thống kiểm tra &amp; đánh giá trực tuyến</td></tr></table>' +
    // Tiêu đề Merry Christmas
    '<div style="padding:18px 0 6px"><img src="' + img("xmas-title.png") + '" width="400" alt="Merry Christmas" style="display:block;border:0;width:400px;max-width:90%;height:auto"></div>' +
    '<div style="font-family:' + SERIF + ';font-style:italic;font-size:18px;letter-spacing:4px;color:#B8893A;padding:0 0 0 12px">— 2026 —</div>' +
    '<div style="font-family:' + SERIF + ';font-style:italic;font-size:21px;color:#111C33;padding:14px 0 14px">Xin chào <b style="color:#0B3F94">' + esc(w.who) + ',</b></div>' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%">' +
    para("xmas-i1.png", "Một năm nữa đang dần khép lại với nhiều trải nghiệm, thử thách và những dấu mốc đáng nhớ.") +
    para("xmas-i2.png", "Giáng sinh là dịp để chúng ta sống chậm lại một chút, tận hưởng không khí lễ hội và dành thời gian cho những người thân yêu.") +
    para("xmas-i3.png", "Chúc " + H + " và gia đình một mùa Noel thật ấm áp, an lành và tràn ngập tiếng cười. Mong rằng những ngày cuối năm sẽ mang đến nhiều niềm vui và thật nhiều năng lượng tích cực.") +
    '</table>' +
    // Khung lời chúc
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:6px 0 0"><tr><td align="center" style="background-color:rgba(255,255,255,.78);border:1px solid #D9B776;border-radius:30px;padding:14px 16px;font-family:' + SERIF + ';font-style:italic;font-size:18px;line-height:1.45;color:#0B3F94;text-align:center">Giáng sinh an lành – Năm mới rực rỡ –<br>Hành trình mới nhiều thành công!</td></tr></table>' +
    // Nút
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0 0"><tr><td align="center"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="#0B4FA8" style="background-color:#0B4FA8;border-radius:99px"><a href="' + base + '" style="display:inline-block;padding:15px 30px;font-family:' + F + ';font-size:16px;font-weight:700;color:#FFFFFF;text-decoration:none">↗&nbsp; Truy cập hệ thống</a></td></tr></table></td></tr></table>' +
    '<div style="font-family:' + F + ';font-size:13px;color:#0B3F94;padding:16px 0 215px;text-align:center">— Đào tạo Kinh doanh —</div>' +
    '</td></tr></table></td></tr></table>';
}

function cardText(name) {
  const w = who(name);
  return "Merry Christmas 2026\n\nXin chào " + w.who + ",\n\n" +
    "Một năm nữa đang dần khép lại với nhiều trải nghiệm, thử thách và những dấu mốc đáng nhớ.\n\n" +
    "Giáng sinh là dịp để chúng ta sống chậm lại một chút, tận hưởng không khí lễ hội và dành thời gian cho những người thân yêu.\n\n" +
    "Chúc " + w.hon + " và gia đình một mùa Noel thật ấm áp, an lành và tràn ngập tiếng cười. Mong rằng những ngày cuối năm sẽ mang đến nhiều niềm vui và thật nhiều năng lượng tích cực.\n\n" +
    "Giáng sinh an lành – Năm mới rực rỡ – Hành trình mới nhiều thành công!\n\n— Đào tạo Kinh doanh —";
}

const subject = (name) => "🎄 Chúc mừng Giáng sinh " + String(name || "").trim() + "!";
// Gửi tự động: từ 07:00 sáng 24/12/2026 đến hết 25/12/2026 (giờ Việt Nam). Mỗi nhân viên đang làm có email chỉ nhận 1 lần.
// Sổ gửi riêng (LEDGER): GIỮ CHỖ trước khi gửi, gửi xong ghi "sent", lỗi thì bỏ giữ chỗ để lượt sau thử lại. Lượt bị ngắt giữa chừng
// cũng không gửi trùng; không ghi đè danh sách nhân sự trong lúc mọi người đang làm bài. Tắt khẩn: đặt XMAS_MAIL=off.
const LEDGER = "kt/xmas-2026.json", BATCH = 8;
async function run(opts) {
  if (String(process.env.XMAS_MAIL || "").toLowerCase() === "off") return { skipped: "off" };
  const t0 = Date.now(), budget = (opts && opts.ms) || 12000;
  const v = new Date(((opts && opts.now) || t0) + 7 * 3600000), ymd = v.toISOString().slice(0, 10), hr = v.getUTCHours();
  if (!(ymd === "2026-12-24" ? hr >= 7 : ymd === "2026-12-25")) return { skipped: "outside-window", date: ymd };
  const quiz = require("./quiz"), mail = require("./mail"), store = require("./store");
  const key = (c) => quiz.normCode(c.code), book = (await store.get(LEDGER)) || {};
  const todo = (await quiz.getCandidates()).filter((c) => !quiz.isLeft(c) && c.email && c.xmasWishedYear !== 2026);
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
