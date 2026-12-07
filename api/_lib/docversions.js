// Lưu PHIÊN BẢN tài liệu (outline, bộ slide) lên Google Drive, tự động mỗi lần lưu hoặc AI soạn xong; máy chủ chỉ giữ bản đang làm việc.
// Mỗi phiên bản gồm: một file JSON (để khôi phục đúng nguyên trạng) và một Google Docs đọc được (để xem, chia sẻ).
// Thư mục: "Lưu KH" / "Phiên bản tài liệu". Tên file: "<tiêu đề> | <loại> | <mã> | <ngày giờ>".
// Chống rác: bỏ qua nếu nội dung y hệt bản trước hoặc mới lưu cách chưa tới 90 giây (nội dung mới nhất vẫn được lưu ở lần kế tiếp).
const crypto = require("crypto");
const gd = require("./gdrive");
const store = require("./store");
const SUB = "Phiên bản tài liệu", GAP = 90 * 1000;
const KIND = { outline: "Outline", deck: "Slide" };
const pad = (n) => String(n).padStart(2, "0");
function stamp(d) { d = new Date(d.getTime() + 7 * 3600 * 1000); return d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate()) + " " + pad(d.getUTCHours()) + "h" + pad(d.getUTCMinutes()); }
const safe = (v) => String(v || "").replace(/[|\\/:*?"<>\n\r]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 70);
function readable(kind, title, data) {
  if (kind === "outline") return String(data.text || "");
  const sl = (data.deck && data.deck.slides) || [];
  return sl.map((x, i) => (i + 1) + ". " + [x.title, x.sub].filter(Boolean).join(" - ") + "\n" + (x.bullets || []).map((b) => "  - " + b).join("\n") + (x.notes ? "\n  Ghi chú: " + x.notes : "")).join("\n\n");
}
// data: outline => { text, title }, deck => { deck }. Trả { saved, reason }.
async function save({ kind, id, title, data, by }) {
  try {
    if (!KIND[kind] || !id || !(await gd.ready())) return { saved: false, reason: "no-drive" };
    const body = JSON.stringify(data), hash = crypto.createHash("sha1").update(body).digest("hex"), key = "kt/ver/" + kind + "-" + id + ".json";
    const last = await store.get(key).catch(() => null), now = Date.now();
    if (last && last.hash === hash) return { saved: false, reason: "same" };
    if (last && now - (last.at || 0) < GAP) return { saved: false, reason: "recent" };
    const sub = await gd.ensureSub(SUB), nm = safe(title) + " | " + KIND[kind] + " | " + id + " | " + stamp(new Date(now));
    await gd.upload({ name: nm + ".json", buffer: Buffer.from(JSON.stringify({ kind, id, title, by: by || "", at: now, data })), mime: "application/json", parentId: sub });
    try { await gd.upload({ name: nm, buffer: Buffer.from(readable(kind, title, data), "utf8"), mime: "text/plain", convertTo: "application/vnd.google-apps.document", parentId: sub }); } catch (e) { /* bản đọc được là phụ */ }
    await store.put(key, { hash, at: now });
    return { saved: true };
  } catch (e) { return { saved: false, reason: "error" }; }
}
// Danh sách phiên bản của một tài liệu (mới nhất trước).
async function list(kind, id) {
  const sub = await gd.ensureSub(SUB), files = await gd.listFolder(sub, 0, 400);
  const tag = " | " + KIND[kind] + " | " + id + " | ";
  return files.filter((f) => f.mimeType === "application/json" && f.name.indexOf(tag) > 0).sort((a, b) => String(b.modifiedTime).localeCompare(String(a.modifiedTime))).slice(0, 40)
    .map((f) => ({ fileId: f.id, name: f.name.replace(/\.json$/, "").split(" | ").pop(), modifiedTime: f.modifiedTime }));
}
async function get(fileId) {
  const sub = await gd.ensureSub(SUB), files = await gd.listFolder(sub, 0, 400), f = files.find((x) => x.id === String(fileId));
  if (!f) return null;
  const t = await gd.readText(f); try { return JSON.parse(t); } catch (e) { return null; }
}
module.exports = { save, list, get, SUB };
