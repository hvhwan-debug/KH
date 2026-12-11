// NHẬT KÝ TRUY CẬP: mọi lượt vào các trang của hệ thống (trang làm bài, xác thực kết quả, lịch sử, kết quả, tài liệu, đăng ký, Học liệu, Tra cứu sản phẩm) và thao tác trên Học liệu / Tra cứu sản phẩm: ai vào trang nào, tìm gì, mở tài liệu / sản phẩm / giấy chứng nhận nào, hỏi trợ lí gì.
// - Người đã xác thực (cookie kt_hl của Học liệu / Tra cứu, hoặc cookie thí sinh): ghi theo mã nhân viên. Người chưa xác thực (chỉ thấy cổng quét mặt): ghi ẩn danh theo IP + thiết bị.
// - Cùng người + cùng thao tác + cùng đối tượng trong 2 phút: gộp một dòng, tăng số lần. Chỉ giữ MAX dòng gần nhất.
// Lỗi ghi sổ không bao giờ làm hỏng thao tác chính.
const store = require("./store");
const device = require("./device");
const CK = require("./candcookie");

const KEY = "kt/activity-log.json";
const MAX = 30000;
const MERGE_MS = 2 * 60 * 1000;
const PAGES = ["hoclieu", "sanpham", "lambai", "xacthuc", "lichsu", "ketqua", "tailieu", "dangky"];
const ACTIONS = ["view", "gate", "search", "filter", "open", "cert", "compare", "ai", "download", "leave", "edit", "feedback"];
const clip = (s, n) => String(s == null ? "" : s).replace(/[\r\n\u0000-\u001f]+/g, " ").trim().slice(0, n);

async function write(req, e) {
  try {
    const page = PAGES.indexOf(e.page) >= 0 ? e.page : "", action = ACTIONS.indexOf(e.action) >= 0 ? e.action : "";
    if (!page || !action) return;
    const who = CK.hlFromReq(req) || (() => { const l = CK.slFromReq(req); return l ? { code: "LINK-" + l.id, name: "Link: " + l.name } : null; })() || (() => { const c = CK.candFromReq(req); return c ? { code: c.code, name: "" } : null; })(), d = device.capture(req, null, "view");
    const row = { at: Date.now(), page, action, target: clip(e.target, 120), detail: clip(e.detail, 200), code: who ? String(who.code).toUpperCase() : "", name: who ? clip(who.name, 80) : "",
      ip: d.ip || "", dev: [d.type, d.os, d.browser].filter(Boolean).join(" · ").slice(0, 80), n: 1 };
    await store.update(KEY, (cur) => {
      const list = Array.isArray(cur) ? cur : [];
      for (let i = list.length - 1; i >= 0 && i >= list.length - 300; i--) {
        const x = list[i];
        if (row.at - x.at > MERGE_MS) break;
        if (x.code === row.code && x.ip === row.ip && x.page === row.page && x.action === row.action && x.target === row.target) { x.n = (x.n || 1) + 1; x.at = row.at; if (row.detail) x.detail = row.detail; return list; }
      }
      list.push(row);
      return list.length > MAX ? list.slice(-MAX) : list;
    });
  } catch (err) { /* không chặn luồng chính */ }
}
async function read() { return (await store.get(KEY)) || []; }
module.exports = { write, read, PAGES, ACTIONS };
