const { reply, guardConfigured } = require("../_lib/http");
const { cfg } = require("../_lib/config");
const { safeEq } = require("../_lib/session");
const { dueEmails } = require("../_lib/emails");
const store = require("../_lib/store");
const mail = require("../_lib/mail");

const MAX_PER_DAY = 3;

module.exports = async function (context, req) {
  try {
    if (guardConfigured(context)) return;
    const c = cfg();
    const given = req.headers && (req.headers["x-cron-secret"] || "");
    if (!c.cronSecret || c.cronSecret.length < 16 || !safeEq(given, c.cronSecret)) return reply(context, 401, { ok: false });
    // Chỉ khi chạy thử (mail ở chế độ memory) mới cho phép giả lập thời gian
    const now = (c.mailMode === "memory" && req.headers["x-test-now"]) ? new Date(req.headers["x-test-now"]) : new Date();

    // Việc AI chạy ngầm bị đứt giữa chừng thì đẩy tiếp
    try { await require("../_lib/aijobs").resumeStalled(); } catch (e) { context.log.error("cron aijobs", e && e.message); }
    let swept = 0;
    try { swept = await require("../_lib/finalize").sweepOverdue(context, { max: 50 }); } catch (e) { context.log.error("cron sweep", e && e.message); }
    // Đối chiếu khuôn mặt các bài chưa đối chiếu (bài cũ, hoặc bài mà lúc nộp chưa kịp đối chiếu xong)
    let faceScan = null;
    try { faceScan = await require("../_lib/faceid").scan({ ms: 15000 }); } catch (e) { context.log.error("cron faceid", e && e.message); }
    // Bổ sung thư viện khuôn mặt (đăng nhập bằng khuôn mặt) từ các bài cũ đã được đối chiếu
    try { await require("../_lib/facegallery").backfill({ ms: 12000 }); } catch (e) { context.log.error("cron facegallery", e && e.message); }
    // Mời làm bài qua email cho nhân viên mới được gán vào đề (mã NV thêm sau, đối tượng mở rộng, người mới có email…)
    let examInvite = null;
    // ĐÃ TẮT (sự cố 11/2026: gửi nhầm email mời cho toàn bộ nhân viên do một lỗi khác làm đề bị gán nhầm cho tất
    // cả mọi người). Mời làm bài giờ chỉ gửi thủ công qua nút "Gửi lại thư mời" ở trang quản trị (có xem trước +
    // xác nhận trước khi gửi).
    // try { examInvite = await require("../_lib/examnotify").run(); } catch (e) { context.log.error("cron examnotify", e && e.message); }
    // Chúc mừng sinh nhật tự động cho nhân viên có ngày sinh trùng hôm nay (đã khai ngày/tháng sinh)
    // Xuất dữ liệu đào tạo sang Google Sheets để Gemini đọc trực tiếp (tự giới hạn ~20 giờ/lần; bỏ qua nếu Drive chưa kết nối)
    let gexport = null, gmonthly = null;
    let driveknow = null; try { driveknow = await require("../_lib/driveknow").syncIfStale(20 * 3600e3, 60000); } catch (e) { context.log.error("cron driveknow", e && e.message); }
    try { gexport = await require("../_lib/gexport").run(); } catch (e) { context.log.error("cron gexport", e && e.message); }
    // Ngày cuối mỗi tháng: tự lập file "ĐÀO TẠO tháng MM.YYYY" (mỗi buổi 1 sheet) trong thư mục Lưu KH
    try { gmonthly = await require("../_lib/gexport").runMonthly(); } catch (e) { context.log.error("cron gmonthly", e && e.message); }
    let birthday = null;
    try { birthday = await require("../_lib/birthday").run(); } catch (e) { context.log.error("cron birthday", e && e.message); }
    // Chúc mừng Giáng sinh tự động (24–25/12/2026, mỗi người 1 thư)
    let christmas = null;
    try { christmas = await require("../_lib/christmas").run(); } catch (e) { context.log.error("cron christmas", e && e.message); }
    // Chúc mừng năm mới 2027 (01–02/01/2027, mỗi người 1 thư; lượt chính do quản trị bấm lúc 0h, cron gửi nốt nếu còn sót)
    let newyear = null;
    try { newyear = await require("../_lib/newyear").run({ auto: true }); } catch (e) { context.log.error("cron newyear", e && e.message); }
    const names = await store.list("user/");
    let users = 0, sent = 0, failed = 0;
    for (const name of names) {
      try {
        const doc = await store.get(name);
        if (!doc || !doc.email || !doc.prefs || !doc.prefs.mail || !doc.prefs.mail.on) continue;
        users++;
        const r = dueEmails(doc, now);
        let changed = false;
        doc.sent = doc.sent || {};
        const day = new Date(now.getTime() + 7 * 3600000).toISOString().slice(0, 10);
        if (!doc.sent.cnt || doc.sent.cnt.d !== day) { doc.sent.cnt = { d: day, n: 0 }; changed = true; }
        for (const em of r.emails) {
          if (doc.sent.cnt.n >= MAX_PER_DAY) break;
          await mail.send({
            to: doc.email, subject: em.subject, html: em.html, text: em.text,
            headers: { "List-Unsubscribe": "<" + c.appUrl + "/api/mail/unsub>" }
          });
          Object.assign(doc.sent, em.patch);
          doc.sent.cnt.n++;
          sent++; changed = true;
        }
        if (changed) await store.put(name, doc);
      } catch (e) {
        failed++;
        context.log.error("cron user", name, e && e.message);
      }
    }
    return reply(context, 200, { ok: true, users, sent, failed, swept, faceScan, examInvite, birthday, christmas, newyear, gexport, gmonthly, driveknow: driveknow ? { added: driveknow.added, updated: driveknow.updated, removed: driveknow.removed } : null });
  } catch (e) {
    context.log.error("cron", e && e.message);
    return reply(context, 500, { ok: false });
  }
};
