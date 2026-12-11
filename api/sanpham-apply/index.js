// Nhân viên CHƯA có khuôn mặt trong hệ thống đăng ký vào trang Tra cứu sản phẩm / Học liệu: nộp thông tin + quét mặt (có thử thách sống),
// lưu thành đơn CHỜ DUYỆT cùng danh sách với đăng ký chương trình bằng khuôn mặt (_lib/faceapply). Chưa tạo hồ sơ, chưa cho vào;
// quản trị viên duyệt ở trang "Xác nhận nhân sự" (kt-admin, op approveFaceApp) mới tạo hồ sơ và lưu khuôn mặt.
const { reply, guardConfigured, requireAjax } = require("../_lib/http");
const quiz = require("../_lib/quiz");
const facecheck = require("../_lib/facecheck");
const facematch = require("../_lib/facematch");
const gallery = require("../_lib/facegallery");
const FA = require("../_lib/faceapply");
const MAX_PENDING = 300;
module.exports = async function (context, req) {
  try {
    if (guardConfigured(context)) return;
    if (req.method !== "POST") return reply(context, 405, { ok: false, error: "Phương thức không hợp lệ." });
    if (!requireAjax(context, req)) return;
    if (process.env.FACE_LOGIN === "off") return reply(context, 404, { ok: false, off: true, error: "Đăng ký bằng khuôn mặt đang tắt. Vui lòng liên hệ quản trị viên." });
    if (quiz.tooManyFails(req, 6, 10 * 60 * 1000)) return reply(context, 429, { ok: false, error: "Bạn đã thử quá nhiều lần. Vui lòng đợi vài phút." });
    const b = req.body || {};
    const name = String(b.name || "").trim().slice(0, 100), email = String(b.email || "").trim().slice(0, 120), title = String(b.title || "").trim().slice(0, 100), codeIn = String(b.code || "").trim().slice(0, 50);
    if (!name) return reply(context, 400, { ok: false, error: "Vui lòng nhập họ tên." });
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return reply(context, 400, { ok: false, error: "Email không hợp lệ." });
    const phone = require("../_lib/phone").normPhone(b.phone);
    if (!phone) return reply(context, 400, { ok: false, error: "Số điện thoại không hợp lệ." });
    if (!title) return reply(context, 400, { ok: false, error: "Vui lòng nhập chức danh / bộ phận." });
    const photo = typeof b.photo === "string" ? b.photo : "";
    if (!/^data:image\/jpe?g;base64,/i.test(photo) || photo.length > 350000) return reply(context, 400, { ok: false, error: "Cần quét khuôn mặt bằng máy ảnh." });

    const live = await facecheck.verify(photo, b.face, "", "dang-ky-tra-cuu");
    if (!live.allow) { quiz.noteFail(req); return reply(context, 403, { ok: false, error: live.message }); }
    const aiOk = ["azure", "groq"].indexOf(live.record && live.record.by) >= 0;
    const fl = require("../_lib/facelive");
    if (fl.mode() !== "off") {
      const lv = await fl.verify(b.live, photo);
      if (!lv.ok) { quiz.noteFail(req); return reply(context, lv.unavailable ? 503 : 403, { ok: false, liveFailed: true, error: lv.message }); }
    } else if (!aiOk) return reply(context, 503, { ok: false, unavailable: true, error: "Hệ thống chưa thể xác nhận ảnh chụp trực tiếp lúc này. Vui lòng thử lại sau." });
    let me;
    try { me = await facematch.describe(photo); } catch (e) { return reply(context, 503, { ok: false, unavailable: true, error: "Hệ thống nhận diện khuôn mặt tạm thời không khả dụng. Vui lòng thử lại sau." }); }
    if (me.n === 0) { quiz.noteFail(req); return reply(context, 403, { ok: false, error: "Không thấy khuôn mặt trong ảnh. Hãy nhìn thẳng vào máy ảnh, đủ sáng." }); }
    if (me.n > 1) { quiz.noteFail(req); return reply(context, 403, { ok: false, error: "Ảnh có nhiều hơn một người. Chỉ người đăng ký được có mặt trong ảnh." }); }
    const id = await gallery.identify(me.desc);
    if (id.ok) { quiz.noteFail(req); return reply(context, 403, { ok: false, error: "Khuôn mặt này dường như đã có dữ liệu trong hệ thống. Vui lòng thử lại ở màn quét nhận diện, hoặc liên hệ quản trị viên để được hỗ trợ." }); }

    const list = await FA.getAll(), em = email.toLowerCase();
    const pend = list.filter((r) => r.status === "pending");
    if (pend.some((r) => r.email === em && r.programId === "sanpham")) return reply(context, 200, { ok: true, applied: true, already: true, name });
    if (pend.length >= MAX_PENDING) return reply(context, 503, { ok: false, error: "Có quá nhiều đơn đang chờ duyệt. Vui lòng liên hệ quản trị viên." });
    list.push({ id: FA.newId(), status: "pending", at: Date.now(), programId: "sanpham", programTitle: "Tra cứu sản phẩm / Học liệu", name, email: em, phone, title, code: codeIn, photo, desc: me.desc });
    await FA.saveAll(list);
    return reply(context, 200, { ok: true, applied: true, name });
  } catch (e) { context.log.error("sanpham-apply", e && e.message); return reply(context, 500, { ok: false, error: "Có lỗi xảy ra. Vui lòng thử lại." }); }
};
