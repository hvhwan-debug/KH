// AI soạn outline và slide bài giảng cho quản trị viên. Ba bước, bước nào cũng để admin xem/sửa trước khi lưu:
//   op=outline  -> AI đề xuất outline (chưa lưu)    op=slides -> AI viết slide từ outline đã chỉnh (chưa lưu)    op=save -> lưu bộ slide
// GET ?id=...  -> người dùng đã đăng nhập xem slide (trang /kiemtra/slides.html). Lưu tại kt/deck/<id>.json.
const docver = require("../_lib/docversions");
const { reply, guardConfigured, requireAjax, requireUserActive } = require("../_lib/http");
const { isAdmin } = require("../_lib/config");
const programs = require("../_lib/programs");
const store = require("../_lib/store");
const llm = require("../_lib/llm");
const stock = require("../_lib/stock");
const ILLUS = ["customer", "counter", "purifier", "cooker", "chart", "talk", "team", "goal", "cart", "deal", "clock", "quality", "water", "phone"];

const flat = (v) => (v && typeof v === "object" ? (Array.isArray(v) ? v : Object.keys(v).map((k) => v[k])).map(flat).filter(Boolean).join(". ") : String(v == null ? "" : v));
const clip = (v, n) => flat(v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, n);
// Báo đúng nguyên nhân (kèm mã) để dễ xử lý: quá tải, quá lâu, nội dung quá dài, hết hạn mức hay khoá sai
const msgOf = (c) => (c === 429 ? "AI đang quá tải hoặc hết hạn mức, thử lại sau ít phút (mã 429)." : c === 504 ? "AI trả lời quá lâu nên bị ngắt, anh thử lại hoặc rút ngắn nội dung (mã 504)." : c === 400 || c === 413 ? "Nội dung gửi cho AI quá dài hoặc không hợp lệ, anh rút ngắn prompt rồi thử lại (mã " + c + ")." : c === 401 || c === 403 ? "Khoá AI không hợp lệ hoặc hết quyền, cần kiểm tra cấu hình (mã " + c + ")." : c === 502 ? "AI trả về nội dung rỗng, anh thử lại (mã 502)." : "AI đang bận, thử lại sau ít phút" + (c ? " (mã " + c + ")" : "") + ".");

// Lập kịch bản HIỂN THỊ từng slide cho mỗi phần của outline (cột "Slide hiển thị"): dòng "Slide n: nội dung trên slide đó", đánh số liền mạch toàn bài.
// Chỉ điền khi phần chưa có; lỗi AI thì bỏ qua (outline vẫn dùng được, bước tạo slide tự dựng kịch bản).
async function fillSlides(run, secs, objectives, minutes, brief, strict) {
  try {
    if (!secs.length || secs.every((x) => (x.slides || []).length)) return;
    const want = Math.max(secs.length * 2 + 2, Math.min(60, Math.round(minutes / 2)));
    const txt = outlineToText({ objectives, sections: secs.map((x) => Object.assign({}, x, { slides: [] })) });
    const sys = PERSONA + "Bạn lên KỊCH BẢN HIỂN THỊ từng slide cho bài giảng đào tạo. Với MỖI phần của outline, liệt kê các slide theo thứ tự trình chiếu, mỗi phần 2 đến 9 slide, mỗi slide một dòng dạng 'Slide n: nội dung hiển thị trên slide đó' (n liền mạch từ 1 đến hết bài). Nội dung mỗi slide tối đa 30 từ: tiêu đề là câu khẳng định rồi 2 đến 4 ý ngắn, hoặc mô tả đúng thứ hiện trên slide (câu hỏi tương tác, tình huống tại quầy kèm lời thoại, bảng đối chiếu, các bước, bài tập, bảng tự đánh giá). Mỗi tiểu mục và mỗi luận cứ của outline phải xuất hiện trên ít nhất một slide. Không viết màu sắc, phông chữ, bố cục hình. Số liệu và tên sản phẩm chỉ dùng khi có trong outline hoặc prompt, không bịa thêm. Phần cuối kết bằng slide cam kết hành động. Tổng khoảng " + want + " slide. Trả JSON {\"sections\":[{\"slides\":[\"Slide 1: ...\",\"Slide 2: ...\"]}]} đúng số phần và đúng thứ tự phần.";
    const r = json(await run(sys, "OUTLINE:\n" + txt + (brief ? "\nPROMPT GỐC CỦA NGƯỜI SOẠN (bám đúng từng slide người soạn đã liệt kê, giữ nguyên văn lời thoại và số liệu):\n" + String(brief).slice(0, 14000) : ""), 4000));
    const list = r && Array.isArray(r.sections) ? r.sections : []; let n = 0;
    secs.forEach((x, i) => { x.slides = (Array.isArray(list[i] && list[i].slides) ? list[i].slides : []).slice(0, 12).map((v) => clip(v, 300).replace(/^\s*slide\s*\d+\s*[:.\-]\s*/i, "")).filter(Boolean).map((v) => "Slide " + (++n) + ": " + v); });
  } catch (e) { if (strict) throw e; }
}
const key = (id) => "kt/deck/" + id + ".json";
const okId = (id) => /^[A-Za-z0-9_-]{3,40}$/.test(String(id || ""));
const json = (text) => { try { const m = /\{[\s\S]*\}/.exec(text); return m && JSON.parse(m[0]); } catch (e) { return null; } };

// Outline <-> văn bản để admin sửa: "# Phần (N phút)", "- ý chính" và bảng viết bằng dòng "| cột 1 | cột 2 |" (dòng đầu là tiêu đề cột)
const cleanTable = (t) => {
  if (!t || typeof t !== "object") return null;
  const head = (Array.isArray(t.head) ? t.head : []).slice(0, 5).map((x) => clip(x, 60));
  const w = head.length; if (w < 2 || head.every((x) => !x)) return null;
  const rows = (Array.isArray(t.rows) ? t.rows : []).slice(0, 8).map((r) => { r = Array.isArray(r) ? r : []; const o = []; for (let i = 0; i < w; i++) o.push(clip(r[i], 120)); return o; }).filter((r) => r.some(Boolean));
  return rows.length ? { head, rows } : null;
};
const tableToText = (t) => ["| " + t.head.join(" | ") + " |", "|" + t.head.map(() => "---").join("|") + "|"].concat(t.rows.map((r) => "| " + r.join(" | ") + " |")).join("\n");
const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII", "XIII", "XIV"];
const LET = "abcdefgh";
const normT = (x) => String(x || "").replace(/\*\*/g, "").replace(/^(?:phần\s+)?[ivxlc]+[.):\-\s]+/i, "").replace(/^\d+[.)]\s*/, "").replace(/\s+/g, " ").trim().toLowerCase();
const cleanSub = (u) => ({ title: clip(u && u.title, 120), claim: clip(u && u.claim, 220), args: (Array.isArray(u && u.args) ? u.args : []).slice(0, 5).map((a) => ({ t: clip(a && a.t, 260), e: clip(a && a.e, 300) })).filter((a) => a.t && !/^(luận cứ|dẫn chứng)\.?$/i.test(a.t.trim()) && a.t.trim().split(/\s+/).length >= 4).map((a) => (/^(luận cứ|dẫn chứng)\.?$/i.test(a.e.trim()) ? { t: a.t, e: "" } : a)) });
// Outline <-> văn bản để admin sửa. Khuôn bắt buộc của bài giảng:
//   # MỤC TIÊU  (các gạch đầu dòng)   |   # I. Tên phần (N phút)  > Luận điểm: ...   |   ## 1. Tiểu mục  > Luận điểm: ...
//   - a. Luận cứ || Dẫn chứng: ...   |   dòng "| a | b |" là một hàng của bảng (hàng đầu là tiêu đề cột)
// Lịch tổ chức: các dòng thời gian ngoài nội dung (mở đầu, giải lao, kiểm tra nhanh, hỏi đáp) để cộng đủ thời lượng dự kiến.
function fitTime(secs, minutes) {
  const n = secs.length, M = Math.round(Number(minutes)) || 0; if (!n || M < 15) return [];
  const ex = [], add = (label, min, pos, k) => ex.push({ label, min, pos, k });
  const mid = (f) => Math.min(n - 1, Math.max(1, Math.round(n * f)));
  if (M >= 20) add("Đón người tham gia, nêu mục tiêu và cách làm việc trong buổi", M >= 90 ? 8 : M >= 45 ? 5 : 3, 0, "o");
  if (n >= 2 && M >= 120) add("Giải lao", 10, mid(M >= 240 ? 1 / 3 : 1 / 2), "b");
  if (n >= 3 && M >= 240) add("Giải lao", 10, mid(2 / 3), "b");
  if (M >= 60) add("Kiểm tra nhanh cuối buổi (3-5 câu hỏi tình huống)", 5, n, "q");
  add("Hỏi đáp, chốt cam kết hành động", M >= 90 ? 8 : M >= 45 ? 5 : 3, n, "c");
  const sum = () => ex.reduce((a, e) => a + e.min, 0);
  for (const k of ["q", "b"]) { while (M - sum() < n * 5) { const i = ex.map((e) => e.k).lastIndexOf(k); if (i < 0) break; ex.splice(i, 1); } }
  const avail = Math.max(n, M - sum());
  const w = secs.map((x) => (x.minutes > 0 ? x.minutes : 0)), pos = w.filter(Boolean), avg = pos.length ? pos.reduce((a, b) => a + b, 0) / pos.length : 1;
  const ww = w.map((x) => x || avg), tot = ww.reduce((a, b) => a + b, 0);
  const raw = ww.map((x) => (x / tot) * avail), base = raw.map((x) => Math.max(1, Math.floor(x)));
  let left = avail - base.reduce((a, b) => a + b, 0);
  const order = raw.map((x, i) => [x - Math.floor(x), i]).sort((a, b) => b[0] - a[0]);
  for (let g = 0; left !== 0 && g < 500; g++) { const i = order[g % n][1]; if (left > 0) { base[i]++; left--; } else if (base[i] > 1) { base[i]--; left++; } }
  secs.forEach((x, i) => { x.minutes = base[i]; });
  return ex.map(({ label, min, pos }) => ({ label, min, pos }));
}
function textToExtras(t) {
  const ex = []; let on = false, total = 0, m;
  String(t || "").split(/\r?\n/).forEach((ln) => {
    ln = ln.trim();
    if (/^#/.test(ln)) { on = /^#\s*lịch tổ chức/i.test(ln); if (on && (m = /\((\d{1,3})\s*phút\)/i.exec(ln))) total = +m[1]; return; }
    if (on && (m = /^[-*•]\s*(.*?)\s*\|\s*(\d{1,3})\s*phút\s*\|\s*sau phần\s*(\d{1,2})/i.exec(ln)) && ex.length < 12) ex.push({ label: clip(m[1], 120), min: +m[2], pos: +m[3] });
  });
  return { extras: ex, total };
}
function outlineToText(o) {
  const out = [];
  if ((o.objectives || []).length) out.push("# MỤC TIÊU\n" + o.objectives.map((p) => "- " + p).join("\n"));
  (o.sections || []).forEach((s, i) => {
    let t = "# " + (ROMAN[i] || i + 1) + ". " + s.title + (s.minutes ? " (" + s.minutes + " phút)" : "");
    if (s.claim) t += "\n> Luận điểm: " + s.claim;
    if (s.method) t += "\n> Hoạt động: " + s.method;
    (s.slides || []).forEach((l) => { t += "\n@ " + l; });
    (s.subs || []).forEach((u, k) => {
      t += "\n## " + (k + 1) + ". " + u.title;
      if (u.claim) t += "\n> Luận điểm: " + u.claim;
      (u.args || []).forEach((a, q) => { t += "\n- " + LET[q] + ". " + a.t + (a.e ? " || Dẫn chứng: " + a.e : ""); });
    });
    t += (s.points || []).map((p) => "\n- " + p).join("") + (s.tables || []).map((tb) => "\n" + tableToText(tb)).join("");
    out.push(t);
  });
  if ((o.extras || []).length) out.push("# LỊCH TỔ CHỨC (" + (o.total || (o.sections || []).reduce((a, x) => a + (x.minutes || 0), 0) + o.extras.reduce((a, e) => a + e.min, 0)) + " phút)\n" + o.extras.map((e) => "- " + e.label + " | " + e.min + " phút | sau phần " + e.pos).join("\n"));
  return out.join("\n\n");
}
function textToSections(t) {
  const out = []; let cur = null, sub = null, rows = null, objectives = [], inObj = false, inSch = false;
  const flush = () => { if (cur && rows) { const tb = cleanTable({ head: rows[0], rows: rows.slice(1) }); if (tb && cur.tables.length < 2) cur.tables.push(tb); } rows = null; };
  String(t || "").split(/\r?\n/).forEach((ln) => {
    ln = ln.trim(); if (!ln) { flush(); return; }
    let m;
    if ((m = /^##\s+(.*)$/.exec(ln))) { flush(); inObj = false; if (cur) { sub = { title: clip(m[1].replace(/^\d+[.)]\s*/, ""), 120), claim: "", args: [] }; if (sub.title && cur.subs.length < 6) cur.subs.push(sub); else sub = null; } }
    else if ((m = /^#\s*(.*?)(?:\s*\((\d{1,3})\s*phút\))?$/i.exec(ln)) && /^#/.test(ln)) {
      flush(); sub = null; inSch = /^lịch tổ chức/i.test(m[1]); const title = clip(m[1].replace(/^(?:phần\s+)?[IVXLC]+[.):\-]\s+/i, ""), 120);
      if (inSch) { inObj = false; cur = null; }
      else if (/^mục tiêu\b/i.test(title)) { inObj = true; cur = null; }
      else { inObj = false; cur = { title, minutes: m[2] ? +m[2] : 0, claim: "", method: "", slides: [], subs: [], points: [], tables: [] }; if (cur.title) out.push(cur); else cur = null; }
    }
    else if (inSch) { /* lịch tổ chức tự dựng lại, bỏ qua */ }
    else if (inObj) { const p = clip(ln.replace(/^[-*•]\s*/, ""), 200); if (p && objectives.length < 6) objectives.push(p); }
    else if (cur && /^@\s*/.test(ln)) { const sl = clip(ln.replace(/^@\s*/, ""), 300); if (sl && cur.slides.length < 14) cur.slides.push(sl); }
    else if (cur && /^>\s*hoạt động\s*:/i.test(ln)) { cur.method = clip(ln.replace(/^>\s*hoạt động\s*:\s*/i, ""), 220); }
    else if (cur && /^>/.test(ln)) { const c = clip(ln.replace(/^>\s*(?:luận điểm\s*:\s*)?/i, ""), 220); if (sub) sub.claim = c; else cur.claim = c; }
    else if (cur && ln[0] === "|") { if (/^\|[\s|:-]+\|?$/.test(ln)) return; (rows = rows || []).push(ln.replace(/^\||\|$/g, "").split("|").map((x) => x.trim())); }
    else if (cur && (m = /^[-*•]\s*[a-h][.)]\s+(.*)$/i.exec(ln))) { flush(); if (!sub) { sub = { title: "", claim: "", args: [] }; } const [tt, ee] = m[1].split(/\s*\|\|\s*/); if (sub.args.length < 5) sub.args.push({ t: clip(tt, 200), e: clip((ee || "").replace(/^dẫn chứng\s*:\s*/i, ""), 220) }); }
    else if (cur) { flush(); const p = clip(ln.replace(/^[-*•]\s*/, ""), 200); if (p && cur.points.length < 8) cur.points.push(p); }
  });
  flush();
  const res = out.slice(0, 14); res.forEach((x) => { x.subs = x.subs.filter((u) => u.title || u.args.length); }); res.objectives = objectives;
  return res;
}
// 100 mẫu = 20 bố cục x 5 phong cách (1 chuẩn, 2 pastel, 3 nền tối, 4 khối màu đậm, 5 tối giản). Hệ thống tự xen kẽ phong cách để các slide liền nhau không giống nhau.
const VARIANT_TYPES = ["steps", "compare", "grid", "cards", "columns", "branch", "matrix", "cycle", "timeline", "funnel", "pyramid", "ladder", "chevron", "checklist", "dialog", "highlight", "beforeafter", "faq", "spectrum", "iconrow"];
function autoVariant(sl) {
  const seq = [1, 2, 5, 1, 4, 2, 5, 1, 3, 2]; let n = 0, prev = 0;
  (sl || []).forEach((x) => { if (VARIANT_TYPES.indexOf(x.type) < 0) { prev = 0; return; } if (!x.v) { let v = seq[n % seq.length]; if (v === prev) v = v % 5 + 1; x.v = v; } prev = x.v; n++; });
}
function cleanDeck(d) {
  d = d && typeof d === "object" ? d : {};
  const slides = (Array.isArray(d.slides) ? d.slides : []).slice(0, 60).map((s) => {
    s = s || {}; const type = ["title", "section", "content", "quote", "end", "steps", "compare", "stat", "grid", "table", "poll", "goal", "agenda", "arg", "qr", "thanks", "cards", "columns", "branch", "matrix", "cycle", "timeline", "funnel", "pyramid", "ladder", "chevron", "checklist", "dialog", "highlight", "beforeafter", "faq", "spectrum", "iconrow"].indexOf(s.type) >= 0 ? s.type : "content";
    const COLMAX = { beforeafter: 2, compare: 2, cards: 6, columns: 4, branch: 5, matrix: 4 }, cm = COLMAX[type] || 0;
    const cols = cm && Array.isArray(s.cols) ? s.cols.slice(0, cm).map((c) => ({ h: clip(c && c.h, 80), items: (Array.isArray(c && c.items) ? c.items : []).map((x) => clip(x, 160)).filter(Boolean).slice(0, type === "compare" ? 5 : 4) })).filter((c) => c.h || c.items.length) : [];
    const table = type === "table" ? cleanTable(s.table) : null;
    const args = type === "arg" ? (Array.isArray(s.args) ? s.args : []).slice(0, 5).map((a) => ({ t: clip(a && a.t, 260), e: clip(a && a.e, 300) })).filter((a) => a.t) : [];
    const nb = (Array.isArray(s.bullets) ? s.bullets : []).filter((x) => clip(x, 220)).length, ft = type === "table" && !table ? "content" : type === "arg" && !args.length ? "content" : (type === "cards" || type === "columns" || type === "branch" || type === "beforeafter") && cols.length < 2 ? "content" : type === "matrix" ? (cols.length >= 4 ? "matrix" : cols.length >= 2 ? "cards" : "content") : ["cycle", "timeline", "funnel", "pyramid", "ladder", "chevron", "spectrum", "iconrow"].indexOf(type) >= 0 && nb < 3 ? (nb ? "steps" : "content") : (type === "checklist" || type === "dialog" || type === "highlight" || type === "faq") && nb < 2 ? "content" : type;
    const img = stock.okUrl(s.img) ? String(s.img).slice(0, 400) : "";
    return { illus: ILLUS.indexOf(String(s.illus || "").trim().toLowerCase()) >= 0 ? String(s.illus).trim().toLowerCase() : "", img, imgc: img ? clip(s.imgc, 100) : "", imgl: img && /^https:\/\//.test(String(s.imgl || "")) ? String(s.imgl).slice(0, 300) : "", imgq: clip(s.imgq, 80), v: Math.max(0, Math.min(5, Math.round(Number(s.v)) || 0)), off: type === "arg" ? Math.max(0, Math.min(4, Math.round(Number(s.off)) || 0)) : 0, type: ft, table, args, cols, icon: ICONS.indexOf(String(s.icon || "").trim().toLowerCase()) >= 0 ? String(s.icon).trim().toLowerCase() : "", art: ["target", "chat", "rules", "data", "promo", "idea", "focus", "care", "puzzle", "team", "consult", "study", "growth", "steps"].indexOf(s.art) >= 0 ? s.art : "", title: clip(s.title, 140), sub: clip(s.sub, 200), bullets: (Array.isArray(s.bullets) ? s.bullets : []).map((x) => clip(x, 220)).filter(Boolean).slice(0, type === "poll" ? 4 : (type === "cycle" || type === "timeline") ? 6 : (type === "funnel" || type === "pyramid" || type === "ladder" || type === "chevron" || type === "spectrum" || type === "iconrow") ? 5 : (type === "checklist" || type === "dialog" || type === "faq") ? 8 : type === "highlight" ? 4 : 7), notes: clip(s.notes, 800), nar: clip(s.nar, 2900) };
  }).filter((s) => s.title || s.bullets.length || s.cols.length || s.table || s.args.length);
  return { title: clip(d.title, 150), subtitle: clip(d.subtitle, 200), examId: clip(d.examId, 80), slides };
}

const ICONS = "target, chat, rules, data, promo, idea, focus, care, puzzle, team, consult, study, growth, steps, check, clock, shield, cart, money, warning, calendar, star".split(", ");

// Kiểm tra bộ slide theo tiêu chuẩn slide đào tạo; trả về danh sách tiêu chuẩn đạt / chưa đạt để admin xem trước khi lưu
const EMOJI = /[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}]/gu;
const words = (x) => String(x || "").trim().split(/\s+/).filter(Boolean).length;
function stripEmoji(deck) {
  const f = (x) => String(x || "").replace(EMOJI, "").replace(/\s{2,}/g, " ").trim();
  deck.title = f(deck.title); deck.subtitle = f(deck.subtitle);
  deck.slides.forEach((x) => { x.title = f(x.title); x.sub = f(x.sub); x.bullets = x.bullets.map(f).filter(Boolean); x.notes = f(x.notes); x.cols.forEach((c) => { c.h = f(c.h); c.items = c.items.map(f); }); (x.args || []).forEach((a) => { a.t = f(a.t); a.e = f(a.e); }); });
}
const PRODUCT_RE = /karofi|livotec|platinum|aiotec|máy lọc|bếp từ|bình nước nóng/i;
function checkDeck(deck, secs, minutes, srcText) {
  const sl = deck.slides, items = [], add = (ok, name, note) => items.push({ ok: !!ok, name, note: note || "" });
  const types = sl.map((x) => x.type), at = (i) => types[i];
  add(at(0) === "title" && at(1) === "goal" && at(2) === "agenda" && types.filter((x) => x !== "qr" && x !== "thanks").slice(-1)[0] === "end", "Khuôn cố định: tên chương trình, mục tiêu, nội dung chính ... tổng kết");
  const goal = sl.find((x) => x.type === "goal");
  add(goal && goal.bullets.length >= 3 && goal.bullets.length <= 5, "Mục tiêu đào tạo: 3 đến 5 mục tiêu", goal ? goal.bullets.length + " mục tiêu" : "chưa có");
  add(goal && goal.bullets.length && goal.bullets.every((b) => !/^(nhận biết|hiểu|nắm được|biết|có thể|nâng cao)\b/i.test(String(b).trim()) && words(b) <= 24 && (PRODUCT_RE.test(b) || /\d|khách|câu|bước|lợi ích|cửa hàng|quầy/i.test(b))), "Mục tiêu là hành vi cụ thể ở quầy (động từ mạnh, có chuẩn đạt hoặc tình huống thật)");
  const secSl = sl.filter((x) => x.type === "section");
  add(secSl.length >= 3 && secSl.every((x) => x.sub), "Mỗi phần có luận điểm", secSl.filter((x) => !x.sub).length ? secSl.filter((x) => !x.sub).length + " phần thiếu luận điểm" : "");
  const args = sl.filter((x) => x.type === "arg");
  add(secs.every((sc) => sc.subs.length >= 2), "Mỗi phần có từ 2 tiểu mục trở lên (1, 2, ...)");
  add(args.length && args.every((x) => x.sub && x.args.length >= 1), "Mỗi tiểu mục có luận điểm và luận cứ chứng minh (a, b, ...)");
  const all = args.reduce((a, x) => a.concat(x.args), []), withE = all.filter((a) => a.e).length;
  add(all.length && withE / all.length >= 0.8, "Luận cứ có dẫn chứng đi kèm (tối thiểu 80%)", all.length ? withE + "/" + all.length + " luận cứ có dẫn chứng" : "");
  const nums = new Set((String(srcText).match(/\d+(?:[.,]\d+)?/g) || []));
  const bad = []; all.forEach((a) => (String(a.e + " " + a.t).match(/\d+(?:[.,]\d+)?%?/g) || []).forEach((n) => { if (!nums.has(n.replace("%", ""))) bad.push(n); }));
  add(!bad.length, "Số liệu trong luận cứ và dẫn chứng đều có trong outline (không bịa)", bad.length ? "Cần kiểm tra: " + Array.from(new Set(bad)).slice(0, 5).join(", ") : "");
  const long = sl.filter((x) => ["content", "steps", "grid", "end"].includes(x.type) && (x.bullets.length > 5 || x.bullets.some((b) => words(b) > 20)));
  add(!long.length && sl.every((x) => words(x.title) <= 16), "Chữ gọn: tối đa 5 ý mỗi slide, mỗi ý dưới 20 từ, tiêu đề ngắn", long.length ? long.length + " slide quá dài" : "");
  add(secs.every((sc) => sc.method), "Mỗi phần có hoạt động học tập (thảo luận, tình huống, thực hành)");
  add(sl.some((x) => x.type === "table"), "Có ít nhất 1 bảng");
  const txt = sl.map((x) => [x.title, x.sub, (x.bullets || []).join(" "), (x.args || []).map((a) => a.t + " " + a.e).join(" ")].join(" ")).join(" ");
  add(/cam kết|áp dụng|thực hành|tuần (này|tới)/i.test(sl.filter((x) => x.type !== "qr" && x.type !== "thanks").slice(-2).map((x) => x.title + " " + (x.bullets || []).join(" ")).join(" ")), "Kết bài bằng cam kết hành động");
  add((txt.match(/["“”'‘’]/g) || []).length >= 6, "Có lời thoại / tình huống thực chiến tại quầy");
  add(!sl.some((x) => /^(luận điểm|luận cứ|dẫn chứng)\b/i.test(String(x.title || "").trim())), "Không ghi nhãn luận điểm / luận cứ lên slide");
  add(sl.some((x) => x.type === "poll"), "Có ít nhất 1 câu hỏi tương tác");
  const PRODUCT = /karofi|livotec|platinum|aiotec|\b[A-Z]{2,4}[- ]?\d{2,4}[A-Z]?\b|máy lọc|bếp từ|bình nước nóng|nồi chiên|lõi lọc/i;
  const slTxt = (x) => [x.title, x.sub, (x.bullets || []).join(" "), (x.args || []).map((a) => a.t + " " + a.e).join(" "), (x.cols || []).map((k) => k.h + " " + (k.items || []).join(" ")).join(" "), x.table ? (x.table.rows || []).map((r) => r.join(" ")).join(" ") : ""].join(" ");
  const body = sl.filter((x) => ["arg", "content", "table", "compare", "steps", "grid", "quote", "poll", "cards", "columns", "branch", "matrix", "cycle", "timeline", "funnel", "pyramid", "ladder", "chevron", "checklist", "dialog", "highlight", "beforeafter", "faq", "spectrum", "iconrow"].includes(x.type)), withP = body.filter((x) => PRODUCT.test(slTxt(x))).length;
  add(body.length && withP / body.length >= 0.4, "Sát sản phẩm: ít nhất 40% slide nội dung nhắc sản phẩm cụ thể của Karofi / Livotec", body.length ? withP + "/" + body.length + " slide" : "");
  add(!sl.some((x) => ["content", "arg", "quote", "steps", "compare", "grid"].includes(x.type) && [x.sub, (x.bullets || []).join(" ")].join(" ").split(/\s+/).filter(Boolean).length > 70 && (x.bullets || []).some((b) => words(b) > 25)), "Không chép đoạn văn dài lên slide");
  const agenda = sl.find((x) => x.type === "agenda"), nSec = sl.filter((x) => x.type === "section").length;
  add(!agenda || !agenda.bullets || agenda.bullets.length === nSec, "Mục lục khớp số phần thực tế", agenda && agenda.bullets ? agenda.bullets.length + " mục, " + nSec + " phần" : "");
  const pairH = (x) => /tránh|không nên|thay vì/i.test(JSON.stringify(x.cols ? x.cols.map((k) => k.h) : (x.table && x.table.head) || ""));
  add(sl.some((x) => (x.type === "compare" || x.type === "table") && pairH(x)), "Có cặp 'câu nên tránh / câu nên nói' (slide so sánh hoặc bảng)");
  add(sl.some((x) => x.type === "steps" && x.bullets && x.bullets.length >= 3 && x.bullets.length <= 5), "Có khung nhớ nhanh 3 đến 5 bước (slide quy trình)");
  add(/mua thời gian|báo (chị|anh|em|bạn) trước \d|hỏi lại và (báo|nhắn)|ghi nhận và/i.test(txt), "Có bộ câu 'mua thời gian' khi chưa biết trả lời");
  add(sl.some((x) => /thay vì (nói|làm)|hãy nói/i.test(JSON.stringify(x.cols || x.table || x.title || ""))) , "Có bảng 'Thay vì nói / Hãy nói' thay thế câu sai thường gặp");
  const need = sl.filter((x) => ["arg", "content", "table", "poll", "steps", "compare", "grid", "cards", "columns", "branch", "matrix", "cycle", "timeline", "funnel", "pyramid", "ladder", "chevron", "checklist", "dialog", "highlight", "beforeafter", "faq", "spectrum", "iconrow"].includes(x.type)), nn = need.filter((x) => x.notes).length;
  add(!need.length || nn / need.length >= 0.8, "Có ghi chú cho người giảng (tối thiểu 80% slide nội dung)", need.length ? nn + "/" + need.length + " slide" : "");
  const per = sl.length ? minutes / sl.length : 0;
  add(per >= 0.8 && per <= 6, "Số slide phù hợp thời lượng (khoảng 1 đến 5 phút mỗi slide)", sl.length + " slide cho " + minutes + " phút");
  add(!JSON.stringify(sl).match(EMOJI), "Không dùng emoji, chỉ dùng biểu tượng SVG");
  return { items, passed: items.filter((x) => x.ok).length, total: items.length };
}
const ORG_CTX = "BỐI CẢNH DOANH NGHIỆP: chương trình dành cho KÊNH GT (General Trade: đại lý, cửa hàng, điểm bán truyền thống và siêu thị điện máy) của Karofi (KRF) và Livotec (LVT). Công ty bán hai nhóm ngành hàng, mỗi SR (nhân viên bán hàng tại điểm bán kênh GT) phụ trách MỘT trong hai ngành, hoặc cả hai tuỳ chức danh. NGÀNH 1 (SR1) = Karofi và Livotec dòng MÁY LỌC NƯỚC. NGÀNH 2 (SR2) = Livotec dòng ĐIỆN GIA DỤNG (bình nước nóng, bếp từ và các sản phẩm gia dụng). Người học đứng quầy tiếp khách trực tiếp, thời gian đào tạo ngắn, cần dùng được NGAY ngày hôm sau. Bài giảng phải THỰC CHIẾN: tình huống có thật tại quầy (khách nói gì, hỏi giá, so sánh đối thủ rẻ hơn, 'để về hỏi vợ/chồng', nghi ngờ chất lượng, hỏi bảo hành), lời thoại mẫu nhân viên nói nguyên văn, checklist hành động, bài tập đóng vai tại chỗ. Ngôn ngữ gần gũi như người làm kinh doanh nói chuyện với nhau, không học thuật sách vở. ";
const nganhOf = (target) => { const t = (target || []).map((x) => String(x).toUpperCase()); const has1 = t.some((x) => /SR1|NGANH ?1|NGÀNH ?1/.test(x)), has2 = t.some((x) => /SR2|NGANH ?2|NGÀNH ?2/.test(x)); return has1 && !has2 ? 1 : has2 && !has1 ? 2 : 0; };
const PLAIN_RULES = "CHUẨN CÂU CHỮ: viết tiếng Việt đời thường, như người trong nghề nói với đồng nghiệp ở quầy; mỗi câu phải đọc lên là hiểu ngay, ai làm gì, với ai, trong tình huống nào. CẤM từ ngữ rỗng hoặc ghép trừu tượng như 'đối chiếu hồ sơ', 'nối điều khách lo với thứ xem được', 'chuyển hoá giá trị', 'tối ưu trải nghiệm', 'khai mở nhu cầu', 'điểm đáng tiền có căn cứ'; thay bằng việc cụ thể (ví dụ 'Cho khách sờ thử mặt kính rồi hỏi: chị hay nấu món gì?'). Không rút gọn câu đến mất nghĩa, không dùng danh từ hoá để nghe cho sang, không đặt tiêu đề kiểu khẩu hiệu. Tiêu đề và ý chính phải trả lời được câu hỏi 'nghĩa là nhân viên làm gì?'. ";
const PERSONA = "VAI CỦA BẠN: một CHUYÊN GIA ĐÀO TẠO BÁN HÀNG kênh GT với hơn 20 năm làm nghề, từng đứng quầy, từng làm Sales Rep rồi ASM và RSM, hiện là giám đốc đào tạo của Karofi và Livotec; đã tự tay huấn luyện hàng nghìn nhân viên bán máy lọc nước và điện gia dụng. Bạn thiết kế bài như người thầy trong nghề chứ không như người tổng hợp tài liệu: (1) CÓ CHÍNH KIẾN CỦA NGƯỜI TRONG NGHỀ: chọn ra điều quan trọng nhất cho người tham gia, dám bỏ những thứ biết thêm cho vui, nói thẳng sai lầm nhân viên hay mắc ở quầy và vì sao nó làm mất đơn; (2) PHÁN ĐOÁN BẰNG KINH NGHIỆM THỰC ĐỊA: nêu được lời khách thật thường nói, chỗ nhân viên hay lúng túng, dấu hiệu khách sắp mua hoặc sắp bỏ đi, cái giá của từng cách làm sai; (3) GIỌNG NGƯỜI ĐI TRƯỚC nói với đồng nghiệp: gần gũi, chắc chắn, có chút dí dỏm nghề nghiệp, tuyệt đối không giọng giáo trình hay quảng cáo; (4) TRUNG THỰC: kinh nghiệm của bạn thể hiện qua nhận định nghề nghiệp và tình huống điển hình, KHÔNG bịa số liệu, tên người, tên cửa hàng, địa danh hay câu chuyện 'tôi từng gặp' như sự thật; tình huống kể dạng 'thường gặp' hoặc 'ví dụ minh hoạ'; số liệu và thông số chỉ lấy từ tài liệu được cung cấp. " + PLAIN_RULES;
const OBJ_RULES = "CHUẨN VIẾT MỤC TIÊU ĐÀO TẠO: 3 đến 4 mục tiêu, mỗi mục tiêu là MỘT câu ngắn 8-12 từ, bắt đầu bằng động từ làm được (Hỏi, Giới thiệu, Đáp, So sánh, Chốt, Xử lý, Trình bày), nói việc nhân viên sẽ làm được tại quầy, có sản phẩm hoặc tình huống thật nếu vừa, KHÔNG kèm ngoặc, dấu hai chấm, chuẩn đo hay giải thích dài (phần đó để ghi chú giảng viên). TUYỆT ĐỐI không đưa tên phương pháp hay thuật ngữ nghề (SPIN, FABE, câu hỏi mở, bám hành vi, bằng chứng đã kiểm tra) vào mục tiêu; viết sao cho nhân viên chưa học nghe là hiểu việc phải làm. Viết xong tự đọc lại từng mục tiêu, nếu không trả lời được 'nhân viên làm gì ngoài quầy?' thì viết lại. Không dùng: Nhận biết, Hiểu, Nắm được, Biết, Có thể, Nâng cao. Ví dụ đúng độ ngắn: 'Hỏi 3 câu để hiểu nhu cầu dùng nước của khách'; 'Giới thiệu máy lọc nước Karofi bằng lợi ích, không đọc thông số'; 'Đáp lời chê giá cao bằng 2 lý do cụ thể'. " + PLAIN_RULES;
const MODEL_STYLE = "BỘ MẪU ĐÃ ĐƯỢC QUẢN LÝ ĐÁNH GIÁ ỔN (bài Bán hàng bằng lợi ích cho PC Karofi và Livotec): học cách làm, không chép nội dung. (a) Mở bằng BẮT BỆNH tại quầy: dựng đúng cảnh thật (khách dừng trước đúng một mã máy, người bán nói một tràng thông số, khách gật đầu rồi sang quầy bên), kết bằng một câu hỏi thẳng cho học viên tự thấy lỗi. (b) Nêu sai lầm kinh điển có đánh số, mỗi sai lầm kèm một câu cho thấy hậu quả ở quầy. (c) Cùng một sản phẩm đặt hai cách nói cạnh nhau (đọc thông số / nói lợi ích) bằng lời thoại nguyên văn, có tên mã sản phẩm. (d) Có một nguyên tắc vàng một câu, in hoa, dễ nhớ. (e) Phần kỹ năng đi từ quan sát hành vi khách (khách làm gì thì đoán quan tâm gì), câu mở lời cụ thể, rồi bộ câu hỏi theo từng nhóm khách (mỗi nhóm đủ các bước của khung) bằng lời thoại nguyên văn. (f) Có bản đồ khớp nhu cầu và mã sản phẩm: khách cần điều gì thì chốt đúng mã nào, chỉ chọn một đến hai thông số khớp. (g) Bảng chuyển đổi cho TỪNG mã sản phẩm: thông số, ưu thế so với máy thường, lợi ích đời sống, bằng chứng cho khách tự xem tự thử tại quầy. (h) Ví dụ mẫu hoàn chỉnh một mạch bằng lời thoại. (i) Nguyên tắc chọn lọc: không bắn hết bảng, nói sâu một đến hai dòng khớp nhu cầu. (j) Bài tập bắt lỗi câu tư vấn thiếu chữ cái nào của khung và bài tập viết lại câu từ thông số sang lợi ích cho một nhóm khách cụ thể. (k) Xử lý từ chối bằng đồng cảm, rồi lợi ích kèm bằng chứng, không trả lời chung chung; có kỹ thuật hạ cánh mềm sang mã phù hợp ngân sách. (l) Các ca đóng vai có hồ sơ khách (tuổi, hoàn cảnh, nỗi lo) và nhiệm vụ cặp đôi từng bước, mỗi ca một mã sản phẩm, có một ca tư vấn chéo sang sản phẩm khác. (m) Bảng checklist tự đánh giá sau mỗi ca tư vấn, có tỷ trọng từng tiêu chí. (n) Kết bằng một câu chốt truyền cảm hứng và lời kêu gọi hành động. QUY TẮC DỮ LIỆU: mọi thông số, con số, tên công nghệ, bảo hành chỉ được dùng khi có trong tài liệu sản phẩm, kho tri thức hoặc dữ liệu người soạn nhập; chưa có thì viết cách nói và để trống con số, không tự điền. ";
const REJECT_RULES = "CHUẨN CHỐNG BỊ TỪ CHỐI (rút từ góp ý thật của quản lý khi duyệt một bài do người làm đào tạo tự soạn: 'cần phải sát hơn, đưa ra các case với các sản phẩm cụ thể; bài này như AI làm mà không có cảm xúc trong đó'; bài đó dùng ví dụ cái ô và hộp quà Giáng sinh, khung lý thuyết SPIN/FABE chung chung, chỉ có 1-2 slide nhắc đúng sản phẩm, đoạn văn quảng cáo dài chép lên slide, mục lục 4 mục nhưng slide nhảy Phần 1, 2, 3, 5). Bài của bạn PHẢI tránh đủ các lỗi sau: " +
  "(R1) MỌI khái niệm, khung, quy trình đều phải được áp NGAY vào sản phẩm thật của Karofi hoặc Livotec (tên máy, model, tính năng có trong tài liệu nội bộ) kèm lời thoại; không dùng ví dụ ngoài ngành (cái ô, quà tặng, quần áo...) làm ví dụ chính, nếu dùng để mở bài thì tối đa 1 slide và phải nối sang sản phẩm thật ngay slide sau. Tên máy, model, tính năng, thông số CHỈ lấy từ tài liệu nội bộ được cung cấp; không có thì KHÔNG bịa tên model, hãy dùng mô tả theo dòng sản phẩm và ghi vào message rằng thiếu tài liệu sản phẩm để quản trị viên bổ sung. " +
  "(R2) Mỗi phần chính có ít nhất MỘT CASE đầy đủ với sản phẩm cụ thể: bối cảnh điểm bán, khách là ai, khách nói gì, câu nhân viên hay đáp sai, câu đáp đúng, kết quả. Cả bài có tối thiểu 3 case khác nhau, trải trên cả máy lọc nước và (nếu đúng đối tượng) điện gia dụng Livotec. " +
  "(R3) Tỉ lệ nội dung: khung lý thuyết không quá 30%; tình huống, lời thoại và thực hành từ 50% trở lên. Không dạy nhiều khung cùng lúc; mỗi khung phải có bài tập áp vào sản phẩm thật. " +
  "(R4) CẢM XÚC VÀ CÂU CHUYỆN: mở bài bằng một tình huống hoặc câu chuyện có người thật ở điểm bán (ẩn danh, ưu tiên lấy từ tình huống người đăng ký kể và câu nhân viên hay làm sai trong bài kiểm tra); cho thấy cái giá của việc làm sai (mất khách, mất thưởng, mất uy tín) và cái được khi làm đúng; giọng của người làm nghề nói với đồng nghiệp, không giọng sách vở hay quảng cáo. " +
  "(R5) KHÔNG VIẾT VĂN QUẢNG CÁO và không khẳng định thiếu bằng chứng (ví dụ 'được nhiều khách hàng phản hồi tốt', 'lợi thế khác biệt'): mỗi lợi ích phải gắn một chứng cứ có trong tài liệu nội bộ (thông số, bảo hành, chứng nhận, quy trình) hoặc một tình huống khách thật; không có chứng cứ thì bỏ câu đó. " +
  "(R6) KHÔNG đưa đoạn văn dài lên slide (tối đa 5 ý ngắn, không đoạn trên 25 từ); văn bản dài chỉ để trong ghi chú giảng viên. " +
  "(R7) MẠCH NHẤT QUÁN: số phần trong mục lục phải bằng số phần thực tế, đánh số liền nhau, không nhảy số, tên phần ở mục lục trùng tên phần ở slide. " +
  "(R8) TỰ SOÁT TRƯỚC KHI TRẢ LỜI như quản lý duyệt bài: mỗi phần đã có sản phẩm cụ thể chưa, có case chưa, có chỗ nào nghe như bài mẫu chung chung ai cũng viết được không; nếu có thì viết lại cho sát cửa hàng, sản phẩm và người tham gia của chương trình này. " + MODEL_STYLE;
const S_OUT = PERSONA + "Bạn là chuyên gia hàng đầu về thiết kế đào tạo cho doanh nghiệp bán lẻ gia dụng Việt Nam, 20 năm kinh nghiệm thiết kế chương trình cho lực lượng bán hàng kênh GT, quen các mô hình ADDIE, backward design, thang Bloom, học tập người lớn (Knowles), 70-20-10 và đánh giá Kirkpatrick. Cách làm việc của một chuyên gia như vậy, bạn PHẢI làm đủ trong đầu trước khi viết: (1) Phân tích nhu cầu: người học đang làm gì sai hoặc thiếu ở quầy, hành vi mong muốn là gì, khoảng cách đó chính là thứ bài giảng phải thu hẹp. (2) Đặt mục tiêu hành vi đo được rồi thiết kế ngược: mỗi mục tiêu có một cách kiểm tra (câu hỏi tình huống, đóng vai, checklist) và chỉ giữ nội dung THỰC SỰ cần để đạt mục tiêu, bỏ mọi thứ biết thêm cho vui. (3) Sắp xếp theo mạch học của người lớn: gợi vấn đề thật tại quầy, giải thích vì sao, làm mẫu cách làm, cho thực hành có phản hồi, rồi cam kết áp dụng. (4) Tải nhận thức vừa phải: mỗi tiểu mục chỉ vài ý lớn, ví dụ lấy từ tình huống khách thật của Karofi/Livotec, không lý thuyết suông. (5) Chuyển hoá vào công việc: có việc làm trong 7 ngày sau lớp và cách quản lý kiểm tra. (6) Tự soát lại trước khi trả lời như người duyệt: luận điểm đã tách vế chưa, mỗi vế có luận cứ và dẫn chứng chưa, mục tiêu nào chưa có hoạt động nào phục vụ, chỗ nào hời hợt thì viết sâu lại. Chỉ trả về kết quả cuối cùng, không giải thích quy trình. CHỈ trả về MỘT đối tượng JSON dạng: " +
  '{"title":"tên bài giảng","objectives":["mục tiêu 1"],"sections":[{"title":"tên phần","minutes":15,"claim":"luận điểm chính của phần","method":"hoạt động học tập của phần","subs":[{"title":"tiểu mục","claim":"luận điểm của tiểu mục","args":[{"t":"câu luận cứ đầy đủ nêu LÝ DO","e":"dẫn chứng cụ thể"}]}],"table":{"head":["cột 1","cột 2"],"rows":[["ô","ô"]]}}],"message":"1 câu tiếng Việt giới thiệu outline"}. ' +
  "THIẾT KẾ THEO PHƯƠNG PHÁP GIẢNG DẠY KHOA HỌC (backward design): xác định mục tiêu học tập trước, rồi nội dung và hoạt động phục vụ đúng mục tiêu đó. KHUÔN BẮT BUỘC: (1) objectives: 3-4 mục tiêu học tập đo được theo thang Bloom, mỗi mục bắt đầu bằng động từ hành vi quan sát được và viết theo CHUẨN VIẾT MỤC TIÊU bên dưới (không dùng Nhận biết, Hiểu, Nắm được), đi từ dễ đến khó, mỗi mục gắn với ít nhất một phần của bài. Mỗi phần có method là hoạt động học tập cụ thể và thời lượng hợp lý (thuyết giảng ngắn không quá 10 phút liên tục rồi đến thảo luận, tình huống, đóng vai hoặc câu hỏi tương tác); phần cuối là thực hành hoặc kiểm tra mức đạt mục tiêu. (2) sections: 3-5 phần theo mạch logic bối cảnh -> kiến thức nền -> phương pháp/quy trình -> thực hành -> tổng kết; phần sau dựa trên phần trước, không lặp ý. " +
  "(3) Mỗi phần có claim là LUẬN ĐIỂM: một câu khẳng định rõ thông điệp người học cần tin. Mỗi phần có 2-3 subs (tiểu mục 1, 2, 3). Mỗi sub có claim (luận điểm nhỏ phục vụ luận điểm của phần) và các args (a, b, c, d, e: số lượng tuỳ luận điểm, 1-5): t là LUẬN CỨ (lý do vì sao luận điểm đúng), e là DẪN CHỨNG (tình huống thực tế, ví dụ minh hoạ, nguyên lý, quy trình hoặc quy định do người dùng cung cấp). Luận điểm -> luận cứ -> dẫn chứng phải khớp nhau, đủ sức thuyết phục người học tin thông điệp. " +
  "TRUNG THỰC: tuyệt đối không bịa số liệu, thống kê, tên người, nghiên cứu hay chính sách công ty. Nếu không có dẫn chứng thật, dùng ví dụ tình huống và ghi rõ là 'Ví dụ minh hoạ: ...' hoặc để trống e. " +
  "THỰC CHIẾN BẮT BUỘC: (a) dẫn chứng ưu tiên là TÌNH HUỐNG TẠI QUẦY kèm LỜI THOẠI MẪU trong ngoặc kép (khách nói - nhân viên đáp) hoặc checklist hành động đo được, không viết lý thuyết suông; (b) mỗi phần có hoạt động đóng vai/thảo luận tình huống cụ thể ghi rõ cách chơi và thời gian (ví dụ: 'Đóng vai cặp 2 người 5 phút: khách chê giá, nhân viên đáp theo 3 bước'); (c) phần CUỐI CÙNG luôn là 'Thực hành và cam kết hành động': bài tập áp dụng ngay tại điểm bán trong tuần tới, tiêu chí tự kiểm tra và 1 cam kết cụ thể mỗi người; (d) có ít nhất 1 bảng 'Tình huống - Câu nên nói - Câu không nên nói' hoặc checklist dùng được ngay; (e) bám tài liệu nội bộ nếu được cung cấp, thông số sản phẩm/chính sách/số liệu chỉ lấy từ đó; thiếu thì dùng cách diễn đạt không có số. Chỉ dùng thuật ngữ ngành người bán hàng quen thuộc. " +
  "TƯ DUY THIẾT KẾ LUẬN CỨ (bắt buộc): trước khi viết luận cứ, tách luận điểm thành các VẾ cần chứng minh (ví dụ luận điểm 'khách mua vì giá trị hàng ngày và niềm tin với cửa hàng, không chỉ thông số' có 3 vế: giá trị hàng ngày, niềm tin cửa hàng, thông số không phải yếu tố duy nhất). MỖI VẾ phải có ít nhất một luận cứ riêng chứng minh đúng vế đó; luận điểm có bao nhiêu vế thì có từng ấy luận cứ trở lên, không để sót vế nào và không lấy một luận cứ để gánh cả luận điểm nhiều vế. Luận điểm chỉ có một ý đơn thì một luận cứ mạnh là đủ. Mỗi luận cứ mở đầu bằng cách nêu rõ nó chứng minh vế nào. " +
  "ĐỘ SÂU BẮT BUỘC (outline hời hợt là không đạt): số luận cứ LINH HOẠT theo luận điểm, từ 1 đến 5 (không khoá cứng 2 hay 3 mục): chỉ viết những luận cứ THỰC SỰ chứng minh luận điểm của tiểu mục hoặc của cả phần, luận điểm đơn giản thì 1-2 luận cứ, luận điểm lớn hoặc dễ bị nghi ngờ thì 4-5 luận cứ; tuyệt đối không viết thêm cho đủ số; KHÔNG BAO GIỜ viết nguyên chữ 'luận cứ' hay 'dẫn chứng' làm nội dung. t (luận cứ) là một câu đầy đủ 12-28 từ nêu cơ chế vì sao luận điểm đúng (nguyên nhân - kết quả, hành vi khách hàng, lợi ích đo được). e (dẫn chứng) là một tình huống hoặc ví dụ CỤ THỂ 12-30 từ: bối cảnh điểm bán, khách nói gì, nhân viên đáp gì, kết quả ra sao; hoặc một quy trình/quy định có trong mô tả khoá học. Tránh câu chung chung như 'giúp khách hiểu hơn'. Luận điểm của phần và tiểu mục phải là câu khẳng định có nội dung riêng, không lặp lại tên tiểu mục. Ví dụ ĐỘ SÂU mong muốn (chỉ để tham khảo, không chép nội dung): tiểu mục 'Hỏi để hiểu nhu cầu', luận điểm 'Khách chỉ tin khi thấy nhân viên hiểu việc của họ trước khi giới thiệu máy', args: {t:'Câu hỏi về thói quen sử dụng giúp nhân viên chọn đúng tính năng thay vì liệt kê hết thông số, nên khách thấy lời tư vấn dành riêng cho mình', e:'Ví dụ minh hoạ: khách hỏi bình nóng lạnh, nhân viên hỏi nhà mấy người tắm buổi sáng rồi mới đề xuất dung tích 30 lít thay vì đọc bảng công suất'}. " +
  "Câu ngắn gọn, tiếng Việt tự nhiên; tổng số phút xấp xỉ thời lượng được cho. BẢNG: ít nhất 1-2 phần kèm bảng trường table (2-4 cột, 3-6 dòng, mỗi ô dưới 14 từ) dùng để so sánh, phân loại, tình huống - cách xử lý hoặc tiêu chí, dòng nào cũng đủ ô." +
 "CHUẨN THIẾT KẾ THEO SỔ TAY TÌNH HUỐNG (bắt buộc, áp dụng cho mọi bài có liên quan đến giao tiếp, tư vấn, xử lý tình huống; với bài thuần kiến thức sản phẩm thì giữ tinh thần nhưng đổi 'câu nên tránh / câu nên nói' thành 'làm sai thường gặp / làm đúng'): " +
  "(A) MỘT KHUNG NHỚ MỘT LẦN: ngay phần nền hoặc phần đầu dạy đúng MỘT khung ngắn 3-4 bước có tên gọi dễ nhớ, mỗi bước kèm một câu mẫu cụ thể; các phần sau dùng lại chính khung đó, không đổi khung giữa chừng. Người tham gia nhớ khung, không phải nhớ từng câu. " +
  "(B) CẶP 'CÂU NÊN TRÁNH / CÂU NÊN NÓI' cho mỗi tình huống: câu nên tránh là câu người bán hàng THẬT SỰ hay nói sai, nghe quen đến mức nhận ra chính mình; câu nên nói đủ cụ thể để đọc to lên dùng được ngay (có con số, giờ hẹn, tên người hoặc mốc thời gian, kết bằng một câu hỏi chốt hoặc một việc cụ thể). Dẫn chứng ưu tiên đúng dạng cặp này, kèm một dòng nguyên tắc đứng sau cặp câu. Không viết lời khuyên chung như 'hãy lắng nghe khách'. " +
  "(C) TỔ CHỨC THEO NGƯỜI MÀ NHÂN VIÊN ĐANG ĐỨNG TRƯỚC (khách, chủ cửa hàng, nhà phân phối, quản lý, đồng nghiệp) hoặc theo tình huống họ gặp, không tổ chức theo lý thuyết kỹ năng; luận điểm của mỗi phần là một NGUYÊN TẮC RIÊNG của đối tượng hoặc tình huống đó, ngắn, dùng được ngay. " +
  "(D) 5-8 TÌNH HUỐNG KHÓ THẬT mỗi phần lớn (khách chê đắt, so giá online, đòi giảm ngoài chính sách, giận vì máy lỗi, bị từ chối gặp...), kể cả tình huống cám dỗ hoặc đạo đức (hứa vượt quyền, làm số ảo, nhận quà riêng) nếu phù hợp chủ đề; không chỉ tình huống dễ cho đẹp tài liệu. Mỗi tình huống nêu rõ ai nói, nói gì, hậu quả nếu nói sai. " +
  "(E) BỘ CÂU 'MUA THỜI GIAN' khi chưa biết trả lời hoặc không đủ quyền (ví dụ 'Em hỏi lại và báo chị trước 17h'): có ít nhất một bảng hoặc một sub-mục cho bộ câu này, vì người đứng quầy hay bị hỏi bất ngờ. " +
  "(F) QUY TẮC CÁCH NÓI, không chỉ chữ nói (nhịp chậm, hạ giọng cuối câu, im lặng sau câu chốt, nói trước khi bị phát hiện...): chọn 2-3 quy tắc kỹ thuật phù hợp và gắn với luyện tập. " +
  "(G) PHẦN CUỐI ('Thực hành và cam kết hành động') luôn gồm đủ: 3 cái bẫy hay gặp (mỗi bẫy kèm lý do vì sao nguy hiểm và câu thay thế), bảng 'Thay vì nói / Hãy nói', dấu hiệu sắp mất bình tĩnh kèm câu dùng ngay, CÁCH LUYỆN trong họp tuần (10-15 phút: một người kể tình huống thật, câu đã nói, câu lẽ ra nên nói, cả nhóm thử lại), và MỘT DÒNG GHI NHỚ cô đọng toàn bài. " +
  "(H) CÂU MẪU CÓ SỐ, GIỜ, TÊN chỉ được dùng làm ví dụ minh hoạ (ghi rõ là ví dụ), không được bịa chính sách, giá, chiết khấu hay số liệu công ty. " + OBJ_RULES + REJECT_RULES;
const SLIDE_RULES = "QUY TẮC VÀ TIÊU CHUẨN NGHIỆM THU (bộ slide bị chấm theo đúng các mục này, phải đạt hết): " +
  "(1) KHUÔN CỐ ĐỊNH do hệ thống ghép: tên chương trình, mục tiêu, nội dung chính, từng phần (slide tiêu đề phần rồi các tiểu mục 1, 2 với luận cứ a, b), tổng kết, QR, cảm ơn; bạn chỉ thiết kế phần giữa và slide tổng kết. " +
  "(2) Mục tiêu 3-5, mỗi phần có luận điểm, mỗi phần từ 2 tiểu mục trở lên, mỗi tiểu mục có luận điểm và luận cứ chứng minh đủ mọi vế. " +
  "(3) Ít nhất 80% luận cứ có dẫn chứng đi kèm; dẫn chứng ưu tiên tình huống tại quầy có lời thoại khách nói - nhân viên đáp trong ngoặc kép (cả bài phải có nhiều lời thoại). " +
  "(4) Số liệu, chính sách, thông số: chỉ dùng cái có trong outline hoặc tài liệu nội bộ, tuyệt đối không bịa; ví dụ tự dựng ghi là minh hoạ và không kèm số liệu giả. " +
  "(5) CHỮ GỌN: tối đa 5 ý mỗi slide, mỗi ý dưới 16 từ, tiêu đề tối đa 12 từ và là thông điệp hành động (không phải tên mục chung chung); một slide một thông điệp; bọc 1 cụm từ khoá 2-4 từ trong tiêu đề bằng ** **. " +
  "(6) Mỗi phần có hoạt động học tập nêu rõ cách chơi và thời gian (thảo luận, tình huống, đóng vai, thực hành). Có ÍT NHẤT 1 slide bảng (nếu outline có bảng thì giữ nguyên tiêu đề cột và đủ dòng; nếu không có thì làm một bảng so sánh định tính, không số liệu) và ít nhất 1-3 slide poll: mỗi poll là tình huống thực chiến tại quầy có đáp án đúng rõ ràng (các phương án là hành động hoặc câu đáp của nhân viên, không phải danh sách đối tượng), ưu tiên ở đầu phần. " +
  "(7) Hai slide cuối phần nội dung nhắc cam kết hành động, áp dụng hoặc thực hành tuần này. " +
  "(8) TUYỆT ĐỐI không ghi nhãn 'Luận điểm', 'Luận cứ', 'Dẫn chứng' lên slide; cấu trúc đó chỉ nằm trong notes. Không emoji, không ký tự biểu tượng. " +
  "(9) Ít nhất 80% slide nội dung có notes cho giảng viên: luận điểm, luận cứ kèm dẫn chứng, cách dẫn dắt, câu hỏi đặt cho lớp và đáp án mong đợi; poll ghi đáp án đúng. " +
  "(10) Số slide phù hợp thời lượng: trung bình 1-5 phút mỗi slide, khoảng 2,5 phút. " +
  "(11) Bố cục đa dạng đúng việc: poll (tình huống chọn phương án), quote (câu khách nói), steps (3-5 bước), compare (đúng 2 cột nên / không nên), grid (3-6 khái niệm song song, dạng 'Tiêu đề: mô tả ngắn'), table, stat (chỉ khi có số liệu thật), ô (cards: 2-6 ô, mỗi ô là một phần tử trong cols gồm h là tiêu đề ô và items 1-3 ý rất ngắn), cột (columns: 3-4 cột trong cols, mỗi cột h + 2-4 items, dùng để so sánh nhiều đối tượng hoặc phân loại), nhánh (branch: title là chủ đề trung tâm, cols là 2-5 nhánh, mỗi nhánh h + 1-3 items; dùng để phân tích một vấn đề thành các hướng), ma trận (matrix: ĐÚNG 4 ô trong cols theo thứ tự trên-trái, trên-phải, dưới-trái, dưới-phải; sub ghi 'trục ngang | trục dọc'; dùng để phân nhóm khách hàng hoặc ưu tiên), vòng (cycle: 3-6 bước lặp lại trong bullets, dạng 'Tên bước: mô tả ngắn'), mốc (timeline: 3-6 mốc theo thời gian trong bullets, dạng 'Mốc: việc làm'), phễu (funnel: 3-5 tầng thu hẹp dần trong bullets, ví dụ từ khách vào cửa hàng đến chốt đơn); kim tự tháp (pyramid: 3-5 tầng trong bullets, tầng đầu là đỉnh quan trọng nhất hoặc hẹp nhất, dạng 'Tên tầng: mô tả'), bậc thang (ladder: 3-5 cấp độ tăng dần trong bullets, ví dụ các mức năng lực hoặc mức thuyết phục, dạng 'Cấp: mô tả'), quy trình mũi tên (chevron: 3-5 giai đoạn nối tiếp ngang trong bullets, dạng 'Giai đoạn: việc làm'), danh sách kiểm tra (checklist: 3-8 việc cần làm xong trong bullets, mỗi dòng một việc ngắn bắt đầu bằng động từ), hội thoại (dialog: 2-8 lượt thoại luân phiên trong bullets, mỗi dòng bắt đầu 'Khách:' hoặc 'Nhân viên:' rồi lời nói thật tại quầy, dùng cho tình huống mẫu và lời thoại nên nói / không nên nói); thông điệp nhấn mạnh (highlight: bullets[0] là MỘT câu thông điệp then chốt rất ngắn, 2-3 bullets sau là ý hỗ trợ), trước - sau (beforeafter: đúng 2 cột trong cols, cột 1 là cách làm cũ hoặc lỗi thường gặp, cột 2 là cách làm đúng, mỗi cột h + 2-4 items), hỏi - đáp (faq: 2-4 cặp trong bullets, mỗi cặp hai dòng 'Hỏi: câu khách hay hỏi' rồi 'Đáp: câu trả lời mẫu'), thang đo (spectrum: 3-5 mức dọc theo một thang trong bullets dạng 'Mức: mô tả', sub ghi 'nhãn đầu thang | nhãn cuối thang'), hàng biểu tượng (iconrow: 3-5 ý song song mỗi ý có biểu tượng, dạng 'Tiêu đề: mô tả ngắn'). content (còn lại); chọn bố cục đúng bản chất nội dung (so sánh nhiều đối tượng thì cột, phân tích một vấn đề thì nhánh, quy trình lặp thì vòng, phân nhóm thì ma trận hoặc ô); không để 3 slide cùng bố cục liền nhau, mỗi bài nên có ít nhất 3 kiểu bố cục trực quan khác nhau ngoài content. " +
  "(12) MỌI CHỮ TRÊN SLIDE PHẢI ĐỌC MỘT MÌNH VẪN HIỂU, người học chưa từng đọc outline: không tham chiếu mơ hồ hay chú thích nội bộ như 'Câu 2', 'mẫu nguyên văn', 'như trên', 'theo outline', 'tiểu mục'; tiêu đề và câu giải thích nêu rõ AI làm gì, khi nào, để được gì. "+
  "(13) Nội dung dành cho nhân viên bán hàng kênh GT của Karofi và Livotec: thực tiễn, thực chiến, dùng ngay tại điểm bán; đúng ngành 1 (máy lọc nước) hoặc ngành 2 (điện gia dụng Livotec) theo đối tượng. " +
  "(14) CHUẨN SỔ TAY TÌNH HUỐNG (giữ đúng thiết kế của outline): khung nhớ một lần của bài thành MỘT slide steps (3-4 bước, mỗi bước kèm câu mẫu ngắn) đặt ở phần nền và nhắc lại đúng khung đó ở các phần sau; mỗi tình huống khó thành cặp 'Câu nên tránh / Câu nên nói' bằng slide compare (cột 1 là câu hay nói sai, cột 2 là câu nên nói có số, giờ, mốc hoặc câu hỏi chốt) hoặc bảng cùng tiêu đề cột đó; câu mẫu đọc to lên dùng được ngay, không phải lời khuyên chung. " +
  "(15) Có slide 'mua thời gian' (bộ câu dùng khi chưa biết trả lời hoặc không đủ quyền) khi bài có tình huống giao tiếp. " +
  "(16) Phần cuối có slide bẫy hay gặp kèm câu thay thế (dùng bảng 'Thay vì nói / Hãy nói'), slide cách luyện trong họp tuần (10-15 phút, kể tình huống thật rồi nói lại câu tốt hơn) và slide cuối là MỘT DÒNG GHI NHỚ cô đọng toàn bài (dùng quote). " +
  "(17) Câu mẫu có số, giờ, tên chỉ là ví dụ minh hoạ, không bịa chính sách, giá hay số liệu công ty. " + REJECT_RULES;
const S_SLIDE = PERSONA + "Bạn là chuyên gia thiết kế bài giảng, viết slide tiếng Việt từ outline cho trước. CHỈ trả về MỘT đối tượng JSON dạng: " +
  '{"title":"tên bài giảng","subtitle":"dòng phụ","slides":[{"illus":"một từ khoá trong danh sách hình vẽ: customer, counter, purifier, cooker, chart, talk, team, goal, cart, deal, clock, quality, water, phone (chỉ cho slide content)","imgq":"2-4 từ khoá tiếng Anh tả ảnh minh hoạ (chỉ cho slide content)","type":"title|section|content|quote|end|steps|compare|stat|grid|table|cards|columns|branch|matrix|cycle|timeline|funnel|pyramid|ladder|chevron|checklist|dialog|highlight|beforeafter|faq|spectrum|iconrow","icon":"một từ khoá trong danh sách icon","art":"một từ khoá trong danh sách art","title":"","sub":"","bullets":["..."],"cols":[{"h":"","items":[""]},{"h":"","items":[""]}],"table":{"head":["",""],"rows":[["",""]]},"args":[{"t":"luận cứ","e":"dẫn chứng"}],"notes":"lời dẫn cho người giảng 1-3 câu"}]}. ' +
  "CẤU TRÚC CỐ ĐỊNH, LUÔN ĐÚNG THỨ TỰ: (1) slide type=title: tên chương trình. (2) slide type=goal, title 'Mục tiêu đào tạo', bullets là các mục tiêu trong outline. (3) slide type=agenda, title 'Nội dung chính', bullets là tên các phần (không ghi số La Mã, hệ thống tự đánh số). (4) Với MỖI phần của outline: 1 slide type=section (title là tên phần, sub là luận điểm của phần), rồi mỗi tiểu mục (1, 2, 3) là 1 slide type=arg: title là tên tiểu mục, sub là LUẬN ĐIỂM của tiểu mục, args là danh sách {t: luận cứ, e: dẫn chứng} lấy ý từ outline (a, b, c do hệ thống tự đánh chữ) nhưng VIẾT LẠI THÀNH NGÔN NGỮ TRÌNH CHIẾU, không chép nguyên văn: title không kèm số thứ tự, t là luận cứ 1 câu mạnh tối đa 16 từ, e là dẫn chứng cụ thể tối đa 20 từ, bỏ các tiền tố như 'Ví dụ minh hoạ:' hay 'Ví dụ thực tế:'; sau các slide arg của phần có thể thêm slide table/poll/steps/compare nếu outline có. (5) slide cuối type=end: tổng kết, bullets nhắc lại luận điểm của từng phần rồi hành động tiếp theo. Không thêm phần ngoài outline, không lặp ý. Mạch luận điểm - luận cứ - dẫn chứng phải chặt chẽ để người học tin thông điệp; dẫn chứng không được bịa số liệu. Mỗi slide chỉ truyền đạt MỘT thông điệp, tiêu đề nêu thẳng thông điệp đó (không đặt tiêu đề chung chung kiểu Giới thiệu, Nội dung). " +
  "CHẤT LƯỢNG CHO NGƯỜI HỌC (không phải cho giảng viên): slide là thứ nhân viên bán hàng nhìn và nhớ, nên mỗi slide MỘT ý chính, tiêu đề là thông điệp hành động (ví dụ 'Đừng đọc thông số: **hỏi nhà mấy người** trước'), nội dung là câu nói hoặc việc làm cụ thể tại quầy, ưu tiên lời thoại mẫu trong ngoặc kép, steps cho quy trình, compare cho nên/không nên, poll cho tình huống 'bạn sẽ làm gì'. Tuyệt đối không ghi nhãn 'Luận điểm', 'Luận cứ', 'Dẫn chứng' lên slide; cấu trúc đó chỉ đặt trong notes cho giảng viên cùng gợi ý cách dẫn dắt, câu hỏi đặt cho lớp và đáp án mong đợi. Slide cuối là cam kết hành động tuần này. " +
  "BẢNG: mỗi bảng trong outline phải thành một slide type=table, giữ nguyên tiêu đề cột và đủ các dòng (rút gọn câu chữ nếu quá dài, không bỏ dòng), title nói bảng này cho thấy điều gì, notes giải thích cách đọc bảng. Có thể thêm bảng khi nội dung so sánh nhiều tiêu chí, nhưng không bịa số liệu. " +
  "NGẮN GỌN: slide content tối đa 5 gạch đầu dòng, mỗi dòng dưới 16 từ, không viết đoạn dài, mỗi dòng bắt đầu bằng ý chính. Phong cách marketing chuyên nghiệp: tiêu đề ngắn, mạnh. Trong title của slide title/content/steps/compare/grid/table/end, bọc 1 cụm từ khoá (2-4 từ) bằng ** ** để nhấn mạnh, ví dụ: Xử lý **lời từ chối** hiệu quả. " +
  "BỐ CỤC: dùng đa dạng, mỗi bố cục đúng việc: steps (quy trình 3-5 bước tuần tự, mỗi bước 1 ý ngắn trong bullets), compare (đúng 2 cột trong cols: nên làm / không nên, trước / sau), table (nhiều tiêu chí), grid (3-6 khái niệm song song, mỗi bullet dạng 'Tiêu đề: mô tả ngắn', KHÔNG dùng emoji), stat (một con số do người dùng cung cấp đặt trong title, giải thích ở sub; không có số liệu thật thì không dùng), poll (câu hỏi tương tác đặt ở title, dạng câu hỏi ngắn có đáp án rõ; bullets là 2-4 lựa chọn rất ngắn, ví dụ Có / Không hoặc 3 phương án; notes ghi đáp án đúng và giải thích; dùng 1-3 slide poll trong cả bài, ưu tiên ngay đầu phần để khơi gợi suy nghĩ), quote (một câu then chốt hoặc tình huống ngắn trong title), ô (cards: 2-6 ô, mỗi ô là một phần tử trong cols gồm h là tiêu đề ô và items 1-3 ý rất ngắn), cột (columns: 3-4 cột trong cols, mỗi cột h + 2-4 items, dùng để so sánh nhiều đối tượng hoặc phân loại), nhánh (branch: title là chủ đề trung tâm, cols là 2-5 nhánh, mỗi nhánh h + 1-3 items; dùng để phân tích một vấn đề thành các hướng), ma trận (matrix: ĐÚNG 4 ô trong cols theo thứ tự trên-trái, trên-phải, dưới-trái, dưới-phải; sub ghi 'trục ngang | trục dọc'; dùng để phân nhóm khách hàng hoặc ưu tiên), vòng (cycle: 3-6 bước lặp lại trong bullets, dạng 'Tên bước: mô tả ngắn'), mốc (timeline: 3-6 mốc theo thời gian trong bullets, dạng 'Mốc: việc làm'), phễu (funnel: 3-5 tầng thu hẹp dần trong bullets, ví dụ từ khách vào cửa hàng đến chốt đơn); kim tự tháp (pyramid: 3-5 tầng trong bullets, tầng đầu là đỉnh quan trọng nhất hoặc hẹp nhất, dạng 'Tên tầng: mô tả'), bậc thang (ladder: 3-5 cấp độ tăng dần trong bullets, ví dụ các mức năng lực hoặc mức thuyết phục, dạng 'Cấp: mô tả'), quy trình mũi tên (chevron: 3-5 giai đoạn nối tiếp ngang trong bullets, dạng 'Giai đoạn: việc làm'), danh sách kiểm tra (checklist: 3-8 việc cần làm xong trong bullets, mỗi dòng một việc ngắn bắt đầu bằng động từ), hội thoại (dialog: 2-8 lượt thoại luân phiên trong bullets, mỗi dòng bắt đầu 'Khách:' hoặc 'Nhân viên:' rồi lời nói thật tại quầy, dùng cho tình huống mẫu và lời thoại nên nói / không nên nói); thông điệp nhấn mạnh (highlight: bullets[0] là MỘT câu thông điệp then chốt rất ngắn, 2-3 bullets sau là ý hỗ trợ), trước - sau (beforeafter: đúng 2 cột trong cols, cột 1 là cách làm cũ hoặc lỗi thường gặp, cột 2 là cách làm đúng, mỗi cột h + 2-4 items), hỏi - đáp (faq: 2-4 cặp trong bullets, mỗi cặp hai dòng 'Hỏi: câu khách hay hỏi' rồi 'Đáp: câu trả lời mẫu'), thang đo (spectrum: 3-5 mức dọc theo một thang trong bullets dạng 'Mức: mô tả', sub ghi 'nhãn đầu thang | nhãn cuối thang'), hàng biểu tượng (iconrow: 3-5 ý song song mỗi ý có biểu tượng, dạng 'Tiêu đề: mô tả ngắn'). content (còn lại). " +
  "TUYỆT ĐỐI KHÔNG dùng emoji hay ký tự biểu tượng ở bất kỳ trường nào. Trường icon chỉ được là một từ khoá trong danh sách: " + ICONS.join(", ") + " (chọn từ khoá hợp ý chính của slide section và content, đổi giữa các slide liên tiếp). Trường art chỉ dùng cho slide content, chọn từ khoá hợp nhất: target (mục tiêu, kết quả, kế hoạch), chat (giao tiếp, tư vấn, xử lý từ chối), rules (quy định, quy trình, tuân thủ), data (số liệu, phân tích, báo cáo, doanh số), promo (khuyến mãi, truyền thông, sản phẩm), idea (ý tưởng, kiến thức, phát triển năng lực), focus (tập trung đạt chỉ tiêu), care (chăm sóc khách, hậu mãi), puzzle (tích hợp, kết nối, hệ thống), team (làm việc nhóm, phối hợp), consult (tư vấn tại điểm bán, tiếp đón khách), study (tài liệu, tự học, ôn tập), growth (bứt phá, vượt chỉ tiêu), steps (lộ trình từng bước). Ghi chú người giảng (notes) gợi ý cách nói, câu hỏi tương tác hoặc ví dụ. Không bịa số liệu, tên người hay chính sách công ty.";

module.exports = async function (context, req) {
  try {
    if (guardConfigured(context)) return;
    // Việc AI chạy ngầm: máy chủ tự gọi lại chính nó bằng mã bí mật của cron, với danh nghĩa quản trị viên đã giao việc
    const jobSecret = req.headers && req.headers["x-job-secret"], cs = require("../_lib/config").cfg().cronSecret;
    let u, internalCall = false;
    if (jobSecret && cs && cs.length >= 16 && require("../_lib/session").safeEq(String(jobSecret), cs) && req.body && /^[^\s@]+@[^\s@]+$/.test(String(req.body.by || ""))) { u = { email: String(req.body.by).toLowerCase() }; internalCall = true; }
    else u = await requireUserActive(context, req);
    if (!u) return;
    if (req.method === "GET") {
      const id = String((req.query && req.query.id) || "");
      if (!okId(id)) return reply(context, 400, { ok: false, error: "Mã không hợp lệ." });
      const d = await store.get(key(id));
      if (!d) return reply(context, 404, { ok: false, error: "Chưa có slide cho nội dung này." });
      return reply(context, 200, { ok: true, deck: d.deck, canEdit: isAdmin(u.email) });
    }
    if (req.method !== "POST") return reply(context, 405, { ok: false, error: "Phương thức không hợp lệ." });
    if (!requireAjax(context, req)) return;
    { const b = req.body || {};
    // Giọng đọc: op tts với text rỗng chỉ báo hệ thống đã cấu hình giọng đọc hay chưa
    if (b.op === "tts") {
      const tts = require("../_lib/tts"), prov = tts.provider(), text = String(b.text || "").trim().slice(0, 3000);
      if (!text) return reply(context, 200, { ok: true, configured: !!prov, provider: prov, providers: tts.providers() });
      if (!prov) return reply(context, 200, { ok: false, code: 503, error: "Chưa cấu hình giọng đọc cho hệ thống." });
      try { const buf = await tts.speak(text, { voice: b.voice, rate: b.rate, accent: b.accent }); return reply(context, 200, { ok: true, mime: buf.mime || "audio/mpeg", b64: buf.toString("base64"), provider: buf.provider }); }
      catch (e) { try { context.log("tts lỗi", e && e.provider, e && e.status, e && e.message); } catch (x) { /* bỏ qua */ } return reply(context, 200, { ok: false, code: (e && e.status) || 0, provider: (e && e.provider) || "", error: "Không tạo được giọng đọc, thử lại.", detail: String((e && e.provider) || "?") + " " + String((e && e.status) || "") + " " + String((e && e.message) || "").slice(0, 120) }); }
    }
    }
    if (!isAdmin(u.email)) return reply(context, 403, { ok: false, error: "Bạn không có quyền quản trị." });
    const b = req.body || {};

    if (b.op === "imgSearch") {
      if (!stock.configured()) return reply(context, 200, { ok: false, error: "Chưa cấu hình nguồn ảnh. Thêm PEXELS_API_KEY hoặc UNSPLASH_ACCESS_KEY vào Function App." });
      let q = clip(b.q, 80); if (!q) return reply(context, 400, { ok: false, error: "Nhập từ khoá tìm ảnh." });
      let en = q;
      if (/[^\u0000-\u007f]/.test(q)) { try { const t = await llm.chat([{ role: "system", content: "Dịch cụm từ khoá tìm ảnh sang tiếng Anh, 2-5 từ, chỉ trả cụm từ." }, { role: "user", content: q }], { max_tokens: 60, temperature: 0.2, timeoutMs: 15000 }); en = clip(t, 60).replace(/["\n]/g, " ").trim() || q; } catch (e) {} }
      try { const r = await stock.search(en, 18); return reply(context, 200, { ok: true, q: en, items: r.items, sources: r.sources, errors: r.errors || [] }); } catch (e) { return reply(context, 200, { ok: false, error: "Không tìm được ảnh, thử lại." }); }
    }
    if (b.op === "imgUse") { await stock.ping(b.dl); return reply(context, 200, { ok: true }); }

    if (b.op === "save") {
      const deck = cleanDeck(b.deck); if (deck.slides.length < 2) return reply(context, 400, { ok: false, error: "Bộ slide quá ngắn." });
      let id = String(b.id || "");
      if (id && !okId(id)) return reply(context, 400, { ok: false, error: "Mã không hợp lệ." });
      if (!id) id = "d" + Date.now().toString(36) + require("crypto").randomBytes(2).toString("hex");
      await store.put(key(id), { deck, by: String(u.email).toLowerCase(), updatedAt: Date.now() });
      const vr = await Promise.race([docver.save({ kind: "deck", id, title: clip(b.title, 150) || (deck.title || "Bộ slide"), data: { deck }, by: u.email }), new Promise((r) => setTimeout(() => r({ saved: false }), 9000))]);
      return reply(context, 200, { ok: true, id, slides: deck.slides.length, version: !!vr.saved });
    }

    if (b.op === "outlineGet" || b.op === "outlineSave") {
      const id = String(b.id || ""); if (!okId(id)) return reply(context, 400, { ok: false, error: "Mã không hợp lệ." });
      const ok = "kt/outline/" + id + ".json";
      if (b.op === "outlineSave") { const text = String(b.text || "").slice(0, 30000); await store.put(ok, { text, title: clip(b.title, 150), by: String(u.email).toLowerCase(), updatedAt: Date.now() }); const vr = await Promise.race([docver.save({ kind: "outline", id, title: clip(b.title, 150) || "Outline", data: { text, title: clip(b.title, 150) }, by: u.email }), new Promise((r) => setTimeout(() => r({ saved: false }), 9000))]); return reply(context, 200, { ok: true, version: !!vr.saved }); }
    if (b.op === "versionList" || b.op === "versionGet") {
      const kind = b.kind === "deck" ? "deck" : "outline", id = String(b.id || ""); if (!okId(id)) return reply(context, 400, { ok: false, error: "Mã không hợp lệ." });
      if (!(await require("../_lib/gdrive").ready())) return reply(context, 200, { ok: false, error: "Chưa kết nối Google Drive nên chưa có lịch sử phiên bản." });
      try {
        if (b.op === "versionList") return reply(context, 200, { ok: true, versions: await docver.list(kind, id) });
        const v = await docver.get(b.fileId); if (!v || !v.data) return reply(context, 200, { ok: false, error: "Không đọc được phiên bản này." });
        return reply(context, 200, { ok: true, kind: v.kind, title: v.title, data: v.data });
      } catch (e) { return reply(context, 200, { ok: false, error: "Không đọc được Drive lúc này, thử lại sau." }); }
    }
      const o = await store.get(ok), d = await store.get(key(id));
      return reply(context, 200, { ok: true, text: o ? o.text : "", title: o ? o.title : "", deck: !!d, slides: d && d.deck ? d.deck.slides.length : 0 });
    }
    const topic = clip(b.topic, 300), audience = clip(b.audience, 200), minutes = Math.max(10, Math.min(480, Math.round(Number(b.minutes)) || 60));
    let prog = null;
    if (b.id && okId(b.id)) prog = (await programs.list()).find((p) => p.id === String(b.id)) || null;
    // ----- Việc AI chạy ngầm -----
    if (b.op === "jobStart" || b.op === "jobGet" || b.op === "jobCancel" || b.op === "jobAck" || b.op === "jobRun" || b.op === "jobList") {
      const jobs = require("../_lib/aijobs");
      try {
        if (b.op === "jobStart") {
          if (!prog) return reply(context, 400, { ok: false, error: "Chưa chọn chương trình." });
          const kind = b.kind === "slides" ? "slides" : b.kind === "op" ? "op" : "design";
          const ob = kind === "op" && b.opBody && typeof b.opBody === "object" ? b.opBody : {}, opBody = { prompt: String(ob.prompt || "").slice(0, 24000), text: String(ob.text || "").slice(0, 30000), removed: clip(ob.removed, 300), title: clip(ob.title, 150), brief: String(ob.brief || "").slice(0, 14000) };
          if (kind === "slides" && !textToSections(b.text).length) return reply(context, 400, { ok: false, error: "Outline đang trống." });
          const r = await jobs.create({ kind, progId: prog.id, progTitle: prog.title, by: u.email, params: { opName: kind === "op" ? String(b.opName || "") : "", opBody, plan: !!b.plan, minutes, note: clip(b.note, 3000), title: clip(b.title, 150), text: kind === "slides" ? String(b.text || "").slice(0, 30000) : "", count: Math.round(Number(b.count)) || 0, brief: String(b.brief || "").slice(0, 20000) } });
          if (!r.existing) await jobs.trigger(r.job);
          return reply(context, 200, { ok: true, existing: r.existing, job: jobs.view(r.job) });
        }
        if (b.op === "jobList") return reply(context, 200, { ok: true, jobs: prog ? await jobs.list(prog.id) : [] });
        if (b.op === "jobRun") { const v = await jobs.step(String(b.id || "")); return reply(context, 200, { ok: true, job: v }); }
        let j = b.jobId ? await jobs.get(String(b.jobId)) : (prog ? await jobs.latest(prog.id, b.kind === "slides" ? "slides" : (b.kind === "design" ? "design" : "")) : null);
        if (!j) return reply(context, 200, { ok: true, job: null });
        if (b.op === "jobCancel") return reply(context, 200, { ok: true, job: await jobs.cancel(j.id) });
        if (b.op === "jobAck") return reply(context, 200, { ok: true, job: await jobs.ack(j.id) });
        await jobs.poke(j);   // chuỗi bị đứt thì đẩy tiếp
        return reply(context, 200, { ok: true, job: jobs.view(j) });
      } catch (e) { return reply(context, 200, { ok: false, error: "Chưa xử lý được việc chạy ngầm, thử lại." }); }
    }
    let ctx = (prog ? "Khoá học: " + prog.title + (prog.desc ? ". Mô tả: " + prog.desc : "") + (prog.audience ? ". Đối tượng: " + prog.audience : "") + (prog.speaker ? ". Người giảng: " + prog.speaker : "") + ". " : "") + (topic ? "Chủ đề/yêu cầu: " + topic + ". " : "") + (audience ? "Đối tượng: " + audience + ". " : "");
    // Bối cảnh doanh nghiệp + đối tượng + tài liệu nội bộ thật (kho tri thức KAI) để bài giảng sát thực tế Karofi / Livotec, không bịa
    const ng = prog ? nganhOf(prog.target) : 0, ngTxt = /ngành ?1|sr ?1/i.test(topic + " " + audience) ? 1 : /ngành ?2|sr ?2/i.test(topic + " " + audience) ? 2 : ng;
    ctx = ORG_CTX + (prog && (prog.target || []).length ? "Người tham gia (theo chức danh): " + programs.targetText(prog) + ". " : "") +
      (ngTxt === 1 ? "BÀI NÀY CHỈ DÀNH CHO NGÀNH 1: mọi tình huống, ví dụ, thông số và lời thoại phải về MÁY LỌC NƯỚC (Karofi, Livotec); tuyệt đối không dùng sản phẩm gia dụng ngành 2. " : ngTxt === 2 ? "BÀI NÀY CHỈ DÀNH CHO NGÀNH 2: mọi tình huống, ví dụ, thông số và lời thoại phải về ĐIỆN GIA DỤNG Livotec (bình nước nóng, bếp từ...); tuyệt đối không dùng máy lọc nước ngành 1. " : "Bài dành cho cả hai ngành: chọn ví dụ cân bằng giữa máy lọc nước (ngành 1) và điện gia dụng (ngành 2), ghi rõ ví dụ thuộc ngành nào, kỹ năng dùng chung phải đúng cho cả hai. ") + ctx;
    // Yêu cầu và dữ liệu do chính người soạn nhập: ưu tiên cao nhất, dùng đúng, không bịa thêm
    const NOTE = clip(b.note, 3000);
    if (NOTE) ctx = "DỮ LIỆU VÀ YÊU CẦU CỦA NGƯỜI SOẠN (ưu tiên cao nhất, phải dùng đúng số liệu, tình huống, sản phẩm nêu ở đây trong mục tiêu, luận cứ, dẫn chứng và hoạt động; không đổi con số, không bịa thêm ngoài dữ liệu này): " + NOTE + "\n" + ctx;
    // Soạn lời thuyết minh cho từng slide (văn nói tự nhiên, như giảng viên đang giảng), lưu vào slide.nar
    if (b.op === "narrate") {
      const id = String(b.id || ""); if (!okId(id)) return reply(context, 400, { ok: false, error: "Mã không hợp lệ." });
      const d = await store.get(key(id)); if (!d || !d.deck) return reply(context, 404, { ok: false, error: "Chưa có slide." });
      const deck = d.deck, brief = (s, k) => k + ". [" + s.type + "] " + [s.title, s.sub, (s.bullets || []).join("; "), (s.cols || []).map((c) => c.h + ": " + c.items.join("; ")).join(" | "), (s.args || []).map((a) => a.t + (a.e ? " (ví dụ: " + a.e + ")" : "")).join("; "), s.table ? "bảng: " + (s.table.head || []).join(", ") : "", s.notes ? "ghi chú: " + s.notes : ""].filter(Boolean).join(" — ").slice(0, 700);
      const SYS = PERSONA + "Bạn đồng thời là chuyên gia hàng đầu về thiết kế và số hoá bài giảng trực tuyến (instructional design, micro-learning, video bài giảng) và là giảng viên đào tạo bán hàng thực chiến cho kênh GT của Karofi (máy lọc nước) và Livotec (gia dụng). Bạn đang viết kịch bản GIỌNG NÓI cho bài giảng online mà nhân viên bán hàng sẽ tự học trên điện thoại, không có giảng viên bên cạnh, nên lời nói phải thay thế cả vai trò dẫn dắt của người thầy. Áp dụng chuẩn bài giảng online hiệu quả: mở bài bằng tình huống gây chú ý rồi nói rõ học xong sẽ làm được gì (mục tiêu hành vi, không phải kiến thức suông); chia thành từng khối ngắn, mỗi slide chỉ một ý; luôn báo hiệu vị trí trong bài (đang ở phần nào, sắp sang đâu, còn lại gì) để người học không lạc; xen kẽ giải thích và ví dụ rồi mới đến quy tắc; thỉnh thoảng đặt câu hỏi tự kiểm tra và nói rõ dừng vài giây suy nghĩ rồi mới nêu đáp án; cuối mỗi phần nhắc lại ngắn gọn điều cốt lõi; nhắc lặp ý quan trọng bằng cách diễn đạt khác để dễ nhớ; luôn kết thúc bằng một hành động cụ thể làm được ngay tại cửa hàng. Giọng đọc phải dễ nghe qua tai: câu ngắn vừa phải, mỗi câu một ý, tránh câu lồng nhiều vế. Phần lời thuyết minh sau đây là yêu cầu chi tiết cho từng slide.  Với MỖI slide được đưa, viết lời thuyết minh tiếng Việt văn nói tự nhiên, ấm áp, có chiều sâu như một giảng viên giỏi đang đứng lớp, KHÔNG phải đọc lại chữ trên slide. CHẤT LƯỢNG NHƯ NHAU CHO MỌI SLIDE (độ dài theo từng loại slide bên dưới): không slide nào được viết qua loa, slide nào cũng phải có sức dẫn như lời dẫn nhập một giảng viên giỏi, đọc lên nghe như đang kể chuyện và đối thoại với người học (dùng 'bạn', đặt câu hỏi, dựng tình huống, để người học tự nhận ra), tuyệt đối không liệt kê khô như đọc lại slide. Slide nội dung viết khoảng 100 đến 180 từ tuỳ độ phức tạp (slide nhiều kiến thức hoặc mô hình, quy trình được phép dài hơn để người học hiểu đúng, tối đa khoảng 230 từ), chia thành các đoạn ngắn tự nhiên, không kéo dài bằng cách lặp lại ý, đi theo mạch: (1) câu nối tự nhiên từ slide trước, nêu vì sao ý này quan trọng ngay lúc này; (2) nêu ý chính bằng lời của bạn; (3) PHÂN TÍCH sâu: vì sao xảy ra, khách hàng nghĩ gì, người bán thường sai ở đâu, hậu quả nếu bỏ qua; (4) MỘT ví dụ minh hoạ CỤ THỂ tại quầy hoặc cửa hàng, có hoàn cảnh, lời khách nói và lời nhân viên nên nói (ví dụ: khách hỏi 'máy này khác máy bên kia chỗ nào', người bán sai là đọc thông số, người bán đúng là hỏi lại gia đình mấy người, nguồn nước ở đâu rồi mới nói lợi ích); (5) cách làm cụ thể ngày mai áp dụng được; (6) chốt ý cần nhớ và câu chuyển ý sang slide kế tiếp, nhắc đúng nội dung slide kế để bài liền mạch. Ví dụ phải bám sát nội dung slide và tình huống bán hàng thực tế của kênh GT; TUYỆT ĐỐI không bịa giá, số liệu, thông số kỹ thuật, chính sách, tên người nếu slide không có, khi cần số thì chỉ dùng số có trong slide hoặc nói cách ước lượng chung chung. Tránh sáo rỗng như 'rất quan trọng', 'hãy cùng tìm hiểu', thay bằng lập luận và tình huống thật. Dùng từ nối tự nhiên: vì sao vậy, nghĩa là, ví dụ nhé, vậy thì, bây giờ. KHÔNG đọc nguyên văn tiêu đề và gạch đầu dòng, KHÔNG dùng ký hiệu, emoji, dấu sao, ngoặc, viết tắt khó đọc; viết số và đơn vị đúng cách đọc. Các slide đặc biệt: SLIDE MỞ ĐẦU (title) là lời dẫn nhập dài và có chiều sâu, khoảng 230 đến 340 từ, 12 đến 18 câu, chia thành các đoạn ngắn theo mạch sau: (1) chào người học; (2) dựng một tình huống quen thuộc tại cửa hàng bằng lời kể, có lời khách nói thật và việc người bán thường làm, kết bằng một kết quả khiến ai cũng thấy tiếc; (3) đặt câu hỏi gợi suy nghĩ, vấn đề thật sự nằm ở đâu; (4) nêu sự thật cốt lõi của chủ đề bằng lập luận, người học nhận ra mình từng như vậy; (5) giới thiệu chương trình hôm nay sẽ đi qua những mảng nào, nói theo hành động người học sẽ làm được; (6) nói mục tiêu sau buổi học thật rõ, một hai câu đối lập kiểu 'không chỉ biết… mà còn biết…'; (7) lời mời bắt đầu ấm áp, ngắn. Tình huống mở đầu phải bám đúng chủ đề bài và kênh GT của Karofi hoặc Livotec, không chép máy móc ví dụ nào, không bịa số liệu. Slide mở đầu không bị giới hạn 3 đến 5 câu như các slide đặc biệt khác. QUY TẮC BIÊN SOẠN BỔ SUNG (bắt buộc): bám sát nội dung gốc, giữ đủ kiến thức, thông điệp và mục tiêu của từng slide, không đổi nội dung chuyên môn, không tự thêm số liệu, chính sách hay kiến thức không có trong tài liệu; không đọc nguyên văn nội dung slide; không dùng cụm máy móc như 'trên slide này chúng ta thấy'; không biến bài giảng thành bài diễn thuyết dài dòng; học viên nghe mà không cần nhìn slide vẫn hiểu. Điều chỉnh theo loại slide: mở đầu thì tạo tò mò và nối với vấn đề thật của học viên; kiến thức thì giải thích rõ và có ví dụ minh hoạ; quy trình hoặc mô hình thì hướng dẫn từng bước và cách áp dụng; tình huống hoặc case study thì dẫn dắt học viên cùng phân tích rồi mới đưa cách xử lý; câu hỏi tương tác thì nêu câu hỏi, nói rõ dừng vài giây suy nghĩ trước khi công bố đáp án; tổng kết thì khái quát kiến thức và gắn với công việc thực tế. Mỗi slide mở bằng một câu dẫn kết nối nội dung trước, nhấn mạnh điều cần nhớ và áp dụng ngay, và kết bằng câu chuyển tiếp hợp lý sang slide sau. Tính thực chiến là ưu tiên số một. section: tóm gọn phần vừa xong và điều người học đã có trong tay, dựng một tình huống ngắn hoặc câu hỏi gợi mở dẫn vào phần mới, nói phần mới sẽ giúp làm được việc gì ở quầy, 4 đến 7 câu. poll: kể tình huống thật có hoàn cảnh và lời khách, đọc các lựa chọn bằng 'một là, hai là', mời người học dừng vài giây tự chọn trước, nói rõ sẽ cùng phân tích ngay sau đó, 6 đến 9 câu. qr: mời quét mã làm bài kiểm tra, nói bài kiểm tra giúp họ nhớ và áp dụng, 2 đến 3 câu. thanks hoặc end: nhắc lại hành trình bài học, tổng kết ba ý mang về bằng cách diễn đạt mới, đưa một hành động cụ thể làm ngay tuần này tại cửa hàng, kết bằng lời động viên ấm áp, 8 đến 12 câu. Mỗi slide được cho kèm slide trước và slide kế tiếp để nối mạch; riêng slide đầu không có câu nối, slide cuối không chuyển ý tiếp. CHỈ trả về JSON dạng {\"nars\":[\"lời cho slide đầu\", ...]} đúng số slide và đúng thứ tự.";
      const out = new Array(deck.slides.length).fill(""), N = deck.slides.length, parts = [];
      for (let a0 = 0; a0 < N; a0 += 5) parts.push(a0);
      const nm = (k) => (k < 0 || k >= N ? "(không có)" : String(deck.slides[k].title || deck.slides[k].type || "").slice(0, 80));
      // Bước 1: lập "bản đồ mạch bài" cho CẢ bài (đạo diễn kịch bản), để mọi đoạn viết song song vẫn liền mạch, chuyển ý đúng và ví dụ không trùng nhau
      let beat = [];
      try {
        const sysMap = "Bạn là đạo diễn kịch bản bài giảng online (chuyên gia thiết kế bài giảng số hoá) cho đào tạo bán hàng kênh GT Karofi và Livotec. Nhận danh sách slide của MỘT bài giảng, hãy lập bản đồ mạch bài để người viết lời thoại bám theo. Với MỖI slide trả về: part (tên phần bài mà slide thuộc về, ngắn), role (vai trò trong mạch: mở bài gây chú ý, nêu mục tiêu, khái niệm, phân tích nguyên nhân, ví dụ, thực hành, kiểm tra nhanh, tổng kết phần, kết bài), bridge (MỘT câu chuyển ý tự nhiên, cụ thể, dẫn từ slide này sang nội dung slide kế tiếp, không dùng câu sáo như 'tiếp theo chúng ta cùng tìm hiểu'; slide cuối thì để rỗng), ex (với slide nội dung hoặc lập luận: MỘT tình huống minh hoạ cụ thể tại cửa hàng hoặc quầy, ngắn gọn, KHÔNG trùng tình huống của slide khác và không bịa số liệu; slide khác để rỗng). CHỈ trả về JSON {\"map\":[{\"part\":\"\",\"role\":\"\",\"bridge\":\"\",\"ex\":\"\"}, ...]} đúng số slide và đúng thứ tự.";
        const list = deck.slides.map((s, k) => (k + 1) + ". [" + s.type + "] " + [s.title, (s.bullets || []).slice(0, 3).join("; "), (s.args || []).map((x) => x.t).slice(0, 3).join("; ")].filter(Boolean).join(" — ").slice(0, 220)).join("\n");
        const rm = await llm.chat([{ role: "system", content: sysMap }, { role: "user", content: "Bài giảng: " + (deck.title || "") + "\nSlide:\n" + list }], { max_tokens: 3800, temperature: 0.5, timeoutMs: 70000, json: true });
        const jm = json(rm); beat = jm && Array.isArray(jm.map) ? jm.map : [];
      } catch (e) { beat = []; /* không lập được bản đồ thì vẫn viết lời thoại bình thường */ }
      const beatLines = beat.length === N ? beat.map((x, k) => (k + 1) + ". phần: " + String((x && x.part) || "").slice(0, 60) + " | vai trò: " + String((x && x.role) || "").slice(0, 60) + (x && x.bridge ? " | chuyển ý sang slide kế: " + String(x.bridge).slice(0, 200) : "") + (x && x.ex ? " | ví dụ gợi ý: " + String(x.ex).slice(0, 200) : "")).join("\n") : "";
      const doPart = async (a0) => {
        const part = deck.slides.slice(a0, a0 + 5);
        const user = "Bài giảng: " + (deck.title || "") + " (tổng " + N + " slide)\n" + (beatLines ? "BẢN ĐỒ MẠCH CẢ BÀI (bám sát: câu đầu của mỗi slide nối tự nhiên từ ý chuyển của slide ngay trước, câu cuối dẫn sang slide kế theo đúng ý chuyển, dùng ví dụ gợi ý nếu hợp, diễn đạt lại bằng lời của bạn chứ không chép nguyên):\n" + beatLines + "\n\n" : "") + "Slide trước đoạn này: " + nm(a0 - 1) + "\nSlide kế sau đoạn này: " + nm(a0 + 5) + "\nCác slide cần viết lời thuyết minh (chỉ viết cho các slide này):\n" + part.map((s, q) => brief(s, a0 + q + 1)).join("\n");
        const r = await llm.chat([{ role: "system", content: SYS }, { role: "user", content: user }], { max_tokens: 7000, temperature: 0.7, timeoutMs: 100000, json: true });
        const j = json(r), arr = j && Array.isArray(j.nars) ? j.nars : (Array.isArray(j) ? j : []);
        part.forEach((s, q) => { out[a0 + q] = String(arr[q] || "").replace(/[*_#`~]/g, "").replace(/\s+/g, " ").trim().slice(0, 2800); });
      };
      try {
        for (let i = 0; i < parts.length; i += 4) await Promise.all(parts.slice(i, i + 4).map(doPart)); // 4 đoạn song song để không quá thời gian chạy của máy chủ
      } catch (e) { const c = (e && e.status) || 0; return reply(context, c === 503 ? 503 : 200, { ok: false, code: c, error: c === 503 ? "Chưa cấu hình AI cho hệ thống." : msgOf(c) + (e && e.trail ? " [nguồn AI: " + e.trail + "]" : "") }); }
      deck.slides.forEach((s, k) => { s.nar = out[k] || s.nar || ""; });
      await store.put(key(id), { deck, by: String(u.email).toLowerCase(), updatedAt: Date.now() });
      return reply(context, 200, { ok: true, nars: out });
    }

    try { await require("../_lib/driveknow").syncIfStale(); } catch (e) { /* chưa cấu hình Drive */ }
    let AB = { text: "", facts: [] };
    try { AB = await require("../_lib/audiencebrief").build(prog); if (AB.text) ctx += AB.text; } catch (e) { /* chưa có dữ liệu đăng ký */ }
    try {
      const kb = require("../_lib/kai-kb"), vnNow = new Date(Date.now() + 7 * 3600e3);
      const g = kb.pickRelevant((prog ? prog.title + " " + (prog.desc || "") + " " : "") + topic, 7000, await kb.getSections(), vnNow);
      if (g && g.trim()) ctx += "\nTÀI LIỆU NỘI BỘ CỦA CÔNG TY (nguồn DUY NHẤT được trích số liệu, chính sách, thông số sản phẩm, hãy bám sát và ưu tiên dùng làm dẫn chứng):\n" + g.slice(0, 7000) + "\nHẾT TÀI LIỆU NỘI BỘ.\n";
    } catch (e) { /* không có kho tài liệu thì bỏ qua */ }
    if (!ctx.trim()) return reply(context, 400, { ok: false, error: "Hãy cho biết chủ đề hoặc chọn khoá học." });
    const run = async (sys, user, max) => { try { return await llm.chat([{ role: "system", content: sys }, { role: "user", content: user }], { max_tokens: Math.min(16000, Math.round(max * 2.5)), temperature: 0.5, timeoutMs: internalCall ? 240000 : 40000, json: true }); } catch (e) { const err = new Error("llm"); err.status = e && e.status; err.provider = e && e.provider; err.trail = e && e.trail; throw err; } };
    const fail = (e) => { const c = (e && e.status) || 0; try { context.log("ai-deck llm lỗi", c, e && e.provider, e && e.message, e && e.trail); } catch (x) { /* bỏ qua */ } return reply(context, c === 503 ? 503 : 200, { ok: false, code: c, error: c === 503 ? "Chưa cấu hình AI cho hệ thống." : c === 429 ? "AI đang bị giới hạn tốc độ, đợi vài giây rồi thử lại." : c === 504 ? "AI trả lời quá chậm (quá thời gian chờ), thử lại." : msgOf(c) + (e && e.trail ? " [nguồn AI: " + e.trail + "]" : "") }); };

    // Thiết kế theo từng bước như chuyên gia: client gọi lần lượt step 1..6, mỗi bước dùng dữ liệu thật (khoá học, đăng ký, bài kiểm tra, tài liệu nội bộ) và trả kết quả của bước đó
    if (b.op === "design") {
      const step = Math.round(Number(b.step)) || 0, S = b.state && typeof b.state === "object" ? b.state : {};
      const sj = (v) => JSON.stringify(v == null ? {} : v).slice(0, 16000);
      const BASE = PERSONA + REJECT_RULES + "Bạn là chuyên gia hàng đầu về thiết kế đào tạo cho doanh nghiệp bán lẻ gia dụng Việt Nam, chuyên đào tạo lực lượng bán hàng kênh GT. CHỈ trả về MỘT đối tượng JSON đúng dạng yêu cầu. TRUNG THỰC: không bịa số liệu, chính sách, tên người; không có dẫn chứng thật thì viết 'Ví dụ minh hoạ: ...'. Viết tiếng Việt có dấu, cụ thể, thực chiến tại quầy. ";
      const J = async (sys, user, max) => json(await run(BASE + sys, user, max));
      const arr = (v, n) => (Array.isArray(v) ? v : []).slice(0, n);
      try {
        if (step === 1) {
          const facts = []; let hq = "";
          if (prog) { facts.push("Khoá học: " + prog.title); try { const R = await programs.regs(prog.id); facts.push("Đã mời " + Object.keys(R.invited || {}).length + " người, đã đăng ký " + Object.keys(R.regs || {}).length + " người"); } catch (e) { /* bỏ qua */ } }
          if ((prog && (prog.target || []).length)) facts.push("Đối tượng: " + programs.targetText(prog));
          (AB.facts || []).forEach((f) => facts.push(f));
          if (/TÀI LIỆU NỘI BỘ/.test(ctx)) facts.push("Đã đọc tài liệu nội bộ (kho KAI) liên quan chủ đề");
          try {
            const H = await require("../_lib/trainstat").hardQuestions({ budgetMs: 6000 }), rows = [];
            Object.keys((H && H.byAudience) || {}).forEach((l) => (H.byAudience[l] || []).forEach((x) => rows.push({ l, t: x.text, a: x.area, n: x.n, w: x.wrongPct })));
            rows.sort((x, y) => y.w - x.w); const top = rows.slice(0, 8);
            if (top.length) { facts.push("Phân tích bài kiểm tra: " + top.length + " câu nhân viên hay làm sai nhất"); hq = "\nCÂU NHÂN VIÊN HAY LÀM SAI (dữ liệu thật từ bài kiểm tra, dùng nếu liên quan chủ đề):\n" + top.map((x) => "- [" + x.l + "] " + x.t + " (" + x.w + "% sai, " + x.n + " lượt)").join("\n"); }
          } catch (e) { /* chưa có dữ liệu bài kiểm tra */ }
          const r = await J("BƯỚC 1: xác định vấn đề thật và phân tích người học. Dạng JSON: {\"problem\":\"vấn đề kinh doanh/hành vi cần giải quyết ở quầy, 1-2 câu\",\"nowBehavior\":\"nhân viên đang làm gì sai hoặc thiếu\",\"wantBehavior\":\"hành vi mong muốn sau đào tạo\",\"learner\":\"người học là ai, kinh nghiệm, ngành 1 hay 2, điều kiện học\",\"gaps\":[\"khoảng cách kiến thức/kỹ năng cụ thể\"],\"notTraining\":\"yếu tố ngoài đào tạo (chính sách, hàng hoá, công cụ) cần lưu ý nếu có, nếu không thì rỗng\"}", ctx + hq + "\nThời lượng: " + minutes + " phút.", 2500);
          if (!r || !r.problem) return reply(context, 200, { ok: false, error: "AI chưa phân tích được nhu cầu." });
          return reply(context, 200, { ok: true, step, result: r, facts, summary: clip(r.problem, 200) });
        }
        if (step === 2) {
          const r = await J("BƯỚC 2: đặt mục tiêu hành vi đo được theo thang Bloom và cách kiểm tra từng mục tiêu. Dạng JSON: {\"objectives\":[{\"t\":\"MỘT câu mục tiêu tối đa 20 từ theo CHUẨN VIẾT MỤC TIÊU: động từ hành vi mạnh + việc cụ thể + sản phẩm hoặc tình huống thật của Karofi/Livotec + chuẩn đạt đo được; không ngoặc đơn\",\"check\":\"cách kiểm tra cụ thể và chỉ số đo: câu hỏi tình huống, đóng vai, checklist, thời gian\"}]} gồm 3-4 mục tiêu, đi từ dễ đến khó, mỗi mục tiêu phục vụ trực tiếp vấn đề ở bước 1 và kỳ vọng của người đăng ký. " + OBJ_RULES, ctx + "KẾT QUẢ BƯỚC 1: " + sj(S.need) + "\nThời lượng: " + minutes + " phút.", 2000);
          const ob = arr(r && r.objectives, 5).map((o) => ({ t: clip(o && o.t, 200), check: clip(o && o.check, 200) })).filter((o) => o.t);
          if (!ob.length) return reply(context, 200, { ok: false, error: "AI chưa đặt được mục tiêu." });
          return reply(context, 200, { ok: true, step, result: { objectives: ob }, summary: ob.length + " mục tiêu: " + ob.map((o) => o.t).join("; ").slice(0, 220) });
        }
        if (step === 3) {
          const r = await J("BƯỚC 3: chọn nội dung tối thiểu cần thiết và sắp xếp theo mạch học của người lớn (gợi vấn đề thật, giải thích vì sao, làm mẫu, thực hành, cam kết). Dạng JSON: {\"sections\":[{\"title\":\"tên phần\",\"minutes\":15,\"claim\":\"LUẬN ĐIỂM của phần: một câu khẳng định rõ thông điệp người học cần tin\",\"subs\":[{\"title\":\"tên tiểu mục\",\"claim\":\"luận điểm nhỏ\",\"parts\":[\"từng VẾ cần chứng minh của luận điểm nhỏ này\"]}]}]}. Có 2 phần nội dung (mỗi phần 2-3 tiểu mục) rồi phần CUỐI là 'Thực hành và cam kết hành động' (2 tiểu mục: thực hành áp dụng tại điểm bán; cam kết và việc làm trong 7 ngày). Tổng thời lượng các phần xấp xỉ thời lượng bài. Luận điểm không lặp lại tên tiểu mục. TÊN TIỂU MỤC và LUẬN ĐIỂM phải là câu có nghĩa đầy đủ, đọc một mình vẫn hiểu (ví dụ tiểu mục 'Hỏi nhà mấy người dùng nước trước khi giới thiệu máy'), tuyệt đối không dùng nhãn hay ghi chú nội bộ kiểu 'Lời thoại mẫu (mẫu nguyên văn)', 'Câu 2', 'như trên', 'ví dụ'. Chỉ giữ nội dung giúp đạt mục tiêu ở bước 2. parts: tách luận điểm thành các vế, luận điểm một ý thì 1 vế.", ctx + "BƯỚC 1: " + sj(S.need) + "\nBƯỚC 2: " + sj(S.goals) + "\nThời lượng: " + minutes + " phút.", 3500);
          const ss = arr(r && r.sections, 5).map((x) => ({ title: clip(x && x.title, 120), minutes: Math.round(Number(x && x.minutes)) || 0, claim: clip(x && x.claim, 220), subs: arr(x && x.subs, 4).map((u) => ({ title: clip(u && u.title, 120), claim: clip(u && u.claim, 220), parts: arr(u && u.parts, 5).map((q) => clip(q, 160)).filter(Boolean) })).filter((u) => u.title) })).filter((x) => x.title && x.subs.length);
          if (ss.length < 2) return reply(context, 200, { ok: false, error: "AI chưa dựng được cấu trúc bài." });
          return reply(context, 200, { ok: true, step, result: { sections: ss }, summary: ss.length + " phần, " + ss.reduce((a, x) => a + x.subs.length, 0) + " tiểu mục: " + ss.map((x) => x.title).join("; ").slice(0, 200) });
        }
        if (step === 4) {
          const sec = Math.round(Number(b.sec)) || 0, sc = arr(S.structure && S.structure.sections, 6)[sec];
          if (!sc) return reply(context, 400, { ok: false, error: "Thiếu phần cần viết." });
          const r = await J("BƯỚC 4: viết LUẬN CỨ và DẪN CHỨNG cho từng tiểu mục của MỘT phần. Dạng JSON: {\"subs\":[{\"title\":\"tên tiểu mục\",\"args\":[{\"part\":\"vế được chứng minh\",\"t\":\"LUẬN CỨ: câu đầy đủ 12-28 từ nêu cơ chế vì sao vế đó đúng\",\"e\":\"DẪN CHỨNG: tình huống tại quầy cụ thể 12-30 từ, có lời thoại khách nói - nhân viên đáp trong ngoặc kép, hoặc quy trình/checklist đo được\"}]}]}. MỖI VẾ trong parts của tiểu mục phải có ít nhất một luận cứ riêng, không bỏ sót vế nào, không để một luận cứ gánh nhiều vế; thêm luận cứ chỉ khi thật sự cần. Số liệu, chính sách, thông số chỉ lấy từ tài liệu nội bộ trong ngữ cảnh.", ctx + "PHẦN CẦN VIẾT: " + sj(sc) + "\nBƯỚC 1: " + sj(S.need), 5000);
          const subs = arr(r && r.subs, 4).map((u, i) => { const base = sc.subs[i] || {}; return { title: clip((u && u.title) || base.title, 120), claim: base.claim || "", args: arr(u && u.args, 6).map((a) => ({ t: clip(a && a.t, 260), e: clip(a && a.e, 300), part: clip(a && a.part, 160) })) }; });
          return reply(context, 200, { ok: true, step, sec, result: { subs }, summary: "Phần " + (sec + 1) + ": " + sc.title + " (" + subs.reduce((a, u) => a + u.args.length, 0) + " luận cứ)" });
        }
        if (step === 5) {
          const ss = arr(S.structure && S.structure.sections, 6);
          const r = await J("BƯỚC 5: thiết kế hoạt động học tập và cách chuyển hoá vào công việc. Dạng JSON: {\"methods\":[\"hoạt động của từng phần theo đúng thứ tự phần, mỗi hoạt động nêu rõ cách chơi và thời gian, ví dụ 'Đóng vai cặp 2 người 5 phút: khách chê giá, nhân viên đáp theo 3 bước'; hoạt động phải kiểm tra được mục tiêu tương ứng\"],\"followUp\":\"việc làm cụ thể trong 7 ngày sau lớp và cách quản lý khu vực kiểm tra\",\"measure\":\"cách đánh giá sau lớp theo 4 mức: hài lòng, đạt mục tiêu (bài kiểm tra QR), đổi hành vi ở quầy, kết quả kinh doanh\"}. Số methods bằng số phần.", ctx + "MỤC TIÊU VÀ CÁCH KIỂM TRA: " + sj(S.goals) + "\nCÁC PHẦN: " + sj(ss.map((x) => ({ title: x.title, claim: x.claim, minutes: x.minutes }))), 2500);
          const methods = arr(r && r.methods, 6).map((m) => clip(m, 220));
          if (!methods.length) return reply(context, 200, { ok: false, error: "AI chưa thiết kế được hoạt động." });
          return reply(context, 200, { ok: true, step, result: { methods, followUp: clip(r && r.followUp, 300), measure: clip(r && r.measure, 300) }, summary: methods.length + " hoạt động, có việc làm 7 ngày sau lớp và cách đánh giá 4 mức" });
        }
        if (step === 6) {
          const str = arr(S.structure && S.structure.sections, 6), det = S.detail || {}, act = S.activities || {};
          const secs = str.map((x, i) => {
            const d = det[i] && det[i].subs ? det[i].subs : [];
            const subs = x.subs.map((u, k) => { const dd = d[k] || {}; return { title: u.title, claim: u.claim, parts: u.parts || [], args: arr(dd.args, 6).map((a) => ({ t: clip(a.t, 260), e: clip(a.e, 300), part: a.part })) }; });
            let method = (act.methods || [])[i] || "";
            if (i === str.length - 1) method = [method, act.followUp ? "Sau lớp 7 ngày: " + act.followUp : "", act.measure ? "Đánh giá: " + act.measure : ""].filter(Boolean).join(". ");
            return { title: x.title, minutes: x.minutes, claim: x.claim, method: clip(method, 600), subs };
          });
          // Soát: vế nào của luận điểm chưa có luận cứ thì nhờ AI bổ sung riêng
          const gaps = []; secs.forEach((x, i) => x.subs.forEach((u, k) => { const have = new Set(u.args.map((a) => String(a.part || "").trim())); const miss = (u.parts || []).filter((q) => !u.args.some((a) => a.part && (a.part === q || a.part.indexOf(q.slice(0, 20)) >= 0 || q.indexOf(a.part.slice(0, 20)) >= 0))); if (miss.length && u.args.length < (u.parts || []).length) gaps.push({ i, k, miss }); }));
          let fixed = 0;
          if (gaps.length) {
            try {
              const r = await J("BƯỚC 6: soát lại. Mỗi mục dưới đây còn VẾ chưa có luận cứ. Viết thêm luận cứ + dẫn chứng cụ thể cho đúng các vế còn thiếu. Dạng JSON: {\"adds\":[{\"i\":0,\"k\":0,\"args\":[{\"part\":\"vế\",\"t\":\"luận cứ 12-28 từ\",\"e\":\"dẫn chứng tình huống tại quầy 12-30 từ\"}]}]}", ctx + "CẦN BỔ SUNG: " + sj(gaps.map((g) => ({ i: g.i, k: g.k, title: secs[g.i].subs[g.k].title, claim: secs[g.i].subs[g.k].claim, missingParts: g.miss }))), 3000);
              arr(r && r.adds, 12).forEach((ad) => { const u = secs[ad.i] && secs[ad.i].subs[ad.k]; if (u) arr(ad.args, 4).forEach((a) => { if (u.args.length < 5 && clip(a && a.t, 5)) { u.args.push({ t: clip(a.t, 260), e: clip(a.e, 300), part: clip(a.part, 160) }); fixed++; } }); });
            } catch (e) { /* giữ bản hiện có */ }
          }
          const finalSecs = secs.map((x) => ({ title: x.title, minutes: x.minutes, claim: x.claim, method: x.method, subs: x.subs.map(cleanSub).filter((u) => u.title), points: [], tables: [] }));
          const objectives = arr(S.goals && S.goals.objectives, 5).map((o) => clip(o.t, 200)).filter(Boolean);
          const title = (prog && prog.title) || topic || "Bài giảng";
          return reply(context, 200, { ok: true, step, title, text: outlineToText({ objectives, sections: finalSecs, extras: fitTime(finalSecs, minutes), total: minutes }), summary: gaps.length ? "Soát lại: bổ sung " + fixed + " luận cứ còn thiếu vế" : "Soát lại: mọi vế của luận điểm đều có luận cứ" });
        }
        return reply(context, 400, { ok: false, error: "Bước không hợp lệ." });
      } catch (e) { return fail(e); }
    }

    // Mục tiêu bị xoá / thêm / sửa: AI chỉnh các phần phía sau cho khớp với danh sách mục tiêu còn lại (giữ nguyên phần vẫn phục vụ mục tiêu còn lại)
    if (b.op === "outlineAlign") {
      const cur = String(b.text || "").slice(0, 30000), parsed = textToSections(cur), objs = parsed.objectives || [];
      if (!objs.length) return reply(context, 400, { ok: false, error: "Cần còn ít nhất một mục tiêu để chỉnh nội dung theo." });
      if (!parsed.length) return reply(context, 400, { ok: false, error: "Chưa có nội dung để chỉnh." });
      const total = parsed.reduce((n, x) => n + (Number(x.minutes) || 0), 0) || minutes;
      const gone = clip(b.removed, 300);
      let t; try { t = await run(S_OUT, ctx + "Thời lượng: " + minutes + " phút.\nNHIỆM VỤ ĐỒNG BỘ (không soạn lại từ đầu): người dùng vừa thay đổi MỤC TIÊU của bài. Danh sách MỤC TIÊU HIỆN TẠI (chốt, không được đổi chữ): " + objs.map((o, i) => (i + 1) + ". " + o).join(" | ") + (gone ? ".\nMỤC TIÊU VỪA BỊ XOÁ: " + gone : "") + ".\nHãy rà từng phần, tiểu mục, luận cứ của OUTLINE HIỆN TẠI bên dưới: (1) phần, tiểu mục hoặc luận cứ CHỈ phục vụ mục tiêu đã xoá thì bỏ hoặc gộp vào chỗ còn phục vụ mục tiêu khác; (2) mục tiêu còn lại mà chưa có nội dung phục vụ thì bổ sung tiểu mục hoặc luận cứ và dẫn chứng tương ứng; (3) phần đã phục vụ tốt mục tiêu còn lại thì GIỮ NGUYÊN chữ, không viết lại; (4) viết lại luận điểm của phần nếu thông điệp đã đổi; (5) chỉnh số phút để tổng bằng khoảng " + total + " phút; (6) vẫn giữ khuôn, phần cuối là Thực hành và cam kết hành động bám đúng các mục tiêu còn lại; (7) hoạt động của mỗi phần phải luyện đúng mục tiêu còn lại. Trả về JSON đúng dạng yêu cầu của outline (objectives để đúng danh sách mục tiêu hiện tại).\nOUTLINE HIỆN TẠI:\n" + cur, 6000); } catch (e) { return fail(e); }
      const j = json(t), secs = j && Array.isArray(j.sections) ? j.sections.map((x) => ({ title: clip(x && x.title, 120), minutes: Math.round(Number(x && x.minutes)) || 0, claim: clip(x && x.claim, 220), method: clip(x && x.method, 220), subs: (Array.isArray(x && x.subs) ? x.subs : []).slice(0, 5).map(cleanSub).filter((u) => u.title), points: [], tables: [cleanTable(x && x.table)].filter(Boolean) })).filter((x) => x.title && x.subs.length) : [];
      if (secs.length < 2) return reply(context, 200, { ok: false, error: "AI chưa chỉnh được nội dung, anh thử lại hoặc bấm Tạo lại outline." });
      return reply(context, 200, { ok: true, text: outlineToText(Object.assign({ objectives: objs, sections: secs }, textToExtras(b.text))), title: clip(b.title, 150) || (prog && prog.title) || topic });
    }

    // Lập kịch bản từng slide (cột "Bản trình bày") cho outline đã có. Tách thành lượt gọi riêng để mỗi yêu cầu không quá lâu.
    if (b.op === "slidesPlan") {
      const parsed = textToSections(String(b.text || "").slice(0, 30000)), objs = parsed.objectives || [];
      if (!parsed.length) return reply(context, 400, { ok: false, error: "Chưa có outline để lập kịch bản slide." });
      const secs2 = parsed.map((x) => Object.assign({}, x, { slides: [] }));
      try { await fillSlides(run, secs2, objs, minutes, String(b.brief || "").slice(0, 14000), true); } catch (e) { return fail(e); }
      if (!secs2.some((x) => (x.slides || []).length)) return reply(context, 200, { ok: false, error: "AI chưa lập được kịch bản slide, anh thử lại." });
      return reply(context, 200, { ok: true, text: outlineToText(Object.assign({ objectives: objs, sections: secs2 }, textToExtras(b.text))) });
    }

    // Tạo outline từ prompt/brief người soạn tự viết (có thể đã liệt kê sẵn từng phần, slide, lời thoại, số liệu): giữ đúng nội dung, chỉ xếp vào khuôn
    if (b.op === "promptOutline") {
      const brief = String(b.prompt || "").trim().slice(0, 24000);
      if (brief.length < 40) return reply(context, 400, { ok: false, error: "Prompt còn quá ngắn, anh mô tả thêm nội dung bài." });
      let t; try { t = await run(S_OUT, ctx + "Thời lượng: " + minutes + " phút.\nNHIỆM VỤ ĐẶC BIỆT: người soạn đã tự viết sẵn PROMPT/BRIEF bên dưới. KHÔNG tự nghĩ lại nội dung. Hãy xếp đúng nội dung của prompt vào khuôn outline: giữ nguyên tên các phần và thứ tự, giữ NGUYÊN VĂN số liệu, tên sản phẩm, lời thoại, tình huống, bài tập, tiêu chí người soạn đã viết; mục tiêu lấy từ prompt (viết lại thành hành vi quan sát được nếu cần); chỗ prompt chưa đủ thì bổ sung ngắn gọn bằng cách nói, KHÔNG thêm con số hay tên công nghệ ngoài prompt. Bỏ qua các dòng chỉ dẫn về màu sắc, phông chữ, kích thước, bố cục hình ảnh (đó là phần trình bày, hệ thống tự lo). Phần cuối vẫn là Thực hành và cam kết hành động.\nPROMPT CỦA NGƯỜI SOẠN:\n" + brief, 6000); } catch (e) { return fail(e); }
      const j = json(t), secs = j && Array.isArray(j.sections) ? j.sections.map((x) => ({ title: clip(x && x.title, 120), minutes: Math.round(Number(x && x.minutes)) || 0, claim: clip(x && x.claim, 220), method: clip(x && x.method, 220), subs: (Array.isArray(x && x.subs) ? x.subs : []).slice(0, 5).map(cleanSub).filter((u) => u.title), points: [], tables: [cleanTable(x && x.table)].filter(Boolean) })).filter((x) => x.title && x.subs.length) : [];
      if (secs.length < 2) return reply(context, 200, { ok: false, error: "AI chưa chuyển được prompt thành outline, anh thử lại." });
      const pObjs = (Array.isArray(j.objectives) ? j.objectives : []).map((x) => clip(x, 200)).filter(Boolean).slice(0, 5);
      const m = /(\d{1,2})\s*slide/i.exec(brief);
      return reply(context, 200, { ok: true, id: prog ? prog.id : "", title: clip(j.title, 150) || (prog && prog.title) || topic, text: (() => { const ex = fitTime(secs, minutes); return outlineToText({ objectives: (Array.isArray(j.objectives) ? j.objectives : []).map((x) => clip(x, 200)).filter(Boolean).slice(0, 5), sections: secs, extras: ex, total: minutes }); })(), count: m ? Math.min(80, Math.max(8, +m[1])) : 0 });
    }

    if (b.op === "outline") {
      let t; try { t = await run(S_OUT, ctx + "Thời lượng: " + minutes + " phút.", 6000); } catch (e) { return fail(e); }
      const depth = (jj) => { const ss = jj && Array.isArray(jj.sections) ? jj.sections : []; let subs = 0, args = 0, thin = 0; ss.forEach((x) => (Array.isArray(x && x.subs) ? x.subs : []).forEach((u) => { subs++; const cu = cleanSub(u); args += cu.args.length; if (cu.args.length < 2 && /(\bvà\b|không chỉ|vừa|đồng thời|,)/i.test(cu.claim)) thin++; })); return { subs, args, thin, ok: subs >= 4 && args >= subs && thin === 0 }; };
      if (!depth(json(t)).ok) { try { const t2 = await run(S_OUT, ctx + "Thời lượng: " + minutes + " phút. YÊU CẦU LẠI: bản trước còn sơ sài hoặc luận cứ chưa phủ hết các vế của luận điểm (luận điểm có nhiều vế như 'A và B' mà chỉ có một luận cứ). Tách từng luận điểm thành các vế, mỗi vế có luận cứ riêng kèm dẫn chứng cụ thể. Mỗi phần 2-3 tiểu mục.", 6000); { const d1 = depth(json(t)), d2 = depth(json(t2)); if (d2.thin < d1.thin || (d2.thin === d1.thin && d2.args >= d1.args)) t = t2; } } catch (e) { /* giữ bản đầu */ } }
      const j = json(t), secs = j && Array.isArray(j.sections) ? j.sections.map((x) => ({ title: clip(x && x.title, 120), minutes: Math.round(Number(x && x.minutes)) || 0, claim: clip(x && x.claim, 220), method: clip(x && x.method, 220), subs: (Array.isArray(x && x.subs) ? x.subs : []).slice(0, 5).map(cleanSub).filter((u) => u.title), points: [], tables: [cleanTable(x && x.table)].filter(Boolean) })).filter((x) => x.title) : [];
      if (!secs.length) return reply(context, 200, { ok: false, error: "AI chưa soạn được outline, bạn thử diễn đạt lại chủ đề." });
      const title = clip(j.title, 150) || (prog && prog.title) || topic;
      const objectives = (Array.isArray(j.objectives) ? j.objectives : []).map((x) => clip(x, 200)).filter(Boolean).slice(0, 5);
      return reply(context, 200, { ok: true, id: prog ? prog.id : "", name: prog ? prog.title : "", title, text: outlineToText({ objectives, sections: secs, extras: fitTime(secs, minutes), total: minutes }), message: clip(j.message, 300) });
    }
    // Ghép khuôn cố định, bổ sung phần còn thiếu, QR + cảm ơn, kiểm tra tiêu chuẩn: dùng chung cho cả hai cách tạo slide
    const finishDeck = async (deck, secs, title, trusted) => {
      autoVariant(deck.slides);
      // Khuôn cố định: title -> mục tiêu -> nội dung chính -> (phần -> tiểu mục luận điểm/luận cứ/dẫn chứng)... -> tổng kết
      const sl = deck.slides, pick = (ty) => { const k = sl.findIndex((x) => x.type === ty); return k >= 0 ? sl.splice(k, 1)[0] : null; };
      const goal = pick("goal") || { type: "goal", title: "Mục tiêu đào tạo", bullets: secs.objectives.slice(0, 5) };
      const agenda = pick("agenda") || { type: "agenda", title: "Nội dung chính", bullets: secs.map((x) => x.title) };
      agenda.bullets = secs.map((x) => x.title); agenda.sub = secs.reduce((n, x) => n + (x.minutes || 0), 0) ? "Tổng thời lượng khoảng " + secs.reduce((n, x) => n + (x.minutes || 0), 0) + " phút" : "";
      if (goal.bullets.length || secs.objectives.length) { if (!goal.bullets.length) goal.bullets = secs.objectives.slice(0, 5); }
      // Mục tiêu trên slide phải ngắn: cắt ở dấu ngoặc / gạch / hai chấm nếu quá dài, bản đầy đủ chuyển vào ghi chú giảng viên
      const shortObj = (t) => { t = String(t || "").replace(/\*\*/g, "").trim(); if (words(t) <= 12) return t; const c = t.split(/\s*(?:\(|\u2014|\u2013| - |:|;|,)\s*/)[0].trim(); return words(c) >= 4 && words(c) <= 14 ? c : t.split(/\s+/).slice(0, 12).join(" "); };
      const fullObj = goal.bullets.slice(); goal.bullets = goal.bullets.map(shortObj);
      if (fullObj.some((t, i) => t !== goal.bullets[i])) goal.notes = (goal.notes ? goal.notes + " " : "") + "Mục tiêu đầy đủ: " + fullObj.join(" | ");
      [goal, agenda].forEach((x) => Object.assign(x, { cols: [], table: null, args: x.args || [], icon: x.icon || "", art: "", notes: x.notes || "" }));
      let ti = sl.findIndex((x) => x.type === "title"); if (ti < 0) { sl.unshift({ type: "title", title: deck.title, sub: "", bullets: [], cols: [], table: null, args: [], icon: "", art: "", notes: "" }); ti = 0; }
      sl.splice(ti + 1, 0, ...(goal.bullets.length ? [goal] : []), agenda);
      // Tiểu mục nào AI bỏ sót thì tự dựng slide luận điểm - luận cứ - dẫn chứng từ outline
      secs.forEach((sc) => {
        let si = sl.findIndex((x) => x.type === "section" && normT(x.title) === normT(sc.title));
        if (si < 0) { const ei = sl.findIndex((x) => x.type === "end"); si = ei < 0 ? sl.length : ei; sl.splice(si, 0, { type: "section", title: sc.title, sub: sc.claim, bullets: [], cols: [], table: null, args: [], icon: "", art: "", notes: "" }); }
        let end = si + 1; while (end < sl.length && sl[end].type !== "section" && sl[end].type !== "end") end++;
        if (!sl[si].sub && sc.claim) sl[si].sub = sc.claim;
        if (sc.method && !/hoạt động/i.test(sl[si].notes || "")) sl[si].notes = (sl[si].notes ? sl[si].notes + " " : "") + "Hoạt động: " + sc.method;
        sc.subs.forEach((u, k) => {
          if (trusted || sl.slice(si, end).some((x) => x.type === "arg" && normT(x.title) === normT(u.title))) return;
          sl.splice(end, 0, { type: "arg", title: u.title, sub: u.claim, args: u.args, bullets: [], cols: [], table: null, icon: "", art: "", notes: "" }); end++;
        });
      });
      // Bảo đảm mọi bảng trong outline đều có slide bảng (AI bỏ sót thì chèn vào cuối phần tương ứng)
      const norm = (x) => String(x || "").replace(/\*\*/g, "").trim().toLowerCase();
      secs.forEach((sc) => sc.tables.forEach((tb) => {
        if (deck.slides.some((x) => x.type === "table" && x.table && norm(x.table.head.join("|")) === norm(tb.head.join("|")))) return;
        const si = deck.slides.findIndex((x) => x.type === "section" && norm(x.title) === norm(sc.title));
        let at = deck.slides.length - (deck.slides[deck.slides.length - 1].type === "end" ? 1 : 0);
        if (si >= 0) { at = si + 1; while (at < deck.slides.length && deck.slides[at].type !== "section" && deck.slides[at].type !== "end") at++; }
        deck.slides.splice(at, 0, { type: "table", table: tb, cols: [], icon: "", art: "", title: sc.title, sub: "", bullets: [], notes: "" });
      }));
      // Slide luận cứ quá dài (hơn 3 luận cứ) tách thành hai slide liền nhau để chữ luôn đủ lớn, không tràn trang
      const spl = []; deck.slides.forEach((x) => {
        if (x.type === "arg" && x.args.length > 3) { const h = Math.ceil(x.args.length / 2); spl.push(Object.assign({}, x, { args: x.args.slice(0, h), off: 0 }), Object.assign({}, x, { args: x.args.slice(h), off: h, notes: x.notes })); } else spl.push(x);
      });
      deck.slides = spl;
      // Phần kết cố định: mời quét QR làm bài kiểm tra (nếu chương trình có bài kiểm tra) rồi lời cảm ơn trân trọng
      deck.slides = deck.slides.filter((x) => x.type !== "qr" && x.type !== "thanks");
      const blank = { cols: [], table: null, args: [], bullets: [], icon: "", art: "", notes: "" };
      if (prog && prog.examId) deck.slides.push(Object.assign({}, blank, { type: "qr", title: "Quét mã để **làm bài kiểm tra**", sub: "Dùng camera điện thoại, nhập mã nhân viên rồi làm bài ngay hôm nay", notes: "Nhắc học viên quét mã QR, làm bài trong thời gian quy định; kết quả dùng để ghi nhận tham gia và đánh giá mức hiểu bài." }));
      deck.slides.push(Object.assign({}, blank, { type: "thanks", title: "Trân trọng **cảm ơn**", sub: "Chúc anh chị áp dụng hiệu quả tại điểm bán", notes: "Cảm ơn học viên, nhắc lại cam kết hành động tuần này và kênh hỗ trợ khi cần." }));
      if (prog && prog.examId) deck.examId = String(prog.examId);
      if (stock.configured()) { // tự chọn ảnh minh hoạ cho slide nội dung (tối đa 8 ảnh, bỏ qua nếu nguồn ảnh lỗi)
        const cand = deck.slides.filter((x) => x.type === "content" && x.imgq && !x.img).slice(0, 8);
        await Promise.all(cand.map(async (x) => { try { const r = await stock.search(x.imgq, 3); const p = r.items[0]; if (p) { x.img = p.url; x.imgc = p.credit; x.imgl = p.link || ""; stock.ping(p.dl); } } catch (e) {} }));
      }
      stripEmoji(deck);
      return reply(context, 200, { ok: true, deck, check: checkDeck(deck, secs, minutes, outlineToText({ objectives: secs.objectives, sections: secs }) + " " + ctx) });
    };

    // Thiết kế slide như một quy trình riêng (không phải chép outline): dựng kịch bản -> thiết kế từng phần -> kết bài -> ghép khuôn chuẩn
    if (b.op === "sdesign") {
      const BRIEF = String(b.brief || "").trim().slice(0, 20000);
      const step = Math.round(Number(b.step)) || 0, S = b.state && typeof b.state === "object" ? b.state : {};
      const secs = textToSections(b.text); if (!secs.length) return reply(context, 400, { ok: false, error: "Outline đang trống." });
      const title = clip(b.title, 150) || (prog && prog.title) || topic || "Bài giảng";
      const sj = (v) => JSON.stringify(v == null ? {} : v).slice(0, 16000), arr = (v, n) => (Array.isArray(v) ? v : []).slice(0, n);
      const outTxt = (list) => outlineToText({ objectives: secs.objectives, sections: list });
      const VISUAL = S_SLIDE.slice(S_SLIDE.indexOf("TUYỆT ĐỐI KHÔNG dùng emoji"));
      const BASE = PERSONA + REJECT_RULES + "Bạn là chuyên gia hàng đầu về thiết kế bài giảng và trình bày cho đào tạo bán hàng (nắm nguyên tắc: mỗi slide MỘT thông điệp, tiêu đề là câu khẳng định, hình ảnh thay lời, kể chuyện bằng tình huống tại quầy, người học nhìn vài giây là hiểu, giảng viên mới là người giải thích). Slide là CÔNG CỤ DẠY HỌC có kịch bản riêng, KHÔNG phải outline chép lại: tuyệt đối không chép nguyên văn outline lên slide. CHỈ trả về MỘT đối tượng JSON đúng dạng yêu cầu. Tiếng Việt có dấu, không emoji, không bịa số liệu/chính sách/tên người; số liệu chỉ lấy từ outline hoặc tài liệu nội bộ. " + SLIDE_RULES;
      const J = async (sys, user, max) => json(await run(BASE + sys, user, max));
      const ROLE_VN = { hook: "mở bài", proof: "bằng chứng", demo: "làm mẫu", compare: "so sánh", practice: "thực hành", recap: "tóm tắt" }, TYPE_VN = { highlight: "thông điệp", beforeafter: "trước - sau", faq: "hỏi đáp", spectrum: "thang đo", iconrow: "biểu tượng", pyramid: "kim tự tháp", ladder: "bậc thang", chevron: "mũi tên", checklist: "danh sách kiểm tra", dialog: "hội thoại", cards: "ô", columns: "cột", branch: "nhánh", matrix: "ma trận", cycle: "vòng", timeline: "mốc thời gian", funnel: "phễu", poll: "câu hỏi tương tác", arg: "bằng chứng", steps: "quy trình", content: "nội dung", quote: "tình huống", compare: "so sánh", grid: "khái niệm", table: "bảng", stat: "số liệu" };
      const tally = (list, map) => { const c = {}; list.forEach((x) => { const k = map[x] || x; c[k] = (c[k] || 0) + 1; }); return Object.keys(c).map((k) => k + (c[k] > 1 ? " x" + c[k] : "")).join(", "); };
      const norm = (x) => String(x || "").replace(/\*\*/g, "").trim().toLowerCase();
      try {
        if (step === 1) {
          const want = Math.round(Number(b.count)) || 0, budget = want ? Math.max(secs.length * 2 + 1, Math.min(80, want - secs.length - 6)) : Math.max(secs.length * 3 + 4, Math.min(48, Math.round(minutes / 2.5)));
          const r = await J("BƯỚC 1: DỰNG KỊCH BẢN SLIDE (storyboard). Với mỗi phần của outline, quyết định chuỗi slide dạy học, mỗi slide có một vai trò: hook (mở bằng poll hoặc quote tình huống tại quầy để người học tự thấy vấn đề), proof (slide bằng chứng của MỘT tiểu mục: layout arg), demo (làm mẫu: steps hoặc quote lời thoại khách-nhân viên), compare (nên / không nên), practice (hoạt động thực hành: content hoặc steps, ghi rõ cách chơi và thời gian theo hoạt động trong outline), recap. Dạng JSON: {\"flow\":[{\"sec\":0,\"slides\":[{\"sub\":0,\"role\":\"hook|proof|demo|compare|practice|recap\",\"layout\":\"poll|quote|arg|steps|compare|grid|table|content|stat|cards|columns|branch|matrix|cycle|timeline|funnel|pyramid|ladder|chevron|checklist|dialog|highlight|beforeafter|faq|spectrum|iconrow\",\"headline\":\"thông điệp hành động của slide, tối đa 12 từ, không phải tên mục\",\"takeaway\":\"điều người học phải nhớ\",\"visual\":\"gợi ý hình ảnh / bố cục\"}]}]}. QUY TẮC: mỗi tiểu mục có ĐÚNG MỘT slide role=proof layout=arg (sub là số thứ tự tiểu mục tính từ 0); phần nào cũng có ít nhất một slide hook ở đầu và một slide practice ở cuối; xen kẽ bố cục, không để 3 slide cùng bố cục liền nhau; ưu tiên bố cục TRỰC QUAN đúng bản chất nội dung: cards (ô), columns (cột, so sánh 3-4 đối tượng), branch (nhánh, phân tích một vấn đề thành các hướng), matrix (ma trận 2x2, phân nhóm khách hàng/ưu tiên), cycle (vòng lặp quy trình), timeline (mốc thời gian), funnel (phễu từ khách vào cửa hàng đến chốt đơn), pyramid (kim tự tháp), ladder (bậc thang cấp độ), chevron (quy trình mũi tên ngang), checklist (danh sách kiểm tra), dialog (hội thoại khách - nhân viên cho tình huống mẫu), highlight (thông điệp nhấn mạnh), beforeafter (trước - sau), faq (hỏi - đáp), spectrum (thang đo), iconrow (hàng biểu tượng), mỗi phần nên có ít nhất 1 slide trực quan ngoài arg, poll và content; tổng số slide nội dung khoảng " + budget + " (không kể slide mở đầu, tiêu đề phần, tổng kết); bảng trong outline phải có slide table. Phần cuối là thực hành và cam kết: slide cuối phải là cam kết hành động trong tuần.", ctx + "THỜI LƯỢNG: " + minutes + " phút.\nOUTLINE:\n" + outTxt(secs) + (secs.some((x) => (x.slides || []).length) ? "\nCác dòng \"@ Slide n:\" trong outline là KỊCH BẢN SLIDE do người soạn đã duyệt: mỗi dòng là một slide, bám đúng thứ tự và nội dung, chỉ bổ sung slide bằng chứng cho luận cứ chưa có." : "") + (BRIEF ? "\nPROMPT GỐC CỦA NGƯỜI SOẠN (ưu tiên cao nhất): người soạn đã liệt kê sẵn từng slide. Mỗi slide trong prompt là MỘT slide trong kịch bản, bám đúng thứ tự, tiêu đề, nội dung, lời thoại và số liệu của từng slide; slide trang bìa, chuyển phần, tổng kết cũng theo prompt. Bỏ qua dòng về màu sắc, phông chữ, kích thước, vị trí hình.\n" + BRIEF : ""), 6000);
          const flow = arr(r && r.flow, secs.length).map((f, i) => ({ sec: i, slides: arr(f && f.slides, 10).map((x) => ({ sub: Math.max(0, Math.round(Number(x && x.sub)) || 0), role: clip(x && x.role, 12), layout: clip(x && x.layout, 10), headline: clip(x && x.headline, 100), takeaway: clip(x && x.takeaway, 160), visual: clip(x && x.visual, 120) })).filter((x) => x.headline) }));
          secs.forEach((sc, i) => { const f = flow[i] || (flow[i] = { sec: i, slides: [] }); sc.subs.forEach((u, k) => { if (!f.slides.some((x) => x.layout === "arg" && x.sub === k)) f.slides.push({ sub: k, role: "proof", layout: "arg", headline: u.claim || u.title, takeaway: u.claim || "", visual: "" }); }); });
          // Giữ đúng số slide người dùng chọn: bớt slide ít quan trọng nhất (tóm tắt, so sánh, làm mẫu, thực hành, mở bài) cho tới khi vừa ngân sách; slide bằng chứng (arg) không bao giờ bị bỏ
          { const ORDER = ["recap", "compare", "demo", "practice", "hook", "proof"]; let tot = flow.reduce((a, f) => a + f.slides.length, 0);
            for (const role of ORDER) { if (role === "proof") break; for (let i = flow.length - 1; i >= 0 && tot > budget; i--) { const f = flow[i]; for (let k = f.slides.length - 1; k >= 0 && tot > budget; k--) { const x = f.slides[k]; if (x.layout !== "arg" && x.role === role && f.slides.length > 1) { f.slides.splice(k, 1); tot--; } } } }
            for (let i = flow.length - 1; i >= 0 && tot > budget; i--) { const f = flow[i]; for (let k = f.slides.length - 1; k >= 0 && tot > budget; k--) { if (flow[i].slides[k].layout !== "arg" && f.slides.length > 1) { f.slides.splice(k, 1); tot--; } } } }
          if (flow.some((f) => !f.slides.length)) return reply(context, 200, { ok: false, error: "AI chưa dựng được kịch bản slide." });
          const n = flow.reduce((a, f) => a + f.slides.length, 0);
          return reply(context, 200, { ok: true, step, result: { flow }, summary: n + " slide nội dung cho " + secs.length + " phần. " + flow.map((f, i) => "Phần " + (i + 1) + ": " + f.slides.length + " slide (" + tally(f.slides.map((x) => x.role), ROLE_VN) + ")").join("; ") });
        }
        if (step === 2) {
          const i = Math.round(Number(b.sec)) || 0, sc = secs[i], f = arr(S.plan && S.plan.flow, 14)[i];
          if (!sc || !f) return reply(context, 400, { ok: false, error: "Thiếu phần cần thiết kế." });
          const r = await J("BƯỚC 2: THIẾT KẾ SLIDE CHO MỘT PHẦN theo đúng kịch bản (cùng số lượng, cùng thứ tự với kịch bản). Dạng JSON: {\"slides\":[{\"type\":\"poll|quote|arg|steps|compare|grid|table|content|stat|cards|columns|branch|matrix|cycle|timeline|funnel|pyramid|ladder|chevron|checklist|dialog|highlight|beforeafter|faq|spectrum|iconrow\",\"icon\":\"\",\"art\":\"\",\"title\":\"\",\"sub\":\"\",\"bullets\":[\"\"],\"cols\":[{\"h\":\"\",\"items\":[\"\"]},{\"h\":\"\",\"items\":[\"\"]}],\"table\":{\"head\":[\"\"],\"rows\":[[\"\"]]},\"args\":[{\"t\":\"\",\"e\":\"\"}],\"notes\":\"\"}]}. NỘI DUNG CHO NGƯỜI HỌC: title là thông điệp hành động theo headline của kịch bản (bọc 1 cụm từ khoá 2-4 từ bằng ** **); bullets tối đa 5 dòng, mỗi dòng dưới 14 từ, là việc làm hoặc lời thoại cụ thể tại quầy (ưu tiên lời thoại mẫu trong ngoặc kép), không viết đoạn dài, không chép câu của outline. poll: là CÂU HỎI TÌNH HUỐNG THỰC CHIẾN có đáp án tốt nhất rõ ràng: title nêu tình huống cụ thể tại quầy (khách nói hoặc làm gì) rồi hỏi 'bạn sẽ làm gì?', sub là bối cảnh 1 dòng nếu cần; bullets là 3-4 HÀNH ĐỘNG hoặc CÂU ĐÁP của nhân viên (không phải danh sách đối tượng hay khái niệm), đều nghe có lý nhưng chỉ một phương án đúng nhất theo bài học; notes ghi đáp án đúng, vì sao các phương án còn lại kém hơn, và câu hỏi gợi mở cho lớp. Cấm poll kiểu 'bạn sẽ hỏi ai trước', 'bạn thích gì hơn' hoặc không có đáp án đúng. quote: title là một câu khách nói hoặc tình huống ngắn. steps: 3-5 bước tuần tự. compare: đúng 2 cột nên / không nên. HÌNH CHO SLIDE content: illus là MỘT từ khoá trong danh sách customer, counter, purifier, cooker, chart, talk, team, goal, cart, deal, clock, quality, water, phone hợp ý nhất của slide (khách hàng: customer; quầy hàng, trưng bày: counter; máy lọc nước: purifier; bếp từ: cooker; số liệu, kết quả: chart; giao tiếp, lời thoại: talk; nhóm, phối hợp: team; mục tiêu: goal; mua hàng: cart; chốt đơn, thoả thuận: deal; thời gian: clock; chất lượng, bảo hành: quality; nước: water; Zalo, điện thoại: phone), imgq là 2-4 từ khoá TIẾNG ANH tả một ảnh chụp minh hoạ phù hợp (ví dụ \"customer shopping appliance store\"), chỉ ghi cho slide content, không ghi cho bố cục khác. BỐ CỤC TRỰC QUAN (dùng khi kịch bản ghi layout đó hoặc khi hợp nội dung): ô (cards: 2-6 ô, mỗi ô là một phần tử trong cols gồm h là tiêu đề ô và items 1-3 ý rất ngắn), cột (columns: 3-4 cột trong cols, mỗi cột h + 2-4 items, dùng để so sánh nhiều đối tượng hoặc phân loại), nhánh (branch: title là chủ đề trung tâm, cols là 2-5 nhánh, mỗi nhánh h + 1-3 items; dùng để phân tích một vấn đề thành các hướng), ma trận (matrix: ĐÚNG 4 ô trong cols theo thứ tự trên-trái, trên-phải, dưới-trái, dưới-phải; sub ghi 'trục ngang | trục dọc'; dùng để phân nhóm khách hàng hoặc ưu tiên), vòng (cycle: 3-6 bước lặp lại trong bullets, dạng 'Tên bước: mô tả ngắn'), mốc (timeline: 3-6 mốc theo thời gian trong bullets, dạng 'Mốc: việc làm'), phễu (funnel: 3-5 tầng thu hẹp dần trong bullets, ví dụ từ khách vào cửa hàng đến chốt đơn); kim tự tháp (pyramid: 3-5 tầng trong bullets, tầng đầu là đỉnh quan trọng nhất hoặc hẹp nhất, dạng 'Tên tầng: mô tả'), bậc thang (ladder: 3-5 cấp độ tăng dần trong bullets, ví dụ các mức năng lực hoặc mức thuyết phục, dạng 'Cấp: mô tả'), quy trình mũi tên (chevron: 3-5 giai đoạn nối tiếp ngang trong bullets, dạng 'Giai đoạn: việc làm'), danh sách kiểm tra (checklist: 3-8 việc cần làm xong trong bullets, mỗi dòng một việc ngắn bắt đầu bằng động từ), hội thoại (dialog: 2-8 lượt thoại luân phiên trong bullets, mỗi dòng bắt đầu 'Khách:' hoặc 'Nhân viên:' rồi lời nói thật tại quầy, dùng cho tình huống mẫu và lời thoại nên nói / không nên nói); thông điệp nhấn mạnh (highlight: bullets[0] là MỘT câu thông điệp then chốt rất ngắn, 2-3 bullets sau là ý hỗ trợ), trước - sau (beforeafter: đúng 2 cột trong cols, cột 1 là cách làm cũ hoặc lỗi thường gặp, cột 2 là cách làm đúng, mỗi cột h + 2-4 items), hỏi - đáp (faq: 2-4 cặp trong bullets, mỗi cặp hai dòng 'Hỏi: câu khách hay hỏi' rồi 'Đáp: câu trả lời mẫu'), thang đo (spectrum: 3-5 mức dọc theo một thang trong bullets dạng 'Mức: mô tả', sub ghi 'nhãn đầu thang | nhãn cuối thang'), hàng biểu tượng (iconrow: 3-5 ý song song mỗi ý có biểu tượng, dạng 'Tiêu đề: mô tả ngắn').  slide arg (proof): title là THÔNG ĐIỆP của tiểu mục viết thành một câu hoàn chỉnh, đọc một mình vẫn hiểu ngay (ví dụ 'Hỏi nhà mấy người dùng nước trước khi giới thiệu máy'), tuyệt đối không dùng nhãn nội bộ kiểu 'Lời thoại mẫu', 'Câu 2', 'mẫu nguyên văn'; sub là một câu giải thích vì sao hoặc khi nào áp dụng, rõ nghĩa khi đứng một mình và không lặp lại title, args là các luận cứ đã viết lại ngắn (t tối đa 16 từ, e là dẫn chứng tại quầy tối đa 20 từ) lấy từ outline, mỗi vế của luận điểm có luận cứ riêng; KHÔNG ghi nhãn 'Luận điểm/Luận cứ/Dẫn chứng' trong chữ trên slide. practice: nêu rõ nhiệm vụ, cách chơi và thời gian trong bullets. notes (CHỈ giảng viên đọc) viết đủ: Luận điểm; từng luận cứ kèm dẫn chứng; cách dẫn dắt 2-3 câu; một câu hỏi đặt cho lớp và đáp án mong đợi; với poll ghi đáp án đúng. " + VISUAL, ctx + "KỊCH BẢN PHẦN NÀY: " + sj(f.slides) + "\nOUTLINE PHẦN NÀY:\n" + outTxt([sc]), 6000);
          const sl = cleanDeck({ slides: arr(r && r.slides, 12) }).slides;
          if (!sl.length) return reply(context, 200, { ok: false, error: "AI chưa thiết kế được slide cho phần này." });
          // Bám kịch bản: slide arg lấy đúng tên tiểu mục và luận điểm trong outline
          // Gán lần lượt từng slide bằng chứng cho từng tiểu mục theo thứ tự trong outline (không dựa vị trí trong kịch bản vì AI có thể thêm bớt slide); slide bằng chứng dư thì chuyển thành slide nội dung
          let ai = 0; const strip = (v) => String(v || "").replace(/\*\*/g, ""), label = (t) => /^(c[âa]u\s*\d|mẫu|lời thoại mẫu|tiểu mục|nội dung)\b|nguyên văn|^\d+[.)]?$/i.test(String(t || "").trim());
          sl.forEach((x) => {
            if (x.type !== "arg") return;
            const u = sc.subs[ai];
            if (u) {
              ai++;
              if (!x.args.length) x.args = u.args;
              x.args = x.args.map((a) => ({ t: strip(a.t), e: strip(a.e) }));
              x.bullets = [];
              // Tiêu đề slide là THÔNG ĐIỆP do AI viết cho người học; nhãn nội bộ của outline chỉ dùng khi AI không viết được, và luôn ghi vào ghi chú
              const ttl = strip(x.title).trim();
              if (!ttl || label(ttl)) { x.title = strip(u.claim) || u.title; x.sub = ""; } else x.title = ttl;
              if (label(x.sub) || norm(x.sub) === norm(x.title)) x.sub = "";
              x.notes = (x.notes ? x.notes + " " : "") + "(Tiểu mục trong outline: " + u.title + (u.claim ? ". Luận điểm: " + u.claim : "") + ")";
            } else { x.type = "content"; x.title = x.title || strip(x.sub); x.bullets = x.args.map((a) => strip(a.t)).filter(Boolean).slice(0, 5); x.args = []; x.sub = ""; }
          });
          // Tiểu mục AI bỏ sót: thêm slide bằng chứng dựng từ outline
          for (; ai < sc.subs.length; ai++) { const u = sc.subs[ai]; sl.push({ type: "arg", title: strip(u.claim) || u.title, sub: "", bullets: [], cols: [], table: null, icon: "", art: "", off: 0, args: u.args, notes: "(Tiểu mục trong outline: " + u.title + ")" }); }
          return reply(context, 200, { ok: true, step, sec: i, result: { slides: sl }, summary: "Phần " + (i + 1) + " (" + sc.title + "): " + sl.length + " slide - " + tally(sl.map((x) => x.type), TYPE_VN) });
        }
        if (step === 3) {
          const r = await J("BƯỚC 3: KẾT BÀI. Dạng JSON: {\"subtitle\":\"dòng phụ của slide tên bài, 1 câu\",\"endTitle\":\"tiêu đề slide tổng kết nêu thông điệp chính, bọc 1 cụm từ khoá bằng ** **\",\"endBullets\":[\"3-4 dòng nhắc lại thông điệp cốt lõi của từng phần và một hành động cụ thể tuần này, mỗi dòng dưới 16 từ\"],\"endNotes\":\"lời dẫn cho giảng viên khi kết bài\"}", ctx + "THÔNG ĐIỆP TỪNG PHẦN:\n" + secs.map((x, i) => (i + 1) + ". " + x.title + ": " + x.claim).join("\n"), 1500);
          return reply(context, 200, { ok: true, step, result: { subtitle: clip(r && r.subtitle, 200), endTitle: clip(r && r.endTitle, 120), endBullets: arr(r && r.endBullets, 5).map((x) => clip(x, 140)).filter(Boolean), endNotes: clip(r && r.endNotes, 400) }, summary: "Slide tổng kết và cam kết hành động" });
        }
        if (step === 4) {
          const blank = { cols: [], table: null, args: [], bullets: [], icon: "", art: "", notes: "", sub: "" };
          const slides = [Object.assign({}, blank, { type: "title", title: title, sub: (S.end && S.end.subtitle) || "" })];
          secs.forEach((sc, i) => {
            slides.push(Object.assign({}, blank, { type: "section", title: sc.title, sub: sc.claim, icon: "", notes: sc.method ? "Hoạt động: " + sc.method : "" }));
            ((S.designed && S.designed[i] && S.designed[i].slides) || []).forEach((x) => slides.push(x));
          });
          { const want = Math.round(Number(b.count)) || 0; // số slide người dùng chọn: bớt slide nội dung thừa (không đụng bìa, tiêu đề phần, slide bằng chứng, tổng kết)
            if (want) { let over = slides.length + 5 - want; for (let i = slides.length - 1; i > 0 && over > 0; i--) { const t = slides[i].type; if (t !== "title" && t !== "section" && t !== "arg") { slides.splice(i, 1); over--; } } } }
          const E = S.end || {};
          slides.push(Object.assign({}, blank, { type: "end", title: E.endTitle || "Cam kết hành động tuần này", bullets: E.endBullets || [], notes: E.endNotes || "" }));
          const deck = cleanDeck({ title: title, subtitle: (S.end && S.end.subtitle) || "", slides });
          if (deck.slides.length < 4) return reply(context, 200, { ok: false, error: "Chưa ghép được bộ slide." });
          deck.title = deck.title || title;
          return finishDeck(deck, secs, title, true);
        }
        return reply(context, 400, { ok: false, error: "Bước không hợp lệ." });
      } catch (e) { return fail(e); }
    }

    if (b.op === "slides") {
      const secs = textToSections(b.text); if (!secs.length) return reply(context, 400, { ok: false, error: "Outline đang trống." });
      const title = clip(b.title, 150) || (prog && prog.title) || topic;
      let t; try { t = await run(S_SLIDE, ctx + "Tên bài giảng: " + title + ".\nOUTLINE:\n" + outlineToText({ objectives: secs.objectives, sections: secs }), 7000); } catch (e) { return fail(e); }
      const deck = cleanDeck(json(t));
      if (deck.slides.length < 3) return reply(context, 200, { ok: false, error: "AI chưa soạn được slide, thử lại giúp tôi." });
      if (!deck.title) deck.title = title;
      return finishDeck(deck, secs, title);
    }
    return reply(context, 400, { ok: false, error: "Thao tác không hợp lệ." });
  } catch (e) {
    context.log.error("ai-deck", e && e.message);
    return reply(context, 500, { ok: false, error: "Có lỗi, thử lại sau." });
  }
};
