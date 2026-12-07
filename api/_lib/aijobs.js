// Việc AI chạy NGẦM trên máy chủ (soạn outline nhiều bước, thiết kế slide nhiều bước): người dùng đóng trang hay mất mạng thì việc vẫn tiếp tục,
// xong hoặc lỗi đều báo ở chuông thông báo. Mỗi lượt gọi chỉ chạy MỘT bước (Azure ngắt yêu cầu dài), xong bước thì tự gọi lượt kế tiếp;
// nếu chuỗi bị đứt thì trang đang mở hoặc cron (mỗi 30 phút) đẩy tiếp. Trạng thái lưu ở kt/aijob/<id>.json, danh sách tóm tắt ở kt/aijob-idx.json.
const crypto = require("crypto");
const store = require("./store");
const { cfg } = require("./config");

const KEY = (id) => "kt/aijob/" + id + ".json", IDX = "kt/aijob-idx.json";
const LOCK_MS = 170 * 1000, STALL_MS = 100 * 1000, MAX_TRIES = 3, MAX_AGE = 3 * 24 * 3600 * 1000;
const STEPS = {
  op: ["Xử lý bằng AI", "Lập kịch bản từng slide"],
  design: ["Phân tích nhu cầu và người học", "Đặt mục tiêu và cách kiểm tra", "Dựng cấu trúc và mạch học", "Viết luận cứ và dẫn chứng", "Thiết kế hoạt động và chuyển hoá", "Soát lại và ghép outline", "Lập kịch bản từng slide"],
  slides: ["Dựng kịch bản slide (mở bài, bằng chứng, làm mẫu, thực hành)", "Thiết kế slide từng phần", "Viết slide tổng kết và cam kết", "Ghép khuôn chuẩn và kiểm tra"]
};
const KIND_VN = { design: "Soạn outline", slides: "Thiết kế slide", op: "Xử lý outline" };
const OPS = { promptOutline: "Chuyển prompt thành outline", outlineAlign: "Chỉnh outline theo mục tiêu", slidesPlan: "Lập kịch bản slide" };
const okId = (id) => /^[A-Za-z0-9_-]{3,60}$/.test(String(id || ""));
const clip = (v, n) => String(v == null ? "" : v).slice(0, n);

async function get(id) { return okId(id) ? store.get(KEY(id)).catch(() => null) : null; }
async function readIdx() { try { const x = await store.get(IDX); return Array.isArray(x) ? x : []; } catch (e) { return []; } }
async function writeIdx(job) {
  const now = Date.now(); let list = (await readIdx()).filter((x) => x.id !== job.id && now - (x.at || 0) < MAX_AGE);
  list.unshift({ id: job.id, kind: job.kind, opName: (job.params && job.params.opName) || "", progId: job.progId, progTitle: job.progTitle || "", status: job.status, at: job.updatedAt || now, error: job.status === "failed" ? clip(job.error, 200) : "", by: job.by });
  await store.put(IDX, list.slice(0, 40));
}
async function put(job, idx) { job.updatedAt = Date.now(); await store.put(KEY(job.id), job); if (idx) await writeIdx(job); }
const isActive = (j) => j && (j.status === "queued" || j.status === "running");

// Tạo việc mới (mỗi chương trình + loại việc chỉ chạy một việc cùng lúc: đang chạy thì trả về việc đó)
async function create({ kind, progId, progTitle, by, params }) {
  if (!STEPS[kind]) throw new Error("kind");
  if (kind === "op" && !OPS[params && params.opName]) throw new Error("op");
  const cur = await latest(progId, kind);
  if (isActive(cur) && Date.now() - (cur.updatedAt || 0) < 15 * 60 * 1000) return { job: cur, existing: true };
  const job = { id: "j" + Date.now().toString(36) + crypto.randomBytes(3).toString("hex"), kind, progId: String(progId), progTitle: clip(progTitle, 150), by: String(by || "").toLowerCase(), params: params || {},
    steps: kind === "op" ? (params.plan ? [OPS[params.opName], STEPS.op[1]] : [OPS[params.opName]]) : null, status: "queued", ptr: { s: 1, i: 0 }, state: {}, det: [], tries: 0, createdAt: Date.now(), lockAt: 0, error: "", result: null };
  await put(job, true);
  return { job, existing: false };
}
async function latest(progId, kind) {
  const l = (await readIdx()).filter((x) => x.progId === String(progId) && (!kind || x.kind === kind))[0];
  return l ? get(l.id) : null;
}
// Phần gửi cho trình duyệt (không kèm trạng thái nội bộ nặng)
function view(j) {
  if (!j) return null;
  const stp = j.steps || STEPS[j.kind] || [], n = stp.length, cur = Math.min(n - 1, Math.max(0, (j.ptr && j.ptr.s ? j.ptr.s : 1) - 1));
  return { id: j.id, kind: j.kind, progId: j.progId, status: j.status, cur: j.status === "done" ? n : cur, steps: stp, det: j.det || [], error: j.status === "failed" ? j.error : "", result: j.result, createdAt: j.createdAt, updatedAt: j.updatedAt, ack: !!j.ack };
}

// Việc kế tiếp cần gọi vào ai-deck: { op, body }
function nextOf(j) {
  const P = j.ptr, S = j.state, pr = j.params || {};
  if (j.kind === "op") {
    if (P.s === 1) return { op: pr.opName, body: pr.opBody || {} };
    if (P.s === 2) return { op: "slidesPlan", body: { text: S.res && S.res.text, brief: pr.opName === "promptOutline" ? ((pr.opBody && pr.opBody.prompt) || "") : "" } };
    return null;
  }
  if (j.kind === "design") {
    if (P.s === 1) return { op: "design", body: { step: 1 } };
    if (P.s === 2) return { op: "design", body: { step: 2, state: { need: S.need } } };
    if (P.s === 3) return { op: "design", body: { step: 3, state: { need: S.need, goals: S.goals } } };
    if (P.s === 4) return { op: "design", body: { step: 4, sec: P.i, state: { need: S.need, structure: S.structure } } };
    if (P.s === 5) return { op: "design", body: { step: 5, state: { goals: S.goals, structure: S.structure } } };
    if (P.s === 6) return { op: "design", body: { step: 6, state: { need: S.need, goals: S.goals, structure: S.structure, detail: S.detail, activities: S.activities } } };
    if (P.s === 7) return { op: "slidesPlan", body: { text: S.text } };
  } else {
    const base = { title: pr.title, text: pr.text, count: pr.count || 0, brief: pr.brief || "" };
    if (P.s === 1) return { op: "sdesign", body: Object.assign({ step: 1 }, base) };
    if (P.s === 2) return { op: "sdesign", body: Object.assign({ step: 2, sec: P.i, state: { plan: S.plan } }, base) };
    if (P.s === 3) return { op: "sdesign", body: Object.assign({ step: 3 }, base) };
    if (P.s === 4) return { op: "sdesign", body: Object.assign({ step: 4, state: { plan: S.plan, designed: S.designed, end: S.end } }, base) };
  }
  return null;
}
// Ghi kết quả một bước; trả true nếu đã xong toàn bộ việc
function apply(j, r) {
  const P = j.ptr, S = j.state, det = j.det;
  if (j.kind === "op") {
    if (P.s === 1) { S.res = r; det[0] = "Xong"; if (j.params.plan && r.text) { P.s = 2; return false; } return true; }
    if (P.s === 2) { if (r && r.ok && r.text) S.res = Object.assign({}, S.res, { text: r.text }); det[1] = r && r.ok ? "Đã lập kịch bản slide cho từng phần" : "Chưa lập được kịch bản slide (outline vẫn dùng được)"; return true; }
  }
  if (j.kind === "design") {
    if (P.s === 1) { S.need = r.result; det[0] = ((r.facts || []).join(" · ") + (r.summary ? " — Vấn đề: " + r.summary : "")).slice(0, 600); P.s = 2; }
    else if (P.s === 2) { S.goals = r.result; det[1] = clip(r.summary, 500); P.s = 3; }
    else if (P.s === 3) { S.structure = r.result; det[2] = clip(r.summary, 500); P.s = 4; P.i = 0; S.detail = {}; S.lines = []; }
    else if (P.s === 4) {
      const n = ((S.structure && S.structure.sections) || []).length; S.detail[P.i] = r.result; S.lines.push(clip(r.summary, 160)); P.i++;
      det[3] = P.i < n ? S.lines.concat(["Đang viết phần " + (P.i + 1) + "/" + n + "…"]).join(" | ") : S.lines.join(" | ");
      if (P.i >= n) P.s = 5;
    }
    else if (P.s === 5) { S.activities = r.result; det[4] = clip(r.summary, 500); P.s = 6; }
    else if (P.s === 6) { S.text = r.text; S.title = r.title; det[5] = clip(r.summary, 500); P.s = 7; }
    else if (P.s === 7) { if (r && r.ok && r.text) S.text = r.text; det[6] = "Đã lập kịch bản slide cho từng phần"; return true; }
  } else {
    if (P.s === 1) { S.plan = r.result; det[0] = clip(r.summary, 600); P.s = 2; P.i = 0; S.designed = {}; S.lines = []; }
    else if (P.s === 2) {
      const n = ((S.plan && S.plan.flow) || []).length; S.designed[P.i] = r.result; S.lines.push(clip(r.summary, 200)); P.i++;
      det[1] = P.i < n ? S.lines.concat(["Đang thiết kế phần " + (P.i + 1) + "/" + n + "…"]).join(" | ") : S.lines.join(" | ");
      if (P.i >= n) P.s = 3;
    }
    else if (P.s === 3) { S.end = r.result; det[2] = clip(r.summary, 500); P.s = 4; }
    else if (P.s === 4) { S.deck = r.deck; S.check = r.check; det[3] = r.check ? "Đạt " + r.check.passed + "/" + r.check.total + " tiêu chuẩn slide đào tạo" : ""; return true; }
  }
  return false;
}

// Gọi thẳng vào bộ xử lý ai-deck trong cùng tiến trình (không qua mạng), với quyền của người đã giao việc
async function callAi(j, op, body) {
  const h = require("../ai-deck"), ctx = { log: Object.assign(function () {}, { error() {}, warn() {} }), res: null };
  const req = { method: "POST", query: {}, headers: { "x-requested-with": "livotec", "x-job-secret": cfg().cronSecret },
    body: Object.assign({ op, id: j.progId, minutes: (j.params && j.params.minutes) || 60, note: (j.params && j.params.note) || "", by: j.by }, body) };
  await h(ctx, req);
  const r = ctx.res && ctx.res.body; return r && typeof r === "object" ? r : { ok: false, error: "Không đọc được kết quả." };
}
// Kích hoạt lượt kế tiếp (không chờ kết quả; chỉ chờ tối đa vài giây để yêu cầu kịp rời đi)
async function trigger(j) {
  try {
    const c = cfg(); if (!c.cronSecret || c.cronSecret.length < 16) return;
    const ac = new AbortController(), t = setTimeout(() => ac.abort(), 2500);
    await fetch(c.appUrl + "/api/ai-deck", { method: "POST", signal: ac.signal, headers: { "Content-Type": "application/json", "X-Requested-With": "livotec", "x-job-secret": c.cronSecret }, body: JSON.stringify({ op: "jobRun", id: j.id, by: j.by }) }).catch(() => {});
    clearTimeout(t);
  } catch (e) { /* bỏ qua: trang đang mở hoặc cron sẽ đẩy tiếp */ }
}
async function finish(j, status, error) {
  j.status = status; j.error = error || ""; j.lockAt = 0; await put(j, true);
}

// Chạy MỘT bước của việc rồi kích hoạt bước kế tiếp
async function step(id) {
  const j = await get(id); if (!isActive(j)) return view(j);
  if (j.lockAt && Date.now() - j.lockAt < LOCK_MS) return view(j);   // đang có lượt khác chạy
  j.status = "running"; j.lockAt = Date.now(); await put(j, false);
  const nx = nextOf(j);
  if (!nx) { await finish(j, "failed", "Việc không hợp lệ."); return view(j); }
  let r; try { r = await callAi(j, nx.op, nx.body); } catch (e) { r = { ok: false, error: "AI chưa phản hồi được." }; }
  const lastStep = (j.kind === "design" && j.ptr.s === 7) || (j.kind === "op" && j.ptr.s === 2);
  if (!r || !r.ok) {
    if (lastStep) { j.det[j.kind === "op" ? 1 : 6] = "Chưa lập được kịch bản slide (vẫn dùng được outline, có thể lập lại sau)"; r = { ok: false }; }
    else {
      j.tries = (j.tries || 0) + 1;
      if (j.tries >= MAX_TRIES) { await finish(j, "failed", clip((r && r.error) || "AI chưa trả lời được, thử lại sau.", 300)); return view(j); }
      j.lockAt = 0; await put(j, false); await new Promise((x) => setTimeout(x, 3000)); await trigger(j); return view(j);
    }
  }
  j.tries = 0;
  let done; try { done = apply(j, r); } catch (e) { await finish(j, "failed", "Kết quả AI không đọc được."); return view(j); }
  if (!done) { j.lockAt = 0; await put(j, false); await trigger(j); return view(j); }
  // Xong: lưu kết quả vào đúng nơi (như khi bấm lưu bằng tay)
  try {
    if (j.kind === "op") {
      const R = j.state.res || {}; j.result = { text: R.text || "", title: R.title || "", count: R.count || 0 };
      // Lưu luôn kết quả lên máy chủ: đóng trang hay không ai bấm nhận thì outline mới vẫn còn khi mở lại chương trình
      if (R.text) { try { const sv = await callAi(j, "outlineSave", { title: R.title || j.progTitle || "", text: R.text }); j.result.saved = !!(sv && sv.ok); } catch (e) { j.result.saved = false; } }
    } else if (j.kind === "design") {
      const s = await callAi(j, "outlineSave", { title: j.state.title || "", text: j.state.text });
      if (!s.ok) throw new Error(s.error || "lưu outline");
      j.result = { title: clip(j.state.title, 150) };
    } else {
      const s = await callAi(j, "save", { deck: j.state.deck, title: (j.params && j.params.title) || "" });
      if (!s.ok) throw new Error(s.error || "lưu slide");
      j.result = { slides: s.slides, passed: j.state.check && j.state.check.passed, total: j.state.check && j.state.check.total, check: j.state.check || null };
    }
    if (j.kind !== "op") j.state = { keep: 1 }; else j.state = {}; 
    await finish(j, "done", "");
  } catch (e) { await finish(j, "failed", "Đã soạn xong nhưng chưa lưu được: " + clip(e && e.message, 120)); }
  return view(j);
}
async function cancel(id) { const j = await get(id); if (!isActive(j)) return view(j); j.status = "cancelled"; j.lockAt = 0; await put(j, true); return view(j); }
async function ack(id) { const j = await get(id); if (j) { j.ack = true; await put(j, false); } return view(j); }
// Việc đang chạy mà chuỗi bị đứt (quá STALL_MS không có tiến triển): đẩy tiếp
async function poke(j) { if (isActive(j) && Date.now() - (j.updatedAt || 0) > STALL_MS && !(j.lockAt && Date.now() - j.lockAt < LOCK_MS)) { await trigger(j); return true; } return false; }
async function resumeStalled() {
  let n = 0; for (const x of (await readIdx())) { if (x.status === "queued" || x.status === "running") { const j = await get(x.id); if (await poke(j)) n++; } }
  return n;
}
// Mục cho chuông thông báo (trang quản trị)
async function notifications() {
  const now = Date.now(); return (await readIdx()).filter((x) => now - (x.at || 0) < MAX_AGE).map((x) => {
    const vn = (x.kind === "op" && OPS[x.opName]) || KIND_VN[x.kind] || "Việc AI", name = x.progTitle || "chương trình";
    const t = x.status === "done" ? vn + " xong: " + name : x.status === "failed" ? vn + " thất bại: " + name : x.status === "cancelled" ? vn + " đã hủy: " + name : vn + " đang chạy ngầm: " + name;
    const d = x.status === "done" ? (x.kind === "design" || x.kind === "op" ? "Outline đã lưu, mở chương trình để xem và sửa." : "Bộ slide đã lưu, mở chương trình để xem và mở slide.") : x.status === "failed" ? (x.error || "AI chưa trả lời được, mở chương trình để thử lại.") : x.status === "cancelled" ? "" : "Anh có thể rời trang, hệ thống sẽ báo khi xong.";
    return { jobKind: x.kind, kind: "job", act: false, id: "job:" + x.id + ":" + x.status, at: x.at || 0, title: t, detail: d, programId: x.progId, jobStatus: x.status };
  });
}
// Lịch sử việc chạy ngầm của một chương trình (hiện trên trang, không biến mất sau khi đã nhận kết quả)
async function list(progId) {
  const ids = (await readIdx()).filter((x) => x.progId === String(progId)).slice(0, 8), out = [];
  for (const x of ids) { const j = await get(x.id); if (j) out.push({ id: j.id, kind: j.kind, opName: (j.params && j.params.opName) || "", label: (j.kind === "op" && OPS[j.params && j.params.opName]) || KIND_VN[j.kind] || "Việc AI", status: j.status, createdAt: j.createdAt, updatedAt: j.updatedAt, error: j.status === "failed" ? clip(j.error, 300) : "", slides: j.result && j.result.slides || 0, saved: !!(j.result && j.result.saved) }); }
  return out;
}
module.exports = { list, create, get, latest, view, step, cancel, ack, poke, trigger, resumeStalled, notifications, STEPS, isActive };
