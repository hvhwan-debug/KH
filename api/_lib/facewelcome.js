// Thư báo cho nhân viên khi đăng ký khuôn mặt đã được quản trị viên duyệt.
const { cfg } = require("./config");
const PG = require("./programs");
const BR = { navy: "#0056C3", soft: "#EAF5FF", line: "#BFE0FB", ink: "#17325E", muted: "#5B7597", bright: "#2896FD", gold: "#FDBE06" };
const FONT = "'Be Vietnam Pro','Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif";
const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// Đơn gửi từ màn đăng nhập (không quét khuôn mặt): thư báo ngắn, hướng dẫn đăng nhập bằng mã NV + email.
function renderLogin(c) {
  const name = String(c.name || "").trim();
  const url = (cfg().appUrl || "https://kh.io.vn").replace(/\/+$/, "") + "/kiemtra/";
  const subject = "Thông tin đăng ký của bạn đã được phê duyệt";
  const lines = ["Kính gửi Anh/Chị " + name + ",", "Quản trị viên đã duyệt thông tin đăng ký của Anh/Chị.", "Anh/Chị đăng nhập bằng mã nhân viên " + c.code + " và email nhận thư này."];
  const html = '<div style="font-family:' + FONT + ';color:' + BR.ink + ';font-size:15px;line-height:1.7">' + lines.map((l) => "<p>" + esc(l) + "</p>").join("") + '<p><a href="' + esc(url) + '" style="display:inline-block;background:' + BR.navy + ';color:#fff;text-decoration:none;font-weight:800;padding:11px 24px;border-radius:999px">Đăng nhập</a></p><p>Trân trọng,<br>Đào tạo Kinh doanh – Kênh GT</p></div>';
  return { subject, html, text: lines.join("\n") + "\n\nĐăng nhập: " + url + "\n\nTrân trọng,\nĐào tạo Kinh doanh – Kênh GT" };
}

function render(c) {
  if (c.source === "login") return renderLogin(c);
  const name = String(c.name || "").trim();
  let H0 = ""; try { H0 = require("./honorific").honorific(name, true) || ""; } catch (e) { H0 = ""; }
  const AC = H0 || "Anh/Chị"; // xưng hô theo giới tính suy ra từ tên; không đoán được thì giữ Anh/Chị
  const base = (cfg().appUrl || "https://kh.io.vn").replace(/\/+$/, "");
  const url = base + "/kiemtra/sanpham-tracuu.html";
  const subject = "Đăng ký nhận diện khuôn mặt của " + AC + " đã được phê duyệt";
  const gr = "Kính gửi " + AC + " " + name + ",";
  const l1 = "Đăng ký nhận diện khuôn mặt của " + AC + " đã được Quản trị viên phê duyệt thành công.";
  const l2 = "Kể từ thời điểm này, " + AC + " có thể sử dụng tính năng nhận diện khuôn mặt để truy cập hệ thống.";
  const tips = ["Đứng tại vị trí đủ ánh sáng.", "Giữ khuôn mặt hướng thẳng về camera.", "Không đeo khẩu trang hoặc kính màu khi thực hiện nhận diện."];
  const wish = "Chúc " + AC + " sử dụng hệ thống thuận lợi và làm việc hiệu quả.";
  const last = "Trường hợp hệ thống không nhận diện được khuôn mặt, vui lòng liên hệ Đào tạo Kinh doanh – Kênh GT để được hỗ trợ.";
  const H = (t) => '<div style="font-size:12px;font-weight:800;letter-spacing:.12em;color:' + BR.navy + ';margin:20px 0 8px">' + t + "</div>";
  const row = (l, v) => '<tr><td style="padding:6px 0;font-size:12px;font-weight:700;letter-spacing:.08em;color:' + BR.muted + ';width:130px">' + l + '</td><td style="padding:6px 0;font-size:15px;font-weight:700;color:' + BR.ink + '">' + esc(v) + "</td></tr>";
  const li = (t) => '<div style="font-size:14.5px;line-height:1.85">&bull;&nbsp; ' + t + "</div>";
  const html = '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#CFE8FC;font-family:' + FONT + ';color:' + BR.ink + '"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:26px 10px">' +
    '<table role="presentation" width="560" cellspacing="0" cellpadding="0" style="max-width:560px;width:100%;border-radius:20px;overflow:hidden;background:#fff;box-shadow:0 10px 34px rgba(0,86,195,.18)">' +
    '<tr><td style="padding:0;line-height:0;font-size:0"><img src="' + base + '/kiemtra/fw-banner.jpg" width="560" alt="Hồ sơ của bạn đã được duyệt" style="display:block;width:100%;max-width:560px;height:auto;border:0"></td></tr>' +
    '<tr><td style="padding:26px 32px 8px"><p style="margin:0 0 14px;font-size:16px;font-weight:800;color:' + BR.navy + '">' + esc(gr) + '</p>' +
    '<p style="margin:0 0 12px;font-size:14.5px;line-height:1.75">' + l1 + '</p><p style="margin:0 0 6px;font-size:14.5px;line-height:1.75">' + l2 + '</p>' +
    H("THÔNG TIN NHÂN SỰ") + '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:' + BR.soft + ';border-left:5px solid ' + BR.navy + ';border-radius:12px"><tr><td style="padding:10px 18px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0">' + row("HỌ VÀ TÊN", name) + row("MÃ NHÂN VIÊN", c.code) + (c.title ? row("CHỨC DANH", c.title) : "") + '</table></td></tr></table>' +
    '</td></tr>' +
    '<tr><td align="center" style="padding:16px 32px 6px"><a href="' + esc(url) + '" style="display:inline-block;background-color:#0A6BE0;background-image:linear-gradient(90deg,#0056C3,#2896FD);color:#fff;text-decoration:none;font-weight:800;font-size:15px;letter-spacing:.02em;padding:14px 30px;border-radius:999px;box-shadow:0 6px 16px rgba(0,86,195,.35)">TRUY CẬP HỆ THỐNG TRA CỨU SẢN PHẨM &nbsp;<span style="color:' + BR.gold + '">&rarr;</span></a></td></tr>' +
    '<tr><td style="padding:6px 32px 6px">' + H("LƯU Ý KHI SỬ DỤNG") + '<p style="margin:0 0 6px;font-size:14.5px;line-height:1.75">Để hệ thống nhận diện chính xác, ' + AC + ' vui lòng:</p>' + tips.map(li).join("") + '<p style="margin:14px 0 12px;font-size:14.5px;line-height:1.75">' + last + '</p><p style="margin:0 0 12px;font-size:14.5px;line-height:1.75">' + wish + '</p>' +
    '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:' + BR.soft + ';border-radius:12px"><tr><td style="padding:14px 18px;font-size:14px;line-height:1.8;color:' + BR.ink + '"><b style="color:' + BR.navy + '">Đào tạo Kinh doanh – Kênh GT</b><br>Email: <a href="mailto:' + esc(PG.EMAIL_DEFAULT) + '" style="color:' + BR.navy + ';font-weight:700;text-decoration:none">' + esc(PG.EMAIL_DEFAULT) + '</a> &nbsp;|&nbsp; Zalo: <a href="' + esc(PG.ZALO_URL_DEFAULT) + '" style="color:' + BR.navy + ';font-weight:700;text-decoration:none">' + esc(PG.ZALO_DEFAULT) + '</a></td></tr></table></td></tr>' +
    '<tr><td style="padding:18px 32px 24px"><p style="margin:0 0 12px;font-size:14.5px;line-height:1.6">Trân trọng,</p><table role="presentation" cellspacing="0" cellpadding="0"><tr><td style="width:5px;background:' + BR.navy + ';border-radius:3px">&nbsp;</td><td style="padding-left:12px"><div style="font-size:14px;font-weight:800;color:' + BR.navy + ';letter-spacing:.03em">ĐÀO TẠO KINH DOANH – KÊNH GT</div></td></tr></table><div style="margin-top:12px;font-size:11.5px;line-height:1.6;color:' + BR.muted + '">Email được gửi tự động từ hệ thống đào tạo. Vui lòng không phản hồi (Reply) email này.</div></td></tr>' +
    '</table></td></tr></table></body></html>';
  const text = gr + "\n" + l1 + "\n" + l2 + "\n\nTHÔNG TIN NHÂN SỰ\n- Họ và tên: " + name + "\n- Mã nhân viên: " + c.code + (c.title ? "\n- Chức danh: " + c.title : "") + "\n\nTRUY CẬP HỆ THỐNG TRA CỨU SẢN PHẨM: " + url + "\n\nLƯU Ý KHI SỬ DỤNG\nĐể hệ thống nhận diện chính xác, ' + AC + ' vui lòng:\n" + tips.map((t) => "- " + t).join("\n") + "\n\n" + last + "\nĐào tạo Kinh doanh – Kênh GT · Email: " + PG.EMAIL_DEFAULT + " · Zalo: " + PG.ZALO_DEFAULT + "\n\n" + wish + "\n\nTrân trọng,\nĐÀO TẠO KINH DOANH – KÊNH GT\nEmail được gửi tự động từ hệ thống đào tạo. Vui lòng không phản hồi (Reply) email này.";
  return { subject, html, text };
}

// Gửi thư; không bao giờ làm hỏng việc duyệt: trả true/false.
async function notify(c) {
  try {
    if (!c || !c.email || !require("./config").mailConfigured()) return false;
    const M = require("./mail"), m = render(c);
    return (await M.send({ fromName: M.KT_NAME, to: c.email, subject: m.subject, html: m.html, text: m.text })) !== false;
  } catch (e) { return false; }
}
module.exports = { render, notify };
