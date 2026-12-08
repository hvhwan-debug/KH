// ĐĂNG KÝ CHƯƠNG TRÌNH ĐÀO TẠO BẰNG KHUÔN MẶT (trang /kiemtra/dangky-khuonmat.html?p=<mã chương trình>)
// Luồng — 2 kịch bản sau khi quét mặt lần đầu:
//   A) ĐÃ CÓ dữ liệu khuôn mặt: op "scan" nhận diện ra ngay -> kiểm tra thuộc đối tượng -> trả về màn "xác nhận"
//      (confirmPayload: tên, thông tin chương trình, câu hỏi kỳ vọng/tình huống nếu chương trình có bật "ask") kèm
//      phiếu "pgfconfirm" 10 phút, CHƯA đăng ký vội. Người dùng xác nhận (+ trả lời câu hỏi, không bắt buộc) ->
//      op "confirmJoin" mới thật sự ghi danh. Không thuộc đối tượng -> TỪ CHỐI.
//   B) CHƯA CÓ dữ liệu khuôn mặt (notFound): mời nhập mã nhân viên + email (op "identity").
//      B1) Mã này ĐÃ có trong hệ thống: trả thông tin (họ tên, chức danh, quản lí...) để xác nhận + "phiếu enrol"
//          10 phút -> op "enrol" quét mặt lần nữa, lưu khuôn mặt vào thư viện nhận diện chung rồi cũng ra màn
//          "xác nhận" ở trên (confirmJoin) chứ không tự đăng ký luôn.
//      B2) Mã/email KHÔNG tìm thấy (nhân viên mới, chưa có trong hệ thống): hiện form nhập thông tin (họ tên, SĐT,
//          email, chức danh/bộ phận, mã NV nếu đã được cấp) + quét mặt -> op "applyNew" LƯU THÀNH ĐƠN CHỜ DUYỆT
//          (ảnh + đặc trưng khuôn mặt), KHÔNG tạo hồ sơ hay đăng ký ngay. Quản trị viên duyệt ở trang quản lí
//          (api/kt-admin, op "faceApplications"/"approveFaceApp"/"rejectFaceApp") mới tạo hồ sơ nhân viên, lưu
//          khuôn mặt vào kho chung và ghi danh chương trình giúp họ.
//   op "cancel": huỷ đăng ký bằng phiếu của lần đăng ký vừa rồi.
//   GET ?p=<id>: thông tin chương trình (công khai, không lộ danh sách người đăng ký); GET: danh sách chương trình đang mở.
// Đăng ký xong, người đó tự được gán vào bài kiểm tra đi kèm chương trình (xem _lib/programs.js).
// Lớp bảo vệ như kt-facelogin: ảnh chụp trực tiếp + AI xác nhận, thử thách quay mặt, đúng một khuôn mặt, nhận diện 1-N ngưỡng chặt,
// giới hạn số lần thử theo IP, ghi nhật ký. Tắt nhanh: FACE_LOGIN=off.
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
const notEligibleMsg = (p) => p.target && p.target.length ? "Bạn không thuộc đối tượng được đăng ký chương trình này (dành cho: " + P.targetText(p) + ")." : "Chương trình này chưa mở đăng ký (chưa chọn đối tượng tham gia).";

async function log(req, who, ok, why, detail) {
  try {
    await auditlog.write({ area: "verify", role: "candidate", by: String(who && who.code || "").toLowerCase(), name: (who && who.name) || "", op: "faceProgramJoin", label: "Đăng ký chương trình bằng khuôn mặt",
      kind: ok ? "write" : "denied", status: ok ? 200 : 403, ok, details: { result: why, note: detail || "" }, ip: device.ipOf(req) });
  } catch (e) { /* không chặn luồng chính */ }
}

async function brief(p) {
  const R = await P.regs(p.id), left = p.capacity ? Math.max(0, p.capacity - Object.keys(R.regs).length) : null;
  return { id: p.id, title: p.title, desc: p.desc, when: p.when, where: p.where, contact: p.contact, speaker: p.speaker, cat: p.cat || "", deadline: p.deadline || 0, capacity: p.capacity || 0, left,
    target: P.targetText(p), state: P.stateOf(p, R, ""), startAt: p.startAt || 0, _R: R };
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

async function registerResult(req, context, p, c, via, extra, answerBody) {
  const code = P.up(c.code);
  const r = await P.act(p.id, code, "join", { ua: ((req.headers && req.headers["user-agent"]) || ""), via, name: c.name || "", email: c.email || "" });
  if (r.error) return reply(context, r.status || 400, { ok: false, error: r.error });
  // Lưu kỳ vọng/tình huống SAU khi P.act() đã chốt đăng ký (c.regs[k] chắc chắn đã có) — answer() yêu cầu đã đăng ký mới nhận.
  if (answerBody && (answerBody.opts.length || answerBody.expect.trim() || answerBody.story.trim())) {
    try { await P.answer(p.id, code, answerBody); } catch (e) { /* không chặn đăng ký nếu lưu chia sẻ lỗi */ }
  }
  await log(req, c, true, (r.already ? "join:already" : "join:" + r.state) + ":" + via, p.title);
  const R = await P.regs(p.id);
  return reply(context, 200, Object.assign({ ok: true, state: r.state, already: !!r.already, name: c.name || "", code, regAt: (R.regs[code] || {}).at || 0, stateText: STATE_TXT[r.state] || "",
    pass: mkPass("pgfpass", p, c), program: pub(await brief(p)) }, extra || {}));
}

// Màn "xác nhận đúng là bạn + (tuỳ chọn) chia sẻ kỳ vọng" trước khi CHỐT đăng ký (xem op "confirmJoin").
// Dùng chung cho cả hai đường vào lần đầu: nhận diện ngay (scan) và vừa lưu khuôn mặt xong (enrol).
async function confirmPayload(p, c, extra) {
  return Object.assign({ ok: true, confirm: true, name: c.name || "", xmas: require("../_lib/birthday").xmasFor(c), bday: require("../_lib/birthday").greetFor(c), birth: await require("../_lib/birthask").forCandidate(c), program: pub(await brief(p)),
    ask: p.ask !== false ? { q1: p.q1, q2: p.q2 || "", opts: p.opts || [] } : null, pass: mkPass("pgfconfirm", p, c) }, extra || {});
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
      for (const p of await P.list()) { const b = await brief(p); out.push(pub(b)); } // MỌI chương trình đều hiện; đóng/hết hạn/đủ chỗ ghi "Hết suất"
      // Chương trình nào diễn ra SỚM NHẤT lên đầu danh sách (dễ thấy cái sắp diễn ra); chương trình chưa đặt ngày giờ
      // cụ thể (startAt = 0) thì xếp xuống cuối, không ưu tiên lên đầu.
      const nowT = Date.now(), done = (x) => !!x.startAt && x.startAt < nowT - 3 * 3600e3;
      out.sort((a, b) => (done(a) - done(b)) || (done(a) ? b.startAt - a.startAt : (a.startAt || Infinity) - (b.startAt || Infinity)));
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
      if (!(await P.savePhoto(p.id, code, b.photo, "enrol"))) await log(req, c, false, "photo:save-failed", p.title);
      if (st === "registered") return registerResult(req, context, p, c, "face-enrol", { enrolled: !id.ok });
      return reply(context, 200, await confirmPayload(p, c, { enrolled: !id.ok }));
    }

    // ---- Quét mặt: nhận diện -> kiểm tra đối tượng -> hiện màn xác nhận (chưa đăng ký ngay) ----
    if (op === "scan") {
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
      const st = P.stateOf(p, await P.regs(p.id), quiz.normCode(c.code));
      if (st !== "open") return registerResult(req, context, p, c, "face"); // đã đăng ký rồi (idempotent), hoặc hết chỗ/hết hạn/đã đóng -> registerResult tự trả đúng trạng thái
      if (!(await P.savePhoto(p.id, quiz.normCode(c.code), b.photo, "scan"))) await log(req, c, false, "photo:save-failed", p.title);
      await log(req, c, true, "scan:recognized", p.title);
      return reply(context, 200, await confirmPayload(p, c));
    }

    // ---- Chốt đăng ký sau màn xác nhận (scan nhận diện ngay, hoặc enrol vừa lưu khuôn mặt xong) ----
    if (op === "confirmJoin") {
      const t = readPass("pgfconfirm", b.pass, p);
      if (!t) return reply(context, 403, { ok: false, expired: true, error: "Phiên xác nhận đã hết hạn. Hãy quét lại khuôn mặt." });
      const c = (await quiz.getCandidates()).find((x) => P.up(x.code) === t.c) || (await quiz.findTestByCode(t.c));
      if (!c || quiz.isLeft(c)) return reply(context, 404, { ok: false, error: "Không tìm thấy nhân viên." });
      if (!P.eligible(p, c)) return reply(context, 403, { ok: false, notEligible: true, error: notEligibleMsg(p) });
      const st = P.stateOf(p, await P.regs(p.id), t.c);
      if (st !== "open" && st !== "registered") return reply(context, 400, { ok: false, error: STATE_TXT[st] || "Chương trình hiện không nhận đăng ký." });
      // Lưu kỳ vọng/tình huống SAU khi registerResult() đã chốt đăng ký (xem bên trong registerResult), không lưu trước ở đây
      // vì lúc này người này có thể CHƯA có trong c.regs — answer() sẽ yêu cầu "đăng ký trước khi chia sẻ" và lưu thất bại.
      // Bắt buộc ở máy chủ (không chỉ ở trình duyệt): có ảnh quét khuôn mặt vừa lưu, và đủ kỳ vọng + tình huống.
      if (st !== "registered") {
        const ph = await P.getPhoto(p.id, t.c);
        if (!ph || !ph.photo) return reply(context, 400, { ok: false, error: "Chưa lưu được ảnh quét khuôn mặt của bạn. Hãy quét lại khuôn mặt." });
        if (p.ask !== false) {
          const hasExp = (Array.isArray(b.opts) && b.opts.length) || (typeof b.expect === "string" && b.expect.trim());
          if (!hasExp) return reply(context, 400, { ok: false, error: "Vui lòng chọn hoặc viết kỳ vọng của bạn trước khi xác nhận." });
          if (!(typeof b.story === "string" && b.story.trim())) return reply(context, 400, { ok: false, error: "Vui lòng chia sẻ tình huống thực tế trước khi xác nhận." });
        }
      }
      const answerBody = p.ask !== false ? { opts: Array.isArray(b.opts) ? b.opts : [], expect: typeof b.expect === "string" ? b.expect : "", story: typeof b.story === "string" ? b.story : "" } : null;
      return registerResult(req, context, p, c, "face", null, answerBody);
    }

    // ---- Nhân viên MỚI, chưa có trong hệ thống: nộp thông tin + khuôn mặt, chờ quản trị viên duyệt (xem kt-admin) ----
    if (op === "applyNew") {
      const name = String(b.name || "").trim().slice(0, 100);
      const email = String(b.email || "").trim().slice(0, 120);
      const title = String(b.title || "").trim().slice(0, 100);
      const codeIn = String(b.code || "").trim().slice(0, 50);
      if (!name) return reply(context, 400, { ok: false, error: "Vui lòng nhập họ tên." });
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return reply(context, 400, { ok: false, error: "Email không hợp lệ." });
      const phone = require("../_lib/phone").normPhone(b.phone);
      if (!phone) return reply(context, 400, { ok: false, error: "Số điện thoại không hợp lệ." });
      if (!title) return reply(context, 400, { ok: false, error: "Vui lòng nhập chức danh / bộ phận." });
      const R0 = await P.regs(p.id);
      const openSt = p.status === "closed" ? "closed" : (p.deadline && Date.now() > p.deadline) ? "expired" : (p.capacity && Object.keys(R0.regs).length >= p.capacity) ? "full" : "open";
      if (openSt !== "open") return reply(context, 400, { ok: false, error: STATE_TXT[openSt] || "Chương trình hiện không nhận đăng ký." });
      const sc = await checkScan(context, req, b, "dang-ky-nhan-vien-moi");
      if (sc.res) return reply(context, sc.res[0], sc.res[1]);
      const id = await gallery.identify(sc.me.desc);
      if (id.ok) {
        quiz.noteFail(req);
        await log(req, { code: codeIn, name }, false, "applyNew:face-exists");
        return reply(context, 403, { ok: false, error: "Khuôn mặt này dường như đã có dữ liệu trong hệ thống. Vui lòng thử lại ở màn quét nhận diện, hoặc liên hệ quản trị viên để được hỗ trợ." });
      }
      const FA = require("../_lib/faceapply");
      const list = await FA.getAll();
      list.push({ id: FA.newId(), status: "pending", at: Date.now(), programId: p.id, programTitle: p.title,
        name, email: email.toLowerCase(), phone, title, code: codeIn, photo: b.photo, desc: sc.me.desc });
      await FA.saveAll(list);
      await log(req, { code: codeIn, name }, true, "applyNew:submitted", p.title);
      return reply(context, 200, { ok: true, applied: true, name });
    }

    return reply(context, 400, { ok: false, error: "Thao tác không hợp lệ." });
  } catch (e) {
    context.log.error("program-facejoin", e && e.message);
    return reply(context, 500, { ok: false, error: "Có lỗi xảy ra. Vui lòng thử lại." });
  }
};
