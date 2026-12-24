// Xem kết quả khảo sát SAU ĐÀO TẠO (mã dt-*) ở chế độ CHỈ ĐỌC, ai có đường dẫn đều xem được (không cần đăng nhập).
// Không gồm phiếu đã bị ẩn (excluded); không trả họ tên, mã nhân viên hay thông tin nhân sự của người làm khảo sát.
const { reply, guardConfigured } = require("../_lib/http");
const store = require("../_lib/store");
const ks = require("../_lib/survey");

module.exports = async function (context, req) {
  try {
    if (guardConfigured(context)) return;
    if (req.method !== "GET") return reply(context, 405, { ok: false, error: "Không hỗ trợ." });
    const q = req.query || {}, op = String(q.op || ""), code = String(q.code || "").trim().toLowerCase();
    if (!ks.validCode(code) || code.indexOf("dt-") !== 0) return reply(context, 400, { ok: false, error: "Chỉ xem được khảo sát sau đào tạo." });
    const s = await ks.getSurvey(code);
    if (!s) return reply(context, 404, { ok: false, error: "Không có khảo sát này." });
    if (op === "get") { const auto = await require("../_lib/trainreport").surveyAuto(s).catch(() => null); return reply(context, 200, { ok: true, survey: { auto: auto && { hide: auto.hide, facts: auto.facts }, code: s.code, title: s.title, questions: s.questions, identity: "none", maxResponses: 0 } }); }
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
