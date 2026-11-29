/* Hồ sơ nhân viên › tab "Ước tính thu nhập" (CHỈ chức danh PC, chỉ quản trị viên). Bản gọn.
   Tính ở máy chủ (api/_lib/pcincome.js, theo "Chính sách thu nhập Phòng Kinh doanh GT"); file này chỉ lo HIỂN THỊ và ô nhập tay.
   Gồm 4 phần: kết quả → cách tính (5 dòng) → thưởng quý → nhập dữ liệu. Mục nào chưa có dữ liệu thì hiện KHOẢNG (thấp nhất – cao nhất).
   Dùng hàm có sẵn của trang: api(), esc(). Gọi: pcIncomeMount(phần_tử, mã_nv). */
(function () {
  'use strict';
  var COL = { base: '#7FA7DD', review: '#A99BE0', bonus: '#22A35E', allow: '#E0A030' };
  var CACHE = {};

  function e(s) { return typeof esc === 'function' ? esc(s) : String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function vnd(n) { return Math.round(n || 0).toLocaleString('vi-VN') + ' đ'; }
  function tr(n) { return (Math.round((n || 0) / 1e4) / 100).toLocaleString('vi-VN', { maximumFractionDigits: 2 }) + ' triệu'; }
  function n1(x) { return (Math.round(x * 10) / 10).toLocaleString('vi-VN', { maximumFractionDigits: 1 }); }
  function rt(x) { return x.toLocaleString('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%'; }   // tỷ lệ hoa hồng luôn 1 chữ số thập phân như chính sách (2,0%)
  function mon(m) { return 'T' + (+m.slice(5)) + '/' + m.slice(0, 4); }
  function range(a, b, f) { return a === b ? f(a) : f(a) + ' – ' + f(b); }

  function css() {
    if (document.getElementById('piCss')) return;
    var st = document.createElement('style'); st.id = 'piCss';
    st.textContent =
      '.pi-hd{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:0 0 12px}.pi-hd select{height:36px;border:1px solid #CFD9EA;border-radius:10px;padding:0 10px;font:inherit;background:#fff;color:#0B2A5B;font-weight:700}' +
      '.pi-seg{display:inline-flex;border:1px solid #CFD9EA;border-radius:10px;overflow:hidden}.pi-seg button{border:0;background:#fff;color:#33425E;font:inherit;font-size:13px;font-weight:700;padding:8px 12px;cursor:pointer}.pi-seg button[aria-pressed="true"]{background:#0A63C4;color:#fff}' +
      '.pi-hero{border:1px solid #D6E4FA;border-left:6px solid #22A35E;border-radius:16px;padding:16px 18px;background:linear-gradient(135deg,#F3FBF6,#fff)}.pi-hero .l{font-size:13px;font-weight:700;color:#5B6B86}' +
      '.pi-big{font-size:clamp(26px,5vw,36px);font-weight:800;color:#0B2A5B;letter-spacing:-.02em;line-height:1.15;margin:4px 0}.pi-big small{font-size:13px;color:#5B6B86;font-weight:600;margin-left:6px}' +
      '.pi-stack{display:flex;height:14px;border-radius:7px;overflow:hidden;background:#EEF2F8;margin:12px 0 8px}.pi-stack i{display:block;height:100%}' +
      '.pi-lg{display:flex;gap:6px 16px;flex-wrap:wrap;font-size:12.5px;color:#33425E}.pi-lg span{display:inline-flex;align-items:center;gap:6px}.pi-lg i{width:10px;height:10px;border-radius:3px}.pi-lg b{color:#0B2A5B}' +
      '.pi-warn{margin-top:12px;padding:9px 12px;border-radius:10px;background:#FFF4DE;border:1px solid #F0D49A;font-size:13px;line-height:1.5;color:#6B4400}.pi-warn.bad{background:#FDECEA;border-color:#F3C3BE;color:#8A241C}.pi-warn ul{margin:0;padding-left:18px}' +
      '.pi-t{margin:18px 0 8px;font-size:14px;font-weight:800;color:#0B2A5B}' +
      '.pi-c{border:1px solid #E1E8F2;border-radius:14px;background:#fff;overflow:hidden}' +
      '.pi-st{width:100%;border-collapse:collapse;font-size:13.5px}.pi-st th,.pi-st td{padding:10px 14px;border-top:1px solid #EEF3FA;vertical-align:top}.pi-st tr:first-child th,.pi-st tr:first-child td{border-top:0}.pi-st th{width:150px;text-align:left;font-weight:700;color:#0B2A5B;white-space:nowrap}.pi-st td{color:#33425E}.pi-st td.r{text-align:right;white-space:nowrap}.pi-st td.r b{font-size:15px;color:#0B2A5B}.pi-st tr.tot th,.pi-st tr.tot td{background:#F1F6FD}.pi-st tr.tot td.r b{color:#16794A;font-size:16px}' +
      '.pi-sm{margin-top:3px;font-size:12px;color:#5B6B86}.pi-sm b{color:#0B2A5B}.pi-sm i{font-style:normal;padding:0 6px;border-radius:99px;font-size:11px;font-weight:700;background:#DDF3E8;color:#16794A}.pi-sm i.u{background:#FFF1D6;color:#9A5B00}.pi-sm i.n{background:#E8F0FB;color:#0B3F94}' +
      '.pi-q{padding:12px 14px}.pi-qh{display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap;font-size:14px;color:#0B2A5B}.pi-qh .v{padding:5px 12px;border-radius:10px;background:#0A63C4;color:#fff;font-weight:800}' +
      '.pi-ck{display:flex;gap:6px 14px;flex-wrap:wrap;margin-top:8px;font-size:12.5px;color:#33425E}.pi-ck span{display:inline-flex;align-items:center;gap:5px}.pi-ck i{width:16px;height:16px;border-radius:50%;display:inline-grid;place-items:center;font-style:normal;font-size:10px;font-weight:800;color:#fff}.pi-ck i.y{background:#22A35E}.pi-ck i.n{background:#E2574C}' +
      '.pi-d summary{cursor:pointer;padding:12px 14px;font-size:14px;font-weight:800;color:#0B2A5B}.pi-d .in{padding:0 14px 14px}' +
      '.pi-form{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px}.pi-form label{display:block;font-size:12.5px;font-weight:700;color:#33425E;margin-bottom:3px}.pi-form input,.pi-form select{width:100%;height:36px;border:1px solid #CFD9EA;border-radius:10px;padding:0 10px;font:inherit;background:#fff;color:#0B2A5B}' +
      '.pi-act{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}.pi-act button{height:36px;padding:0 14px;border-radius:10px;border:1px solid #CFE0FA;background:#fff;color:#0A63C4;font:inherit;font-size:13px;font-weight:800;cursor:pointer}.pi-act button.pri{background:#0A63C4;color:#fff;border-color:#0A63C4}.pi-act button:disabled{opacity:.55;cursor:default}' +
      '.pi-msg{margin-top:8px;font-size:13px;color:#5B6B86}.pi-msg.ok{color:#16794A}.pi-msg.err{color:#C0332B}.pi-foot{margin-top:14px;font-size:12px;color:#7C8AA5}' +
      '@media(max-width:640px){.pi-st th{width:auto;white-space:normal}.pi-st th,.pi-st td{display:block;padding:6px 14px;border-top:0}.pi-st td.r{text-align:left}.pi-st tr{display:block;border-top:1px solid #EEF3FA;padding:4px 0}}';
    document.head.appendChild(st);
  }
  function missing(M) { var m = []; M.score.parts.forEach(function (p) { if (p.source === 'unknown' || p.source === 'partial') m.push(p.label.toLowerCase()); }); return m; }

  // ---------- 1. Kết quả ----------
  function hero(P, M, Q, unk) {
    var total = unk ? range(P.low.total, P.high.total, tr) : tr(M.total);
    var parts = [['Lương cơ bản', M.base, COL.base], ['Thưởng đánh giá', M.review, COL.review], ['Thưởng doanh thu', M.bonus || 0, COL.bonus], ['Phụ cấp', M.allowances.total, COL.allow]];
    var sum = parts.reduce(function (a, x) { return a + x[1]; }, 0) || 1, warns = (M.warns || []).slice(0, 3);
    return '<div class="pi-hero"><div class="l">Thu nhập ước tính ' + e(mon(P.month)) + ' · ' + e(P.name) + '</div>' +
      '<div class="pi-big">' + total + '<small>gộp, chưa trừ BHXH/thuế</small></div>' +
      '<div class="pi-stack" role="img" aria-label="Cơ cấu thu nhập tháng">' + parts.map(function (x) { return x[1] > 0 ? '<i style="width:' + (x[1] / sum * 100) + '%;background:' + x[2] + '" title="' + e(x[0] + ': ' + vnd(x[1])) + '"></i>' : ''; }).join('') + '</div>' +
      '<div class="pi-lg">' + parts.map(function (x) { return '<span><i style="background:' + x[2] + '"></i>' + e(x[0]) + ' <b>' + tr(x[1]) + '</b></span>'; }).join('') + '</div>' +
      (unk ? '<div class="pi-warn">Chưa nhập đủ <b>' + e(missing(M).join(', ')) + '</b> nên đang hiện khoảng. Nhập số ở phần cuối để ra một con số.</div>' : '') +
      (warns.length ? '<div class="pi-warn' + (M.score.total < P.policy.warnBelow ? ' bad' : '') + '"><ul>' + warns.map(function (w) { return '<li>' + e(w) + '</li>'; }).join('') + '</ul></div>' : '') + '</div>';
  }

  // ---------- 2. Cách tính (5 dòng) ----------
  function steps(P, M) {
    var sc = M.score, w = sc.parts[0], k = sc.parts[1], m = sc.parts[2];
    function tag(p) { return p.source === 'system' ? ' <i>hệ thống</i>' : p.source === 'input' ? ' <i class="n">đã nhập</i>' : ' <i class="u">chưa có</i>'; }
    var rows = '';
    if (M.noTarget) rows += '<tr><th>Doanh thu</th><td>Tháng này chưa có chỉ tiêu trong file Salerep (thực đạt ' + vnd(M.actual) + ')</td><td class="r"><b>–</b></td></tr>';
    else {
      rows += '<tr><th>1. Doanh thu</th><td>' + vnd(M.actual) + ' ÷ chỉ tiêu ' + vnd(M.effTarget) + (M.effTarget > M.target ? ' <span class="pi-sm">(mức tối thiểu của nhóm)</span>' : '') + '</td><td class="r"><b>' + n1(M.completion) + '%</b></td></tr>';
      rows += '<tr><th>2. Hoa hồng</th><td>' + vnd(M.counted) + ' × ' + (M.tier >= 0 ? rt(M.rate) : '0%') + '<div class="pi-sm">' + e(M.group.label) + (M.group.byInput ? ' (chọn tay)' : ' (theo chỉ tiêu)') + (M.tier >= 0 ? ', đạt mức ≥ ' + P.policy.tiers[M.tier] + '%' : ', chưa đạt mốc 60%') + '</div></td><td class="r"><b>' + vnd(M.q2dt) + '</b></td></tr>';
    }
    rows += '<tr><th>3. Điểm tuân thủ</th><td>' + n1(w.points) + ' + ' + n1(k.points) + ' + ' + n1(m.points) + ' = <b>' + n1(sc.total) + ' điểm</b> → mức hưởng ' + M.factor + '%' +
      '<div class="pi-sm">Tuân thủ <b>' + n1(w.points) + '</b>/50' + tag(w) + ' · Kiến thức <b>' + n1(k.points) + '</b>/20' + tag(k) + ' · Model <b>' + n1(m.points) + '</b>/30' + tag(m) + '</div></td><td class="r"><b>' + M.factor + '%</b></td></tr>';
    if (!M.noTarget) rows += '<tr><th>4. Thưởng tháng</th><td>' + vnd(M.q2dt) + ' × ' + M.factor + '%</td><td class="r"><b>' + vnd(M.bonus || 0) + '</b></td></tr>';
    rows += '<tr class="tot"><th>Tổng tháng</th><td>Lương ' + vnd(M.base) + ' + đánh giá ' + vnd(M.review) + ' + thưởng ' + vnd(M.bonus || 0) + ' + phụ cấp ' + vnd(M.allowances.total) + '</td><td class="r"><b>' + vnd(M.total) + '</b></td></tr>';
    return '<div class="pi-c"><table class="pi-st"><tbody>' + rows + '</tbody></table></div>';
  }

  // ---------- 3. Thưởng quý ----------
  function quarter(P, Q) {
    var have = Q.months.filter(function (r) { return !r.none; }).length;
    var lab = function (c) {
      return c.label.replace(/^Điểm tuân thủ trung bình quý từ /, 'Điểm TB quý ≥ ').replace(/ điểm$/, '').replace(/^Doanh thu SO quý đạt từ /, 'SO quý ≥ ').replace(/ chỉ tiêu$/, '').replace(/^Làm việc và có nhận chỉ tiêu từ (\d+) tháng trở lên trong quý$/, '≥ $1 tháng có chỉ tiêu');
    };
    return '<div class="pi-c pi-q"><div class="pi-qh"><span><b>' + e(Q.label) + '</b> · thưởng vượt mục tiêu ước tính</span><span class="v">' + vnd(Q.q3) + '</span></div>' +
      '<div class="pi-sm">Thực đạt <b>' + vnd(Q.actual) + '</b> / chỉ tiêu ' + vnd(Q.target) + (Q.ratio == null ? '' : ' (' + n1(Q.ratio) + '%)') + ' · điểm tuân thủ TB ' + (Q.avgScore == null ? '–' : '<b>' + n1(Q.avgScore) + '</b>') + ' · ' + have + '/3 tháng' + (Q.complete ? '' : ' (chưa đủ quý, sẽ thay đổi)') + '</div>' +
      '<div class="pi-sm">(Thực đạt − 87% × chỉ tiêu) × 5% × hệ số thời gian ' + n1(Q.timeFactor) + (Q.timeFactorMode === 'months' ? '' : ' (số tháng ÷ 3, cách hiểu tạm)') + ' = <b>' + vnd(Q.q3) + '</b></div>' +
      '<div class="pi-ck">' + Q.conditions.map(function (c) { return '<span><i class="' + (c.ok ? 'y' : 'n') + '">' + (c.ok ? '✓' : '✕') + '</i>' + e(lab(c)) + ' <small>(' + e(c.detail) + ')</small></span>'; }).join('') + '</div></div>';
  }

  // ---------- 4. Nhập dữ liệu ----------
  function form(P, open) {
    var inp = P.inputs[P.month] || {}, w = inp.work || {}, kn = P.knowledge[P.month], pol = P.policy;
    var f = function (id, label, val, ph, step) { return '<div><label for="' + id + '">' + label + '</label><input id="' + id + '" type="number" inputmode="decimal" min="0" step="' + (step || 'any') + '" value="' + (val == null ? '' : e(val)) + '" placeholder="' + e(ph || 'chưa nhập') + '"></div>'; };
    var short = { time: 'Thời gian làm việc', look: 'Diện mạo, đồng phục', display: 'Display & POP', report: 'Báo cáo' };
    return '<div class="pi-c pi-d"><details' + (open ? ' open' : '') + '><summary>Nhập dữ liệu ' + e(mon(P.month)) + ' <span style="font-weight:500;color:#5B6B86;font-size:12.5px">(để trống = chưa có)</span></summary><div class="in"><div class="pi-form">' +
      pol.work.map(function (it) { return f('pi-w-' + it.key, e(short[it.key] || it.label) + ' (≤ ' + it.max + ')', w[it.key]); }).join('') +
      f('pi-k', 'Kiến thức (≤ ' + pol.knowledgeMax + ')', inp.knowledge, kn ? 'hệ thống: ' + kn.points : 'chưa có') + f('pi-ma', 'Model đạt', inp.modelAch) + f('pi-mt', 'Model chỉ tiêu (đạt ÷ chỉ tiêu × 30)', inp.modelTarget) + f('pi-rv', 'Thưởng đánh giá (đồng)', inp.review, '0', '1000') +
      '<div><label for="pi-g">Nhóm điểm bán</label><select id="pi-g"><option value="">Tự động theo chỉ tiêu</option>' + pol.groups.map(function (g) { return '<option value="' + e(g.key) + '"' + (inp.group === g.key ? ' selected' : '') + '>' + e(g.label) + '</option>'; }).join('') + '</select></div></div>' +
      '<div class="pi-act"><button type="button" data-pi="calc">Tính thử</button><button type="button" class="pri" data-pi="save">Lưu</button><button type="button" data-pi="clear">Xoá</button></div><div class="pi-msg" id="pi-msg" role="status"></div></div></details></div>';
  }

  function html(st) {
    var P = st.data;
    if (!P) return '<div class="card"><div class="empty" style="padding:40px 14px">' + (st.err ? e(st.err) : 'Đang tính…') + '</div></div>';
    if (!P.isPC) return '<div class="card"><div class="empty" style="padding:40px 14px">' + e(P.reason || 'Chính sách này chỉ áp dụng chức danh PC.') + '</div></div>';
    if (P.empty) return '<div class="card"><div class="empty" style="padding:40px 14px">Chưa có doanh số của mã NV <b>' + e(P.code) + '</b> trong file Salerep nên chưa ước tính được.</div></div>';
    var hi = st.assume !== 'min', M = hi ? P.high : P.low, Q = hi ? P.quarterHigh : P.quarterLow, unk = P.unknown;
    var head = '<div class="pi-hd"><select id="pi-m" aria-label="Chọn tháng">' + P.months.slice().reverse().map(function (m) { return '<option value="' + e(m) + '"' + (m === P.month ? ' selected' : '') + '>' + e(mon(m)) + '</option>'; }).join('') + '</select>' +
      (unk ? '<div class="pi-seg" role="group" aria-label="Cách tính mục chưa có dữ liệu"><button type="button" data-pi="max" aria-pressed="' + hi + '">Chưa có = đủ điểm</button><button type="button" data-pi="min" aria-pressed="' + !hi + '">Chưa có = 0 điểm</button></div>' : '') +
      (st.preview ? '<span class="pi-sm" style="margin:0"><b style="color:#9A5B00">Đang xem thử, chưa lưu</b></span>' : '') + '</div>';
    return '<div class="card"><div class="card-h"><h2>Ước tính thu nhập PC</h2><span class="sub">theo chính sách thu nhập</span></div><div class="card-b">' + head + hero(P, M, Q, unk) +
      '<div class="pi-t">Cách tính</div>' + steps(P, M) + '<div class="pi-t">Thưởng quý</div>' + quarter(P, Q) + '<div class="pi-t">Dữ liệu nhập tay</div>' + form(P, unk || st.preview) +
      '<div class="pi-foot">Ước tính gộp, chưa trừ BHXH và thuế, không thay bảng lương. Chưa gồm thưởng năm.</div></div></div>';
  }

  // ---------- gắn vào trang ----------
  function readInputs(box) {
    var g = function (id) { var el = box.querySelector('#' + id); return el && el.value !== '' ? Number(el.value) : null; };
    var o = { work: {}, knowledge: g('pi-k'), modelAch: g('pi-ma'), modelTarget: g('pi-mt'), review: g('pi-rv'), group: (box.querySelector('#pi-g') || {}).value || '' };
    ['time', 'look', 'display', 'report'].forEach(function (k) { var v = g('pi-w-' + k); if (v != null) o.work[k] = v; });
    return o;
  }
  window.pcIncomeMount = function (box, code) {
    if (!box) return; css();
    var st = CACHE[code] || (CACHE[code] = { data: null, err: '', assume: 'max', preview: false });
    function paint() { box.innerHTML = html(st); bind(); }
    function msg(t, c) { var m = box.querySelector('#pi-msg'); if (m) { m.textContent = t; m.className = 'pi-msg ' + (c || ''); } }
    async function load(month, over) {
      try {
        var r = over ? await api('POST', '/api/kt-admin', { op: over.op, code: code, month: month, inputs: over.inputs }) : await api('GET', '/api/kt-admin?op=pcIncome&code=' + encodeURIComponent(code) + (month ? '&month=' + encodeURIComponent(month) : ''));
        if (!r.j || !r.j.ok) { st.err = (r.j && r.j.error) || 'Không tính được ước tính thu nhập.'; if (!over) st.data = null; paint(); if (over) msg(st.err, 'err'); return false; }
        st.data = r.j; st.err = ''; st.preview = !!(over && over.op === 'pcIncomeCalc'); paint(); return true;
      } catch (ex) { st.err = 'Mất kết nối máy chủ.'; paint(); return false; }
    }
    function bind() {
      var m = box.querySelector('#pi-m'); if (m) m.onchange = function () { load(m.value); };
      Array.prototype.forEach.call(box.querySelectorAll('[data-pi]'), function (b) {
        b.onclick = async function () {
          var a = b.getAttribute('data-pi'), month = st.data && st.data.month;
          if (a === 'max' || a === 'min') { st.assume = a; paint(); return; }
          b.disabled = true;
          if (a === 'calc') { msg('Đang tính thử…', ''); await load(month, { op: 'pcIncomeCalc', inputs: readInputs(box) }); msg('Đã tính thử, chưa lưu.', 'ok'); }
          else if (a === 'save') { msg('Đang lưu…', ''); if (await load(month, { op: 'pcIncomeSave', inputs: readInputs(box) })) msg('Đã lưu cho ' + mon(month) + '.', 'ok'); }
          else if (a === 'clear') { if (!confirm('Xoá số đã nhập của ' + mon(month) + '?')) { b.disabled = false; return; } if (await load(month, { op: 'pcIncomeSave', inputs: {} })) msg('Đã xoá.', 'ok'); }
          b.disabled = false;
        };
      });
    }
    if (st.data && st.data.code === code) { paint(); return; }
    st.data = null; paint(); load('');
  };
  window.pcIncomeHtml = html;   // dùng cho kiểm thử / xem trước
})();
