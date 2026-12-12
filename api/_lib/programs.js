const PROG_CATS = ["Kỹ năng", "Chính sách", "Kiến thức", "Tư duy"];
// Chương trình học: quản trị viên tạo chương trình, gửi email mời; người nhận bấm MỘT nút "Xác nhận tham gia" trong email là đăng ký xong.
// - Danh sách chương trình: kt/programs.json   { list: [program] }
// - Mời / đăng ký của từng chương trình: kt/program/<id>.json   { invited: {MÃ: {...}}, regs: {MÃ: {...}}, cancels: {MÃ: {...}} }
// - Liên kết trong email mang mã ký (HMAC) gồm mã chương trình + mã NV, không cần đăng nhập. Bộ quét link của hộp thư chỉ MỞ trang (GET),
//   còn việc đăng ký do trang gửi lên (POST có header riêng) nên không bị đăng ký nhầm.
const store = require("./store");
const session = require("./session");
const { cfg } = require("./config");

const LIST = "kt/programs.json";
const regKey = (id) => "kt/program/" + id + ".json";
const TOKEN_AGE = 180 * 24 * 3600 * 1000;
// Câu hỏi sau khi đăng ký (không bắt buộc): kỳ vọng + tình huống muốn chia sẻ. Quản trị viên sửa được từng chương trình.
const ASK_DEFAULT = {
  q1: "Bạn kỳ vọng điều gì nhất sau buổi đào tạo?",
  opts: ["Kỹ năng chốt đơn", "Xử lý lời từ chối", "Kiến thức sản phẩm", "Tư vấn đúng nhu cầu khách", "Chăm sóc khách sau bán", "Học kinh nghiệm từ người giỏi"],
  q2: "Có tình huống thực tế nào bạn muốn được giải đáp hoặc chia sẻ trong buổi đào tạo không?"
};
const clip = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, n);
const up = (s) => String(s || "").trim().toUpperCase();

// Mặc định MỌI chương trình: đóng đăng ký lúc 23:59:59 của ngày cách ngày đào tạo 3 ngày (giờ VN). Không có startAt thì giữ hạn cũ.
function autoDeadline(sAt) { const D = 86400000, day = Math.floor((sAt + 7 * 3600000) / D) * D - 7 * 3600000; return day - 2 * D - 1000; }
const withDeadline = (p) => (p && p.startAt ? Object.assign({}, p, { deadline: autoDeadline(p.startAt) }) : p);
async function list() { const d = (await store.get(LIST)) || {}; return Array.isArray(d.list) ? d.list.map(withDeadline) : []; }
async function get(id) { return (await list()).find((p) => p.id === id) || null; }
async function regs(id) {
  const d = (await store.get(regKey(id))) || {};
  return { invited: d.invited || {}, regs: d.regs || {}, cancels: d.cancels || {}, answers: d.answers || {}, attendMail: d.attendMail || {}, postponed: d.postponed || null };
}

// Chức danh -> khoá so khớp đối tượng: bỏ khoảng trắng, in hoa ("SR 1" -> "SR1")
const titleKey = (t) => String(t == null ? "" : t).replace(/\s+/g, "").toUpperCase();
// Nhân viên có thuộc đối tượng của chương trình không. CHƯA CHỌN ĐỐI TƯỢNG = KHÔNG AI đăng ký / được mời được (phải chọn rõ đối tượng).
function isExcluded(p, cand) { return !!(p && p.excluded && cand && p.excluded[String(cand.code || "").trim().toUpperCase()]); }
function eligible(p, cand) { if (isExcluded(p, cand)) return false; const t = (p && p.target) || []; return t.length > 0 && t.indexOf(titleKey(cand && (cand.title || "PC"))) >= 0; }
const targetText = (p) => ((p && p.target) || []).join(", ") || "chưa chọn đối tượng";

// Dòng "Thời gian" hiển thị (dấu | tách dòng chính / phụ) ghép từ ngày giờ đã chọn (giờ Việt Nam)
function fmtWhen(s, e, note) {
  if (!s) return note || "";
  const pd = (v) => String(v).padStart(2, "0"), V = (ms) => new Date(ms + 7 * 3600e3);
  const d = (ms) => pd(V(ms).getUTCDate()) + "/" + pd(V(ms).getUTCMonth() + 1) + "/" + V(ms).getUTCFullYear(), t = (ms) => pd(V(ms).getUTCHours()) + ":" + pd(V(ms).getUTCMinutes());
  const same = e && d(s) === d(e);
  const parts = e && !same ? ["Từ " + t(s) + " ngày " + d(s) + " đến " + t(e) + " ngày " + d(e)] : ["Ngày " + d(s), e ? t(s) + " – " + t(e) : "Bắt đầu lúc " + t(s)];
  if (note) parts.push(note);
  return parts.join(" | ");
}

function clean(b, old) {
  const title = clip(b.title, 150);
  if (!title) return { error: "Vui lòng nhập tên chương trình." };
  const n = (v) => { const x = Math.round(Number(v)); return isFinite(x) && x > 0 ? x : 0; };
  const sAt = n(b.startAt) > 1e12 ? n(b.startAt) : 0, eAt = sAt && n(b.endAt) > sAt ? n(b.endAt) : 0;
  const p = {
    id: (old && old.id) || "p" + Date.now().toString(36) + require("crypto").randomBytes(2).toString("hex"),
    title, desc: clip(b.desc, 2000), startAt: sAt, endAt: eAt, whenNote: clip(b.whenNote, 120), when: fmtWhen(sAt, eAt, clip(b.whenNote, 120)) || clip(b.when, 200), where: clip(b.where, 200),
    contact: clip(b.contact, 200), speaker: clip(b.speaker, 150),
    live: b.live === false ? false : true,
    cat: PROG_CATS.indexOf(b.cat) >= 0 ? b.cat : "",
    org: clip(b.org, 120), tagline: clip(b.tagline, 140), audience: clip(b.audience, 200), phone: clip(b.phone, 40), email: clip(b.email, 120), zalo: clip(b.zalo, 40),
    attendIntro: clip(b.attendIntro, 500),
    attendNotes: (Array.isArray(b.attendNotes) ? b.attendNotes : []).map((x) => clip(x, 200)).filter(Boolean).slice(0, 10),
    ask: b.ask === false ? false : true,
    q1: clip(b.q1, 200) || ASK_DEFAULT.q1, q2: clip(b.q2, 200) || ASK_DEFAULT.q2,
    opts: (Array.isArray(b.opts) ? b.opts : ASK_DEFAULT.opts).map((x) => clip(x, 60)).filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).slice(0, 10),
    deadline: sAt ? autoDeadline(sAt) : (n(b.deadline) > 1e12 ? n(b.deadline) : 0),
    capacity: Math.min(n(b.capacity), 100000),
    status: b.status === "closed" ? "closed" : "open",
    // Đối tượng được đăng ký (theo chức danh, ví dụ SR1, SR2, PC). Rỗng = mọi nhân viên. Dùng cho đăng ký bằng khuôn mặt.
    target: (Array.isArray(b.target) ? b.target : []).map(titleKey).filter((x) => /^[A-Z0-9]{1,12}$/.test(x)).filter((x, i, a) => a.indexOf(x) === i).slice(0, 12),
    examId: (old && old.examId) || "",
    // Giữ nguyên thông tin sự kiện Google Calendar đã có (nếu không, mỗi lần "Sửa" rồi Lưu sẽ bị coi như chưa từng có
    // sự kiện, khiến ensureCalendarEvent() tạo MỘT sự kiện lịch MỚI — bỏ rơi sự kiện cũ (và link Meet đã có, nếu có) — rồi
    // lần tạo mới lại dính đúng giới hạn "domain-wide delegation" nên báo lỗi y như chưa từng cấu hình).
    gcalEventId: (old && old.gcalEventId) || "", gcalLink: (old && old.gcalLink) || "", gcalMeetLink: (old && old.gcalMeetLink) || "", gcalMeetError: (old && old.gcalMeetError) || "",
    excluded: (old && old.excluded && typeof old.excluded === "object") ? old.excluded : {}, // người bị loại khỏi chương trình: { MÃ: {reason, at, by, mailed, mailAt} }
    createdAt: (old && old.createdAt) || Date.now(), updatedAt: Date.now(), by: (old && old.by) || clip(b.by, 120)
  };
  return { program: p };
}
// Loại / khôi phục người khỏi chương trình. entries: [{code, reason, mailed, mailAt}] (loại) hoặc codes cần khôi phục (restore=true)
async function setExcluded(pid, entries, by, restore) {
  let out = null;
  await store.update(LIST, (cur) => {
    const c = cur && Array.isArray(cur.list) ? cur : { list: [] };
    const p = c.list.find((x) => x.id === pid);
    if (!p) { out = { error: "Không tìm thấy chương trình." }; return c; }
    p.excluded = p.excluded && typeof p.excluded === "object" ? p.excluded : {};
    entries.forEach((e) => { const k = up(e.code || e); if (!k) return; if (restore) delete p.excluded[k]; else p.excluded[k] = { reason: String(e.reason || "").slice(0, 500), at: Date.now(), by: String(by || "").slice(0, 120), mailed: !!e.mailed, mailAt: e.mailAt || 0 }; });
    p.updatedAt = Date.now(); out = { program: p }; return c;
  });
  return out;
}
async function save(b, by) {
  let out = null;
  await store.update(LIST, (cur) => {
    const c = cur && Array.isArray(cur.list) ? cur : { list: [] };
    const old = b.id ? c.list.find((x) => x.id === b.id) : null;
    if (b.id && !old) { out = { error: "Chương trình không còn tồn tại." }; return c; }
    const r = clean(Object.assign({}, b, { by }), old);
    if (r.error) { out = r; return c; }
    if (old) c.list[c.list.indexOf(old)] = r.program; else c.list.push(r.program);
    out = r; return c;
  });
  if (out && out.program && !out.program.examId) { // chương trình mới: tự sinh bài kiểm tra đi kèm (chưa có câu hỏi, quản trị viên tự thêm sau)
    try { const ex = await ensureExam(out.program); if (ex) { out.program.examId = ex; await store.update(LIST, (cur) => { const c = cur && Array.isArray(cur.list) ? cur : { list: [] }; const x = c.list.find((q) => q.id === out.program.id); if (x) x.examId = ex; return c; }); } }
    catch (e) { /* không chặn việc tạo chương trình; lần lưu sau sẽ thử lại */ }
  }
  // Tạo (hoặc bổ sung link Meet cho) sự kiện lịch Google NGAY khi lưu chương trình — không chờ có người đăng ký đầu tiên,
  // để admin thấy link họp ngay trên trang chi tiết dù chưa ai đăng ký.
  if (out && out.program && out.program.startAt) {
    try { await ensureCalendarEvent(out.program); } catch (e) { /* không chặn việc lưu chương trình; lần đăng ký/lưu sau sẽ thử lại */ }
  }
  // Khảo sát sau đào tạo đi kèm: tự tạo cùng lúc với chương trình (không ghi đè nếu đã có)
  if (out && out.program && !b.id) { try { await require("./trainreport").ensureSurvey(out.program); } catch (e) { /* không chặn việc tạo chương trình; mở chi tiết sẽ tự bù */ } }
  return out;
}
// Bài kiểm tra đi kèm chương trình: mã "ct-<mã chương trình>", chỉ những người ĐÃ ĐĂNG KÝ chương trình mới được vào làm
// (asgMode "pick" + danh sách mã nhân viên tự cập nhật khi đăng ký / huỷ). Chưa có câu hỏi nào: quản trị viên thêm vào ngân hàng câu hỏi của đề này.
async function ensureExam(p) {
  const quiz = require("./quiz"), id = "ct-" + p.id;
  const R = await regs(p.id);
  const r = await quiz.upsertExam({ id, title: "Kiểm tra: " + p.title, description: ("Bài kiểm tra sau chương trình đào tạo: " + p.title).slice(0, 500), asgMode: "pick", codes: Object.keys(R.regs).map((k) => k.toLowerCase()), inviteOff: true });
  return r && r.ok ? id : "";
}
// Thêm / bỏ một nhân viên khỏi danh sách được làm bài của đề đi kèm
async function syncExam(p, code, add) {
  if (!p || !p.examId) return;
  const quiz = require("./quiz"), k = quiz.normCode(code), exams = await quiz.getExams(), ex = exams.find((e) => e.id === p.examId);
  if (!ex) return;
  const had = (ex.codes || []).indexOf(k) >= 0;
  if (had === !!add && (ex.asgMode || "") === "pick") return;
  const codes = (ex.codes || []).filter((x) => x !== k);
  if (add) codes.push(k);
  await quiz.upsertExam({ id: ex.id, asgMode: "pick", codes });
}
// ---- Đồng bộ MỘT sự kiện trên lịch Google chung của công ty cho mỗi chương trình (tuỳ chọn, xem gcal.js) ----
// Sự kiện tạo MỘT LẦN (lưu lại gcalEventId trên chính chương trình), rồi mỗi lượt đăng ký/huỷ chỉ thêm/bớt khách mời.
async function ensureCalendarEvent(p) {
  const gcal = require("./gcal");
  // Chỉ xin Google tự sinh link Google Meet khi hình thức có chữ "trực tuyến"/"online"/"zoom" — buổi offline thì không cần.
  const withMeet = /trực tuyến|truc tuyen|online|zoom|meet\b/i.test(String(p.where || ""));
  // Ghi lại lý do cụ thể khi không gắn được link Meet (thay vì nuốt lỗi âm thầm như trước) để admin biết chính xác vì sao —
  // ví dụ tài khoản dịch vụ chưa đủ quyền tạo Meet (cần bật "domain-wide delegation" phía Google Workspace).
  const setMeetErr = async (msg) => { p.gcalMeetError = msg; try { await store.update(LIST, (cur) => { const c = cur && Array.isArray(cur.list) ? cur : { list: [] }; const x = c.list.find((q) => q.id === p.id); if (x) x.gcalMeetError = msg; return c; }); } catch (e) { /* bỏ qua */ } };
  const clearEvent = async () => { await store.update(LIST, (cur) => { const c = cur && Array.isArray(cur.list) ? cur : { list: [] }; const x = c.list.find((q) => q.id === p.id); if (x) { x.gcalEventId = ""; x.gcalLink = ""; x.gcalMeetLink = ""; x.gcalMeetError = ""; } return c; }); p.gcalEventId = ""; p.gcalLink = ""; p.gcalMeetLink = ""; p.gcalMeetError = ""; };
  if (p.gcalEventId) {
    // Sự kiện đã có từ trước (vd: tạo trước khi có tính năng Meet) nhưng chưa có link Meet — gắn bổ sung, không tạo sự kiện mới.
    if (withMeet && !p.gcalMeetLink) {
      const saveLink = async (link) => { await store.update(LIST, (cur) => { const c = cur && Array.isArray(cur.list) ? cur : { list: [] }; const x = c.list.find((q) => q.id === p.id); if (x) { x.gcalMeetLink = link; x.gcalMeetError = ""; } return c; }); p.gcalMeetLink = link; p.gcalMeetError = ""; };
      // Trước tiên chỉ ĐỌC xem sự kiện đã có link Meet chưa — trường hợp quản trị viên TỰ TAY bấm "Thêm Google Meet"
      // ngay trên sự kiện đó trong Google Calendar (không bị giới hạn như service account), hệ thống tự nhặt lại link
      // đó mà không cần tạo gì cả (đọc sự kiện không đòi hỏi quyền "domain-wide delegation" như việc tự tạo Meet).
      // Đọc trực tiếp sự kiện (thay vì chỉ gọi readMeetLink) để nếu vẫn không thấy link thì còn giữ lại dữ liệu thô
      // conferenceData Google trả về — đính kèm vào thông báo lỗi để biết chính xác Google có đang báo cáo gì về Meet
      // trên sự kiện này hay không (chẩn đoán khi admin đã tự bấm "Thêm Google Meet" mà hệ thống vẫn chưa thấy).
      let ev2 = null, link = ""; try { ev2 = await gcal.getEvent(p.gcalEventId); link = gcal.meetLinkOf(ev2); } catch (e) { /* bỏ qua, thử tạo tự động bên dưới */ }
      if (ev2 === null) {
        // getEvent trả về null nghĩa là sự kiện đã bị XOÁ bên Google (ai đó lỡ tay bấm xoá trực tiếp trên Calendar) —
        // coi như chưa từng có sự kiện, rơi xuống phần tạo mới bên dưới để tự tạo lại, không báo lỗi suông.
        await clearEvent();
      } else {
        if (link) { await saveLink(link); }
        else {
          try {
            link = await gcal.addMeet(p.gcalEventId);
            if (link) await saveLink(link);
            else await setMeetErr("Google không cấp link Meet (có thể do tài khoản dịch vụ chưa được cấp quyền tạo Google Meet — cần bật \"domain-wide delegation\" cho tài khoản dịch vụ trong Google Workspace Admin, hoặc tự bấm \"Thêm Google Meet\" ngay trên sự kiện trong Google Calendar).");
          } catch (e) {
            const diag = " [debug conferenceData: " + JSON.stringify(ev2.conferenceData || null).slice(0, 250) + "]";
            await setMeetErr("Lỗi khi gắn link Meet: " + String((e && e.message) || e).slice(0, 200) + " (có thể tự bấm \"Thêm Google Meet\" ngay trên sự kiện trong Google Calendar, hệ thống sẽ tự nhận link đó)." + diag);
          }
        }
        return p.gcalEventId;
      }
    } else {
      // Không cần Meet (hoặc đã có Meet rồi) thì không tốn thêm 1 lượt gọi API chỉ để kiểm tra còn tồn tại hay không —
      // trường hợp sự kiện bị xoá tay sẽ được phát hiện ở lần đăng ký/huỷ đăng ký kế tiếp (syncCalendar) thay vì ở đây.
      return p.gcalEventId;
    }
  }
  if (!p.startAt) return ""; // không có thời gian cụ thể thì không tạo được sự kiện lịch
  const whereP = splitPipe(p.where); // dùng dấu "·" thay vì giữ nguyên dấu "|" (rà soát: trước đó hiện nguyên "A | B" trong ô địa điểm của sự kiện Google)
  let ev; try { ev = await gcal.createEvent({ summary: p.title, description: splitDesc(p.desc).intro.map(stripRich).join("\n") || "Chương trình đào tạo nội bộ.", location: [whereP.main, whereP.sub].filter(Boolean).join(" · "), start: p.startAt, end: p.endAt, withMeet }); }
  catch (e) { await setMeetErr("Lỗi khi tạo sự kiện lịch: " + String((e && e.message) || e).slice(0, 200)); return ""; }
  if (!ev || !ev.id) return "";
  if (withMeet && !ev.meetLink) await setMeetErr((ev.meetError ? ev.meetError + " " : "Google không cấp link Meet. ") + "(Có thể tự bấm \"Thêm Google Meet\" ngay trên sự kiện trong Google Calendar — hệ thống sẽ tự nhận link đó ở lần mở trang sau; hoặc cấp \"domain-wide delegation\" cho tài khoản dịch vụ trong Google Workspace Admin để hệ thống tự tạo Meet.)");
  await store.update(LIST, (cur) => { const c = cur && Array.isArray(cur.list) ? cur : { list: [] }; const x = c.list.find((q) => q.id === p.id); if (x) { x.gcalEventId = ev.id; x.gcalLink = ev.htmlLink || ""; x.gcalMeetLink = ev.meetLink || ""; if (ev.meetLink) x.gcalMeetError = ""; } return c; });
  p.gcalEventId = ev.id; p.gcalLink = ev.htmlLink || ""; p.gcalMeetLink = ev.meetLink || "";
  return ev.id;
}
async function syncCalendar(p, person, add) {
  const gcal = require("./gcal");
  if (!p || !(await gcal.ready()) || !person || !person.email) return;
  let eventId = p.gcalEventId;
  if (add) {
    eventId = await ensureCalendarEvent(p); // cũng tự gắn bổ sung link Meet nếu sự kiện đã có từ trước mà chưa có
    if (!eventId) return;
    await gcal.addAttendee(eventId, person.email, person.name);
  } else {
    if (!eventId) return;
    await gcal.removeAttendee(eventId, person.email);
  }
}
async function remove(id) {
  let gone = false;
  await store.update(LIST, (cur) => { const c = cur && Array.isArray(cur.list) ? cur : { list: [] }; c.list = c.list.filter((x) => { if (x.id === id) { gone = true; return false; } return true; }); return c; });
  if (gone) await store.put(regKey(id), { deleted: true, at: Date.now() });
  return gone;
}


// ---- Kế hoạch đào tạo 12/2026: tạo sẵn các chương trình theo bảng kế hoạch (chạy MỘT lần khi quản trị viên mở trang Chương trình học) ----
const at = (d, h, m) => Date.UTC(2026, 11, d, h, m) - 7 * 3600e3; // giờ Việt Nam
const PLAN_1226 = [
  { title: "Kỷ luật thực thi & chủ động", audience: "SR Ngành 2", target: ["SR2"], startAt: at(17, 13, 15), endAt: at(17, 14, 45), where: "Đào tạo trực tuyến | Giải case", speaker: "ĐTKD",
    desc: "Mục tiêu: Nhân viên tham gia có tư duy về kỷ luật và chủ động.\n\nNội dung chính:\n- Tư duy kỷ luật và trách nhiệm trong công việc.\n- Lập kế hoạch và quản lý thời gian hiệu quả.\n- Kỷ luật thực thi hoạt động bán hàng tại điểm bán.\n- Chủ động phát hiện cơ hội và giải quyết vấn đề kinh doanh.\n- Tự giám sát, đánh giá và cam kết hoàn thành mục tiêu." },
  { title: "Kỹ năng xử lý từ chối Ngành 1", audience: "SR Ngành 1", target: ["SR1"], startAt: at(11, 13, 15), endAt: at(11, 14, 45), where: "Đào tạo trực tuyến | Giải case", speaker: "ĐTKD",
    desc: "Mục tiêu: SR nắm được các nguyên tắc tiếp cận và kỹ thuật hóa giải lời từ chối trong mục tiêu tư vấn và chuyển đổi điểm bán.\n\nNội dung chính:\n- Tâm lý & Nguyên tắc tiếp cận điểm bán đối thủ.\n- Hóa giải 5 lời từ chối kinh điển.\n- Chiến thuật đàm phán \"Cặp đôi hoàn hảo\".\n- Kỹ thuật chốt hạ & Triệt tiêu rủi ro." },
  { title: "Kỹ năng tư vấn bán hàng bằng lợi ích", audience: "PC", target: ["PC"], startAt: at(8, 13, 15), endAt: at(8, 14, 45), where: "Đào tạo trực tuyến", speaker: "ĐTKD",
    desc: "Mục tiêu: PC biết phân biệt tính năng thông số và lợi ích, từ đó nhận diện nhu cầu và tư vấn giá trị lợi ích phù hợp với nhu cầu của khách hàng.\n\nNội dung chính:\n- Phân biệt đặc tính, tính năng sản phẩm và lợi ích khách hàng nhận được.\n- Kỹ năng chuyển đổi thông tin sản phẩm thành lợi ích thiết thực theo nhu cầu khách hàng.\n- Kỹ thuật khai thác nhu cầu và lựa chọn lợi ích phù hợp với từng nhóm khách hàng.\n- Phương pháp tư vấn theo cấu trúc FAB (Tính năng – Ưu điểm – Lợi ích).\n- Thực hành tình huống tư vấn, thuyết phục và chốt bán dựa trên lợi ích sản phẩm." },
  { title: "Kỹ năng đàm phán, thương lượng", audience: "Tất cả nhân viên (kỹ năng chung / toàn ngành)", target: [], startAt: at(24, 13, 15), endAt: at(24, 14, 45), where: "Đào tạo trực tuyến | Giải case", speaker: "ĐTKD",
    desc: "Mục tiêu: Nhân viên nắm vững tư duy đàm phán Win-Win, biết khai phá lợi ích ẩn, sử dụng các công cụ (ZOPA, BATNA, Trade-off, L.E.A.R.N) để xử lý từ chối và chốt thỏa thuận hiệu quả mà vẫn bảo vệ biên lợi nhuận công ty.\n\nNội dung chính:\n- Bản chất Đàm phán Win-Win: phân biệt đàm phán & mặc cả, kiến tạo giá trị, nhận diện tâm lý B2B & 3 bẫy nhận thức (Mỏ neo, Zero-sum, Giả định ngầm).\n- Tảng băng chìm (Vị thế vs Lợi ích) & ZOPA: khai phá động cơ/nỗi sợ ẩn sau đòi hỏi bề nổi; mở rộng vùng thỏa thuận bằng giá trị gia tăng (POSM, trưng bày, giao hàng, CTKM).\n- Công cụ & Chiến thuật cốt lõi: Mô hình Harvard, BATNA (phương án thay thế), nghệ thuật nhượng bộ có điều kiện (Trade-off \"If... Then...\"), đặt câu hỏi mở & công thức L.E.A.R.N.\n- Ứng dụng thực chiến & Ngôn ngữ cơ thể: kịch bản xử lý từ chối (gói tích lũy đối thủ, sợ rủi ro hàng mới, trì hoãn); đọc vị tín hiệu mua hàng, kỹ thuật Gương soi (Mirroring) & 4 Quy tắc Vàng." }
];
async function seedPlan(by) {
  const KEY = "kt/programs-seed-1226.json";
  if (await store.get(KEY)) return 0;
  await store.put(KEY, { at: Date.now(), by }); // đặt dấu trước để hai người mở trang cùng lúc không tạo trùng
  let n = 0; const have = (await list()).map((p) => p.title);
  for (const b of PLAN_1226) { if (have.indexOf(b.title) >= 0) continue; const r = await save(Object.assign({}, b), by); if (r && r.program) n++; }
  // Chương trình đã tạo từ lần chạy trước mà chưa có giờ: bổ sung giờ 13:15 – 14:45 (chạy một lần)
  const KEY2 = "kt/programs-seed-1226-time.json";
  if (!(await store.get(KEY2))) {
    await store.put(KEY2, { at: Date.now(), by });
    for (const b of PLAN_1226) { const p = (await list()).find((x) => x.title === b.title); if (p && !p.startAt && p.by === by) await save(Object.assign({}, p, { startAt: b.startAt, endAt: b.endAt, whenNote: "" }), p.by); }
  }
  return n;
}

// ---- mã ký trong liên kết email ----
function token(id, code) { return session.sign({ k: "pg", p: id, c: up(code), exp: Date.now() + TOKEN_AGE }); }
function readToken(t) {
  const p = session.verify(String(t || "").slice(0, 600));
  return p && p.k === "pg" && p.p && p.c && p.exp > Date.now() ? { id: String(p.p), code: up(p.c) } : null;
}
// Xác nhận THAM GIA buổi đào tạo (khác đăng ký): người nhận thư mời tham gia bấm nút -> ghi nhận đã xác nhận. Lưu riêng: kt/program/<id>.conf.json
const confKey = (id) => "kt/program/" + id + ".conf.json";
const confirmUrl = (id, code) => (cfg().appUrl || "") + "/kiemtra/xacnhan-tham-gia.html?t=" + encodeURIComponent(token(id, code));
async function getConfirms(id) { try { const d = await store.get(confKey(id)); return (d && d.conf) || {}; } catch (e) { return {}; } }
async function confirmAttend(id, code, ua) {
  const c = await getConfirms(id), k = up(code);
  if (c[k]) return { already: true, at: c[k].at };
  c[k] = { at: Date.now(), ua: clip(ua, 160) }; await store.put(confKey(id), { conf: c });
  return { at: c[k].at };
}
function joinUrl(id, code) { return (cfg().appUrl || "") + "/kiemtra/dangky.html?t=" + encodeURIComponent(token(id, code)); }

// Trạng thái chương trình đối với một người
function stateOf(p, R, code) {
  const k = up(code), taken = Object.keys(R.regs).length;
  if (R.regs[k]) return "registered";
  if (p.status === "closed") return "closed";
  if (p.deadline && Date.now() > p.deadline) return "expired";
  if (p.capacity && taken >= p.capacity) return "full";
  return "open";
}

// Đăng ký / huỷ (dùng store.update để không mất lượt khi nhiều người bấm cùng lúc)
async function act(id, code, op, meta) {
  const p = await get(id);
  if (!p) return { error: "Chương trình này không còn tồn tại.", status: 404 };
  const k = up(code); let res = null;
  if (op === "join") { // chỉ đúng đối tượng đã chọn mới đăng ký được; chưa chọn đối tượng thì không ai đăng ký được (mọi đường: link email, quét khuôn mặt)
    const quiz = require("./quiz"), cand = (await quiz.getCandidates()).find((x) => up(x.code) === k) || (await quiz.findTestByCode(k));
    if (!cand || !eligible(p, cand)) return { error: (p.target || []).length ? "Bạn không thuộc đối tượng được tham gia chương trình này (dành cho: " + targetText(p) + ")." : "Chương trình này chưa mở đăng ký (chưa chọn đối tượng tham gia).", status: 403, notEligible: true };
  }
  await store.update(regKey(id), (cur) => {
    const c = cur && typeof cur === "object" && !cur.deleted ? cur : {};
    c.invited = c.invited || {}; c.regs = c.regs || {}; c.cancels = c.cancels || {};
    const inv = c.invited[k] || {};
    if (op === "join") {
      if (c.regs[k]) { res = { state: "registered", already: true }; return c; }
      const st = stateOf(p, c, k);
      if (st !== "open") { res = { state: st }; return c; }
      c.regs[k] = { at: Date.now(), name: inv.name || (meta && meta.name) || "", email: inv.email || (meta && meta.email) || "", ua: clip(meta && meta.ua, 160), via: clip(meta && meta.via, 20) };
      delete c.cancels[k];
      res = { state: "registered" }; return c;
    }
    if (op === "cancel") {
      if (!c.regs[k]) { res = { state: stateOf(p, c, k) }; return c; }
      if (p.status === "closed" || (p.deadline && Date.now() > p.deadline)) { res = { state: "registered", locked: true }; return c; }
      c.cancels[k] = { at: Date.now(), regAt: c.regs[k].at, name: c.regs[k].name, email: c.regs[k].email };
      delete c.regs[k];
      res = { state: stateOf(p, c, k), cancelled: true }; return c;
    }
    res = { error: "Thao tác không hợp lệ.", status: 400 }; return c;
  });
  try { if (res && res.state === "registered" && !res.already && op === "join") await syncExam(p, k, true); else if (res && res.cancelled) await syncExam(p, k, false); } catch (e) { /* không chặn đăng ký */ }
  const R = await regs(id);
  try { if (res && res.state === "registered" && !res.already && op === "join") await syncCalendar(p, R.regs[k], true); else if (res && res.cancelled) await syncCalendar(p, R.cancels[k], false); } catch (e) { /* không chặn đăng ký/huỷ */ }
  // Email xác nhận đăng ký thành công (chỉ gửi lần đầu đăng ký, không gửi lại khi "đã đăng ký rồi"); không chặn đăng ký nếu gửi lỗi.
  try {
    if (res && res.state === "registered" && !res.already && op === "join") {
      const person = R.regs[k];
      if (person && person.email) {
        const m = await successMail(p, { name: person.name, email: person.email, code: k }, { regAt: person.at });
        await require("./mail").send({ to: person.email, subject: m.subject, html: m.html, text: m.text, attachments: m.attachments });
      }
    }
  } catch (e) { /* không chặn đăng ký */ }
  return Object.assign({ program: p, taken: Object.keys(R.regs).length }, res);
}

// Lưu câu trả lời kỳ vọng / tình huống (chỉ người ĐÃ đăng ký; gửi lại = cập nhật). Giữ lại nếu người đó huỷ rồi đăng ký lại.
async function answer(id, code, b) {
  const p = await get(id);
  if (!p) return { error: "Chương trình này không còn tồn tại.", status: 404 };
  if (p.ask === false) return { error: "Chương trình này không thu thập câu trả lời.", status: 400 };
  const k = up(code), opts = (Array.isArray(b.opts) ? b.opts : []).map((x) => clip(x, 60)).filter((x) => (p.opts || []).indexOf(x) >= 0).slice(0, 10);
  const a = { opts, expect: clip(b.expect, 600), story: clip(b.story, 1500), at: Date.now() };
  if (!a.opts.length && !a.expect && !a.story) return { error: "Bạn chưa chọn hoặc viết gì.", status: 400 };
  let res = null;
  await store.update(regKey(id), (cur) => {
    const c = cur && typeof cur === "object" && !cur.deleted ? cur : {};
    c.regs = c.regs || {}; c.answers = c.answers || {};
    if (!c.regs[k]) { res = { error: "Bạn cần đăng ký trước khi chia sẻ.", status: 400 }; return c; }
    a.first = (c.answers[k] && c.answers[k].first) || a.at;
    c.answers[k] = a; res = { ok: true, answer: a }; return c;
  });
  return res;
}

async function markInvited(id, sent) {
  await store.update(regKey(id), (cur) => {
    const c = cur && typeof cur === "object" && !cur.deleted ? cur : {};
    c.invited = c.invited || {};
    sent.forEach((s) => { const o = c.invited[s.code] || { n: 0 }; c.invited[s.code] = { name: s.name, email: s.email, at: Date.now(), n: (o.n || 0) + 1, first: o.first || Date.now() }; });
    return c;
  });
}

// ---- email mời (thiết kế để người đọc muốn đăng ký ngay) ----
// Bố cục: ảnh minh hoạ đầu thư -> lời chào riêng -> tên chương trình + lời hứa -> "Bạn sẽ nhận được" (mỗi dòng "-" trong phần giới thiệu)
// -> 3 ô thông tin (thời gian / địa điểm / hạn) -> giảng viên -> số chỗ còn lại + số đồng nghiệp đã đăng ký (số THẬT, không bịa)
// -> MỘT nút lớn "Giữ chỗ của tôi" -> 3 bước đơn giản -> chân thư. Bảng + CSS nội tuyến cho Outlook/Gmail; ảnh gắn nội tuyến (cid).
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
function vnTime(ms) {
  if (!ms) return "";
  const d = new Date(ms + 7 * 3600e3), p = (n) => String(n).padStart(2, "0");
  return p(d.getUTCHours()) + ":" + p(d.getUTCMinutes()) + " ngày " + p(d.getUTCDate()) + "/" + p(d.getUTCMonth() + 1) + "/" + d.getUTCFullYear();
}
function leftText(ms) {
  const d = ms - Date.now(); if (d <= 0) return "";
  const days = Math.floor(d / 864e5), hrs = Math.floor(d / 36e5);
  return days >= 1 ? "còn " + days + " ngày" : hrs >= 1 ? "chỉ còn " + hrs + " giờ" : "sắp hết hạn";
}
function nameParts(name) {
  const h = require("./honorific").honorific(name, true), parts = String(name || "").trim().split(/\s+/), given = parts[parts.length - 1] || "";
  return { call: h ? h + " " + given : (name || "bạn"), pron: h ? h.toLowerCase() : "bạn", short: h ? h + " " + given : (given || "bạn") };
}
function greet(name) { return "Thân gửi " + nameParts(name).call + ","; }
// Phần giới thiệu: các dòng bắt đầu bằng "-", "•", "+" hoặc "*" là LỢI ÍCH; còn lại là đoạn mô tả.
// Dòng mở đầu bằng "**" là IN ĐẬM kiểu markdown (xem richHtml bên dưới), KHÔNG được coi là gạch đầu dòng dù "*" cũng
// nằm trong các ký tự gạch đầu dòng ở trên — nếu không, một đoạn in đậm ngay đầu dòng sẽ bị hiểu nhầm thành lợi ích.
function splitDesc(desc) {
  const lines = String(desc || "").split(/\r?\n/).map((s) => s.trim()).filter(Boolean), out = { intro: [], gains: [] };
  lines.forEach((l) => { const m = !/^\*\*/.test(l) && l.match(/^[-•+*✓✔]\s*(.+)$/); if (m) out.gains.push(m[1]); else out.intro.push(l); });
  return out;
}
// Định dạng kiểu markdown đơn giản cho các ô nội dung tự do (giới thiệu/lợi ích, câu giới thiệu mục đích, lưu ý...):
// quản trị viên gõ (hoặc bôi đen + bấm nút B/I/U/S trên trang quản trị) quanh đoạn chữ: **đậm**, _nghiêng_, __gạch
// chân__, ~~gạch ngang~~ để đoạn đó được định dạng tương ứng trong email.
// richHtml(): escape HTML như esc() nhưng chuyển các cặp ký hiệu trên thành <b>/<i>/<u>/<s>. stripRich(): dùng cho
// bản plain-text (bỏ hẳn các cặp ký hiệu, chỉ giữ lại chữ bên trong).
function richHtml(s) {
  const str = String(s == null ? "" : s); let out = "", last = 0;
  const re = /\*\*(.+?)\*\*|~~(.+?)~~|__(.+?)__|_(.+?)_/g; let m;
  while ((m = re.exec(str))) {
    out += esc(str.slice(last, m.index));
    if (m[1] != null) out += "<b>" + esc(m[1]) + "</b>";
    else if (m[2] != null) out += "<s>" + esc(m[2]) + "</s>";
    else if (m[3] != null) out += "<u>" + esc(m[3]) + "</u>";
    else out += "<i>" + esc(m[4]) + "</i>";
    last = re.lastIndex;
  }
  return out + esc(str.slice(last));
}
function stripRich(s) {
  return String(s == null ? "" : s).replace(/\*\*(.+?)\*\*|~~(.+?)~~|__(.+?)__|_(.+?)_/g, (_, a, b, c, d) => (a != null ? a : b != null ? b : c != null ? c : d));
}
// ---- email mời theo mẫu "Thư mời tham gia" (Đào tạo Kinh doanh GT) ----
// Ảnh đầu thư + biểu tượng do inviteart.js dựng (PNG/JPEG gắn nội tuyến). Bố cục bảng + CSS nội tuyến cho Outlook/Gmail.
// Câu mặc định khi chương trình chưa tự viết phần "vì sao nên tham gia" (gạch đầu dòng trong mô tả) — giữ chung chung,
// không gắn cứng ngữ cảnh bán hàng/tư vấn để phù hợp với MỌI loại chương trình đào tạo.
const REASONS_DEFAULT = ["Cập nhật kiến thức", "Phát triển năng lực", "Kết nối & chia sẻ", "Ứng dụng thực tiễn"];
const ORG_DEFAULT = "Đào tạo Kinh doanh GT";
const EMAIL_DEFAULT = "hoan.hoang@karofi.vn";
const ZALO_DEFAULT = "0846 993 993", ZALO_URL_DEFAULT = "https://zalo.me/0846993993";
const splitPipe = (s) => { const x = String(s || "").split("|").map((v) => v.trim()).filter(Boolean); return { main: x[0] || "", sub: x.slice(1).join(" · ") }; };
function dateVN(ms) { const d = new Date(ms + 7 * 3600e3), p = (n) => String(n).padStart(2, "0"); return p(d.getUTCDate()) + "/" + p(d.getUTCMonth() + 1) + "/" + d.getUTCFullYear(); }
const WHEN_NOTE = "Thời gian tổ chức trong kế hoạch là thời gian dự kiến. Thời gian chính thức sẽ được thông báo tới Anh/Chị qua thư mời trước ít nhất 03 ngày so với ngày diễn ra chương trình đào tạo.";
const whenNoteRow = () => '<tr><td class="pad" style="padding:14px 36px 0"><div style="padding:8px 12px;border-left:3px solid #f5a623;background:#fff8e8;border-radius:6px;font-size:12px;line-height:1.5;font-style:italic;color:#6b4a0a"><b>Lưu ý:</b> ' + WHEN_NOTE + '</div></td></tr>';
async function inviteMail(p, cand, stats) {
  const url = joinUrl(p.id, cand.code), np = nameParts(cand.name), taken = (stats && stats.taken) || 0;
  const left = p.capacity ? Math.max(0, p.capacity - taken) : null, D = splitDesc(p.desc), org = p.org || ORG_DEFAULT;
  // Liên kết tới trang "Chương trình đào tạo sắp diễn ra" (kiemtra/dangky-daotao.html, không kèm ?p= thì hiện
  // danh sách TẤT CẢ chương trình đang mở) — gắn ở chân thư để người nhận xem thêm các chương trình khác.
  const allProgUrl = String((cfg() && cfg().appUrl) || "https://kh.io.vn").replace(/\/+$/, "") + "/kiemtra/dangky-daotao.html";
  const C = { navy: "#0B2A6B", brand: "#1559C4", ink: "#1C2B4A", body: "#33425E", muted: "#6B7A96", line: "#E1E8F3", tile: "#F1F6FD" };
  const FF = "'Be Vietnam Pro',Segoe UI,Arial,Helvetica,sans-serif";
  // hình
  const atts = [], cid = (k) => "cid:pg-" + k;
  let hero = null, I = null;
  try { const A = require("./inviteart"); hero = await A.hero(p); I = await A.icons(); } catch (e) { hero = null; I = null; }
  const live = p.live !== false && !!cfg().appUrl;
  const liveUrl = (k) => { const s = require("../program-img/index.js").sig(p.id); return cfg().appUrl + "/api/program-img?p=" + encodeURIComponent(p.id) + "&k=" + k + "&s=" + s; };
  let info = null;
  if (!live) { try { const R = await regs(p.id); info = await require("./inviteart").infoCard(p, { taken: Object.keys(R.regs).length, state: stateOf(p, R, "") }); } catch (e) { info = null; } }
  if (hero && !live) atts.push({ filename: "thu-moi.jpg", content: hero, contentType: "image/jpeg", cid: "pg-hero" });
  if (info) atts.push({ filename: "thong-tin.png", content: info, contentType: "image/png", cid: "pg-info" });
  const heroSrc = live ? liveUrl("hero") : cid("hero"), infoSrc = live ? liveUrl("info") : (info ? cid("info") : "");
  const used = {};
  const img = (k, w, extra) => { if (!I || !I[k]) return ""; used[k] = 1; return '<img src="' + cid(k) + '" width="' + w + '" height="' + w + '" alt="" style="display:block;width:' + w + 'px;height:' + w + 'px;border:0' + (extra || "") + '">'; };
  const when = splitPipe(p.when), where = splitPipe(p.where);
  const tile = (ic, label, v) => '<td class="tl" width="50%" valign="top" style="padding:0 6px 12px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:' + C.tile + ';border-radius:14px"><tr>' +
    '<td width="64" valign="middle" style="padding:20px 0 18px 20px">' + img(ic, 44) + '</td><td valign="middle" style="padding:20px 18px 18px 14px">' +
    '<div style="font-size:13px;letter-spacing:.06em;color:' + C.muted + ';text-transform:uppercase">' + label + '</div>' +
    '<div style="margin-top:4px;font-size:17px;font-weight:800;color:' + C.navy + ';line-height:1.35">' + esc(v.main) + '</div>' +
    (v.sub ? '<div style="margin-top:3px;font-size:14px;color:' + C.body + ';line-height:1.45">' + esc(v.sub) + '</div>' : '') + '</td></tr></table></td>';
  const tiles = [when.main ? tile("calendar", "Thời gian dự kiến", when) : "", where.main ? tile("pin", "Hình thức / địa điểm", where) : ""].filter(Boolean);
  const gains = (D.gains.length ? D.gains : REASONS_DEFAULT).slice(0, 4), gIc = ["bulb", "chart", "group", "target"];
  const reason = (g, i) => '<td class="rs" width="' + Math.floor(100 / gains.length) + '%" valign="top" align="center" style="padding:6px 10px 4px;' + (i ? 'border-left:1px solid #D5E1F2;' : '') + '">' +
    '<div style="width:46px;margin:0 auto">' + img(gIc[i], 46) + '</div><div style="margin-top:12px;font-size:14px;line-height:1.5;color:' + C.ink + '">' + richHtml(g) + '</div></td>';
  const named = /^(chương trình|khoá|khóa|lớp|buổi|hội thảo|workshop)(?=\s|$)/i.test(String(p.title).normalize("NFC").trim()); // (\b không dùng được với chữ có dấu) // tên đã nói rõ loại: không lặp "chương trình"
  // Đoạn giới thiệu/mô tả (D.intro) do admin tự viết cho TỪNG chương trình, thường xưng hô chung chung ("bạn") —
  // đổi thành đúng cách xưng hô (Anh/Chị + tên) đã dùng ở câu chào ngay trên, để không bị lẫn lộn "anh" rồi lại "bạn" trong cùng một thư.
  const swapPronoun = (s) => String(s == null ? "" : s).replace(/\bbạn\b/gi, np.call);
  // Đảo thứ tự: đoạn giới thiệu/mô tả (D.intro) IN NGHIÊNG lên trước, câu mời chính thức IN THƯỜNG xuống sau.
  const introPlain = esc(org) + ' trân trọng mời ' + esc(np.call) + (live ? ' đăng ký tham gia chương trình đào tạo dưới đây.' : ' đăng ký tham gia ' + (named ? '' : 'chương trình ') + '<b style="color:' + C.navy + '">' + esc(p.title) + '</b>.');
  const intro = (D.intro.length ? '<i>' + D.intro.map((s) => richHtml(swapPronoun(s))).join('<br>') + '</i><br><br>' : '') + introPlain;
  const seats = p.capacity ? (left > 0 ? (left <= Math.max(3, Math.ceil(p.capacity * 0.2)) ? '🔥 Chỉ còn <b style="color:#C2410C">' + left + ' chỗ</b>' : 'Còn <b style="color:' + C.navy + '">' + left + '/' + p.capacity + ' chỗ</b>') : '<b>Đã đủ chỗ</b>') + (taken ? ' · ' + taken + ' đồng nghiệp đã đăng ký' : '')
    : (taken ? taken + ' đồng nghiệp đã đăng ký' : '');
  const contactName = p.contact || org;
  const fm = (function () { const h = require("./honorific").honorific(cand.name) || "Anh", nm = String(cand.name || "").trim(); return { h, to: nm ? h + " " + nm : h }; })();
  const infoAlt = [when.main ? "Thời gian dự kiến: " + [when.main, when.sub].filter(Boolean).join(", ") : "", where.main ? "Hình thức: " + [where.main, where.sub].filter(Boolean).join(", ") : "", p.audience ? "Đối tượng: " + p.audience : "",
    p.deadline ? "Hạn đăng ký: trước " + vnTime(p.deadline) : "", p.phone ? "Liên hệ: " + p.phone : ""].filter(Boolean).join(" · ");
  const html = '<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light">' +
    '<style>@media only screen and (max-width:560px){.pad{padding-left:20px!important;padding-right:20px!important}.tl{display:block!important;width:100%!important;padding:0 0 12px!important}.tls{padding:0 20px!important}.rs{display:inline-block!important;width:46%!important;border-left:0!important;padding:10px 2%!important}.cta a{padding:17px 26px!important;font-size:16px!important}}</style></head>' +
    '<body style="margin:0;padding:0;background:#EEF3FA">' +
    '<div style="display:none;max-height:0;overflow:hidden;opacity:0">' + esc(org) + ' trân trọng mời ' + esc(np.call) + ' tham gia "' + esc(p.title) + '"' + (p.deadline ? ' · hạn đăng ký ' + dateVN(p.deadline) : '') + '. Bấm một nút là đăng ký.&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;</div>' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#EEF3FA"><tr><td align="center" style="padding:24px 10px">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:640px;background:#ffffff;border-radius:18px;border-collapse:separate;overflow:hidden;font-family:' + FF + ';color:' + C.body + '">' +
    // ảnh đầu thư
    '<tr><td style="padding:0;background:#EAF2FD">' + ((hero || live) ? '<img src="' + esc(heroSrc) + '" width="640" alt="Thư mời tham gia: ' + esc(p.title) + '" style="display:block;width:100%;max-width:640px;height:auto;border:0">'
      : '<div style="padding:34px 32px"><div style="display:inline-block;background:#DCE8FB;color:' + C.brand + ';font-weight:700;font-size:12px;padding:6px 12px;border-radius:8px">THƯ MỜI ĐĂNG KÝ THAM GIA CHƯƠNG TRÌNH</div><div style="margin-top:14px;font-size:28px;font-weight:800;color:' + C.navy + ';line-height:1.25">' + esc(p.title) + '</div></div>') + '</td></tr>' +
    // lời chào
    '<tr><td class="pad" style="padding:30px 36px 6px;font-size:16px;line-height:1.65;color:' + C.ink + '"><b>Thân gửi ' + esc(np.call) + ',</b><br>' + intro + '</td></tr>' +
    // thẻ thông tin: ảnh do máy chủ vẽ lúc mở thư (thời gian, hình thức, đối tượng, người chia sẻ, hạn, số chỗ, liên hệ, trạng thái)
    (infoSrc ? '<tr><td class="pad" style="padding:18px 36px 0"><img src="' + esc(infoSrc) + '" width="560" alt="' + esc(infoAlt) + '" style="display:block;width:100%;max-width:560px;height:auto;border:0;border-radius:14px;font-size:14px;line-height:1.6;color:' + C.body + '">' +
      '</td></tr>'
      : (tiles.length ? '<tr><td class="tls" style="padding:16px 30px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>' + tiles.join("") + '</tr></table></td></tr>' : '')) +
    (when.main ? whenNoteRow() : '') +
    // nút
    '<tr><td align="center" style="padding:26px 20px 6px"><table role="presentation" cellpadding="0" cellspacing="0" class="cta"><tr><td align="center" bgcolor="' + C.brand + '" style="border-radius:40px;background:' + C.brand + ';background:linear-gradient(180deg,#1E6AD8,#1152B8)">' +
      '<a href="' + esc(url) + '" target="_blank" style="display:inline-block;padding:20px 54px;font-family:' + FF + ';font-size:18px;font-weight:800;letter-spacing:.02em;color:#ffffff;text-decoration:none;border-radius:40px">ĐĂNG KÝ THAM GIA NGAY &nbsp;&rarr;</a></td></tr></table>' +
      (p.deadline && !infoSrc ? '<table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:16px"><tr><td valign="middle" style="padding-right:8px">' + img("clock", 20) + '</td><td valign="middle" style="font-size:15px;color:' + C.body + '">Thời hạn đăng ký: <b style="color:' + C.navy + '">trước ' + vnTime(p.deadline).replace(" ngày ", " ngày ") + '</b>' + (leftText(p.deadline) ? ' <span style="color:#C2410C;font-weight:700">(' + leftText(p.deadline) + ')</span>' : '') + '</td></tr></table>' : '') +
      (seats && !infoSrc ? '<div style="margin-top:8px;font-size:14px;color:' + C.muted + '">' + seats + '</div>' : '') +
      '</td></tr>' +
    // vì sao nên tham gia
    '<tr><td class="pad" style="padding:26px 30px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:' + C.tile + ';border-radius:16px"><tr><td style="padding:22px 18px 22px">' +
      '<div style="padding:0 14px 14px;font-size:18px;font-weight:800;color:' + C.navy + '">VÌ SAO NÊN THAM GIA?</div>' +
      '<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>' + gains.map(reason).join("") + '</tr></table></td></tr></table></td></tr>' +
    // liên hệ
    (!infoSrc ? '<tr><td class="pad" style="padding:24px 36px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid ' + C.line + '"><tr><td style="padding-top:18px"><table role="presentation" cellpadding="0" cellspacing="0" class="ft"><tr>' +
      '<td valign="middle" style="padding-right:16px">' + img("phone", 52) + '</td><td valign="middle" style="font-size:14px;line-height:1.7;color:' + C.body + '">Mọi thắc mắc về chương trình, vui lòng liên hệ: <b style="color:' + C.navy + '">' + esc(contactName) + '</b><br>' +
      [p.phone ? 'Điện thoại: <b style="color:' + C.navy + '">' + esc(p.phone) + '</b>' : '', 'Email: <a href="mailto:' + esc(p.email || EMAIL_DEFAULT) + '" style="color:' + C.brand + ';font-weight:700;text-decoration:none">' + esc(p.email || EMAIL_DEFAULT) + '</a>', 'Zalo: <a href="' + esc(String(p.zalo || "").trim() ? "https://zalo.me/" + String(p.zalo).trim().replace(/\D/g, "") : ZALO_URL_DEFAULT) + '" target="_blank" style="color:' + C.brand + ';font-weight:700;text-decoration:none">' + esc(String(p.zalo || "").trim() || ZALO_DEFAULT) + '</a>'].filter(Boolean).join(' &nbsp;|&nbsp; ') +
      '</td></tr></table></td></tr></table></td></tr>' : '') +
    // ký tên
    '<tr><td class="pad" style="padding:22px 36px 8px;font-size:15px;line-height:1.6;color:' + C.ink + '">Trân trọng,<br><b style="color:' + C.navy + '">' + esc(org) + '</b></td></tr>' +
    // chân thư: xưng hô trang trọng "Anh/Chị <họ tên>" (chắc chắn thì "Anh"/"Chị"), liên kết dự phòng dạng chữ
    '<tr><td class="pad" style="padding:14px 36px 26px"><div style="border-top:1px solid ' + C.line + ';padding-top:14px;font-size:12px;line-height:1.7;color:#7C8AA5">' +
      'Thư mời này được gửi riêng đến ' + esc(fm.to) + ' (Mã nhân viên: ' + esc(cand.code) + '). Vui lòng không chuyển tiếp email này cho người khác.<br>' +
      'Nếu ' + esc(fm.h) + ' không có nhu cầu tham gia chương trình, vui lòng bỏ qua email này.<br>' +
      'Trong trường hợp không thể nhấn nút đăng ký, ' + esc(fm.h) + ' vui lòng truy cập đường dẫn dưới đây để đăng ký:<br>' +
      '<a href="' + esc(url) + '" target="_blank" style="color:' + C.brand + ';font-weight:700;text-decoration:underline">Liên kết đăng ký chương trình</a><br>' +
      '<a href="' + esc(allProgUrl) + '" target="_blank" style="color:' + C.brand + ';font-weight:700;text-decoration:underline">Xem tất cả chương trình đào tạo sắp diễn ra</a></div></td></tr>' +
    '</table></td></tr></table></body></html>';
  // chỉ gắn biểu tượng THỰC SỰ có trong thư (các ô thời gian / địa điểm / liên hệ đã nằm trong thẻ thông tin thì không gắn nữa)
  if (I) Object.keys(used).filter((k) => html.indexOf("cid:pg-" + k + '"') >= 0).forEach((k) => atts.push({ filename: k + ".png", content: I[k], contentType: "image/png", cid: "pg-" + k }));
  const text = "Thân gửi " + np.call + ",\n" + (D.intro.length ? D.intro.map((s) => stripRich(swapPronoun(s))).join("\n") + "\n\n" : "") + org + " trân trọng mời " + np.call + " đăng ký tham gia" + (named ? " " : " chương trình ") + p.title + "\n\n" +
    [["Thời gian dự kiến", [when.main, when.sub].filter(Boolean).join(" – ")], ["Hình thức / địa điểm", [where.main, where.sub].filter(Boolean).join(" – ")], ["Đối tượng", p.audience], ["Người chia sẻ", p.speaker], ["Hạn đăng ký", p.deadline ? "trước " + vnTime(p.deadline) : ""]].filter((r) => r[1]).map((r) => r[0] + ": " + r[1]).join("\n") +
    "\n\nĐĂNG KÝ THAM GIA NGAY (chỉ 1 lần bấm):\n" + url + "\n\nVì sao nên tham gia?\n" + gains.map((g) => "  • " + g).join("\n") +
    "\n\nMọi thắc mắc về chương trình, vui lòng liên hệ: " + contactName +
      [p.phone ? " · ĐT " + p.phone : "", " · " + (p.email || EMAIL_DEFAULT), " · Zalo " + (String(p.zalo || "").trim() || ZALO_DEFAULT)].join("") +
    "\n\nTrân trọng,\n" + org +
    "\n\n---\nThư mời này được gửi riêng đến " + fm.to + " (Mã nhân viên: " + cand.code + "). Vui lòng không chuyển tiếp email này cho người khác.\n" +
    "Nếu " + fm.h + " không có nhu cầu tham gia chương trình, vui lòng bỏ qua email này.\n" +
    "Trong trường hợp không thể nhấn nút đăng ký, " + fm.h + " vui lòng truy cập đường dẫn dưới đây để đăng ký:\n" + url +
    "\n\nXem tất cả chương trình đào tạo sắp diễn ra: " + allProgUrl;
  const subject = "Thư mời đăng ký chương trình đào tạo dành cho " + np.call + ": " + p.title + (left != null && left > 0 && left <= Math.max(3, Math.ceil(p.capacity * 0.2)) ? " (chỉ còn " + left + " chỗ)" : "");
  let previewHtml = html; atts.forEach((a) => { previewHtml = previewHtml.split("cid:" + a.cid).join("data:" + a.contentType + ";base64," + a.content.toString("base64")); });
  return { subject, html, text, attachments: atts.length ? atts : undefined, previewHtml };
}

// ---- email "NHẮC NHỞ HOÀN TẤT ĐĂNG KÝ" — khác hẳn inviteMail (lời mời LẦN ĐẦU) ----
// Dùng khi quản trị viên CHỦ ĐỘNG bấm nhắc lại những người ĐÃ ĐƯỢC MỜI nhưng CHƯA đăng ký (thường khi gần hết hạn
// đăng ký). Cùng nút "Đăng ký ngay" + đường link như inviteMail, nhưng thêm khung cảnh báo "ĐỪNG QUÊN HOÀN TẤT ĐĂNG
// KÝ!" và giọng văn nhắc nhở thay vì mời lần đầu. Mọi thông tin (thời gian/hình thức/đối tượng/hạn đăng ký/link Meet...)
// đều lấy TRỰC TIẾP từ p hiện tại (tham số truyền vào lúc xem trước hoặc lúc gửi thật) — admin sửa chương trình lúc
// nào thì lần xem trước/gửi sau đó phản ánh đúng thông tin mới nhất ngay, không có bản sao cũ nào được lưu riêng.
async function remindMail(p, cand, stats) {
  const url = joinUrl(p.id, cand.code), np = nameParts(cand.name), taken = (stats && stats.taken) || 0;
  const left = p.capacity ? Math.max(0, p.capacity - taken) : null, org = p.org || ORG_DEFAULT;
  const C = { navy: "#0B2A6B", brand: "#1559C4", ink: "#1C2B4A", body: "#33425E", muted: "#6B7A96", line: "#E1E8F3", tile: "#F1F6FD", warnBg: "#FFF6E0", warnLine: "#F0D58A", warnInk: "#7A4B00" };
  const FF = "'Be Vietnam Pro',Segoe UI,Arial,Helvetica,sans-serif";
  // Ảnh đầu thư: ảnh banner cố định (mail-assets/remind-hero.jpg, phục vụ qua đường dẫn tĩnh của trang, giống cách
  // assignmail.js/resultemail.js đã làm) — KHÔNG dùng ảnh vẽ động như inviteMail, vì banner "Nhắc đăng ký" này là
  // thiết kế cố định do quản trị viên cung cấp, không cần đổi theo từng chương trình.
  const atts = [], cid = (k) => "cid:pg-" + k;
  const base = String((cfg() && cfg().appUrl) || "https://kh.io.vn").replace(/\/+$/, "");
  const heroSrc = base + "/mail-assets/remind-hero.jpg";
  const allProgUrl = base + "/kiemtra/dangky-daotao.html"; // xem tất cả chương trình đào tạo sắp diễn ra
  let I = null;
  try { I = await require("./inviteart").icons(); } catch (e) { I = null; }
  const used = {};
  const img = (k, w, extra) => { if (!I || !I[k]) return ""; used[k] = 1; return '<img src="' + cid(k) + '" width="' + w + '" height="' + w + '" alt="" style="display:block;width:' + w + 'px;height:' + w + 'px;border:0' + (extra || "") + '">'; };
  const when = splitPipe(p.when), where = splitPipe(p.where), D = splitDesc(p.desc);
  const tile = (ic, label, v) => '<tr><td style="padding:0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="tlr"><tr>' +
    '<td width="56" valign="middle" style="padding:15px 0 15px 20px">' + img(ic, 36) + '</td><td valign="middle" style="padding:15px 20px 15px 14px">' +
    '<div style="font-size:12px;letter-spacing:.07em;color:' + C.muted + ';text-transform:uppercase">' + label + '</div>' +
    '<div style="margin-top:3px;font-size:16.5px;font-weight:800;color:' + C.navy + ';line-height:1.35">' + esc(v.main) + '</div>' +
    (v.sub ? '<div style="margin-top:2px;font-size:13.5px;color:' + C.body + ';line-height:1.45">' + esc(v.sub) + '</div>' : '') + '</td></tr></table></td></tr>';
  const tileBox = (arr) => '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:8px;background:' + C.tile + ';border:1px solid ' + C.line + ';border-radius:16px;border-collapse:separate">' + arr.map((t, i) => i ? t.replace('<tr><td style="padding:0">', '<tr><td style="padding:0;border-top:1px solid ' + C.line + '">') : t).join('') + '</table>';
  // "Thông tin chương trình" gồm ĐỦ 5 dòng theo đúng mẫu quản trị viên yêu cầu: Tên chương trình, Thời gian, Hình thức,
  // Đối tượng, Hạn đăng ký — khác bản trước (chỉ có 3 dòng, thiếu tên chương trình + hạn đăng ký).
  const tiles = [
    tile("target", "Tên chương trình", { main: p.title }),
    when.main ? tile("calendar", "Thời gian dự kiến", when) : "",
    where.main ? tile("pin", "Hình thức / địa điểm", where) : "",
    p.audience ? tile("people", "Đối tượng tham gia", { main: p.audience }) : "",
  ].filter(Boolean);
  const sectionLabel = (t) => '<div style="margin:0 0 4px;font-size:12.5px;font-weight:800;letter-spacing:.08em;color:' + C.muted + ';text-transform:uppercase">' + esc(t) + '</div>';
  // Chỉ gọi ĐẦY ĐỦ "Anh/Chị <Họ tên>" (np.call) ĐÚNG MỘT LẦN — ở lời chào đầu thư — còn lại trong toàn bộ thân thư chỉ
  // gọi "Anh"/"Chị" (fm.h) cho gọn, tránh lặp đi lặp lại tên đầy đủ nhiều lần đọc rối mắt (giống cách inviteMail() đã
  // làm ở đoạn chân thư: chỉ nêu tên đầy đủ một lần, các câu sau chỉ dùng "Anh/Chị").
  const fm = (function () { const h = require("./honorific").honorific(cand.name) || "Anh", nm = String(cand.name || "").trim(); return { h, to: nm ? h + " " + nm : h }; })();
  // Câu hỏi gợi mở + (nếu có) đoạn giới thiệu riêng của TỪNG chương trình (quản trị viên tự nhập trong phần "Giới thiệu &
  // lợi ích" khi tạo/sửa chương trình — giống đoạn D.intro đã dùng ở inviteMail) + câu chung nhắc lịch sắp diễn ra.
  const swapPronoun = (s) => String(s == null ? "" : s).replace(/\bbạn\b/gi, fm.h);
  const intro = esc(fm.h) + ' đã sẵn sàng tham gia chương trình đào tạo <b style="color:' + C.navy + '">' + esc(p.title) + '</b> chưa?' +
    (D.intro.length ? '<br><br><i>' + D.intro.map((s) => richHtml(swapPronoun(s))).join('<br>') + '</i>' : '') +
    '<br><br>Chương trình đào tạo sắp diễn ra sẽ là dịp để ' + esc(fm.h) + ' cập nhật kiến thức, củng cố kỹ năng và vận dụng hiệu quả hơn vào thực tế công việc.';
  const seats = p.capacity ? (left > 0 ? (left <= Math.max(3, Math.ceil(p.capacity * 0.2)) ? '🔥 Chỉ còn <b style="color:#C2410C">' + left + ' chỗ</b>' : 'Còn <b style="color:' + C.navy + '">' + left + '/' + p.capacity + ' chỗ</b>') : '<b>Đã đủ chỗ</b>') + (taken ? ' · ' + taken + ' đồng nghiệp đã đăng ký' : '')
    : (taken ? taken + ' đồng nghiệp đã đăng ký' : '');
  const warnText = esc(fm.h) + ' hãy hoàn tất đăng ký ngay hôm nay để xác nhận tham gia và chủ động sắp xếp công việc.';
  const contactName = p.contact || org;
  const html = '<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light">' +
    '<style>@media only screen and (max-width:560px){.pad{padding-left:20px!important;padding-right:20px!important}.tl{display:block!important;width:100%!important;padding:0 0 12px!important}.cta a{padding:17px 26px!important;font-size:16px!important}}</style></head>' +
    '<body style="margin:0;padding:0;background:#EEF3FA">' +
    '<div style="display:none;max-height:0;overflow:hidden;opacity:0">' + esc(org) + ' nhắc ' + esc(np.call) + ' hoàn tất đăng ký "' + esc(p.title) + '"' + (p.deadline ? ' · hạn đăng ký ' + dateVN(p.deadline) : '') + '.&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;</div>' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#EEF3FA"><tr><td align="center" style="padding:24px 10px">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:640px;background:#ffffff;border-radius:18px;border-collapse:separate;overflow:hidden;font-family:' + FF + ';color:' + C.body + '">' +
    '<tr><td style="padding:0;background:#EAF2FD"><img src="' + esc(heroSrc) + '" width="640" alt="Nhắc đăng ký: ' + esc(p.title) + '" style="display:block;width:100%;max-width:640px;height:auto;border:0"></td></tr>' +
    '<tr><td class="pad" style="padding:30px 36px 6px;font-size:16px;line-height:1.65;color:' + C.ink + '"><b>Thân gửi ' + esc(np.call) + ',</b><br>' + intro + '</td></tr>' +
    (tiles.length ? '<tr><td class="pad" style="padding:22px 36px 0">' + sectionLabel("Thông tin chương trình") + tileBox(tiles) + '</td></tr>' : '') +
    '<tr><td class="pad" style="padding:20px 36px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:' + C.warnBg + ';border:1px solid ' + C.warnLine + ';border-radius:14px"><tr><td style="padding:16px 18px">' +
      '<div style="font-size:14.5px;font-weight:800;color:' + C.warnInk + '">' + (p.deadline ? 'Hạn đăng ký: trước ' + esc(vnTime(p.deadline)) + (leftText(p.deadline) ? ' <span style="color:#C2410C">(' + esc(leftText(p.deadline)) + ')</span>' : '') : 'Đừng bỏ lỡ cơ hội tham gia!') + '</div>' +
      '<div style="margin-top:4px;font-size:14px;line-height:1.65;color:' + C.warnInk + '">' + warnText + '</div></td></tr></table></td></tr>' +
    '<tr><td align="center" style="padding:24px 20px 6px"><table role="presentation" cellpadding="0" cellspacing="0" class="cta"><tr><td align="center" bgcolor="' + C.brand + '" style="border-radius:40px;background:' + C.brand + ';background:linear-gradient(180deg,#1E6AD8,#1152B8)">' +
      '<a href="' + esc(url) + '" target="_blank" style="display:inline-block;padding:20px 54px;font-family:' + FF + ';font-size:18px;font-weight:800;letter-spacing:.02em;color:#ffffff;text-decoration:none;border-radius:40px">ĐĂNG KÝ THAM GIA NGAY &nbsp;&rarr;</a></td></tr></table>' +
      (seats ? '<div style="margin-top:8px;font-size:14px;color:' + C.muted + '">' + seats + '</div>' : '') +
      '</td></tr>' +
    ('<tr><td class="pad" style="padding:24px 36px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid ' + C.line + '"><tr><td style="padding-top:18px"><table role="presentation" cellpadding="0" cellspacing="0" class="ft"><tr>' +
      '<td valign="middle" style="padding-right:16px">' + img("phone", 52) + '</td><td valign="middle" style="font-size:14px;line-height:1.7;color:' + C.body + '">Mọi thắc mắc về chương trình, vui lòng liên hệ: <b style="color:' + C.navy + '">' + esc(contactName) + '</b><br>' +
      [p.phone ? 'Điện thoại: <b style="color:' + C.navy + '">' + esc(p.phone) + '</b>' : '', 'Email: <a href="mailto:' + esc(p.email || EMAIL_DEFAULT) + '" style="color:' + C.brand + ';font-weight:700;text-decoration:none">' + esc(p.email || EMAIL_DEFAULT) + '</a>', 'Zalo: <a href="' + esc(String(p.zalo || "").trim() ? "https://zalo.me/" + String(p.zalo).trim().replace(/\D/g, "") : ZALO_URL_DEFAULT) + '" target="_blank" style="color:' + C.brand + ';font-weight:700;text-decoration:none">' + esc(String(p.zalo || "").trim() || ZALO_DEFAULT) + '</a>'].filter(Boolean).join(' &nbsp;|&nbsp; ') +
      '</td></tr></table></td></tr></table></td></tr>') +
    '<tr><td class="pad" style="padding:22px 36px 8px;font-size:15px;line-height:1.6;color:' + C.ink + '">Hẹn gặp ' + esc(fm.h) + ' trong chương trình!<br><br>Trân trọng,<br><b style="color:' + C.navy + '">' + esc(org) + '</b></td></tr>' +
    '<tr><td class="pad" style="padding:14px 36px 26px"><div style="border-top:1px solid ' + C.line + ';padding-top:14px;font-size:12px;line-height:1.7;color:#7C8AA5">' +
      'Thư nhắc nhở này được gửi riêng đến ' + esc(fm.to) + ' (Mã nhân viên: ' + esc(cand.code) + '). Vui lòng không chuyển tiếp email này cho người khác.<br>' +
      'Nếu ' + esc(fm.h) + ' không có nhu cầu tham gia chương trình, vui lòng bỏ qua email này.<br>' +
      'Trong trường hợp không thể nhấn nút đăng ký, ' + esc(fm.h) + ' vui lòng truy cập đường dẫn dưới đây để đăng ký:<br>' +
      '<a href="' + esc(url) + '" target="_blank" style="color:' + C.brand + ';font-weight:700;text-decoration:underline">Liên kết đăng ký chương trình</a><br>' +
      '<a href="' + esc(allProgUrl) + '" target="_blank" style="color:' + C.brand + ';font-weight:700;text-decoration:underline">Xem tất cả chương trình đào tạo sắp diễn ra</a></div></td></tr>' +
    '</table></td></tr></table></body></html>';
  if (I) Object.keys(used).filter((k) => html.indexOf("cid:pg-" + k + '"') >= 0).forEach((k) => atts.push({ filename: k + ".png", content: I[k], contentType: "image/png", cid: "pg-" + k }));
  const text = "Thân gửi " + np.call + ",\n" + fm.h + " đã sẵn sàng tham gia chương trình đào tạo " + p.title + " chưa?\n" +
    (D.intro.length ? D.intro.map((s) => stripRich(swapPronoun(s))).join("\n") + "\n" : "") +
    "Chương trình đào tạo sắp diễn ra sẽ là dịp để " + fm.h + " cập nhật kiến thức, củng cố kỹ năng và vận dụng hiệu quả hơn vào thực tế công việc.\n\n" +
    "THÔNG TIN CHƯƠNG TRÌNH\n" +
    [["Tên chương trình", p.title], ["Thời gian dự kiến", [when.main, when.sub].filter(Boolean).join(" – ")], ["Hình thức / địa điểm", [where.main, where.sub].filter(Boolean).join(" – ")], ["Đối tượng tham gia", p.audience], ["Hạn đăng ký", p.deadline ? "Trước " + vnTime(p.deadline) + (leftText(p.deadline) ? " (" + leftText(p.deadline) + ")" : "") : ""]].filter((r) => r[1]).map((r) => "- " + r[0] + ": " + r[1]).join("\n") +
    "\n\nĐỪNG BỎ LỠ CƠ HỘI THAM GIA! " + warnText.replace(/<\/?[^>]+>/g, "") +
    "\n\nĐĂNG KÝ THAM GIA NGAY (chỉ 1 lần bấm):\n" + url +
    "\n\nMọi thắc mắc về chương trình, vui lòng liên hệ: " + contactName +
      [p.phone ? " · ĐT " + p.phone : "", " · " + (p.email || EMAIL_DEFAULT), " · Zalo " + (String(p.zalo || "").trim() || ZALO_DEFAULT)].join("") +
    "\n\nHẹn gặp " + fm.h + " trong chương trình!\n\nTrân trọng,\n" + org +
    "\n\n---\nThư nhắc nhở này được gửi riêng đến " + fm.to + " (Mã nhân viên: " + cand.code + "). Vui lòng không chuyển tiếp email này cho người khác.\n" +
    "Nếu " + fm.h + " không có nhu cầu tham gia chương trình, vui lòng bỏ qua email này.\n" +
    "Trong trường hợp không thể nhấn nút đăng ký, " + fm.h + " vui lòng truy cập đường dẫn dưới đây để đăng ký:\n" + url +
    "\n\nXem tất cả chương trình đào tạo sắp diễn ra: " + allProgUrl;
  const subject = "[KAROFILIVOTEC] MỜI ĐĂNG KÍ CT ĐÀO TẠO: " + p.title + (left != null && left > 0 && left <= Math.max(3, Math.ceil(p.capacity * 0.2)) ? " (chỉ còn " + left + " chỗ)" : "");
  let previewHtml = html; atts.forEach((a) => { previewHtml = previewHtml.split("cid:" + a.cid).join("data:" + a.contentType + ";base64," + a.content.toString("base64")); });
  return { subject, html, text, attachments: atts.length ? atts : undefined, previewHtml };
}

// ---- email xác nhận "Đăng ký thành công" (cùng bố cục/hình ảnh với thư mời, đổi nhãn + nội dung) ----
// Dùng khi người nhận TỰ đăng ký xong (qua link thư mời hoặc quét khuôn mặt) — không phải thư mời nữa nên không có nút "Đăng ký ngay".
async function successMail(p, cand, opts) {
  const np = nameParts(cand.name), org = p.org || ORG_DEFAULT;
  const honor = require("./honorific").honorific(cand.name, true) || "bạn";
  const C = { navy: "#0B2A6B", brand: "#1559C4", ink: "#1C2B4A", body: "#33425E", muted: "#6B7A96", line: "#E1E8F3", tile: "#F1F6FD" };
  const FF = "'Be Vietnam Pro',Segoe UI,Arial,Helvetica,sans-serif";
  // Không ép tagline riêng ở đây: giữ nguyên tagline admin đã đặt cho CHƯƠNG TRÌNH này (hoặc câu mặc định chung của inviteart.js nếu
  // chương trình chưa đặt) — tránh lặp lại lỗi gắn cứng câu mang tính bán hàng ("bứt phá doanh số") vào chương trình không liên quan.
  const heroP = Object.assign({}, p, { label: "ĐÃ ĐĂNG KÝ THÀNH CÔNG", script: ["Cảm ơn", "bạn đã", "đăng ký"] });
  const atts = [], cid = (k) => "cid:pg-" + k;
  let hero = null, I = null;
  // Ảnh đầu thư tạo MỘT LẦN lúc gửi (không "sống" như thư mời): nhãn "ĐÃ ĐĂNG KÝ THÀNH CÔNG" chỉ đúng tại đây, không nên tải lại ảnh mỗi lần mở thư.
  // Banner "Đăng ký thành công" là ảnh cố định (assets/success-hero.jpg, đã có chữ trong ảnh); hỏng thì quay về ảnh vẽ tự động.
  try { const A = require("./inviteart"); try { hero = require("fs").readFileSync(require("path").join(__dirname, "assets", "success-hero.jpg")); } catch (e2) { hero = await A.hero(heroP); } I = await A.icons(); } catch (e) { hero = null; I = null; }
  if (hero) atts.push({ filename: "xac-nhan.jpg", content: hero, contentType: "image/jpeg", cid: "pg-hero" });
  const heroSrc = cid("hero");
  const used = {};
  const img = (k, w, extra) => { if (!I || !I[k]) return ""; used[k] = 1; return '<img src="' + cid(k) + '" width="' + w + '" height="' + w + '" alt="" style="display:block;width:' + w + 'px;height:' + w + 'px;border:0' + (extra || "") + '">'; };
  const when = splitPipe(p.when), where = splitPipe(p.where);
  // Mỗi mục một hàng riêng, full-width (không chia 2 cột): tránh 2 ô cao thấp lệch nhau khi nội dung dài ngắn khác nhau (Outlook/Gmail không tự co giãn cho bằng nhau được).
  const tile = (ic, label, v) => '<tr><td style="padding:0 0 10px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:' + C.tile + ';border-radius:14px"><tr>' +
    '<td width="64" valign="middle" style="padding:18px 0 16px 20px">' + img(ic, 44) + '</td><td valign="middle" style="padding:18px 20px 16px 14px">' +
    '<div style="font-size:13px;letter-spacing:.06em;color:' + C.muted + ';text-transform:uppercase">' + label + '</div>' +
    '<div style="margin-top:4px;font-size:17px;font-weight:800;color:' + C.navy + ';line-height:1.35">' + esc(v.main) + '</div>' +
    (v.sub ? '<div style="margin-top:3px;font-size:14px;color:' + C.body + ';line-height:1.45">' + esc(v.sub) + '</div>' : '') + '</td></tr></table></td></tr>';
  const tiles = [when.main ? tile("calendar", "Thời gian dự kiến", when) : "", where.main ? tile("pin", "Hình thức / địa điểm", where) : ""].filter(Boolean);
  const already = !!(opts && opts.already);
  const intro = esc(org) + (already ? ' xác nhận: ' + esc(honor) + ' đã có tên trong danh sách chương trình đào tạo ' : ' xác nhận ' + esc(honor) + ' đã đăng ký thành công chương trình đào tạo ') +
    '“' + esc(p.title) + '”.';
  // Lời nhắn trước buổi học: câu nhắc chung, KHÔNG lấy phần giới thiệu/mời đăng ký của chương trình (nội dung đó viết để mời tham gia,
  // đọc trong thư xác nhận ĐÃ đăng ký thì lạc chủ đề, vd lẫn đoạn mô tả bán hàng/khách hàng của chương trình "Kỹ năng tư vấn...").
  const note = "Hãy sẵn sàng tham gia đầy đủ và đúng giờ để không bỏ lỡ nội dung quan trọng.";
  const contactName = p.contact || org;
  // Thư XÁC NHẬN đăng ký KHÔNG kèm đường dẫn tham gia (Google Meet…): link chỉ có trong thư MỜI THAM GIA (attendMail) gửi sau.
  const gcalBtn = '';
  const html = '<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light">' +
    '<style>@media only screen and (max-width:560px){.pad{padding-left:20px!important;padding-right:20px!important}.tl{display:block!important;width:100%!important;padding:0 0 12px!important}}</style></head>' +
    '<body style="margin:0;padding:0;background:#EEF3FA">' +
    '<div style="display:none;max-height:0;overflow:hidden;opacity:0">' + esc(org) + ' xác nhận ' + esc(np.call) + ' đã đăng ký thành công "' + esc(p.title) + '".&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;</div>' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#EEF3FA"><tr><td align="center" style="padding:24px 10px">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:640px;background:#ffffff;border-radius:18px;border-collapse:separate;overflow:hidden;font-family:' + FF + ';color:' + C.body + '">' +
    '<tr><td style="padding:0;background:#EAF2FD">' + (hero ? '<img src="' + esc(heroSrc) + '" width="640" alt="Đăng ký thành công: ' + esc(p.title) + '" style="display:block;width:100%;max-width:640px;height:auto;border:0">'
      : '<div style="padding:34px 32px"><div style="display:inline-block;background:#DCFCE7;color:#15803D;font-weight:700;font-size:12px;padding:6px 12px;border-radius:8px">ĐÃ ĐĂNG KÝ THÀNH CÔNG</div><div style="margin-top:14px;font-size:28px;font-weight:800;color:' + C.navy + ';line-height:1.25">' + esc(p.title) + '</div></div>') + '</td></tr>' +
    '<tr><td class="pad" style="padding:30px 36px 6px;font-size:16px;line-height:1.65;color:' + C.ink + '"><b><i>Thân gửi ' + esc(np.call) + ',</i></b><br>' + intro + '</td></tr>' +
    (tiles.length ? '<tr><td class="pad" style="padding:16px 36px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">' + tiles.join("") + '</table></td></tr>' : '') +
    (when.main ? whenNoteRow() : '') +
    gcalBtn +
    (!already ? '<tr><td class="pad" style="padding:22px 36px 0;font-size:14.5px;line-height:1.7;color:' + C.body + '">' + esc(note) +
      '<br><br>Cảm ơn ' + esc(honor) + ' đã đồng hành cùng các chương trình đào tạo của ' + esc(org) + '. Hẹn gặp ' + esc(honor) + ' tại khóa học!</td></tr>' : '') +
    ('<tr><td class="pad" style="padding:24px 36px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid ' + C.line + '"><tr><td style="padding-top:18px"><table role="presentation" cellpadding="0" cellspacing="0" class="ft"><tr>' +
      '<td valign="middle" style="padding-right:16px">' + img("phone", 52) + '</td><td valign="middle" style="font-size:14px;line-height:1.7;color:' + C.body + '">Mọi thắc mắc về chương trình, vui lòng liên hệ: <b style="color:' + C.navy + '">' + esc(contactName) + '</b><br>' +
      [p.phone ? 'Điện thoại: <b style="color:' + C.navy + '">' + esc(p.phone) + '</b>' : '', 'Email: <a href="mailto:' + esc(p.email || EMAIL_DEFAULT) + '" style="color:' + C.brand + ';font-weight:700;text-decoration:none">' + esc(p.email || EMAIL_DEFAULT) + '</a>', 'Zalo: <a href="' + esc(String(p.zalo || "").trim() ? "https://zalo.me/" + String(p.zalo).trim().replace(/\D/g, "") : ZALO_URL_DEFAULT) + '" target="_blank" style="color:' + C.brand + ';font-weight:700;text-decoration:none">' + esc(String(p.zalo || "").trim() || ZALO_DEFAULT) + '</a>'].filter(Boolean).join(' &nbsp;|&nbsp; ') +
      '</td></tr></table></td></tr></table></td></tr>') +
    '<tr><td class="pad" style="padding:22px 36px 8px;font-size:15px;line-height:1.6;color:' + C.ink + '">Trân trọng,<br><b style="color:' + C.navy + '">' + esc(org) + '</b></td></tr>' +
    '<tr><td class="pad" style="padding:14px 36px 26px"><div style="border-top:1px solid ' + C.line + ';padding-top:14px;font-size:12px;line-height:1.7;color:#7C8AA5">' +
      'Email xác nhận này được gửi riêng đến ' + esc(np.call) + ' (Mã nhân viên: ' + esc(cand.code) + '). Vui lòng không trả lời email này.</div></td></tr>' +
    '</table></td></tr></table></body></html>';
  if (I) Object.keys(used).filter((k) => html.indexOf("cid:pg-" + k + '"') >= 0).forEach((k) => atts.push({ filename: k + ".png", content: I[k], contentType: "image/png", cid: "pg-" + k }));
  const text = "Thân gửi " + np.call + ",\n" + org + (already ? " xác nhận: " + honor + " đã có tên trong danh sách chương trình đào tạo " : " xác nhận " + honor + " đã đăng ký thành công chương trình đào tạo ") + "“" + p.title + "”.\n\n" +
    [["Thời gian dự kiến", [when.main, when.sub].filter(Boolean).join(" – ")], ["Hình thức / địa điểm", [where.main, where.sub].filter(Boolean).join(" – ")]].filter((r) => r[1]).map((r) => r[0] + ": " + r[1]).join("\n") +
    (!already ? "\n\n" + note + "\n\nCảm ơn " + honor + " đã đồng hành cùng các chương trình đào tạo của " + org + ". Hẹn gặp " + honor + " tại khóa học!" : "") +
    "\n\nMọi thắc mắc về chương trình, vui lòng liên hệ: " + contactName +
      [p.phone ? " · ĐT " + p.phone : "", " · " + (p.email || EMAIL_DEFAULT), " · Zalo " + (String(p.zalo || "").trim() || ZALO_DEFAULT)].join("") +
    "\n\nTrân trọng,\n" + org +
    "\n\n---\nEmail xác nhận này được gửi riêng đến " + np.call + " (Mã nhân viên: " + cand.code + "). Vui lòng không trả lời email này.";
  const subject = (already ? "Xác nhận: " : "Đăng ký thành công: ") + p.title;
  // Đính kèm file .ics: bấm mở là lịch của người nhận (Google/Outlook/Apple) tự thêm sự kiện — không cần quyền Google gì.
  if (p.startAt && cand.email) {
    try {
      const ics = require("./ics").build({
        uid: "pg-" + p.id + "@kh.io.vn", title: p.title,
        description: "Đăng ký qua hệ thống kiểm tra đánh giá trực tuyến.",
        location: [where.main, where.sub].filter(Boolean).join(" · "),
        start: p.startAt, end: p.endAt, organizerName: org, organizerEmail: p.email || undefined, attendeeName: cand.name, attendeeEmail: cand.email
      });
      atts.push({ filename: "su-kien.ics", content: ics, contentType: "text/calendar; charset=utf-8; method=REQUEST" });
    } catch (e) { /* không bắt buộc, lỗi thì bỏ qua file đính kèm */ }
  }
  let previewHtml = html; atts.forEach((a) => { if (a.cid) previewHtml = previewHtml.split("cid:" + a.cid).join("data:" + a.contentType + ";base64," + a.content.toString("base64")); });
  return { subject, html, text, attachments: atts.length ? atts : undefined, previewHtml };
}

// ---- email THÔNG BÁO SỐ GIỜ ĐÀO TẠO TRONG THÁNG (gửi cho từng nhân viên) ----
// items: [{ title, date (ms), hours }] — các buổi người này đã có mặt trong tháng; month: "YYYY-MM"
async function hoursMail(cand, month, items, org0) {
  const np = nameParts(cand.name), org = org0 || ORG_DEFAULT, C = { navy: "#0B2A6B", brand: "#1559C4", ink: "#1C2B4A", body: "#33425E", muted: "#6B7A96", line: "#E1E8F3", tile: "#F1F6FD" };
  const FFh = "'Be Vietnam Pro',-apple-system,'Segoe UI',Roboto,Arial,sans-serif";
  const [yy, mm] = String(month).split("-"), mLabel = "tháng " + Number(mm) + "/" + yy;
  const fmtH = (h) => String(Math.round(h * 100) / 100).replace(".", ",");
  const total = (items || []).reduce((a, x) => a + (Number(x.hours) || 0), 0);
  const d2 = (ms) => { const d = new Date(ms + 7 * 3600e3); return String(d.getUTCDate()).padStart(2, "0") + "/" + String(d.getUTCMonth() + 1).padStart(2, "0"); };
  const rows = (items || []).map((x) => '<tr><td style="padding:12px 14px;border-top:1px solid ' + C.line + ';font-size:14px;color:' + C.muted + ';white-space:nowrap" valign="top">' + d2(x.date) + '</td>' +
    '<td style="padding:12px 8px;border-top:1px solid ' + C.line + ';font-size:14.5px;color:' + C.ink + ';line-height:1.45" valign="top">' + esc(x.title) + '</td>' +
    '<td align="right" style="padding:12px 14px;border-top:1px solid ' + C.line + ';font-size:14.5px;font-weight:800;color:' + C.navy + ';white-space:nowrap" valign="top">' + fmtH(x.hours) + ' giờ</td></tr>').join("");
  const atts = []; let hero = null;
  try { hero = await require("./inviteart").hero({ title: "Số giờ đào tạo " + mLabel, label: "TỔNG KẾT ĐÀO TẠO", script: ["Cảm ơn bạn", "đã đồng hành"], tagline: "Mỗi giờ đào tạo là một bước tiến trong công việc" }); } catch (e) { hero = null; }
  if (hero) atts.push({ filename: "tong-ket.jpg", content: hero, contentType: "image/jpeg", cid: "pg-hero" });
  const none = !(items || []).length;
  const html = '<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"></head>' +
    '<body style="margin:0;padding:0;background:#EEF3FA"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#EEF3FA"><tr><td align="center" style="padding:24px 10px">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:640px;background:#ffffff;border-radius:18px;border-collapse:separate;overflow:hidden;font-family:' + FFh + ';color:' + C.body + '">' +
    (hero ? '<tr><td style="padding:0;background:#EAF2FD"><img src="cid:pg-hero" width="640" alt="Số giờ đào tạo ' + esc(mLabel) + '" style="display:block;width:100%;max-width:640px;height:auto;border:0"></td></tr>' : '') +
    '<tr><td style="padding:30px 36px 6px;font-size:16px;line-height:1.65;color:' + C.ink + '"><b>Thân gửi ' + esc(np.call) + ',</b><div style="height:12px;line-height:12px;font-size:0">&nbsp;</div>' +
    (none ? esc(org) + ' gửi ' + esc(np.pron) + ' thông tin đào tạo ' + esc(mLabel) + '. Trong tháng này hệ thống chưa ghi nhận buổi đào tạo nào ' + esc(np.pron) + ' có mặt.'
      : 'Cảm ơn ' + esc(np.pron) + ' đã dành thời gian cho các buổi đào tạo trong ' + esc(mLabel) + '. Dưới đây là số giờ đào tạo ' + esc(np.pron) + ' đã tham gia.') + '</td></tr>' +
    (none ? '' : '<tr><td style="padding:18px 36px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:' + C.tile + ';border-radius:16px"><tr><td align="center" style="padding:24px 16px">' +
      '<div style="font-size:13px;letter-spacing:.08em;color:' + C.muted + ';text-transform:uppercase">Tổng số giờ đào tạo ' + esc(mLabel) + '</div>' +
      '<div style="margin-top:6px;font-size:44px;line-height:1.1;font-weight:900;color:' + C.brand + '">' + fmtH(total) + '<span style="font-size:20px;font-weight:800;color:' + C.navy + '"> giờ</span></div>' +
      '<div style="margin-top:6px;font-size:14px;color:' + C.body + '">' + items.length + ' buổi đào tạo có mặt</div></td></tr></table></td></tr>' +
      '<tr><td style="padding:18px 36px 0"><div style="font-size:12.5px;font-weight:800;letter-spacing:.08em;color:' + C.muted + ';text-transform:uppercase;margin:0 0 6px">Chi tiết các buổi</div>' +
      '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid ' + C.line + ';border-radius:12px;border-collapse:separate;overflow:hidden">' + rows + '</table></td></tr>') +
    '<tr><td style="padding:22px 36px 8px;font-size:15px;line-height:1.6;color:' + C.ink + '">Trân trọng,<br><b style="color:' + C.navy + '">' + esc(org) + '</b></td></tr>' +
    '<tr><td style="padding:14px 36px 26px"><div style="border-top:1px solid ' + C.line + ';padding-top:14px;font-size:12px;line-height:1.7;color:#7C8AA5">Thư gửi từ hệ thống tự động đến ' + esc(np.pron) + ' (Mã nhân viên: ' + esc(cand.code) + '). Số giờ tính theo các buổi đã được điểm danh có mặt. Vui lòng không trả lời email này.</div></td></tr>' +
    '</table></td></tr></table></body></html>';
  const subject = "[KAROFILIVOTEC] Số giờ đào tạo " + mLabel + " của " + np.call;
  const text = "Thân gửi " + np.call + ",\n" + (none ? "Trong " + mLabel + " hệ thống chưa ghi nhận buổi đào tạo nào bạn có mặt." : "Tổng số giờ đào tạo " + mLabel + ": " + fmtH(total) + " giờ (" + items.length + " buổi)\n" + items.map((x) => "- " + d2(x.date) + ": " + x.title + " – " + fmtH(x.hours) + " giờ").join("\n")) + "\n\nTrân trọng,\n" + org;
  return { subject, html, text, attachments: atts.length ? atts : undefined };
}

// ---- email "MỜI THAM GIA ĐÀO TẠO" — khác hẳn email xác nhận đăng ký (successMail) ở trên ----
// successMail: gửi TỰ ĐỘNG ngay lúc đăng ký xong, mục đích XÁC NHẬN hệ thống đã ghi nhận đăng ký.
// attendMail (hàm này): CHỈ gửi khi quản trị viên CHỦ ĐỘNG bấm — dùng ở giai đoạn chuẩn bị tổ chức buổi học, cho
// NHỮNG NGƯỜI ĐÃ ĐĂNG KÝ, nhắc lịch học/hình thức/link Meet + lưu ý cần thiết — không nhắc gì đến việc "đăng ký thành công".
async function attendMail(p, cand) {
  const np = nameParts(cand.name), org = p.org || ORG_DEFAULT;
  const C = { navy: "#0B2A6B", brand: "#1559C4", ink: "#1C2B4A", body: "#33425E", muted: "#6B7A96", line: "#E1E8F3", tile: "#F1F6FD" };
  const FF = "'Be Vietnam Pro',Segoe UI,Arial,Helvetica,sans-serif";
  const heroP = Object.assign({}, p, { label: "MỜI THAM GIA ĐÀO TẠO", script: ["Nâng cao kỹ năng", "Gia Tăng thu nhập!"] });
  const atts = [], cid = (k) => "cid:pg-" + k;
  let hero = null, I = null;
  try { const A = require("./inviteart"); try { hero = require("fs").readFileSync(require("path").join(__dirname, "assets", "attend-hero.jpg")); } catch (e2) { hero = await A.hero(heroP); } I = await A.icons(); } catch (e) { hero = null; I = null; }
  if (hero) atts.push({ filename: "thu-moi-tham-gia.jpg", content: hero, contentType: "image/jpeg", cid: "pg-hero" });
  const heroSrc = cid("hero");
  const used = {};
  const img = (k, w, extra) => { if (!I || !I[k]) return ""; used[k] = 1; return '<img src="' + cid(k) + '" width="' + w + '" height="' + w + '" alt="" style="display:block;width:' + w + 'px;height:' + w + 'px;border:0' + (extra || "") + '">'; };
  const when = splitPipe(p.when), where = splitPipe(p.where);
  const tile = (ic, label, v, btn) => '<tr><td style="padding:0 0 10px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:' + C.tile + ';border-radius:14px"><tr>' +
    '<td width="64" valign="middle" style="padding:18px 0 16px 20px">' + img(ic, 44) + '</td><td valign="middle" style="padding:18px 20px 16px 14px">' +
    '<div style="font-size:13px;letter-spacing:.06em;color:' + C.muted + ';text-transform:uppercase">' + label + '</div>' +
    '<div style="margin-top:4px;font-size:17px;font-weight:800;color:' + C.navy + ';line-height:1.35">' + esc(v.main) + '</div>' +
    (v.sub ? '<div style="margin-top:3px;font-size:14px;color:' + C.body + ';line-height:1.45">' + esc(v.sub) + '</div>' : '') + '</td>' + (btn ? '<td valign="middle" align="right" style="padding:0 18px 0 0;white-space:nowrap">' + btn + '</td>' : '') + '</tr></table></td></tr>';
  const tiles = [when.main ? tile("calendar", "Thời gian", when) : "", where.main ? tile("pin", "Hình thức / địa điểm", where, p.gcalMeetLink ? '<table role="presentation" cellpadding="0" cellspacing="0"><tr><td bgcolor="#17794A" style="background:#17794A;background:linear-gradient(135deg,#1B8E57,#17794A);border-radius:10px"><a href="' + esc(p.gcalMeetLink) + '" target="_blank" style="display:block;padding:10px 16px;font-size:13.5px;font-weight:800;color:#ffffff;text-decoration:none;white-space:nowrap">Vào Google Meet</a></td></tr></table>' : "") : ""].filter(Boolean);
  // Không nhắc "đăng ký" ở đây — chỉ mời tham gia buổi học sắp diễn ra, vì người nhận đã đăng ký từ trước rồi.
  // Câu giới thiệu mục đích + lưu ý đều có thể tự khai báo riêng theo chương trình (p.attendIntro / p.attendNotes trong form "Sửa");
  // để trống thì dùng nội dung mặc định bên dưới.
  const introText = String(p.attendIntro || "").trim() || ("Nhằm hỗ trợ " + np.pron + " cập nhật kiến thức, phát triển năng lực và chia sẻ kinh nghiệm thực tiễn, góp phần nâng cao hiệu quả công việc từ đó tăng thu nhập.");
  const intro = richHtml(introText) + '<br>' +
    esc(org) + ' mời ' + esc(np.pron) + ' tham gia chương trình đào tạo <b style="color:' + C.navy + '">' + esc(p.title) + '</b>.';
  // when.main thường đã có sẵn chữ "Ngày " ở đầu (ví dụ "Ngày 24/12/2026") nên bỏ chữ đó đi, tránh lặp "ngày Ngày ...".
  const whenDateOnly = when.main.replace(/^ngày\s+/i, "");
  const closing = "Chân thành cảm ơn và hẹn gặp lại" + (whenDateOnly ? " ngày " + esc(whenDateOnly) : "") + "!";
  const noteItems = (Array.isArray(p.attendNotes) && p.attendNotes.length ? p.attendNotes : [
    "Chủ động sắp xếp công việc để tham gia đầy đủ và đúng giờ.",
    "Chuẩn bị các điều kiện cần thiết theo hình thức tổ chức.",
    "Tích cực trao đổi, tương tác và tham gia các hoạt động trong chương trình."
  ]);
  const sectionLabel = (t) => '<div style="margin:0 0 4px;font-size:12.5px;font-weight:800;letter-spacing:.08em;color:' + C.muted + ';text-transform:uppercase">' + esc(t) + '</div>';
  const contactName = p.contact || org;
  const zaloNum = String(p.zalo || "").trim() || ZALO_DEFAULT;
  const zaloUrl = String(p.zalo || "").trim() ? "https://zalo.me/" + zaloNum.replace(/\D/g, "") : ZALO_URL_DEFAULT;
  // Link Google Meet lấy TRỰC TIẾP từ thông tin chương trình hiện tại (p.gcalMeetLink) — luôn là link mới nhất tại thời điểm gửi.
  // Luôn kèm bgcolor + màu nền đặc TRƯỚC gradient làm dự phòng: một số ứng dụng mail (Outlook, một số app
  // Android/Samsung Mail...) không hiểu CSS linear-gradient và bỏ qua luôn background, khiến nút thành nền
  // trắng/chữ trắng (không đọc được chữ) nếu không có dự phòng này — giống cách nút CTA ở inviteMail() đã làm.
  const gcalBtn = p.gcalMeetLink ? '<tr><td class="pad" style="padding:22px 36px 0">' + sectionLabel("Tham gia chương trình") + '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:8px">' +
    '<tr><td bgcolor="#17794A" style="background:#17794A;background:linear-gradient(135deg,#1B8E57,#17794A);border-radius:14px;text-align:center">' +
    '<a href="' + esc(p.gcalMeetLink) + '" target="_blank" style="display:block;padding:16px 20px;font-size:15px;font-weight:800;color:#ffffff;text-decoration:none;letter-spacing:.2px">Tham gia Google Meet</a>' +
    '</td></tr></table></td></tr>' : '';
  const cfUrl = confirmUrl(p.id, cand.code);
  // Hai nút hành động đặt chung MỘT khối: (1) Xác nhận tham gia — nút chính; (2) Vào Google Meet — nút phụ, dùng khi buổi bắt đầu.
  const confirmBtn = '<tr><td class="pad" style="padding:22px 36px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">' +
    '<tr><td bgcolor="#1559C4" style="background:#1559C4;background:linear-gradient(135deg,#2F7BFF,#1559C4);border-radius:14px;text-align:center">' +
    '<a href="' + esc(cfUrl) + '" target="_blank" style="display:block;padding:16px 20px;font-size:15px;font-weight:800;color:#ffffff;text-decoration:none;letter-spacing:.2px">Xác nhận tham gia</a></td></tr></table>' +
    '<div style="margin-top:8px;font-size:12.5px;line-height:1.5;color:' + C.muted + ';text-align:center">Bấm để cho ' + esc(org) + ' biết bạn sẽ tham dự buổi đào tạo.</div></td></tr>';
  const html = '<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light">' +
    '<style>@media only screen and (max-width:560px){.pad{padding-left:20px!important;padding-right:20px!important}.tl{display:block!important;width:100%!important;padding:0 0 12px!important}}</style></head>' +
    '<body style="margin:0;padding:0;background:#EEF3FA">' +
    '<div style="display:none;max-height:0;overflow:hidden;opacity:0">' + esc(org) + ' mời ' + esc(np.pron) + ' tham gia buổi đào tạo "' + esc(p.title) + '".&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;</div>' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#EEF3FA"><tr><td align="center" style="padding:24px 10px">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:640px;background:#ffffff;border-radius:18px;border-collapse:separate;overflow:hidden;font-family:' + FF + ';color:' + C.body + '">' +
    '<tr><td style="padding:0;background:#EAF2FD">' + (hero ? '<img src="' + esc(heroSrc) + '" width="640" alt="Mời tham gia đào tạo: ' + esc(p.title) + '" style="display:block;width:100%;max-width:640px;height:auto;border:0">'
      : '<div style="padding:34px 32px"><div style="display:inline-block;background:#DBEAFE;color:#1D4ED8;font-weight:700;font-size:12px;padding:6px 12px;border-radius:8px">MỜI THAM GIA ĐÀO TẠO</div><div style="margin-top:14px;font-size:28px;font-weight:800;color:' + C.navy + ';line-height:1.25">' + esc(p.title) + '</div></div>') + '</td></tr>' +
    '<tr><td class="pad" style="padding:30px 36px 6px;font-size:16px;line-height:1.65;color:' + C.ink + '"><b>Thân gửi ' + esc(np.call) + ',</b><div style="height:12px;line-height:12px;font-size:0">&nbsp;</div>' + intro + '</td></tr>' +
    (tiles.length ? '<tr><td class="pad" style="padding:22px 36px 0">' + sectionLabel("Thông tin chương trình") + '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:8px">' + tiles.join("") + '</table></td></tr>' : '') +
    confirmBtn +
    '<tr><td class="pad" style="padding:22px 36px 0;font-size:14.5px;line-height:1.7;color:' + C.body + '">' + sectionLabel("Một số lưu ý") +
      '<ul style="margin:6px 0 0;padding-left:20px">' + noteItems.map((n) => '<li style="margin-bottom:4px">' + richHtml(n) + '</li>').join("") + '</ul></td></tr>' +
    '<tr><td class="pad" style="padding:18px 36px 0;font-size:14.5px;line-height:1.7;color:' + C.body + '">' + closing + '</td></tr>' +
    ('<tr><td class="pad" style="padding:24px 36px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid ' + C.line + '"><tr><td style="padding-top:18px"><table role="presentation" cellpadding="0" cellspacing="0" class="ft"><tr>' +
      '<td valign="middle" style="padding-right:16px">' + img("phone", 52) + '</td><td valign="middle" style="font-size:14px;line-height:1.7;color:' + C.body + '">Mọi thắc mắc về chương trình, vui lòng liên hệ: <b style="color:' + C.navy + '">' + esc(contactName) + '</b><br>' +
      [p.phone ? 'Điện thoại: <b style="color:' + C.navy + '">' + esc(p.phone) + '</b>' : '', 'Email: <a href="mailto:' + esc(p.email || EMAIL_DEFAULT) + '" style="color:' + C.brand + ';font-weight:700;text-decoration:none">' + esc(p.email || EMAIL_DEFAULT) + '</a>', 'Zalo: <a href="' + esc(zaloUrl) + '" target="_blank" style="color:' + C.brand + ';font-weight:700;text-decoration:none">' + esc(zaloNum) + '</a>'].filter(Boolean).join(' &nbsp;|&nbsp; ') +
      '</td></tr></table></td></tr></table></td></tr>') +
    '<tr><td class="pad" style="padding:22px 36px 8px;font-size:15px;line-height:1.6;color:' + C.ink + '">Trân trọng,<br><b style="color:' + C.navy + '">' + esc(org) + '</b></td></tr>' +
    '<tr><td class="pad" style="padding:14px 36px 26px"><div style="border-top:1px solid ' + C.line + ';padding-top:14px;font-size:12px;line-height:1.7;color:#7C8AA5">' +
      'Thư gửi từ hệ thống tự động đến ' + esc(np.pron) + ' (Mã nhân viên: ' + esc(cand.code) + '). Vui lòng không trả lời email này.</div></td></tr>' +
    '</table></td></tr></table></body></html>';
  if (I) Object.keys(used).filter((k) => html.indexOf("cid:pg-" + k + '"') >= 0).forEach((k) => atts.push({ filename: k + ".png", content: I[k], contentType: "image/png", cid: "pg-" + k }));
  const text = "Thân gửi " + np.call + ",\n" +
    stripRich(introText) + "\n" +
    org + " mời " + np.pron + " tham gia chương trình đào tạo “" + p.title + "”.\n\n" +
    "THÔNG TIN CHƯƠNG TRÌNH\n" +
    [["Thời gian", [when.main, when.sub].filter(Boolean).join(" – ")], ["Hình thức / địa điểm", [where.main, where.sub].filter(Boolean).join(" – ")]].filter((r) => r[1]).map((r) => "- " + r[0] + ": " + r[1]).join("\n") +
    "\n\nXÁC NHẬN THAM GIA\n" + cfUrl + (p.gcalMeetLink ? "\n\nTHAM GIA CHƯƠNG TRÌNH\n" + p.gcalMeetLink : "") +
    "\n\nMỘT SỐ LƯU Ý\n" + noteItems.map((n) => "- " + stripRich(n)).join("\n") +
    "\n\n" + closing.replace(/<\/?[^>]+>/g, "") +
    "\n\nMọi thắc mắc về chương trình, vui lòng liên hệ: " + contactName +
      [p.phone ? " · ĐT " + p.phone : "", " · " + (p.email || EMAIL_DEFAULT), " · Zalo " + zaloNum].join("") +
    "\n\nTrân trọng,\n" + org +
    "\n\n---\nThư gửi từ hệ thống tự động đến " + np.pron + " (Mã nhân viên: " + cand.code + "). Vui lòng không trả lời email này.";
  const subject = "Thư mời tham gia đào tạo: " + p.title;
  if (p.startAt && cand.email) {
    try {
      const ics = require("./ics").build({
        uid: "pg-" + p.id + "@kh.io.vn", title: p.title,
        description: "Thư mời tham gia đào tạo qua hệ thống kiểm tra đánh giá trực tuyến." + (p.gcalMeetLink ? "\nGoogle Meet: " + p.gcalMeetLink : ""),
        location: p.gcalMeetLink || [where.main, where.sub].filter(Boolean).join(" · "),
        start: p.startAt, end: p.endAt, organizerName: org, organizerEmail: p.email || undefined, attendeeName: cand.name, attendeeEmail: cand.email
      });
      atts.push({ filename: "su-kien.ics", content: ics, contentType: "text/calendar; charset=utf-8; method=REQUEST" });
    } catch (e) { /* không bắt buộc, lỗi thì bỏ qua file đính kèm */ }
  }
  let previewHtml = html; atts.forEach((a) => { if (a.cid) previewHtml = previewHtml.split("cid:" + a.cid).join("data:" + a.contentType + ";base64," + a.content.toString("base64")); });
  return { subject, html, text, attachments: atts.length ? atts : undefined, previewHtml };
}
async function markAttendMail(id, sent, failed) {
  await store.update(regKey(id), (cur) => {
    const c = cur && typeof cur === "object" && !cur.deleted ? cur : {};
    c.attendMail = c.attendMail || {};
    (sent || []).forEach((s) => { const o = c.attendMail[s.code] || { n: 0 }; c.attendMail[s.code] = { name: s.name, email: s.email, at: Date.now(), ok: true, error: "", n: (o.n || 0) + 1, first: o.first || Date.now() }; });
    (failed || []).forEach((f) => { const o = c.attendMail[f.code] || { n: 0 }; c.attendMail[f.code] = { name: o.name || "", email: o.email || "", at: Date.now(), ok: false, error: f.reason || "", n: o.n || 0, first: o.first || Date.now() }; });
    return c;
  });
}

// ---------- thông báo cho quản trị viên: việc nhân viên tự đăng ký / huỷ đăng ký chương trình (không cần duyệt, nhưng vẫn nên biết) ----------
// Gộp theo chương trình trong 7 ngày gần nhất (giống cách "xác nhận điểm" gộp số người/đợt), chỉ để biết, không cần xử lý.
// Một thông báo riêng cho TỪNG NGƯỜI đăng ký/huỷ (không gộp chung "N người..." theo chương trình nữa),
// để quản trị viên biết chính xác ai vừa đăng ký/huỷ chương trình nào.
async function notifications() {
  const out = [], week = Date.now() - 7 * 864e5;
  const all = (await list()).slice(0, 40);
  const docs = await Promise.all(all.map((p) => Promise.all([regs(p.id), getConfirms(p.id)]).then((a) => ({ p, r: a[0], cf: a[1] || {} })).catch(() => null)));
  docs.forEach((d) => {
    if (!d) return;
    const { p, r, cf } = d;
    Object.keys(cf || {}).forEach((k) => { // người nhận bấm "Xác nhận tham gia" trong thư mời tham gia đào tạo
      const x = cf[k], nm = ((r.regs || {})[k] || {}).name || k; if (!x || !x.at || x.at < week || /^\s*test\s+h(ệ|e)\s+th(ố|o)ng/i.test(nm)) return;
      out.push({ kind: "pgAttend", act: false, id: "pgattend:" + p.id + ":" + k, at: x.at, title: nm + " đã xác nhận tham gia", sub: p.title, programId: p.id, code: k, name: nm });
    });
    Object.keys(r.regs || {}).forEach((k) => {
      const x = r.regs[k]; if (!x || x.at < week) return;
      out.push({ kind: "pgReg", act: false, id: "pgreg:" + p.id + ":" + k, at: x.at, title: (x.name || k) + " đã đăng ký chương trình", sub: p.title, programId: p.id, code: k, name: x.name || "" });
    });
    Object.keys(r.cancels || {}).forEach((k) => {
      const x = r.cancels[k]; if (!x || x.at < week) return;
      out.push({ kind: "pgCancel", act: false, id: "pgcancel:" + p.id + ":" + k + ":" + x.at, at: x.at, title: (x.name || k) + " đã huỷ đăng ký chương trình", sub: p.title, programId: p.id, code: k, name: x.name || "" });
    });
  });
  return out;
}


// Ảnh khuôn mặt lúc đăng ký chương trình (bằng chứng ai đã đăng ký): kt/progphoto/<mã chương trình>/<MÃ NV>.json { photo, at }.
// Chỉ quản trị viên xem được (op "photo" của api/kt-program). Mỗi lần quét lại thì ghi đè bằng ảnh mới nhất.
const photoKey = (pid, code) => "kt/progphoto/" + String(pid).replace(/[^A-Za-z0-9_-]/g, "") + "/" + String(code).toUpperCase().replace(/[^A-Z0-9_-]/g, "") + ".json";
async function savePhoto(pid, code, photo, via) {
  if (!pid || !code || typeof photo !== "string" || !/^data:image\/jpe?g;base64,/i.test(photo) || photo.length > 350000) return false;
  try { await require("./store").put(photoKey(pid, code), { photo, at: Date.now(), via: via || "" }); return true; } catch (e) { return false; }
}
async function getPhoto(pid, code) { try { return await require("./store").get(photoKey(pid, code)); } catch (e) { return null; } }
async function photoCodes(pid) {
  try { const pre = photoKey(pid, "X").replace(/X\.json$/, ""); return (await require("./store").list(pre)).map((n) => n.slice(pre.length).replace(/\.json$/, "")); } catch (e) { return []; }
}

module.exports = { EMAIL_DEFAULT, ZALO_DEFAULT, ZALO_URL_DEFAULT, hoursMail, confirmUrl, getConfirms, confirmAttend, setExcluded, isExcluded, greet, nameParts, savePhoto, getPhoto, photoCodes, seedPlan, eligible, targetText, titleKey, syncExam, ensureExam, ensureCalendarEvent, ORG_DEFAULT, ASK_DEFAULT, answer, list, get, regs, save, remove, token, readToken, joinUrl, stateOf, act, markInvited, inviteMail, remindMail, successMail, attendMail, markAttendMail, vnTime, up, notifications };
