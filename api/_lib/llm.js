// Gọi mô hình ngôn ngữ (Azure OpenAI trước, rồi OpenAI trực tiếp, Groq dự phòng cuối) từ phía máy chủ. Không trả tên mô hình / lỗi gốc ra ngoài.
// Bật OpenAI: thêm biến môi trường OPENAI_API_KEY (và tuỳ chọn OPENAI_MODEL, mặc định "gpt-4o-mini") trong cấu hình Azure Function App.
// Muốn dùng hẳn OpenAI thay Groq (đỡ bị giới hạn tốc độ khi hỏi dồn dập): thêm OPENAI_API_KEY và xoá/để trống GROQ_API_KEY.
// Độ ổn định:
//  - CÓ HẠN CHÓT TỔNG (opt.timeoutMs, mặc định 25 giây) và HẠN CHÓT RIÊNG cho từng nhà cung cấp: Azure chậm (không lỗi)
//    không còn chiếm hết thời gian; Groq luôn còn phần thời gian của mình. Yêu cầu quá hạn bị HUỶ thật (AbortController).
//  - 429 / 5xx / mất kết nối: chuyển nguồn dự phòng; nguồn cuối thì thử lại 1 lần (chờ ngắn có ngẫu nhiên) nếu còn thời gian.
//  - opt.json: bật chế độ bắt buộc trả JSON (response_format). Nhà cung cấp không hỗ trợ (lỗi 400) -> tự gửi lại không kèm tuỳ chọn.
//  - Mô hình suy luận trên Groq (gpt-oss): đặt mức suy luận thấp và không trả phần suy luận, để không tốn hết lượt chữ.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function contentOf(j) { const t = j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content; return t ? String(t).trim() : ""; }
async function post(url, headers, body, ms) {
  const ac = new AbortController(); const t = setTimeout(() => ac.abort(), Math.max(200, ms));
  try {
    const r = await fetch(url, { method: "POST", signal: ac.signal, headers: Object.assign({ "Content-Type": "application/json" }, headers), body: JSON.stringify(body) });
    if (!r.ok) {
      const e = new Error("upstream " + r.status); e.status = r.status;
      const ra = Number(r.headers && r.headers.get && r.headers.get("retry-after"));   // giây; nhà cung cấp báo nên chờ bao lâu
      if (ra > 0 && isFinite(ra)) e.retryAfterMs = Math.min(ra * 1000, 8000);
      throw e;
    }
    const txt = contentOf(await r.json());
    if (!txt) { const e = new Error("empty"); e.status = 502; throw e; }
    return txt;
  } catch (e) {
    if (e && e.name === "AbortError") { const x = new Error("timeout"); x.status = 504; throw x; }
    throw e;
  } finally { clearTimeout(t); }
}
function providers(opt) {
  const list = [];
  const ep = (process.env.AZURE_OPENAI_ENDPOINT || "").replace(/\/+$/, ""), key = process.env.AZURE_OPENAI_KEY, dep = process.env.AZURE_OPENAI_DEPLOYMENT;
  if (ep && key && dep) {
    // gpt-5*, o1/o3/o4*: mô hình suy luận -> không nhận max_tokens (phải là max_completion_tokens), không đổi temperature,
    // và token "suy nghĩ" tính vào giới hạn đầu ra nên cần chừa chỗ + hạ mức suy luận để trả lời nhanh, ít tốn hạn mức.
    const reasoning = /^(gpt-?[5-9]|o[134])/i.test(dep) || /^(1|true)$/i.test(process.env.AZURE_REASONING || "");   // tên deployment bắt đầu gpt-5..gpt-9, o1/o3/o4 là mô hình suy luận; đặt AZURE_REASONING=1 nếu tên deployment không theo mẫu đó
    const azCap = Math.max(1000, Math.min(128000, Number(process.env.AZURE_MAX_OUTPUT) || 16000));   // gpt-4o: tối đa 16384; gpt-4.1: 32768; gpt-5: 128000 (đặt AZURE_MAX_OUTPUT nếu mô hình cho phép hơn)
    list.push({ name: "azure", url: ep + "/chat/completions", headers: { "api-key": key, Authorization: "Bearer " + key },
      base: Object.assign({ model: dep }, reasoning ? { reasoning_effort: process.env.AZURE_REASONING_EFFORT || "low" } : {}),
      cap: azCap, tokenParam: reasoning ? "max_completion_tokens" : "max_tokens", tokenMul: reasoning ? 2.5 : 1, noTemp: reasoning,
      extra: opt.json ? { response_format: { type: "json_object" } } : {} });
  }
  const ok = process.env.OPENAI_API_KEY;
  if (ok) {
    const oModel = process.env.OPENAI_MODEL || "gpt-4o-mini";
    list.push({ name: "openai", url: "https://api.openai.com/v1/chat/completions", headers: { Authorization: "Bearer " + ok }, base: { model: oModel }, cap: 16000, extra: opt.json ? { response_format: { type: "json_object" } } : {} });
  }
  // Gemini (Google AI Studio, giao diện tương thích OpenAI): thêm GEMINI_API_KEY; tuỳ chọn GEMINI_MODEL (mặc định gemini-2.5-flash).
  // Đặt GEMINI_FIRST=1 để Gemini được gọi trước mọi nguồn khác; mặc định đứng sau Azure/OpenAI và trước Groq.
  const gmk = process.env.GEMINI_LLM_KEY || process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  if (gmk) {
    const gm = process.env.GEMINI_MODEL || "gemini-2.5-flash", g25 = /gemini-2\.5|gemini-3/i.test(gm);
    const gp = { name: "gemini", url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", headers: { Authorization: "Bearer " + gmk },
      base: Object.assign({ model: gm }, g25 ? { reasoning_effort: process.env.GEMINI_REASONING_EFFORT || "low" } : {}),
      alt: process.env.GEMINI_MODEL ? [] : ["gemini-2.0-flash", "gemini-flash-latest", "gemini-1.5-flash"],   // 404 (mô hình không có với khoá này): thử lần lượt các tên khác
      cap: 16000, tokenMul: g25 ? 2 : 1, extra: opt.json ? { response_format: { type: "json_object" } } : {} };
    if (/^(1|true)$/i.test(process.env.GEMINI_FIRST || "")) list.unshift(gp); else list.push(gp);
  }
  // Groq đã được gỡ khỏi danh sách nguồn AI (giới hạn yêu cầu quá nhỏ, hay báo lỗi 413 khi nội dung dài).
  // Z.ai (Zhipu GLM, giao diện tương thích OpenAI): thêm ZAI_API_KEY; tuỳ chọn ZAI_MODEL (mặc định glm-4.6), ZAI_BASE (mặc định https://api.z.ai/api/paas/v4).
  // Đứng sau Gemini (dự phòng); đặt ZAI_FIRST=1 để gọi trước mọi nguồn. Tắt chế độ "suy nghĩ" của GLM (ZAI_THINKING=1 để bật) cho nhanh và đỡ tốn chữ.
  const zk = process.env.ZAI_API_KEY || process.env.ZHIPU_API_KEY;
  if (zk) {
    const zb = String(process.env.ZAI_BASE || "https://api.z.ai/api/paas/v4").replace(/\/+$/, "");
    const zp = { name: "zai", url: zb + "/chat/completions", headers: { Authorization: "Bearer " + zk }, base: { model: process.env.ZAI_MODEL || "glm-4.6" },
      alt: process.env.ZAI_MODEL ? [] : ["glm-4.5", "glm-4.5-air", "glm-4.5-flash"], cap: 16000,
      extra: Object.assign(opt.json ? { response_format: { type: "json_object" } } : {}, /^(1|true)$/i.test(process.env.ZAI_THINKING || "") ? {} : { thinking: { type: "disabled" } }) };
    if (/^(1|true)$/i.test(process.env.ZAI_FIRST || "")) list.unshift(zp); else list.push(zp);
  }
  return list;
}
function mkBody(P, messages, temperature, max_tokens, withExtra) {
  const b = { messages };
  if (!P.noTemp) b.temperature = temperature;
  b[P.tokenParam || "max_tokens"] = Math.min(P.cap || 4000, Math.round(max_tokens * (P.tokenMul || 1)));
  return Object.assign(b, P.base, withExtra ? P.extra : {});
}
async function chat(messages, opt) {
  opt = opt || {};
  if (process.env.AI_MODE === "mock") return mock(opt);   // chỉ dùng khi chạy thử trên máy
  const temperature = typeof opt.temperature === "number" ? opt.temperature : 0.35, max_tokens = Math.min(opt.max_tokens || 900, 32000);
  const list = providers(opt);
  if (!list.length) { const e = new Error("not configured"); e.status = 503; throw e; }
  const deadline = Date.now() + Math.max(1500, opt.timeoutMs || 25000);
  let lastErr = null, firstErr = null; const trail = [];
  for (let i = 0; i < list.length; i++) {
    const P = list[i], isLast = i === list.length - 1;
    for (let attempt = 0; attempt < (isLast ? 3 : 1); attempt++) {
      const left = deadline - Date.now();
      if (left < 600) break;
      // Nguồn đầu (khi còn nguồn sau) chỉ dùng tối đa 60% thời gian còn lại, phần còn lại để dành cho nguồn dự phòng
      const budget = isLast ? left : Math.max(800, Math.floor(left * 0.6));
      const body = mkBody(P, messages, temperature, max_tokens, true);
      try {
        return await post(P.url, P.headers, body, budget);
      } catch (e) {
        lastErr = e; e.provider = P.name; if (!firstErr) firstErr = e; if (!trail.length || trail[trail.length - 1].split(':')[0] !== P.name) trail.push(P.name + ':' + (e.status || e.message)); else trail[trail.length - 1] = P.name + ':' + (e.status || e.message);
        console.warn("[llm] " + P.name + " lỗi " + (e.status || e.message));   // ghi rõ nhà cung cấp nào lỗi, mã gì (xem trong Log của Azure)
        if (e.status === 400 && (Object.keys(P.extra).length || (P.base && P.base.reasoning_effort))) { // tuỳ chọn không được hỗ trợ (response_format, reasoning_effort...): gửi lại ngay, bỏ tuỳ chọn
          P.extra = {}; if (P.base && P.base.reasoning_effort) { P.base = Object.assign({}, P.base); delete P.base.reasoning_effort; }
          try { return await post(P.url, P.headers, mkBody(P, messages, temperature, max_tokens, false), Math.max(600, deadline - Date.now() - (isLast ? 0 : 1500))); } catch (e2) { lastErr = e2; e2.provider = P.name; console.warn("[llm] " + P.name + " lỗi (gửi lại không kèm tuỳ chọn) " + (e2.status || e2.message)); }
        }
        if (e.status === 404 && P.alt && P.alt.length) {
          let okT = null;
          for (const am of P.alt) {
            if (deadline - Date.now() < 3000) break;
            const P2 = Object.assign({}, P, { base: Object.assign({}, P.base, { model: am }) }); delete P2.alt;
            try { okT = await post(P2.url, P2.headers, mkBody(P2, messages, temperature, max_tokens, true), Math.max(800, deadline - Date.now() - (isLast ? 0 : 1500))); P.base = P2.base; P.alt = []; break; } catch (e3) { if (e3.status !== 404) { e3.provider = P.name; lastErr = e3; break; } }
          }
          if (okT) return okT;
        }
        const retryable = !e.status || e.status === 429 || e.status >= 500;
        if (!(isLast && retryable && attempt < 2)) break;
        // 429: chờ theo Retry-After (hoặc lùi dần 1.2s, 2.4s + ngẫu nhiên); lỗi khác: chờ ngắn như cũ
        const wait = e.status === 429 ? (e.retryAfterMs || 1200 * (attempt + 1)) + Math.floor(Math.random() * 400) : 300 + Math.floor(Math.random() * 500);
        const room = deadline - Date.now() - 1000;
        if (room < 300) break;
        await sleep(Math.min(wait, room));
      }
    }
  }
  // Báo lỗi của nguồn ĐẦU (nguồn chính) vì nó cho biết nguyên nhân thật; lỗi của nguồn dự phòng cuối (vd. Groq 413 do giới hạn nhỏ) dễ gây hiểu nhầm
  const err = firstErr || lastErr || Object.assign(new Error("failed"), { status: 502 }); err.trail = trail.join(', ');
  throw err;
}
function mock(o) {
  if (o.task === "ks_draft") return JSON.stringify({ title: "Khảo sát mẫu (AI giả lập)", description: "Mô tả do AI giả lập soạn.", questions: [
    { id: "q1", type: "nps", text: "Bạn có sẵn lòng giới thiệu chương trình này không?", required: true },
    { id: "q2", type: "text", text: "Điều gì khiến bạn chưa sẵn sàng giới thiệu?", multiline: true, showIf: { mode: "all", rules: [{ q: "q1", op: "lte", v: 6 }] } },
    { id: "q3", type: "multi", text: "Bạn muốn đào tạo thêm nội dung nào?", options: ["Sản phẩm", "Bán hàng", "Chính sách"], max: 2 }] });
  if (o.task === "ks_review") return JSON.stringify({ tong_quan: "Bộ câu hỏi nhìn chung ổn (giả lập).", ghi_chu: [{ cau: 1, loai: "dan_dat", van_de: "Câu hỏi có thể dẫn dắt người trả lời.", goi_y: "Viết trung lập hơn.", viet_lai: "Bạn đánh giá thế nào về chương trình?" }] });
  if (o.task === "ks_analyze") return JSON.stringify({ tom_tat: ["Mức hài lòng nhìn chung khá (giả lập)."], diem_manh: ["Nội dung dễ hiểu"], van_de: ["Thời lượng chưa phù hợp"], chu_de: [{ ten: "Thời lượng", muc_do: "vừa", mo_ta: "Nhiều ý kiến về thời lượng.", trich_dan: [] }], de_xuat: [{ viec: "Rút ngắn mỗi buổi", ly_do: "Nhiều phản hồi về thời lượng", uu_tien: "cao" }], luu_y: "Mẫu nhỏ, kết quả chỉ mang tính tham khảo (giả lập)." });
  if (o.task === "brief") return "- Võ Đăng Khoa: gọi ngay để gỡ vướng đại lý nợ.\n- Huỳnh Quốc Nam: nhắc gửi bù 3 ngày báo cáo.\n- Lê Anh Tuấn: tụt tiến độ, cùng rà 5 đại lý lớn.\nNhận định chung: nhóm đang chậm so với mốc, cần tập trung vào người tụt tiến độ.";
  if (o.task === "analyze") {
    const ids = o.ids || [], ci = ["khan", "chu_y", "chu_y", "thong_tin", "thong_tin", "thong_tin"];
    const cb = ids.slice(0, 6).map((id, i) => ({ id, muc: ci[i], tieu_de: "Mock cảnh báo " + id, ly_do: i === 0 ? id + " có bc_hom_nay = 'quá giờ', doanh_so_ngay = 0" : "Mock: doanh số xu hướng giảm so với tuần trước.", hanh_dong: "Mock: gọi điện và rà 5 đại lý lớn." }));
    cb.push({ id: "team", muc: "chu_y", tieu_de: "Mock cảnh báo chung", ly_do: "Mock: cả nhóm dưới mốc.", hanh_dong: "Mock: họp nhanh đầu ngày." });
    cb.push({ id: ids[0], muc: "chu_y", tieu_de: "Mock lộ", ly_do: "giá trị foo_bar_baz bất thường", hanh_dong: "x" });
    return JSON.stringify({ canh_bao: cb, uu_tien: ["Mock ưu tiên 1", "Mock ưu tiên 2"], nhan_dinh: "Mock: nhóm đang chậm so với mốc." });
  }
  if (o.task === "plan") return JSON.stringify((o.ids || []).map((id) => ({ id, text: "Mock trọng tâm cho " + id + ": chốt đơn đã hẹn." })));
  if (o.task === "coach") return "- Điểm tốt: giữ đều lượt ghé.\n- Rủi ro: độ phủ thấp hơn tiến độ.\n- Hành động: mở thêm 2 điểm bán mới mỗi ngày.";
  return "Mock: ưu tiên chốt các đơn đã hẹn trong ngày mai.";
}
module.exports = { chat };
