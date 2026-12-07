// AI tự quét tài liệu sản phẩm trong các thư mục Google Drive được chỉ định, đưa vào kho kiến thức (mỗi file một tài liệu "[Drive] ...").
// CHỈ quét thư mục anh/chị chỉ định (không quét thư mục xuất dữ liệu "Lưu KH", vì ở đó có kết quả và danh sách nhân sự).
// Chạy: mỗi khi AI soạn bài giảng (nếu lần quét trước đã quá 6 giờ), mỗi ngày theo lịch, và khi bấm "Quét ngay".
const store = require("./store");
const kb = require("./kai-kb");
const gd = require("./gdrive");

const KEY = "kt/driveknow.json", MAX_FILES = 40;
const FRESH_MS = 6 * 3600e3;
const parseFolder = (v) => { const s = String(v || "").trim(); const m = /folders\/([A-Za-z0-9_-]{10,})/.exec(s) || /[?&]id=([A-Za-z0-9_-]{10,})/.exec(s); return m ? m[1] : (/^[A-Za-z0-9_-]{10,}$/.test(s) ? s : ""); };
async function getSettings() { const d = (await store.get(KEY)) || {}; return { folders: Array.isArray(d.folders) ? d.folders.slice(0, 10) : [], lastScan: d.lastScan || 0, last: d.last || null }; }
async function saveFolders(list) {
  const f = Array.from(new Set((Array.isArray(list) ? list : String(list || "").split(/[\s,;]+/)).map(parseFolder).filter(Boolean))).slice(0, 10);
  const cur = await getSettings(); await store.put(KEY, Object.assign({}, cur, { folders: f })); return f;
}
let running = false;
async function scan(opt) {
  const st = await getSettings();
  if (!st.folders.length) return { ok: false, error: "Chưa chỉ định thư mục Drive nào để quét." };
  if (!(await gd.ready())) return { ok: false, error: "Chưa kết nối Google Drive." };
  if (running) return { ok: false, error: "Đang quét, thử lại sau ít phút." };
  running = true;
  const t0 = Date.now(), budget = (opt && opt.budgetMs) || 90000, res = { ok: true, added: 0, updated: 0, unchanged: 0, removed: 0, skipped: [], errors: [], files: 0 };
  try {
    const found = []; let listOk = true;
    for (const fid of st.folders) {
      try { (await gd.listFolder(fid, 2, MAX_FILES)).forEach((f) => found.push(f)); }
      catch (e) { listOk = false; res.errors.push("Thư mục " + fid.slice(0, 8) + "…: " + String((e && e.message) || e).slice(0, 140)); }
    }
    res.files = found.length;
    let docs = await kb.getDocs(); const now = Date.now();
    for (const f of found.slice(0, MAX_FILES)) {
      if (Date.now() - t0 > budget) { res.skipped.push(f.name + " (hết thời gian, sẽ quét lần sau)"); continue; }
      const old = docs.find((x) => x.source === "drive:" + f.id);
      if (old && old.driveMod && old.driveMod === f.modifiedTime) { res.unchanged++; continue; }
      let text = null;
      try { text = await gd.readText(f); } catch (e) { res.errors.push(f.name + ": " + String((e && e.message) || e).slice(0, 100)); continue; }
      if (text == null) { res.skipped.push(f.name + " (định dạng chưa đọc được, hãy để dạng Google Docs hoặc dùng tài khoản dịch vụ cho Word/PDF)"); continue; }
      if (text.length < 40) { res.skipped.push(f.name + " (gần như không có chữ)"); continue; }
      const title = ("[Drive] " + f.name).slice(0, 150), body = (text + "\nNguồn: " + (f.link || f.name)).slice(0, 60000);
      if (old) { Object.assign(old, { title, text: body, updatedAt: now, updatedBy: "auto-drive", driveMod: f.modifiedTime }); res.updated++; }
      else { docs.unshift({ id: "doc" + now.toString(36) + require("crypto").randomBytes(3).toString("hex"), createdAt: now, title, text: body, enabled: true, source: "drive:" + f.id, drive: true, driveMod: f.modifiedTime, updatedAt: now, updatedBy: "auto-drive" }); res.added++; }
    }
    if (listOk && !res.skipped.some((x) => /hết thời gian/.test(x))) { // file đã bị xoá khỏi Drive thì gỡ khỏi kho
      const ids = new Set(found.map((f) => "drive:" + f.id)), keep = docs.filter((d) => !(d.drive && d.source && !ids.has(d.source)));
      res.removed = docs.length - keep.length; docs = keep;
    }
    await kb.saveDocs(docs);
    await store.put(KEY, Object.assign({}, st, { lastScan: Date.now(), last: { added: res.added, updated: res.updated, unchanged: res.unchanged, removed: res.removed, errors: res.errors.slice(0, 5), skipped: res.skipped.slice(0, 8), files: res.files } }));
    return res;
  } finally { running = false; }
}
// Gọi trước khi AI soạn tài liệu: quét nếu lần trước đã lâu. Không bao giờ ném lỗi.
async function syncIfStale(maxAgeMs, budgetMs) {
  try {
    const st = await getSettings();
    if (!st.folders.length || Date.now() - st.lastScan < (maxAgeMs || FRESH_MS)) return null;
    return await scan({ budgetMs: budgetMs || 12000 });
  } catch (e) { return null; }
}
module.exports = { scan, syncIfStale, getSettings, saveFolders, parseFolder };
