// PHẢN HỒI DỮ LIỆU SẢN PHẨM CHƯA ĐÚNG: nhân viên bấm nút nhỏ cạnh từng thông tin, điền thông tin đúng -> vào hàng chờ của quản trị viên.
// Quản trị viên xác nhận (áp dụng chỉnh sửa, ghi lịch sử như mọi chỉnh sửa khác) hoặc từ chối kèm lý do. Chưa xác nhận thì dữ liệu hiển thị KHÔNG đổi.
const store = require("./store");
const KEY = "kb/product-feedback.json", MAX = 1500;
const clip = (s, n) => String(s == null ? "" : s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ").trim().slice(0, n);
const KINDS = ["field", "price", "name", "status"];
async function all() { const v = await store.get(KEY); return Array.isArray(v) ? v : []; }
async function add(e) {
  const row = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), at: Date.now(), status: "pending",
    by: clip(e.by, 80), code: clip(e.code, 40), pid: clip(e.pid, 120), model: clip(e.model, 80), kind: KINDS.indexOf(e.kind) >= 0 ? e.kind : "field", key: clip(e.key, 80),
    current: clip(e.current, 1500), proposed: clip(e.proposed, 1500), note: clip(e.note, 500) };
  if (!row.proposed) throw new Error("Vui lòng điền thông tin đúng.");
  if (row.proposed === row.current) throw new Error("Thông tin đúng đang giống thông tin hiện tại.");
  let dup = false;
  await store.update(KEY, (cur) => {
    const l = Array.isArray(cur) ? cur : [];
    if (l.some((x) => x.status === "pending" && x.pid === row.pid && x.kind === row.kind && x.key === row.key && x.code === row.code && x.proposed === row.proposed)) { dup = true; return l; }
    if (l.filter((x) => x.status === "pending").length >= 500) throw new Error("Có quá nhiều phản hồi đang chờ xử lý, vui lòng liên hệ quản trị viên.");
    l.push(row); return l.length > MAX ? l.slice(-MAX) : l;
  });
  return { row, dup };
}
async function list() { const l = await all(); return l.filter((x) => x.status === "pending").reverse().concat(l.filter((x) => x.status !== "pending").slice(-60).reverse()); }
async function resolve(id, patch) {
  let out = null;
  await store.update(KEY, (cur) => { const l = Array.isArray(cur) ? cur : []; const r = l.find((x) => x.id === id && x.status === "pending"); if (r) { Object.assign(r, patch, { doneAt: Date.now() }); out = r; } return l; });
  return out;
}
async function get(id) { return (await all()).find((x) => x.id === id) || null; }
module.exports = { add, list, resolve, get, all, KINDS };
