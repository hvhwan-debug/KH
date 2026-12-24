// Kiểm thử gửi thư Giáng sinh: mỗi người đúng 1 thư, chạy song song / bị ngắt cũng không trùng, lỗi thì lượt sau thử lại
Object.assign(process.env, { AUTH_SECRET: "test-secret-test-secret-test-secret", STORAGE_MODE: "memory", AUTH_STORAGE: "memory", MAIL_MODE: "memory", AUTH_MAIL_MODE: "memory" });
const assert = require("assert"), store = require("../api/_lib/store"), quiz = require("../api/_lib/quiz"), mail = require("../api/_lib/mail"), x = require("../api/_lib/christmas");
(async () => {
  const now = Date.UTC(2026, 11, 24, 3, 0), box = []; let bad = new Set(["nv3@x.vn"]), off = false;
  mail.send = async (o) => { await new Promise((r) => setTimeout(r, 5)); if (off) return false; if (bad.has(o.to)) throw new Error("x"); box.push(o.to); return true; };
  const list = Array.from({ length: 50 }, (_, i) => ({ code: "NV" + i, name: "Nguyễn Văn A" + i, email: "nv" + i + "@x.vn" }));
  list.push({ code: "K1", name: "Không Email" }, { code: "K2", name: "Đã Nhận", email: "k2@x.vn", xmasWishedYear: 2026 });
  await quiz.saveCandidates(list);
  assert.equal((await x.run({ now: Date.UTC(2026, 11, 23, 23, 0) })).skipped, "outside-window");
  assert.equal((await x.run({ now: Date.UTC(2026, 11, 25, 17, 1) })).skipped, "outside-window");
  off = true; let r = await x.run({ now }); assert.equal(r.sent, 0); assert.equal(r.stop, "mail-error"); assert.equal(r.remaining, 50); off = false;
  await Promise.all([x.run({ now }), x.run({ now }), x.run({ now })]);
  assert.equal(box.length, 49); assert.equal(new Set(box).size, 49);
  bad = new Set(); r = await x.run({ now }); assert.deepEqual([r.sent, r.done, r.remaining, r.unsure, r.total], [1, 50, 0, 0, 50]);
  r = await x.run({ now }); assert.equal(r.sent, 0); assert.equal(new Set(box).size, box.length); assert.equal(box.length, 50);
  console.log("OK", r);
})().catch((e) => { console.error(e); process.exit(1); });
