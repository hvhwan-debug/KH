// ĐĂNG KÝ KHOÁ HỌC (CHƯƠNG TRÌNH) BẰNG KHUÔN MẶT: nhân viên mở /kiemtra/dangky-khuonmat.html, quét mặt, hệ thống tự nhận ra là ai
// rồi cho bấm "Xác nhận đăng ký" — không phải gõ mã NV / email. Dùng lại đúng bộ nhận diện của đăng nhập bằng khuôn mặt (kt-facelogin).
//   GET  ?p=<id chương trình>        -> thông tin một chương trình đang mở (công khai, không lộ danh sách người đăng ký)
//   GET                              -> danh sách chương trình đang mở (tên, thời gian, địa điểm, hạn, số chỗ còn)
//   POST {op:"scan", p, photo, face, live}  -> nhận diện; trả tên + mã NV + trạng thái + "phiếu" ngắn hạn (10 phút) gắn với đúng người và chương trình
//   POST {op:"join"|"cancel", p, pass}      -> đăng ký / huỷ bằng phiếu (không quét lại); người nhận diện được mới đăng ký được cho CHÍNH MÌNH
// Lớp bảo vệ giống kt-facelogin: ảnh chụp trực tiếp + AI xác nhận, thử thách quay mặt, đúng một khuôn mặt, nhận diện 1-N ngưỡng chặt,
// chỉ nhân viên còn trong danh sách, giới hạn số lần thử theo IP, ghi nhật ký (không lưu ảnh). Tắt nhanh: FACE_LOGIN=off.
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
const NOT_FOUND = "Chưa nhận diện được bạn bằng khuôn mặt. Nếu đây là lần đầu hoặc diện mạo thay đổi nhiều, hãy làm bài kiểm tra một lần để hệ thống lưu khuôn mặt, hoặc đăng ký bằng liên kết trong email mời.";

async function log(req, who, ok, why, detail) {
  try {
    await auditlog.write({ area: "verify", role: "candidate", by: String(who && who.code || "").toLowerCase(), name: (who && who.name) || "", op: "faceProgramJoin", label: "Đăng ký khoá học bằng khuôn mặt",
      kind: ok ? "write" : "denied", status: ok ? 200 : 403, ok, details: { result: why, note: detail || "" }, ip: device.ipOf(req) });
  } catch (e) { /* không chặn luồng chính */ }
}

async function brief(p) {
  const R = await P.regs(p.id), left = p.capacity ? Math.max(0, p.capacity - Object.keys(R.regs).length) : null;
  return { id: p.id, title: p.title, desc: p.desc, when: p.when, where: p.where, contact: p.contact, speaker: p.speaker, deadline: p.deadline || 0, capacity: p.capacity || 0, left, state: P.stateOf(p, R, ""), _R: R };
}
const pub = (b) => { const o = Object.assign({}, b); delete o._R; return o; };

module.exports = async function (context, req) {
  try {
    if (guardConfigured(context)) return;
    if (!requireAjax(context, req)) return;

    if (req.method === "GET") {
      const id = String((req.query && req.query.p) || "").slice(0, 60);
      if (id) {
        const p = await P.get(id);
        if (!p) return reply(context, 404, { ok: false, error: "Khoá học này không còn tồn tại." });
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
    if (!p) return reply(context, 404, { ok: false, error: "Khoá học này không còn tồn tại." });

    // ---- Xác nhận đăng ký / huỷ bằng phiếu ----
    if (op === "join" || op === "cancel") {
      const t = session.verify(String(b.pass || "").slice(0, 1200));
      if (!t || t.k !== "pgfpass" || t.p !== p.id || !t.c) return reply(context, 403, { ok: false, expired: true, error: "Phiên quét mặt đã hết hạn. Hãy quét lại khuôn mặt." });
      const r = await P.act(p.id, t.c, op, { ua: ((req.headers && req.headers["user-agent"]) || "") + " · khuôn mặt" });
      if (r.error) return reply(context, r.status || 400, { ok: false, error: r.error });
      await log(req, { code: t.c, name: t.n }, true, op === "join" ? (r.already ? "join:already" : "join:" + r.state) : "cancel", p.title);
      const R = await P.regs(p.id), left = p.capacity ? Math.max(0, p.capacity - Object.keys(R.regs).length) : null;
      return reply(context, 200, { ok: true, state: r.state, already: !!r.already, cancelled: !!r.cancelled, locked: !!r.locked, left, name: t.n || "" });
    }
    if (op !== "scan") return reply(context, 400, { ok: false, error: "Thao tác không hợp lệ." });

    // ---- Quét mặt (giống kt-facelogin) ----
    if (quiz.tooManyFails(req, 6, 10 * 60 * 1000)) return reply(context, 429, { ok: false, error: "Bạn đã thử quá nhiều lần. Vui lòng đợi vài phút rồi thử lại." });
    const photo = typeof b.photo === "string" ? b.photo : "";
    if (!/^data:image\/jpe?g;base64,/i.test(photo) || photo.length > 350000) return reply(context, 400, { ok: false, error: "Cần quét khuôn mặt bằng máy ảnh để đăng ký." });

    const live = await facecheck.verify(photo, b.face, "", "dang-ky-khoa-hoc");
    if (!live.allow) { quiz.noteFail(req); await log(req, null, false, "live", live.message); return reply(context, 403, { ok: false, error: live.message }); }
    const by = live.record && live.record.by, aiOk = by === "azure" || by === "groq";
    const fl = require("../_lib/facelive");
    if (fl.mode() !== "off") {
      const lv = await fl.verify(b.live, photo);
      if (!lv.ok) { quiz.noteFail(req); await log(req, null, false, "liveness:" + lv.code); return reply(context, lv.unavailable ? 503 : 403, { ok: false, liveFailed: true, error: lv.message }); }
    } else if (!aiOk) {
      await log(req, null, false, "live:unverified");
      return reply(context, 503, { ok: false, unavailable: true, error: "Hệ thống chưa thể xác nhận ảnh chụp trực tiếp lúc này. Hãy đăng ký bằng liên kết trong email mời." });
    }

    let me;
    try { me = await facematch.describe(photo); } catch (e) { return reply(context, 503, { ok: false, unavailable: true, error: "Hệ thống nhận diện khuôn mặt tạm thời không khả dụng. Vui lòng thử lại sau." }); }
    if (me.n === 0) { quiz.noteFail(req); await log(req, null, false, "noface"); return reply(context, 403, { ok: false, error: "Không thấy khuôn mặt trong ảnh. Hãy nhìn thẳng vào máy ảnh, đủ sáng rồi quét lại." }); }
    if (me.n > 1) { quiz.noteFail(req); await log(req, null, false, "multi"); return reply(context, 403, { ok: false, error: "Ảnh có nhiều hơn một người. Chỉ người đăng ký được có mặt trong ảnh." }); }
    const id = await gallery.identify(me.desc);
    if (!id.ok) {
      quiz.noteFail(req);
      await log(req, null, false, "id:" + id.reason, id.distance != null ? "khoảng cách " + id.distance.toFixed(3) : "");
      return reply(context, 404, { ok: false, notFound: true, error: NOT_FOUND }); // cùng một thông báo cho mọi lý do: không tiết lộ ai có / không có dữ liệu
    }
    const c = (await quiz.getCandidates()).find((x) => quiz.normCode(x.code) === id.code) || (await quiz.findTestByCode(id.code));
    if (!c || quiz.isLeft(c)) { quiz.noteFail(req); await log(req, { code: id.code }, false, "id:inactive"); return reply(context, 404, { ok: false, notFound: true, error: NOT_FOUND }); }

    const code = P.up(c.code), R = await P.regs(p.id);
    await log(req, c, true, "scan", "khoảng cách " + id.distance.toFixed(3) + " · " + p.title);
    const pass = session.sign({ k: "pgfpass", p: p.id, c: code, n: c.name || "", exp: Date.now() + PASS_TTL });
    return reply(context, 200, { ok: true, name: c.name || "", code, state: P.stateOf(p, R, code), regAt: (R.regs[code] || {}).at || 0, pass, program: pub(await brief(p)) });
  } catch (e) {
    context.log.error("program-facejoin", e && e.message);
    return reply(context, 500, { ok: false, error: "Có lỗi xảy ra. Vui lòng thử lại." });
  }
};
