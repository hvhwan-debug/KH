/* Chương trình mời theo danh sách, nhiều buổi: nhập file Excel (mỗi sheet = một tuần), AI gán người vào từng buổi, điểm danh theo buổi.
   Dùng các hàm có sẵn của trang chuongtrinh.html: $, api, esc, toast, dico, S. */
(function(){
var SES = window.SesUI = { prev: null, open: {}, busy: false };
var $, api, esc, toast, dico, S;
function sync(){ var c = window.CT; $ = c.$; api = c.api; esc = c.esc; toast = c.toast; dico = c.dico; S = c.S; }
var D7 = 7 * 3600e3, DAYS = ['Chủ nhật','Thứ Hai','Thứ Ba','Thứ Tư','Thứ Năm','Thứ Sáu','Thứ Bảy'];
function pad(n){ return (n < 10 ? '0' : '') + n; }
function ymd(ms){ if (!ms) return ''; var d = new Date(ms + D7); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); }
function dmy(ms){ var d = new Date(ms + D7); return pad(d.getUTCDate()) + '/' + pad(d.getUTCMonth() + 1) + '/' + d.getUTCFullYear(); }
function dow(ms){ return DAYS[new Date(ms + D7).getUTCDay()]; }
function fromYmd(v){ var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || ''); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) - D7 : 0; }
function list(){ var o = S.sessions || {}; return Object.keys(o).map(function(k){ return o[k]; }).sort(function(a, b){ return a.date - b.date; }); }
function stat(s){
  var codes = Object.keys(s.people || {}), a = 0, b = 0;
  codes.forEach(function(c){ var x = s.att && s.att[c]; if (x && x.st === 'present') a++; else if (x && x.st === 'absent') b++; });
  return { n: codes.length, present: a, absent: b, todo: codes.length - a - b };
}

function prevHtml(){
  var P = SES.prev; if (!P) return '';
  var h = '<div class="ses-prev"><div class="ses-ph"><b>Kết quả AI phân tích file</b><span>' + esc(P.file) + '</span></div>';
  (P.warnings || []).forEach(function(w){ h += '<div class="ses-warn">' + esc(w) + '</div>'; });
  P.sessions.forEach(function(s, i){
    h += '<div class="ses-it"><label class="ses-ck"><input type="checkbox" data-i="' + i + '" class="sesOn"' + (s.on ? ' checked' : '') + '></label>' +
      '<div class="ses-main"><div class="ses-t">Sheet "' + esc(s.sheet) + '"' + (s.week ? ' <span class="ses-tag">Tuần ' + s.week + '</span>' : '') + '</div>' +
      '<div class="ses-m">' + s.people.length + ' nhân viên SR được gán' + (s.nSkipped ? ' · <a href="#" class="sesSk" data-i="' + i + '">' + s.nSkipped + ' người không phải SR (đã loại)</a>' : '') + (s.nUnmatched ? ' · <a href="#" class="sesUn" data-i="' + i + '">' + s.nUnmatched + ' dòng chưa khớp nhân viên</a>' : '') + '</div>' +
      (s.assumed ? '<div class="ses-note">File không ghi tháng, hệ thống lấy buổi gần nhất sắp tới. Hãy kiểm tra lại ngày.</div>' : '') +
      (!s.date ? '<div class="ses-note bad">Chưa xác định được ngày, hãy chọn ngày.</div>' : '') +
      '<div class="ses-un hide" id="sesSk' + i + '">' + (s.skipped || []).map(function(u){ return '<div>Dòng ' + u.row + ': ' + esc(u.name) + (u.title ? ' · ' + esc(u.title) : '') + '</div>'; }).join('') + '</div><div class="ses-un hide" id="sesUn' + i + '">' + s.unmatched.map(function(u){ return '<div>Dòng ' + u.row + ': ' + esc([u.code, u.name, u.email].filter(Boolean).join(' · ')) + '</div>'; }).join('') + '</div></div>' +
      '<div class="ses-d"><input type="date" class="sesDate" data-i="' + i + '" value="' + ymd(s.date) + '"><span>' + (s.date ? dow(s.date) : '') + '</span></div></div>';
  });
  var nOn = P.sessions.filter(function(s){ return s.on && s.date; }).length;
  h += '<div class="ses-act"><button type="button" class="btn pri" id="sesSave"' + (nOn ? '' : ' disabled') + '>Lưu ' + nOn + ' buổi</button><button type="button" class="btn" id="sesCancel">Huỷ</button></div></div>';
  return h;
}

function savedHtml(){
  var L = list(); if (!L.length) return '';
  var now = Date.now(), nextId = '';
  L.some(function(s){ if (s.date + 86400e3 > now) { nextId = s.id; return true; } });
  return L.map(function(s){
    var st = stat(s), open = !!SES.open[s.id], rows = '';
    if (open) {
      var codes = Object.keys(s.people).sort();
      rows = '<div class="ses-tw"><div class="ses-tb"><button type="button" class="btn sm sesAll" data-s="' + s.id + '">Đánh dấu tất cả có mặt</button><button type="button" class="btn sm sesClr" data-s="' + s.id + '">Xoá điểm danh</button></div><table class="t" style="width:100%"><thead><tr><th>#</th><th>Mã NV</th><th>Họ tên</th><th>Chức danh</th><th>Tình trạng</th></tr></thead><tbody>' +
        codes.map(function(c, i){ var p = s.people[c], a = s.att && s.att[c], v = a ? a.st : '';
          return '<tr><td>' + (i + 1) + '</td><td>' + esc(c) + '</td><td>' + esc(p.name) + '</td><td>' + esc(p.title) + '</td><td><select class="sesSt" data-s="' + s.id + '" data-c="' + esc(c) + '"><option value="">Chưa điểm danh</option><option value="present"' + (v === 'present' ? ' selected' : '') + '>Có mặt</option><option value="absent"' + (v === 'absent' ? ' selected' : '') + '>Vắng</option></select>' + (a && a.auto ? ' <span class="ses-tag" title="Tự điểm danh vì đã nộp bài kiểm tra">Tự động</span>' : '') + ((S.conf || {})[c] ? ' <span class="ses-tag" title="Đã bấm Xác nhận tham gia trong thư mời">Đã xác nhận</span>' : '') + '</td></tr>'; }).join('') + '</tbody></table></div>';
    }
    return '<div class="ses-row' + (s.id === nextId ? ' next' : '') + '"><div class="ses-rh"><div class="ses-cal"><b>' + dmy(s.date).slice(0, 5) + '</b><span>' + dow(s.date) + '</span></div>' +
      '<div class="ses-rm"><div class="ses-t">' + esc(s.label || ('Buổi ' + dmy(s.date))) + (s.id === nextId ? ' <span class="ses-tag">Sắp tới</span>' : '') + '</div>' +
      '<div class="ses-m">' + st.n + ' người được mời · Có mặt ' + st.present + ' · Vắng ' + st.absent + ' · Chưa điểm danh ' + st.todo + (s.sheet ? ' · từ sheet "' + esc(s.sheet) + '"' : '') + '</div></div>' +
      '<button type="button" class="btn sm sesTg" data-s="' + s.id + '">' + (open ? 'Thu gọn' : 'Danh sách và điểm danh') + '</button><button type="button" class="btn sm sesDel" data-s="' + s.id + '">Xoá buổi</button></div>' + rows + '</div>';
  }).join('');
}

function cardHtml(){
  var L = list(), tot = {}; L.forEach(function(s){ Object.keys(s.people).forEach(function(c){ tot[c] = 1; }); });
  return '<div class="card" id="sesCard" data-sec="ses" style="grid-column:1/-1"><div class="dcard-h"><i style="background:var(--soft);color:var(--brand)">' + dico('calendar', 16) + '</i><b>Danh sách mời theo buổi</b>' +
    '<span style="margin-left:auto;font-size:13px;color:var(--muted)">' + (L.length ? L.length + ' buổi · ' + Object.keys(tot).length + ' người' : '') + '</span>' +
    '<button type="button" class="btn sm pri" id="sesImp" style="margin-left:10px"' + (SES.busy ? ' disabled' : '') + '>' + (SES.busy ? 'Đang phân tích…' : 'Nhập danh sách từ file') + '</button>' +
    '<input type="file" id="sesFile" accept=".xlsx,.csv,.pdf,.docx,.pptx,.txt,.png,.jpg,.jpeg,.webp" style="display:none"></div><div class="dcard-b">' +
    (SES.prev ? prevHtml() : (L.length ? '' : '<div class="ses-empty">Tải lên file Excel, mỗi sheet là danh sách một tuần. Hệ thống tự nhận biết tuần của từng sheet, tính ngày thứ Tư của tuần 2 hoặc tuần 4 trong tháng, rồi gán từng nhân viên vào đúng buổi. Bạn xem lại kết quả trước khi lưu.</div>')) +
    savedHtml() + '</div></div>';
}

function css(){
  if (document.getElementById('sesCss')) return;
  var s = document.createElement('style'); s.id = 'sesCss';
  s.textContent = '.ses-empty{color:var(--muted);font-size:13.5px;line-height:1.6;max-width:760px}' +
    '.ses-prev{border:1.5px solid var(--brand);border-radius:12px;padding:14px;margin-bottom:16px;background:var(--soft)}.ses-ph{display:flex;gap:10px;align-items:baseline;margin-bottom:10px}.ses-ph b{color:var(--navy);font-size:14.5px}.ses-ph span{color:var(--muted);font-size:12.5px}' +
    '.ses-warn{background:var(--warn-bg);color:var(--warn);border-radius:8px;padding:8px 12px;font-size:13px;margin-bottom:8px}' +
    '.ses-it{display:flex;gap:12px;align-items:flex-start;background:#fff;border:1px solid var(--line);border-radius:10px;padding:12px;margin-bottom:8px}.ses-ck{padding-top:2px}.ses-main{flex:1;min-width:0}' +
    '.ses-t{font-weight:700;color:var(--navy);font-size:14px}.ses-m{color:var(--muted);font-size:13px;margin-top:3px}.ses-note{font-size:12.5px;color:var(--warn);margin-top:4px}.ses-note.bad{color:var(--bad)}' +
    '.ses-tag{display:inline-block;background:var(--soft);color:var(--brand-deep);border-radius:999px;padding:1px 9px;font-size:11.5px;font-weight:700;margin-left:6px}' +
    '.ses-un{max-height:140px;overflow:auto;font-size:12.5px;color:var(--muted);background:#fafbfd;border-radius:8px;padding:8px 10px;margin-top:6px}' +
    '.ses-d{display:flex;flex-direction:column;align-items:flex-end;gap:3px;font-size:12.5px;color:var(--muted)}.ses-d input{border:1px solid var(--line);border-radius:8px;padding:6px 8px;font:inherit}' +
    '.ses-act{display:flex;gap:8px;margin-top:10px}' +
    '.ses-row{border:1px solid var(--line);border-radius:12px;margin-bottom:10px;background:#fff;overflow:hidden}.ses-row.next{border-color:var(--brand)}' +
    '.ses-rh{display:flex;gap:14px;align-items:center;padding:12px 14px;flex-wrap:wrap}.ses-rm{flex:1;min-width:200px}' +
    '.ses-cal{width:58px;text-align:center;border-radius:10px;background:var(--soft);color:var(--brand-deep);padding:6px 0}.ses-cal b{display:block;font-size:17px}.ses-cal span{font-size:11px}' +
    '.ses-tw{border-top:1px solid var(--line);padding:10px 14px;overflow:auto;max-height:480px}.ses-tb{display:flex;gap:8px;margin-bottom:8px}.sesSt{border:1px solid var(--line);border-radius:8px;padding:4px 6px;font:inherit;font-size:13px}';
  document.head.appendChild(s);
}

function mount(){
  sync(); css();
  var old = document.getElementById('sesCard'); if (old) old.remove();
  $('dCards').insertAdjacentHTML('beforeend', cardHtml());
  bind();
}
SES.render = mount;
SES.refresh = function(){ var sc = {}; [].forEach.call(document.querySelectorAll('#sesCard .ses-tw'), function(w, i){ sc[i] = w.scrollTop; }); mount(); [].forEach.call(document.querySelectorAll('#sesCard .ses-tw'), function(w, i){ w.scrollTop = sc[i] || 0; }); var c = document.getElementById('sesCard'); if (c) c.style.display = ''; var h = $('dSecs'); if (h) { var b = h.querySelector('[data-s="ses"] em'); var n = list().length; if (b) b.textContent = String(n); } };

async function callOp(op, extra){
  var body = { op: op, id: S.cur.id }; Object.keys(extra || {}).forEach(function(k){ body[k] = extra[k]; });
  var r = await api('POST', '/api/kt-program', body);
  if (!r.j.ok) { toast(r.j.error || 'Thao tác không thành công.'); return null; }
  return r.j;
}

function bind(){
  var card = $('sesCard'); if (!card) return;
  $('sesImp').onclick = function(){ $('sesFile').click(); };
  $('sesFile').onchange = async function(){
    var f = this.files && this.files[0]; this.value = ''; if (!f) return;
    SES.busy = true; SES.refresh();
    try {
      var isTab = /\.(xlsx|csv)$/i.test(f.name), sheets = null, rd = null;
      if (isTab) { sheets = await DocRead.sheets(f); if (!sheets.length) throw new Error('File không có dữ liệu.'); }
      else { toast('Đang đọc nội dung file…'); rd = await DocRead.read(f, { ocr: true }); }
      var j = await callOp('sessAnalyze', isTab ? { sheets: sheets } : { text: rd.text, fileName: rd.title });
      if (j && rd && rd.warn) (j.warnings = j.warnings || []).unshift(rd.warn);
      if (j) { j.sessions.forEach(function(s){ s.on = true; }); SES.prev = { file: f.name, sessions: j.sessions, warnings: j.warnings || [] }; if (!j.sessions.length) toast('Không nhận ra danh sách nào trong file.'); }
    } catch (e) { toast((e && e.message) || 'Không đọc được file.'); }
    SES.busy = false; SES.refresh();
  };
  card.onclick = async function(e){
    var t = e.target, el;
    if ((el = t.closest('.sesSk'))) { e.preventDefault(); var k = $('sesSk' + el.dataset.i); if (k) k.classList.toggle('hide'); return; }
    if ((el = t.closest('.sesUn'))) { e.preventDefault(); var u = $('sesUn' + el.dataset.i); if (u) u.classList.toggle('hide'); return; }
    if (t.closest('#sesCancel')) { SES.prev = null; SES.refresh(); return; }
    if (t.closest('#sesSave')) {
      var items = SES.prev.sessions.filter(function(s){ return s.on && s.date; }).map(function(s){ return { date: s.date, week: s.week, sheet: s.sheet, people: s.people.map(function(p){ return { code: p.code }; }) }; });
      var j = await callOp('sessSave', { sessions: items });
      if (j) { S.sessions = j.sessions; SES.prev = null; toast('Đã lưu ' + j.saved + ' buổi.'); SES.refresh(); }
      return;
    }
    if ((el = t.closest('.sesTg'))) { SES.open[el.dataset.s] = !SES.open[el.dataset.s]; SES.refresh(); return; }
    if ((el = t.closest('.sesDel'))) {
      if (!confirm('Xoá buổi này cùng danh sách và điểm danh của buổi?')) return;
      var d = await callOp('sessDel', { sid: el.dataset.s }); if (d) { S.sessions = d.sessions; SES.refresh(); } return;
    }
    if ((el = t.closest('.sesAll'))) { var s = S.sessions[el.dataset.s], a = await callOp('sessAtt', { sid: s.id, codes: Object.keys(s.people), st: 'present' }); if (a) { S.sessions = a.sessions; SES.refresh(); } return; }
    if ((el = t.closest('.sesClr'))) { var s2 = S.sessions[el.dataset.s], a2 = await callOp('sessAtt', { sid: s2.id, codes: Object.keys(s2.people), st: '' }); if (a2) { S.sessions = a2.sessions; SES.refresh(); } return; }
  };
  card.onchange = async function(e){
    var t = e.target;
    if (t.classList.contains('sesOn')) { SES.prev.sessions[+t.dataset.i].on = t.checked; SES.refresh(); return; }
    if (t.classList.contains('sesDate')) { SES.prev.sessions[+t.dataset.i].date = fromYmd(t.value); SES.prev.sessions[+t.dataset.i].assumed = false; SES.refresh(); return; }
    if (t.classList.contains('sesSt')) { var a = await callOp('sessAtt', { sid: t.dataset.s, codes: [t.dataset.c], st: t.value }); if (a) { S.sessions = a.sessions; SES.refresh(); } }
  };
}
})();
