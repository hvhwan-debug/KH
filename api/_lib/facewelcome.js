// Thư báo cho nhân viên khi đăng ký khuôn mặt đã được quản trị viên duyệt.
const { cfg } = require("./config");
const BR = { navy: "#0056C3", soft: "#EAF5FF", line: "#BFE0FB", ink: "#17325E", muted: "#5B7597", bright: "#2896FD", gold: "#FDBE06" };
const FONT = "'Be Vietnam Pro','Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif";
const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function render(c) {
  const name = String(c.name || "").trim(), given = name.split(/\s+/).pop() || "";
  const base = (cfg().appUrl || "https://kh.io.vn").replace(/\/+$/, "");
  const url = base + "/kiemtra/sanpham-tracuu.html", url2 = base + "/kiemtra/hoclieu.html";
  const subject = "Đăng ký nhận diện khuôn mặt của bạn đã được duyệt";
  const gr = "Chào " + (given ? "bạn " + given : "bạn") + ",";
  const row = (l, v) => '<tr><td style="padding:7px 0;font-size:12px;font-weight:700;letter-spacing:.08em;color:' + BR.muted + ';width:130px">' + l + '</td><td style="padding:7px 0;font-size:15px;font-weight:700;color:' + BR.ink + '">' + esc(v) + "</td></tr>";
  const html = '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#CFE8FC;font-family:' + FONT + ';color:' + BR.ink + '"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:26px 10px">' +
    '<table role="presentation" width="560" cellspacing="0" cellpadding="0" style="max-width:560px;width:100%;border-radius:20px;overflow:hidden;background:#fff;box-shadow:0 10px 34px rgba(0,86,195,.18)">' +
    '<tr><td bgcolor="#0056C3" style="background-color:#0056C3;background-image:linear-gradient(135deg,#0056C3,#2896FD);padding:30px 32px 26px"><div style="font-size:12px;font-weight:800;letter-spacing:.16em;color:#CFE8FC">NHẬN DIỆN KHUÔN MẶT</div><div style="font-size:24px;font-weight:800;color:#fff;line-height:1.3;margin-top:8px">Đăng ký của bạn đã được duyệt</div><div style="width:56px;height:5px;line-height:5px;font-size:0;background:' + BR.gold + ';border-radius:3px;margin-top:14px">&nbsp;</div></td></tr>' +
    '<tr><td style="padding:26px 32px 8px"><p style="margin:0 0 14px;font-size:16px;font-weight:800;color:' + BR.navy + '">' + esc(gr) + '</p>' +
    '<p style="margin:0 0 16px;font-size:14.5px;line-height:1.75">Quản trị viên đã duyệt đăng ký nhận diện khuôn mặt của bạn. Từ nay bạn vào hệ thống bằng cách quét khuôn mặt, không cần nhập mã.</p>' +
    '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:' + BR.soft + ';border-left:5px solid ' + BR.navy + ';border-radius:12px"><tr><td style="padding:12px 18px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0">' + row("HỌ VÀ TÊN", name) + row("MÃ NHÂN VIÊN", c.code) + (c.title ? row("CHỨC DANH", c.title) : "") + '</table></td></tr></table>' +
    '<p style="margin:18px 0 10px;font-size:14.5px;line-height:1.75">Bạn có thể dùng khuôn mặt để vào:</p>' +
    '<p style="margin:0 0 6px;font-size:14.5px;line-height:1.9">&bull; <a href="' + esc(url) + '" style="color:' + BR.navy + ';font-weight:700">Tra cứu sản phẩm</a><br>&bull; <a href="' + esc(url2) + '" style="color:' + BR.navy + ';font-weight:700">Học liệu</a></p></td></tr>' +
    '<tr><td align="center" style="padding:14px 32px 8px"><a href="' + esc(url) + '" style="display:inline-block;background-color:#0A6BE0;background-image:linear-gradient(90deg,#0056C3,#2896FD);color:#fff;text-decoration:none;font-weight:800;font-size:15.5px;padding:14px 34px;border-radius:999px;box-shadow:0 6px 16px rgba(0,86,195,.35)">VÀO TRA CỨU SẢN PHẨM &nbsp;<span style="color:' + BR.gold + '">&rarr;</span></a></td></tr>' +
    '<tr><td style="padding:14px 32px 6px"><p style="margin:0;font-size:13px;line-height:1.7;color:' + BR.muted + '">Khi quét, bạn nên ở nơi đủ sáng, nhìn thẳng vào camera và không đeo khẩu trang, kính tối màu. Nếu không vào được, vui lòng liên hệ Đào tạo Kinh doanh.</p></td></tr>' +
    '<tr><td style="padding:16px 32px 24px"><table role="presentation" cellspacing="0" cellpadding="0"><tr><td style="width:5px;background:' + BR.navy + ';border-radius:3px">&nbsp;</td><td style="padding-left:12px"><div style="font-size:14px;font-weight:800;color:' + BR.navy + ';letter-spacing:.03em">ĐÀO TẠO KINH DOANH – KÊNH GT</div></td></tr></table><div style="margin-top:12px;font-size:11.5px;line-height:1.6;color:' + BR.muted + '">Email được gửi tự động từ hệ thống đào tạo. Vui lòng không phản hồi (Reply) email này.</div></td></tr>' +
    '</table></td></tr></table></body></html>';
  const text = gr + "\nQuản trị viên đã duyệt đăng ký nhận diện khuôn mặt của bạn. Từ nay bạn vào hệ thống bằng cách quét khuôn mặt, không cần nhập mã.\n\nHọ và tên: " + name + "\nMã nhân viên: " + c.code + (c.title ? "\nChức danh: " + c.title : "") + "\n\nBạn có thể dùng khuôn mặt để vào:\n- Tra cứu sản phẩm: " + url + "\n- Học liệu: " + url2 + "\n\nKhi quét, bạn nên ở nơi đủ sáng, nhìn thẳng vào camera và không đeo khẩu trang, kính tối màu. Nếu không vào được, vui lòng liên hệ Đào tạo Kinh doanh.\n\nĐÀO TẠO KINH DOANH – KÊNH GT\nEmail được gửi tự động từ hệ thống đào tạo. Vui lòng không phản hồi (Reply) email này.";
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
