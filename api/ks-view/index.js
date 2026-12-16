// Xem kết quả khảo sát SAU ĐÀO TẠO (mã dt-*) ở chế độ CHỈ ĐỌC cho quản trị viên và tài khoản quản lí.
// Không gồm phiếu đã bị ẩn (excluded); không trả họ tên, mã nhân viên hay thông tin nhân sự của người làm khảo sát.
const { reply, guardConfigured, requireUserActive } = require("../_lib/http");
const { isAdmin } = require("../_lib/config");
const store = require("../_lib/store");
const quiz = require("../_lib/quiz");
const ks = require("../_lib/survey");
const perms = require("../_lib/perms");

module.exports = async function (context, req) {
  try {
    if (guardConfigured(context)) return;
    if (req.method !== "GET") return reply(context, 405, { ok: false, error: "Không hỗ trợ." });
    const u = await requireUserActive(context, req);
    if (!u) return;
    if (!isAdmin(u.email)) {
      const vw = await quiz.findViewer(u.email);
      if (!vw || !perms.can(vw, "viewSurvey")) return reply(context, 403, { ok: false, error: "Tài khoản này chưa được cấp quyền xem kết quả khảo sát. Hãy liên hệ quản trị viên." });
    }
    const q = req.query || {}, op = String(q.op || ""), code = String(q.code || "").trim().toLowerCase();
    if (!ks.validCode(code) || code.indexOf("dt-") !== 0) return reply(context, 400, { ok: false, error: "Chỉ xem được khảo sát sau đào tạo." });
    const s = await ks.getSurvey(code);
    if (!s) return reply(context, 404, { ok: false, error: "Không có khảo sát này." });
    if (op === "get") return reply(context, 200, { ok: true, survey: { code: s.code, title: s.title, questions: s.questions, identity: "none", maxResponses: 0 } });
    if (op === "results") {
      const prefix = ks.respPrefix(code), names = await store.list(prefix), rows = [];
      for (let i = 0; i < names.length; i += 25) {
        const part = await Promise.all(names.slice(i, i + 25).map((n) => store.get(n).catch(() => null)));
        part.forEach((x, k) => { if (x && !x.excluded) rows.push({ id: String(i + k), submittedAt: x.submittedAt, ms: x.ms || 0, answers: x.answers || {}, others: x.others || {} }); });
      }
      rows.sort((a, b) => a.submittedAt - b.submittedAt);
      return reply(context, 200, { ok: true, rows });
    }
    return reply(context, 400, { ok: false, error: "Thao tác không hợp lệ." });
  } catch (e) {
    context.log.error(e);
    return reply(context, 500, { ok: false, error: "Lỗi máy chủ." });
  }
};
