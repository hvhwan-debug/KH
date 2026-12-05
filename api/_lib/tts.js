// Giọng đọc tiếng Việt cho video thuyết minh. Ưu tiên Azure Speech (giọng thần kinh vi-VN), sau đó Azure OpenAI TTS, sau đó OpenAI TTS.
// Cấu hình: GEMINI_API_KEY (Google AI Studio, tuỳ chọn GEMINI_TTS_MODEL, GEMINI_TTS_VOICE, GEMINI_TTS_VOICE_MALE), hoặc AZURE_SPEECH_KEY + AZURE_SPEECH_REGION (tuỳ chọn AZURE_SPEECH_VOICE), hoặc AZURE_OPENAI_ENDPOINT + AZURE_OPENAI_KEY + AZURE_OPENAI_TTS_DEPLOYMENT, hoặc OPENAI_API_KEY.
const E = process.env;
// Giọng đọc có thể nằm ở tài nguyên Azure OpenAI khác vùng với AI soạn bài: ưu tiên AZURE_OPENAI_TTS_ENDPOINT / AZURE_OPENAI_TTS_KEY
const AZ_EP = E.AZURE_OPENAI_TTS_ENDPOINT || E.AZURE_OPENAI_ENDPOINT, AZ_KEY = E.AZURE_OPENAI_TTS_KEY || E.AZURE_OPENAI_KEY;
function providers() {
  const l = [];
  if (E.GEMINI_API_KEY || E.GOOGLE_API_KEY) l.push("gemini");
  if (AZ_EP && AZ_KEY && E.AZURE_OPENAI_TTS_DEPLOYMENT) l.push("azure-openai");
  if (E.AZURE_SPEECH_KEY && E.AZURE_SPEECH_REGION) l.push("azure-speech");
  if (E.OPENAI_API_KEY) l.push("openai");
  return l;
}
function provider() {
  if (E.GEMINI_API_KEY || E.GOOGLE_API_KEY) return "gemini";
  if (AZ_EP && AZ_KEY && E.AZURE_OPENAI_TTS_DEPLOYMENT) return "azure-openai";
  if (E.AZURE_SPEECH_KEY && E.AZURE_SPEECH_REGION) return "azure-speech";
  if (E.OPENAI_API_KEY) return "openai";
  return "";
}
const esc = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
async function post(url, headers, body, isJson, ms) {
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), ms || 40000);
  try {
    const r = await fetch(url, { method: "POST", signal: ac.signal, headers, body: isJson ? JSON.stringify(body) : body });
    if (!r.ok) { const e = new Error("tts " + r.status); e.status = r.status; throw e; }
    return Buffer.from(await r.arrayBuffer());
  } catch (e) { if (e && e.name === "AbortError") { const x = new Error("timeout"); x.status = 504; throw x; } throw e; }
  finally { clearTimeout(t); }
}
// Chuẩn hoá để giọng đọc tự nhiên: viết tắt đọc thành chữ, ký hiệu thành lời
function say(x) {
  return String(x || "").replace(/\*\*/g, "").replace(/\bPC\b/g, "pi xi").replace(/\bGT\b/g, "gờ tê").replace(/\bSR\b/g, "ét rờ").replace(/\bKRF\b/g, "ca rô phi").replace(/\bLVT\b/g, "li vô téc")
    .replace(/(\d+)\s*%/g, "$1 phần trăm").replace(/(\d+)\s*[-–]\s*(\d+)/g, "$1 đến $2").replace(/\s*[–—]\s*/g, ", ").replace(/\s*\/\s*/g, " trên ").replace(/[“”"()\[\]]/g, "").replace(/\s+/g, " ").trim();
}
// Gemini trả PCM 16-bit 24kHz mono: bọc thêm tiêu đề WAV để trình duyệt giải mã được
function wav(pcm, sr) {
  const h = Buffer.alloc(44); h.write("RIFF", 0); h.writeUInt32LE(36 + pcm.length, 4); h.write("WAVEfmt ", 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(sr, 24); h.writeUInt32LE(sr * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write("data", 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}
// voice: "female" | "male"; rate: 0.8..1.3
async function speakWith(p, text, o) {
  o = o || {}; text = say(text).slice(0, 3200);
  // gpt-4o-mini-tts chỉ nhận khoảng 2000 token mỗi lần: lời dài thì cắt theo câu rồi nối các đoạn mp3
  if ((p === "azure-openai" || p === "openai") && text.length > 850) {
    const sens = text.split(/(?<=[.!?…])\s+/), parts = []; let cur = "";
    sens.forEach((x) => { if (cur && (cur + " " + x).length > 850) { parts.push(cur); cur = x; } else cur = cur ? cur + " " + x : x; }); if (cur) parts.push(cur);
    const bufs = []; for (const c of parts) bufs.push(await speakWith(p, c, o));
    const out = Buffer.concat(bufs); out.mime = "audio/mpeg"; return out;
  }
  if (!text) throw Object.assign(new Error("empty"), { status: 400 });
  const male = o.voice === "male", rate = Math.max(0.7, Math.min(1.4, Number(o.rate) || 1));
  if (p === "gemini") {
    const key = E.GEMINI_API_KEY || E.GOOGLE_API_KEY, model = E.GEMINI_TTS_MODEL || "gemini-2.5-flash-preview-tts", vn = (male ? E.GEMINI_TTS_VOICE_MALE : E.GEMINI_TTS_VOICE) || (male ? "Charon" : "Kore");
    const pace = rate < 0.95 ? "chậm rãi" : rate > 1.05 ? "nhanh hơn một chút" : "nhịp vừa phải";
    const AC = { bac: "giọng miền Bắc chuẩn (Hà Nội)", nam: "giọng miền Nam chuẩn (Sài Gòn)", trung: "giọng miền Trung (Đà Nẵng)" }, ac = AC[o.accent] || AC.bac;
    const prompt = "Đọc bằng tiếng Việt, " + (male ? "giọng nam" : "giọng nữ") + " " + ac + ", theo phong cách giảng viên dẫn bài giảng trực tuyến chuyên nghiệp: giọng ấm, trầm vừa, rõ ràng đủ dấu thanh, tự tin và gần gũi như đang trò chuyện với một học viên, " + pace + ". Nhấn nhẹ vào từ khoá và con số quan trọng, ngắt nghỉ ngắn tự nhiên giữa các ý và khoảng lặng ngắn sau câu hỏi để người học kịp suy nghĩ, lên giọng nhẹ ở câu hỏi, hạ giọng ở câu chốt ý, không đọc đều đều như máy và không quá kịch tính. Giữ nguyên MỘT chất giọng và một âm sắc từ đầu đến cuối, không đổi vùng miền: " + text;
    const mk = (cfg) => ({ contents: [{ parts: [{ text: prompt }] }], generationConfig: Object.assign({ responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: vn } } } }, cfg) });
    const url = "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent", hd = { "x-goog-api-key": key, "Content-Type": "application/json" };
    let buf; try { buf = await post(url, hd, mk({ temperature: 0.2, seed: 7 }), true, 90000); } catch (e) { if (e && e.status === 400) buf = await post(url, hd, mk({}), true, 90000); else throw e; }
    let d = null; try { d = JSON.parse(buf.toString("utf8")); } catch (e) { d = null; }
    const part = d && d.candidates && d.candidates[0] && d.candidates[0].content && d.candidates[0].content.parts && d.candidates[0].content.parts.find((x) => x.inlineData && x.inlineData.data);
    if (!part) throw Object.assign(new Error("empty audio"), { status: 502 });
    const m = /rate=(\d+)/.exec(part.inlineData.mimeType || ""), out = wav(Buffer.from(part.inlineData.data, "base64"), m ? Number(m[1]) : 24000); out.mime = "audio/wav"; return out;
  }
  if (p === "azure-speech") {
    const voice = (male ? E.AZURE_SPEECH_VOICE_MALE : E.AZURE_SPEECH_VOICE) || (male ? "vi-VN-NamMinhNeural" : "vi-VN-HoaiMyNeural");
    const ssml = '<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="vi-VN"><voice name="' + voice + '"><prosody rate="' + Math.round((rate - 1) * 100 - 3) + '%">' + esc(text).replace(/([.!…])\s+/g, '$1<break time="420ms"/> ').replace(/(\?)\s+/g, '$1<break time="700ms"/> ').replace(/([,;:])\s+/g, '$1<break time="160ms"/> ') + "</prosody></voice></speak>";
    return post("https://" + E.AZURE_SPEECH_REGION + ".tts.speech.microsoft.com/cognitiveservices/v1", { "Ocp-Apim-Subscription-Key": E.AZURE_SPEECH_KEY, "Content-Type": "application/ssml+xml", "X-Microsoft-OutputFormat": "audio-24khz-96kbitrate-mono-mp3", "User-Agent": "kh-slides" }, ssml, false);
  }
  const voice = male ? "onyx" : "nova", instr = "Đọc tiếng Việt chuẩn giọng " + (male ? "nam" : "nữ") + ", ấm áp, rõ ràng, tốc độ vừa phải như giảng viên đào tạo bán hàng.";
  if (p === "azure-openai") {
    const ep = AZ_EP.replace(/\/+$/, "");
    return post(ep + "/openai/deployments/" + encodeURIComponent(E.AZURE_OPENAI_TTS_DEPLOYMENT) + "/audio/speech?api-version=2025-03-01-preview", { "api-key": AZ_KEY, "Content-Type": "application/json" }, { model: E.AZURE_OPENAI_TTS_DEPLOYMENT, input: text, voice, speed: rate, response_format: "mp3", instructions: instr }, true);
  }
  if (p === "openai") {
    const m = E.OPENAI_TTS_MODEL || "gpt-4o-mini-tts", body = { model: m, input: text, voice, response_format: "mp3" };
    if (/tts-1/.test(m)) body.speed = rate; else body.instructions = instr;
    return post("https://api.openai.com/v1/audio/speech", { Authorization: "Bearer " + E.OPENAI_API_KEY, "Content-Type": "application/json" }, body, true);
  }
  throw Object.assign(new Error("none"), { status: 503 });
}


// Thử lần lượt các giọng đã cấu hình: Gemini lỗi hoặc hết lượt thì chuyển sang Azure Speech, rồi Azure OpenAI, OpenAI.
// Giọng bị lỗi được cho nghỉ 60 giây để các slide sau không phải chờ lại.
const cool = {};
async function speak(text, o) {
  const all = providers(); if (!all.length) throw Object.assign(new Error("none"), { status: 503 });
  const now = Date.now(), ready = all.filter((x) => !(cool[x] > now)), order = ready.length ? ready : all;
  let last = null;
  for (const p of order) {
    try { const b = await speakWith(p, text, o); if (!b.mime) b.mime = "audio/mpeg"; b.provider = p; return b; }
    catch (e) { last = e; last.provider = p; if (e && e.status === 400 && /empty/.test(String(text))) throw e; cool[p] = Date.now() + 60000; try { console.log("tts " + p + " lỗi", e && e.status, e && e.message); } catch (x) { /* bỏ qua */ } }
  }
  throw last;
}
module.exports = { provider, providers, speak };
