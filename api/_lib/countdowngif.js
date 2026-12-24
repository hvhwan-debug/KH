// Đồng hồ đếm ngược dạng GIF động cho email (email không chạy được JavaScript).
// Mỗi khung hình = 1 giây, chỉ vẽ lại ô số thay đổi nên file nhẹ. Chạy MỘT lượt, không lặp (lặp lại sẽ nhảy ngược về giờ cũ).
const crypto = require("crypto");
const path = require("path");
const { cfg } = require("./config");

const W = 1000, H = 208;              // vẽ gấp đôi, hiển thị 500 x 104 cho nét trên màn hình điện thoại
const RUN = 300;                      // chạy tối đa 5 phút kể từ lúc mở thư
const BG = "#FFF6E0", BOX = "#FFFFFF", LINE = "#F0D58A", INK = "#7A4B00", MUTED = "#8A6A2E";
const BW = 220, BH = 192, GAP = 40, TOP = 8;
const X = [0, 1, 2, 3].map((i) => i * (BW + GAP));
const TILE = { x: 12, y: 14, w: 196, h: 112 }; // vùng số bên trong mỗi ô
const LABELS = ["Ngày", "Giờ", "Phút", "Giây"];

function sig(t) { return crypto.createHmac("sha256", cfg().secret || "x").update("cdgif:" + t).digest("base64url").slice(0, 22); }
function url(base, ms) { const t = String(Math.floor(Number(ms))); return String(base || "").replace(/\/+$/, "") + "/api/mail-countdown?t=" + t + "&s=" + sig(t); }

let L = null, PAL = null; const cache = new Map(), tiles = new Map();
function lib() {
  if (L) return L;
  const c = require("@napi-rs/canvas"), dir = path.join(__dirname, "fonts");
  ["Bold", "ExtraBold"].forEach((w) => { if (!c.GlobalFonts.registerFromPath(path.join(dir, "BeVietnamPro-" + w + ".ttf"), "Be Vietnam Pro")) throw new Error("Không nạp được phông " + w); });
  return (L = c);
}
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
// Bảng màu cố định 64 màu: các dải chuyển giữa màu nền và màu chữ (đủ để chữ mịn, không răng cưa)
function palette() {
  if (PAL) return PAL;
  const p = [], ramp = (a, b, n) => { a = rgb(a); b = rgb(b); for (let i = 0; i < n; i++) p.push(a.map((v, k) => Math.round(v + (b[k] - v) * i / (n - 1)))); };
  ramp(BOX, INK, 24); ramp(BOX, MUTED, 12); ramp(BG, INK, 16); ramp(BG, LINE, 6); ramp(BOX, LINE, 6);
  return (PAL = p);
}
function indexed(ctx, x, y, w, h) {
  const d = ctx.getImageData(x, y, w, h).data, out = new Uint8Array(w * h), p = palette();
  for (let i = 0, j = 0; i < out.length; i++, j += 4) {
    const k = (d[j] << 16) | (d[j + 1] << 8) | d[j + 2]; let v = cache.get(k);
    if (v === undefined) { let best = 1e9; for (let n = 0; n < p.length; n++) { const e = (p[n][0] - d[j]) ** 2 + (p[n][1] - d[j + 1]) ** 2 + (p[n][2] - d[j + 2]) ** 2; if (e < best) { best = e; v = n; } } cache.set(k, v); }
    out[i] = v;
  }
  return out;
}
function canvas(w, h, bg) { const c = lib().createCanvas(w, h), x = c.getContext("2d"); x.fillStyle = bg; x.fillRect(0, 0, w, h); x.textAlign = "center"; x.textBaseline = "alphabetic"; return x; }
function tile(txt) {
  if (tiles.has(txt)) return tiles.get(txt);
  const x = canvas(TILE.w, TILE.h, BOX); x.fillStyle = INK; x.font = '800 92px "Be Vietnam Pro"';
  // Mỗi chữ số có vị trí cố định để số không bị xê dịch khi đổi
  const n = txt.length, step = n > 2 ? 58 : 62; if (n > 2) x.font = '800 82px "Be Vietnam Pro"';
  for (let i = 0; i < n; i++) x.fillText(txt[i], TILE.w / 2 + (i - (n - 1) / 2) * step, 90);
  const t = indexed(x, 0, 0, TILE.w, TILE.h); if (tiles.size < 400) tiles.set(txt, t); return t;
}
let baseIdx = null;
function base() {
  if (baseIdx) return baseIdx;
  const x = canvas(W, H, BG);
  X.forEach((bx, i) => {
    x.beginPath(); x.roundRect(bx + 1.5, TOP + 1.5, BW - 3, BH - 3, 22); x.fillStyle = BOX; x.fill(); x.lineWidth = 3; x.strokeStyle = LINE; x.stroke();
    x.fillStyle = MUTED; x.font = '700 32px "Be Vietnam Pro"'; x.fillText(LABELS[i], bx + BW / 2, TOP + 168);
    if (i < 3) { x.fillStyle = INK; [78, 114].forEach((y) => { x.beginPath(); x.arc(bx + BW + GAP / 2, TOP + y, 6, 0, 7); x.fill(); }); }
  });
  return (baseIdx = indexed(x, 0, 0, W, H));
}
let endedIdx = null;
function ended() {
  if (endedIdx) return endedIdx;
  const x = canvas(W, H, BG); x.fillStyle = INK; x.font = '800 52px "Be Vietnam Pro"'; x.fillText("Đã hết thời gian làm bài", W / 2, H / 2 + 18);
  return (endedIdx = indexed(x, 0, 0, W, H));
}

// ---- Ghi GIF ----
function lzw(px, bits) {
  const out = [bits], clear = 1 << bits, end = clear + 1; let block = [], acc = 0, nb = 0, size = bits + 1, next = end + 1, dict = new Map();
  const byte = (b) => { block.push(b); if (block.length === 255) { out.push(255, ...block); block = []; } };
  const put = (c) => { acc |= c << nb; nb += size; while (nb >= 8) { byte(acc & 255); acc >>>= 8; nb -= 8; } };
  put(clear); let cur = px[0];
  for (let i = 1; i < px.length; i++) {
    const k = (cur << 8) | px[i], f = dict.get(k);
    if (f !== undefined) { cur = f; continue; }
    put(cur);
    if (next < 4096) { dict.set(k, next); if (next === (1 << size)) size++; next++; }
    else { put(clear); dict = new Map(); size = bits + 1; next = end + 1; }
    cur = px[i];
  }
  put(cur); put(end); if (nb > 0) byte(acc & 255);
  if (block.length) out.push(block.length, ...block); out.push(0);
  return Buffer.from(out);
}
const u16 = (n) => [n & 255, n >> 8];
const lzwCache = new Map();
function frame(parts, x, y, w, h, px, delay, key) {
  let z = key && lzwCache.get(key); if (!z) { z = lzw(px, 6); if (key && lzwCache.size < 400) lzwCache.set(key, z); }
  parts.push(Buffer.from([0x21, 0xf9, 4, 4, ...u16(delay), 0, 0, 0x2c, ...u16(x), ...u16(y), ...u16(w), ...u16(h), 0]), z);
}
function split(sec) { const p = (n) => String(n).padStart(2, "0"); return [p(Math.min(999, Math.floor(sec / 86400))), p(Math.floor(sec % 86400 / 3600)), p(Math.floor(sec % 3600 / 60)), p(sec % 60)]; }

function render(closeAtMs, now) {
  const left = Math.ceil((closeAtMs - now) / 1000), p = palette(), parts = [];
  const pal = Buffer.alloc(64 * 3); p.forEach((c, i) => pal.set(c, i * 3));
  parts.push(Buffer.from("GIF89a"), Buffer.from([...u16(W), ...u16(H), 0xf5, 0, 0]), pal);
  if (left <= 0) { frame(parts, 0, 0, W, H, ended(), 0, "end"); parts.push(Buffer.from([0x3b])); return Buffer.concat(parts); }
  const first = base().slice(); let cur = split(left);
  const paste = (i, t) => { for (let r = 0; r < TILE.h; r++) first.set(t.subarray(r * TILE.w, (r + 1) * TILE.w), (TOP + TILE.y + r) * W + X[i] + TILE.x); };
  cur.forEach((v, i) => paste(i, tile(v)));
  frame(parts, 0, 0, W, H, first, 100);
  const n = Math.min(RUN, left);
  for (let k = 1; k <= n; k++) {
    if (left - k <= 0) { frame(parts, 0, 0, W, H, ended(), 0, "end"); break; }
    const nx = split(left - k), ch = [0, 1, 2, 3].filter((i) => nx[i] !== cur[i]);
    // Nhiều ô đổi cùng lúc (vd sang phút mới): các ô phụ đổi tức thì (delay 0 dễ bị ứng dụng làm chậm) nên gộp thành một khung chung
    if (ch.length === 1) frame(parts, X[ch[0]] + TILE.x, TOP + TILE.y, TILE.w, TILE.h, tile(nx[ch[0]]), 100, nx[ch[0]]);
    else {
      ch.forEach((i) => paste(i, tile(nx[i]))); paste(3, tile(nx[3]));
      const x0 = X[ch[0]] + TILE.x, w = X[3] + TILE.x + TILE.w - x0, px = new Uint8Array(w * TILE.h);
      for (let r = 0; r < TILE.h; r++) { const o = (TOP + TILE.y + r) * W + x0; px.set(first.subarray(o, o + w), r * w); }
      frame(parts, x0, TOP + TILE.y, w, TILE.h, px, 100);
    }
    cur = nx;
  }
  parts.push(Buffer.from([0x3b]));
  return Buffer.concat(parts);
}
module.exports = { render, url, sig, W, H, RUN };
