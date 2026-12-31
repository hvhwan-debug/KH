// "HÀNH TRÌNH 2026" của MỘT nhân viên: số liệu tổng kết năm để nhân viên tự xem lại (kiểu recap cuối năm).
// Chỉ gắn vào trang ĐÃ xác thực khuôn mặt (api/kt-history - tracuu.html, api/program-history - lichsu.html),
// trả về cho đúng chủ hồ sơ. Không trả email, ảnh, đáp án; chỉ số đếm, điểm và tên bài / chương trình của chính người đó.
// Số liệu lấy thẳng từ chỉ mục bài đã nộp (quiz.getIndexAll) và danh sách đăng ký chương trình (programs) - không ước lượng.
// Ngoài thời gian hiện recap (RECAP_FROM..RECAP_TO, giờ VN) thì trả null, không tốn công tính.
const quiz = require("./quiz");
const P = require("./programs");

const YEAR = 2026;
const DRIVE_KEY = "recap/drive-" + 2026 + ".json"; // bản chụp điểm danh các buổi đào tạo trên Google Drive (api/recap-data)
const store = require("./store");
const RECAP_FROM = "2026-12-15";
const RECAP_TO = "2027-01-31";
const VN = 7 * 3600e3;
const vnDate = (ms) => new Date((ms || 0) + VN).toISOString().slice(0, 10);
const inYear = (ms) => !!ms && new Date(ms + VN).getUTCFullYear() === YEAR;
const monthOf = (ms) => new Date(ms + VN).getUTCMonth(); // 0..11

function active(now) { const d = vnDate(now || Date.now()); return d >= RECAP_FROM && d <= RECAP_TO; }

// Điểm chính thức của một người trong năm: điểm TỐT NHẤT của mỗi đề (không tính bài luyện tập / thử nghiệm / bị ẩn)
function bestByExam(rows) {
  const best = {};
  rows.forEach((r) => { const p = r.period || ""; if (quiz.betterResult(r, best[p])) best[p] = r; });
  return best;
}
const avg = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);

// Danh hiệu: chọn MỘT, theo điều nổi bật nhất trong số liệu thật của người đó
function badgeOf(t, pg, att) {
  if (t.official >= 2 && t.avgPct >= 90) return { key: "star", name: "Ngôi sao phong độ", line: "Điểm trung bình từ 90% trở lên suốt cả năm." };
  if (t.improve != null && t.improve >= 15) return { key: "rise", name: "Người bứt phá", line: "Điểm bài gần nhất cao hơn bài đầu năm " + t.improve + " điểm phần trăm." };
  if (t.activeMonths >= 6) return { key: "steady", name: "Chiến binh bền bỉ", line: "Có mặt trên hệ thống kiểm tra " + t.activeMonths + " tháng trong năm." };
  if (att && att.sessions >= 4) return { key: "learner", name: "Người ham học", line: "Có mặt ở " + att.sessions + " buổi đào tạo trong năm." };
  if (pg.registered >= 3) return { key: "learner", name: "Người ham học", line: "Đăng ký " + pg.registered + " chương trình đào tạo trong năm." };
  if (t.practice >= 3) return { key: "practice", name: "Chăm luyện tập", line: "Tự làm " + t.practice + " bài luyện tập để chuẩn bị." };
  if (t.passed >= 1 && t.passed === t.graded) return { key: "pass", name: "Đạt trọn vẹn", line: "Đạt tất cả các bài kiểm tra có tính đạt / chưa đạt." };
  return { key: "start", name: "Người khởi hành", line: "Những bước đầu tiên đã được ghi lại trên hệ thống." };
}

async function forCode(code, opts) {
  try {
    const o = opts || {};
    if (!o.force && !active()) return null;
    const k = quiz.normCode(code); if (!k) return null;
    const idx = o.index || (await quiz.getIndexAll());
    const yearRows = idx.filter((r) => r.status === "submitted" && !r.hidden && !r.test && inYear(r.submittedAt));
    const mine = yearRows.filter((r) => quiz.normCode(r.code) === k).sort((a, b) => (a.submittedAt || 0) - (b.submittedAt || 0));
    const official = mine.filter((r) => !r.practice);
    const practice = mine.filter((r) => r.practice);

    // Tên đề + ngưỡng đạt (đọc mỗi đề một lần)
    const stCache = {};
    const st = async (p) => { if (!(p in stCache)) { try { stCache[p] = await quiz.getExamSettings(p); } catch (e) { stCache[p] = {}; } } return stCache[p]; };
    const titleOf = async (r) => { const s = await st(r.period || ""); return s.examTitle || r.examTitle || "Bài kiểm tra"; };

    const best = bestByExam(official), bestRows = Object.values(best);
    const bestPcts = bestRows.map((r) => Math.round(r.pct || 0));
    let passed = 0, graded = 0;
    for (const r of bestRows) { const ps = quiz.passState(r.pct || 0, await st(r.period || "")); if (ps !== null) { graded++; if (ps) passed++; } }
    const top = bestRows.slice().sort((a, b) => (b.pct || 0) - (a.pct || 0) || (b.score || 0) - (a.score || 0))[0] || null;

    const months = new Array(12).fill(0);
    mine.forEach((r) => { months[monthOf(r.submittedAt)]++; });
    const busiest = months.reduce((bi, v, i) => (v > months[bi] ? i : bi), 0);
    const totalSec = mine.reduce((s, r) => s + (r.durationSec > 0 && r.durationSec < 6 * 3600 ? r.durationSec : 0), 0);

    // Tiến bộ: bài chính thức ĐẦU TIÊN so với bài chính thức GẦN NHẤT trong năm (khác đề)
    let improve = null, impFrom = null, impTo = null;
    if (official.length >= 2) {
      const f = official[0], l = official[official.length - 1];
      if ((f.period || "") !== (l.period || "")) { improve = Math.round((l.pct || 0) - (f.pct || 0)); impFrom = Math.round(f.pct || 0); impTo = Math.round(l.pct || 0); }
    }

    // Xếp hạng trong toàn hệ thống: trung bình điểm tốt nhất mỗi đề, so với mọi người có bài chính thức trong năm
    let topPct = null, peers = 0;
    if (bestPcts.length) {
      const byCode = {};
      yearRows.filter((r) => !r.practice).forEach((r) => { const c = quiz.normCode(r.code); const p = r.period || ""; (byCode[c] = byCode[c] || {}); if (quiz.betterResult(r, byCode[c][p])) byCode[c][p] = r; });
      const avgs = Object.keys(byCode).map((c) => ({ c, v: avg(Object.values(byCode[c]).map((r) => r.pct || 0)) }));
      peers = avgs.length;
      const myAvg = avg(bestRows.map((r) => r.pct || 0));
      const above = avgs.filter((x) => x.v > myAvg + 1e-9).length;
      const p = Math.max(1, Math.ceil(((above + 1) / Math.max(1, peers)) * 100));
      if (peers >= 10 && p <= 50) topPct = p; // chỉ nêu khi đủ đông và thuộc nửa trên - không làm ai nản
    }

    // Chương trình đào tạo đã đăng ký trong năm (hệ thống ghi nhận ĐĂNG KÝ và XÁC NHẬN THAM GIA, chưa có điểm danh thực tế)
    const KU = P.up(code), progs = [];
    try {
      for (const p of await P.list()) {
        const R = await P.regs(p.id), reg = R.regs[KU];
        if (!reg) continue;
        const when = p.startAt || reg.at || 0;
        if (!inYear(when)) continue;
        let confirmed = false;
        try { confirmed = !!(await P.getConfirms(p.id))[KU]; } catch (e) { confirmed = false; }
        progs.push({ title: p.title || "Chương trình đào tạo", at: when, confirmed });
      }
    } catch (e) { /* thiếu dữ liệu chương trình thì vẫn trả phần bài kiểm tra */ }
    progs.sort((a, b) => a.at - b.at);


    // ---- Buổi học có mặt (điểm danh thực tế lưu trên Google Drive) ----
    let attend = null;
    try {
      const DV = o.drive !== undefined ? o.drive : await store.get(DRIVE_KEY), KU3 = String(code || "").trim().toUpperCase();
      const ss = ((DV && DV.sessions) || []).filter((x) => String(x.date).slice(0, 4) === String(YEAR) && (x.codes || []).indexOf(KU3) >= 0).sort((a, b) => String(a.date).localeCompare(String(b.date)));
      if (ss.length) { const am = new Array(12).fill(0); ss.forEach((x) => { const m = parseInt(String(x.date).slice(5, 7), 10); if (m >= 1 && m <= 12) am[m - 1]++; }); attend = { sessions: ss.length, months: am, list: ss.slice(-5).map((x) => ({ title: x.title, date: x.date })) }; }
    } catch (e) { attend = null; }

    // ---- Tất cả chương trình đào tạo của năm, gộp mọi nền tảng: đăng ký trên kh.io.vn + buổi có điểm danh trên Drive ----
    // Trùng tên (bỏ dấu, ký tự đặc biệt) thì gộp một: có điểm danh = "có mặt", nếu không thì theo trạng thái đăng ký.
    const fold = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\b(livotec|karofi|krf|lvt|nganh \d|sr\d?|pcs?)\b/g, " ").replace(/\s+/g, " ").trim();
    const same = (a, b) => { const x = fold(a), y = fold(b); if (!x || !y) return false; const s1 = x.length < y.length ? x : y, s2 = s1 === x ? y : x; return s1.length >= 10 && s2.indexOf(s1) >= 0; };
    const allProg = [];
    progs.forEach((x) => allProg.push({ title: x.title, at: x.at, state: x.confirmed ? "confirmed" : "registered", src: "kh.io.vn" }));
    (attend ? (await (async () => { try { const DV = o.drive !== undefined ? o.drive : await store.get(DRIVE_KEY), KU5 = String(code || "").trim().toUpperCase(); return ((DV && DV.sessions) || []).filter((x) => String(x.date).slice(0, 4) === String(YEAR) && (x.codes || []).indexOf(KU5) >= 0); } catch (e) { return []; } })()) : []).forEach((x) => {
      const at = Date.parse(String(x.date).length === 7 ? x.date + "-15" : x.date) || 0, hit = allProg.find((y) => same(y.title, x.title));
      if (hit) { hit.state = "attended"; hit.src = hit.src === "drive" ? "drive" : "kh.io.vn + điểm danh"; } else allProg.push({ title: x.title, at, state: "attended", src: "drive", month: String(x.date).length === 7 });
    });
    allProg.sort((a, b) => a.at - b.at);
    const programsAll = allProg.length ? { total: allProg.length, attended: allProg.filter((x) => x.state === "attended").length, confirmed: allProg.filter((x) => x.state === "confirmed").length, kh: progs.length, other: allProg.filter((x) => x.src === "drive").length,
      list: allProg.slice(-5).map((x) => ({ title: x.title, at: x.at, state: x.state, src: x.src, month: !!x.month })) } : null;

    // ---- Tự học trên kh.io.vn: học liệu đã mở, tra cứu sản phẩm, câu hỏi gửi trợ lí KAI ----
    let self = null;
    try {
      const KU2 = String(code || "").trim().toUpperCase();
      const act = o.activity || (await store.get("kt/activity-log.json")) || [];
      const mineA = act.filter((x) => x && x.code === KU2 && inYear(x.at));
      const hlOpen = new Set(mineA.filter((x) => x.page === "hoclieu" && (x.action === "open" || x.action === "download") && x.target).map((x) => x.target));
      const spLook = mineA.filter((x) => x.page === "sanpham" && (x.action === "search" || x.action === "open" || x.action === "compare" || x.action === "cert")).reduce((n, x) => n + (x.n || 1), 0);
      const kaiLog = o.kai || (await store.get("kai/log.json")) || [];
      const kaiN = kaiLog.filter((l) => l && quiz.normCode(l.code) === k && inYear(l.ts)).length;
      if (hlOpen.size || spLook || kaiN) self = { docs: hlOpen.size, product: spLook, kai: kaiN };
    } catch (e) { self = null; }

    // ---- Giờ học: bạn hay học vào lúc nào trong ngày (giờ VN) ----
    // Gộp mọi lần chủ động trên hệ thống trong năm: bắt đầu làm bài, mở học liệu, tra cứu sản phẩm, hỏi KAI.
    let clock = null;
    try {
      const KU4 = String(code || "").trim().toUpperCase(), ts = [];
      mine.forEach((r) => ts.push(r.startedAt || r.submittedAt));
      const act2 = o.activity || (await store.get("kt/activity-log.json")) || [];
      act2.forEach((x) => { if (x && x.code === KU4 && inYear(x.at) && (x.page === "hoclieu" || x.page === "sanpham")) ts.push(x.at); });
      const kai2 = o.kai || (await store.get("kai/log.json")) || [];
      kai2.forEach((l) => { if (l && quiz.normCode(l.code) === k && inYear(l.ts)) ts.push(l.ts); });
      const hours = new Array(24).fill(0), wd = new Array(7).fill(0);
      ts.filter(inYear).forEach((t) => { const d = new Date(t + VN); hours[d.getUTCHours()]++; wd[d.getUTCDay()]++; });
      const n = hours.reduce((a, b) => a + b, 0);
      if (n >= 5) {
        // khung 3 giờ liền nhau đông nhất (vòng qua nửa đêm)
        let bs = 0, bv = -1; for (let h = 0; h < 24; h++) { const v = hours[h] + hours[(h + 1) % 24] + hours[(h + 2) % 24]; if (v > bv) { bv = v; bs = h; } }
        const peak = hours.indexOf(Math.max.apply(null, hours)), mid = (bs + 1) % 24;
        const P = mid >= 5 && mid < 8 ? ["early", "Chú chim sớm", "Bạn học khi cả thành phố còn đang ngủ."]
          : mid >= 8 && mid < 11 ? ["morning", "Người tập trung buổi sáng", "Đầu óc tỉnh táo nhất là lúc bạn chọn để học."]
          : mid >= 11 && mid < 14 ? ["noon", "Người tận dụng giờ nghỉ trưa", "Giờ nghỉ của người khác là giờ học của bạn."]
          : mid >= 14 && mid < 18 ? ["afternoon", "Người học giữa ca", "Bạn chen việc học vào giữa những chuyến thị trường."]
          : mid >= 18 && mid < 22 ? ["evening", "Người học buổi tối", "Xong việc ngày, bạn dành thời gian cho chính mình."]
          : ["night", "Cú đêm", "Khi mọi người đã nghỉ, bạn vẫn đang học."];
        const WD = ["Chủ nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];
        clock = { hours, n, peak, from: bs, to: (bs + 3) % 24, share: Math.round(100 * bv / n), type: P[0], name: P[1], line: P[2], day: WD[wd.indexOf(Math.max.apply(null, wd))] };
      }
    } catch (e) { clock = null; }

    // ---- Thế mạnh: mảng kiến thức làm đúng nhiều nhất (từ bài làm chính thức trong năm, cần ít nhất 6 câu/mảng) ----
    let strength = null;
    try {
      const cat = {};
      for (const r of official.slice(-25)) {
        let a = null; try { a = await quiz.getAttempt(r.id); } catch (e) { a = null; }
        ((a && a.paper) || []).forEach((q) => { if (!q || !q.category) return; const c = cat[q.category] || (cat[q.category] = { n: 0, ok: 0 }); c.n++; if (q.ok) c.ok++; });
      }
      const arr = Object.keys(cat).filter((c) => cat[c].n >= 6).map((c) => ({ name: c, n: cat[c].n, pct: Math.round(100 * cat[c].ok / cat[c].n) })).sort((x, y) => y.pct - x.pct || y.n - x.n);
      if (arr.length && arr[0].pct >= 60) strength = { name: arr[0].name, pct: arr[0].pct, n: arr[0].n, areas: arr.slice(0, 4) };
    } catch (e) { strength = null; }

    if (!mine.length && !progs.length && !self && !attend) return null;

    // Điểm tuân thủ: theo bài tốt nhất của mỗi đề chính thức có tính điểm tuân thủ (0 / 10 / 15 / 20 điểm mỗi bài)
    let compliance = null;
    try {
      const cr = bestRows.filter((r) => r.compliancePoints != null && isFinite(Number(r.compliancePoints))).sort((a, b) => (a.submittedAt || 0) - (b.submittedAt || 0));
      if (cr.length) {
        const ex = [];
        for (const r of cr) ex.push({ title: await titleOf(r), pts: Number(r.compliancePoints), at: r.submittedAt || 0 });
        compliance = { total: ex.reduce((x, e) => x + e.pts, 0), max: ex.length * 20, full: ex.filter((e) => e.pts >= 20).length, exams: ex.slice(-8) };
      }
    } catch (e) { compliance = null; }

    const firstRow = mine[0] || null;
    const tests = {
      total: mine.length, official: official.length, practice: practice.length, exams: bestRows.length,
      avgPct: bestPcts.length ? Math.round(avg(bestPcts)) : null,
      passed, graded,
      top: top ? { title: await titleOf(top), pct: Math.round(top.pct || 0) } : null,
      first: firstRow ? { title: await titleOf(firstRow), at: firstRow.submittedAt } : null,
      minutes: Math.round(totalSec / 60), months, busiest: mine.length ? busiest + 1 : null,
      activeMonths: months.filter((v) => v > 0).length, improve, impFrom, impTo, topPct, peers, compliance
    };
    const programs = { registered: progs.length, confirmed: progs.filter((x) => x.confirmed).length, list: progs.slice(-6).map((x) => ({ title: x.title, at: x.at, confirmed: x.confirmed })) };

    const name = (o.cand && o.cand.name) || (mine[mine.length - 1] || {}).name || "";
    return { year: YEAR, until: RECAP_TO, key: k + ":" + YEAR, code: k, tk: tkOf(k), who: "bạn", hon: "bạn", name, tests, programs, programsAll, attend, self, strength, clock, badge: badgeOf(tests, programs, attend) };
  } catch (e) { return null; }
}

// Ai đã xem Hành trình: máy chủ ký mã NV (tk) khi trả recap sau xác thực; trình duyệt gửi lại kèm tk khi mở / xem hết / tạo video / chia sẻ.
const VIEWS_KEY = "recap/views-" + YEAR + ".json";
const EVS = ["open", "end", "video", "share"];
function tkOf(code) { return require("crypto").createHmac("sha256", require("./config").cfg().secret || "x").update("recap:" + YEAR + ":" + code).digest("base64url").slice(0, 20); }
function okTk(code, tk) { const a = Buffer.from(tkOf(code)), b = Buffer.from(String(tk || "")); return a.length === b.length && require("crypto").timingSafeEqual(a, b); }
async function track(code, name, ev, ua) {
  if (EVS.indexOf(ev) < 0) return false;
  const now = Date.now();
  await require("./store").update(VIEWS_KEY, (cur) => {
    const d = cur && cur.people ? cur : { v: 1, people: {} };
    const p = d.people[code] || (d.people[code] = { name: "", first: now, last: 0, n: {} });
    if (name) p.name = String(name).slice(0, 80);
    p.last = now; p.n[ev] = Math.min(9999, (p.n[ev] || 0) + 1);
    if (ua) p.dev = /iphone|ipad|android|mobile/i.test(ua) ? "Điện thoại" : "Máy tính";
    return d;
  });
  return true;
}
async function views() { const d = await require("./store").get(VIEWS_KEY); return d && d.people ? d.people : {}; }

module.exports = { forCode, active, YEAR, DRIVE_KEY, okTk, track, views };
