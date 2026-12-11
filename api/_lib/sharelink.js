// LINK TRA CỨU SẢN PHẨM CÓ THỜI HẠN (quyền "view": chỉ xem; quyền "edit": xem và chỉnh sửa thông tin sản phẩm, mọi chỉnh sửa đều ghi lịch sử): quản trị viên tạo link riêng cho từng phòng ban; người cầm link vào xem trang Tra cứu
// không cần quét khuôn mặt, đến hết hạn hoặc khi bị thu hồi. CHỈ XEM (không sửa dữ liệu, không vào Học liệu hay mục quản trị).
// Chỉ lưu băm SHA-256 của mã; mã đầy đủ chỉ hiện đúng một lần lúc tạo. Mỗi lần dùng đều kiểm tra lại hạn / thu hồi.
const crypto = require("crypto");
const store = require("./store");
const CK = require("./candcookie");
const KEY = "kt/share-links.json";
const MAX_COOKIE_MS = 12 * 3600 * 1000;
const hash = (t) => crypto.createHash("sha256").update(String(t)).digest("hex");
const clip = (s, n) => String(s == null ? "" : s).replace(/[\r\n\u0000-\u001f]+/g, " ").trim().slice(0, n);
async function all() { const v = await store.get(KEY); return Array.isArray(v) ? v : []; }
const view = (x) => ({ id: x.id, name: x.name, createdAt: x.createdAt, createdBy: x.by, perm: x.perm === "edit" ? "edit" : "view", expiresAt: x.expiresAt, revoked: !!x.revoked, uses: x.uses || 0, lastAt: x.lastAt || 0, visits: (x.visits || []).slice(-20).reverse() });
async function list() { return (await all()).map(view).sort((a, b) => b.createdAt - a.createdAt); }
async function create(name, expiresAt, by, perm) {
  name = clip(name, 80); expiresAt = Number(expiresAt);
  if (!name) return { error: "Nhập tên phòng ban / người nhận link." };
  if (!(expiresAt > Date.now() + 60000)) return { error: "Hạn dùng phải ở tương lai." };
  if (expiresAt > Date.now() + 366 * 86400000) return { error: "Hạn tối đa 1 năm." };
  const token = crypto.randomBytes(24).toString("base64url"), id = crypto.randomBytes(5).toString("hex");
  await store.update(KEY, (cur) => { const l = Array.isArray(cur) ? cur : []; l.push({ id, h: hash(token), perm: perm === "edit" ? "edit" : "view", name, by: clip(by, 80), createdAt: Date.now(), expiresAt, uses: 0 }); return l.slice(-500); });
  return { id, token, expiresAt };
}
async function revoke(id) { let ok = false; await store.update(KEY, (cur) => { const l = Array.isArray(cur) ? cur : []; l.forEach((x) => { if (x.id === id) { x.revoked = true; ok = true; } }); return l; }); return ok; }
const live = (x) => x && !x.revoked && x.expiresAt > Date.now();
async function redeem(token, visit) {
  const h = hash(token); let found = null;
  const l = await all(); const x = l.find((y) => y.h === h);
  if (!live(x)) return null;
  await store.update(KEY, (cur) => { const m = (Array.isArray(cur) ? cur : []).find((y) => y.h === h); if (m) { m.uses = (m.uses || 0) + 1; m.lastAt = Date.now(); if (visit) { m.visits = (m.visits || []).concat([Object.assign({ at: m.lastAt }, visit)]).slice(-40); } } return cur || []; }).catch(() => {});
  return { id: x.id, name: x.name, expiresAt: x.expiresAt };
}
function cookieFor(r) { const age = Math.max(60, Math.floor((Math.min(r.expiresAt, Date.now() + MAX_COOKIE_MS) - Date.now()) / 1000)); return CK.slCookie(r.id, r.name, Date.now() + age * 1000, age); }
// Phiên cho trang Tra cứu: đã quét mặt (kt_hl) hoặc đang cầm link còn hạn (kt_sl). Trả null nếu không có.
async function session(req) {
  const f = CK.hlFromReq(req); if (f) return { code: f.code, name: f.name, via: "face" };
  const s = CK.slFromReq(req); if (!s) return null;
  const x = (await all()).find((y) => y.id === s.id);
  return live(x) ? { code: "LINK-" + x.id, name: "Link: " + x.name, via: "link", perm: x.perm === "edit" ? "edit" : "view" } : null;
}
module.exports = { list, create, revoke, redeem, cookieFor, session };
