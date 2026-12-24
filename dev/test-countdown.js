// Kiểm thử đồng hồ đếm ngược trong email nhắc làm bài
process.env.AUTH_SECRET = process.env.AUTH_SECRET || "test-secret-test-secret-test-secret";
const assert = require("assert"), cd = require("../api/_lib/countdowngif"), h = require("../api/mail-countdown");
(async () => {
  const now = Date.now(), t = now + 36 * 3600e3, call = async (q) => { const c = { log: { error: console.error } }; await h(c, { query: q }); return c.res; };
  const u = new URL(cd.url("https://kh.io.vn/", t)), r = await call(Object.fromEntries(u.searchParams));
  assert.equal(u.pathname, "/api/mail-countdown"); assert.equal(r.status, 200); assert.equal(r.body.toString("latin1", 0, 6), "GIF89a");
  assert(/no-store/.test(r.headers["Cache-Control"])); assert(r.body.length < 900000);
  assert(!r.body.includes("NETSCAPE")); // không lặp
  assert.equal((await call({ t: String(t), s: "x".repeat(22) })).status, 404); assert.equal((await call({})).status, 404);
  assert.equal((await call({ t: String(t), s: "é".repeat(22) })).status, 404);
  const m = require("../api/_lib/remindmail").build({ name: "Nguyễn Văn An", title: "Kiểm tra: PC", closeAtMs: t, ctaUrl: "https://kh.io.vn" });
  assert(m.html.includes("/api/mail-countdown?t=" + t + "&amp;s=")); assert(!/\(còn/.test(m.html)); assert(/\(còn/.test(m.text));
  console.log("OK", r.body.length);
})().catch((e) => { console.error(e); process.exit(1); });
