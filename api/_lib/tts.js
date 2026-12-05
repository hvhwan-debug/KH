// Giọng đọc tiếng Việt cho video thuyết minh. Ưu tiên Azure Speech (giọng thần kinh vi-VN), sau đó Azure OpenAI TTS, sau đó OpenAI TTS.
// Cấu hình: AZURE_SPEECH_KEY + AZURE_SPEECH_REGION (tuỳ chọn AZURE_SPEECH_VOICE), hoặc AZURE_OPENAI_ENDPOINT + AZURE_OPENAI_KEY + AZURE_OPENAI_TTS_DEPLOYMENT, hoặc OPENAI_API_KEY.
const E = process.env;
function provider() {
  if (E.AZURE_SPEECH_KEY && E.AZURE_SPEECH_REGION) return "azure-speech";
  if (E.AZURE_OPENAI_ENDPOINT && E.AZURE_OPENAI_KEY && E.AZURE_OPENAI_TTS_DEPLOYMENT) return "azure-openai";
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
// voice: "female" | "male"; rate: 0.8..1.3
async function speak(text, o) {
  o = o || {}; text = say(text).slice(0, 1500);
  if (!text) throw Object.assign(new Error("empty"), { status: 400 });
  const male = o.voice === "male", rate = Math.max(0.7, Math.min(1.4, Number(o.rate) || 1)), p = provider();
  if (p === "azure-speech") {
    const voice = (male ? E.AZURE_SPEECH_VOICE_MALE : E.AZURE_SPEECH_VOICE) || (male ? "vi-VN-NamMinhNeural" : "vi-VN-HoaiMyNeural");
    const ssml = '<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="vi-VN"><voice name="' + voice + '"><prosody rate="' + Math.round((rate - 1) * 100) + '%">' + esc(text) + "</prosody></voice></speak>";
    return post("https://" + E.AZURE_SPEECH_REGION + ".tts.speech.microsoft.com/cognitiveservices/v1", { "Ocp-Apim-Subscription-Key": E.AZURE_SPEECH_KEY, "Content-Type": "application/ssml+xml", "X-Microsoft-OutputFormat": "audio-24khz-96kbitrate-mono-mp3", "User-Agent": "kh-slides" }, ssml, false);
  }
  const voice = male ? "onyx" : "nova", instr = "Đọc tiếng Việt chuẩn giọng " + (male ? "nam" : "nữ") + ", ấm áp, rõ ràng, tốc độ vừa phải như giảng viên đào tạo bán hàng.";
  if (p === "azure-openai") {
    const ep = E.AZURE_OPENAI_ENDPOINT.replace(/\/+$/, "");
    return post(ep + "/openai/deployments/" + encodeURIComponent(E.AZURE_OPENAI_TTS_DEPLOYMENT) + "/audio/speech?api-version=2025-03-01-preview", { "api-key": E.AZURE_OPENAI_KEY, "Content-Type": "application/json" }, { model: E.AZURE_OPENAI_TTS_DEPLOYMENT, input: text, voice, speed: rate, response_format: "mp3", instructions: instr }, true);
  }
  if (p === "openai") {
    const m = E.OPENAI_TTS_MODEL || "gpt-4o-mini-tts", body = { model: m, input: text, voice, response_format: "mp3" };
    if (/tts-1/.test(m)) body.speed = rate; else body.instructions = instr;
    return post("https://api.openai.com/v1/audio/speech", { Authorization: "Bearer " + E.OPENAI_API_KEY, "Content-Type": "application/json" }, body, true);
  }
  throw Object.assign(new Error("none"), { status: 503 });
}
module.exports = { provider, speak };
