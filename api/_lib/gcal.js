// Google Calendar: tự tạo 1 sự kiện trên lịch chung của công ty cho MỖI chương trình đào tạo (gcalEventId lưu trên chính
// chương trình, xem programs.js), rồi thêm/bớt người tham gia làm khách mời khi họ đăng ký/huỷ đăng ký.
// Dùng CHUNG tài khoản dịch vụ (service account) với Google Drive (GOOGLE_SERVICE_ACCOUNT_JSON) — chỉ cần quản trị viên
// CHIA SẺ lịch đích (GCAL_CALENDAR_ID) cho email của tài khoản dịch vụ đó, quyền "Thực hiện thay đổi đối với sự kiện".
// Không bắt buộc: nếu chưa cấu hình, hệ thống bỏ qua phần lịch (không chặn đăng ký/huỷ).
//
// GIỚI HẠN CỦA GOOGLE (không phải lỗi code): một service account THUẦN TUÝ (không "giả danh" ai) có thể tạo/sửa sự kiện
// lịch bình thường, nhưng KHÔNG thể tự tạo link Google Meet — Google trả lỗi "Invalid conference type value". Để tạo được
// Meet, service account phải được cấp "domain-wide delegation" (Google Workspace Admin > Bảo mật > Kiểm soát API > Uỷ
// quyền trên toàn miền) với phạm vi scope ở trên, RỒI đặt biến môi trường GCAL_IMPERSONATE = email một người dùng Google
// Workspace thật (vd: admin hoặc người phụ trách) để tài khoản dịch vụ "đóng vai" người đó khi gọi API tạo Meet.
const crypto = require("crypto");

const SCOPE = "https://www.googleapis.com/auth/calendar";
const TZ = "Asia/Ho_Chi_Minh";
let cached = { token: "", exp: 0 };

function loadKey() {
  const raw = String(process.env.GOOGLE_SERVICE_ACCOUNT_JSON || "").trim();
  if (!raw) return null;
  let txt = raw;
  if (raw[0] !== "{") { try { txt = Buffer.from(raw, "base64").toString("utf8"); } catch (e) { return null; } }
  try {
    const k = JSON.parse(txt);
    if (!k.client_email || !k.private_key) return null;
    return { email: k.client_email, key: String(k.private_key).replace(/\\n/g, "\n"), tokenUri: k.token_uri || "https://oauth2.googleapis.com/token" };
  } catch (e) { return null; }
}
function calendarId() { return String(process.env.GCAL_CALENDAR_ID || "").trim(); }
function impersonate() { return String(process.env.GCAL_IMPERSONATE || "").trim(); } // email thật để "giả danh" khi tạo Meet (xem ghi chú phía trên)
function ready() { return !!(loadKey() && calendarId()); }
function serviceEmail() { const k = loadKey(); return k ? k.email : ""; }

const b64u = (b) => Buffer.from(b).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
async function getToken() {
  const now = Math.floor(Date.now() / 1000);
  if (cached.token && cached.exp - 60 > now) return cached.token;
  const k = loadKey();
  if (!k) throw new Error("Chưa cấu hình GOOGLE_SERVICE_ACCOUNT_JSON.");
  const sub = impersonate();
  const head = b64u(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = b64u(JSON.stringify(Object.assign({ iss: k.email, scope: SCOPE, aud: k.tokenUri, iat: now, exp: now + 3600 }, sub ? { sub } : {})));
  const sig = b64u(crypto.createSign("RSA-SHA256").update(head + "." + claim).sign(k.key));
  const r = await fetch(k.tokenUri, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: "grant_type=" + encodeURIComponent("urn:ietf:params:oauth:grant-type:jwt-bearer") + "&assertion=" + head + "." + claim + "." + sig });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error("Không xác thực được với Google Calendar (" + (j.error_description || j.error || r.status) + ").");
  cached = { token: j.access_token, exp: now + (j.expires_in || 3600) };
  return cached.token;
}
async function apiErr(r) {
  const j = await r.json().catch(() => ({}));
  const e = (j && j.error) || {}, msg = e.message || ("HTTP " + r.status);
  if (r.status === 404) return "Không thấy lịch (kiểm tra GCAL_CALENDAR_ID).";
  if (r.status === 403) return "Chưa có quyền ghi vào lịch này (" + msg + "). Hãy chia sẻ lịch cho " + serviceEmail() + ", quyền \"Thực hiện thay đổi đối với sự kiện\".";
  // Lỗi đặc trưng khi tài khoản dịch vụ chưa được "uỷ quyền trên toàn miền" (domain-wide delegation) để tạo Google Meet.
  if (/invalid conference type/i.test(msg)) return "Google từ chối tạo Meet (" + msg + "). Tài khoản dịch vụ cần được cấp \"domain-wide delegation\" trong Google Workspace Admin" + (impersonate() ? "" : ", và cần đặt biến môi trường GCAL_IMPERSONATE = email một người dùng Workspace thật để giả danh khi gọi API") + ".";
  return msg;
}
function evTime(ms) { return { dateTime: new Date(ms).toISOString(), timeZone: TZ }; }
// Google tạo link Meet KHÔNG đồng bộ: ngay sau khi gửi yêu cầu, sự kiện trả về có thể đang ở trạng thái
// conferenceData.createRequest.status.statusCode = "pending" (chưa có hangoutLink/entryPoints). Đọc kết quả ngay lúc đó
// gần như luôn ra chuỗi rỗng dù không có lỗi gì. Hàm này đợi và đọc lại sự kiện vài lần cho tới khi Google cấp xong link.
function meetLinkOf(ev) { return (ev && (ev.hangoutLink || ((ev.conferenceData && ev.conferenceData.entryPoints || []).find((e) => e.entryPointType === "video") || {}).uri)) || ""; }
function pendingConf(ev) { return !!(ev && ev.conferenceData && ev.conferenceData.createRequest && ev.conferenceData.createRequest.status && ev.conferenceData.createRequest.status.statusCode === "pending"); }
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
async function waitMeetLink(eventId, ev) {
  let link = meetLinkOf(ev);
  for (let i = 0; !link && pendingConf(ev) && i < 4; i++) { await sleep(1200); ev = await getEvent(eventId); link = meetLinkOf(ev); }
  return link;
}
// Chỉ ĐỌC (không yêu cầu tạo gì) xem sự kiện đã có sẵn link Meet chưa — dùng khi quản trị viên TỰ TAY bấm
// "Thêm Google Meet" ngay trên sự kiện đó trong Google Calendar (tài khoản người dùng thật không bị giới hạn
// như service account chưa có domain-wide delegation). Đọc sự kiện không cần quyền đặc biệt gì thêm.
async function readMeetLink(eventId) { return meetLinkOf(await getEvent(eventId)); }

// Tạo sự kiện mới (chưa có khách mời) cho MỘT chương trình — gọi một lần, lưu eventId lại để dùng cho các lần đăng ký sau.
// withMeet=true: xin Google tự sinh kèm link Google Meet (conferenceData) — dùng cho chương trình đào tạo trực tuyến.
async function createEvent({ summary, description, location, start, end, withMeet }) {
  const t = await getToken(), calId = calendarId();
  const baseBody = () => ({ summary: String(summary || "").slice(0, 500), description: String(description || "").slice(0, 3000), location: String(location || "").slice(0, 300),
    start: evTime(start), end: evTime(end || start + 90 * 60000), guestsCanInviteOthers: false, guestsCanSeeOtherGuests: false });
  async function insert(withConf) {
    const body = baseBody();
    if (withConf) body.conferenceData = { createRequest: { requestId: "pg-" + Date.now() + "-" + Math.random().toString(36).slice(2), conferenceSolutionKey: { type: "hangoutsMeet" } } };
    const r = await fetch("https://www.googleapis.com/calendar/v3/calendars/" + encodeURIComponent(calId) + "/events?sendUpdates=none" + (withConf ? "&conferenceDataVersion=1" : ""),
      { method: "POST", headers: { Authorization: "Bearer " + t, "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (!r.ok) throw new Error(await apiErr(r));
    return r.json();
  }
  let ev, meetError = "";
  if (withMeet) {
    // Google có thể từ chối NGUYÊN CẢ YÊU CẦU tạo sự kiện khi kèm conferenceData mà tài khoản dịch vụ chưa đủ quyền
    // (lỗi "Invalid conference type value") — nếu để vậy, sự kiện sẽ KHÔNG được tạo luôn chứ không phải chỉ thiếu Meet.
    // Nên khi lần thử có Meet thất bại, thử lại NGAY một lần KHÔNG kèm Meet để sự kiện vẫn chắc chắn lên lịch.
    try { ev = await insert(true); }
    catch (e) { meetError = String((e && e.message) || e); ev = await insert(false); }
  } else {
    ev = await insert(false);
  }
  const meetLink = (withMeet && !meetError) ? await waitMeetLink(ev.id, ev) : "";
  return { id: ev.id, htmlLink: ev.htmlLink || "", meetLink, meetError: meetError || (withMeet && !meetLink ? "Google không cấp link Meet." : "") };
}
async function getEvent(eventId) {
  const t = await getToken(), calId = calendarId();
  // QUAN TRỌNG: phải kèm conferenceDataVersion=1 khi ĐỌC sự kiện, không riêng lúc tạo/sửa — thiếu tham số này thì Google
  // lược bỏ hẳn trường conferenceData khỏi kết quả trả về, nên dù sự kiện đã có link Meet (kể cả do ai đó tự thêm tay
  // trên Google Calendar) hệ thống vẫn đọc ra rỗng, tưởng là chưa có.
  const r = await fetch("https://www.googleapis.com/calendar/v3/calendars/" + encodeURIComponent(calId) + "/events/" + encodeURIComponent(eventId) + "?conferenceDataVersion=1", { headers: { Authorization: "Bearer " + t } });
  if (r.status === 404 || r.status === 410) return null; // sự kiện đã bị xoá trên Google (ai đó xoá tay) — nơi gọi sẽ tạo lại
  if (!r.ok) throw new Error(await apiErr(r));
  return r.json();
}
async function patchAttendees(eventId, attendees) {
  const t = await getToken(), calId = calendarId();
  const r = await fetch("https://www.googleapis.com/calendar/v3/calendars/" + encodeURIComponent(calId) + "/events/" + encodeURIComponent(eventId) + "?sendUpdates=none",
    { method: "PATCH", headers: { Authorization: "Bearer " + t, "Content-Type": "application/json" }, body: JSON.stringify({ attendees }) });
  if (!r.ok) throw new Error(await apiErr(r));
  return r.json();
}
// Đổi giờ sự kiện đã tạo (khi quản trị viên đổi thời gian chương trình); sendUpdates=none vì thư báo do hệ thống gửi riêng.
async function patchTime(eventId, start, end) {
  const t = await getToken(), calId = calendarId();
  const r = await fetch("https://www.googleapis.com/calendar/v3/calendars/" + encodeURIComponent(calId) + "/events/" + encodeURIComponent(eventId) + "?sendUpdates=none",
    { method: "PATCH", headers: { Authorization: "Bearer " + t, "Content-Type": "application/json" }, body: JSON.stringify({ start: evTime(start), end: evTime(end || start + 90 * 60000) }) });
  if (!r.ok) throw new Error(await apiErr(r));
  return r.json();
}
// Gắn thêm link Google Meet vào một sự kiện ĐÃ tạo trước đó mà chưa có (vd: sự kiện tạo trước khi tính năng này ra đời).
async function addMeet(eventId) {
  const t = await getToken(), calId = calendarId();
  const body = { conferenceData: { createRequest: { requestId: "pg-" + Date.now() + "-" + Math.random().toString(36).slice(2), conferenceSolutionKey: { type: "hangoutsMeet" } } } };
  const r = await fetch("https://www.googleapis.com/calendar/v3/calendars/" + encodeURIComponent(calId) + "/events/" + encodeURIComponent(eventId) + "?sendUpdates=none&conferenceDataVersion=1",
    { method: "PATCH", headers: { Authorization: "Bearer " + t, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(await apiErr(r));
  const ev = await r.json();
  return waitMeetLink(eventId, ev);
}
// Thêm một người làm khách mời (không trùng theo email, không xoá người khác đã có)
async function addAttendee(eventId, email, name) {
  const ev = await getEvent(eventId);
  if (!ev) return null;
  const list = Array.isArray(ev.attendees) ? ev.attendees.slice() : [];
  const e = String(email || "").toLowerCase();
  if (!e || list.some((a) => String(a.email || "").toLowerCase() === e)) return ev;
  list.push({ email: e, displayName: String(name || "").slice(0, 100) || undefined });
  return patchAttendees(eventId, list);
}
// Bỏ một người khỏi danh sách khách mời (khi họ huỷ đăng ký)
async function removeAttendee(eventId, email) {
  const ev = await getEvent(eventId);
  if (!ev) return null;
  const e = String(email || "").toLowerCase();
  const list = (Array.isArray(ev.attendees) ? ev.attendees : []).filter((a) => String(a.email || "").toLowerCase() !== e);
  return patchAttendees(eventId, list);
}
async function status() {
  if (!loadKey()) return { configured: false, error: "Chưa cấu hình GOOGLE_SERVICE_ACCOUNT_JSON (có thể dùng chung với Google Drive)." };
  if (!calendarId()) return { configured: false, error: "Chưa cấu hình GCAL_CALENDAR_ID (ID của lịch Google dùng chung)." };
  try {
    const t = await getToken();
    const r = await fetch("https://www.googleapis.com/calendar/v3/calendars/" + encodeURIComponent(calendarId()), { headers: { Authorization: "Bearer " + t } });
    if (!r.ok) return { configured: true, ok: false, error: await apiErr(r), serviceAccount: serviceEmail() };
    const c = await r.json();
    return { configured: true, ok: true, calendar: { id: c.id, name: c.summary || c.id }, serviceAccount: serviceEmail() };
  } catch (e) { return { configured: true, ok: false, error: String((e && e.message) || e), serviceAccount: serviceEmail() }; }
}

module.exports = { ready, status, serviceEmail, createEvent, patchTime, getEvent, addAttendee, removeAttendee, addMeet, readMeetLink, meetLinkOf, _reset: () => { cached = { token: "", exp: 0 }; } };
