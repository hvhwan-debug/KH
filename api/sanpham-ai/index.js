// Trợ lí AI tra cứu sản phẩm cho nhân viên (cần phiên xác thực khuôn mặt, cùng cookie với trang Học liệu).
// Chỉ trả lời dựa trên dữ liệu sản phẩm đã đăng; không bịa số liệu. Tìm các sản phẩm liên quan trước rồi mới gửi cho AI.
const { reply, guardConfigured, requireAjax } = require("../_lib/http");
const PR = require("../_lib/products");
const CK = require("../_lib/candcookie");
const store = require("../_lib/store");
const llm = require("../_lib/llm");
const CE = require("../_lib/certs");

const DAILY = 40;
const STOP = new Set("la va cua cho co khong nao gi the nhu nay kia mot cac nhung de voi o tai tu den san pham may hay khac nhau so sanh tim goi y can muon hoi biet ve".split(" "));
const vnDay = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);

function words(s) { return PR.noTone(String(s || "")).toLowerCase().split(/[^a-z0-9.+\-]+/).filter((w) => w.length > 1); }

function search(cats, q, hist) {
  const text = [q].concat((hist || []).filter((h) => h.role === "user").slice(-2).map((h) => h.content)).join(" ");
  const ws = Array.from(new Set(words(text).filter((w) => !STOP.has(w))));
  const qn = PR.noTone(q).toLowerCase();
  const rows = [];
  cats.forEach((c) => c.items.forEach((x) => rows.push({ c, x, head: PR.noTone(x.model + " " + x.name).toLowerCase(), body: PR.noTone(x.fields.map((f) => f.k + " " + f.v).join(" ")).toLowerCase() })));
  // Từ càng hiếm càng quan trọng (idf), để "nước", "nóng" không lấn át tên ngành hàng hay model.
  const idf = {};
  ws.forEach((w) => { const df = rows.filter((r) => r.head.includes(w) || r.body.includes(w)).length; idf[w] = df ? Math.log(1 + rows.length / df) : 0; });
  const catHit = {};
  cats.forEach((c) => { const n = PR.noTone(c.name).toLowerCase().replace(/^may /, ""); if (n.length > 3 && qn.includes(n)) catHit[c.id] = 1; });
  const scored = [];
  rows.forEach((r) => {
    let sc = 0;
    ws.forEach((w) => { if (r.head.includes(w)) sc += 4 * idf[w]; if (r.body.includes(w)) sc += idf[w]; });
    if (r.x.model && qn.includes(PR.noTone(r.x.model).toLowerCase())) sc += 40;
    if (catHit[r.c.id]) sc += 12;
    if (!r.x.active) sc -= 2;
    if (sc > 3) scored.push({ sc, c: r.c, x: r.x });
  });
  scored.sort((a, b) => b.sc - a.sc);
  return scored.slice(0, 8);
}


// ---- Đối thủ cùng phân khúc giá (dữ liệu từ Điện Máy XANH, xem api/_lib/competitors.json) ----
let COMP = null; try { COMP = require("../_lib/competitors.json"); } catch (e) { COMP = null; }
// Khoảng giá (đ, giá niêm yết/gạch ngang trên ĐMX) ứng với cột "Phân khúc" của Karofi. Chỉnh tại đây nếu Đào tạo Kinh doanh quy ước khác.
const SEG_BANDS = { "pho thong": [0, 7e6], "trung cap": [7e6, 12e6], "trung cao": [7e6, 16e6], "cao cap": [12e6, 1e9] };
const COMP_Q = /doi thu|canh tranh|so voi|kangaroo|hoa phat|mutosi|sunhouse|hang khac|thuong hieu khac|khach.{0,20}(so sanh|hoi)/;
const compBrands = (qn) => ["kangaroo", "hoa phat", "mutosi", "sunhouse"].filter((b) => qn.includes(b));
const fieldOf = (x, key) => { const f = (x.fields || []).find((y) => PR.noTone(y.k).toLowerCase() === key); return f ? String(f.v || "") : ""; };
const vnd = (n) => n ? Math.round(n / 1000).toLocaleString("vi-VN").replace(/,/g, ".") + ".000đ" : "chưa có";

function pickCompetitors(hits, q) {
  if (!COMP || !Array.isArray(COMP.items) || !COMP.items.length) return { list: [], head: "" };
  const qn = PR.noTone(q).toLowerCase();
  const brands = compBrands(qn);
  if (!COMP_Q.test(qn)) return { list: [], head: "" };
  const kar = hits.slice(0, 3).filter((h) => /karofi/i.test(h.c.name) && /nuoc/.test(PR.noTone(h.c.name).toLowerCase())).slice(0, 2);
  let pool = COMP.items.filter((c) => c.cat === "may-loc-nuoc" && (!brands.length || brands.includes(PR.noTone(c.brand).toLowerCase())));
  let list = [], head = "";
  if (kar.length) {
    const seen = new Set();
    kar.forEach((h) => {
      const seg = PR.noTone(fieldOf(h.x, "phan khuc")).toLowerCase().trim();
      const band = SEG_BANDS[seg] || null;
      const hot = /nong/.test(PR.noTone(fieldOf(h.x, "dong san pham")).toLowerCase()) || !!fieldOf(h.x, "nong");
      const mid = band ? (band[0] + Math.min(band[1], 20e6)) / 2 : 0;
      const lp = (c) => c.listPrice || c.price;
      let c1 = pool.filter((c) => !band || (lp(c) >= band[0] && lp(c) < band[1]));
      c1.sort((a, b) => {
        const ha = /nong/.test(PR.noTone(a.type).toLowerCase()) === hot ? 0 : 1, hb = /nong/.test(PR.noTone(b.type).toLowerCase()) === hot ? 0 : 1;
        if (ha !== hb) return ha - hb;
        return Math.abs(lp(a) - mid) - Math.abs(lp(b) - mid);
      });
      const per = {}; let n = 0;
      c1.forEach((c) => { if (n >= 6 || seen.has(c.model)) return; per[c.brand] = (per[c.brand] || 0) + 1; if (per[c.brand] > 2) return; seen.add(c.model); list.push(c); n++; });
      head += "- " + h.x.model + ": phân khúc Karofi \"" + (fieldOf(h.x, "phan khuc") || "chưa có dữ liệu") + "\"" + (band ? ", đối thủ được chọn có giá niêm yết ĐMX từ " + vnd(band[0]) + " đến " + (band[1] > 5e8 ? "trở lên" : vnd(band[1])) : "") + (hot ? ", ưu tiên máy nóng nguội lạnh" : ", ưu tiên máy không nóng lạnh") + "\n";
    });
  } else if (brands.length && !hits.slice(0, 3).some((h) => OTHER_CAT[h.c.id])) {
    list = pool.slice().sort((a, b) => (a.listPrice || a.price) - (b.listPrice || b.price)).slice(0, 10);
    head = "- Khách/nhân viên hỏi riêng hãng " + brands.join(", ") + "\n";
  }
  return { list: list.slice(0, 8), head };
}


// Bếp từ, nồi cơm, bình nước nóng của Livotec: chọn đối thủ cùng loại (và cùng dung tích) có giá gần nhất.
const OTHER_CAT = { "bep-tu-don": "bep-tu", "bep-tu-doi": "bep-tu", "noi-com-dien": "noi-com-dien", "binh-nuoc-nong": "binh-nuoc-nong" };
function pickOther(hits, q) {
  if (!COMP || !Array.isArray(COMP.items)) return { list: [], head: "" };
  const qn = PR.noTone(q).toLowerCase();
  if (!COMP_Q.test(qn)) return { list: [], head: "" };
  const brands = compBrands(qn);
  const own = hits.slice(0, 3).filter((h) => OTHER_CAT[h.c.id]).slice(0, 2);
  const list = [], seen = new Set(); let head = "";
  own.forEach((h) => {
    const cc = OTHER_CAT[h.c.id];
    const pv = (h.x.price && h.x.price[0] && String(h.x.price[0].value).replace(/\D/g, "")) || "";
    const lp = pv ? Number(pv) : 0;
    const capN = (String(fieldOf(h.x, "dung tich")).match(/(\d+(?:[.,]\d+)?)\s*l/i) || [])[1];
    const cap = capN ? capN.replace(",", ".") : "";
    let pool = COMP.items.filter((c) => c.cat === cc && (!brands.length || brands.includes(PR.noTone(c.brand).toLowerCase())));
    if (cc === "bep-tu") { const dbl = h.c.id === "bep-tu-doi"; pool = pool.filter((c) => /doi/.test(PR.noTone(c.type).toLowerCase()) === dbl); }
    if ((cc === "binh-nuoc-nong" || cc === "noi-com-dien") && cap) { const same = pool.filter((c) => parseFloat(c.capacity) === parseFloat(cap)); if (same.length) pool = same; }
    pool.sort((a, b) => Math.abs((a.listPrice || a.price) - lp) - Math.abs((b.listPrice || b.price) - lp));
    const per = {}; let n = 0;
    pool.forEach((c) => { if (n >= 5 || seen.has(c.url)) return; per[c.brand] = (per[c.brand] || 0) + 1; if (per[c.brand] > 3) return; seen.add(c.url); list.push(c); n++; });
    head += "- " + h.x.model + (lp ? ": giá niêm yết trong dữ liệu " + vnd(lp) : "") + (cap ? ", dung tích " + cap + " lít" : "") + ", đối thủ chọn cùng loại và gần giá nhất\n";
  });
  return { list, head };
}

function compCard(c) {
  if (c.cat !== "may-loc-nuoc") return "[" + c.brand + "] " + c.model + " (" + c.type + (c.capacity ? ", " + c.capacity : "") + ")\n  Giá bán lẻ ĐMX: " + vnd(c.price) + (c.listPrice ? "; giá niêm yết/gạch trên ĐMX: " + vnd(c.listPrice) : "") + "\n  Thông số: " + c.specs + "\n  Bảo hành: " + c.warranty + "\n  Nguồn: " + c.url;
  return compCard0(c);
}
function compCard0(c) {
  return "[" + c.brand + "] " + c.model + " (" + c.type + ", " + c.install + (c.cores ? ", " + c.cores + " lõi" : "") + ")\n  Giá bán lẻ ĐMX: " + vnd(c.price) + (c.listPrice ? "; giá niêm yết/gạch trên ĐMX: " + vnd(c.listPrice) : "") +
    (c.tank ? "\n  Bình chứa: " + c.tank : "") + (c.flow ? "\n  Công suất lọc: " + c.flow : "") + (c.ro ? "\n  Màng RO: " + c.ro : "") + (c.coreList ? "\n  Các lõi lọc: " + c.coreList.join("; ") : "") + (c.warranty ? "\n  Bảo hành: " + c.warranty : "") + "\n  Nguồn: " + c.url;
}

function card(c, x) {
  const lines = ["[" + PR.catLabel(c.name, x).label + "] " + x.model + (x.active ? "" : " (ngừng kinh doanh)") + " — " + x.name];
  (x.price || []).forEach((p) => lines.push("  " + p.label + ": " + p.value));
  const cr = CE.forItem(x); if (cr.length) lines.push("  Chứng nhận: " + cr.map((c) => c.title + (c.kind === "ptn" ? "" : "")).join("; ") + " (nhân viên xem file trong chi tiết sản phẩm)");
  x.fields.forEach((f) => lines.push("  " + f.k + ": " + String(f.v).slice(0, 220)));
  return lines.join("\n");
}

module.exports = async function (context, req) {
  try {
    if (guardConfigured(context)) return;
    if (req.method !== "POST") return reply(context, 405, { ok: false, error: "Phương thức không hợp lệ." });
    if (!requireAjax(context, req)) return;
    const s = await require("../_lib/sharelink").session(req);
    if (!s) return reply(context, 401, { ok: false, error: "Vui lòng xác thực khuôn mặt để dùng trợ lí." });
    const b = req.body || {};
    const q = String(b.q || "").trim().slice(0, 500);
    if (q) require("../_lib/activity").write(req, { page: "sanpham", action: "ai", detail: q }); // nhật ký thao tác: câu hỏi gửi trợ lí
    if (q.length < 2) return reply(context, 400, { ok: false, error: "Hãy nhập câu hỏi." });
    const hist = (Array.isArray(b.history) ? b.history : []).slice(-6).map((h) => ({ role: h.role === "assistant" ? "assistant" : "user", content: String(h.content || "").slice(0, 1200) }));

    const key = "sp-ai/" + vnDay() + "/" + (s.code || s.name || "x") + ".json";
    const u = (await store.get(key)) || { n: 0 };
    if (u.n >= DAILY) return reply(context, 429, { ok: false, error: "Hôm nay bạn đã hỏi đủ " + DAILY + " câu. Mai hỏi tiếp nhé." });

    const d = await PR.load();
    const cats = d.categories || [];
    if (!cats.length) return reply(context, 200, { ok: true, answer: "Dữ liệu sản phẩm chưa được đăng. Vui lòng liên hệ Đào tạo Kinh doanh.", items: [] });
    const hits = search(cats, q, hist);
    const overview = cats.map((c) => c.name + ": " + c.items.filter((x) => x.active).length + " sản phẩm đang kinh doanh" + (c.dataDate ? " (dữ liệu ngày " + c.dataDate + ")" : "")).join("\n");
    const ctx = hits.length ? hits.map((h) => card(h.c, h.x)).join("\n\n") : "(Không tìm thấy sản phẩm khớp với câu hỏi.)";
    const noteCats = Array.from(new Set(hits.map((h) => h.c.id))).map((id) => cats.find((c) => c.id === id)).filter((c) => c && (c.notes || []).length);
    const notes = noteCats.length ? "\n\nGHI CHÚ GIẢI THÍCH CÔNG NGHỆ:\n" + noteCats.map((c) => "[" + c.name + "]\n" + c.notes.join("\n")).join("\n") : "";
    const c1 = pickCompetitors(hits, q), c2 = pickOther(hits, q);
    const comp = { list: c1.list.concat(c2.list), head: c1.head + c2.head };
    const compCtx = comp.list.length ? "\n\nDỮ LIỆU ĐỐI THỦ CÙNG PHÂN KHÚC GIÁ (lấy từ Điện Máy XANH ngày " + COMP.date + "; giá là giá bán lẻ có khuyến mãi tại khu vực TP.HCM, thay đổi theo thời điểm; \"giá niêm yết/gạch\" là giá gạch ngang hiển thị trên trang bán hàng, không phải bảng giá chính thức của hãng):\n" + comp.head + "\n" + comp.list.map(compCard).join("\n\n") : "";
    const compRule = comp.list.length ? " PHẦN ĐỐI THỦ: ưu tiên phân tích các đối thủ cùng phân khúc giá trong DỮ LIỆU ĐỐI THỦ. Khi nói về số lõi của đối thủ, hãy liệt kê đúng các lõi trong mục Các lõi lọc của dữ liệu (không tự bịa lõi), và chỉ nói rõ lõi nào là lõi thô, màng RO hay lõi chức năng. Giá Livotec trong dữ liệu là giá niêm yết còn giá đối thủ là giá bán lẻ đã khuyến mãi nên thường thấp hơn: không kết luận sản phẩm nào đắt hay rẻ hơn chỉ từ hai loại giá này, hãy nói rõ lưu ý đó. Chỉ dùng số liệu có trong phần đó, không thêm thông số, giá hay đánh giá chất lượng từ trí nhớ; thiếu thì ghi \"chưa có dữ liệu\". Khi nêu giá đối thủ phải ghi rõ là giá bán lẻ trên Điện Máy XANH (ngày " + COMP.date + ") hoặc giá gạch ngang trên ĐMX, không gọi là giá niêm yết của hãng. Dữ liệu Karofi/Livotec không có giá thì không so sánh giá, chỉ nói khoảng giá đối thủ được chọn theo phân khúc. So sánh công bằng: nêu điểm Karofi hơn, điểm đối thủ hơn, rồi gợi ý một câu để nhân viên tư vấn khách. Không bình luận xấu về đối thủ." : "";
    const sys = "Bạn là trợ lí tra cứu sản phẩm Karofi và Livotec cho nhân viên bán hàng kênh GT. Trả lời bằng tiếng Việt, ngắn gọn, dễ đọc, xưng \"mình\".\n" +
      "QUY TẮC: chỉ dùng số liệu, thông số, giá trong phần DỮ LIỆU bên dưới; tuyệt đối không bịa. Thiếu thông tin thì nói rõ là dữ liệu chưa có. Giá trong dữ liệu là giá niêm yết, nói rõ như vậy khi nhắc giá. " +
      "Nêu tên model chính xác. Sản phẩm ngừng kinh doanh phải ghi chú. Khi so sánh hoặc gợi ý, nêu lí do dựa trên thông số, có thể thêm một câu gợi ý cách tư vấn cho khách. Không dùng biểu tượng cảm xúc. Khi so sánh từ 2 model trở lên, trình bày bằng MỘT bảng markdown: dòng đầu là tên các model (cột đầu để trống hoặc ghi \"Tiêu chí\"), mỗi dòng sau là một tiêu chí (giá niêm yết, số lõi lọc, hệ lõi chức năng, lõi bổ sung, kênh bán, tính năng khác nếu có), chỉ lấy các tiêu chí có trong dữ liệu và khác nhau hoặc quan trọng, ô thiếu dữ liệu ghi \"chưa có\"; sau bảng viết 1-2 câu gợi ý tư vấn. Câu hỏi khác thì dùng câu ngắn và gạch đầu dòng. Dùng **đậm** cho tên model, không dùng tiêu đề #.\n\n" +
      compRule + "\nTỔNG QUAN DANH MỤC:\n" + overview + "\n\nDỮ LIỆU LIÊN QUAN:\n" + ctx + notes + compCtx;
    let answer;
    try {
      answer = await llm.chat([{ role: "system", content: sys }].concat(hist, [{ role: "user", content: q }]), { temperature: 0.3, max_tokens: 1000, timeoutMs: 25000 });
    } catch (e) {
      context.log.warn("sanpham-ai " + (e && e.message));
      return reply(context, 503, { ok: false, error: "Trợ lí đang bận, thử lại sau ít giây." });
    }
    u.n++; await store.put(key, u);
    const ans = String(answer || "").trim();
    const shown = hits.filter((h) => ans.toLowerCase().includes(String(h.x.model || "~").toLowerCase())).slice(0, 4).map((h) => ({ id: h.x.id, model: h.x.model }));
    const srcs = comp.list.filter((c) => ans.toLowerCase().includes(String(c.model).toLowerCase())).slice(0, 8).map((c) => ({ label: c.brand + " " + c.model, url: c.url, date: COMP.date }));
    return reply(context, 200, { ok: true, answer: ans, items: shown, sources: srcs, left: DAILY - u.n });
  } catch (e) {
    context.log.error(e);
    return reply(context, 500, { ok: false, error: "Lỗi máy chủ." });
  }
};
