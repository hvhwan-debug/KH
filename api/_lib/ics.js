// Tệp .ics đính kèm email xác nhận đăng ký: người nhận bấm mở file là lịch của họ (Google/Outlook/Apple) tự thêm sự kiện —
// không cần quyền Google gì cả, hoạt động với MỌI ứng dụng lịch. Khác với gcal.js (tạo sự kiện trên 1 lịch CHUNG của công ty).
function esc(s) { return String(s == null ? "" : s).replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\;"); }
function stamp(ms) { return new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z"); }
function fold(line) { // dòng ICS không được dài quá 75 byte, dòng tiếp tục bắt đầu bằng khoảng trắng
  const out = []; let s = line;
  while (Buffer.byteLength(s, "utf8") > 74) { let cut = 74; while (Buffer.byteLength(s.slice(0, cut), "utf8") > 74) cut--; out.push(s.slice(0, cut)); s = " " + s.slice(cut); }
  out.push(s); return out.join("\r\n");
}
// uid: cố định cho MỖI chương trình (vd "pg-<id>@kh.io.vn") để mở lại/":method REQUEST" cập nhật đúng sự kiện cũ thay vì tạo trùng.
function build({ uid, title, description, location, start, end, organizerName, organizerEmail, attendeeName, attendeeEmail, sequence }) {
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//kh.io.vn//Dao tao//VI", "CALSCALE:GREGORIAN", "METHOD:REQUEST",
    "BEGIN:VEVENT",
    "UID:" + esc(uid),
    "DTSTAMP:" + stamp(Date.now()),
    "DTSTART:" + stamp(start),
    "DTEND:" + stamp(end || start + 90 * 60000),
    "SEQUENCE:" + (sequence || 0),
    "SUMMARY:" + esc(title),
    description ? "DESCRIPTION:" + esc(description) : "",
    location ? "LOCATION:" + esc(location) : "",
    organizerEmail ? "ORGANIZER;CN=" + esc(organizerName || organizerEmail) + ":mailto:" + organizerEmail : "",
    attendeeEmail ? "ATTENDEE;CN=" + esc(attendeeName || attendeeEmail) + ";RSVP=TRUE;PARTSTAT=ACCEPTED:mailto:" + attendeeEmail : "",
    "STATUS:CONFIRMED", "TRANSP:OPAQUE",
    "END:VEVENT", "END:VCALENDAR"
  ].filter(Boolean);
  return lines.map(fold).join("\r\n") + "\r\n";
}
module.exports = { build };
