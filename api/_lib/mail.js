// Gửi email qua SMTP (nodemailer). Chế độ "memory" chỉ để chạy thử trên máy.
const { cfg } = require("./config");

let transport = null;

// Tên hiển thị người gửi cho email của HỆ THỐNG KIỂM TRA (kết quả bài thi, thông báo, tài khoản quản lí...).
// Các ứng dụng khác dùng chung bộ gửi mail vẫn giữ nguyên người gửi mặc định (không truyền fromName).
const KT_NAME = process.env.MAIL_FROM_NAME_KT || "Đào tạo Kinh doanh GT";
// Lấy địa chỉ email từ MAIL_FROM (dạng "a@b.vn" hoặc "Tên <a@b.vn>") rồi gắn tên hiển thị mới.
// Địa chỉ nhận thư trả lời cho email của hệ thống đào tạo: người nhận bấm Trả lời sẽ gửi về hộp thư này.
const REPLY_TO = process.env.MAIL_REPLY_TO_KT || "hoan.hoang@karofi.vn, tuan.pham@karofi.com";
function fromOf(from, name) {
  if (!name) return from;
  const m = String(from || "").match(/<([^>]+)>/);
  const address = (m ? m[1] : String(from || "")).trim();
  return address ? { name: String(name).replace(/["<>\r\n]/g, " ").trim(), address } : from;
}

async function send(o) {
  const ml = require("./maillog"), c0 = cfg(), at = Date.now(), id = ml.newId(at);
  const p = Object.assign({}, o);
  if (p.html) p.html = ml.withPixel(ml.withLinks(p.html, id, c0.appUrl), id, c0.appUrl);
  let ok = false, err = "";
  try { ok = await rawSend(p); } catch (e) { err = String(e && e.message || e); throw e; }
  finally { if (c0.mailMode !== "memory") await ml.record({ id, at, to: o.to, subject: o.subject, html: p.html, text: o.text, attachments: o.attachments, from: fromOf(c0.smtp.from, o.fromName) && (fromOf(c0.smtp.from, o.fromName).address || c0.smtp.from), ok, err: err || (ok ? "" : "Chưa cấu hình SMTP, thư không được gửi"), kind: o.kind }); }
  return ok;
}
async function rawSend({ to, subject, html, text, headers, fromName, attachments, replyTo, cc }) {
  if (replyTo === undefined && fromName) replyTo = REPLY_TO; // email hệ thống đào tạo (có tên người gửi riêng) tự gắn địa chỉ trả lời
  const c = cfg();
  if (c.mailMode === "memory") {
    (global.__mailbox = global.__mailbox || []).push({ to, cc, replyTo, subject, html, text, headers, attachments, from: fromOf(c.smtp.from, fromName), at: Date.now() });
    return true;
  }
  if (!c.smtp.host) return false; // chưa cấu hình SMTP: email tự động là tuỳ chọn, bỏ qua thay vì báo lỗi (trả về false để nơi gọi biết là CHƯA gửi)
  if (!transport) {
    const nodemailer = require("nodemailer"); // nạp khi cần
    transport = nodemailer.createTransport({
      host: c.smtp.host,
      port: c.smtp.port,
      secure: c.smtp.secure,
      pool: true, maxConnections: 4, maxMessages: 100,
      auth: c.smtp.user ? { user: c.smtp.user, pass: c.smtp.pass } : undefined
    });
  }
  await transport.sendMail({ from: fromOf(c.smtp.from, fromName), replyTo: replyTo || undefined, cc: cc || undefined, to, subject, html, text, headers, attachments });
  return true;
}

module.exports = { send, KT_NAME, fromOf, REPLY_TO };
