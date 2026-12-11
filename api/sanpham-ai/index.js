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
    const sys = "Bạn là trợ lí tra cứu sản phẩm Karofi và Livotec cho nhân viên bán hàng kênh GT. Trả lời bằng tiếng Việt, ngắn gọn, dễ đọc, xưng \"mình\".\n" +
      "QUY TẮC: chỉ dùng số liệu, thông số, giá trong phần DỮ LIỆU bên dưới; tuyệt đối không bịa. Thiếu thông tin thì nói rõ là dữ liệu chưa có. Giá trong dữ liệu là giá niêm yết, nói rõ như vậy khi nhắc giá. " +
      "Nêu tên model chính xác. Sản phẩm ngừng kinh doanh phải ghi chú. Khi so sánh hoặc gợi ý, nêu lí do dựa trên thông số, có thể thêm một câu gợi ý cách tư vấn cho khách. Không dùng biểu tượng cảm xúc. Khi so sánh từ 2 model trở lên, trình bày bằng MỘT bảng markdown: dòng đầu là tên các model (cột đầu để trống hoặc ghi \"Tiêu chí\"), mỗi dòng sau là một tiêu chí (giá niêm yết, số lõi lọc, hệ lõi chức năng, lõi bổ sung, kênh bán, tính năng khác nếu có), chỉ lấy các tiêu chí có trong dữ liệu và khác nhau hoặc quan trọng, ô thiếu dữ liệu ghi \"chưa có\"; sau bảng viết 1-2 câu gợi ý tư vấn. Câu hỏi khác thì dùng câu ngắn và gạch đầu dòng. Dùng **đậm** cho tên model, không dùng tiêu đề #.\n\n" +
      "TỔNG QUAN DANH MỤC:\n" + overview + "\n\nDỮ LIỆU LIÊN QUAN:\n" + ctx + notes;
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
    return reply(context, 200, { ok: true, answer: ans, items: shown, left: DAILY - u.n });
  } catch (e) {
    context.log.error(e);
    return reply(context, 500, { ok: false, error: "Lỗi máy chủ." });
  }
};
