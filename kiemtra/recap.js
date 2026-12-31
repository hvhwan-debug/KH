/* "HÀNH TRÌNH 2026" - recap cuối năm cho từng nhân viên, dạng story từng màn (chạm phải: tiếp, chạm trái: lùi, giữ: dừng, phím ← →, Esc: đóng).
   Máy chủ trả `recap` sau khi đã quét khuôn mặt (api/kt-history, api/program-history). Trang gọi: Recap.offer(j.recap)
   -> hiện nút "Hành trình 2026 của bạn" ở góc dưới, tự mở 1 lần/thiết bị/người. Mở tay: Recap.open(data).
   Phong cách: nền mực tối, nhấn vàng champagne, ảnh minh hoạ sẵn có trong khung vòm, nét vẽ SVG, số đếm chạy.
   Nhạc nền: tự tổng hợp bằng Web Audio ngay trên máy (không tải tệp, không bản quyền), chỉ phát sau khi người xem chạm; nút loa để tắt/bật. */
(function(){
  if (window.Recap) return;
  var data = null, idx = 0, slides = [], timer = null, ov = null, paused = false, DUR = 7500;
  var A = '/kiemtra/';
  function img(n){ return A + n; }
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return { '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]; }); }
  function vnD(v){ if (typeof v === 'string' && /^\d{4}-\d{2}$/.test(v)) return 'T' + parseInt(v.slice(5), 10); var d = typeof v === 'number' ? new Date(v + 7 * 3600e3) : new Date(String(v).slice(0, 10) + 'T00:00:00Z'); if (isNaN(d)) return ''; return ('0' + d.getUTCDate()).slice(-2) + '.' + ('0' + (d.getUTCMonth() + 1)).slice(-2); }
  function lc1(t){ t = String(t || ''); return t.charAt(0).toLowerCase() + t.slice(1); }
  function num(v){ return String(v).replace('.', ','); }
  function ls(k, v){ try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } }

  /* ================= NHẠC NỀN (Web Audio, tự tổng hợp) ================= */
  var M = { ctx: null, out: null, on: false, t: 0, step: 0, iv: null, rev: null };
  var CH = [ // Dmaj9 - Bm9 - Gmaj9 - A6sus (âm MIDI): nhẹ, sáng, sang
    [50, 57, 61, 64, 66], [47, 54, 57, 61, 62], [43, 50, 54, 57, 62], [45, 52, 54, 57, 59]
  ];
  var BPM = 72, BEAT = 60 / BPM, BAR = BEAT * 4;
  function hz(m){ return 440 * Math.pow(2, (m - 69) / 12); }
  function audioInit(){
    if (M.ctx) return M.ctx;
    var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    var c = new AC(); M.ctx = c;
    M.out = c.createGain(); M.out.gain.value = 0; M.out.connect(c.destination);
    var comp = c.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 3; M.mg = c.createGain(); comp.connect(M.mg); M.mg.connect(M.out); M.bus = comp;
    // vang: xung tạp âm tắt dần 3,2 giây
    var len = Math.floor(c.sampleRate * 3.2), ir = c.createBuffer(2, len, c.sampleRate);
    for (var ch = 0; ch < 2; ch++) { var d = ir.getChannelData(ch); for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6); }
    M.rev = c.createConvolver(); M.rev.buffer = ir; var rg = c.createGain(); rg.gain.value = .55; M.rev.connect(rg); rg.connect(comp);
    return c;
  }
  function voice(f, t, dur, type, vol, cut, toRev){
    var c = M.ctx, o = c.createOscillator(), g = c.createGain(), lp = c.createBiquadFilter();
    o.type = type; o.frequency.value = f; lp.type = 'lowpass'; lp.frequency.value = cut; lp.Q.value = .3;
    o.connect(lp); lp.connect(g); g.connect(M.bus); if (toRev) g.connect(M.rev);
    return { o: o, g: g, lp: lp };
  }
  function pad(chord, t){
    chord.slice(0, 4).forEach(function(m, k){
      [-6, 6].forEach(function(det){
        var v = voice(hz(m), t, BAR, k ? 'triangle' : 'sine', 0, 900, true); v.o.detune.value = det * .6;
        v.g.gain.setValueAtTime(0, t); v.g.gain.linearRampToValueAtTime(.022, t + 2); v.g.gain.setValueAtTime(.022, t + BAR - .2); v.g.gain.linearRampToValueAtTime(0, t + BAR + 2);
        v.lp.frequency.setValueAtTime(700, t);
        v.o.start(t); v.o.stop(t + BAR + 1.8);
      });
    });
    var b = voice(hz(chord[0] - 12), t, BAR, 'sine', 0, 400, false);
    b.g.gain.setValueAtTime(0, t); b.g.gain.linearRampToValueAtTime(.05, t + 1); b.g.gain.linearRampToValueAtTime(0, t + BAR + .4); b.o.start(t); b.o.stop(t + BAR + .5);
  }
  function bell(m, t, vol){ // tiếng chuông / piano mềm: sine + bồi âm, tắt dần
    [[1, 1], [2, .28], [3.01, .12]].forEach(function(p){
      var v = voice(hz(m) * p[0], t, 2, 'sine', 0, 6000, true);
      v.g.gain.setValueAtTime(0, t); v.g.gain.linearRampToValueAtTime(vol * p[1], t + .008); v.g.gain.exponentialRampToValueAtTime(.0001, t + 2.4 / p[0] + .4);
      v.o.start(t); v.o.stop(t + 3);
    });
  }
  var ARP = [0, 2, 3, 4, 3, 2, 4, 1];
  function tick(){
    var c = M.ctx; if (!c) return;
    while (M.t < c.currentTime + .6) {
      var bar = Math.floor(M.step / 8), ch = CH[bar % CH.length], s = M.step % 8;
      if (s === 0) pad(ch, M.t);
      if (bar >= 1 && s % 2 === 0) bell(ch[ARP[s]] + 12, M.t, s === 0 ? .03 : .02);
      M.step++; M.t += BEAT / 2;
    }
  }
  function musicStart(){
    if (!M.on) return; var c = audioInit(); if (!c) return;
    if (c.state === 'suspended') c.resume();
    if (!M.iv) { M.t = c.currentTime + .1; M.step = 0; M.iv = setInterval(tick, 150); tick(); }
    M.out.gain.cancelScheduledValues(c.currentTime); M.out.gain.setValueAtTime(M.out.gain.value, c.currentTime); M.out.gain.linearRampToValueAtTime(.9, c.currentTime + 2.5);
  }
  function musicStop(hard){
    var c = M.ctx; if (!c) return;
    M.out.gain.cancelScheduledValues(c.currentTime); M.out.gain.setValueAtTime(M.out.gain.value, c.currentTime); M.out.gain.linearRampToValueAtTime(0, c.currentTime + (hard ? .3 : 1.2));
    setTimeout(function(){ if (M.iv && (hard || !M.on || !ov)) { clearInterval(M.iv); M.iv = null; try { c.suspend(); } catch (e) {} } }, hard ? 400 : 1300);
  }
  /* Giọng đọc màn Mở đầu (nam, Orus - Google AI Studio). Phát qua M.out nên tắt loa là tắt cả giọng, và có trong video. */
  function chime(){ if (!M.on || !M.ctx || M.ctx.state !== 'running') return; var t = M.ctx.currentTime + .02; bell(86, t, .014); }

  /* ================= GIAO DIỆN ================= */
  var GRAIN = "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 .55 0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")";
  var G = 'linear-gradient(180deg,#FBF1D6 0%,#E6C98E 45%,#B88E4A 100%)';
  function css(){
    if (document.getElementById('krcCss')) return;
    if (!document.querySelector('link[href*="/kiemtra/fonts.css"]')) { var lk = document.createElement('link'); lk.rel = 'stylesheet'; lk.href = A + 'fonts.css'; document.head.appendChild(lk); }
    var st = document.createElement('style'); st.id = 'krcCss';
    st.textContent =
      window.RecapArt.cssText(A, G, GRAIN);
    document.head.appendChild(st);
  }
  var GLOW = [
    'radial-gradient(50% 40% at 80% 18%,rgba(230,201,142,.20),transparent 70%),radial-gradient(45% 35% at 10% 85%,rgba(40,90,200,.22),transparent 70%)',
    'radial-gradient(55% 40% at 20% 20%,rgba(40,90,200,.28),transparent 70%),radial-gradient(40% 30% at 90% 90%,rgba(230,201,142,.14),transparent 70%)',
    'radial-gradient(60% 45% at 50% 22%,rgba(230,201,142,.26),transparent 70%)',
    'radial-gradient(55% 40% at 85% 25%,rgba(30,140,120,.24),transparent 70%),radial-gradient(40% 30% at 10% 90%,rgba(230,201,142,.12),transparent 70%)',
    'radial-gradient(60% 40% at 15% 30%,rgba(90,60,200,.24),transparent 70%),radial-gradient(40% 30% at 90% 85%,rgba(230,201,142,.14),transparent 70%)',
    'radial-gradient(55% 40% at 80% 20%,rgba(40,110,220,.26),transparent 70%),radial-gradient(40% 30% at 10% 80%,rgba(230,201,142,.12),transparent 70%)',
    'radial-gradient(55% 40% at 20% 25%,rgba(200,120,60,.22),transparent 70%),radial-gradient(40% 30% at 90% 85%,rgba(40,90,200,.16),transparent 70%)',
    'radial-gradient(65% 45% at 50% 28%,rgba(230,201,142,.30),transparent 70%),radial-gradient(50% 30% at 50% 100%,rgba(40,90,200,.2),transparent 70%)'
  ];
  var PATHS = [
    'M-10 640 C 90 560, 40 430, 170 400 S 330 300, 300 170 S 380 40, 430 20',
    'M-10 120 C 80 180, 160 90, 250 150 S 360 260, 430 210',
    'M430 600 C 330 560, 380 450, 260 420 S 90 360, 120 250 S 20 120, -10 90',
    'M-10 520 C 120 500, 150 420, 230 380 S 340 230, 430 150',
    'M-10 300 C 90 260, 160 330, 250 280 S 360 180, 430 220',
    'M430 680 C 330 640, 360 520, 250 500 S 60 470, -10 380',
    'M-10 700 C 60 600, 30 500, 140 470 S 300 470, 330 360 S 400 200, 430 150'
  ];
  var SPARKS = [[78,14],[14,30],[88,46],[8,62],[70,8],[30,10],[92,72]];
  var STAR = 'M5 0C5.4 3.6 6.4 4.6 10 5 6.4 5.4 5.4 6.4 5 10 4.6 6.4 3.6 5.4 0 5 3.6 4.6 4.6 3.6 5 0Z';
  function decor(i){
    var s = '<svg class="krc-path" viewBox="0 0 420 747" preserveAspectRatio="none"><path d="' + PATHS[i % PATHS.length] + '" pathLength="1" fill="none" stroke="#E6C98E" stroke-width="1" stroke-linecap="round" vector-effect="non-scaling-stroke" style="stroke-dasharray:.004 .012"/></svg>';
    for (var k = 0; k < 3; k++) { var p = SPARKS[(i * 2 + k) % SPARKS.length], sz = 7 + (k % 2) * 5; s += '<svg class="krc-spark" style="left:' + p[0] + '%;top:' + p[1] + '%;width:' + sz + 'px;height:' + sz + 'px;animation-delay:' + (k * 1.1).toFixed(1) + 's" viewBox="0 0 10 10"><path d="' + STAR + '" fill="#E6C98E"/></svg>'; }
    return s;
  }
  function art(n, cls){ return '<div class="krc-art' + (cls ? ' ' + cls : '') + '"><div style="background-image:url(' + img(n) + ')"></div></div>'; }
  function cnt(v, dec){ return '<span data-n="' + v + '"' + (dec ? ' data-d="1"' : '') + '>0</span>'; }
  /* hình vẽ dữ liệu ở kiemtra/recap-art.js (nạp trước recap.js) */
  var RA = function(n){ return function(){ return window.RecapArt[n].apply(null, arguments); }; };
  var pt = RA('pt');
  var f1 = RA('f1');
  var svgOpen = RA('svgOpen');
  var bezel = RA('bezel');
  var center = RA('center');
  var lab = RA('lab');
  var vizYear = RA('vizYear');
  var vizComp = RA('vizComp');
  var vizRose = RA('vizRose');
  var vizTests = RA('vizTests');
  var vizGauge = RA('vizGauge');
  var vizRise = RA('vizRise');
  var vizRadar = RA('vizRadar');
  var vizAttend = RA('vizAttend');
  var vizProg = RA('vizProg');
  var vizSelf = RA('vizSelf');
  var vizSeal = RA('vizSeal');
  var dial = RA('dial');
  function build(d){
    var t = d.tests || {}, pg = d.programs || {}, se = d.self, sg = d.strength, who = 'bạn', nm = d.name || '', hon = 'bạn', out = [];
    out.push({ open: 1, dur: 9500, html: '<div class="krc-wm">' + String(d.year).split('').map(function(c, i){ return '<span style="--i:' + i + '">' + c + '</span>'; }).join('') + '</div><div class="krc-k">Mở đầu</div><p class="krc-q">Mỗi hành trình phát triển đều bắt đầu từ một điều:</p><h2 class="krc-qh">khát vọng trở nên tốt hơn ngày hôm qua.</h2><p class="krc-p" style="font-size:15.5px">Năm ' + d.year + ', chúng ta đã cùng nhau bắt đầu hành trình ấy bằng tinh thần học hỏi và không ngừng đổi mới.</p>' });
    var yearM = (t.months || new Array(12).fill(0)).map(function(v, i){ return v + ((d.attend && d.attend.months) ? d.attend.months[i] : 0); });
    out.push({ html: vizYear(yearM) + '<div class="krc-k">Nhìn lại hành trình</div><div class="krc-big" style="font-size:136px">' + d.year + '</div><h2 class="krc-h"><i>Một năm của những nỗ lực, trải nghiệm và dấu ấn đáng nhớ.</i></h2><p class="krc-p">Hành trình của <b>' + (nm ? esc(nm) : 'bạn') + '</b>.</p>' });
    if (t.total) {
      var s = '';
      [[t.official, 'chính thức'], [t.practice, 'luyện tập'], [t.exams, 'đề khác nhau'], [t.minutes, 'phút làm bài']].forEach(function(x){ s += '<div><b>' + cnt(x[0] || 0) + '</b>' + x[1] + '</div>'; });
      out.push({ html: vizTests(t) + '<div class="krc-k">Học tập</div><p class="krc-p">Không chỉ là những lần đánh giá, mà là cơ hội nhìn lại kiến thức và năng lực của chính mình.</p><div class="krc-stats">' + s + '</div>' });
    }
    if (t.top) {
      var sub = [];
      if (t.avgPct != null && t.exams > 1) sub.push('Trung bình cả năm <b>' + t.avgPct + '%</b>');
      if (t.graded) sub.push('Đạt <b>' + t.passed + '/' + t.graded + '</b> bài có tính đạt');
      out.push({ html: vizGauge(t.top.pct) + '<div class="krc-k">Kết quả nổi bật</div><h2 class="krc-h" style="font-size:19px">Kết quả ' + esc(lc1(t.top.title)) + '.</h2><p class="krc-p"><span class="krc-serif">Một minh chứng cho sự chuẩn bị và nỗ lực học tập.</span>' + (sub.length ? '<br><span style="font-size:13px">' + sub.join(' &nbsp;·&nbsp; ') + '</span>' : '') + '</p>' });
    }
    if (t.improve != null && t.improve > 0) {
      out.push({ html: (t.impFrom != null ? vizRise(t.impFrom, t.impTo) : '') + '<div class="krc-k">Sự tiến bộ</div><div class="krc-big">+' + cnt(t.improve) + '<small>%</small></div><p class="krc-p"><b>So với điểm đầu năm.</b></p><p class="krc-p"><span class="krc-serif">Tiến bộ không đến từ một bước nhảy vọt, mà từ những nỗ lực được duy trì mỗi ngày.</span></p>' });
    } else if (t.first) {
      out.push({ html: vizYear((function(){ var a = new Array(12).fill(0); a[new Date(t.first.at + 7 * 3600e3).getUTCMonth()] = 1; return a; })()) + '<div class="krc-k">Nơi mọi thứ bắt đầu</div><div class="krc-big" style="font-size:92px">' + vnD(t.first.at) + '</div><p class="krc-p">Bài kiểm tra đầu tiên của năm: <b>' + esc(t.first.title) + '</b>.</p>' });
    }
    if (t.compliance && t.compliance.max) {
      var cp = t.compliance, cl = '';
      (cp.exams || []).slice(-3).forEach(function(e){ cl += '<li class="' + (e.pts >= 20 ? 'ok' : '') + '"><small>' + vnD(e.at) + '<em>' + e.pts + ' / 20 điểm</em></small>' + esc(e.title) + '</li>'; });
      out.push({ html: vizComp(cp) + '<div class="krc-k">Điểm tuân thủ</div><h2 class="krc-h">Bạn đạt <i>' + cp.total + ' / ' + cp.max + ' điểm tuân thủ</i></h2><p class="krc-p">' + (cp.full ? '<b>' + cp.full + '</b> bài đạt mức tối đa 20 điểm. ' : '') + 'Tính theo bài tốt nhất của mỗi đề kiểm tra chính thức.</p><ul class="krc-tl">' + cl + '</ul>' });
    }
    if (sg) {
      var hb = '';
      (sg.areas || []).forEach(function(a, i){ hb += '<div><p><span>' + esc(a.name) + '</span><b>' + a.pct + '%</b></p><span class="tr"><i style="width:' + a.pct + '%;animation-delay:' + (.5 + i * .15).toFixed(2) + 's"></i></span></div>'; });
      out.push({ html: vizRadar(sg.areas || []) + '<div class="krc-k">Thế mạnh của bạn</div><h2 class="krc-h">Bạn vững nhất ở<br><i>' + esc(sg.name) + '</i></h2><p class="krc-p">Trả lời đúng <b>' + sg.pct + '%</b> trong ' + sg.n + ' câu thuộc mảng này.</p>' + ((sg.areas || []).length < 3 ? '<div class="krc-hb">' + hb + '</div>' : '') + '<p class="krc-p" style="font-size:12.5px;opacity:.8">' + (sg.areas || []).slice(1, 4).map(function(a){ return esc(a.name) + ' ' + a.pct + '%'; }).join(' · ') + '</p>' });
    }
    if (d.clock) {
      var ck = d.clock;
      out.push({ html: dial(ck) + '<div class="krc-k">Nhịp giờ của bạn</div><h2 class="krc-h" style="font-size:27px"><i>' + esc(ck.name) + '</i></h2><p class="krc-p">' + esc(ck.line) + ' <b>' + ck.share + '%</b> thời gian học của bạn rơi vào <b>' + ck.from + 'h – ' + ck.to + 'h</b>. Ngày học nhiều nhất: <b>' + esc(ck.day) + '</b>.</p>' });
    }
    if (t.busiest && t.months) {
      out.push({ html: vizRose(t.months, t.busiest) + '<div class="krc-k">Nhịp học của bạn</div><h2 class="krc-h">Tháng ' + t.busiest + ' là <i>tháng bạn chăm nhất</i> với ' + t.months[t.busiest - 1] + ' bài.</h2><p class="krc-p">Có bài làm trong <b>' + t.activeMonths + ' / 12</b> tháng của năm.</p>' });
    }
    if (d.attend && d.attend.sessions) {
      var al = '';
      (d.attend.list || []).slice(-3).forEach(function(x){ al += '<li class="ok"><small>' + vnD(x.date) + '<em>có mặt</em></small>' + esc(x.title) + '</li>'; });
      out.push({ html: vizAttend(d.attend.months || new Array(12).fill(0), d.attend.sessions) + '<div class="krc-k">Đồng hành</div><h2 class="krc-h"><i>' + d.attend.sessions + ' buổi đào tạo trực tiếp</i></h2><p class="krc-p"><span class="krc-serif">Mỗi buổi học là một cơ hội kết nối, chia sẻ kinh nghiệm và cùng nhau phát triển.</span></p><ul class="krc-tl">' + al + '</ul>' });
    }
    var pa = d.programsAll;
    if (pa && pa.total) {
      var li = '', ST = { attended: 'có mặt', confirmed: 'đã xác nhận tham gia', registered: 'đã đăng ký' };
      (pa.list || []).slice(-4).forEach(function(x){ li += '<li class="' + (x.state === 'registered' ? '' : 'ok') + '"><small>' + (x.month ? 'T' + (new Date(x.at + 7 * 3600e3).getUTCMonth() + 1) : vnD(x.at)) + '<em>' + ST[x.state] + (x.src === 'drive' ? ' · theo điểm danh' : '') + '</em></small>' + esc(x.title) + '</li>'; });
      out.push({ html: vizProg(pa.total, pa.attended + pa.confirmed) + '<div class="krc-k">Lớp học của bạn</div><h2 class="krc-h"><span class="krc-serif" style="font-size:46px;line-height:1">' + cnt(pa.total) + '</span> chương trình đào tạo<br><i>' + (pa.attended ? pa.attended + ' có mặt' : '') + (pa.attended && pa.confirmed ? ', ' : '') + (pa.confirmed ? pa.confirmed + ' đã xác nhận' : '') + '</i></h2><p class="krc-p" style="font-size:12.5px;opacity:.75">Gồm ' + pa.kh + ' chương trình đăng ký trên kh.io.vn' + (pa.other ? ' và ' + pa.other + ' lớp có điểm danh trên các nền tảng khác' : '') + '.</p><ul class="krc-tl">' + li + '</ul>' });
    }
    if (se) {
      var it = [], n = 0;
      if (se.docs) { it.push('<div><b>' + cnt(se.docs) + '</b>học liệu đã mở</div>'); n++; }
      if (se.product) { it.push('<div><b>' + cnt(se.product) + '</b>lượt tra cứu sản phẩm</div>'); n++; }
      if (se.kai) { it.push('<div><b>' + cnt(se.kai) + '</b>câu hỏi gửi trợ lí KAI</div>'); n++; }
      out.push({ html: vizSelf(se) + '<div class="krc-k">Tự học, tự tìm hiểu</div><h2 class="krc-h">Không ai giao, <i>bạn vẫn tự học.</i></h2><p class="krc-p">Những lần chủ động tìm câu trả lời trên hệ thống trong năm ' + d.year + '.</p><div class="krc-stats" style="--n:' + n + '">' + it.join('') + '</div>' });
    }
    var b = d.badge || { key: 'start', name: 'Người khởi hành', line: '' };
    var why = esc(b.line).replace(/\.$/, '') + (t.topPct ? ' · Top ' + t.topPct + '% toàn hệ thống' : '');
    out.push({ honor: 1, fx: 1, html: '<div class="krc-hon">' + vizSeal(b.key, b.name, d.year) + '</div><div class="krc-k">Vinh danh</div><h2 class="krc-ht">' + esc(b.name) + '<span>' + d.year + '</span></h2><div class="krc-orn"><i></i><b></b><i></i></div><p class="krc-l3">Ghi nhận một hành trình nỗ lực.</p><p class="krc-l3">Trân trọng những bước tiến.</p><p class="krc-l3">Sẵn sàng cho những thành công mới.</p><div class="krc-why">' + why + '</div>' });
    var ny = String(d.year + 1).split('').map(function(c, i){ return '<span style="--i:' + i + '">' + c + '</span>'; }).join('');
    out.push({ fx: 1, end: 1, html: '<div class="krc-wm krc-wm2">' + ny + '</div><div class="krc-k">Lời cảm ơn</div><h2 class="krc-h" style="font-size:27px">Cảm ơn <i>bạn</i><br>đã đồng hành cùng chúng tôi trong năm ' + d.year + '.</h2><p class="krc-p">Mỗi bài kiểm tra, mỗi buổi học, mỗi lần tự tìm hiểu của ' + esc(hon) + ' đều góp phần làm nên hành trình này.</p><p class="krc-k" style="margin:16px 0 0;letter-spacing:.2em">Hẹn gặp lại ở hành trình ' + (d.year + 1) + '!</p><button type="button" class="krc-btn krc-share" data-act="video"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="vertical-align:-4px;margin-right:8px"><rect x="3" y="5" width="13" height="14" rx="2"/><path d="M16 10l5-3v10l-5-3"/></svg>Tạo video chia sẻ</button><div class="krc-btns" style="margin-top:10px"><button type="button" class="krc-btn o" data-act="again">Xem lại</button><button type="button" class="krc-btn o" data-act="close">Hoàn tất</button></div>' });
    return out;
  }
  /* số đếm chạy */
  function countUp(root){
    [].forEach.call(root.querySelectorAll('[data-n]'), function(el, k){
      var to = parseFloat(el.getAttribute('data-n')) || 0, dec = el.hasAttribute('data-d'), t0 = null, dl = 250 + k * 90, dur = to >= 1000 ? 1600 : 1200;
      if (to >= 1000) { el.textContent = String(Math.round(to * .985)); }
      function f(ts){ if (!ov) return; if (!t0) t0 = ts + dl; var p = Math.min(1, Math.max(0, (ts - t0) / dur)), e = 1 - Math.pow(1 - p, 3), v = to >= 1000 ? Math.round(to * .985 + (to - to * .985) * e) : to * e; el.textContent = dec ? num((Math.round(v * 10) / 10).toFixed(v === to && to % 1 === 0 ? 0 : 1)) : String(Math.round(v)); if (p < 1) requestAnimationFrame(f); }
      requestAnimationFrame(f);
    });
  }
  /* hạt vàng ở màn cuối */
  function confetti(box){
    var cv = document.createElement('canvas'), r = box.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1); cv.width = r.width * dpr; cv.height = r.height * dpr; cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%';
    box.appendChild(cv); var g = cv.getContext('2d'), P = [], t0 = performance.now();
    for (var i = 0; i < 90; i++) P.push({ x: r.width / 2 + (Math.random() - .5) * 40, y: r.height * .3, vx: (Math.random() - .5) * 7, vy: -Math.random() * 8 - 2, s: Math.random() * 3 + 1.2, a: Math.random() * 6, va: (Math.random() - .5) * .3, c: ['#FBF1D6', '#E6C98E', '#C9A25E', '#fff'][i % 4] });
    (function f(ts){ if (!ov || !cv.isConnected) return; var el = ts - t0; g.clearRect(0, 0, cv.width, cv.height); g.save(); g.scale(dpr, dpr);
      P.forEach(function(p){ p.vy += .16; p.vx *= .99; p.x += p.vx; p.y += p.vy; p.a += p.va; g.globalAlpha = Math.max(0, 1 - el / 3200); g.fillStyle = p.c; g.save(); g.translate(p.x, p.y); g.rotate(p.a); g.fillRect(-p.s, -p.s / 2.5, p.s * 2, p.s / 1.25); g.restore(); });
      g.restore(); if (el < 3300) requestAnimationFrame(f); else cv.remove(); })(t0);
  }
  function bars(){ var h = ''; for (var i = 0; i < slides.length; i++) h += '<span><b style="width:' + (i < idx ? 100 : 0) + '%"></b></span>'; return h; }
  function pad2(n){ return ('0' + n).slice(-2); }
  function show(i){
    var prev = idx; idx = Math.max(0, Math.min(slides.length - 1, i)); if (idx === slides.length - 1) ping('end');
    var s = slides[idx];
    ov.querySelector('.krc-glow').style.background = GLOW[idx % GLOW.length];
    ov.querySelector('.krc-deco').innerHTML = (s.hero ? '<div class="krc-hero" style="background-image:url(' + img(s.hero) + ')"></div>' : '') + decor(idx);
    ov.querySelector('.krc-fx').innerHTML = '';
    ov.querySelector('.krc-bars').innerHTML = bars();
    var body = ov.querySelector('.krc-body'); body.className = 'krc-body' + (idx === slides.length - 1 ? ' last' : '') + (s.honor ? ' honor' : ''); body.innerHTML = s.html; countUp(body); fitYear(body);
    ov.querySelector('.krc-foot').innerHTML = '<span>' + pad2(idx + 1) + ' / ' + pad2(slides.length) + '</span><span>' + (idx === slides.length - 1 ? '' : 'CHẠM ĐỂ TIẾP') + '</span>';
    if (s.fx) { var at = idx; setTimeout(function(){ if (ov && idx === at) confetti(ov.querySelector('.krc-fx')); }, s.honor ? 1500 : 900); }
    if (prev !== idx) chime();
    run();
  }
  /* số năm viền mảnh: luôn hiện đủ 4 chữ số, vừa khít bề ngang khung */
  function fitYear(body, again){ var w = body.querySelector('.krc-wm'); if (!w) return; var fs = 190; w.style.fontSize = fs + 'px';
    var avail = body.clientWidth, cur = w.scrollWidth; if (cur > 0) { fs = Math.floor(fs * avail / cur); w.style.fontSize = fs + 'px'; }
    if (!again) { var re = function(){ if (w.isConnected) fitYear(body, 1); }; if (document.fonts && document.fonts.ready) document.fonts.ready.then(re); if (document.fonts && document.fonts.load) document.fonts.load('italic 500 100px KrcSerif', '2026').then(re, re); setTimeout(re, 600); setTimeout(re, 1800); } }
  function run(){
    clearTimeout(timer);
    var cur = ov.querySelectorAll('.krc-bars b')[idx]; if (!cur) return;
    cur.style.transition = 'none'; cur.style.width = '0'; void cur.offsetWidth;
    if (idx === slides.length - 1) { cur.style.width = '100%'; return; }
    var du = slides[idx].dur || DUR; cur.style.transition = 'width ' + du + 'ms linear'; cur.style.width = '100%';
    timer = setTimeout(function(){ if (!paused) show(idx + 1); }, du);
  }
  var SPK_ON = '<span class="krc-eq"><i></i><i></i><i></i><i></i></span>';
  var SPK_OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5L6 9H3v6h3l5 4z"/><path d="M22 9l-6 6M16 9l6 6"/></svg>';
  function sndUi(){
    if (!ov) return; var b = ov.querySelector('.krc-sb'); b.className = 'krc-ib krc-sb' + (M.on ? ' on' : ''); b.innerHTML = M.on ? SPK_ON : SPK_OFF; b.setAttribute('aria-label', M.on ? 'Tắt nhạc' : 'Bật nhạc');
    var hint = ov.querySelector('.krc-snd'); if (hint && (M.on && M.ctx && M.ctx.state === 'running')) hint.remove();
  }
  function setSound(on){ M.on = on; ls('kh_recap_snd', on ? '1' : '0'); if (on) musicStart(); else musicStop(); sndUi(); }
  /* ================= VIDEO CHIA SẺ (dựng ngay trên máy: canvas + nhạc -> MediaRecorder) =================
     Video dọc 720x1280, ~27 giây, tóm tắt hành trình. Không gửi gì lên máy chủ: người xem tự chia sẻ hoặc tải về. */
  var VW = 720, VH = 1280, FPS = 30;
  function loadImg(src){ return new Promise(function(res){ var im = new Image(); im.onload = function(){ res(im); }; im.onerror = function(){ res(null); }; im.src = src; }); }
  function ease(x){ x = Math.max(0, Math.min(1, x)); return 1 - Math.pow(1 - x, 3); }
  function vScenes(d){
    var t = d.tests || {}, pg = d.programs || {}, nm = d.name || '', S = [];
    var yearM = (t.months || new Array(12).fill(0)).map(function(v, i){ return v + ((d.attend && d.attend.months) ? d.attend.months[i] : 0); });
    S.push({ quote: 1, k: 'MỞ ĐẦU', q1: 'Mỗi hành trình phát triển đều bắt đầu từ một điều:', q2: 'khát vọng trở nên tốt hơn ngày hôm qua.', p: 'Năm ' + d.year + ', chúng ta đã cùng nhau bắt đầu hành trình ấy bằng tinh thần học hỏi và không ngừng đổi mới.' });
    S.push({ svg: vizYear(yearM), k: 'NHÌN LẠI HÀNH TRÌNH', big: String(d.year), h2: 'Một năm của những nỗ lực, trải nghiệm và dấu ấn đáng nhớ.', p: 'Hành trình của ' + (nm || 'bạn') + '.' });
    if (t.total) S.push({ svg: vizTests(t), k: 'HỌC TẬP', h: t.total + ' bài kiểm tra', p: 'Không chỉ là những lần đánh giá, mà là cơ hội nhìn lại kiến thức và năng lực của chính mình.' });
    if (t.top) S.push({ svg: vizGauge(t.top.pct), k: 'KẾT QUẢ NỔI BẬT', h: 'Kết quả ' + lc1(t.top.title) + '.', p: 'Một minh chứng cho sự chuẩn bị và nỗ lực học tập.' });
    if (t.improve != null && t.improve > 0) S.push({ svg: t.impFrom != null ? vizRise(t.impFrom, t.impTo) : '', k: 'SỰ TIẾN BỘ', big: t.improve, plus: 1, unit: '%', p: 'So với điểm đầu năm. Tiến bộ không đến từ một bước nhảy vọt, mà từ những nỗ lực được duy trì mỗi ngày.' });
    else if (d.strength) S.push({ svg: vizRadar(d.strength.areas || []), k: 'THẾ MẠNH CỦA BẠN', h: d.strength.name, p: 'Trả lời đúng ' + d.strength.pct + '% số câu thuộc mảng này.' });
    if (t.compliance && t.compliance.max) S.push({ svg: vizComp(t.compliance), k: 'ĐIỂM TUÂN THỦ', h: 'Bạn đạt ' + t.compliance.total + ' / ' + t.compliance.max + ' điểm tuân thủ', p: t.compliance.full ? t.compliance.full + ' bài đạt mức tối đa 20 điểm.' : 'Tính theo bài tốt nhất của mỗi đề kiểm tra chính thức.' });
    if (d.clock) S.push({ svg: dial(d.clock), k: 'NHỊP GIỜ CỦA BẠN', h: d.clock.name, p: d.clock.share + '% thời gian học rơi vào ' + d.clock.from + 'h – ' + d.clock.to + 'h.' });
    if (d.attend && d.attend.sessions) S.push({ svg: vizAttend(d.attend.months || new Array(12).fill(0), d.attend.sessions), k: 'ĐỒNG HÀNH', h: d.attend.sessions + ' buổi đào tạo trực tiếp', p: 'Mỗi buổi học là một cơ hội kết nối, chia sẻ kinh nghiệm và cùng nhau phát triển.' });
    else if (d.programsAll && d.programsAll.total) S.push({ svg: vizProg(d.programsAll.total, d.programsAll.attended + d.programsAll.confirmed), k: 'LỚP HỌC CỦA BẠN', h: d.programsAll.total + ' chương trình đào tạo', p: 'trên kh.io.vn và các nền tảng đào tạo khác trong năm ' + d.year + '.' });
    var b = d.badge || { name: 'Người khởi hành', key: 'start' };
    S.push({ svg: vizSeal(b.key, b.name, d.year), k: 'VINH DANH', h: b.name + ' ' + d.year, medalText: 1, p: 'Ghi nhận một hành trình nỗ lực. Trân trọng những bước tiến. Sẵn sàng cho những thành công mới.' });
    S.push({ thanks: 1, k: 'LỜI CẢM ƠN', h: 'Cảm ơn bạn', h2: 'đã đồng hành cùng chúng tôi trong năm ' + d.year + '.', end: 'HẸN GẶP LẠI Ở HÀNH TRÌNH ' + (d.year + 1) + '!' });
    return S;
  }
  function svgUrl(x){ return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(x.replace(/<svg class="[^"]*"/, '<svg width="520" height="520"')); }
  function wrap(g, text, x, y, maxW, lh, maxLines){
    var words = String(text).split(/\s+/), line = '', n = 0;
    for (var i = 0; i < words.length; i++) { var test = line ? line + ' ' + words[i] : words[i];
      if (g.measureText(test).width > maxW && line) { g.fillText(line, x, y); y += lh; line = words[i]; if (++n >= maxLines - 1) { line = words.slice(i).join(' '); while (g.measureText(line + '…').width > maxW && line.length) line = line.slice(0, -1); if (i < words.length - 1 || g.measureText(words.slice(i).join(' ')).width > maxW) line += '…'; break; } }
      else line = test; }
    g.fillText(line, x, y); return y + lh;
  }
  function goldFill(g, y0, y1){ var gr = g.createLinearGradient(0, y0, 0, y1); gr.addColorStop(0, '#FBF1D6'); gr.addColorStop(.45, '#E6C98E'); gr.addColorStop(1, '#B88E4A'); return gr; }
  function archPath(g, x, y, w, h){ var r = w / 2; g.beginPath(); g.moveTo(x, y + h - 18); g.lineTo(x, y + r); g.arc(x + r, y + r, r, Math.PI, 0); g.lineTo(x + w, y + h - 18); g.quadraticCurveTo(x + w, y + h, x + w - 18, y + h); g.lineTo(x + 18, y + h); g.quadraticCurveTo(x, y + h, x, y + h - 18); g.closePath(); }
  function cover(g, im, x, y, w, h, z){ if (!im) return; var s = Math.max(w / im.width, h / im.height) * z, iw = im.width * s, ih = im.height * s; g.drawImage(im, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih); }
  function star(g, x, y, s, a){ g.save(); g.globalAlpha *= a; g.translate(x, y); g.scale(s / 10, s / 10); g.beginPath(); g.moveTo(0, -5); g.bezierCurveTo(.4, -1.4, 1.4, -.4, 5, 0); g.bezierCurveTo(1.4, .4, .4, 1.4, 0, 5); g.bezierCurveTo(-.4, 1.4, -1.4, .4, -5, 0); g.bezierCurveTo(-1.4, -.4, -.4, -1.4, 0, -5); g.fillStyle = '#E6C98E'; g.fill(); g.restore(); }
  function drawScene(g, sc, i, p, IM, logo, T){
    var GL = [[.8, .15, 'rgba(230,201,142,.22)'], [.2, .2, 'rgba(40,90,200,.30)'], [.5, .2, 'rgba(230,201,142,.28)'], [.85, .25, 'rgba(30,140,120,.26)'], [.15, .3, 'rgba(90,60,200,.26)'], [.5, .25, 'rgba(230,201,142,.32)']][i % 6];
    g.fillStyle = '#0A0F1E'; g.fillRect(0, 0, VW, VH);
    var rg = g.createRadialGradient(VW * GL[0], VH * GL[1], 0, VW * GL[0], VH * GL[1], VW * .9); rg.addColorStop(0, GL[2]); rg.addColorStop(1, 'rgba(10,15,30,0)'); g.fillStyle = rg; g.fillRect(0, 0, VW, VH);
    var lq = sc.quote && M.vq ? M.vq : 0, fi = lq ? .7 / lq : .18, fo = lq ? 1 / lq : .14, a = Math.min(ease(p / fi), 1 - ease((p - (1 - fo)) / fo)), dy = (1 - ease(p / (lq ? 1.2 / lq : .25))) * 40;
    // đường chấm vàng
    g.save(); g.globalAlpha = .45 * a; g.strokeStyle = '#E6C98E'; g.lineWidth = 2; g.setLineDash([3, 12]); g.beginPath(); g.moveTo(-20, VH * .85); g.bezierCurveTo(VW * .3, VH * .7, VW * .1, VH * .45, VW * .5, VH * .4); g.bezierCurveTo(VW * .9, VH * .35, VW * .7, VH * .1, VW + 20, VH * .05); g.stroke(); g.restore();
    for (var k = 0; k < 4; k++) star(g, VW * [.82, .12, .9, .2][k], VH * [.12, .3, .52, .07][k], 16 + (k % 2) * 10, (.4 + .6 * Math.abs(Math.sin(T * 1.6 + k * 1.3))) * a);
    g.save(); g.globalAlpha = a;
    // ảnh
    if (sc.hero && IM[sc.img]) { g.save(); var hg = g.createLinearGradient(0, 0, 0, VH * .62); g.beginPath(); g.rect(0, 0, VW, VH * .62); g.clip(); g.globalAlpha = a * .85; cover(g, IM[sc.img], 0, 0, VW, VH * .62, 1.08 - .08 * p); hg.addColorStop(.35, 'rgba(10,15,30,0)'); hg.addColorStop(1, 'rgba(10,15,30,1)'); g.globalAlpha = a; g.fillStyle = hg; g.fillRect(0, 0, VW, VH * .62); g.restore(); }
    else if (sc.svgImg) { var sz = 470, sy = 150 + dy * .5; g.save(); g.globalAlpha = a; g.translate(VW / 2, sy + sz / 2); var zs = .94 + .06 * ease(p / .3); g.scale(zs, zs); g.drawImage(sc.svgImg, -sz / 2, -sz / 2, sz, sz); g.restore(); }
    else if (sc.img && IM[sc.img]) { var aw = 380, ah = 440, ax = (VW - aw) / 2, ay = 190 + dy * .5; g.strokeStyle = 'rgba(230,201,142,.55)'; g.lineWidth = 2; archPath(g, ax - 12, ay - 12, aw + 24, ah + 24); g.stroke(); g.save(); archPath(g, ax, ay, aw, ah); g.clip(); g.fillStyle = '#E9EEF7'; g.fillRect(ax, ay, aw, ah); cover(g, IM[sc.img], ax, ay, aw, ah, 1.1 - .1 * p); g.restore(); g.save(); g.translate(VW / 2, ay - 12); g.rotate(Math.PI / 4); g.fillStyle = '#E6C98E'; g.shadowColor = 'rgba(230,201,142,.9)'; g.shadowBlur = 18; g.fillRect(-7, -7, 14, 14); g.restore(); }
    // chữ
    if (sc.quote) { g.save(); g.font = 'italic 500 420px KrcSerif,Georgia,serif'; var fq = Math.floor(420 * (VW - 128) / g.measureText(String(data.year)).width); g.font = 'italic 500 ' + fq + 'px KrcSerif,Georgia,serif'; g.lineWidth = 2; var yr = String(data.year).split(''), xx = 64;
      yr.forEach(function(ch, k){ var f = Math.max(0, Math.min(1, (p - .06 - k * .07) / .3)), al = .55 * (1 - f); g.strokeStyle = 'rgba(230,201,142,' + al.toFixed(3) + ')'; g.filter = f > 0 ? 'blur(' + (f * 8).toFixed(1) + 'px)' : 'none'; g.strokeText(ch, xx, 420 - f * 26); xx += g.measureText(ch).width; });
      g.filter = 'none'; g.restore(); }
    if (sc.thanks) { g.save(); g.font = 'italic 500 400px KrcSerif,Georgia,serif'; var ft = Math.floor(400 * (VW - 128) / g.measureText(String(data.year + 1)).width); g.font = 'italic 500 ' + ft + 'px KrcSerif,Georgia,serif'; g.lineWidth = 2; var ny2 = String(data.year + 1).split(''), x2 = 64;
      ny2.forEach(function(ch, k){ var f = ease((p - .05 - k * .08) / .45); g.strokeStyle = 'rgba(243,227,188,' + (.15 + .8 * f).toFixed(3) + ')'; g.filter = f < 1 ? 'blur(' + ((1 - f) * 8).toFixed(1) + 'px)' : 'none'; if (f > .5) { g.fillStyle = 'rgba(230,201,142,' + (.22 * (f - .5) * 2).toFixed(3) + ')'; g.fillText(ch, x2, 560 + (1 - f) * 24); } g.strokeText(ch, x2, 560 + (1 - f) * 24); x2 += g.measureText(ch).width; });
      g.filter = 'none'; g.restore(); }
    var y0 = sc.hero ? 760 : sc.quote ? 560 : sc.thanks ? 760 : sc.svgImg ? 690 : 720; y0 += dy;
    g.textBaseline = 'alphabetic'; g.textAlign = 'left'; var X = 64;
    g.fillStyle = '#E6C98E'; g.fillRect(X, y0 - 10, 40, 2); g.font = '600 22px "Be Vietnam Pro",sans-serif'; g.letterSpacing = '6px'; g.fillText(sc.k, X + 56, y0); g.letterSpacing = '0px';
    var y = y0 + 30;
    if (sc.big != null) { var v = typeof sc.big === 'number' ? sc.big * ease((p - .1) / .45) : sc.big, txt = typeof sc.big === 'number' ? (sc.dec ? num((Math.round(v * 10) / 10).toFixed(1)).replace(',0', '') : String(Math.round(v))) : v;
      g.font = 'italic 500 ' + (sc.hero ? 230 : 200) + 'px KrcSerif,Georgia,serif'; var by = y + (sc.hero ? 200 : 175); g.fillStyle = goldFill(g, by - 170, by); g.fillText((sc.plus ? '+' : '') + txt, X - 6, by); var bw = g.measureText((sc.plus ? '+' : '') + txt).width;
      if (sc.unit) { g.font = 'italic 500 80px KrcSerif,Georgia,serif'; g.fillText(sc.unit, X + bw + 4, by); } y = by + 30; }
    if (sc.quote) {
      var vq = M.vq || 0, cue = function(k, d){ return vq ? (VCUE[k] + .6) / vq : d; }, a1 = ease((p - cue(0, .05)) / (vq ? 1.2 / vq : .2)), a2 = ease((p - cue(1, .25)) / (vq ? 1.2 / vq : .2)), a3 = ease((p - cue(2, .45)) / (vq ? 1.2 / vq : .2));
      g.globalAlpha = a * a1; g.font = 'italic 500 40px KrcSerif,Georgia,serif'; g.fillStyle = '#F6F0E2'; y = wrap(g, sc.q1, X, y + 40, VW - 2 * X, 54, 3);
      g.globalAlpha = a * a2; g.font = 'italic 500 70px KrcSerif,Georgia,serif'; g.fillStyle = goldFill(g, y, y + 160); y = wrap(g, sc.q2, X, y + 60, VW - 2 * X, 82, 3);
      g.globalAlpha = a * a3; g.font = '400 30px "Be Vietnam Pro",sans-serif'; g.fillStyle = 'rgba(237,230,214,.8)'; y = wrap(g, sc.p, X, y + 30, VW - 2 * X, 44, 4); g.globalAlpha = a;
    }
    if (sc.h) { var hs = sc.medalText; g.font = hs ? 'italic 500 60px KrcSerif,Georgia,serif' : '600 42px "Be Vietnam Pro",sans-serif'; g.fillStyle = hs ? goldFill(g, y, y + 60) : '#F6F0E2'; y = wrap(g, sc.h, X, y + (hs ? 56 : 48), VW - 2 * X, hs ? 68 : 54, 3); }
    if (sc.h2) { g.font = 'italic 500 44px KrcSerif,Georgia,serif'; g.fillStyle = '#E6C98E'; y = wrap(g, sc.h2, X, y + (sc.big != null ? 40 : 8), VW - 2 * X, 56, 3); }
    if (sc.p && !sc.quote) { g.font = '400 29px "Be Vietnam Pro",sans-serif'; g.fillStyle = 'rgba(237,230,214,.78)'; y = wrap(g, sc.p, X, y + 20, VW - 2 * X, 41, 5); }
    if (sc.end) { g.font = '600 24px "Be Vietnam Pro",sans-serif'; g.letterSpacing = '4px'; g.fillStyle = '#E6C98E'; g.fillText(sc.end, X, y + 40); g.letterSpacing = '0px'; }
    if (sc.stats) { y += 24; g.fillStyle = 'rgba(230,201,142,.3)'; g.fillRect(X, y, VW - 2 * X, 2); var cw = (VW - 2 * X) / sc.stats.length;
      sc.stats.forEach(function(st, m){ var sx = X + m * cw + (m ? 18 : 0); g.font = '600 44px "Be Vietnam Pro",sans-serif'; g.fillStyle = '#F6F0E2'; g.fillText(String(Math.round(st[0] * ease((p - .2) / .45))), sx, y + 62); g.font = '400 22px "Be Vietnam Pro",sans-serif'; g.fillStyle = 'rgba(237,230,214,.6)'; g.fillText(st[1], sx, y + 96); }); }
    g.restore();
    // khung chung: logo, chân trang
    g.save(); g.globalAlpha = .85; if (logo) { var lh = 36, lw = logo.width * lh / logo.height; g.filter = 'brightness(0) invert(1) sepia(.5) saturate(1.4)'; g.drawImage(logo, 64, 70, lw, lh); g.filter = 'none'; }
    g.font = '600 20px "Be Vietnam Pro",sans-serif'; g.letterSpacing = '5px'; g.fillStyle = 'rgba(237,230,214,.75)'; g.fillText('HÀNH TRÌNH', 64 + (logo ? 60 : 0), 96); g.fillStyle = '#E6C98E'; g.fillText(String(data.year), 64 + (logo ? 60 : 0) + g.measureText('HÀNH TRÌNH ').width, 96); g.letterSpacing = '0px';
    g.font = '500 20px "Be Vietnam Pro",sans-serif'; g.fillStyle = 'rgba(237,230,214,.45)'; g.textAlign = 'right'; g.fillText('kh.io.vn · Đào tạo Kinh doanh GT', VW - 64, VH - 56); g.restore();
  }
  function pickMime(){ var L = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']; if (!window.MediaRecorder) return null; for (var i = 0; i < L.length; i++) if (MediaRecorder.isTypeSupported(L[i])) return L[i]; return ''; }
  function makeVideo(d, onProg){
    return new Promise(function(resolve, reject){
      var mime = pickMime(); if (mime === null || !HTMLCanvasElement.prototype.captureStream) return reject(new Error('Trình duyệt này chưa hỗ trợ tạo video. Hãy thử Chrome hoặc Safari bản mới.'));
      var S = vScenes(d), names = {}; S.forEach(function(s){ if (s.img) names[s.img] = 1; });
      var svgP = Promise.all(S.map(function(sc){ return sc.svg ? loadImg(svgUrl(sc.svg)).then(function(im){ sc.svgImg = im; }) : null; }));
      var fontsReady = document.fonts && document.fonts.load ? Promise.all(['italic 500 100px KrcSerif', '600 40px "Be Vietnam Pro"', '400 30px "Be Vietnam Pro"'].map(function(f){ return document.fonts.load(f, 'Hành trình 2026'); })).catch(function(){}) : Promise.resolve();
      if (!M.ctx) audioInit();
      Promise.all([fontsReady, null, loadImg(img('logo-mark.png?v=3')), svgP].concat(Object.keys(names).map(function(n){ return loadImg(img(n)).then(function(im){ names[n] = im; }); }))).then(function(r){
        var logo = r[2], cv = document.createElement('canvas'); cv.width = VW; cv.height = VH; var g = cv.getContext('2d');
        var vs = cv.captureStream(FPS), tracks = vs.getVideoTracks().slice();
        // nhạc vào video: phát lại từ đầu, đồng thời ghi
        var c = audioInit(), wasOn = M.on;
        if (c) { if (!M.rec) { M.rec = c.createMediaStreamDestination(); M.out.connect(M.rec); } M.on = true; if (M.iv) { clearInterval(M.iv); M.iv = null; } musicStart(); tracks = tracks.concat(M.rec.stream.getAudioTracks()); }
        var rec; try { rec = new MediaRecorder(new MediaStream(tracks), mime ? { mimeType: mime, videoBitsPerSecond: 5e6 } : undefined); } catch (e) { return reject(e); }
        // thời lượng từng cảnh: cảnh Mở đầu 5,2 giây, các cảnh khác 3,4 giây
        var chunks = [], D = S.map(function(sc, k){ var L = 0; return k === 0 ? (L ? L + 1.6 : 5.2) : Math.max(3.4, L ? L + 1.3 : 0); }), ST = [], acc = 0; D.forEach(function(x){ ST.push(acc); acc += x; });
        var total = acc + .6, t0 = null; M.vq = 0;
        rec.ondataavailable = function(e){ if (e.data && e.data.size) chunks.push(e.data); };
        rec.onstop = function(){ if (!wasOn) { M.on = false; musicStop(); } var type = (rec.mimeType || mime || 'video/webm').split(';')[0]; resolve({ blob: new Blob(chunks, { type: type }), ext: type.indexOf('mp4') >= 0 ? 'mp4' : 'webm' }); };
        rec.start(250);
        (function frame(ts){
          if (!t0) t0 = ts; var T = (ts - t0) / 1000, i = 0; while (i < S.length - 1 && T >= ST[i + 1]) i++; var p = (T - ST[i]) / D[i];
          drawScene(g, S[i], i, i === S.length - 1 ? Math.min(p, .8) : Math.min(1, p), names, logo, T);
          if (onProg) onProg(Math.min(1, T / total));
          if (T < total) requestAnimationFrame(frame); else { if (c) { M.out.gain.setValueAtTime(M.out.gain.value, c.currentTime); M.out.gain.linearRampToValueAtTime(0, c.currentTime + .5); } setTimeout(function(){ rec.stop(); }, 550); }
        })(performance.now());
        requestAnimationFrame(function frame2(){});
      }).catch(reject);
    });
  }
  function videoUi(){
    if (!ov) return; var st = ov.querySelector('.krc-st'), pane = document.createElement('div'); pane.className = 'krc-vp';
    pane.innerHTML = '<div class="krc-vbox"><div class="krc-k">Video hành trình của bạn</div><p class="krc-p">Đang dựng video có nhạc, mất khoảng 30 giây. Giữ màn hình này mở nhé.</p><div class="krc-prog"><i></i></div><p class="krc-p krc-pct">0%</p></div>';
    st.appendChild(pane); clearTimeout(timer);
    var bar = pane.querySelector('.krc-prog i'), pct = pane.querySelector('.krc-pct');
    makeVideo(data, function(f){ bar.style.width = Math.round(f * 100) + '%'; pct.textContent = Math.round(f * 100) + '%'; }).then(function(v){
      ping('video'); var name = 'Hanh-trinh-' + data.year + '.' + v.ext, url = URL.createObjectURL(v.blob), file = null;
      try { file = new File([v.blob], name, { type: v.blob.type }); } catch (e) { file = null; }
      var canShare = !!(file && navigator.canShare && navigator.canShare({ files: [file] }));
      pane.querySelector('.krc-vbox').innerHTML = '<div class="krc-k">Video đã sẵn sàng</div><video src="' + url + '" playsinline controls autoplay class="krc-vid"></video>' +
        '<div class="krc-btns">' + (canShare ? '<button type="button" class="krc-btn" data-v="share">Chia sẻ</button>' : '') + '<a class="krc-btn' + (canShare ? ' o' : '') + '" href="' + url + '" download="' + name + '" style="text-align:center;text-decoration:none">Tải về</a></div>' +
        (v.ext === 'webm' ? '<p class="krc-p" style="font-size:12px;margin-top:10px">Trình duyệt này xuất video dạng WebM. Một số ứng dụng như Zalo có thể không nhận; mở trên Chrome hoặc Safari điện thoại sẽ ra MP4.</p>' : '') +
        '<div style="text-align:center;margin-top:8px"><button type="button" class="krc-lk" data-v="back">Quay lại</button></div>';
      pane.addEventListener('click', function(e){ if (e.target.closest('a[download]')) ping('share'); var b = e.target.closest('[data-v]'); if (!b) return; e.stopPropagation(); if (b.getAttribute('data-v') === 'share') ping('share');
        if (b.getAttribute('data-v') === 'share') navigator.share({ files: [file], title: 'Hành trình ' + data.year + ' của tôi', text: 'Nhìn lại hành trình học tập ' + data.year + ' của tôi trên kh.io.vn' }).catch(function(){});
        else { pane.remove(); URL.revokeObjectURL(url); } });
    }).catch(function(err){ pane.querySelector('.krc-vbox').innerHTML = '<div class="krc-k">Chưa tạo được video</div><p class="krc-p">' + esc(err && err.message || 'Có lỗi khi dựng video.') + '</p><div class="krc-btns"><button type="button" class="krc-btn o" data-v="back">Quay lại</button></div>';
      pane.addEventListener('click', function(e){ if (e.target.closest('[data-v]')) { e.stopPropagation(); pane.remove(); } }); });
    pane.addEventListener('click', function(e){ e.stopPropagation(); });
  }

  // Báo máy chủ (kèm chữ ký tk) để quản trị biết ai đã xem; mỗi loại sự kiện gửi một lần cho mỗi lần mở.
  var sent = {};
  function ping(ev){ try { if (!data || !data.code || !data.tk || sent[ev]) return; sent[ev] = 1;
    fetch('/api/recap-seen', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'livotec' }, body: JSON.stringify({ code: data.code, tk: data.tk, name: data.name || '', ev: ev }) }).catch(function(){}); } catch (e) {} }
  function close(){ clearTimeout(timer); musicStop(true); if (ov) { ov.remove(); ov = null; } document.removeEventListener('keydown', onKey); }
  function onKey(e){ if (!ov) return; armed = true; if (e.key === 'Escape') close(); else if (e.key === 'ArrowRight') show(idx + 1); else if (e.key === 'ArrowLeft') show(idx - 1); }
  var armed = true;
  function open(d, gesture){
    d = d || data; if (!d) return; data = d; css(); close(); armed = !!gesture;
    slides = build(d); idx = 0; sent = {}; ping('open');
    M.on = ls('kh_recap_snd') !== '0';
    ov = document.createElement('div'); ov.className = 'krc-ov'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-label', 'Hành trình ' + d.year + ' của bạn');
    ov.innerHTML = '<div class="krc-st"><div class="krc-glow"></div><div class="krc-deco"></div><div class="krc-grain"></div><div class="krc-fx"></div><div class="krc-bars"></div><div class="krc-top"><span class="krc-brand"><img src="' + img('logo-mark.png?v=3') + '" alt="">Hành trình <em>' + d.year + '</em></span><span class="krc-ctl"><button type="button" class="krc-ib krc-sb"></button><button type="button" class="krc-ib krc-x" aria-label="Đóng">×</button></span></div><div class="krc-tap l" aria-hidden="true"></div><div class="krc-tap r" aria-hidden="true"></div><div class="krc-body"></div><div class="krc-foot"></div>' + (M.on && !gesture ? '<button type="button" class="krc-snd">' + SPK_ON + 'Chạm để bật nhạc</button>' : '') + '</div>';
    document.body.appendChild(ov);
    ov.addEventListener('click', function(e){
      var a = e.target.closest('[data-act]');
      if (a) { var act = a.getAttribute('data-act'); if (act === 'again') show(0); else if (act === 'video') videoUi(); else close(); return; }
      if (e.target.closest('.krc-sb')) return setSound(!M.on);
      if (e.target.closest('.krc-snd')) { armed = true; e.target.closest('.krc-snd').remove(); musicStart(); sndUi(); return; }
      if (e.target.closest('.krc-x') || e.target === ov) return close();
      if (!armed && e.target.closest('.krc-tap')) { armed = true; var hn = ov.querySelector('.krc-snd'); if (hn) hn.remove(); if (M.on) { musicStart(); sndUi(); } return; } // lần chạm đầu (story tự mở): chỉ bật âm thanh
      if (e.target.closest('.krc-tap.l')) show(idx - 1); else if (e.target.closest('.krc-tap.r')) show(idx + 1);
    });
    var st = ov.querySelector('.krc-st');
    st.addEventListener('pointerdown', function(){ paused = true; if (M.on && (!M.ctx || M.ctx.state !== 'running' || !M.iv)) { musicStart(); setTimeout(sndUi, 200); } });
    st.addEventListener('pointerup', function(){ paused = false; });
    document.addEventListener('keydown', onKey);
    if (d.key) ls('kh_recap', d.key);
    sndUi(); if (gesture && M.on) musicStart();
    show(0);
  }
  function offer(d){
    if (!d || !d.year) return; data = d; css();
    var old = document.getElementById('krcPill'); if (old) old.remove();
    var b = document.createElement('button'); b.type = 'button'; b.id = 'krcPill'; b.className = 'krc-pill';
    b.innerHTML = '<i><svg width="14" height="14" viewBox="0 0 10 10" aria-hidden="true"><path d="' + STAR + '" fill="currentColor"/></svg></i><span>Hành trình <b>' + d.year + '</b> của bạn</span>';
    b.addEventListener('click', function(){ open(d, true); });
    document.body.appendChild(b);
    if (ls('kh_recap') !== d.key) setTimeout(function(){ open(d, false); }, 1200);
  }
  window.Recap = { offer: offer, open: open, close: close, _frame: function(d, i, p, cb){ data = d; var S = vScenes(d), names = {}; S.forEach(function(s){ if (s.img) names[s.img] = 1; });
    Promise.all([loadImg(img('logo-mark.png?v=3')), Promise.all(S.map(function(sc){ return sc.svg ? loadImg(svgUrl(sc.svg)).then(function(im){ sc.svgImg = im; }) : null; }))].concat(Object.keys(names).map(function(n){ return loadImg(img(n)).then(function(im){ names[n] = im; }); }))).then(function(r){ var cv = document.createElement('canvas'); cv.width = VW; cv.height = VH; drawScene(cv.getContext('2d'), S[i], i, p, names, r[0], 1); cb(cv.toDataURL('image/jpeg', .8), S.length); }); } };
})();
