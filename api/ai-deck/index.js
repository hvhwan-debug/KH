// AI soạn outline và slide bài giảng cho quản trị viên. Ba bước, bước nào cũng để admin xem/sửa trước khi lưu:
//   op=outline  -> AI đề xuất outline (chưa lưu)    op=slides -> AI viết slide từ outline đã chỉnh (chưa lưu)    op=save -> lưu bộ slide
// GET ?id=...  -> người dùng đã đăng nhập xem slide (trang /kiemtra/slides.html). Lưu tại kt/deck/<id>.json.
const { reply, guardConfigured, requireAjax, requireUserActive } = require("../_lib/http");
const { isAdmin } = require("../_lib/config");
const programs = require("../_lib/programs");
const store = require("../_lib/store");
const llm = require("../_lib/llm");

const clip = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, n);
const key = (id) => "kt/deck/" + id + ".json";
const okId = (id) => /^[A-Za-z0-9_-]{3,40}$/.test(String(id || ""));
const json = (text) => { try { const m = /\{[\s\S]*\}/.exec(text); return m && JSON.parse(m[0]); } catch (e) { return null; } };

// Outline <-> văn bản để admin sửa: "# Phần (N phút)" và "- ý chính"
function outlineToText(o) { return (o.sections || []).map((s) => "# " + s.title + (s.minutes ? " (" + s.minutes + " phút)" : "") + "\n" + (s.points || []).map((p) => "- " + p).join("\n")).join("\n\n"); }
function textToSections(t) {
  const out = []; let cur = null;
  String(t || "").split(/\r?\n/).forEach((ln) => {
    ln = ln.trim(); if (!ln) return;
    if (/^#+\s*/.test(ln)) { const m = /^#+\s*(.*?)(?:\s*\((\d{1,3})\s*phút\))?$/i.exec(ln); cur = { title: clip(m[1], 120), minutes: m[2] ? +m[2] : 0, points: [] }; if (cur.title) out.push(cur); else cur = null; }
    else if (cur) { const p = clip(ln.replace(/^[-*•]\s*/, ""), 200); if (p && cur.points.length < 8) cur.points.push(p); }
  });
  return out.slice(0, 14);
}
function cleanDeck(d) {
  d = d && typeof d === "object" ? d : {};
  const slides = (Array.isArray(d.slides) ? d.slides : []).slice(0, 60).map((s) => {
    s = s || {}; const type = ["title", "section", "content", "quote", "end", "steps", "compare", "stat", "grid"].indexOf(s.type) >= 0 ? s.type : "content";
    const cols = type === "compare" && Array.isArray(s.cols) ? s.cols.slice(0, 2).map((c) => ({ h: clip(c && c.h, 80), items: (Array.isArray(c && c.items) ? c.items : []).map((x) => clip(x, 160)).filter(Boolean).slice(0, 5) })) : [];
    return { type, cols, icon: clip(s.icon, 8), art: ["target", "chat", "rules", "data", "promo", "idea", "focus", "care", "puzzle", "team", "consult", "study", "growth", "steps"].indexOf(s.art) >= 0 ? s.art : "", title: clip(s.title, 140), sub: clip(s.sub, 200), bullets: (Array.isArray(s.bullets) ? s.bullets : []).map((x) => clip(x, 220)).filter(Boolean).slice(0, 7), notes: clip(s.notes, 800) };
  }).filter((s) => s.title || s.bullets.length || s.cols.length);
  return { title: clip(d.title, 150), subtitle: clip(d.subtitle, 200), slides };
}

const S_OUT = "Bạn là chuyên viên thiết kế chương trình đào tạo nội bộ cho doanh nghiệp bán lẻ gia dụng Việt Nam. CHỈ trả về MỘT đối tượng JSON dạng: " +
  '{"title":"tên bài giảng","sections":[{"title":"tên phần","minutes":15,"points":["ý chính ngắn","..."]}],"message":"1 câu tiếng Việt giới thiệu outline"}. ' +
  "Outline 4-7 phần, mở đầu bằng mục tiêu hoặc tình huống thực tế, có phần thực hành/tình huống và phần tổng kết hành động. Mỗi phần 2-5 ý chính, câu ngắn, tiếng Việt tự nhiên. Tổng số phút xấp xỉ thời lượng được cho. Không bịa số liệu, tên người hay chính sách công ty.";
const S_SLIDE = "Bạn viết nội dung slide bài giảng tiếng Việt từ outline cho trước. CHỈ trả về MỘT đối tượng JSON dạng: " +
  '{"title":"tên bài giảng","subtitle":"dòng phụ","slides":[{"type":"title|section|content|quote|end|steps|compare|stat|grid","icon":"1 emoji hợp nội dung","art":"target|chat|rules|data|promo|idea|focus|care|puzzle|team|consult|study|growth|steps","title":"","sub":"","bullets":["..."],"cols":[{"h":"","items":[""]},{"h":"","items":[""]}],"notes":"lời dẫn cho người giảng 1-3 câu"}]}. ' +
  "Slide đầu type=title, slide cuối type=end (tổng kết/hành động tiếp theo). Mỗi phần của outline có 1 slide section (chỉ title) rồi 1-3 slide content. Mỗi slide content tối đa 5 gạch đầu dòng, mỗi dòng dưới 16 từ, không viết cả đoạn dài. Phong cách marketing: tiêu đề ngắn, mạnh, giàu hình ảnh, ít chữ. Trong title của slide title/content/steps/compare/grid/end, bọc 1 cụm từ khoá (2-4 từ) bằng ** ** để làm nổi bật, ví dụ: Xử lý **lời từ chối** hiệu quả. Mỗi slide content phải có art là hình ảnh minh hoạ phù hợp nhất: target (mục tiêu, kết quả, hiệu quả, kế hoạch, kiểm tra), chat (giao tiếp, tư vấn, lắng nghe, xử lý từ chối, chăm sóc khách), rules (quy định, quy trình, tuân thủ, kỷ luật, an toàn, chính sách), data (số liệu, phân tích, tăng trưởng, báo cáo, doanh số), promo (khuyến mãi, truyền thông, quảng bá, sản phẩm, chương trình ưu đãi, thông báo), idea (ý tưởng, tư duy, kiến thức, học tập, sáng tạo, phát triển năng lực), focus (tập trung kết quả cuối, đạt chỉ tiêu), care (chăm sóc khách hàng, hậu mãi, dịch vụ), puzzle (ghép giải pháp, tích hợp, kết nối các phần, hệ thống), team (làm việc nhóm, phối hợp, hợp tác), growth (vươn lên, bứt phá, vượt chỉ tiêu), steps (lộ trình từng bước, cấp độ, nhập môn), study (tài liệu, sổ tay, tự học, ôn tập), consult (tư vấn trực tiếp tại điểm bán, tiếp đón khách, bảo hành); thay đổi art giữa các slide liên tiếp khi nội dung cho phép. Mỗi slide content và section phải có icon là đúng 1 emoji thể hiện ý chính (không lặp liên tục cùng một emoji). Để slide có hình ảnh trực quan, hãy dùng đa dạng bố cục thay vì toàn gạch đầu dòng: steps (quy trình 3-5 bước, mỗi bước 1 ý ngắn trong bullets), compare (so sánh hai cột, dùng cols có đúng 2 cột: nên làm / không nên, trước / sau), stat (một con số hoặc tỉ lệ nổi bật đặt trong title, giải thích ở sub, chỉ dùng khi con số do người dùng cung cấp, tuyệt đối không bịa số liệu; nếu không có thì không dùng stat), grid (3-6 khái niệm, mỗi bullet dạng \"Tiêu đề: mô tả ngắn\" và bắt đầu bằng một emoji phù hợp). Một bài nên có ít nhất 2-3 slide dùng bố cục trực quan. Dùng type=quote cho một câu then chốt hoặc một tình huống ngắn (đặt trong title). Ghi chú người giảng (notes) gợi ý cách nói, câu hỏi tương tác hoặc ví dụ. Không bịa số liệu, tên người hay chính sách công ty.";

module.exports = async function (context, req) {
  try {
    if (guardConfigured(context)) return;
    const u = await requireUserActive(context, req);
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
    if (!isAdmin(u.email)) return reply(context, 403, { ok: false, error: "Bạn không có quyền quản trị." });
    const b = req.body || {};

    if (b.op === "save") {
      const deck = cleanDeck(b.deck); if (deck.slides.length < 2) return reply(context, 400, { ok: false, error: "Bộ slide quá ngắn." });
      let id = String(b.id || "");
      if (id && !okId(id)) return reply(context, 400, { ok: false, error: "Mã không hợp lệ." });
      if (!id) id = "d" + Date.now().toString(36) + require("crypto").randomBytes(2).toString("hex");
      await store.put(key(id), { deck, by: String(u.email).toLowerCase(), updatedAt: Date.now() });
      return reply(context, 200, { ok: true, id, slides: deck.slides.length });
    }

    const topic = clip(b.topic, 300), audience = clip(b.audience, 200), minutes = Math.max(10, Math.min(480, Math.round(Number(b.minutes)) || 60));
    let prog = null;
    if (b.id && okId(b.id)) prog = (await programs.list()).find((p) => p.id === String(b.id)) || null;
    const ctx = (prog ? "Khoá học: " + prog.title + (prog.desc ? ". Mô tả: " + prog.desc : "") + (prog.audience ? ". Đối tượng: " + prog.audience : "") + (prog.speaker ? ". Người giảng: " + prog.speaker : "") + ". " : "") + (topic ? "Chủ đề/yêu cầu: " + topic + ". " : "") + (audience ? "Đối tượng: " + audience + ". " : "");
    if (!ctx.trim()) return reply(context, 400, { ok: false, error: "Hãy cho biết chủ đề hoặc chọn khoá học." });
    const run = async (sys, user, max) => { try { return await llm.chat([{ role: "system", content: sys }, { role: "user", content: user }], { max_tokens: max, temperature: 0.5, timeoutMs: 80000, json: true }); } catch (e) { const err = new Error("llm"); err.status = e && e.status; throw err; } };
    const fail = (e) => reply(context, 503, { ok: false, error: e && e.status === 503 ? "Chưa cấu hình AI cho hệ thống." : "AI đang bận, thử lại sau ít phút." });

    if (b.op === "outline") {
      let t; try { t = await run(S_OUT, ctx + "Thời lượng: " + minutes + " phút.", 1800); } catch (e) { return fail(e); }
      const j = json(t), secs = j && Array.isArray(j.sections) ? j.sections.map((s) => ({ title: clip(s && s.title, 120), minutes: Math.round(Number(s && s.minutes)) || 0, points: (Array.isArray(s && s.points) ? s.points : []).map((x) => clip(x, 200)).filter(Boolean).slice(0, 8) })).filter((s) => s.title) : [];
      if (!secs.length) return reply(context, 200, { ok: false, error: "AI chưa soạn được outline, bạn thử diễn đạt lại chủ đề." });
      const title = clip(j.title, 150) || (prog && prog.title) || topic;
      return reply(context, 200, { ok: true, id: prog ? prog.id : "", name: prog ? prog.title : "", title, text: outlineToText({ sections: secs }), message: clip(j.message, 300) });
    }
    if (b.op === "slides") {
      const secs = textToSections(b.text); if (!secs.length) return reply(context, 400, { ok: false, error: "Outline đang trống." });
      const title = clip(b.title, 150) || (prog && prog.title) || topic;
      let t; try { t = await run(S_SLIDE, ctx + "Tên bài giảng: " + title + ".\nOUTLINE:\n" + outlineToText({ sections: secs }), 5500); } catch (e) { return fail(e); }
      const deck = cleanDeck(json(t));
      if (deck.slides.length < 3) return reply(context, 200, { ok: false, error: "AI chưa soạn được slide, thử lại giúp tôi." });
      if (!deck.title) deck.title = title;
      return reply(context, 200, { ok: true, deck });
    }
    return reply(context, 400, { ok: false, error: "Thao tác không hợp lệ." });
  } catch (e) {
    context.log.error("ai-deck", e && e.message);
    return reply(context, 500, { ok: false, error: "Có lỗi, thử lại sau." });
  }
};
