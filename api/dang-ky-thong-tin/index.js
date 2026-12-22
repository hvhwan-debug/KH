// Người KHÔNG đăng nhập được (chưa có thông tin khớp trong hệ thống) gửi đủ thông tin để quản trị viên duyệt.
// Lưu chung danh sách CHỜ DUYỆT (_lib/faceapply, source "login", không có ảnh khuôn mặt). Chưa tạo hồ sơ, chưa cho vào;
// quản trị viên bấm Duyệt (api/kt-admin, op approveFaceApp) mới tạo/cập nhật hồ sơ. Trả lời giống nhau dù mã đã có hay chưa (không để dò mã nhân viên).
const { reply, guardConfigured, requireAjax } = require("../_lib/http");
const quiz = require("../_lib/quiz");
const FA = require("../_lib/faceapply");
const MAX_PENDING = 300, PER_IP = 3, WINDOW = 60 * 60 * 1000;
const sent = new Map(); // số đơn mỗi IP trong 1 giờ
const ipOf = (req) => String((req.headers && (req.headers["x-forwarded-for"] || req.headers["x-client-ip"])) || "?").split(",")[0].trim().replace(/:\d+$/, "");
const clean = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const SEG = { may_loc: "Máy lọc nước", gia_dung: "Gia dụng", both: "Cả hai ngành" };

async function mailAdmins(a) {
  try {
    const C = require("../_lib/config"), c = C.cfg();
    if (!C.mailConfigured() || !c.adminEmails.length) return;
    const M = require("../_lib/mail");
    const link = (c.appUrl || "https://kh.io.vn").replace(/\/+$/, "") + "/kiemtra/admin#candidates";
    const rows = [["Mã nhân viên", a.code], ["Họ và tên", a.name], ["Email", a.email], ["Số điện thoại", a.phone], ["Chức danh", a.title], ["Quản lí", a.manager], ["Ngành", SEG[a.segment]], ["Tỉnh/thành", a.province], ["Miền", quiz.REGION_LABEL[a.region] || a.region], ["Ngày sinh", a.birthDate.split("-").reverse().join("/")]];
    const subject = "Chờ duyệt: " + a.name + " (" + a.code + ") gửi thông tin đăng ký";
    const html = '<div style="font-family:Arial,sans-serif;color:#17325E"><p>Có người chưa đăng nhập được và đã gửi thông tin chờ duyệt:</p><table cellpadding="6" style="border-collapse:collapse">' + rows.map((r) => '<tr><td style="border:1px solid #cfe4f8"><b>' + r[0] + '</b></td><td style="border:1px solid #cfe4f8">' + esc(r[1]) + "</td></tr>").join("") + '</table><p><a href="' + esc(link) + '">Mở trang quản trị để duyệt</a></p></div>';
    const text = rows.map((r) => r[0] + ": " + r[1]).join("\n") + "\n\nDuyệt tại: " + link;
    for (const to of c.adminEmails.slice(0, 3)) await M.send({ fromName: M.KT_NAME, to, subject, html, text });
  } catch (e) { /* không gửi được thư: đơn vẫn nằm trong chuông thông báo */ }
}

module.exports = async function (context, req) {
  try {
    if (guardConfigured(context)) return;
    if (req.method !== "POST") return reply(context, 405, { ok: false, error: "Phương thức không hợp lệ." });
    if (!requireAjax(context, req)) return;
    const b = req.body || {};
    const bad = (error) => reply(context, 400, { ok: false, error });
    const code = quiz.normCode(clean(b.code, 30)), name = clean(b.name, 100), email = quiz.normEmail(clean(b.email, 120));
    const phone = require("../_lib/phone").normPhone(b.phone), title = quiz.normTitle(clean(b.title, 50)), manager = clean(b.manager, 100);
    const segment = SEG[b.segment] ? b.segment : "", province = require("../_lib/provinces").canonProvince(b.province), region = quiz.normRegion(b.region), birthDate = quiz.normBirthDate(b.birthDate, true);
    if (!code) return bad("Vui lòng nhập mã nhân viên.");
    if (!name) return bad("Vui lòng nhập họ và tên.");
    if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return bad("Email chưa đúng định dạng.");
    if (!phone) return bad("Số điện thoại không hợp lệ.");
    if (!title) return bad("Vui lòng chọn chức danh.");
    if (!manager) return bad("Vui lòng nhập tên quản lí trực tiếp.");
    if (!segment) return bad("Vui lòng chọn ngành hàng.");
    if (!province) return bad("Vui lòng chọn tỉnh/thành.");
    if (!region) return bad("Vui lòng chọn miền bán hàng.");
    if (!birthDate) return bad("Ngày sinh không hợp lệ.");

    const ip = ipOf(req), now = Date.now(), mine = (sent.get(ip) || []).filter((t) => now - t < WINDOW);
    if (mine.length >= PER_IP) return reply(context, 429, { ok: false, error: "Bạn đã gửi nhiều lần. Vui lòng đợi quản trị viên duyệt hoặc liên hệ trực tiếp." });
    const list = await FA.getAll();
    const pend = list.filter((r) => r.status === "pending");
    if (pend.some((r) => r.source === "login" && r.email === email && quiz.normCode(r.code) === code)) return reply(context, 200, { ok: true, already: true });
    if (pend.length >= MAX_PENDING) return reply(context, 503, { ok: false, error: "Có quá nhiều đơn đang chờ duyệt. Vui lòng liên hệ quản trị viên." });
    const a = { id: FA.newId(), status: "pending", at: now, source: "login", programId: "dang-nhap", programTitle: "Đăng ký thông tin từ màn đăng nhập", code, name, email, phone, title, manager, segment, province, region, birthDate };
    list.push(a);
    await FA.saveAll(list);
    mine.push(now); sent.set(ip, mine);
    await mailAdmins(a);
    return reply(context, 200, { ok: true });
  } catch (e) { context.log.error("dang-ky-thong-tin", e && e.message); return reply(context, 500, { ok: false, error: "Có lỗi xảy ra. Vui lòng thử lại." }); }
};
