// Thư THÔNG BÁO loại khỏi danh sách chương trình đào tạo (kèm lý do do quản trị viên nhập).
const P = require("./programs");
const FONT = "'Be Vietnam Pro','Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif";
const C = { navy: "#0056C3", soft: "#EAF5FF", line: "#BFE0FB", ink: "#17325E", muted: "#5B7597", gold: "#FDBE06" };
const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/\n/g, "<br>");
const dateVN = (ms) => { const d = new Date(ms + 7 * 3600e3), q = (n) => String(n).padStart(2, "0"); return q(d.getUTCDate()) + "/" + q(d.getUTCMonth() + 1) + "/" + d.getUTCFullYear(); };

function render(p, cand, reason) {
  const title = p.title || "Chương trình đào tạo", date = p.startAt ? dateVN(p.startAt) : "";
  const org = "Đào tạo Kinh doanh – Kênh GT";
  const np = P.nameParts(cand.name), pr = np.pron || "bạn", given = String(cand.name || "").trim().split(/\s+/).pop() || "";
  const gr = "Chào " + pr + (given ? " " + given : "") + ",";
  const Pr = pr.charAt(0).toUpperCase() + pr.slice(1);
  const why = String(reason || "").trim() || "(chưa nhập lý do)";
  const subject = "Thông báo: " + pr + " đã bị loại khỏi danh sách tham gia " + title;
  const row = (l, v, last) => '<tr><td style="padding:9px 0;' + (last ? "" : "border-bottom:1px solid " + C.line + ";") + 'font-size:12px;font-weight:700;letter-spacing:.06em;color:' + C.muted + ';width:130px" valign="top">' + l + '</td><td style="padding:9px 0;' + (last ? "" : "border-bottom:1px solid " + C.line + ";") + 'font-size:14.5px;font-weight:700;color:' + C.ink + '" valign="top">' + v + '</td></tr>';
  const html = '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#CFE8FC;font-family:' + FONT + ';color:' + C.ink + '"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#CFE8FC"><tr><td align="center" style="padding:24px 12px">' +
    '<table role="presentation" width="620" cellspacing="0" cellpadding="0" style="max-width:620px;width:100%;border-radius:22px;overflow:hidden;background:#fff">' +
    '<tr><td style="padding:0;line-height:0;font-size:0"><img src="https://kh.io.vn/kiemtra/ex-banner.jpg" width="620" alt="Thông báo cập nhật danh sách tham gia chương trình" style="display:block;width:100%;max-width:620px;height:auto;border:0"></td></tr>' +
    '<tr><td style="padding:26px 32px 8px"><p style="margin:0 0 14px;font-size:16px;font-weight:800;color:' + C.navy + '">' + esc(gr) + '</p>' +
    '<p style="margin:0 0 18px;font-size:14.5px;line-height:1.75">' + esc(org) + ' xin thông báo: ' + esc(pr) + ' đã bị loại khỏi danh sách tham gia chương trình đào tạo</p>' +
    '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:' + C.soft + ';border-left:5px solid ' + C.navy + ';border-radius:14px"><tr><td style="padding:14px 20px"><div style="font-size:12px;font-weight:800;letter-spacing:.1em;color:' + C.navy + ';padding-bottom:4px">THÔNG TIN CHƯƠNG TRÌNH</div><table role="presentation" width="100%" cellspacing="0" cellpadding="0">' +
    row("CHƯƠNG TRÌNH", esc(title)) + (date ? row("NGÀY TỔ CHỨC", esc(date)) : "") + row("LÝ DO", '<span style="font-weight:600">' + esc(why) + '</span>', true) + '</table></td></tr></table>' +
    '<p style="margin:20px 0 8px;font-size:14.5px;line-height:1.75">Đào tạo Kinh doanh trân trọng cảm ơn ' + esc(Pr) + ' đã quan tâm, đồng hành và tích cực tham gia các chương trình đào tạo. Tinh thần học hỏi và chủ động phát triển năng lực của ' + esc(Pr) + ' luôn được ghi nhận và trân trọng.</p>' +
    '<p style="margin:0 0 14px;font-size:14.5px;line-height:1.75">Nếu có thắc mắc, ' + esc(Pr) + ' vui lòng liên hệ ' + esc(org) + ' để được hỗ trợ.</p></td></tr>' +
    '<tr><td bgcolor="#FFFFFF" background="https://kh.io.vn/kiemtra/th-footer.jpg" height="207" valign="top" style="background-color:#FFFFFF;background-image:url(https://kh.io.vn/kiemtra/th-footer.jpg);background-size:cover;background-position:center bottom;background-repeat:no-repeat;padding:6px 32px 24px">' +
    '<div style="font-size:14.5px;font-weight:800;color:' + C.navy + '">Trân trọng,</div>' +
    '<table role="presentation" cellspacing="0" cellpadding="0" style="margin-top:8px"><tr><td style="width:5px;background:' + C.navy + ';border-radius:3px">&nbsp;</td><td style="padding-left:12px"><div style="font-size:14px;font-weight:800;color:' + C.navy + ';letter-spacing:.03em">ĐÀO TẠO KINH DOANH – KÊNH GT</div></td></tr></table>' +
    '<div style="margin-top:14px;font-size:11.5px;line-height:1.6;color:' + C.muted + ';max-width:430px">* Email được gửi tự động từ hệ thống đào tạo. Anh/Chị có thể trả lời trực tiếp email này nếu cần hỗ trợ.</div></td></tr>' +
    '</table></td></tr></table></body></html>';
  const text = gr + "\n" + org + " xin thông báo: " + pr + " đã bị loại khỏi danh sách tham gia chương trình đào tạo\n\nTHÔNG TIN CHƯƠNG TRÌNH\n- Chương trình: " + title + (date ? "\n- Ngày tổ chức: " + date : "") + "\n- Lý do: " + why + "\n\nĐào tạo Kinh doanh trân trọng cảm ơn " + Pr + " đã quan tâm, đồng hành và tích cực tham gia các chương trình đào tạo. Tinh thần học hỏi và chủ động phát triển năng lực của " + Pr + " luôn được ghi nhận và trân trọng.\nNếu có thắc mắc, " + Pr + " vui lòng liên hệ " + org + " để được hỗ trợ.\n\nTrân trọng,\nĐÀO TẠO KINH DOANH – KÊNH GT";
  return { subject, html, text };
}
module.exports = { render };
