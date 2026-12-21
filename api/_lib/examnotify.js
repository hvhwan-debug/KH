// Tự động gửi email mời làm bài khi nhân viên được HỆ THỐNG GÁN vào một đề kiểm tra (theo "Đối tượng thi" +
// "Gán nhân viên làm đề này"), để họ biết mà vào kiểm tra — không cần quản trị viên tự soạn/gửi thủ công.
// - Chạy ngay sau khi tạo/sửa đề (api/kt-admin saveExam) để người mới được gán nhận thư sớm, và chạy định kì
//   trong cron (api/cron) để bắt những đợt sau (thêm mã NV, mở rộng đối tượng, nhân viên mới có email…).
// - Chỉ gửi cho người CHƯA từng được mời của ĐÚNG đề này: lưu danh sách mã NV đã mời vào exam.invitedCodes,
//   nên gọi lại nhiều lần (cron mỗi 30 phút) không gửi trùng; người gửi lỗi/kẹt giờ sẽ được thử lại lượt sau.
const quiz = require("./quiz");
const mail = require("./mail");
const assignmail = require("./assignmail");

// Nội dung thư mời theo ĐÚNG đề và ĐÚNG người: số câu người đó nhận (theo nhóm ngành/miền), thời gian làm bài, số lượt,
// giờ mở đề (nếu chưa mở), hạn chót, mô tả đề; lời nhắn / câu kết riêng của đề nếu quản trị viên đã soạn.
async function examMaterials(examId) {
  // Tài liệu ôn tập gắn với đề này — không hiện ở màn bắt đầu làm bài nữa, mà gửi kèm link ngay trong email mời.
  try {
    const d = await require("./hoclieu").load();
    return d.items.filter((x) => x.status !== "draft" && (x.exams || []).indexOf(examId) >= 0)
      .map((x) => ({ id: x.id, title: x.title, type: x.type })).slice(0, 8);
  } catch (e) { return []; }
}
async function inviteMsg(exam, settings, c, link, replaces) {
  let questions = 0; try { questions = quiz.countFor(settings, quiz.normSegment(c.segment), c.region); } catch (e) { questions = 0; }
  const total = settings.timeMode === "total", spq = Math.max(10, settings.secondsPerQuestion || 60);
  const duration = total ? (Math.max(1, parseInt(settings.totalMinutes, 10) || 30) + " phút") : (questions ? "~" + Math.max(1, Math.round(questions * spq / 60)) + " phút" : spq + " giây/câu");
  const lim = quiz.attemptLimit(settings), attempts = lim === Infinity ? "Không giới hạn" : lim + " lượt";
  const materials = await examMaterials(exam.id);
  const matUrl = (id) => cfg().appUrl + "/kiemtra/hoclieu.html?exam=" + encodeURIComponent(exam.id) + (id ? "#" + encodeURIComponent(id) : "");
  return assignmail.build({ name: c.name, title: settings.examTitle || exam.title || exam.id, description: exam.description || "", questions, duration, attempts,
    openMs: exam.openAt || 0, deadlineMs: exam.closeAt || 0, ctaUrl: link, manager: c.manager || "", note: exam.inviteNote || "", compliance: settings.complianceEnabled ? { hi: settings.complianceHighMin, mid: settings.complianceMidMin, low: settings.complianceLowMin } : null, closing: exam.inviteClosing || "", replaces: !!replaces,
    materials: materials.map((m) => ({ title: m.title, type: m.type, url: matUrl(m.id) })) });
}
const { cfg } = require("./config");

const MAX_PER_RUN = 300; // mỗi đề mỗi lượt chạy, để không vượt ngân sách thời gian
const TIME_BUDGET = 25000, CONC = 4; // gửi song song tối đa 4 thư một lúc, trong vòng 25 giây mỗi lượt chạy

async function run(opts) {
  opts = opts || {};
  const t0 = Date.now();
  const exams = await quiz.getExams();
  const cands = await quiz.getCandidates();
  const targets = exams.filter((e) => !opts.examId || e.id === opts.examId);
  let sent = 0, examsTouched = 0;
  for (const exam of targets) {
    if (Date.now() - t0 > TIME_BUDGET) break; // hết giờ: các đề còn lại sẽ được xử lý ở lượt chạy sau (cron)
    if (exam.inviteOff || exam.practice) continue; // đề tắt mời tự động, hoặc đề thi thử: không gửi
    let settings; try { settings = await quiz.getExamSettings(exam.id); } catch (e) { continue; }
    const invited = new Set((exam.invitedCodes || []).map(quiz.normCode));
    const eligible = cands.filter((c) => c.email && quiz.inAudience(settings, c) && !invited.has(quiz.normCode(c.code)));
    if (!eligible.length) continue;
    const title = exam.examTitle || exam.title || exam.id;
    const link = cfg().appUrl + "/kiemtra/?exam=" + encodeURIComponent(exam.id);
    const list = eligible.slice(0, MAX_PER_RUN);
    const done = [];
    let idx = 0, stopped = false;
    async function worker() {
      while (idx < list.length && !stopped) {
        if (Date.now() - t0 > TIME_BUDGET) return;
        const c = list[idx++];
        try {
          const msg = await inviteMsg(exam, settings, c, link, false);
          const ok = await mail.send({ fromName: mail.KT_NAME, to: c.email, subject: msg.subject, html: msg.html, text: msg.text });
          if (ok === false) { stopped = true; return; } // chưa cấu hình SMTP: dừng hẳn, không thử tiếp người khác
          done.push(quiz.normCode(c.code)); sent++;
        } catch (e) { /* lỗi gửi riêng người này: bỏ qua, thử lại ở lượt sau */ }
      }
    }
    await Promise.all(Array.from({ length: Math.min(CONC, list.length) }, worker));
    if (done.length) { exam.invitedCodes = Array.from(new Set([...(exam.invitedCodes || []), ...done])); examsTouched++; }
  }
  if (examsTouched) await quiz.saveExams(exams);
  return { sent, exams: examsTouched };
}

// Gửi LẠI thư mời (thủ công, do quản trị viên bấm): chỉ người thuộc đối tượng, có email và CHƯA nộp bài của đề này.
// Thư có dòng "thay thế thông báo trước, bỏ qua email cũ". Mã NV đã được gửi lại lưu ở exam.resentCodes nên bấm lại không gửi trùng;
// fresh = true để bắt đầu đợt gửi lại mới. dry = true chỉ đếm, không gửi.
async function resend(examId, opts) {
  opts = opts || {};
  const t0 = Date.now();
  const exams = await quiz.getExams();
  const exam = exams.find((e) => e.id === examId);
  if (!exam) return { ok: false, error: "Không tìm thấy đề thi." };
  const settings = await quiz.getExamSettings(exam.id);
  const cands = await quiz.getCandidates();
  const doneSet = new Set((await quiz.getIndex()).filter((a) => a.status === "submitted" && (a.period || "") === settings.examPeriod).map((a) => quiz.normCode(a.code)));
  const resent = new Set(opts.fresh ? [] : (exam.resentCodes || []).map(quiz.normCode));
  const inAud = cands.filter((c) => quiz.inAudience(settings, c));
  const notDone = inAud.filter((c) => !doneSet.has(quiz.normCode(c.code)));
  const pending = notDone.filter((c) => c.email && !resent.has(quiz.normCode(c.code)));
  const stats = {
    audience: inAud.length, done: inAud.length - notDone.length,
    noEmail: notDone.filter((c) => !c.email).length,
    alreadyResent: notDone.filter((c) => c.email && resent.has(quiz.normCode(c.code))).length,
    pending: pending.length
  };
  const title = exam.examTitle || exam.title || exam.id;
  if (opts.dry) return { ok: true, dry: true, stats, title };
  if (!opts.confirm) return { ok: false, error: "Cần xác nhận trước khi gửi." };
  if (!pending.length) return { ok: true, sent: 0, remaining: 0, stats, title };
  const link = cfg().appUrl + "/kiemtra/?exam=" + encodeURIComponent(exam.id);
  const list = pending.slice(0, MAX_PER_RUN);
  const done = [];
  let idx = 0, stopped = false, noSmtp = false;
  async function worker() {
    while (idx < list.length && !stopped) {
      if (Date.now() - t0 > TIME_BUDGET) return;
      const c = list[idx++];
      try {
        const msg = await inviteMsg(exam, settings, c, link, true);
        const ok = await mail.send({ fromName: mail.KT_NAME, to: c.email, subject: msg.subject, html: msg.html, text: msg.text });
        if (ok === false) { stopped = true; noSmtp = true; return; }
        done.push(quiz.normCode(c.code));
      } catch (e) { /* lỗi riêng người này: bấm gửi tiếp sẽ thử lại */ }
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONC, list.length) }, worker));
  if (noSmtp && !done.length) return { ok: false, error: "Chưa cấu hình gửi email (SMTP), chưa gửi được thư nào." };
  exam.resentCodes = Array.from(new Set([...(opts.fresh ? [] : (exam.resentCodes || [])), ...done]));
  exam.resentAt = Date.now();
  await quiz.saveExams(exams);
  return { ok: true, sent: done.length, remaining: pending.length - done.length, stats, title };
}

// MỜI LÀM BÀI (thủ công, nút "Mời làm bài" ở Cài đặt đề → Đối tượng): gửi thư mời THƯỜNG (không có nhãn [Cập nhật]) cho người
// thuộc đối tượng, có email, CHƯA nộp bài và CHƯA từng nhận thư mời của đề này (exam.invitedCodes / resentCodes).
// fresh = true: gửi cả người đã nhận thư mời trước đó (vẫn bỏ người đã nộp). dry = true: chỉ đếm + trả bản xem thử email.
async function invite(examId, opts) {
  opts = opts || {};
  const t0 = Date.now();
  const exams = await quiz.getExams();
  const exam = exams.find((e) => e.id === examId);
  if (!exam) return { ok: false, error: "Không tìm thấy đề thi. Hãy lưu đề trước khi mời." };
  if (exam.practice) return { ok: false, error: "Đề thi thử không gửi thư mời." };
  const settings = await quiz.getExamSettings(exam.id);
  const cands = await quiz.getCandidates();
  const doneSet = new Set((await quiz.getIndex()).filter((a) => a.status === "submitted" && (a.period || "") === settings.examPeriod).map((a) => quiz.normCode(a.code)));
  const got = new Set(opts.fresh ? [] : [...(exam.invitedCodes || []), ...(exam.resentCodes || [])].map(quiz.normCode));
  const inAud = cands.filter((c) => !quiz.isLeft(c) && quiz.inAudience(settings, c));
  const notDone = inAud.filter((c) => !doneSet.has(quiz.normCode(c.code)));
  const pending = notDone.filter((c) => c.email && !got.has(quiz.normCode(c.code)));
  const stats = { audience: inAud.length, done: inAud.length - notDone.length, noEmail: notDone.filter((c) => !c.email).length,
    alreadyInvited: notDone.filter((c) => c.email && got.has(quiz.normCode(c.code))).length, pending: pending.length };
  const title = exam.examTitle || exam.title || exam.id;
  const link = cfg().appUrl + "/kiemtra/?exam=" + encodeURIComponent(exam.id);
  if (opts.dry) {
    const sample = pending[0] || inAud.find((c) => c.email) || { name: "Nguyễn Văn An", segment: "both", manager: "" };
    const msg = await inviteMsg(exam, settings, sample, link, false);
    return { ok: true, dry: true, stats, title, mail: { subject: msg.subject, html: msg.html, sampleName: sample.name || "" } };
  }
  if (!opts.confirm) return { ok: false, error: "Cần xác nhận trước khi gửi." };
  if (!pending.length) return { ok: true, sent: 0, remaining: 0, stats, title };
  const list = pending.slice(0, MAX_PER_RUN), done = [];
  let idx = 0, stopped = false, noSmtp = false;
  async function worker() {
    while (idx < list.length && !stopped) {
      if (Date.now() - t0 > TIME_BUDGET) return;
      const c = list[idx++];
      try {
        const msg = await inviteMsg(exam, settings, c, link, false);
        const ok = await mail.send({ fromName: mail.KT_NAME, to: c.email, subject: msg.subject, html: msg.html, text: msg.text });
        if (ok === false) { stopped = true; noSmtp = true; return; }
        done.push(quiz.normCode(c.code));
      } catch (e) { /* lỗi riêng người này: bấm gửi tiếp sẽ thử lại */ }
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONC, list.length) }, worker));
  if (noSmtp && !done.length) return { ok: false, error: "Chưa cấu hình gửi email (SMTP), chưa gửi được thư nào." };
  exam.invitedCodes = Array.from(new Set([...(exam.invitedCodes || []), ...done]));
  exam.invitedAt = Date.now();
  await quiz.saveExams(exams);
  return { ok: true, sent: done.length, remaining: pending.length - done.length, stats, title };
}

// NHẮC LÀM BÀI (thủ công, do quản trị viên bấm): gửi cho người thuộc đối tượng, có email và CHƯA nộp bài của đề này.
// - Giờ đóng bài lấy từ closeAt THỰC TẾ của đề (cài đặt đề). Đề chưa đặt giờ đóng, đã đóng, hoặc là đề thi thử: không cho gửi.
// - Không gửi trùng: mã NV đã nhắc lưu ở exam.remindedCodes, gắn với đúng giờ đóng hiện tại (exam.remindedFor);
//   nếu quản trị viên dời giờ đóng thì đợt nhắc mới tự bắt đầu lại. fresh = true để chủ động nhắc lại từ đầu.
// - dry = true chỉ đếm + trả về thời gian còn lại, không gửi. Gửi thật cần confirm = true. KHÔNG gọi từ cron.
async function remind(examId, opts) {
  opts = opts || {};
  const t0 = Date.now();
  const exams = await quiz.getExams();
  const exam = exams.find((e) => e.id === examId);
  if (!exam) return { ok: false, error: "Không tìm thấy đề thi." };
  if (exam.practice) return { ok: false, error: "Đề thi thử không cần nhắc làm bài." };
  const settings = await quiz.getExamSettings(exam.id);
  const closeAt = Number(settings.closeAt || exam.closeAt || 0);
  if (!closeAt) return { ok: false, error: "Đề này chưa đặt giờ đóng bài nên chưa thể nhắc theo thời hạn. Hãy đặt \"Đóng lúc\" trong cài đặt đề." };
  if (closeAt <= Date.now()) return { ok: false, error: "Đề này đã đóng, không gửi nhắc nữa." };
  const cands = await quiz.getCandidates();
  const doneSet = new Set((await quiz.getIndex()).filter((a) => a.status === "submitted" && (a.period || "") === settings.examPeriod).map((a) => quiz.normCode(a.code)));
  const sameDeadline = Number(exam.remindedFor || 0) === closeAt;
  const reminded = new Set(opts.fresh || !sameDeadline ? [] : (exam.remindedCodes || []).map(quiz.normCode));
  const inAud = cands.filter((c) => !quiz.isLeft(c) && quiz.inAudience(settings, c)); // người đã nghỉ việc: không nhắc
  const notDone = inAud.filter((c) => !doneSet.has(quiz.normCode(c.code)));
  const pending = notDone.filter((c) => c.email && !reminded.has(quiz.normCode(c.code)));
  const stats = {
    audience: inAud.length, done: inAud.length - notDone.length,
    noEmail: notDone.filter((c) => !c.email).length,
    alreadyReminded: notDone.filter((c) => c.email && reminded.has(quiz.normCode(c.code))).length,
    pending: pending.length
  };
  const title = exam.examTitle || exam.title || exam.id;
  const info = { title, closeAt, msLeft: closeAt - Date.now(), lastRemindAt: exam.remindedAt || 0 };
  const link = cfg().appUrl + "/kiemtra/?exam=" + encodeURIComponent(exam.id);
  if (opts.dry) { // kèm bản xem thử đúng thư nhắc sẽ gửi (dựng cho người đầu tiên sẽ nhận, hoặc người mẫu)
    const sample = pending[0] || { name: "Nguyễn Văn An" }, msg = require("./remindmail").build({ name: sample.name, title, closeAtMs: closeAt, ctaUrl: link });
    return Object.assign({ ok: true, dry: true, stats, mail: { subject: msg.subject, html: msg.html, sampleName: sample.name || "" } }, info);
  }
  if (!opts.confirm) return { ok: false, error: "Cần xác nhận trước khi gửi." };
  if (!pending.length) return Object.assign({ ok: true, sent: 0, remaining: 0, stats }, info);
  const list = pending.slice(0, MAX_PER_RUN);
  const done = [];
  let idx = 0, stopped = false, noSmtp = false;
  async function worker() {
    while (idx < list.length && !stopped) {
      if (Date.now() - t0 > TIME_BUDGET) return;
      const c = list[idx++];
      try {
        const msg = require("./remindmail").build({ name: c.name, title, closeAtMs: closeAt, ctaUrl: link });
        const ok = await mail.send({ fromName: mail.KT_NAME, to: c.email, subject: msg.subject, html: msg.html, text: msg.text });
        if (ok === false) { stopped = true; noSmtp = true; return; }
        done.push(quiz.normCode(c.code));
      } catch (e) { /* lỗi riêng người này: bấm gửi tiếp sẽ thử lại */ }
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONC, list.length) }, worker));
  if (noSmtp && !done.length) return { ok: false, error: "Chưa cấu hình gửi email (SMTP), chưa gửi được thư nào." };
  exam.remindedFor = closeAt;
  exam.remindedCodes = Array.from(new Set([...(opts.fresh || !sameDeadline ? [] : (exam.remindedCodes || [])), ...done]));
  exam.remindedAt = Date.now();
  await quiz.saveExams(exams);
  return Object.assign({ ok: true, sent: done.length, remaining: pending.length - done.length, stats }, info);
}
// Xem trước thư mời của một đề (trang quản trị): dùng người đầu tiên thuộc đối tượng đề, hoặc một người mẫu.
// draft: { inviteNote, inviteClosing, description } chưa lưu trên form, để xem ngay khi đang soạn.
async function preview(examId, draft) {
  const exams = await quiz.getExams(), exam = Object.assign({}, exams.find((e) => e.id === examId) || { id: examId, title: examId }, draft || {});
  const settings = await quiz.getExamSettings(examId);
  const c = (await quiz.getCandidates()).find((x) => x.email && !quiz.isLeft(x) && quiz.inAudience(settings, x)) || { name: "Nguyễn Văn An", segment: "both", manager: "" };
  const msg = await inviteMsg(exam, settings, c, cfg().appUrl + "/kiemtra/?exam=" + encodeURIComponent(examId), false);
  return { ok: true, subject: msg.subject, html: msg.html, text: msg.text, sampleName: c.name || "" };
}

module.exports = { run, resend, invite, remind, preview, inviteMsg };
