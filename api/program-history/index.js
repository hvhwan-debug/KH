// TRA CỨU "LỊCH SỬ THAM GIA" CHƯƠNG TRÌNH ĐÀO TẠO (trang công khai /kiemtra/lichsu.html).
// Không có đăng nhập nên xác thực bằng mã NV + email (giống bước "identity" ở api/program-facejoin) rồi trả về
// các chương trình mà người đó ĐÃ ĐĂNG KÝ hoặc ĐÃ HUỶ đăng ký, cùng trạng thái hiện tại của từng chương trình.
// Hệ thống hiện KHÔNG có điểm danh/check-in thực tế nên đây là lịch sử ĐĂNG KÝ, không phải lịch sử có mặt.
const _http = require("../_lib/http");
const { guardConfigured, requireAjax } = _http;
const reply = (ctx, status, body) => _http.reply(ctx, status, require("../_lib/profile").stripProfile(body));
const quiz = require("../_lib/quiz");
const P = require("../_lib/programs");
const auditlog = require("../_lib/auditlog");
const device = require("../_lib/device");

async function findCandidate(code, email) {
  const k = quiz.normCode(code), e = quiz.normEmail(email);
  if (!k || !e) return null;
  const c = (await quiz.getCandidates()).find((x) => quiz.normCode(x.code) === k && quiz.normEmail(x.email) === e);
  return c || (await quiz.findTestAccount(code, email));
}

module.exports = async function (context, req) {
  try {
    if (guardConfigured(context)) return;
    if (!requireAjax(context, req)) return;
    if (req.method !== "POST") return reply(context, 405, { ok: false, error: "Phương thức không hợp lệ." });

    if (quiz.tooManyFails(req, 6, 10 * 60 * 1000)) return reply(context, 429, { ok: false, error: "Bạn đã thử quá nhiều lần. Vui lòng đợi vài phút rồi thử lại." });

    const b = req.body || {};
    const c = await findCandidate(b.code, b.email);
    if (!c || quiz.isLeft(c)) {
      quiz.noteFail(req);
      try { await auditlog.write({ area: "verify", role: "candidate", by: String(b.code || "").slice(0, 30).toLowerCase(), op: "programHistory", label: "Tra lịch sử tham gia đào tạo", kind: "denied", status: 404, ok: false, details: { result: "notfound" }, ip: device.ipOf(req) }); } catch (e) {}
      return reply(context, 404, { ok: false, error: "Mã nhân viên hoặc email chưa đúng. Hãy nhập đúng mã nhân viên và email đã đăng ký với công ty." });
    }

    const code = P.up(c.code), items = [];
    for (const p of await P.list()) {
      const R = await P.regs(p.id);
      const reg = R.regs[code], can = R.cancels[code];
      if (!reg && !can) continue;
      items.push({
        id: p.id, title: p.title, when: p.when, where: p.where,
        status: reg ? "registered" : "cancelled",
        at: (reg || can).at || 0,
        state: P.stateOf(p, R, code)
      });
    }
    items.sort((x, y) => (y.at || 0) - (x.at || 0));
    try { await auditlog.write({ area: "verify", role: "candidate", by: code.toLowerCase(), name: c.name || "", op: "programHistory", label: "Tra lịch sử tham gia đào tạo", kind: "read", status: 200, ok: true, details: { count: items.length }, ip: device.ipOf(req) }); } catch (e) {}
    return reply(context, 200, { ok: true, name: c.name || "", items });
  } catch (e) {
    return reply(context, 500, { ok: false, error: "Lỗi máy chủ, vui lòng thử lại." });
  }
};
