// Duyệt quyền xem "Lịch sử tham gia đào tạo" cho người MỚI lưu khuôn mặt qua trang lịch sử (xác định bằng mã NV + email).
// Người mới lưu mặt ở đây ở trạng thái "pending" cho tới khi quản trị viên duyệt; chưa duyệt thì quét mặt cũng không xem được.
// Người KHÔNG có bản ghi (đã có khuôn mặt từ trước) không bị ảnh hưởng.
const store = require("./store");
const KEY = "program-history/approval.json";
const norm = (c) => String(c || "").trim().toLowerCase();
async function all() { const d = await store.get(KEY); return d && typeof d === "object" && !Array.isArray(d) ? d : {}; }
async function get(code) { return (await all())[norm(code)] || null; }
async function setPending(code, name) {
  await store.update(KEY, (cur) => { const d = cur && typeof cur === "object" && !Array.isArray(cur) ? cur : {}; d[norm(code)] = { status: "pending", at: Date.now(), name: String(name || "").slice(0, 80) }; return d; });
}
async function decide(code, approve, by) {
  let hit = false;
  await store.update(KEY, (cur) => { const d = cur && typeof cur === "object" && !Array.isArray(cur) ? cur : {}; const k = norm(code); if (d[k]) { hit = true; d[k] = Object.assign({}, d[k], { status: approve ? "approved" : "rejected", decidedAt: Date.now(), by: String(by || "").slice(0, 80) }); } return d; });
  return hit;
}
module.exports = { all, get, setPending, decide, norm };
