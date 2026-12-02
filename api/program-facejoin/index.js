// ĐĂNG KÝ CHƯƠNG TRÌNH ĐÀO TẠO BẰNG KHUÔN MẶT (trang /kiemtra/dangky-khuonmat.html?p=<mã chương trình>)
// Luồng:
//   1) op "scan": nhân viên quét mặt (màn quét chung FaceHUD). Nhận diện được -> kiểm tra thuộc đối tượng của chương trình ->
//      đăng ký luôn. Không thuộc đối tượng -> TỪ CHỐI.
//   2) Chưa có dữ liệu khuôn mặt (notFound): op "identity" nhập mã nhân viên + email (đúng như đăng nhập tay của hệ thống kiểm tra),
//      máy chủ trả thông tin xác nhận (họ tên, chức danh, quản lí...) và "phiếu đăng ký" 10 phút; người dùng bấm "đúng là tôi".
//   3) op "enrol": quét mặt lần nữa với phiếu -> lưu dữ liệu khuôn mặt vào thư viện nhận diện chung (dùng được cho đăng nhập khuôn mặt
//      ở bài kiểm tra / học liệu) -> đăng ký chương trình. Chặn: khuôn mặt đã gắn với mã khác; mã đã có khuôn mặt nhưng quét không khớp.
//   4) op "cancel": huỷ đăng ký bằng phiếu của lần quét vừa rồi.
//   GET ?p=<id>: thông tin chương trình (công khai, không lộ danh sách người đăng ký); GET: danh sách chương trình đang mở.
// Đăng ký xong, người đó tự được gán vào bài kiểm tra đi kèm chương trình (xem _lib/programs.js).
// Lớp bảo vệ như kt-facelogin: ảnh chụp trực tiếp + AI xác nhận, thử thách quay mặt, đúng một khuôn mặt, nhận diện 1-N ngưỡng chặt,
// giới hạn số lần thử theo IP, ghi nhật ký (không lưu ảnh). Tắt nhanh: FACE_LOGIN=off.
const _http = require("../_lib/http");
const { guardConfigured, requireAjax } = _http;
const reply = (ctx, status, body) => _http.reply(ctx, status, require("../_lib/profile").stripProfile(body));
const quiz = require("../_lib/quiz");
const P = require("../_lib/programs");
const session = require("../_lib/session");
const auditlog = require("../_lib/auditlog");
const device = require("../_lib/device");
const facecheck = require("../_lib/facecheck");
const facematch = require("../_lib/facematch");
const gallery = require("../_lib/facegallery");

const PASS_TTL = 10 * 60 * 1000;
const NOT_FOUND = "Chưa nhận diện được bạn bằng khuôn mặt.";
const STATE_TXT = { closed: "Chương trình đã đóng đăng ký.", expired: "Đã hết hạn đăng ký chương trình này.", full: "Chương trình đã đủ số lượng đăng ký." };
const notEligibleMsg = (p) => "Bạn không thuộc đối tượng được đăng ký chương trình này" + (p.target && p.target.length ? " (dành cho: " + P.targetText(p) + ")" : "") + ".";

async function log(req, who, ok, why, detail) {
  try {
    await auditlog.write({ area: "verify", role: "candidate", by: String(who && who.code || "").toLowerCase(), name: (who && who.name) || "", op: "faceProgramJoin", label: "Đăng ký chương trình bằng khuôn mặt",
      kind: ok ? "write" : "denied", status: ok ? 200 : 403, ok, details: { result: why, note: detail || "" }, ip: device.ipOf(req) });
  } catch (e) { /* không chặn luồng chính */ }
}

async function brief(p) {
  const R = await P.regs(p.id), left = p.capacity ? Math.max(0, p.capacity - Object.keys(R.regs).length) : null;
  return { id: p.id, title: p.title, desc: p.desc, when: p.when, where: p.where, contact: p.contact, speaker: p.speaker, deadline: p.deadline || 0, capacity: p.capacity || 0, left,
    target: P.targetText(p), state: P.stateOf(p, R, ""), _R: R };
}
const pub = (b) => { const o = Object.assign({}, b); delete o._R; return o; };
const maskEmail = (e) => { const m = String(e || "").match(/^(.{1,2})[^@]*(@.+)$/); return m ? m[1] + "***" + m[2] : ""; };

async function findCandidate(code, email) {
  const k = quiz.normCode(code), e = quiz.normEmail(email);
  if (!k || !e) return null;
  const c = (await quiz.getCandidates()).find((x) => quiz.normCode(x.code) === k && quiz.normEmail(x.email) === e);
  return c || (await quiz.findTestAccount(code, email));
}

// Các bước kiểm tra ảnh quét giống kt-facelogin. Trả { res } nếu bị từ chối, hoặc { me } (dấu vân khuôn mặt) nếu đạt.
async function checkScan(context, req, b, label) {
  const photo = typeof b.photo === "string" ? b.photo : "";
  if (!/^data:image\/jpe?g;base64,/i.test(photo) || photo.length > 350000) return { res: [400, { ok: false, error: "Cần quét khuôn mặt bằng máy ảnh." }] };
  const live = await facecheck.verify(photo, b.face, "", label);
  if (!live.allow) { quiz.noteFail(req); await log(req, null, false, "live", live.message); return { res: [403, { ok: false, error: live.message }] }; }
  const by = live.record && live.record.by, aiOk = by === "azure" || by === "groq";
  const fl = require("../_lib/facelive");
  if (fl.mode() !== "off") {
    const lv = await fl.verify(b.live, photo);
    if (!lv.ok) { quiz.noteFail(req); await log(req, null, false, "liveness:" + lv.code); return { res: [lv.unavailable ? 503 : 403, { ok: false, liveFailed: true, error: lv.message }] }; }
  } else if (!aiOk) {
    await log(req, null, false, "live:unverified");
    return { res: [503, { ok: false, unavailable: true, error: "Hệ thống chưa thể xác nhận ảnh chụp trực tiếp lúc này. Vui lòng thử lại sau." }] };
  }
  let me;
  try { me = await facematch.describe(photo); } catch (e) { return { res: [503, { ok: false, unavailable: true, error: "Hệ thống nhận diện khuôn mặt tạm thời không khả dụng. Vui lòng thử lại sau." }] }; }
  if (me.n === 0) { quiz.noteFail(req); await log(req, null, false, "noface"); return { res: [403, { ok: false, error: "Không thấy khuôn mặt trong ảnh. Hãy nhìn thẳng vào máy ảnh, đủ sáng rồi quét lại." }] }; }
  if (me.n > 1) { quiz.noteFail(req); await log(req, null, false, "multi"); return { res: [403, { ok: false, error: "Ảnh có nhiều hơn một người. Chỉ người đăng ký được có mặt trong ảnh." }] }; }
  return { me };
}

const mkPass = (kind, p, c) => session.sign({ k: kind, p: p.id, c: P.up(c.code), n: c.name || "", exp: Date.now() + PASS_TTL });
const readPass = (kind, token, p) => { const t = session.verify(String(token || "").slice(0, 1200)); return t && t.k === kind && t.p === p.id && t.c ? t : null; };

async function registerResult(req, context, p, c, via, extra) {
  const code = P.up(c.code);
  const r = await P.act(p.id, code, "join", { ua: ((req.headers && req.headers["user-agent"]) || ""), via, name: c.name || "", email: c.email || "" });
  if (r.error) return reply(context, r.status || 400, { ok: false, error: r.error });
  await log(req, c, true, (r.already ? "join:already" : "join:" + r.state) + ":" + via, p.title);
  const R = await P.regs(p.id);
  return reply(context, 200, Object.assign({ ok: true, state: r.state, already: !!r.already, name: c.name || "", code, regAt: (R.regs[code] || {}).at || 0, stateText: STATE_TXT[r.state] || "",
    pass: mkPass("pgfpass", p, c), program: pub(await brief(p)) }, extra || {}));
}

module.exports = async function (context, req) {
  try {
    if (guardConfigured(context)) return;
    if (!requireAjax(context, req)) return;

    if (req.method === "GET") {
      const id = String((req.query && req.query.p) || "").slice(0, 60);
      if (id) {
        const p = await P.get(id);
        if (!p) return reply(context, 404, { ok: false, error: "Chương trình này không còn tồn tại." });
        return reply(context, 200, { ok: true, program: pub(await brief(p)), face: process.env.FACE_LOGIN !== "off" });
      }
      const out = [];
      for (const p of await P.list()) { const b = await brief(p); if (b.state === "open") out.push(pub(b)); }
      return reply(context, 200, { ok: true, programs: out, face: process.env.FACE_LOGIN !== "off" });
    }
    if (req.method !== "POST") return reply(context, 405, { ok: false, error: "Phương thức không hợp lệ." });
    if (process.env.FACE_LOGIN === "off") return reply(context, 404, { ok: false, off: true, error: "Đăng ký bằng khuôn mặt đang tắt. Hãy dùng liên kết trong email mời." });

    const b = req.body || {}, op = String(b.op || "");
    const p = await P.get(String(b.p || "").slice(0, 60));
    if (!p) return reply(context, 404, { ok: false, error: "Chương trình này không còn tồn tại." });

    // ---- Huỷ đăng ký (phiếu của lần quét vừa rồi) ----
    if (op === "cancel") {
      const t = readPass("pgfpass", b.pass, p);
      if (!t) return reply(context, 403, { ok: false, expired: true, error: "Phiên quét mặt đã hết hạn. Hãy quét lại khuôn mặt." });
      const r = await P.act(p.id, t.c, "cancel", { ua: "khuôn mặt" });
      if (r.error) return reply(context, r.status || 400, { ok: false, error: r.error });
      await log(req, { code: t.c, name: t.n }, true, "cancel", p.title);
      return reply(context, 200, { ok: true, cancelled: !r.locked, locked: !!r.locked, state: r.state });
    }

    if (quiz.tooManyFails(req, 6, 10 * 60 * 1000)) return reply(context, 429, { ok: false, error: "Bạn đã thử quá nhiều lần. Vui lòng đợi vài phút rồi thử lại." });

    // ---- Chưa có khuôn mặt: nhập mã NV + email, hiện thông tin để xác nhận ----
    if (op === "identity") {
      const c = await findCandidate(b.code, b.email);
      if (!c || quiz.isLeft(c)) { quiz.noteFail(req); await log(req, { code: String(b.code || "").slice(0, 30) }, false, "identity:notfound"); return reply(context, 404, { ok: false, error: "Mã nhân viên hoặc email chưa đúng. Hãy nhập đúng mã nhân viên và email đã đăng ký với công ty." }); }
      if (!P.eligible(p, c)) { await log(req, c, false, "identity:not-eligible", p.title); return reply(context, 403, { ok: false, notEligible: true, error: notEligibleMsg(p) }); }
      const R = await P.regs(p.id), st = P.stateOf(p, R, P.up(c.code));
      return reply(context, 200, { ok: true, state: st, stateText: STATE_TXT[st] || "", info: { code: P.up(c.code), name: c.name || "", title: quiz.titleOf(c), manager: c.manager || "", email: maskEmail(c.email) },
        enrolPass: st === "open" ? mkPass("pgfenrol", p, c) : "" });
    }

    // ---- Quét lần đầu để lưu khuôn mặt rồi đăng ký ----
    if (op === "enrol") {
      const t = readPass("pgfenrol", b.pass, p);
      if (!t) return reply(context, 403, { ok: false, expired: true, error: "Phiên xác nhận thông tin đã hết hạn. Hãy nhập lại mã nhân viên và email." });
      const c = (await quiz.getCandidates()).find((x) => P.up(x.code) === t.c) || (await quiz.findTestByCode(t.c));
      if (!c || quiz.isLeft(c)) return reply(context, 404, { ok: false, error: "Không tìm thấy nhân viên." });
      if (!P.eligible(p, c)) return reply(context, 403, { ok: false, notEligible: true, error: notEligibleMsg(p) });
      const st = P.stateOf(p, await P.regs(p.id), t.c);
      if (st !== "open" && st !== "registered") return reply(context, 400, { ok: false, error: STATE_TXT[st] || "Chương trình hiện không nhận đăng ký." });
      const sc = await checkScan(context, req, b, "dang-ky-khuon-mat-lan-dau");
      if (sc.res) return reply(context, sc.res[0], sc.res[1]);
      const id = await gallery.identify(sc.me.desc), code = quiz.normCode(c.code);
      if (id.ok && id.code !== code) { quiz.noteFail(req); await log(req, c, false, "enrol:face-belongs-other"); return reply(context, 403, { ok: false, error: "Khuôn mặt này đã được dùng cho một mã nhân viên khác trên hệ thống. Nếu có nhầm lẫn, vui lòng liên hệ quản trị viên." }); }
      if (!id.ok) {
        if (id.reason === "ambiguous") { quiz.noteFail(req); await log(req, c, false, "enrol:ambiguous"); return reply(context, 403, { ok: false, error: "Khuôn mặt chưa đủ rõ để lưu (giống người khác trên hệ thống). Hãy quét lại ở nơi đủ sáng, nhìn thẳng vào máy ảnh." }); }
        if (((await gallery.stats(code)).code || {}).enrolled) { quiz.noteFail(req); await log(req, c, false, "enrol:mismatch-existing"); return reply(context, 403, { ok: false, mismatch: true, error: "Mã nhân viên này đã có dữ liệu khuôn mặt nhưng khuôn mặt vừa quét không khớp. Nếu diện mạo thay đổi nhiều, vui lòng liên hệ quản trị viên để cập nhật." }); }
        const ok = await gallery.enrol(code, sc.me.desc, "prog-" + p.id);
        if (!ok) return reply(context, 503, { ok: false, error: "Chưa lưu được dữ liệu khuôn mặt, vui lòng quét lại." });
        await log(req, c, true, "enrol:saved", p.title);
      }
      return registerResult(req, context, p, c, "face-enrol", { enrolled: !id.ok });
    }

    // ---- Quét mặt: nhận diện -> kiểm tra đối tượng -> đăng ký ----
    if (op !== "scan") return reply(context, 400, { ok: false, error: "Thao tác không hợp lệ." });
    const sc = await checkScan(context, req, b, "dang-ky-chuong-trinh");
    if (sc.res) return reply(context, sc.res[0], sc.res[1]);
    const id = await gallery.identify(sc.me.desc);
    if (!id.ok) {
      quiz.noteFail(req);
      await log(req, null, false, "id:" + id.reason, id.distance != null ? "khoảng cách " + id.distance.toFixed(3) : "");
      return reply(context, 404, { ok: false, notFound: true, error: NOT_FOUND }); // cùng một thông báo cho mọi lý do: không tiết lộ ai có / không có dữ liệu
    }
    const c = (await quiz.getCandidates()).find((x) => quiz.normCode(x.code) === id.code) || (await quiz.findTestByCode(id.code));
    if (!c || quiz.isLeft(c)) { quiz.noteFail(req); await log(req, { code: id.code }, false, "id:inactive"); return reply(context, 404, { ok: false, notFound: true, error: NOT_FOUND }); }
    if (!P.eligible(p, c)) { await log(req, c, false, "not-eligible", p.title); return reply(context, 403, { ok: false, notEligible: true, name: c.name || "", error: notEligibleMsg(p) }); }
    return registerResult(req, context, p, c, "face");
  } catch (e) {
    context.log.error("program-facejoin", e && e.message);
    return reply(context, 500, { ok: false, error: "Có lỗi xảy ra. Vui lòng thử lại." });
  }
};
