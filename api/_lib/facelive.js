// THỬ THÁCH SỐNG: nhìn thẳng + quay trái + quay phải (thứ tự ngẫu nhiên do máy chủ cấp) để chặn ảnh tĩnh / ảnh trên màn hình điện thoại.
// Quy trình: (1) /api/kt-live cấp token ký (hết hạn 3 phút, dùng một lần) kèm thứ tự ngẫu nhiên;
//            (2) trình duyệt hướng dẫn, tự đo góc quay đầu bằng điểm mốc khuôn mặt và chỉ chụp khi người dùng thật sự quay;
//            (3) máy chủ ĐO LẠI góc quay trên từng ảnh bằng mô hình điểm mốc của riêng nó, kiểm tra cùng một người, và đánh dấu token đã dùng.
// Ảnh tĩnh không thể vừa nhìn thẳng vừa quay trái vừa quay phải. KHÔNG chặn được video quay sẵn / ảnh ghép chuyên nghiệp / deepfake.
// Quy ước góc (ảnh GỐC của camera, facematch.yawOf): âm = người dùng quay sang PHẢI của họ, dương = quay sang TRÁI.
// Chế độ (FACE_LIVENESS): "on" (mặc định) = không đạt thì từ chối · "soft" = chỉ ghi kết quả vào bài, không chặn · "off" = tắt.
const crypto = require("crypto");
const session = require("./session");
const store = require("./store");
const facematch = require("./facematch");

const TTL = 3 * 60 * 1000;
const NONCE_KEY = "kt/live-nonces.json";
const NONCE_KEEP_MS = 15 * 60 * 1000, NONCE_MAX = 3000;
// Ngưỡng phía máy chủ nới hơn trình duyệt (0.15 / 0.07) để không từ chối nhầm người đã làm đúng. Hiệu chỉnh trên ảnh thật:
// nhìn thẳng ≈ ±0.01, quay rõ ≈ 0.2–0.45.
const TURN_MIN = Number(process.env.FACE_LIVE_TURN_MIN) || 0.11;
const FRONT_MAX = Number(process.env.FACE_LIVE_FRONT_MAX) || 0.14;
// "Cùng một người" giữa các góc: cố ý rất nới (khuôn mặt nghiêng làm dấu vân lệch nhiều); chỉ bắt trường hợp đổi sang người khác hẳn.
const SAME_FT = Number(process.env.FACE_LIVE_SAME_MAX) || 0.75;
const SAME_LR = SAME_FT + 0.1;
const MAX_TURN = 160000, MAX_FRONT = 350000; // ảnh quay đầu nhỏ (~320px); ảnh nhìn thẳng cùng giới hạn với luồng làm bài hiện có

function mode() { const m = String(process.env.FACE_LIVENESS || "on").toLowerCase(); return m === "off" || m === "soft" ? m : "on"; }

// FACE_TURN=on: quay trái/phải như trước. Mặc định (off): bỏ quay mặt, chỉ nhìn thẳng + chớp sáng màu (bắt buộc).
function turnOn() { return String(process.env.FACE_TURN || "off").toLowerCase() === "on"; }
function issue() {
  const seq = turnOn() ? ["front", "left", "right"] : ["front"];
  for (let i = seq.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); const t = seq[i]; seq[i] = seq[j]; seq[j] = t; }
  const fseq = ["r", "g", "b"];
  for (let i = fseq.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); const t = fseq[i]; fseq[i] = fseq[j]; fseq[j] = t; }
  const n = crypto.randomBytes(9).toString("base64url");
  return { token: session.sign({ k: "live", n, seq, fs: fseq, exp: Date.now() + TTL }), seq, fseq };
}

// Đánh dấu token đã dùng; false nếu đã dùng rồi (phát lại)
async function useNonce(n) {
  let fresh = true; const now = Date.now();
  await store.update(NONCE_KEY, (cur) => {
    let list = Array.isArray(cur) ? cur : [];
    list = list.filter((x) => now - x.at < NONCE_KEEP_MS);
    if (list.some((x) => x.n === n)) { fresh = false; return list; }
    list.push({ n, at: now });
    return list.slice(-NONCE_MAX);
  });
  return fresh;
}

const fail = (code, message, extra) => Object.assign({ ok: false, code, message }, extra || {});
const isJpeg = (s, max) => typeof s === "string" && /^data:image\/jpe?g;base64,/i.test(s) && s.length <= max;


// CHỚP SÁNG MÀU: màn hình nháy lần lượt 3 màu (thứ tự ngẫu nhiên trong token), camera ghi 4 ảnh nhỏ: [nền tối, màu 1, màu 2, màu 3].
// Da người thật phản chiếu đúng màu đang chiếu vào mặt nên kênh màu đó tăng so với nền tối. Ảnh/màn hình phát lại thường không đổi theo thứ tự này.
// Mặc định "soft": chỉ ghi kết quả để hiệu chỉnh ngưỡng trên nhân viên thật, KHÔNG chặn. FACE_FLASH=on để bắt buộc, off để tắt.
function flashMode() { const m = String(process.env.FACE_FLASH || (turnOn() ? "soft" : "on")).toLowerCase(); return m === "off" || m === "on" ? m : "soft"; }
const FLASH_MIN = Number(process.env.FACE_FLASH_MIN) || 3;
const FLASH_MIN2 = Number(process.env.FACE_FLASH_MIN2) > 0 ? Number(process.env.FACE_FLASH_MIN2) : 1.5; // phần nghìn tỉ lệ màu; đạt 2/3 màu và không màu nào ngược chiều
function meanRGB(dataUrl) {
  const m = /^data:image\/jpe?g;base64,(.+)$/i.exec(String(dataUrl || ""));
  if (!m || dataUrl.length > 20000) return null;
  const im = require("jpeg-js").decode(Buffer.from(m[1], "base64"), { useTArray: true, maxMemoryUsageInMB: 32 });
  const x0 = Math.floor(im.width * 0.2), x1 = Math.ceil(im.width * 0.8), y0 = Math.floor(im.height * 0.2), y1 = Math.ceil(im.height * 0.8);
  let r = 0, g = 0, b = 0, n = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * im.width + x) * 4; r += im.data[i]; g += im.data[i + 1]; b += im.data[i + 2]; n++; }
  return n ? [r / n, g / n, b / n] : null;
}
function flashCheck(p, flash) {
  const mode = flashMode();
  if (mode === "off") return null;
  const seq = Array.isArray(p.fs) ? p.fs : null, fr = flash && Array.isArray(flash.frames) ? flash.frames : null;
  if (!seq || !fr || fr.length !== 4) return { ok: false, code: "missing", mode };
  try {
    const m = fr.map(meanRGB);
    if (m.some((x) => !x)) return { ok: false, code: "bad", mode };
    const idx = { r: 0, g: 1, b: 2 }, raw = [], sc = [];
    for (let i = 0; i < 3; i++) {
      const c = idx[seq[i]], d = [0, 1, 2].map((k) => m[i + 1][k] - m[0][k]);
      raw.push(Math.round((d[c] - (d.reduce((a, v) => a + v, 0) - d[c]) / 2) * 10) / 10); // cách chấm cũ, chỉ ghi lại để đối chiếu
    }
    // Chấm theo tỉ lệ màu (đã chia cho độ sáng) và so giữa các khung màu với nhau: không phụ thuộc camera tự chỉnh sáng hay phòng sáng/tối.
    const ch = m.slice(1).map((v) => { const t = v[0] + v[1] + v[2] || 1; return v.map((x) => x / t); });
    for (let i = 0; i < 3; i++) {
      const c = idx[seq[i]], o = [0, 1, 2].filter((j) => j !== i);
      sc.push(Math.round((ch[i][c] - (ch[o[0]][c] + ch[o[1]][c]) / 2) * 10000) / 10); // phần nghìn
    }
    const hit = sc.filter((v) => v >= FLASH_MIN2).length, against = sc.filter((v) => v <= -FLASH_MIN2).length;
    return { ok: hit >= 2 && against === 0, score: sc, raw, order: seq.join(""), mode };
  } catch (e) { return { ok: false, code: "error", mode }; }
}

// live = { token, frames: [{ pose: "left"|"right", img }] }; frontPhoto = ảnh nhìn thẳng (chính là ảnh xác nhận); pre = kết quả describe của ảnh đó nếu đã có
async function verify(live, frontPhoto, pre) {
  const BAD = "Chưa xác minh được thử thách quay mặt. Hãy quét lại: nhìn thẳng, rồi quay mặt sang trái và sang phải theo hướng dẫn.";
  try {
    if (!live || typeof live !== "object") return fail("missing", "Cần hoàn thành thử thách nhìn thẳng, quay trái, quay phải trước khi tiếp tục.");
    const p = session.verify(live.token);
    if (!p || p.k !== "live" || !Array.isArray(p.seq)) return fail("token", "Phiên quét đã hết hạn. Hãy quét lại.");
    if (p.seq.length === 1) { // không quay mặt: ảnh nhìn thẳng + chớp sáng màu
      if (!isJpeg(frontPhoto, MAX_FRONT)) return fail("frames", "Chưa xác minh được ảnh khuôn mặt. Hãy quét lại, nhìn thẳng vào máy ảnh.");
      if (!(await useNonce(p.n))) return fail("replay", "Phiên quét này đã được dùng. Hãy quét lại.");
      const me1 = pre && pre.n != null ? pre : await facematch.describe(frontPhoto);
      if (me1.n !== 1) return fail("faces", "Ảnh phải có đúng một khuôn mặt rõ nét. Hãy quét lại, nhìn thẳng vào máy ảnh.");
      const ev1 = { yaw: { front: me1.yaw }, order: "front", at: Date.now() };
      if (Math.abs(me1.yaw) > FRONT_MAX) return fail("front", "Ảnh nhìn thẳng chưa thẳng. Hãy quét lại, nhìn thẳng vào máy ảnh.", { evidence: Object.assign({ ok: false, code: "front" }, ev1) });
      const fx1 = flashCheck(p, live.flash);
      if (fx1) {
        ev1.flash = fx1;
        try { await require("./auditlog").write({ area: "verify", role: "candidate", by: "", name: "", op: "faceFlash", label: "Chớp sáng màu (" + fx1.mode + ")", kind: fx1.ok ? "read" : "denied", status: 200, ok: fx1.ok, details: { result: fx1.ok ? "ok" : (fx1.code || "low"), note: JSON.stringify({ s: fx1.score || null, o: fx1.order || "" }) } }); } catch (e) { /* chỉ ghi nhận */ }
        if (fx1.mode === "on" && !fx1.ok) return fail("flash", "Chưa xác minh được ánh sáng trên khuôn mặt. Hãy quét lại ở nơi đủ sáng, nhìn thẳng vào máy ảnh và giữ yên trong lúc màn hình nháy màu.", { evidence: Object.assign({ ok: false, code: "flash" }, ev1) });
      }
      return { ok: true, evidence: Object.assign({ ok: true }, ev1) };
    }
    const frames = Array.isArray(live.frames) ? live.frames : [];
    const left = frames.find((f) => f && f.pose === "left"), right = frames.find((f) => f && f.pose === "right");
    if (frames.length !== 2 || !left || !right || !isJpeg(left.img, MAX_TURN) || !isJpeg(right.img, MAX_TURN) || !isJpeg(frontPhoto, MAX_FRONT)) return fail("frames", BAD);
    if (!(await useNonce(p.n))) return fail("replay", "Phiên quét này đã được dùng. Hãy quét lại.");

    const me = pre && pre.n != null ? pre : await facematch.describe(frontPhoto);
    const L = await facematch.describe(left.img), R = await facematch.describe(right.img);
    if (me.n !== 1 || L.n !== 1 || R.n !== 1) return fail("faces", "Mỗi ảnh phải có đúng một khuôn mặt rõ nét. " + BAD);
    const ev = { yaw: { front: me.yaw, left: L.yaw, right: R.yaw }, order: p.seq.join(">"), at: Date.now() };
    if (Math.abs(me.yaw) > FRONT_MAX) return fail("front", "Ảnh nhìn thẳng chưa thẳng. " + BAD, { evidence: Object.assign({ ok: false, code: "front" }, ev) });
    if (!(L.yaw >= TURN_MIN)) return fail("left", "Chưa thấy bạn quay mặt sang trái đủ rõ. " + BAD, { evidence: Object.assign({ ok: false, code: "left" }, ev) });
    if (!(R.yaw <= -TURN_MIN)) return fail("right", "Chưa thấy bạn quay mặt sang phải đủ rõ. " + BAD, { evidence: Object.assign({ ok: false, code: "right" }, ev) });
    const d = { fl: facematch.dist(me.desc, L.desc), fr: facematch.dist(me.desc, R.desc), lr: facematch.dist(L.desc, R.desc) };
    ev.d = { fl: Math.round(d.fl * 1000) / 1000, fr: Math.round(d.fr * 1000) / 1000, lr: Math.round(d.lr * 1000) / 1000 };
    if (d.fl > SAME_FT || d.fr > SAME_FT || d.lr > SAME_LR) return fail("identity", "Các ảnh trong thử thách không phải cùng một người. " + BAD, { evidence: Object.assign({ ok: false, code: "identity" }, ev) });
    const fx = flashCheck(p, live.flash);
    if (fx) {
      ev.flash = fx;
      try { await require("./auditlog").write({ area: "verify", role: "candidate", by: "", name: "", op: "faceFlash", label: "Chớp sáng màu (" + fx.mode + ")", kind: fx.ok ? "read" : "denied", status: 200, ok: fx.ok, details: { result: fx.ok ? "ok" : (fx.code || "low"), note: JSON.stringify({ s: fx.score || null, o: fx.order || "" }) } }); } catch (e) { /* chỉ ghi nhận */ }
      if (fx.mode === "on" && !fx.ok) return fail("flash", "Chưa xác minh được ánh sáng trên khuôn mặt. Hãy quét lại ở nơi đủ sáng, nhìn thẳng vào máy ảnh.", { evidence: Object.assign({ ok: false, code: "flash" }, ev) });
    }
    return { ok: true, evidence: Object.assign({ ok: true }, ev) };
  } catch (e) {
    return fail("error", "Hệ thống chưa kiểm tra được thử thách quay mặt lúc này. Hãy thử lại.", { unavailable: true });
  }
}

module.exports = { flashCheck, mode, issue, verify, turnOn, TURN_MIN, FRONT_MAX, SAME_FT };
