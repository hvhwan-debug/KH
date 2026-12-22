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
// scope: "taken" (mặc định) = đã đăng ký VÀ đã làm bài kiểm tra (chương trình không có bài kiểm tra: đã đăng ký);
//        "registered" = toàn bộ người đã đăng ký; "all" = toàn bộ người trong danh sách của chương trình (được mời + đã đăng ký).
const SCOPES = ["taken", "registered", "all"];
function inScope(p, r, scope) { return scope === "all" ? true : scope === "registered" ? r.registered : r.registered && (p.examId ? r.taken : true); }
async function recipients(p, scope) {
  scope = SCOPES.indexOf(scope) >= 0 ? scope : "taken";
  const data = await TR.collect(p, { keepTest: true }), log = await sentLog(p.id);
  const out = data.rows.filter((r) => inScope(p, r, scope)).map((r) => ({ code: r.code, name: r.name, email: r.email || "", sentAt: (log.sent[r.code] || {}).at || 0, registered: !!r.registered, taken: !!r.taken }));
  const cands = await quiz.getCandidates(), mail = new Map(cands.map((c) => [up(c.code), c.email || ""]));
  out.forEach((x) => { x.email = mail.get(x.code) || x.email; });
  return out.sort((a, b) => String(a.name).localeCompare(String(b.name), "vi"));
}

function link(p, cand) { const code = TR.surveyCode(p), w = cand && cand.code ? require("./survey").whoToken(code, cand.code) : ""; return (cfg().appUrl || "") + "/kiemtra/ks=" + code + (w ? "?w=" + w : ""); } // link riêng từng người: nhận diện người làm khảo sát

const ICB = "https://kh.io.vn/kiemtra/th-ic";
const ico = (tag, n, sz) => '<img src="' + ICB + tag + n + '.png" width="' + sz + '" height="' + sz + '" alt="" style="display:block;border:0;margin:0 auto">';
function render(p, cand) {
  const title = p.title || "Chương trình đào tạo", date = p.startAt ? dateVN(p.startAt) : "", org = String(p.org || "").trim();
  const np = P.nameParts(cand.name), pr = np.pron || "bạn", Pr = pr.charAt(0).toUpperCase() + pr.slice(1), given = String(cand.name || "").trim().split(/\s+/).pop() || "";
  const url = link(p, cand), orgPlain = org && !/đ(à|a)o\s*t(ạ|a)o\s*kinh\s*doanh|ddtkd|đtkd/i.test(org) ? org : "Đào tạo Kinh doanh – Kênh GT";
  const gr = "Chào " + pr + (given ? " " + given : "") + ",";
  const subject = "Cảm ơn " + pr + " đã tham gia: " + title;
  const info = (n, label, val) => '<tr><td width="46" valign="top" style="padding:9px 0">' + ico("b", n, 34) + '</td><td valign="middle" style="padding:9px 0 9px 10px"><div style="font-size:11.5px;font-weight:700;letter-spacing:.08em;color:' + BR.muted + '">' + label + '</div><div style="font-size:14.5px;font-weight:700;color:' + BR.ink + ';line-height:1.45;margin-top:2px">' + val + "</div></td></tr>";
  const pt = (n, label, desc, first) => '<td width="33%" valign="top" align="center" style="padding:4px 8px;' + (first ? "" : "border-left:1px solid #A9D6F8;") + '">' + ico("b", n, 42) + '<div style="font-size:15px;font-weight:800;color:' + BR.navy + ';margin-top:9px;line-height:1.3">' + label + '</div><div style="font-size:12.5px;color:' + BR.ink + ';margin-top:4px;line-height:1.5">' + desc + "</div></td>";
  const html = '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#CFE8FC;font-family:' + FONT + ';color:' + BR.ink + '"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:26px 10px">' +
    '<table role="presentation" width="620" cellspacing="0" cellpadding="0" style="max-width:620px;width:100%;border-radius:22px;overflow:hidden;background:#fff;box-shadow:0 10px 34px rgba(0,86,195,.18)">' +
    // BANNER "Thư Cảm Ơn" (ảnh do người dùng cung cấp)
    '<tr><td style="padding:0;line-height:0;font-size:0"><img src="https://kh.io.vn/kiemtra/th-banner.jpg" width="620" alt="Thư cảm ơn" style="display:block;width:100%;max-width:620px;height:auto;border:0"></td></tr>' +
    // LỜI CHÀO + THÔNG TIN CHƯƠNG TRÌNH
    '<tr><td style="padding:26px 32px 8px"><p style="margin:0 0 14px;font-size:16px;font-weight:800;color:' + BR.navy + '">' + esc(gr) + '</p>' +
    '<p style="margin:0 0 18px;font-size:14.5px;line-height:1.75">Cảm ơn ' + esc(pr) + ' đã dành thời gian tham gia chương trình đào tạo do <b>' + esc(orgPlain) + '</b> tổ chức.</p>' +
    '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:' + BR.soft + ';border-left:5px solid ' + BR.brand + ';border-radius:14px"><tr><td style="padding:16px 20px 8px"><div style="font-size:12px;font-weight:800;letter-spacing:.12em;color:' + BR.brand + ';margin-bottom:4px">THÔNG TIN CHƯƠNG TRÌNH</div>' +
    '<table role="presentation" width="100%" cellspacing="0" cellpadding="0">' + info(7, "TÊN CHƯƠNG TRÌNH", esc(title)) + (date ? info(2, "NGÀY TỔ CHỨC", esc(date)) : "") + info(3, "ĐƠN VỊ TỔ CHỨC", esc(orgPlain)) + '</table></td></tr></table>' +
    '<p style="margin:20px 0 10px;font-size:14.5px;line-height:1.75;font-weight:700;color:' + BR.navy + '">Một buổi học chỉ thực sự có ý nghĩa khi những điều được tiếp thu trở thành hành động trong công việc.</p>' +
    '<p style="margin:0 0 6px;font-size:14.5px;line-height:1.75">Hy vọng ' + esc(pr) + ' sẽ vận dụng những kiến thức đã học vào thực tế, từng bước cải thiện kỹ năng và tạo ra những kết quả tích cực hơn tại điểm bán.</p></td></tr>' +
    // KHẢO SÁT SAU ĐÀO TẠO
    '<tr><td style="padding:14px 32px 6px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#EAF5FF" style="background-color:#EAF5FF;background-image:linear-gradient(135deg,#F6FBFF 0%,' + BR.sky + ' 100%);border:1px solid #A9D6F8;border-radius:18px"><tr><td align="center" style="padding:26px 22px 28px"><div style="font-size:12px;font-weight:800;letter-spacing:.16em;color:' + BR.bright + '">KHẢO SÁT SAU ĐÀO TẠO</div><div style="font-size:21px;font-weight:800;color:' + BR.navy + ';line-height:1.35;margin:8px 0 10px">Mỗi ý kiến của ' + esc(pr) + ' là một cơ hội để chúng tôi làm tốt hơn!</div><div style="width:64px;height:5px;line-height:5px;font-size:0;background:' + BR.gold + ';border-radius:3px;margin:0 auto 16px">&nbsp;</div>' +
    '<p style="margin:0 0 16px;font-size:14px;line-height:1.6;text-align:center">Chỉ với khoảng <b>3 phút</b>, ' + esc(pr) + ' có thể giúp Đào tạo Kinh doanh:</p>' +
    '<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr>' + pt(8, "Lắng nghe", "Ghi nhận cảm nhận về nội dung và giảng viên.", true) + pt(9, "Hoàn thiện", "Nhận diện những điểm cần cải thiện trong công tác tổ chức.") + pt(6, "Phát triển", "Thiết kế các chương trình đào tạo thiết thực, sát với nhu cầu công việc hơn.") + '</tr></table>' +
    '<div style="height:22px;line-height:22px">&nbsp;</div><a href="' + esc(url) + '" style="display:inline-block;background-color:#0A6BE0;background-image:linear-gradient(90deg,#0056C3,#2896FD);color:#fff;text-decoration:none;font-weight:800;font-size:16px;letter-spacing:.02em;padding:15px 38px;border-radius:999px;box-shadow:0 6px 16px rgba(0,86,195,.35)">LÀM KHẢO SÁT NGAY &nbsp;<span style="color:' + BR.gold + '">&rarr;</span></a>' +
    '<div style="font-size:12.5px;color:' + BR.muted + ';margin-top:16px;line-height:1.65">Khảo sát ẩn danh.<br>Nếu nút khảo sát không hoạt động, ' + esc(pr) + ' có thể truy cập trực tiếp tại:<br><span style="color:' + BR.navy + ';word-break:break-all;text-decoration:underline">' + esc(url) + '</span></div></td></tr></table></td></tr>' +
    // KẾT + CHÂN TRANG
    '<tr><td style="padding:18px 32px 14px"><p style="margin:0;font-size:14.5px;line-height:1.75">Một lần nữa, cảm ơn ' + esc(pr) + ' đã đồng hành! Hẹn gặp lại trong những chương trình đào tạo tiếp theo với nhiều kiến thức mới và trải nghiệm thiết thực hơn.</p></td></tr>' +
    '<tr><td bgcolor="#FFFFFF" background="https://kh.io.vn/kiemtra/th-footer.jpg" height="207" valign="top" style="background-color:#FFFFFF;background-image:url(https://kh.io.vn/kiemtra/th-footer.jpg);background-size:cover;background-position:center bottom;background-repeat:no-repeat;height:207px;padding:6px 32px 0">' +
    '<table role="presentation" cellspacing="0" cellpadding="0"><tr><td style="width:5px;background:' + BR.brand + ';border-radius:3px">&nbsp;</td><td style="padding-left:12px"><div style="font-size:14px;font-weight:800;color:' + BR.navy + ';letter-spacing:.03em">ĐÀO TẠO KINH DOANH – KÊNH GT</div></td></tr></table>' +
    '<div style="margin-top:14px;font-size:11.5px;line-height:1.6;color:' + BR.muted + ';max-width:430px">Email được gửi tự động từ hệ thống đào tạo. Vui lòng không phản hồi (Reply) email này.</div></td></tr>' +
    '</table></td></tr></table></body></html>';
  const text = gr + "\nCảm ơn " + pr + " đã dành thời gian tham gia chương trình đào tạo do " + orgPlain + " tổ chức.\n\nTHÔNG TIN CHƯƠNG TRÌNH\n- Tên chương trình: " + title + (date ? "\n- Ngày tổ chức: " + date : "") + "\n- Đơn vị tổ chức: " + orgPlain +
    "\n\nMột buổi học chỉ thực sự có ý nghĩa khi những điều được tiếp thu trở thành hành động trong công việc.\nHy vọng " + pr + " sẽ vận dụng những kiến thức đã học vào thực tế, từng bước cải thiện kỹ năng và tạo ra những kết quả tích cực hơn tại điểm bán.\n\nKHẢO SÁT SAU ĐÀO TẠO\nMỗi ý kiến của " + pr + " là một cơ hội để chúng tôi làm tốt hơn!\nChỉ với khoảng 3 phút, " + pr + " có thể giúp Đào tạo Kinh doanh:\n- Lắng nghe: Ghi nhận cảm nhận về nội dung và giảng viên.\n- Hoàn thiện: Nhận diện những điểm cần cải thiện trong công tác tổ chức.\n- Phát triển: Thiết kế các chương trình đào tạo thiết thực, sát với nhu cầu công việc hơn.\n\nLÀM KHẢO SÁT NGAY: " + url + "\nVui lòng nhập mã nhân viên để bắt đầu khảo sát.\n\nMột lần nữa, cảm ơn " + pr + " đã đồng hành! Hẹn gặp lại trong những chương trình đào tạo tiếp theo với nhiều kiến thức mới và trải nghiệm thiết thực hơn.\n\nĐÀO TẠO KINH DOANH – KÊNH GT\nEmail được gửi tự động từ hệ thống đào tạo. Vui lòng không phản hồi (Reply) email này.";
  return { subject, html, text };
}

module.exports = { recipients, render, sentLog, markSent, link, SCOPES };
