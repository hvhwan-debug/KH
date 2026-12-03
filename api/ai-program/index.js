// AI soạn khoá học cho quản trị viên: hiểu lệnh tiếng Việt -> đề xuất tạo/sửa chương trình (CHƯA ghi). Chỉ khi admin bấm "Áp dụng" (op=apply) mới lưu.
const { reply, guardConfigured, requireAjax, requireUserActive } = require("../_lib/http");
const { isAdmin } = require("../_lib/config");
const programs = require("../_lib/programs");
const llm = require("../_lib/llm");

const pad = (n) => String(n).padStart(2, "0");
const vn = (ms) => { if (!ms) return ""; const d = new Date(ms + 7 * 3600e3); return d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate()) + " " + pad(d.getUTCHours()) + ":" + pad(d.getUTCMinutes()); };
const toMs = (s) => { const m = /^(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})$/.exec(String(s || "").trim()); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) - 7 * 3600e3 : 0; };
const LABEL = { title: "Tên", startAt: "Bắt đầu", endAt: "Kết thúc", where: "Hình thức / địa điểm", capacity: "Số chỗ tối đa", audience: "Đối tượng", target: "Chức danh được đăng ký", speaker: "Người giảng", tagline: "Khẩu hiệu", desc: "Mô tả", status: "Trạng thái" };

// Đổi giờ bắt đầu mà không nói giờ kết thúc: giữ nguyên độ dài buổi học.
function keepLen(f, old) { if (f.startAt && !f.endAt && old.startAt && old.endAt > old.startAt) f.endAt = f.startAt + (old.endAt - old.startAt); return f; }
function norm(f) {
  const o = {}; f = f && typeof f === "object" ? f : {};
  ["title", "where", "audience", "speaker", "tagline", "desc"].forEach((k) => { if (typeof f[k] === "string" && f[k].trim()) o[k] = f[k].trim().slice(0, k === "desc" ? 2000 : 200); });
  ["startAt", "endAt"].forEach((k) => { if (f[k] != null && f[k] !== "") { const v = typeof f[k] === "number" ? f[k] : toMs(f[k]); if (v > 1e12) o[k] = v; } });
  if (f.capacity != null && f.capacity !== "") { const c = Math.round(Number(f.capacity)); if (isFinite(c) && c >= 0 && c <= 100000) o.capacity = c; }
  if (Array.isArray(f.target)) o.target = f.target.map((x) => String(x).toUpperCase().replace(/\s+/g, "")).filter((x) => /^[A-Z0-9]{1,12}$/.test(x)).slice(0, 12);
  if (f.status === "open" || f.status === "closed") o.status = f.status;
  return o;
}
const show = (k, v, p) => k === "startAt" || k === "endAt" ? (v ? vn(v).replace(/^(\d{4})-(\d\d)-(\d\d)/, "$3/$2/$1") : "") : k === "target" ? (v || []).join(", ") || "tất cả" : k === "capacity" ? (v ? String(v) : "không giới hạn") : k === "status" ? (v === "closed" ? "Đã đóng" : "Đang mở") : String(v == null ? "" : v);

const SYSTEM = "Bạn giúp quản trị viên lập hoặc sửa chương trình đào tạo nội bộ từ lệnh tiếng Việt. CHỈ trả về MỘT đối tượng JSON, không văn bản khác, dạng: " +
  '{"action":"create|update|deck|none","id":"mã chương trình khi sửa","fields":{"title":"","startAt":"YYYY-MM-DD HH:mm","endAt":"YYYY-MM-DD HH:mm","where":"","capacity":0,"audience":"","target":["SR1"],"speaker":"","tagline":"","desc":"","status":"open|closed"},"message":"1-2 câu tiếng Việt, lịch sự, nói bạn định làm gì hoặc hỏi lại điều còn thiếu"}. ' +
  "Chỉ đưa vào fields những trường được yêu cầu (khi sửa: chỉ trường thay đổi). Giờ theo múi giờ Việt Nam, 24 giờ. Tính ngày tương đối (thứ Sáu tuần sau, ngày mai...) từ HÔM NAY. Khi sửa phải dùng đúng id trong danh sách; nếu không rõ chương trình nào hoặc thiếu tên/giờ bắt đầu khi tạo mới thì action là none và hỏi lại trong message. Không tự bịa người giảng, địa điểm hay số chỗ nếu không được nói. Có thể viết mô tả (desc) ngắn 2-4 câu khi được yêu cầu. Hạn đăng ký hệ thống tự đặt, không cần điền. Khi người dùng muốn soạn outline, giáo án, nội dung bài giảng hoặc slide: action là deck, thêm \"deck\":{\"topic\":\"chủ đề/yêu cầu nêu trong lệnh\",\"minutes\":60,\"audience\":\"\"} và id của chương trình nếu lệnh nhắc đến chương trình có trong danh sách (không có thì để id rỗng); không cần điền fields.";

module.exports = async function (context, req) {
  try {
    if (guardConfigured(context)) return;
    if (req.method !== "POST") return reply(context, 405, { ok: false, error: "Phương thức không hợp lệ." });
    if (!requireAjax(context, req)) return;
    const u = await requireUserActive(context, req);
    if (!u) return;
    if (!isAdmin(u.email)) return reply(context, 403, { ok: false, error: "Bạn không có quyền quản trị." });
    const b = req.body || {}, by = String(u.email).toLowerCase();
    const list = await programs.list();

    if (b.op === "apply") {
      const f = norm(b.fields);
      if (b.action === "update") {
        const old = list.find((p) => p.id === String(b.id || ""));
        if (!old) return reply(context, 404, { ok: false, error: "Chương trình không còn tồn tại." });
        keepLen(f, old);
        const r = await programs.save(Object.assign({}, old, f), old.by || by);
        return r.error ? reply(context, 400, { ok: false, error: r.error }) : reply(context, 200, { ok: true, program: { id: r.program.id, title: r.program.title } });
      }
      if (b.action === "create") {
        if (!f.title || !f.startAt) return reply(context, 400, { ok: false, error: "Cần có tên và giờ bắt đầu." });
        if (f.startAt && !f.endAt) f.endAt = f.startAt + 90 * 60000;
        const r = await programs.save(Object.assign({ live: true, status: "open" }, f), by);
        return r.error ? reply(context, 400, { ok: false, error: r.error }) : reply(context, 200, { ok: true, program: { id: r.program.id, title: r.program.title } });
      }
      return reply(context, 400, { ok: false, error: "Thao tác không hợp lệ." });
    }

    const q = String(b.question || "").trim().slice(0, 1200);
    if (!q) return reply(context, 400, { ok: false, error: "Hãy nhập lệnh." });
    const brief = list.slice(-40).map((p) => ({ id: p.id, title: p.title, start: vn(p.startAt), end: vn(p.endAt), where: p.where, capacity: p.capacity || 0, audience: p.audience, target: p.target, speaker: p.speaker, status: p.status, desc: String(p.desc || "").slice(0, 200) }));
    const hist = (Array.isArray(b.history) ? b.history : []).slice(-4).map((m) => ({ role: m && m.role === "assistant" ? "assistant" : "user", content: String((m && m.content) || "").slice(0, 800) }));
    let text = "";
    try { text = await llm.chat([{ role: "system", content: SYSTEM + "\n\nHÔM NAY: " + vn(Date.now()) + " (giờ VN)\nDANH SÁCH CHƯƠNG TRÌNH:\n" + JSON.stringify(brief).slice(0, 14000) }].concat(hist, [{ role: "user", content: q }]), { max_tokens: 900, temperature: 0.2, timeoutMs: 40000 }); }
    catch (e) { return reply(context, 503, { ok: false, error: e && e.status === 503 ? "Chưa cấu hình AI cho hệ thống." : "AI đang bận, thử lại sau ít phút." }); }
    let j = null; try { const m = /\{[\s\S]*\}/.exec(text); j = m && JSON.parse(m[0]); } catch (e) { j = null; }
    if (!j) return reply(context, 200, { ok: true, action: "none", message: "Xin lỗi, tôi chưa hiểu rõ lệnh. Bạn nói lại giúp tôi, ví dụ: \"Tạo khoá Kỹ năng thuyết trình 14h thứ Sáu tuần sau, 30 chỗ\"." });
    const fields = norm(j.fields), message = String(j.message || "").slice(0, 400);
    if (j.action === "deck") {
      const d = j.deck && typeof j.deck === "object" ? j.deck : {}, pg = list.find((p) => p.id === String(j.id || ""));
      const topic = String(d.topic || "").trim().slice(0, 300);
      if (!pg && !topic) return reply(context, 200, { ok: true, action: "none", message: message || "Bạn muốn soạn slide cho khoá nào, hoặc về chủ đề gì ạ?" });
      return reply(context, 200, { ok: true, action: "deck", id: pg ? pg.id : "", name: pg ? pg.title : "", topic, minutes: Math.max(10, Math.min(480, Math.round(Number(d.minutes)) || 60)), audience: String(d.audience || "").trim().slice(0, 200), message });
    }
    if (j.action === "update") {
      const old = list.find((p) => p.id === String(j.id || ""));
      if (!old) return reply(context, 200, { ok: true, action: "none", message: message || "Bạn muốn sửa chương trình nào ạ?" });
      keepLen(fields, old);
      const changes = Object.keys(fields).filter((k) => JSON.stringify(fields[k]) !== JSON.stringify(old[k])).map((k) => ({ label: LABEL[k], from: show(k, old[k]), to: show(k, fields[k]) }));
      if (!changes.length) return reply(context, 200, { ok: true, action: "none", message: "Thông tin này đã đúng như hiện tại, không cần thay đổi gì ạ." });
      return reply(context, 200, { ok: true, action: "update", id: old.id, name: old.title, fields, changes, message });
    }
    if (j.action === "create") {
      if (!fields.title || !fields.startAt) return reply(context, 200, { ok: true, action: "none", message: message || "Bạn cho tôi xin tên và giờ bắt đầu của khoá học nhé." });
      if (!fields.endAt) fields.endAt = fields.startAt + 90 * 60000;
      const changes = Object.keys(fields).map((k) => ({ label: LABEL[k], from: "", to: show(k, fields[k]) }));
      return reply(context, 200, { ok: true, action: "create", fields, changes, message });
    }
    return reply(context, 200, { ok: true, action: "none", message: message || "Bạn nói rõ hơn giúp tôi nhé." });
  } catch (e) {
    context.log.error("ai-program", e && e.message);
    return reply(context, 500, { ok: false, error: "Có lỗi, thử lại sau." });
  }
};
