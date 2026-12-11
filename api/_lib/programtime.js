// Báo cho nhân viên ĐÃ ĐĂNG KÝ khi quản trị viên đổi thời gian của chương trình (giờ bắt đầu / kết thúc).
// Chỉ gửi khi chương trình đã có giờ cũ và giờ mới khác giờ cũ; người đã huỷ hoặc bị loại khỏi chương trình không nhận.
const { cfg } = require("./config");
const BR = { navy: "#0056C3", soft: "#EAF5FF", ink: "#17325E", muted: "#5B7597", gold: "#FDBE06", warn: "#B45309", warnBg: "#FFF4DC" };
const FONT = "'Be Vietnam Pro','Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif";
const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const plain = (w) => String(w || "").split("|").map((x) => x.trim()).filter(Boolean).join(" · ");

function changed(old, nw) { return !!(old && old.startAt && nw && nw.startAt && (old.startAt !== nw.startAt || (old.endAt || 0) !== (nw.endAt || 0))); }

function render(p, oldWhen, cand) {
  const PG = require("./programs");
  let H = ""; try { H = require("./honorific").honorific(cand.name, true) || ""; } catch (e) { H = ""; }
  const AC = H || "Anh/Chị", name = String(cand.name || "").trim();
  const base = (cfg().appUrl || "https://kh.io.vn").replace(/\/+$/, "");
  const nw = plain(p.when), od = plain(oldWhen), where = plain(p.where), title = p.title || "Chương trình đào tạo";
  const subject = "Thay đổi thời gian chương trình: " + title;
  const gr = "Kính gửi " + AC + " " + name + ",";
  const l1 = "Chương trình đào tạo mà " + AC + " đã đăng ký có thay đổi về thời gian tổ chức. " + AC + " vui lòng ghi nhận thời gian mới dưới đây.";
  const sign = "Chân thành xin lỗi " + AC + " về sự thay đổi này và cảm ơn " + AC + " đã thông cảm.";
  const row = (l, v, strong) => '<tr><td style="padding:6px 0;font-size:12px;font-weight:700;letter-spacing:.08em;color:' + BR.muted + ';width:120px;vertical-align:top">' + l + '</td><td style="padding:6px 0;font-size:15px;font-weight:700;color:' + BR.ink + ';line-height:1.5">' + v + "</td></tr>";
  const html = '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#CFE8FC;font-family:' + FONT + ';color:' + BR.ink + '"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:26px 10px">' +
    '<table role="presentation" width="560" cellspacing="0" cellpadding="0" style="max-width:560px;width:100%;border-radius:20px;overflow:hidden;background:#fff;box-shadow:0 10px 34px rgba(0,86,195,.18)">' +
    '<tr><td bgcolor="#0056C3" style="background-color:#0056C3;background-image:linear-gradient(135deg,#0056C3,#2896FD);padding:28px 32px 24px"><div style="font-size:12px;font-weight:800;letter-spacing:.16em;color:#CFE8FC">THÔNG BÁO</div><div style="font-size:23px;font-weight:800;color:#fff;line-height:1.3;margin-top:8px">Thay đổi thời gian chương trình</div><div style="width:56px;height:5px;line-height:5px;font-size:0;background:' + BR.gold + ';border-radius:3px;margin-top:14px">&nbsp;</div></td></tr>' +
    '<tr><td style="padding:26px 32px 8px"><p style="margin:0 0 14px;font-size:16px;font-weight:800;color:' + BR.navy + '">' + esc(gr) + '</p><p style="margin:0 0 16px;font-size:14.5px;line-height:1.75">' + esc(l1) + '</p>' +
    '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:' + BR.soft + ';border-left:5px solid ' + BR.navy + ';border-radius:12px"><tr><td style="padding:10px 18px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0">' +
    row("CHƯƠNG TRÌNH", esc(title)) + (od ? row("THỜI GIAN CŨ", '<span style="color:' + BR.muted + ';text-decoration:line-through;font-weight:600">' + esc(od) + "</span>") : "") + row("THỜI GIAN MỚI", '<span style="color:' + BR.navy + '">' + esc(nw) + "</span>") + (where ? row("HÌNH THỨC / ĐỊA ĐIỂM", esc(where)) : "") + '</table></td></tr></table>' +
    '<p style="margin:16px 0 0;font-size:14.5px;line-height:1.75">' + esc(sign) + '</p></td></tr>' +
    '<tr><td style="padding:14px 32px 6px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:' + BR.soft + ';border-radius:12px"><tr><td style="padding:14px 18px;font-size:14px;line-height:1.8;color:' + BR.ink + '">Mọi thắc mắc, vui lòng liên hệ <b style="color:' + BR.navy + '">Đào tạo Kinh doanh – Kênh GT</b><br>Email: <a href="mailto:' + esc(PG.EMAIL_DEFAULT) + '" style="color:' + BR.navy + ';font-weight:700;text-decoration:none">' + esc(PG.EMAIL_DEFAULT) + '</a> &nbsp;|&nbsp; Zalo: <a href="' + esc(PG.ZALO_URL_DEFAULT) + '" style="color:' + BR.navy + ';font-weight:700;text-decoration:none">' + esc(PG.ZALO_DEFAULT) + '</a></td></tr></table></td></tr>' +
    '<tr><td style="padding:18px 32px 24px"><p style="margin:0 0 12px;font-size:14.5px;line-height:1.6">Trân trọng,</p><table role="presentation" cellspacing="0" cellpadding="0"><tr><td style="width:5px;background:' + BR.navy + ';border-radius:3px">&nbsp;</td><td style="padding-left:12px"><div style="font-size:14px;font-weight:800;color:' + BR.navy + ';letter-spacing:.03em">ĐÀO TẠO KINH DOANH – KÊNH GT</div></td></tr></table><div style="margin-top:12px;font-size:11.5px;line-height:1.6;color:' + BR.muted + '">Email được gửi tự động từ hệ thống đào tạo. Vui lòng không phản hồi (Reply) email này.</div></td></tr>' +
    '</table></td></tr></table></body></html>';
  const text = gr + "\n" + l1 + "\n\nChương trình: " + title + (od ? "\nThời gian cũ: " + od : "") + "\nThời gian mới: " + nw + (where ? "\nHình thức / địa điểm: " + where : "") + "\n\n" + sign + "\n\nMọi thắc mắc, vui lòng liên hệ Đào tạo Kinh doanh – Kênh GT · Email: " + PG.EMAIL_DEFAULT + " · Zalo: " + PG.ZALO_DEFAULT + "\n\nTrân trọng,\nĐÀO TẠO KINH DOANH – KÊNH GT\nEmail được gửi tự động từ hệ thống đào tạo. Vui lòng không phản hồi (Reply) email này.";
  return { subject, html, text };
}

// Cập nhật lịch Google + gửi thư cho người đang đăng ký. Không bao giờ làm hỏng việc lưu chương trình.
async function notifyChange(old, p) {
  const out = { changed: false, sent: 0, failed: 0, total: 0, calendar: false };
  try {
    if (!changed(old, p)) return out;
    out.changed = true;
    const PG = require("./programs");
    try { if (p.gcalEventId || old.gcalEventId) { const g = require("./gcal"); if (await g.ready()) { await g.patchTime(p.gcalEventId || old.gcalEventId, p.startAt, p.endAt); out.calendar = true; } } } catch (e) { /* lịch lỗi không chặn việc báo thư */ }
    const R = await PG.regs(p.id), M = require("./mail"), canMail = require("./config").mailConfigured();
    const people = Object.keys(R.regs).map((k) => Object.assign({ code: k }, R.regs[k])).filter((x) => !PG.isExcluded(p, x));
    out.total = people.length;
    for (const x of people) {
      if (!x.email || !canMail) { out.failed++; continue; }
      try { const m = render(p, old.when, x); const ok = await M.send({ fromName: M.KT_NAME, to: x.email, subject: m.subject, html: m.html, text: m.text }); if (ok === false) out.failed++; else out.sent++; } catch (e) { out.failed++; }
    }
  } catch (e) { /* bỏ qua */ }
  return out;
}
module.exports = { changed, render, notifyChange };
