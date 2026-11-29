// Đăng bài Fanpage: hồ sơ trang, luật nội dung theo chính sách phân phối của Meta, AI viết bài, tệp ảnh/video (Azure Blob),
// đăng / hẹn giờ qua Facebook Graph API, lấy chỉ số và rút "công thức" từ bài tốt/kém.
// Biến môi trường (Azure > Configuration): FB_PAGE_ID, FB_PAGE_ACCESS_TOKEN, tuỳ chọn FB_GRAPH_VERSION (mặc định v26.0).
// Token Facebook chỉ nằm ở máy chủ, không bao giờ trả về trình duyệt.
const crypto = require("crypto");
const { cfg } = require("./config");
const store = require("./store");
const { chat } = require("./llm");

const STATE = "fbpost/state.json";
const CONTAINER = "livotec-fbpost";
const GV = () => process.env.FB_GRAPH_VERSION || "v27.0";
const PAGE = () => String(process.env.FB_PAGE_ID || "").trim();
const TOKEN = () => String(process.env.FB_PAGE_ACCESS_TOKEN || "").trim();
const fbConfigured = () => !!(PAGE() && TOKEN());

const clip = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, n);
const rid = (n) => crypto.randomBytes(n || 8).toString("hex");
const VN = 7 * 3600 * 1000;

// ---------- hồ sơ trang mặc định (sửa được trong giao diện) ----------
const DEFAULT_PROFILE = {
  name: "Đom",
  topic: "Chó mèo vui vẻ, hài hước kiểu \"sen – boss\": boss (chó, mèo) được nhân hoá như con người với đủ tật xấu đáng yêu (hỗn, ăn vạ, lật mặt, ngủ nướng, phá đồ, đòi ăn, giả vờ không nghe), còn sen là người nuôi luôn chịu thua.",
  voice: "Hài hước, trẻ trung, duyên dáng, bắt trend nhẹ nhàng; hay lồng tiếng nội tâm của boss; câu ngắn, không sến, không dài dòng.",
  audience: "Người nuôi chó mèo ở Việt Nam (các sen), thích kể xấu và khoe boss nhà mình.",
  hashtags: "#chomeohaihuoc #senboss",
  avoid: "đánh, đập, chém, thịt, hành hạ, giết, cầy, giả cầy, đòn, tra tấn, máu, chết, bạo hành, like, share, comment, tag, thả tim, thả haha, bình luận, xuhuong, viral",
  examples: "Ẻm bảo ẻm chỉ ngồi canh nồi cá giùm thôi, các sen đừng nghĩ xấu cho ẻm #thucung #meme #senboss\nẢnh cũng có lòng tự trọng chứ bộ, gọi tên thôi chứ bắt ảnh chạy lại là không có đâu #meo #thucung #viral\nSen đi làm về: boss chào đón bằng ánh mắt \"tiền pate tháng này đâu\" #chomeohaihuoc #senboss"
};

// ---------- luật nội dung ----------
// Meta giảm phân phối "engagement bait": xin like/react, xin share, xin tag, xin bình luận theo kiểu bỏ phiếu.
// Chặn hẳn các cụm kêu gọi lộ liễu; câu hỏi mở tự nhiên ("Quê bạn gọi món này là gì?") vẫn được.
const BAIT = [
  [/\b(like|thả tim|thả like|thả haha|thả phẫn nộ|bấm like|react)\b/iu, "xin like / thả cảm xúc"],
  [/\b(share|chia sẻ (ngay|để|cho|bài|nếu)|lan tỏa bài viết)\b/iu, "xin chia sẻ"],
  [/\b(tag|gắn thẻ|rủ (ngay )?(đứa|người|bạn) (bạn|nào)?.{0,10}vào)\b/iu, "xin tag bạn bè"],
  [/\b(comment|cmt|còm|bình luận (số|chữ|ngay|để|nếu|\d)|gõ (số|chữ|\d)|điền (số|chữ))\b/iu, "xin bình luận theo kiểu bỏ phiếu"],
  [/\b(follow|theo dõi (trang|page|ngay)|nhấn theo dõi|bấm theo dõi|subscribe|đăng ký kênh)\b/iu, "xin theo dõi"],
  [/\b(nếu (bạn )?(đồng ý|thấy hay|yêu)[^.?!\n]{0,40}(thì|hãy))/iu, "điều kiện kiểu \"nếu đồng ý thì…\""]
];
// Tiêu đề giật tít (che giấu thông tin, phóng đại) cũng bị giảm phân phối: chỉ cảnh báo, không chặn.
const CLICKBAIT = [
  [/\b(sốc|choáng váng|không thể tin nổi|bạn sẽ không tin|99% (người )?không biết|sự thật đằng sau|xem đến cuối|bất ngờ với cái kết)\b/iu, "giật tít, phóng đại"],
  [/https?:\/\//i, "có đường link trong bài (Facebook thường hạn chế hiển thị bài kèm link ra ngoài; nên để link ở bình luận)"]
];
// Luôn đảm bảo bài có hashtag trước khi đăng, dù bài do AI viết hay bạn tự gõ/sửa tay:
// 1) nếu bài chưa có hashtag nào hết, gắn thêm bộ an toàn (nhóm chung + cộng đồng);
// 2) nếu trang có hashtag thương hiệu riêng (ô "Hashtag luôn có") mà bài chưa có, luôn gắn thêm vào cuối.
const SAFE_FALLBACK_HASHTAGS = "#chomeohaihuoc #senboss";
function appendTags(caption, tagsStr) {
  const sep = /\n\n?$/.test(caption) ? "" : "\n";
  return (caption + sep + tagsStr).trim();
}
function ensureHashtags(caption, profile) {
  let out = String(caption || "");
  if (!(out.match(/#[\p{L}\p{N}_]+/gu) || []).length) out = appendTags(out, SAFE_FALLBACK_HASHTAGS);
  const brand = String((profile && profile.hashtags) || "").trim();
  const brandTags = brand.match(/#[\p{L}\p{N}_]+/gu) || [];
  if (brandTags.length && !brandTags.some((t) => hasWord(out, t))) out = appendTags(out, brand);
  return out;
}
function avoidList(profile) { return String((profile && profile.avoid) || "").split(/[,\n]/).map((s) => s.trim().toLowerCase()).filter((s) => s.length >= 2).slice(0, 80); }
function hasWord(text, w) {
  const esc = w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp("(^|[^\\p{L}\\p{N}_])" + esc + "(?=$|[^\\p{L}\\p{N}_])", "iu").test(text);
}
// Trả về { block: [...lí do chặn], warn: [...lí do cảnh báo] }
function lint(text, profile) {
  const t = String(text || ""), block = [], warn = [];
  // \b không hiểu chữ có dấu, nên kiểm tra theo ranh giới chữ Unicode (uniTest)
  for (const [re, why] of BAIT) if (uniTest(re, t)) block.push(why);
  for (const [re, why] of CLICKBAIT) if (uniTest(re, t)) warn.push(why);
  for (const w of avoidList(profile)) if (hasWord(t, w)) block.push("có từ cần tránh: " + w);
  const tags = (t.match(/#[\p{L}\p{N}_]+/gu) || []).length;
  if (tags > 5) warn.push("nhiều hashtag (" + tags + "), nên giữ 3–5");
  if (t.length > 2200) warn.push("bài dài, nên rút gọn để đọc trên điện thoại");
  return { block: Array.from(new Set(block)), warn: Array.from(new Set(warn)) };
}
// Thay \b (chỉ hiểu chữ Latin không dấu) bằng ranh giới chữ Unicode
function uniTest(re, t) {
  const src = re.source.replace(/^\\b/, "(?:^|(?<=[^\\p{L}\\p{N}_]))").replace(/\\b$/, "(?=$|[^\\p{L}\\p{N}_])");
  return new RegExp(src, "iu").test(t);
}

// ---------- trạng thái ----------
async function load() {
  const s = (await store.get(STATE)) || {};
  return {
    profile: Object.assign({}, DEFAULT_PROFILE, s.profile || {}),
    rules: s.rules || null,
    items: Array.isArray(s.items) ? s.items : [],
    metrics: s.metrics || null,
    ytKey: s.ytKey || "", logo: s.logo || null, trends: s.trends || null
  };
}
async function save(s) {
  s.items = (s.items || []).slice(0, 300);
  await store.put(STATE, s);
}
function cleanProfile(p) {
  p = p || {};
  return { name: clip(p.name, 80), topic: clip(p.topic, 600), voice: clip(p.voice, 400), audience: clip(p.audience, 300), hashtags: clip(p.hashtags, 200), avoid: clip(p.avoid, 1500), examples: clip(p.examples, 2500) };
}

// ---------- AI ----------
function parseJson(txt) {
  const s = String(txt || "").replace(/```json|```/g, "").trim();
  const a = s.indexOf("{"), b = s.lastIndexOf("}");
  return JSON.parse(a >= 0 && b > a ? s.slice(a, b + 1) : s);
}
const KIND_LABEL = { text: "bài viết chữ (có thể kèm ảnh minh hoạ)", photo: "bài đăng ảnh", reel: "video Reels dọc 9:16 dưới 90 giây" };
const HASHTAG_GUIDE = [
  "QUY TẮC CHỌN HASHTAG:",
  "- Giữ NGUYÊN các hashtag \"luôn có\" của trang ở trên, không đổi, không bỏ bớt.",
  "- Sau đó tự thêm đúng 1–2 hashtag tiếng Việt KHÔNG DẤU sát với giống loài hoặc hành động thật sự trong video/ảnh (ví dụ: #meocam, #husky, #conbao, #ansang, #ngunuong) — chọn tag mô tả đúng nội dung, không chọn đại.",
  "- TUYỆT ĐỐI KHÔNG dùng #xuhuong, #viral, hoặc bất kỳ hashtag xu hướng chung chung nào khác không liên quan trực tiếp đến giống loài/hành động trong bài.",
  "- Tổng cộng giữ 3–5 hashtag, đặt cuối bài."
];
function rulesBlock(profile, rules, kind) {
  const lines = [
    "QUY TẮC BẮT BUỘC (chính sách phân phối nội dung của Meta):",
    "- Không xin tương tác dưới mọi hình thức: không xin like/thả cảm xúc, không xin chia sẻ, không xin tag bạn bè, không bảo bình luận số/chữ, không xin theo dõi. Không dùng các từ like, share, comment, tag, follow.",
    "- Không giật tít, không phóng đại, không che giấu thông tin để câu người đọc bấm vào (tránh: sốc, không thể tin nổi, 99% không biết, xem đến cuối).",
    "- Không bịa sự kiện, số liệu, tên người. Không nội dung bạo lực, ngược đãi động vật, kể cả nói đùa (thay bằng cách nói giảm như 'họp kiểm điểm', 'cắt pate', 'tác động vật lý nhẹ').",
    "- Không chèn đường link vào bài. Không nội dung chính trị, tôn giáo gây tranh cãi, không xúc phạm vùng miền.",
    "- Nội dung nguyên bản, có góc nhìn riêng của trang, không chép lại câu chữ quen thuộc trên mạng.",
    "CÁCH VIẾT ĐƯỢC PHÂN PHỐI TỐT:"
  ].concat(kind === "reel" ? [
    "- Caption Reels phải NGẮN: 1–2 câu, tối đa khoảng 30 chữ (chưa tính hashtag), viết liền một dòng, không chia đoạn.",
    "- Giọng lồng tiếng: kể về boss như người, gọi boss là \"ảnh\"/\"ẻm\" (hoặc boss tự xưng), nói thẳng với \"các sen\"; có một câu chốt bất ngờ, hơi lầy, đúng khoảnh khắc trong video.",
    "- Câu hỏi cuối KHÔNG bắt buộc; chỉ thêm nếu thật tự nhiên và vẫn nằm trong 1–2 câu.",
    "- Sau câu chữ là 3–4 hashtag trên cùng dòng; 0–1 emoji."
  ] : [
    "- 1–2 dòng đầu là câu mở có hình ảnh cụ thể, gợi tò mò thật (người đọc chỉ thấy phần này trước nút Xem thêm).",
    "- Đoạn ngắn 1–3 câu, xuống dòng thoáng, đọc tốt trên điện thoại; emoji vừa phải (0–3).",
    "- Kết bài bằng MỘT câu hỏi mở tự nhiên khơi gợi người đọc kể xấu hoặc khoe boss nhà mình (ví dụ: boss nhà bạn có tật này không).",
    "- 3–5 hashtag sát chủ đề, đặt ở cuối."
  ]);
  lines.push("", ...HASHTAG_GUIDE);
  const ex = String((profile && profile.examples) || "").split(/\n+/).map((x) => x.trim()).filter(Boolean).slice(0, 8);
  if (ex.length) lines.push("", "CAPTION MẪU TRANG THÍCH (học GIỌNG, NHỊP, độ dài và cách gọi boss/sen; TUYỆT ĐỐI KHÔNG chép lại câu chữ hay ý của mẫu):", ...ex.map((x) => "- " + clip(x, 300)));
  const av = avoidList(profile);
  if (av.length) lines.push("- Tuyệt đối không dùng các từ: " + av.join(", ") + ".");
  if (rules && rules.text) lines.push("", "CÔNG THỨC RÚT RA TỪ CÁC BÀI ĐÃ ĐĂNG CỦA TRANG (áp dụng nếu không trái các quy tắc trên):", clip(rules.text, 2500));
  return lines.join("\n");
}
function pageBlock(p) {
  return ["TRANG: " + p.name, "Chủ đề: " + p.topic, "Giọng văn: " + p.voice, "Người đọc: " + p.audience, p.hashtags ? "Hashtag luôn có của trang (giữ nguyên, không đổi): " + p.hashtags : ""].filter(Boolean).join("\n");
}
function vnDate(d) {
  const x = new Date((d || Date.now()) + VN);
  return x.getUTCDate() + "/" + (x.getUTCMonth() + 1) + "/" + x.getUTCFullYear();
}
async function aiWrite(s, input) {
  const kind = KIND_LABEL[input.kind] ? input.kind : "text";
  const sys = "Bạn là biên tập viên mạng xã hội người Việt, viết cho Fanpage Facebook. Chỉ trả về JSON hợp lệ, không thêm chữ nào khác.\n\n" + pageBlock(s.profile) + "\n\n" + rulesBlock(s.profile, s.rules, kind);
  const ask = [
    "Hôm nay là " + vnDate() + ". Viết 1 " + KIND_LABEL[kind] + " cho trang.",
    "Ý tưởng / nội dung chính: " + (clip(input.idea, 1500) || "(tự chọn một đề tài hợp chủ đề trang, hợp thời điểm hiện tại)"),
    input.note ? "Yêu cầu thêm: " + clip(input.note, 500) : "",
    kind === "reel" ? "Thêm 'overlay': câu chữ chèn lên 3 giây đầu video, tối đa 10 từ, gây tò mò thật." : "",
    "Trả về JSON: {\"hook\": \"câu mở 1 dòng\", \"caption\": \"toàn bộ nội dung bài, đã gồm câu mở, thân bài, câu hỏi cuối và hashtag\", \"overlay\": \"" + (kind === "reel" ? "chữ trên video" : "") + "\", \"why\": \"1 câu giải thích vì sao bài này hợp trang\"}"
  ].filter(Boolean).join("\n");
  // Khung hình chụp từ video/ảnh của bạn: AI phải viết đúng nội dung nhìn thấy
  const frames = (Array.isArray(input.frames) ? input.frames : []).filter((f) => /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(String(f)) && String(f).length < 400000).slice(0, 4);
  const fname = clip(String(input.fileName || "").replace(/\.[a-z0-9]{2,4}$/i, "").replace(/[_]+/g, " "), 160);
  let userContent = ask;
  if (frames.length) {
    userContent = [{ type: "text", text: ask + "\n\nĐÂY LÀ " + frames.length + " KHUNG HÌNH CHỤP TỪ " + (kind === "reel" ? "VIDEO (theo thứ tự thời gian)" : "ẢNH") + " SẼ ĐĂNG." +
      (fname ? " Tên tệp: \"" + fname + "\" (chỉ để tham khảo, có thể không chính xác)." : "") +
      "\nBẮT BUỘC: chữ trên video và bài viết phải bám đúng những gì thật sự thấy trong khung hình (con vật gì, màu lông, đang làm gì, ở đâu); KHÔNG bịa hành động, đồ vật hay tình huống không có trong hình. Nếu ý tưởng ở trên khác với hình, ưu tiên hình. Bỏ qua chữ/logo/watermark có sẵn trong hình, không nhắc đến chúng." }]
      .concat(frames.map((f) => ({ type: "image_url", image_url: { url: f, detail: "low" } })));
  } else if (fname) userContent = ask + "\nTên tệp video/ảnh (tham khảo): \"" + fname + "\"";
  let last = null, usedFrames = frames.length > 0, noVision = false;
  for (let i = 0; i < 3; i++) {
    const msgs = [{ role: "system", content: sys }, { role: "user", content: usedFrames ? userContent : (typeof userContent === "string" ? userContent : ask + (fname ? "\nTên tệp video/ảnh (tham khảo, hãy đoán nội dung từ đây): \"" + fname + "\"" : "")) }];
    if (last) msgs.push({ role: "user", content: "Bản trước vi phạm: " + last.join("; ") + ". Viết lại, bỏ hoàn toàn các chỗ đó." });
    let out;
    try { out = parseJson(await chat(msgs, { json: true, temperature: 0.8, max_tokens: 1200, timeoutMs: 40000 })); }
    catch (e) {
      // Mô hình không nhận ảnh (vd nguồn dự phòng chỉ hiểu chữ): viết lại không kèm ảnh và báo cho người dùng
      if (usedFrames && i === 0) { usedFrames = false; noVision = true; continue; }
      throw e;
    }
    const res = { hook: clip(out.hook, 300), caption: clip(String(out.caption || "").replace(/\r/g, "").replace(/\n{3,}/g, "\n\n").replace(/^\s+|\s+$/g, ""), 3000), overlay: kind === "reel" ? clip(out.overlay, 120) : "", why: clip(out.why, 300) };
    const L = lint(res.caption + "\n" + res.overlay, s.profile);
    if (!L.block.length) return Object.assign(res, { warn: L.warn, saw: usedFrames ? frames.length : 0, noVision });
    last = L.block;
  }
  const e = new Error("AI viết 3 lần vẫn vi phạm quy tắc (" + last.join("; ") + "). Hãy sửa ý tưởng rồi thử lại."); e.status = 422; throw e;
}
async function aiIdeas(s, input) {
  const sys = "Bạn là biên tập viên nội dung cho Fanpage Facebook. Chỉ trả về JSON hợp lệ.\n\n" + pageBlock(s.profile) + (s.rules && s.rules.text ? "\n\nCông thức đang hiệu quả của trang:\n" + clip(s.rules.text, 1500) : "");
  const recent = s.items.filter((x) => x.status === "posted" || x.status === "scheduled").slice(0, 15).map((x) => "- " + clip(x.caption, 90).replace(/\n/g, " "));
  const ask = [
    "Hôm nay là " + vnDate() + ". Gợi ý 6 ý tưởng bài đăng hợp chủ đề trang: tình huống hài hước quen thuộc giữa sen và boss, có thể gắn với thời điểm hiện tại (thời tiết, mùa, dịp lễ, trend vui) nếu hợp.",
    input.focus ? "Hướng muốn tập trung: " + clip(input.focus, 300) : "",
    recent.length ? "Tránh trùng các bài gần đây:\n" + recent.join("\n") : "",
    "Mỗi ý tưởng có loại phù hợp: text, photo hoặc reel. Không bịa sự kiện.",
    "JSON: {\"ideas\": [{\"title\": \"tên ngắn\", \"idea\": \"2-3 câu mô tả nội dung cụ thể\", \"kind\": \"text|photo|reel\", \"angle\": \"vì sao người đọc quan tâm lúc này\"}]}"
  ].filter(Boolean).join("\n");
  const out = parseJson(await chat([{ role: "system", content: sys }, { role: "user", content: ask }], { json: true, temperature: 0.9, max_tokens: 1400, timeoutMs: 28000 }));
  return (Array.isArray(out.ideas) ? out.ideas : []).slice(0, 8).map((x) => ({ title: clip(x.title, 120), idea: clip(x.idea, 600), kind: KIND_LABEL[x.kind] ? x.kind : "text", angle: clip(x.angle, 240) })).filter((x) => x.idea);
}

// ---------- Facebook Graph ----------
// FB_PAGE_ACCESS_TOKEN có thể là token người dùng (dán nhầm): tự đổi sang token Trang qua GET /{page-id}?fields=access_token.
// Token Trang thì lệnh này trả lỗi hoặc không có access_token, khi đó dùng nguyên token đã cấu hình.
let pageTok = null;
async function ptoken() {
  if (pageTok && pageTok.src === TOKEN() && pageTok.until > Date.now()) return pageTok.t;
  let t = TOKEN();
  try {
    const ac = new AbortController(); const tm = setTimeout(() => ac.abort(), 8000);
    const r = await fetch("https://graph.facebook.com/" + GV() + "/" + encodeURIComponent(PAGE()) + "?fields=access_token&access_token=" + encodeURIComponent(TOKEN()), { signal: ac.signal });
    clearTimeout(tm);
    const j = await r.json().catch(() => ({}));
    if (r.ok && j.access_token) t = j.access_token;
  } catch (e) { /* dùng token gốc */ }
  pageTok = { t, src: TOKEN(), until: Date.now() + 30 * 60000 };
  return t;
}
async function graph(method, path, params, opt) {
  opt = opt || {};
  const url = new URL((opt.host || "https://graph.facebook.com") + "/" + GV() + "/" + path.replace(/^\//, ""));
  const ac = new AbortController(); const tm = setTimeout(() => ac.abort(), opt.timeoutMs || 25000);
  try {
    let r;
    if (method === "GET") {
      Object.entries(params || {}).forEach(([k, v]) => url.searchParams.set(k, String(v)));
      url.searchParams.set("access_token", await ptoken());
      r = await fetch(url, { signal: ac.signal });
    } else {
      const body = new URLSearchParams(); Object.entries(params || {}).forEach(([k, v]) => { if (v != null && v !== "") body.set(k, String(v)); });
      body.set("access_token", await ptoken());
      r = await fetch(url, { method: "POST", body, signal: ac.signal });
    }
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) throw fbErr(j.error, r.status);
    return j;
  } catch (e) {
    if (e && e.name === "AbortError") { const x = new Error("Facebook phản hồi quá chậm."); x.status = 504; x.timeout = true; throw x; }
    throw e;
  } finally { clearTimeout(tm); }
}
function fbErr(err, status) {
  err = err || {};
  const code = err.code, msg = String(err.error_user_msg || err.message || "Lỗi không rõ").slice(0, 300);
  let hint = "";
  if (code === 190) hint = " Token Facebook hết hạn hoặc sai: tạo token Trang mới và cập nhật FB_PAGE_ACCESS_TOKEN.";
  // code 10: Facebook luôn nêu rõ đúng tên quyền còn thiếu trong "msg" ở trên rồi (ví dụ pages_read_user_content cho việc lấy danh sách bài đăng) —
  // không thêm gợi ý chung ở đây nữa vì dễ gây hiểu lầm (trước đây luôn ghi cố định 3 quyền khác, không khớp từng trường hợp).
  else if (code === 10) hint = " Vào Graph API Explorer, tick đúng quyền Facebook nêu ở trên khi tạo token Trang mới (xem thêm ở Kiểm tra quyền Facebook Token).";
  else if (code === 200 || code === 3) hint = " Token thiếu quyền: cần pages_manage_posts, pages_read_engagement, pages_show_list.";
  else if (code === 4 || code === 32 || code === 613) hint = " Facebook đang giới hạn số lần gọi, thử lại sau ít phút.";
  const e = new Error("Facebook: " + msg + hint); e.status = status >= 400 && status < 500 ? 400 : 502; e.fbCode = code; return e;
}
async function pageInfo() {
  const j = await graph("GET", PAGE(), { fields: "name,link,fan_count,followers_count" });
  return { id: PAGE(), name: j.name || "", link: j.link || "", followers: j.followers_count || j.fan_count || null };
}
// Kiểm tra quyền đã cấp cho FB_PAGE_ACCESS_TOKEN, qua endpoint chuẩn /debug_token của Graph API.
// Cần thêm FB_APP_ID và FB_APP_SECRET (lấy ở developers.facebook.com > app của bạn > Cài đặt > Cơ bản) vì
// /debug_token đọc token bằng "access_token" riêng của APP (app-id|app-secret), không dùng được token Trang để tự soi chính nó.
// pages_read_user_content: riêng cho việc lấy danh sách bài đã đăng của Trang (endpoint published_posts, dùng ở "Cập nhật chỉ số").
const REQUIRED_FB_SCOPES = ["pages_show_list", "pages_read_engagement", "pages_manage_posts", "read_insights", "pages_read_user_content"];
async function checkFbPermissions() {
  const appId = String(process.env.FB_APP_ID || "").trim();
  const appSecret = String(process.env.FB_APP_SECRET || "").trim();
  if (!appId || !appSecret) {
    const e = new Error("Chưa cấu hình FB_APP_ID và FB_APP_SECRET trên máy chủ nên không kiểm tra được quyền token. Vào developers.facebook.com > app của bạn > Cài đặt > Cơ bản để lấy App ID và App Secret, rồi thêm 2 biến môi trường này.");
    e.status = 400; e.needsAppCreds = true; throw e;
  }
  if (!fbConfigured()) { const e = new Error("Chưa cấu hình FB_PAGE_ID và FB_PAGE_ACCESS_TOKEN."); e.status = 400; throw e; }
  const ac = new AbortController(); const tm = setTimeout(() => ac.abort(), 10000);
  try {
    const tok = await ptoken();
    const url = new URL("https://graph.facebook.com/" + GV() + "/debug_token");
    url.searchParams.set("input_token", tok);
    url.searchParams.set("access_token", appId + "|" + appSecret);
    const r = await fetch(url, { signal: ac.signal });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) throw fbErr(j.error, r.status);
    const d = j.data || {};
    const scopes = Array.isArray(d.scopes) ? d.scopes : [];
    const missing = REQUIRED_FB_SCOPES.filter((s) => scopes.indexOf(s) < 0);
    return {
      isValid: !!d.is_valid, scopes, missing, ok: !!d.is_valid && !missing.length,
      expiresAt: d.expires_at ? d.expires_at * 1000 : null, appId: d.app_id || ""
    };
  } finally { clearTimeout(tm); }
}
// when: null = đăng ngay; số (ms) = hẹn giờ trên Facebook
async function publishText(caption, when) {
  const p = { message: caption };
  if (when) { p.published = "false"; p.scheduled_publish_time = Math.floor(when / 1000); }
  const j = await graph("POST", PAGE() + "/feed", p);
  return { postId: j.id };
}
async function publishPhoto(caption, url, when) {
  const p = { caption, url };
  if (when) { p.published = "false"; p.scheduled_publish_time = Math.floor(when / 1000); }
  const j = await graph("POST", PAGE() + "/photos", p, { timeoutMs: 40000 });
  return { postId: j.post_id || j.id, mediaId: j.id };
}
// Reels: start -> upload bằng đường link (Facebook tự tải video) -> finish (PUBLISHED hoặc SCHEDULED)
async function reelStart() { const j = await graph("POST", PAGE() + "/video_reels", { upload_phase: "start" }); return { videoId: j.video_id, uploadUrl: /^https:\/\/rupload\.facebook\.com\//.test(j.upload_url || "") ? j.upload_url : "" }; }
async function reelUpload(videoId, fileUrl, uploadUrl) {
  const ac = new AbortController(); const tm = setTimeout(() => ac.abort(), 35000);
  try {
    const r = await fetch(uploadUrl || ("https://rupload.facebook.com/video-upload/" + GV() + "/" + videoId), { method: "POST", signal: ac.signal, headers: { Authorization: "OAuth " + (await ptoken()), file_url: fileUrl } });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error || j.success === false) throw fbErr(j.error || { message: j.debug_info && j.debug_info.message }, r.status);
    return true;
  } catch (e) {
    if (e && e.name === "AbortError") { const x = new Error("Facebook đang tải video, bấm \"Tiếp tục\" sau ít phút."); x.status = 504; x.timeout = true; throw x; }
    throw e;
  } finally { clearTimeout(tm); }
}
// Lấy đúng link thật của bài đã đăng (không đoán từ dạng postId, vì Reels/ảnh/bài chữ trả về ID khác dạng nhau).
async function postLink(id) {
  if (!id) return "";
  try {
    const j = await graph("GET", id, { fields: "permalink_url" });
    const p = String(j.permalink_url || "");
    if (!p) return "";
    return /^https?:\/\//.test(p) ? p : "https://www.facebook.com" + (p.startsWith("/") ? p : "/" + p);
  } catch (e) { return ""; }
}
async function reelStatus(videoId) {
  const j = await graph("GET", videoId, { fields: "status,permalink_url" });
  return { status: j.status || {}, permalink: j.permalink_url || "" };
}
async function reelFinish(videoId, caption, when) {
  const p = { video_id: videoId, upload_phase: "finish", description: caption, video_state: when ? "SCHEDULED" : "PUBLISHED" };
  if (when) p.scheduled_publish_time = Math.floor(when / 1000);
  const j = await graph("POST", PAGE() + "/video_reels", p);
  return { postId: j.post_id || "", success: j.success !== false };
}
// Chỉ số 30 ngày: lượt cảm xúc, bình luận, chia sẻ (ổn định trên mọi phiên bản API). Lượt tiếp cận lấy thêm nếu Meta còn hỗ trợ.
async function fetchMetrics() {
  const since = Math.floor((Date.now() - 30 * 86400000) / 1000);
  const fields = "id,message,created_time,permalink_url,status_type,full_picture,shares,comments.summary(total_count).limit(0),reactions.summary(total_count).limit(0)";
  let j = await graph("GET", PAGE() + "/published_posts", { fields, since, limit: 100 });
  const rows = [];
  for (let page = 0; page < 3 && j; page++) {
    for (const p of j.data || []) {
      const created = Date.parse(p.created_time) || 0;
      const reactions = (p.reactions && p.reactions.summary && p.reactions.summary.total_count) || 0;
      const comments = (p.comments && p.comments.summary && p.comments.summary.total_count) || 0;
      const shares = (p.shares && p.shares.count) || 0;
      rows.push({ views: null, id: p.id, text: clip(p.message, 600), created, hour: new Date(created + VN).getUTCHours(), dow: new Date(created + VN).getUTCDay(), type: clip(p.status_type, 40), link: clip(p.permalink_url, 300), reactions, comments, shares, score: reactions + 3 * comments + 5 * shares, reach: null });
    }
    const next = j.paging && j.paging.next;
    if (!next || rows.length >= 150) break;
    const r = await fetch(next); j = await r.json().catch(() => null);
    if (!j || j.error) break;
  }
  // Tiếp cận và lượt xem (không bắt buộc, cần quyền read_insights): Meta hay đổi tên chỉ số nên tên đặt được qua biến môi trường;
  // chỉ số nào lỗi ngay ở bài đầu thì bỏ qua, không làm hỏng cả bảng.
  const one = async (id, metric) => {
    const ins = await graph("GET", id + "/insights", { metric }, { timeoutMs: 8000 });
    const v = ins.data && ins.data[0] && ins.data[0].values && ins.data[0].values[0] && ins.data[0].values[0].value;
    return typeof v === "number" ? v : null;
  };
  let reachOk = false, viewsOk = false, reachDead = false, viewsDead = false;
  const RM = process.env.FB_REACH_METRIC || "post_impressions_unique", VM = process.env.FB_VIEWS_METRIC || "post_video_views";
  for (const row of rows.slice(0, 40)) {
    if (!reachDead) { try { const v = await one(row.id, RM); if (v != null) { row.reach = v; reachOk = true; } } catch (e) { if (!reachOk) reachDead = true; } }
    if (!viewsDead && /video|reel/i.test(row.type || "")) { try { const v = await one(row.id, VM); if (v != null) { row.views = v; viewsOk = true; } } catch (e) { if (!viewsOk) viewsDead = true; } }
    if (reachDead && viewsDead) break;
  }
  rows.sort((a, b) => b.created - a.created);
  return { at: Date.now(), posts: rows, reachOk, viewsOk };
}
// Giờ vàng: giờ (giờ VN) có điểm tương tác trung bình cao nhất, cần >= 2 bài; chưa đủ dữ liệu thì 20:00
function goldenHours(metrics) {
  const by = {};
  for (const p of (metrics && metrics.posts) || []) { const b = by[p.hour] || (by[p.hour] = { n: 0, s: 0 }); b.n++; b.s += p.score; }
  const list = Object.entries(by).filter(([, b]) => b.n >= 2).map(([h, b]) => ({ hour: Number(h), avg: b.s / b.n, n: b.n })).sort((a, b) => b.avg - a.avg);
  return list.length ? list.slice(0, 3) : [{ hour: 20, avg: 0, n: 0, fallback: true }, { hour: 11, avg: 0, n: 0, fallback: true }];
}
// Lần tới của giờ vàng, cách hiện tại ít nhất 20 phút (Facebook yêu cầu hẹn giờ tối thiểu 10 phút)
function nextGolden(metrics, taken) {
  const g = goldenHours(metrics), best = g[0].avg;
  // Chỉ dùng các giờ hiệu quả gần bằng giờ tốt nhất (>= 80%), rồi lấy lần sớm nhất
  const hrs = g.filter((x) => x.fallback || x.avg >= best * 0.8).map((x) => x.hour);
  const now = Date.now() + 20 * 60000;
  const cands = [];
  for (let d = 0; d < 8; d++) for (const h of hrs) {
    const vn = new Date(Date.now() + VN); vn.setUTCHours(h, 0, 0, 0); vn.setUTCDate(vn.getUTCDate() + d);
    const t = vn.getTime() - VN;
    if (t > now && !(taken || []).some((x) => Math.abs(x - t) < 90 * 60000)) cands.push(t);
  }
  cands.sort((a, b) => a - b);
  return cands[0] || null;
}
async function aiAnalyze(s) {
  const posts = ((s.metrics && s.metrics.posts) || []).filter((p) => p.text);
  if (posts.length < 6) { const e = new Error("Cần ít nhất 6 bài có chữ trong 30 ngày để phân tích (hiện có " + posts.length + "). Bấm \"Cập nhật chỉ số\" trước."); e.status = 400; throw e; }
  const sorted = posts.slice().sort((a, b) => b.score - a.score);
  const top = sorted.slice(0, 5), bot = sorted.slice(-5);
  const fmt = (p) => "- [" + new Date(p.created + VN).toISOString().slice(0, 16).replace("T", " ") + ", loại " + (p.type || "?") + ", cảm xúc " + p.reactions + ", bình luận " + p.comments + ", chia sẻ " + p.shares + (p.reach != null ? ", tiếp cận " + p.reach : "") + (p.views != null ? ", lượt xem " + p.views : "") + "] " + clip(p.text, 400).replace(/\n+/g, " / ");
  const gh = goldenHours(s.metrics);
  const sys = "Bạn là chuyên gia phân tích nội dung Facebook. Trả lời bằng tiếng Việt, chỉ JSON hợp lệ. Mẫu nhỏ nên chỉ nêu tương quan, không khẳng định nhân quả, không bịa số.";
  const ask = [pageBlock(s.profile), "", "5 BÀI TỐT NHẤT 30 NGÀY:", top.map(fmt).join("\n"), "", "5 BÀI KÉM NHẤT:", bot.map(fmt).join("\n"), "",
    "Giờ đăng có điểm trung bình cao (giờ VN): " + gh.map((x) => x.hour + "h (" + x.n + " bài)").join(", "),
    "So sánh hai nhóm và rút ra công thức viết bài cho trang. Không đề xuất xin tương tác, không đề xuất giật tít.",
    "JSON: {\"rules\": [\"6-10 quy tắc ngắn, cụ thể, viết dạng mệnh lệnh để AI viết bài làm theo (câu mở, đề tài, độ dài, cấu trúc, câu hỏi cuối, loại bài)\"], \"best_hours\": \"khung giờ nên đăng\", \"best_topics\": [\"đề tài đang được đón nhận\"], \"avoid\": [\"điều nên tránh\"], \"summary\": \"2 câu tóm tắt\"}"].join("\n");
  const out = parseJson(await chat([{ role: "system", content: sys }, { role: "user", content: ask }], { json: true, temperature: 0.3, max_tokens: 1400, timeoutMs: 28000 }));
  const arr = (v, n) => (Array.isArray(v) ? v : []).map((x) => clip(x, 240)).filter(Boolean).slice(0, n);
  const r = { rules: arr(out.rules, 10), bestHours: clip(out.best_hours, 160), bestTopics: arr(out.best_topics, 6), avoid: arr(out.avoid, 6), summary: clip(out.summary, 400), at: Date.now(), sample: posts.length };
  // Lọc lại: quy tắc nào lỡ khuyên xin tương tác thì bỏ
  r.rules = r.rules.filter((x) => !lint(x, {}).block.length);
  r.text = ["Khung giờ: " + (r.bestHours || "chưa rõ"), "Đề tài đang hiệu quả: " + (r.bestTopics.join("; ") || "chưa rõ"), ...r.rules.map((x) => "- " + x), r.avoid.length ? "Tránh: " + r.avoid.join("; ") : ""].filter(Boolean).join("\n");
  return r;
}

// ---------- tệp ảnh/video (Azure Blob, container riêng) ----------
const MIME = { image: ["image/jpeg", "image/png", "image/webp"], video: ["video/mp4", "video/quicktime", "video/webm"] };
const LIM = { image: 10 * 1024 * 1024, video: 300 * 1024 * 1024 };
const mem = new Map();
let contP = null;
function container() {
  if (!contP) contP = (async () => {
    const { BlobServiceClient } = require("@azure/storage-blob");
    const c = BlobServiceClient.fromConnectionString(cfg().conn).getContainerClient(CONTAINER);
    await c.createIfNotExists(); return c;
  })().catch((e) => { contP = null; throw e; });
  return contP;
}
const blockId = (i) => Buffer.from(String(i).padStart(6, "0")).toString("base64");
function magicOk(kind, b) {
  if (!b || b.length < 12) return false;
  if (kind === "image") return (b[0] === 0xff && b[1] === 0xd8) || b.subarray(1, 4).toString("latin1") === "PNG" || (b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP");
  return b.subarray(4, 8).toString("latin1") === "ftyp" || (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3);
}
async function stage(name, idx, buf) {
  if (cfg().storageMode === "memory") { const m = mem.get(name) || { parts: {} }; m.parts[idx] = buf; mem.set(name, m); return; }
  const c = await container(); await c.getBlockBlobClient(name).stageBlock(blockId(idx), buf, buf.length);
}
async function commit(name, count, mime) {
  if (cfg().storageMode === "memory") { const m = mem.get(name); const bufs = []; for (let i = 0; i < count; i++) bufs.push(m.parts[i]); m.done = Buffer.concat(bufs); m.parts = {}; return m.done.length; }
  const c = await container(), b = c.getBlockBlobClient(name); const ids = []; for (let i = 0; i < count; i++) ids.push(blockId(i));
  await b.commitBlockList(ids, { blobHTTPHeaders: { blobContentType: mime } });
  return (await b.getProperties()).contentLength;
}
async function readFile(name) {
  if (!/^m\/[a-f0-9]{16}\.(jpg|png|webp)$/.test(String(name || ""))) return null;
  if (cfg().storageMode === "memory") { const m = mem.get(name); return m && m.done ? m.done : null; }
  const c = await container(); try { return await c.getBlockBlobClient(name).downloadToBuffer(); } catch (e) { return null; }
}
async function dropFile(name) {
  if (!/^m\/[a-f0-9]{16}\.(jpg|png|webp|mp4|mov|webm)$/.test(String(name || ""))) return;
  try { if (cfg().storageMode === "memory") mem.delete(name); else { const c = await container(); await c.getBlockBlobClient(name).deleteIfExists(); } } catch (e) { /* bỏ qua */ }
}
// Đường link đọc tạm (SAS, chỉ đọc) để Facebook tự tải ảnh/video về
async function publicUrl(name, ttlMs) {
  if (cfg().storageMode === "memory") return "https://example.invalid/" + name;
  const sb = require("@azure/storage-blob");
  const parts = {}; String(cfg().conn).split(";").forEach((kv) => { const i = kv.indexOf("="); if (i > 0) parts[kv.slice(0, i).trim()] = kv.slice(i + 1).trim(); });
  if (!parts.AccountName || !parts.AccountKey) { const e = new Error("Chuỗi kết nối Storage không có AccountKey nên không tạo được đường link cho Facebook tải tệp."); e.status = 503; throw e; }
  const cred = new sb.StorageSharedKeyCredential(parts.AccountName, parts.AccountKey);
  const c = await container();
  const sas = sb.generateBlobSASQueryParameters({ containerName: CONTAINER, blobName: name, permissions: sb.BlobSASPermissions.parse("r"), startsOn: new Date(Date.now() - 5 * 60000), expiresOn: new Date(Date.now() + (ttlMs || 24 * 3600000)), protocol: sb.SASProtocol.Https }, cred).toString();
  return c.getBlockBlobClient(name).url + "?" + sas;
}


// ---------- xu hướng Reddit (chỉ để lấy ý tưởng, không tải hay đăng lại video của người khác) ----------
const TREND_SUBS = ["cats", "FunnyAnimals", "WhatsWrongWithYourDog"];
async function scanTrends(subs) {
  subs = (Array.isArray(subs) && subs.length ? subs : TREND_SUBS).map((x) => String(x).replace(/^r\//i, "").replace(/[^A-Za-z0-9_]/g, "")).filter(Boolean).slice(0, 6);
  const now = Date.now() / 1000, out = [], errors = [];
  await Promise.all(subs.map(async (sub) => {
    const ac = new AbortController(); const tm = setTimeout(() => ac.abort(), 12000);
    try {
      let j = null, lastStatus = 0;
      for (const base of ["https://www.reddit.com/r/" + sub + "/top.json", "https://old.reddit.com/r/" + sub + "/top.json", "https://api.reddit.com/r/" + sub + "/top"]) {
        try {
          const r = await fetch(base + "?t=day&limit=100&raw_json=1", { signal: ac.signal, headers: { "User-Agent": "web:kh.io.vn-fanpage-trends:1.1 (by /u/khlivotec)", Accept: "application/json" } });
          lastStatus = r.status;
          if (r.ok) { j = await r.json(); break; }
        } catch (e) { if (e.name === "AbortError") throw e; }
      }
      if (!j) { errors.push("r/" + sub + ": Reddit trả " + (lastStatus || "lỗi kết nối")); return; }
      for (const c of (j.data && j.data.children) || []) {
        const d = c.data || {}; if (d.over_18 || d.stickied) continue;
        const rv = (d.media && d.media.reddit_video) || (d.secure_media && d.secure_media.reddit_video);
        if (!d.is_video || !rv) continue;
        const dur = Number(rv.duration) || 0, age = (now - Number(d.created_utc)) / 3600;
        if (!(dur > 0 && dur < 60) || !(age > 0 && age <= 24)) continue;
        const thumb = /^https:\/\//.test(d.thumbnail || "") ? d.thumbnail : "";
        out.push({ id: "rd_" + d.id, sub, title: clip(d.title, 200), link: "https://www.reddit.com" + String(d.permalink || ""), ups: Number(d.ups) || 0, comments: Number(d.num_comments) || 0, hours: Math.round(age * 10) / 10, perHour: Math.round((Number(d.ups) || 0) / Math.max(1, age)), duration: Math.round(dur), thumb, vertical: rv.height > rv.width });
      }
    } catch (e) { errors.push("r/" + sub + ": " + (e.name === "AbortError" ? "quá thời gian" : "lỗi kết nối")); }
    finally { clearTimeout(tm); }
  }));
  out.sort((a, b) => b.perHour - a.perHour);
  return { at: Date.now(), items: out.slice(0, 20), errors };
}

// ---------- Cloudinary: dựng video của bạn thành 9:16, chèn logo và chữ (không cần FFmpeg) ----------
const CLD = () => ({ cloud: String(process.env.CLOUDINARY_CLOUD_NAME || "").trim(), key: String(process.env.CLOUDINARY_API_KEY || "").trim(), secret: String(process.env.CLOUDINARY_API_SECRET || "").trim() });
const cldConfigured = () => { const c = CLD(); return !!(c.cloud && c.key && c.secret); };
function cldMissing() {
  const c = CLD(), miss = [];
  if (!c.cloud) miss.push("CLOUDINARY_CLOUD_NAME"); if (!c.key) miss.push("CLOUDINARY_API_KEY"); if (!c.secret) miss.push("CLOUDINARY_API_SECRET");
  // Tên gõ gần đúng (vd thiếu chữ, thừa dấu cách) để báo cho người dùng
  const near = Object.keys(process.env).filter((k) => /cloud/i.test(k) && !/^CLOUDINARY_(CLOUD_NAME|API_KEY|API_SECRET)$/.test(k)).slice(0, 5);
  return { miss, near };
}
function cldSign(params, secret) {
  const str = Object.keys(params).filter((k) => params[k] !== "" && params[k] != null).sort().map((k) => k + "=" + params[k]).join("&");
  return crypto.createHash("sha1").update(str + secret).digest("hex");
}
async function cldUpload(resource, fileUrl, extra) {
  const c = CLD(); if (!cldConfigured()) { const e = new Error("Chưa cấu hình Cloudinary (CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET)."); e.status = 503; throw e; }
  const params = Object.assign({ timestamp: Math.floor(Date.now() / 1000) }, extra || {});
  const body = new URLSearchParams(); Object.entries(params).forEach(([k, v]) => body.set(k, String(v)));
  body.set("file", fileUrl); body.set("api_key", c.key); body.set("signature", cldSign(params, c.secret));
  const ac = new AbortController(); const tm = setTimeout(() => ac.abort(), 40000);
  try {
    const r = await fetch("https://api.cloudinary.com/v1_1/" + encodeURIComponent(c.cloud) + "/" + resource + "/upload", { method: "POST", body, signal: ac.signal });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) { const e = new Error("Cloudinary: " + clip((j.error && j.error.message) || ("lỗi " + r.status), 240)); e.status = r.status === 401 ? 503 : 502; throw e; }
    return j;
  } catch (e) {
    if (e && e.name === "AbortError") { const x = new Error("Cloudinary nhận tệp quá lâu, thử lại hoặc dùng video ngắn/nhẹ hơn."); x.status = 504; throw x; }
    throw e;
  } finally { clearTimeout(tm); }
}
// Chữ trong lớp l_text: mã hoá URL, riêng dấu phẩy và gạch chéo phải mã hoá 2 lần; bỏ emoji vì font không vẽ được
function cldText(t) {
  const clean = String(t || "").replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, "").replace(/\s+/g, " ").trim().slice(0, 80);
  return encodeURIComponent(clean).replace(/%2C/g, "%252C").replace(/%2F/g, "%252F");
}
function cldTransform(opt) {
  opt = opt || {};
  const steps = ["c_fill,w_1080,h_1920,g_" + (opt.gravity || "auto")];
  const txt = cldText(opt.overlay);
  if (txt) steps.push("l_text:Arial_64_bold:" + txt + ",co_white,b_rgb:00000099,w_960,c_fit", "fl_layer_apply,g_north,y_220");
  if (opt.logo) steps.push("l_" + opt.logo.replace(/\//g, ":") + ",w_200", "fl_layer_apply,g_south_east,x_40,y_120,o_90");
  steps.push("vc_h264,ac_aac,q_auto");
  return steps.join("/");
}
function cldVideoUrl(publicId, opt) {
  return "https://res.cloudinary.com/" + encodeURIComponent(CLD().cloud) + "/video/upload/" + cldTransform(opt) + "/" + publicId + ".mp4";
}
function isCldUrl(u) { const c = CLD(); return !!c.cloud && String(u || "").indexOf("https://res.cloudinary.com/" + encodeURIComponent(c.cloud) + "/video/upload/") === 0 && String(u).length < 2000; }
// Kiểm tra bản dựng: { ready: true } | { ready: false, processing: true } | { ready: false, status, why }
async function cldCheck(url) {
  const ac = new AbortController(); const tm = setTimeout(() => ac.abort(), 15000);
  try {
    const r = await fetch(url, { method: "HEAD", signal: ac.signal });
    if (r.ok) return { ready: true };
    const why = (r.headers && r.headers.get && r.headers.get("x-cld-error")) || "";
    if (r.status === 423 || r.status >= 500 || /processing|in progress|async|eager/i.test(why)) return { ready: false, processing: true, why };
    return { ready: false, status: r.status, why: clip(why, 240) };
  } catch (e) { return { ready: false, processing: true, why: "" }; }
  finally { clearTimeout(tm); }
}
async function cldWarm(url, ms) {
  const end = Date.now() + (ms || 30000); let last = { ready: false, processing: true };
  while (Date.now() < end) {
    last = await cldCheck(url);
    if (last.ready || !last.processing) return last;
    await new Promise((r) => setTimeout(r, 3000));
  }
  return last;
}


// ---------- xu hướng YouTube Shorts (YouTube Data API v3, cần YT_API_KEY) ----------
const YT_KW = () => String(process.env.YT_TREND_KEYWORDS || "mèo hài hước, chó hài hước, sen và boss, mèo lầy, chó lầy").split(",").map((x) => x.trim()).filter(Boolean).slice(0, 5);
function isoDur(d) { const m = String(d || "").match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/); return m ? (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) : 0; }
// Làm sạch khóa dán vào Azure: bỏ ngoặc, dấu cách, "YT_API_KEY=" thừa; tách đúng đoạn AIza… nếu có
function cleanKey(v) {
  const raw = String(v || "").replace(/^\s*[A-Z_]+\s*=\s*/, "").replace(/["'`\s]/g, "");
  const m = raw.match(/AIza[0-9A-Za-z_\-]{35}/);
  return m ? m[0] : raw;
}
const keyHint = (k) => k ? k.slice(0, 4) + "…" + k.slice(-4) + " (" + k.length + " ký tự)" : "trống";
function ytReason(j, status) {
  const e = (j && j.error) || {}, reasons = [].concat((e.errors || []).map((x) => x.reason), (e.details || []).map((x) => x.reason)).filter(Boolean).join(",");
  const msg = String(e.message || "");
  if (/API_KEY_INVALID|keyInvalid|API key not valid/i.test(reasons + msg)) return { code: "invalid", text: "khóa không hợp lệ (sai hoặc thiếu ký tự, hoặc đã bị xóa)" };
  if (/SERVICE_DISABLED|accessNotConfigured|has not been used|is disabled/i.test(reasons + msg)) return { code: "disabled", text: "dự án Google của khóa chưa bật YouTube Data API v3" };
  if (/REFERRER|IP_ADDRESS|blocked|API_KEY_SERVICE_BLOCKED/i.test(reasons + msg)) return { code: "blocked", text: "khóa đang bị giới hạn (Application restrictions phải là None, API restrictions phải có YouTube Data API v3)" };
  if (/quota|rateLimit/i.test(reasons + msg) || status === 429) return { code: "quota", text: "hết lượt miễn phí hôm nay, mai quét lại" };
  return { code: "other", text: clip(msg || ("lỗi " + status), 120) };
}
async function testYtKey(k) {
  k = cleanKey(k);
  if (!k) return { ok: false, text: "chưa nhập khóa" };
  if (/^EA[A-Za-z0-9]{50,}$/.test(k)) return { ok: false, text: "đây là token Facebook (bắt đầu bằng EA…), không phải khóa YouTube. Khóa YouTube bắt đầu bằng AIza và dài 39 ký tự" };
  try {
    const ac = new AbortController(); const tm = setTimeout(() => ac.abort(), 10000);
    const r = await fetch("https://www.googleapis.com/youtube/v3/videos?part=id&id=dQw4w9WgXcQ&key=" + encodeURIComponent(k), { signal: ac.signal });
    clearTimeout(tm);
    const j = await r.json().catch(() => ({}));
    if (r.ok && !j.error) return { ok: true, key: k };
    return { ok: false, text: ytReason(j, r.status).text };
  } catch (e) { return { ok: false, text: "không kết nối được tới Google, thử lại" }; }
}
async function scanYouTube(stored) {
  const names = ["YT_API_KEY", "GOOGLE_API_KEY", "GEMINI_API_KEY"];
  const keys = []; if (stored) keys.push({ n: "Khóa đã lưu trong tool", k: cleanKey(stored) });
  names.forEach((n) => { const k = cleanKey(process.env[n]); if (k && keys.every((x) => x.k !== k)) keys.push({ n, k }); });
  if (!keys.length) return { items: [], errors: [], off: true };
  const since = new Date(Date.now() - 24 * 3600000).toISOString();
  const get = async (url) => {
    const ac = new AbortController(); const tm = setTimeout(() => ac.abort(), 12000);
    try { const r = await fetch(url, { signal: ac.signal }); const j = await r.json().catch(() => ({})); if (!r.ok || j.error) { const e = new Error("yt"); e.why = ytReason(j, r.status); throw e; } return j; }
    finally { clearTimeout(tm); }
  };
  // Chọn khóa dùng được: thử một lệnh tìm rẻ với từng khóa
  let key = null; const tried = [];
  for (const c of keys) {
    try { await get("https://www.googleapis.com/youtube/v3/videos?part=id&id=dQw4w9WgXcQ&key=" + encodeURIComponent(c.k)); key = c.k; break; }
    catch (e) { tried.push(c.n + " " + keyHint(c.k) + ": " + (e.why ? e.why.text : "không kết nối được")); if (e.why && e.why.code === "quota") { key = null; break; } }
  }
  if (!key) {
    const fbLike = keys.find((c) => /^EA[A-Za-z0-9]{50,}$/.test(c.k));
    if (fbLike) return { items: [], errors: ["YouTube chưa quét được: " + fbLike.n + " đang chứa token Facebook (bắt đầu bằng EA…), không phải khóa YouTube. Khóa YouTube bắt đầu bằng AIza và dài 39 ký tự, lấy ở console.cloud.google.com/apis/credentials"] };
    return { items: [], errors: ["YouTube chưa quét được. " + tried.join(". ")] };
  }
  const ids = new Set(), errors = [];
  await Promise.all(YT_KW().map(async (q) => {
    try {
      const j = await get("https://www.googleapis.com/youtube/v3/search?part=id&type=video&videoDuration=short&order=viewCount&maxResults=30&safeSearch=strict&regionCode=VN&relevanceLanguage=vi&publishedAfter=" + encodeURIComponent(since) + "&q=" + encodeURIComponent(q) + "&key=" + encodeURIComponent(key));
      for (const it of j.items || []) if (it.id && it.id.videoId) ids.add(it.id.videoId);
    } catch (e) { if (!errors.length) errors.push("YouTube: " + (e.why ? e.why.text : "lỗi kết nối")); }
  }));
  const list = Array.from(ids), out = [], now = Date.now();
  for (let i = 0; i < list.length; i += 50) {
    try {
      const j = await get("https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails,statistics&id=" + list.slice(i, i + 50).join(",") + "&key=" + encodeURIComponent(key));
      for (const v of j.items || []) {
        const dur = isoDur(v.contentDetails && v.contentDetails.duration), age = (now - Date.parse(v.snippet && v.snippet.publishedAt)) / 3600000;
        if (!(dur > 0 && dur <= 60) || !(age > 0 && age <= 24)) continue;
        // Chỉ lấy clip Việt Nam: tiêu đề/tên kênh có chữ tiếng Việt có dấu, hoặc ngôn ngữ khai báo là tiếng Việt
        const sn = v.snippet || {}, lang = String(sn.defaultAudioLanguage || sn.defaultLanguage || "").toLowerCase();
        const viText = /[ăâđêôơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/i.test(String(sn.title || "") + " " + String(sn.channelTitle || "") + " " + String(sn.description || "").slice(0, 300));
        if (!(lang.indexOf("vi") === 0 || viText)) continue;
        const st = v.statistics || {}, views = Number(st.viewCount) || 0, th = v.snippet.thumbnails || {};
        out.push({ id: "yt_" + v.id, src: "yt", sub: clip(v.snippet.channelTitle, 60), title: clip(v.snippet.title, 200), link: "https://www.youtube.com/shorts/" + v.id,
          ups: views, comments: Number(st.commentCount) || 0, likes: Number(st.likeCount) || 0, hours: Math.round(age * 10) / 10, perHour: Math.round(views / Math.max(1, age)),
          duration: dur, thumb: ((th.medium || th.default || {}).url || "").replace(/^http:/, "https:"), vertical: true });
      }
    } catch (e) { errors.push("YouTube: " + (e.why ? e.why.text : "lỗi kết nối")); }
  }
  out.sort((a, b) => b.perHour - a.perHour);
  return { items: out.slice(0, 15), errors };
}
function cleanRedditItems(arr) {
  return (Array.isArray(arr) ? arr : []).slice(0, 20).map((x) => ({
    id: clip(x.id, 40), src: "rd", sub: clip(x.sub, 40).replace(/[^A-Za-z0-9_]/g, ""), title: clip(x.title, 200),
    link: /^https:\/\/www\.reddit\.com\/r\//.test(String(x.link || "")) ? clip(x.link, 300) : "",
    ups: Math.max(0, Number(x.ups) || 0), comments: Math.max(0, Number(x.comments) || 0), hours: Math.max(0, Number(x.hours) || 0),
    perHour: Math.max(0, Number(x.perHour) || 0), duration: Math.max(0, Number(x.duration) || 0),
    thumb: /^https:\/\/[a-z0-9.-]*(redd\.it|redditmedia\.com)\//i.test(String(x.thumb || "")) ? clip(x.thumb, 500) : "", vertical: !!x.vertical
  })).filter((x) => x.title);
}
// Gộp: YouTube (nếu có khóa) + Reddit (ưu tiên kết quả trình duyệt gửi lên, không có thì máy chủ tự gọi)
async function scanAll(browser, stored) {
  const yt = await scanYouTube(stored);
  let rd;
  const bItems = cleanRedditItems(browser && browser.items);
  if (bItems.length) rd = { items: bItems, errors: [] };
  else { rd = await scanTrends(); rd.items.forEach((x) => { x.src = "rd"; }); }
  const errs = [].concat(yt.errors, rd.items.length ? [] : rd.errors.length ? ["Reddit đang chặn máy chủ, bỏ qua nguồn này"] : []);
  if (yt.off) errs.push("Chưa có YT_API_KEY nên chưa quét YouTube Shorts");
  return { at: Date.now(), items: yt.items.concat(rd.items).slice(0, 25), errors: errs, ytOff: !!yt.off };
}

module.exports = { readFile, cldTransform, cldCheck, testYtKey, keyHint, cldMissing, cleanKey, scanAll, scanYouTube, cleanRedditItems, scanTrends, TREND_SUBS, cldConfigured, cldUpload, cldVideoUrl, isCldUrl, cldWarm, DEFAULT_PROFILE, load, save, cleanProfile, lint, ensureHashtags, aiWrite, aiIdeas, aiAnalyze, fbConfigured, pageInfo, checkFbPermissions, REQUIRED_FB_SCOPES, postLink, publishText, publishPhoto, reelStart, reelUpload, reelStatus, reelFinish, fetchMetrics, goldenHours, nextGolden, MIME, LIM, magicOk, stage, commit, dropFile, publicUrl, clip, rid, VN };
