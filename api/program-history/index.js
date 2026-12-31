// TRA CỨU "LỊCH SỬ THAM GIA" CHƯƠNG TRÌNH ĐÀO TẠO (trang công khai /kiemtra/lichsu.html).
// Không có đăng nhập nên xác thực bằng KHUÔN MẶT trước (op "scan", giống bước nhận diện ở api/program-facejoin):
// quét mặt -> nhận diện qua thư viện khuôn mặt chung (facegallery) -> ra ngay lịch sử, không cần nhập gì thêm.
// Khuôn mặt CHƯA có trong kho (chưa từng đăng ký/lưu mặt lần nào) thì mới cần nhập mã NV + email (op "identity",
// dự phòng). Trả về các chương trình mà người đó ĐÃ ĐĂNG KÝ hoặc ĐÃ HUỶ đăng ký, cùng trạng thái hiện tại của từng
// chương trình. Hệ thống hiện KHÔNG có điểm danh/check-in thực tế nên đây là lịch sử ĐĂNG KÝ, không phải lịch sử có mặt.
const _http = require("../_lib/http");
const { guardConfigured, requireAjax } = _http;
const reply = (ctx, status, body) => _http.reply(ctx, status, require("../_lib/profile").stripProfile(body));
const quiz = require("../_lib/quiz");
const P = require("../_lib/programs");
const auditlog = require("../_lib/auditlog");
const device = require("../_lib/device");
const facecheck = require("../_lib/facecheck");
const facematch = require("../_lib/facematch");
const gallery = require("../_lib/facegallery");
const session = require("../_lib/session");
const appr = require("../_lib/hisapproval");
const PASS_TTL = 10 * 60 * 1000;

const NOT_FOUND = "Chưa nhận diện được bạn bằng khuôn mặt.";

async function findCandidate(code, email) {
  const k = quiz.normCode(code), e = quiz.normEmail(email);
  if (!k || !e) return null;
  const c = (await quiz.getCandidates()).find((x) => quiz.normCode(x.code) === k && quiz.normEmail(x.email) === e);
  return c || (await quiz.findTestAccount(code, email));
}

async function logDeny(req, who, why) {
  try { await auditlog.write({ area: "verify", role: "candidate", by: String(who && who.code || "").toLowerCase(), op: "programHistory", label: "Tra lịch sử tham gia đào tạo", kind: "denied", status: 404, ok: false, details: { result: why }, ip: device.ipOf(req) }); } catch (e) {}
}

// Các bước kiểm tra ảnh quét giống api/program-facejoin (checkScan). Trả { res } nếu bị từ chối, hoặc { me } nếu đạt.
async function checkScan(req, b) {
  const photo = typeof b.photo === "string" ? b.photo : "";
  if (!/^data:image\/jpe?g;base64,/i.test(photo) || photo.length > 350000) return { res: [400, { ok: false, error: "Cần quét khuôn mặt bằng máy ảnh." }] };
  const live = await facecheck.verify(photo, b.face, "", "tra-cuu-lich-su");
  if (!live.allow) { quiz.noteFail(req); await logDeny(req, null, "live:" + live.message); return { res: [403, { ok: false, error: live.message }] }; }
  const by = live.record && live.record.by, aiOk = by === "azure" || by === "groq";
  const fl = require("../_lib/facelive");
  if (fl.mode() !== "off") {
    const lv = await fl.verify(b.live, photo);
    if (!lv.ok) { quiz.noteFail(req); await logDeny(req, null, "liveness:" + lv.code); return { res: [lv.unavailable ? 503 : 403, { ok: false, liveFailed: true, error: lv.message }] }; }
  } else if (!aiOk) {
    await logDeny(req, null, "live:unverified");
    return { res: [503, { ok: false, unavailable: true, error: "Hệ thống chưa thể xác nhận ảnh chụp trực tiếp lúc này. Vui lòng thử lại sau." }] };
  }
  let me;
  try { me = await facematch.describe(photo); } catch (e) { return { res: [503, { ok: false, unavailable: true, error: "Hệ thống nhận diện khuôn mặt tạm thời không khả dụng. Vui lòng thử lại sau." }] }; }
  if (me.n === 0) { quiz.noteFail(req); await logDeny(req, null, "noface"); return { res: [403, { ok: false, error: "Không thấy khuôn mặt trong ảnh. Hãy nhìn thẳng vào máy ảnh, đủ sáng rồi quét lại." }] }; }
  if (me.n > 1) { quiz.noteFail(req); await logDeny(req, null, "multi"); return { res: [403, { ok: false, error: "Ảnh có nhiều hơn một người. Chỉ người tra cứu được có mặt trong ảnh." }] }; }
  return { me };
}

module.exports = async function (context, req) {
  try {
    if (guardConfigured(context)) return;
    if (!requireAjax(context, req)) return;
    if (req.method !== "POST") return reply(context, 405, { ok: false, error: "Phương thức không hợp lệ." });

    if (quiz.tooManyFails(req, 6, 10 * 60 * 1000)) return reply(context, 429, { ok: false, error: "Bạn đã thử quá nhiều lần. Vui lòng đợi vài phút rồi thử lại." });

    const b = req.body || {};
    const op = String(b.op || "identity");
    // ---- Mời lưu khuôn mặt (sau khi đã xác định bằng mã NV + email): quét rồi lưu vào kho khuôn mặt chung ----
    if (op === "enrol") {
      const t = session.verify(String(b.pass || "").slice(0, 1200));
      if (!t || t.k !== "hisenrol" || !t.c || !(t.exp > Date.now())) return reply(context, 403, { ok: false, expired: true, error: "Phiên xác nhận đã hết hạn. Hãy nhập lại mã nhân viên và email." });
      const ec = (await quiz.getCandidates()).find((x) => quiz.normCode(x.code) === quiz.normCode(t.c)) || (await quiz.findTestByCode(t.c));
      if (!ec || quiz.isLeft(ec)) return reply(context, 404, { ok: false, error: "Không tìm thấy nhân viên." });
      const sc = await checkScan(req, b);
      if (sc.res) return reply(context, sc.res[0], sc.res[1]);
      const ecode = quiz.normCode(ec.code), id = await gallery.identify(sc.me.desc);
      if (id.ok && id.code !== ecode) { quiz.noteFail(req); await logDeny(req, ec, "enrol:face-belongs-other"); return reply(context, 403, { ok: false, error: "Khuôn mặt này đã được dùng cho một mã nhân viên khác trên hệ thống. Nếu có nhầm lẫn, vui lòng liên hệ quản trị viên." }); }
      if (!id.ok) {
        if (id.reason === "ambiguous") { quiz.noteFail(req); await logDeny(req, ec, "enrol:ambiguous"); return reply(context, 403, { ok: false, error: "Khuôn mặt chưa đủ rõ để lưu (giống người khác trên hệ thống). Hãy quét lại ở nơi đủ sáng, nhìn thẳng vào máy ảnh." }); }
        if (((await gallery.stats(ecode)).code || {}).enrolled) { quiz.noteFail(req); await logDeny(req, ec, "enrol:mismatch-existing"); return reply(context, 403, { ok: false, mismatch: true, error: "Mã nhân viên này đã có dữ liệu khuôn mặt nhưng khuôn mặt vừa quét không khớp. Nếu diện mạo thay đổi, vui lòng liên hệ quản trị viên để cập nhật." }); }
        if (!(await gallery.enrol(ecode, sc.me.desc, "history"))) return reply(context, 503, { ok: false, error: "Chưa lưu được dữ liệu khuôn mặt, vui lòng quét lại." });
        await appr.setPending(ecode, ec.name);
        return reply(context, 200, { ok: true, enrolled: true, pending: true });
      }
      const ap0 = await appr.get(ecode);
      return reply(context, 200, { ok: true, enrolled: false, already: true, pending: !!(ap0 && ap0.status === "pending") });
    }

    let c;

    if (op === "scan") {
      if (process.env.FACE_LOGIN === "off") return reply(context, 404, { ok: false, off: true, error: "Tra cứu bằng khuôn mặt đang tắt. Hãy dùng mã nhân viên và email." });
      const sc = await checkScan(req, b);
      if (sc.res) return reply(context, sc.res[0], sc.res[1]);
      const id = await gallery.identify(sc.me.desc);
      if (!id.ok) {
        quiz.noteFail(req);
        await logDeny(req, null, "id:" + id.reason);
        return reply(context, 404, { ok: false, notFound: true, error: NOT_FOUND });
      }
      c = (await quiz.getCandidates()).find((x) => quiz.normCode(x.code) === id.code) || (await quiz.findTestByCode(id.code));
      if (!c || quiz.isLeft(c)) {
        quiz.noteFail(req);
        await logDeny(req, { code: id.code }, "id:inactive");
        return reply(context, 404, { ok: false, notFound: true, error: NOT_FOUND });
      }
      const ap = await appr.get(c.code);
      if (ap && ap.status !== "approved") {
        await logDeny(req, { code: id.code }, "approval:" + ap.status);
        return reply(context, 403, { ok: false, pending: true, error: ap.status === "rejected" ? "Yêu cầu xem lịch sử của bạn chưa được quản trị viên chấp thuận. Vui lòng liên hệ quản trị viên." : "Khuôn mặt của bạn đã được lưu và đang chờ quản trị viên duyệt. Sau khi được duyệt bạn sẽ quét mặt để xem lịch sử." });
      }
    } else {
      c = await findCandidate(b.code, b.email);
      if (!c || quiz.isLeft(c)) {
        quiz.noteFail(req);
        await logDeny(req, { code: String(b.code || "").slice(0, 30) }, "notfound");
        return reply(context, 404, { ok: false, error: "Mã nhân viên hoặc email chưa đúng. Hãy nhập đúng mã nhân viên và email đã đăng ký với công ty." });
      }
    }

    if (op !== "scan") {
      // Mã NV + email KHÔNG đủ để xem lịch sử: chỉ dùng để xác định người, rồi đi tiếp bước đăng ký khuôn mặt -> chờ duyệt -> quét mặt xem.
      const icode = quiz.normCode(c.code), ap = await appr.get(icode);
      let enrolled = false;
      try { enrolled = !!((await gallery.stats(icode)).code || {}).enrolled; } catch (e) {}
      const base = { ok: true, needFace: true, name: c.name || "" };
      if (ap && ap.status === "pending") return reply(context, 200, Object.assign(base, { state: "pending" }));
      if (ap && ap.status === "rejected") return reply(context, 200, Object.assign(base, { state: "rejected" }));
      if (enrolled) return reply(context, 200, Object.assign(base, { state: "scan" }));
      return reply(context, 200, Object.assign(base, { state: "enrol", enrolPass: process.env.FACE_LOGIN !== "off" ? session.sign({ k: "hisenrol", c: icode, exp: Date.now() + PASS_TTL }) : "" }));
    }

    const code = P.up(c.code), items = [];
    let idx = null;
    for (const p of await P.list()) {
      const R = await P.regs(p.id);
      const reg = R.regs[code], can = R.cancels[code];
      if (!reg && !can) continue;
      let exam = null;
      if (reg && p.examId) {
        try {
          if (!idx) idx = await quiz.getIndexAll();
          const st = await quiz.getExamSettings(p.examId), exams0 = await quiz.getExams(), ex = exams0.find((e) => e.id === p.examId);
          const done = quiz.submittedOf(idx, code, p.examId), best = done.reduce((bst, r) => (quiz.betterResult(r, bst) ? r : bst), null);
          const url = "/kiemtra/?exam=" + encodeURIComponent(p.examId);
          if (best) exam = { state: "done", pct: Math.round(best.pct || 0), passed: quiz.passState(best.pct || 0, st), passScore: quiz.passScoreOf(st), at: best.submittedAt || 0, tries: done.length, canRetake: done.length < quiz.attemptLimit(st), url };
          else if (ex) { const err = quiz.examAccessError(st, c, Date.now()); exam = err ? { state: "locked", msg: err } : { state: "todo", url }; }
        } catch (e) { exam = null; }
      }
      items.push({
        exam,
        id: p.id, title: p.title, when: p.when, where: p.where,
        status: reg ? "registered" : "cancelled",
        at: (reg || can).at || 0,
        state: P.stateOf(p, R, code)
      });
    }
    items.sort((x, y) => (y.at || 0) - (x.at || 0));
    try { await auditlog.write({ area: "verify", role: "candidate", by: code.toLowerCase(), name: c.name || "", op: "programHistory", label: "Tra lịch sử tham gia đào tạo", kind: "read", status: 200, ok: true, details: { count: items.length, via: op }, ip: device.ipOf(req) }); } catch (e) {}
    return reply(context, 200, { ok: true, name: c.name || "", items, face: process.env.FACE_LOGIN !== "off", xmas: require("../_lib/birthday").xmasFor(c), bday: require("../_lib/birthday").greetFor(c), birth: await require("../_lib/birthask").forCandidate(c), recap: await require("../_lib/recap").forCode(c.code, { cand: c, index: idx || undefined }) });
  } catch (e) {
    return reply(context, 500, { ok: false, error: "Lỗi máy chủ, vui lòng thử lại." });
  }
};
