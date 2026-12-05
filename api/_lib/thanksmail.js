// Thư CẢM ƠN sau buổi đào tạo kèm lời mời làm khảo sát. Gửi cho người đã đăng ký chương trình (chưa huỷ).
// Việc gửi do quản trị viên bấm thủ công sau khi xem trước (không tự gửi), mỗi người chỉ nhận một lần (có nhật ký đã gửi).
const store = require("./store");
const quiz = require("./quiz");
const P = require("./programs");
const TR = require("./trainreport");
const { cfg } = require("./config");

// Bảng màu lấy từ banner "Thư Cảm Ơn": xanh chữ #0056C3, xanh trời #D5EDFD, xanh sáng #2896FD, vàng nhấn #FDBE06
const BR = { navy: "#0056C3", brand: "#0056C3", soft: "#EAF5FF", line: "#BFE0FB", ink: "#17325E", muted: "#5B7597", bright: "#2896FD", sky: "#D5EDFD", gold: "#FDBE06" };
const FONT = "'Be Vietnam Pro','Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif";
const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const up = (c) => String(c || "").trim().toUpperCase();
const KEY = (id) => "kt/thanks-sent-" + String(id).replace(/[^\w-]/g, "") + ".json";
const dateVN = (ms) => { const d = new Date(ms + 7 * 3600e3), q = (n) => String(n).padStart(2, "0"); return q(d.getUTCDate()) + "/" + q(d.getUTCMonth() + 1) + "/" + d.getUTCFullYear(); };

async function sentLog(id) { return (await store.get(KEY(id)).catch(() => null)) || { sent: {} }; }
async function markSent(id, codes, by) { await store.update(KEY(id), (cur) => { const c = cur && cur.sent ? cur : { sent: {} }; codes.forEach((k) => { c.sent[up(k)] = { at: Date.now(), by }; }); return c; }); }

// Người nhận: người đã THAM GIA. Buổi học online nên "tham gia" = đã đăng ký VÀ đã làm bài kiểm tra của buổi
// (chương trình không có bài kiểm tra thì lấy người đã đăng ký). Còn làm việc, có email thì mới gửi được.
async function recipients(p) {
  const data = await TR.collect(p), log = await sentLog(p.id);
  const out = data.rows.filter((r) => r.registered && (p.examId ? r.taken : true)).map((r) => ({ code: r.code, name: r.name, email: r.email || "", sentAt: (log.sent[r.code] || {}).at || 0 }));
  const cands = await quiz.getCandidates(), mail = new Map(cands.map((c) => [up(c.code), c.email || ""]));
  out.forEach((x) => { x.email = mail.get(x.code) || x.email; });
  return out.sort((a, b) => String(a.name).localeCompare(String(b.name), "vi"));
}

function link(p) { return (cfg().appUrl || "") + "/kiemtra/ks=" + TR.surveyCode(p); }

const ICB = "https://kh.io.vn/kiemtra/th-ic";
const ico = (tag, n, sz) => '<img src="' + ICB + tag + n + '.png" width="' + sz + '" height="' + sz + '" alt="" style="display:block;border:0;margin:0 auto">';
function render(p, cand) {
  const title = p.title || "Chương trình đào tạo", date = p.startAt ? dateVN(p.startAt) : "", org = String(p.org || "").trim();
  const gr = P.greet(cand.name), url = link(p), pr = P.nameParts(cand.name).pron || "bạn", Pr = pr.charAt(0).toUpperCase() + pr.slice(1);
  const subject = "Cảm ơn " + pr + " đã tham gia: " + title;
  const orgTxt = org && !/đ(à|a)o\s*t(ạ|a)o\s*kinh\s*doanh|ddtkd|đtkd/i.test(org) ? esc(org) : "Đào tạo Kinh doanh kênh GT";
  const row = (n, label, val) => '<tr><td width="46" valign="top" style="padding:8px 0">' + ico("b", n, 34) + '</td><td valign="middle" style="padding:8px 0 8px 10px"><div style="font-size:11.5px;font-weight:700;letter-spacing:.08em;color:' + BR.muted + '">' + label + '</div><div style="font-size:14.5px;font-weight:700;color:' + BR.ink + ';line-height:1.4;margin-top:2px">' + val + "</div></td></tr>";
  const chip = (n, big, small) => '<td width="33%" valign="top" align="center" style="padding:0 6px">' + ico("b", n, 42) + '<div style="font-size:15px;font-weight:800;color:' + BR.navy + ';margin-top:9px;line-height:1.3">' + big + '</div><div style="font-size:12px;color:' + BR.muted + ';margin-top:3px;line-height:1.4">' + small + "</div></td>";
  const html = '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#CFE8FC;font-family:' + FONT + ';color:' + BR.ink + '"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:26px 10px">' +
    '<table role="presentation" width="620" cellspacing="0" cellpadding="0" style="max-width:620px;width:100%;border-radius:22px;overflow:hidden;background:#fff;box-shadow:0 10px 34px rgba(0,86,195,.18)">' +
    // BANNER (ảnh do người dùng cung cấp)
    '<tr><td style="padding:0;line-height:0;font-size:0"><img src="https://kh.io.vn/kiemtra/th-banner.jpg" width="620" alt="Thư cảm ơn" style="display:block;width:100%;max-width:620px;height:auto;border:0"></td></tr>' +
    // BODY
    '<tr><td style="padding:26px 32px 8px"><p style="margin:0 0 14px;font-size:16px;font-weight:800;color:' + BR.navy + '">' + esc(gr) + '</p>' +
    '<p style="margin:0 0 18px;font-size:14.5px;line-height:1.75">Cảm ơn ' + esc(pr) + ' đã dành thời gian tham gia buổi đào tạo. Sự có mặt và những chia sẻ của ' + esc(pr) + ' là điều giúp chương trình thật sự có giá trị.</p>' +
    // chương trình
    '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:' + BR.soft + ';border-left:5px solid ' + BR.brand + ';border-radius:14px"><tr><td style="padding:16px 20px 10px"><div style="font-size:11.5px;font-weight:800;letter-spacing:.12em;color:' + BR.brand + '">CHƯƠNG TRÌNH</div><div style="font-size:18px;font-weight:800;color:' + BR.navy + ';line-height:1.4;margin:5px 0 8px">' + esc(title) + '</div>' +
    '<table role="presentation" width="100%" cellspacing="0" cellpadding="0">' + (date ? row(2, "NGÀY ĐÀO TẠO", esc(date)) : "") + row(3, "ĐƠN VỊ TỔ CHỨC", orgTxt) + '</table></td></tr></table>' +
    '<p style="margin:20px 0 6px;font-size:14.5px;line-height:1.75">Hy vọng buổi đào tạo đã mang đến cho ' + esc(pr) + ' những cách làm gần gũi, áp dụng được ngay tại điểm bán. Để các chương trình sau thiết thực hơn nữa, rất mong ' + esc(pr) + ' dành ít phút chia sẻ cảm nhận của mình.</p></td></tr>' +
    // CTA khảo sát
    '<tr><td style="padding:12px 32px 6px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#EAF5FF" style="background-color:#EAF5FF;background-image:linear-gradient(135deg,#F6FBFF 0%,' + BR.sky + ' 100%);border:1px solid #A9D6F8;border-radius:18px"><tr><td align="center" style="padding:26px 18px 28px"><div style="font-size:11.5px;font-weight:800;letter-spacing:.16em;color:' + BR.bright + '">KHẢO SÁT SAU ĐÀO TẠO</div><div style="font-size:22px;font-weight:800;color:' + BR.navy + ';line-height:1.3;margin:8px 0 10px">Ý kiến của ' + esc(pr) + ' giúp chúng tôi làm tốt hơn</div><div style="width:64px;height:5px;line-height:5px;font-size:0;background:' + BR.gold + ';border-radius:3px;margin:0 auto 20px">&nbsp;</div>' +
    '<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr>' + chip(4, "Khoảng 3 phút", "Chỉ vài câu ngắn") + chip(5, "Dễ trả lời", "Chọn và gõ vài dòng") + chip(6, "Cải tiến thật", "Dùng cho buổi sau") + '</tr></table>' +
    '<div style="height:24px;line-height:24px">&nbsp;</div><a href="' + esc(url) + '" style="display:inline-block;background-color:#0A6BE0;background-image:linear-gradient(90deg,#0056C3,#2896FD);color:#fff;text-decoration:none;font-weight:800;font-size:16px;padding:15px 38px;border-radius:999px;box-shadow:0 6px 16px rgba(0,86,195,.35)">Làm khảo sát ngay &nbsp;<span style="color:' + BR.gold + '">&rarr;</span></a>' +
    '<div style="font-size:12px;color:' + BR.muted + ';margin-top:16px;line-height:1.6">Nhập mã nhân viên của ' + esc(pr) + ' để bắt đầu.<br>Nếu nút không bấm được, hãy chép đường dẫn: <span style="color:' + BR.navy + ';word-break:break-all;text-decoration:underline">' + esc(url) + '</span></div></td></tr></table></td></tr>' +
    // KẾT + CHÂN TRANG (ảnh nền do người dùng cung cấp)
    '<tr><td style="padding:18px 32px 14px"><p style="margin:0;font-size:14.5px;line-height:1.75">Chân thành cảm ơn ' + esc(pr) + ' và hẹn gặp lại ở những buổi đào tạo tiếp theo.</p></td></tr>' +
    '<tr><td bgcolor="#FFFFFF" background="https://kh.io.vn/kiemtra/th-footer.jpg" height="207" valign="top" style="background-color:#FFFFFF;background-image:url(https://kh.io.vn/kiemtra/th-footer.jpg);background-size:cover;background-position:center bottom;background-repeat:no-repeat;height:207px;padding:6px 32px 0">' +
    '<table role="presentation" cellspacing="0" cellpadding="0"><tr><td style="width:5px;background:' + BR.brand + ';border-radius:3px">&nbsp;</td><td style="padding-left:12px"><div style="font-size:14px;font-weight:800;color:' + BR.navy + ';letter-spacing:.03em">ĐÀO TẠO KINH DOANH – KÊNH GT</div></td></tr></table>' +
    '<div style="margin-top:14px;font-size:11.5px;line-height:1.6;color:' + BR.muted + ';max-width:430px">Email được gửi tự động từ hệ thống đào tạo. ' + Pr + ' vui lòng không phản hồi (Reply) email này.</div></td></tr>' +
    '</table></td></tr></table></body></html>';
  const text = gr + "\nCảm ơn " + pr + " đã tham gia chương trình \"" + title + "\"" + (date ? " ngày " + date : "") + ", do " + orgTxt.replace(/&amp;/g, "&") + " tổ chức.\nVui lòng dành khoảng 3 phút làm khảo sát sau đào tạo (nhập mã nhân viên để bắt đầu): " + url + "\n\nĐÀO TẠO KINH DOANH – KÊNH GT\nEmail được gửi tự động từ hệ thống đào tạo. Vui lòng không phản hồi (Reply) email này.";
  return { subject, html, text };
}

module.exports = { recipients, render, sentLog, markSent, link };
