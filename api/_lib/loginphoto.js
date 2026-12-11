// ẢNH ĐĂNG NHẬP: mỗi lượt đăng nhập (không gộp) lưu kèm một ảnh khuôn mặt THU NHỎ để quản trị viên đối chiếu khi cần.
// - Thu về ~240 px, JPEG chất lượng vừa (khoảng 8-15 KB). Không lưu ảnh gốc.
// - Chỉ quản trị viên xem được (qua kt-admin), mỗi lần xem ảnh có ghi nhật ký truy cập.
// - Tự xoá sau RETAIN_DAYS ngày (mặc định 90, đổi bằng biến môi trường LOGIN_PHOTO_DAYS; đặt 0 để tắt hẳn việc lưu ảnh).
// Lỗi ở đây không bao giờ làm hỏng thao tác đăng nhập.
const store = require("./store");
const jpeg = require("jpeg-js");

const PREFIX = "kt/lp/";
const W = 240;
const days = () => { const n = parseInt(process.env.LOGIN_PHOTO_DAYS, 10); return Number.isFinite(n) ? Math.max(0, Math.min(365, n)) : 90; };

function shrink(dataUrl) {
  const m = /^data:image\/jpe?g;base64,(.+)$/i.exec(String(dataUrl || ""));
  if (!m) return null;
  const src = jpeg.decode(Buffer.from(m[1], "base64"), { useTArray: true, maxMemoryUsageInMB: 96 });
  const w = Math.min(W, src.width), h = Math.max(1, Math.round(src.height * w / src.width));
  const out = Buffer.alloc(w * h * 4), sx = src.width / w, sy = src.height / h;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { // lấy trung bình ô để ảnh không răng cưa
    const x0 = Math.floor(x * sx), x1 = Math.max(x0 + 1, Math.floor((x + 1) * sx)), y0 = Math.floor(y * sy), y1 = Math.max(y0 + 1, Math.floor((y + 1) * sy));
    let r = 0, g = 0, b = 0, n = 0;
    for (let yy = y0; yy < y1 && yy < src.height; yy++) for (let xx = x0; xx < x1 && xx < src.width; xx++) { const i = (yy * src.width + xx) * 4; r += src.data[i]; g += src.data[i + 1]; b += src.data[i + 2]; n++; }
    const o = (y * w + x) * 4; n = n || 1; out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n; out[o + 3] = 255;
  }
  return "data:image/jpeg;base64," + jpeg.encode({ data: out, width: w, height: h }, 60).data.toString("base64");
}

let lastPurge = 0;
async function purge() {
  const keep = days(), now = Date.now();
  if (now - lastPurge < 6 * 3600e3) return; lastPurge = now;
  const cut = now - keep * 86400e3;
  for (const name of await store.list(PREFIX)) { const ts = parseInt(name.slice(PREFIX.length), 10); if (ts && ts < cut) await store.del(name); }
}

// Trả về mã ảnh (gắn vào dòng nhật ký) hoặc "" nếu không lưu được / đã tắt.
async function save(dataUrl) {
  try {
    if (!days()) return "";
    const small = shrink(dataUrl); if (!small) return "";
    const id = Date.now() + "-" + Math.random().toString(36).slice(2, 8);
    await store.put(PREFIX + id, { d: small });
    purge().catch(() => {});
    return id;
  } catch (e) { return ""; }
}
async function get(id) {
  if (!/^\d{10,}-[a-z0-9]{4,8}$/.test(String(id || ""))) return null;
  const o = await store.get(PREFIX + id); return o && o.d || null;
}
module.exports = { save, get, days, shrink };
