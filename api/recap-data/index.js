// Nạp BẢN CHỤP điểm danh các buổi đào tạo (đọc từ các bảng điểm danh trên Google Drive) cho "Hành trình 2026" (chỉ ADMIN_EMAILS).
// Không có kết nối máy-máy với Drive: quản trị viên gửi lên danh sách buổi học + mã NV có mặt. Chỉ lưu tên buổi, ngày, mã NV.
// op "putDrive": thay toàn bộ bản chụp · op "stat": xem bản chụp hiện có · op "drop": xoá bản chụp.
const { reply, guardConfigured, requireAjax, requireUserActive } = require("../_lib/http");
const { isAdmin } = require("../_lib/config");
const store = require("../_lib/store");
const auditlog = require("../_lib/auditlog");
const DKEY = require("../_lib/recap").DRIVE_KEY;

const clip = (s, n) => String(s == null ? "" : s).replace(/[\r\n\u0000-\u001f]+/g, " ").trim().slice(0, n);

module.exports = async function (context, req) {
  try {
    if (guardConfigured(context)) return;
    if (req.method !== "POST") return reply(context, 405, { ok: false, error: "Phương thức không hợp lệ." });
    if (!requireAjax(context, req)) return;
    const u = await requireUserActive(context, req);
    if (!u) return;
    if (!isAdmin(u.email)) return reply(context, 403, { ok: false, error: "Bạn không có quyền quản trị." });
    const b = req.body || {};
    if (b.op === "stat") {
      const dv = (await store.get(DKEY)) || null;
      return reply(context, 200, { ok: true, has: !!dv, at: dv ? dv.at : 0, sessions: dv ? dv.sessions.length : 0, people: dv ? new Set([].concat.apply([], dv.sessions.map((x) => x.codes))).size : 0 });
    }
    if (b.op === "views") {
      const pv = await require("../_lib/recap").views();
      const list = Object.keys(pv).map((code) => Object.assign({ code }, pv[code])).sort((a, b) => (b.last || 0) - (a.last || 0));
      return reply(context, 200, { ok: true, list, total: list.length });
    }
    if (b.op === "nySend") {   // thư chúc mừng năm mới 2027: gửi một lượt (~20 giây), gọi lại đến khi remaining = 0
      const r = await require("../_lib/newyear").run({ ms: 20000 });
      if (r && r.sent) await auditlog.write({ area: "admin", role: "admin", by: u.email, op: "newyearMail", label: "Gửi thư chúc mừng năm mới 2027", kind: "write", status: 200, ok: true, details: { sent: r.sent, failed: r.failed, remaining: r.remaining } });
      return reply(context, 200, Object.assign({ ok: true }, r));
    }
    if (b.op === "drop") {
      await store.put(DKEY, null);
      await auditlog.write({ area: "admin", role: "admin", by: u.email, op: "recapDataDrop", label: "Xoá bản chụp điểm danh (Drive) cho Hành trình 2026", kind: "write", status: 200, ok: true, details: {} });
      return reply(context, 200, { ok: true });
    }
    if (b.op === "putDrive") {
      if (!Array.isArray(b.sessions) || !b.sessions.length || b.sessions.length > 2000) return reply(context, 400, { ok: false, error: "Dữ liệu không hợp lệ." });
      const sessions = [];
      for (const x of b.sessions) {
        const title = clip(x && x.title, 150), date = /^\d{4}-\d{2}(-\d{2})?$/.test(String(x && x.date || "")) ? x.date : "";
        const codes = Array.from(new Set((Array.isArray(x && x.codes) ? x.codes : []).map((c) => clip(c, 30).toUpperCase()).filter((c) => /^[A-Z0-9]{5,30}$/.test(c)))).slice(0, 3000);
        if (title && date && codes.length) sessions.push({ title, date, codes, src: clip(x.src, 150) });
      }
      if (!sessions.length) return reply(context, 400, { ok: false, error: "Không có buổi học hợp lệ." });
      await store.put(DKEY, { v: 1, at: Date.now(), by: u.email, sessions });
      await auditlog.write({ area: "admin", role: "admin", by: u.email, op: "recapDrivePut", label: "Nạp bản chụp điểm danh (Google Drive) cho Hành trình 2026", kind: "write", status: 200, ok: true, details: { sessions: sessions.length } });
      return reply(context, 200, { ok: true, sessions: sessions.length });
    }
    return reply(context, 400, { ok: false, error: "Thao tác không hợp lệ." });
  } catch (e) {
    context.log.error("recap-data", e && e.message);
    return reply(context, 500, { ok: false, error: "Có lỗi xảy ra, thử lại sau." });
  }
};
