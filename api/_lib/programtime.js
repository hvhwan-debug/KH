// Báo cho nhân viên ĐÃ ĐĂNG KÝ khi quản trị viên đổi thời gian của chương trình (giờ bắt đầu / kết thúc).
// Chỉ gửi khi chương trình đã có giờ cũ và giờ mới khác giờ cũ; người đã huỷ hoặc bị loại khỏi chương trình không nhận.
const { cfg } = require("./config");
const BR = { navy: "#0056C3", soft: "#EAF5FF", ink: "#17325E", muted: "#5B7597", gold: "#FDBE06", warn: "#B45309", warnBg: "#FFF4DC" };
const FONT = "'Be Vietnam Pro','Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif";
const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const plain = (w) => String(w || "").split("|").map((x) => x.trim()).filter(Boolean).join(" · ");

function changed(old, nw) { return !!(old && old.startAt && nw && nw.startAt && (old.startAt !== nw.startAt || (old.endAt || 0) !== (nw.endAt || 0))); }

function render(p, oldWhen, cand) {
  let H = ""; try { H = require("./honorific").honorific(cand.name, true) || ""; } catch (e) { H = ""; }
  const AC = H || "Anh/Chị", name = String(cand.name || "").trim(), title = p.title || "Chương trình đào tạo";
  const subject = "Điều chỉnh thời gian tổ chức chương trình: " + title;
  const gr = "Kính gửi " + AC + (name ? " " + name : "") + ",";
  const P1a = "Do một số nguyên nhân khách quan, Đào tạo Kinh doanh xin thông báo điều chỉnh thời gian tổ chức chương trình đào tạo.", P1b = "";
  const P2 = "Thời gian tổ chức mới sẽ được cập nhật và gửi tới " + AC + " thông qua Thư mời đào tạo trong thời gian tới.";
  const P3 = AC + " vui lòng theo dõi thông tin và cập nhật lịch mới để chủ động sắp xếp công việc, tham gia chương trình đầy đủ.";
  const P4 = "Đào tạo Kinh doanh rất mong nhận được sự thông cảm và phối hợp từ " + AC + ".";
  const base = (cfg().appUrl || "https://kh.io.vn").replace(/\/+$/, "");
  const od = plain(oldWhen), where = plain(p.where);
  const row = (l, v) => '<tr><td style="padding:6px 0;font-size:12px;font-weight:700;letter-spacing:.08em;color:' + BR.muted + ';width:130px;vertical-align:top">' + l + '</td><td style="padding:6px 0;font-size:15px;font-weight:700;color:' + BR.ink + ';line-height:1.5">' + v + '</td></tr>';
  const PG = require("./programs");
  const pp = (t) => '<p style="margin:0 0 14px;font-size:14.5px;line-height:1.75">' + t + "</p>";
  const html = '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#CFE8FC;font-family:' + FONT + ';color:' + BR.ink + '"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:26px 10px">' +
    '<table role="presentation" width="560" cellspacing="0" cellpadding="0" style="max-width:560px;width:100%;border-radius:20px;overflow:hidden;background:#fff;box-shadow:0 10px 34px rgba(0,86,195,.18)">' +
    '<tr><td style="padding:0;line-height:0;font-size:0"><img src="' + base + '/kiemtra/pt-banner.jpg" width="560" alt="Điều chỉnh thời gian tổ chức chương trình" style="display:block;width:100%;max-width:560px;height:auto;border:0"></td></tr>' +
    '<tr><td style="padding:26px 32px 8px"><p style="margin:0 0 14px;font-size:16px;font-weight:800;color:' + BR.navy + '">' + esc(gr) + '</p>' +
    pp(esc(P1a)) + '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:' + BR.soft + ';border-left:5px solid ' + BR.navy + ';border-radius:12px;margin:2px 0 16px"><tr><td style="padding:10px 18px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0">' + row("CHƯƠNG TRÌNH", '<b>' + esc(title) + '</b>') + (od ? row("THỜI GIAN CŨ", '<span style="color:' + BR.muted + ';text-decoration:line-through;font-weight:600">' + esc(od) + '</span>') : "") + row("THỜI GIAN MỚI", '<span style="color:' + BR.warn + '">Sẽ được thông báo sau</span>') + (where ? row("HÌNH THỨC / ĐỊA ĐIỂM", esc(where)) : "") + '</table></td></tr></table>' + pp(esc(P2)) + pp(esc(P3)) + pp(esc(P4)) + '</td></tr>' +
    '<tr><td style="padding:0 32px 6px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:' + BR.soft + ';border-radius:12px"><tr><td style="padding:14px 18px;font-size:14px;line-height:1.8;color:' + BR.ink + '">Mọi thắc mắc, vui lòng liên hệ <b style="color:' + BR.navy + '">Đào tạo Kinh doanh – Kênh GT</b><br>Email: <a href="mailto:' + esc(PG.EMAIL_DEFAULT) + '" style="color:' + BR.navy + ';font-weight:700;text-decoration:none">' + esc(PG.EMAIL_DEFAULT) + '</a> &nbsp;|&nbsp; Zalo: <a href="' + esc(PG.ZALO_URL_DEFAULT) + '" style="color:' + BR.navy + ';font-weight:700;text-decoration:none">' + esc(PG.ZALO_DEFAULT) + '</a></td></tr></table></td></tr>' +
    '<tr><td style="padding:6px 32px 24px"><p style="margin:0 0 12px;font-size:14.5px;line-height:1.6">Trân trọng,</p><table role="presentation" cellspacing="0" cellpadding="0"><tr><td style="width:5px;background:' + BR.navy + ';border-radius:3px">&nbsp;</td><td style="padding-left:12px"><div style="font-size:14px;font-weight:800;color:' + BR.navy + ';letter-spacing:.03em">ĐÀO TẠO KINH DOANH – KÊNH GT</div></td></tr></table><div style="margin-top:12px;font-size:11.5px;line-height:1.6;color:' + BR.muted + '">Email được gửi tự động từ hệ thống đào tạo. Anh/Chị có thể trả lời trực tiếp email này nếu cần hỗ trợ.</div></td></tr>' +
    '</table></td></tr></table></body></html>';
  const text = gr + "\n" + P1a + "\n- Chương trình: " + title + (od ? "\n- Thời gian cũ: " + od : "") + "\n- Thời gian mới: sẽ được thông báo sau" + (where ? "\n- Hình thức / địa điểm: " + where : "") + "\n\n" + P2 + "\n" + P3 + "\n" + P4 + "\n\nMọi thắc mắc, vui lòng liên hệ Đào tạo Kinh doanh – Kênh GT · Email: " + PG.EMAIL_DEFAULT + " · Zalo: " + PG.ZALO_DEFAULT + "\n\nTrân trọng,\nĐÀO TẠO KINH DOANH – KÊNH GT\nEmail được gửi tự động từ hệ thống đào tạo. Anh/Chị có thể trả lời trực tiếp email này nếu cần hỗ trợ.";
  return { subject, html, text };
}

const regKeyOf = (id) => "kt/program/" + id + ".json";
async function sendAll(p, oldWhen) {
  const PG = require("./programs"), M = require("./mail"), canMail = require("./config").mailConfigured();
  const R = await PG.regs(p.id), out = { sent: 0, failed: 0, total: 0 };
  const people = Object.keys(R.regs).map((k) => Object.assign({ code: k }, R.regs[k])).filter((x) => !PG.isExcluded(p, x));
  out.total = people.length;
  for (const x of people) {
    if (!x.email || !canMail) { out.failed++; continue; }
    try { const m = render(p, oldWhen, x); const ok = await M.send({ fromName: M.KT_NAME, to: x.email, subject: m.subject, html: m.html, text: m.text }); if (ok === false) out.failed++; else out.sent++; } catch (e) { out.failed++; }
  }
  return out;
}
// Cập nhật lịch Google + gửi thư cho người đang đăng ký khi đổi giờ. Nếu trước đó đã báo hoãn (chưa có giờ mới) thì chỉ cập nhật lịch và gỡ dấu "đã báo hoãn",
// KHÔNG gửi thêm thư báo thay đổi (người đăng ký sẽ nhận Thư mời đào tạo với giờ mới). Không bao giờ làm hỏng việc lưu chương trình.
async function notifyChange(old, p) {
  const out = { changed: false, sent: 0, failed: 0, total: 0, calendar: false, afterPostpone: false };
  try {
    if (!changed(old, p)) return out;
    out.changed = true;
    try { if (p.gcalEventId || old.gcalEventId) { const g = require("./gcal"); if (await g.ready()) { await g.patchTime(p.gcalEventId || old.gcalEventId, p.startAt, p.endAt); out.calendar = true; } } } catch (e) { /* lịch lỗi không chặn việc báo thư */ }
    const store = require("./store"), cur = (await store.get(regKeyOf(p.id))) || {};
    if (cur.postponed) {
      out.afterPostpone = true;
      await store.update(regKeyOf(p.id), (c) => { const d = c || {}; d.postponedLast = Object.assign({}, d.postponed, { resolvedAt: Date.now() }); delete d.postponed; return d; });
      return out;
    }
    Object.assign(out, await sendAll(p, old.when));
  } catch (e) { /* bỏ qua */ }
  return out;
}
// Nút "Hoãn chương trình, chưa có giờ mới": gửi thư báo ngay cho người đang đăng ký (thời gian cũ gạch ngang, thời gian mới: sẽ thông báo sau) và ghi lại.
async function postpone(p, by) {
  const r = await sendAll(p, p.when);
  const store = require("./store");
  await store.update(regKeyOf(p.id), (c) => { const d = c || {}; d.postponed = { at: Date.now(), by: String(by || ""), when: p.when || "", sent: r.sent, failed: r.failed, total: r.total }; return d; });
  return r;
}
module.exports = { changed, render, notifyChange, postpone };
