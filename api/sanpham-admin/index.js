// Chỉ quản trị viên: nhập dữ liệu sản phẩm từ file Excel (phân tích -> xem trước -> đăng) và đồng bộ sang trợ lí KAI.
const { reply, guardConfigured, requireAjax, requireUserActive } = require("../_lib/http");
const { isAdmin } = require("../_lib/config");
const store = require("../_lib/store");
const PR = require("../_lib/products");

const DRAFT = "kb/products-draft.json";
const sum = (c) => ({ id: c.id, name: c.name, sheet: c.sheet, items: c.items.length, active: c.items.filter((x) => x.active).length, withPrice: c.items.filter((x) => x.price.length).length, activeNoPrice: c.items.filter((x) => x.active && !x.price.length).length, shown: c.shown, hidden: c.hidden,
  sample: c.items.filter((x) => x.active).slice(0, 3).map((x) => ({ model: x.model, name: x.name, status: x.status, price: x.price, fields: x.fields.slice(0, 6) })) });

module.exports = async function (context, req) {
  try {
    if (guardConfigured(context)) return;
    if (!requireAjax(context, req)) return;
    const u = await requireUserActive(context, req);
    if (!u) return;
    if (!isAdmin(u.email)) return reply(context, 403, { ok: false, error: "Bạn không có quyền quản trị." });
    const by = String(u.email).toLowerCase();
    if (req.method === "GET") {
      if (req.query && req.query.feedback) return reply(context, 200, { ok: true, items: await require("../_lib/prodfeedback").list() });
      if (req.query && req.query.editlog) return reply(context, 200, { ok: true, items: await require("../_lib/prodedits").log(300) });
      if (req.query && req.query.links) return reply(context, 200, { ok: true, items: await require("../_lib/sharelink").list() });
      const cur = await PR.load();
      if (req.query && req.query.glossary) {
        const GL = require("../_lib/glossary"), mine = await GL.stored(), all = await GL.merged();
        return reply(context, 200, { ok: true, items: mine.items, fromExcel: all.filter((x) => x.src === "excel").map((x) => ({ t: x.t, x: x.x })), suggest: await GL.suggest(all), updatedAt: mine.updatedAt, by: mine.by });
      }
      const manual = [];(cur.categories || []).forEach((c) => c.items.filter((x) => x.manual).forEach((x) => manual.push({ id: x.id, model: x.model, cat: c.name })));
      return reply(context, 200, { ok: true, manual, updatedAt: cur.updatedAt || 0, file: cur.file || "", by: cur.by || "", categories: (cur.categories || []).map(sum) });
    }
    const b = req.body || {};
    if (b.op === "linkCreate") {
      const r = await require("../_lib/sharelink").create(b.name, b.expiresAt, by, b.perm);
      if (r.error) return reply(context, 400, { ok: false, error: r.error });
      return reply(context, 200, { ok: true, id: r.id, token: r.token, expiresAt: r.expiresAt });
    }
    if (b.op === "feedbackApprove" || b.op === "feedbackReject") {
      const FB = require("../_lib/prodfeedback"), PE = require("../_lib/prodedits"), row = await FB.get(String(b.id || ""));
      if (!row || row.status !== "pending") return reply(context, 404, { ok: false, error: "Phản hồi không còn chờ xử lý (có thể đã được xử lý)." });
      if (b.op === "feedbackReject") { await FB.resolve(row.id, { status: "rejected", doneBy: by, reason: String(b.reason || "").trim().slice(0, 300) }); return reply(context, 200, { ok: true }); }
      const val = String(b.proposed != null ? b.proposed : row.proposed).trim().slice(0, 1500);
      if (!val) return reply(context, 400, { ok: false, error: "Thông tin đúng không được để trống." });
      const base = await PR.loadBase(); let item = null; (base.categories || []).forEach((c) => c.items.forEach((x) => { if (x.id === row.pid) item = x; }));
      if (!item) return reply(context, 404, { ok: false, error: "Sản phẩm không còn trong dữ liệu." });
      try { await PE.applyOne(item, row.pid, row.kind, row.key, val, by + " (duyệt phản hồi của " + row.by + ")"); } catch (e) { return reply(context, 400, { ok: false, error: e.message }); }
      await FB.resolve(row.id, { status: "approved", doneBy: by, applied: val });
      return reply(context, 200, { ok: true });
    }
    if (b.op === "editRevert") {
      const PE = require("../_lib/prodedits"), lg = await PE.log(5000), row = lg.find((x) => x.id === String(b.id || ""));
      if (!row) return reply(context, 404, { ok: false, error: "Không tìm thấy dòng lịch sử." });
      const base = await PR.loadBase(); let item = null; (base.categories || []).forEach((c) => c.items.forEach((x) => { if (x.id === row.pid) item = x; }));
      try { const rows = await PE.revert(item, row.id, by); return reply(context, 200, { ok: true, changed: rows.length }); } catch (e) { return reply(context, 400, { ok: false, error: e.message }); }
    }
    if (b.op === "linkRevoke") return reply(context, 200, { ok: await require("../_lib/sharelink").revoke(String(b.id || "")) });
    if (b.op === "analyze") {
      const r = PR.normalize(b.sheets, b.fileName);
      if (!r.cats.length) return reply(context, 400, { ok: false, error: "Không nhận ra bảng sản phẩm nào trong file (cần có dòng tiêu đề với cột Model / Mã sản phẩm)." });
      const cur = await PR.load(), at = Date.now();
      await store.put(DRAFT, { at, by, cats: r.cats, file: r.file, sheetDate: String(b.sheetDate || "").slice(0, 20) });
      return reply(context, 200, { ok: true, draftAt: at, file: r.file, skipped: r.skipped, categories: r.cats.map(sum), diff: PR.diff(cur, r.cats), hadBefore: !!(cur.categories || []).length });
    }
    if (b.op === "addItem") {
      const r = await PR.addItem(b, by);
      if (r.error) return reply(context, 400, { ok: false, error: r.error });
      return reply(context, 200, r);
    }
    if (b.op === "removeManual") {
      const r = await PR.removeManual(String(b.id || ""), by);
      if (r.error) return reply(context, 400, { ok: false, error: r.error });
      return reply(context, 200, r);
    }
    if (b.op === "saveGlossary") {
      const saved = await require("../_lib/glossary").save(b.items, by);
      return reply(context, 200, { ok: true, count: saved.length });
    }
    if (b.op === "commit") {
      const d = await store.get(DRAFT);
      if (!d || d.at !== Number(b.draftAt)) return reply(context, 409, { ok: false, error: "Bản phân tích đã cũ, hãy chọn lại file." });
      PR.carryManual((await PR.loadBase()).categories, d.cats);
      const saved = await PR.save(d.cats, { file: d.file, sheetDate: d.sheetDate, by });
      const dt = new Date(saved.updatedAt + 7 * 3600e3), dateTxt = String(dt.getUTCDate()).padStart(2, "0") + "/" + String(dt.getUTCMonth() + 1).padStart(2, "0") + "/" + dt.getUTCFullYear();
      const n = await PR.syncKai(d.cats, dateTxt, by);
      return reply(context, 200, { ok: true, kaiDocs: n, categories: d.cats.length, items: d.cats.reduce((a, c) => a + c.items.length, 0) });
    }
    return reply(context, 400, { ok: false, error: "Thao tác không hợp lệ." });
  } catch (e) {
    context.log.error(e);
    return reply(context, 500, { ok: false, error: "Lỗi máy chủ, vui lòng thử lại." });
  }
};
