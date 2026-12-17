// Số bán theo tháng của PCs GT (file "KPI PGGT"): chỉ quản trị viên (ADMIN_EMAILS).
// Tách khỏi kt-sales (Salerep GT) để nạp file PCs không ghi đè số liệu Salerep cùng tháng.
// Lưu mỗi tháng một tệp kt/sales-pcs/YYYY-MM.json trong kho lưu trữ (KHÔNG để số liệu nhân sự trong repo). Xoá = ghi dấu xoá.
const { reply, guardConfigured, requireAjax, requireUserActive } = require("../_lib/http");
const { isAdmin } = require("../_lib/config");
const store = require("../_lib/store");

const PREFIX = "kt/sales-pcs/";
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const MAX_ROWS = 1000;
const s = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, n || 120);
const n = (v) => { const x = Number(v); return v == null || v === "" || !isFinite(x) ? null : Math.round(x * 1e6) / 1e6; };

function clean(b) {
  const month = s(b.month, 7);
  if (!MONTH.test(month)) throw new Error("Tháng không hợp lệ.");
  if (!Array.isArray(b.rows) || !b.rows.length) throw new Error("Không có dòng dữ liệu nào.");
  if (b.rows.length > MAX_ROWS) throw new Error("Quá nhiều dòng (tối đa " + MAX_ROWS + ").");
  const seen = {};
  const rows = b.rows.map((r) => {
    r = r || {};
    return { code: s(r.code, 30).toUpperCase(), name: s(r.name, 80), kv: s(r.kv, 30), qlpg: s(r.qlpg, 80), shopCode: s(r.shopCode, 30), shop: s(r.shop, 160),
      area: s(r.area, 60), cls: s(r.cls, 10), joinDate: /^\d{4}-\d{2}-\d{2}$/.test(r.joinDate || "") ? r.joinDate : "", target: n(r.target), actual: n(r.actual) || 0 };
  }).filter((r) => r.code && !seen[r.code] && (seen[r.code] = 1));
  if (!rows.length) throw new Error("Không có dòng nhân viên hợp lệ (cần Mã PCs).");
  return { v: 1, month, title: s(b.title, 160), rows, source: { file: s(b.fileName, 200) } };
}

function summary(d) {
  const t = d.rows.reduce((a, r) => a + (r.target || 0), 0), act = d.rows.reduce((a, r) => a + (r.actual || 0), 0);
  return { month: d.month, title: d.title, count: d.rows.length, target: t, actual: act, updatedAt: d.updatedAt || 0, by: d.by || "", file: (d.source && d.source.file) || "" };
}

async function loadAll() {
  const out = {};
  const names = await store.list(PREFIX);
  const docs = await Promise.all(names.filter((x) => /\d{4}-\d{2}\.json$/.test(x)).map((x) => store.get(x).catch(() => null)));
  docs.forEach((d) => { if (d && MONTH.test(d.month)) { if (d.deleted) delete out[d.month]; else out[d.month] = d; } });
  return out;
}

module.exports = require("../_lib/auditlog").wrap(async function (context, req) {
  try {
    if (guardConfigured(context)) return;
    const u = await requireUserActive(context, req);
    if (!u) return;
    if (!isAdmin(u.email)) return reply(context, 403, { ok: false, error: "Bạn không có quyền quản trị." });

    if (req.method === "GET") {
      const q = req.query || {}, op = q.op || "list";
      const all = await loadAll();
      if (op === "list") return reply(context, 200, { ok: true, months: Object.keys(all).sort().reverse().map((m) => summary(all[m])) });
      if (op === "month") {
        const m = s(q.m, 7);
        if (!all[m]) return reply(context, 404, { ok: false, error: "Chưa có dữ liệu tháng này." });
        return reply(context, 200, { ok: true, data: all[m] });
      }
      if (op === "byEmp") { // cho trang Hồ sơ nhân viên: kết quả từng tháng của mỗi mã PCs (cùng dạng với kt-sales)
        const months = Object.keys(all).sort(), emp = {};
        months.forEach((m) => all[m].rows.forEach((r) => {
          (emp[r.code] = emp[r.code] || []).push({ month: m, target: r.target, actual: r.actual || 0, asmName: r.qlpg, kv: r.kv, npp: r.shop, mien: "", elapsed: null });
        }));
        return reply(context, 200, { ok: true, months, emp });
      }
      return reply(context, 400, { ok: false, error: "Thao tác không hợp lệ." });
    }

    if (!requireAjax(context, req)) return;
    const b = (req.body && typeof req.body === "object") ? req.body : {};
    if (b.op === "saveMonth") {
      let doc;
      try { doc = clean(b.data || {}); } catch (e) { return reply(context, 400, { ok: false, error: e.message }); }
      doc.updatedAt = Date.now(); doc.by = String(u.email).toLowerCase();
      await store.put(PREFIX + doc.month + ".json", doc);
      return reply(context, 200, { ok: true, month: doc.month, count: doc.rows.length });
    }
    if (b.op === "deleteMonth") {
      const m = s(b.month, 7);
      if (!MONTH.test(m)) return reply(context, 400, { ok: false, error: "Tháng không hợp lệ." });
      await store.put(PREFIX + m + ".json", { v: 1, month: m, deleted: true, updatedAt: Date.now(), by: String(u.email).toLowerCase() });
      return reply(context, 200, { ok: true, month: m });
    }
    return reply(context, 400, { ok: false, error: "Thao tác không hợp lệ." });
  } catch (e) {
    context.log.error(e);
    return reply(context, 500, { ok: false, error: "Lỗi máy chủ, vui lòng thử lại." });
  }
}, "sales");
