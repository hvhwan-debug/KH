/* HÌNH VẼ DỮ LIỆU cho "Hành trình 2026" (nét mảnh, vàng champagne) - dùng chung cho story (kiemtra/recap.js) và video chia sẻ.
   Mỗi hàm trả về một chuỗi <svg> 260x260. Tách riêng khỏi recap.js cho gọn. */
(function(){
  if (window.RecapArt) return;
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return { '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]; }); }
  /* ===== HÌNH VẼ DỮ LIỆU (nét mảnh, vàng champagne) - thay ảnh minh hoạ, mỗi màn một hình hợp nội dung ===== */
  var GD = '#E6C98E', GL2 = '#F3E3BC', FA = 'rgba(237,230,214,.16)', SER = 'KrcSerif,Georgia,serif', SAN = 'Be Vietnam Pro,Arial,sans-serif';
  function pt(r, deg){ var a = (deg - 90) * Math.PI / 180; return [130 + r * Math.cos(a), 130 + r * Math.sin(a)]; }
  function f1(v){ return (Math.round(v * 10) / 10).toString(); }
  function svgOpen(extra){ return '<svg class="krc-viz" viewBox="0 0 260 260" xmlns="http://www.w3.org/2000/svg"><defs><filter id="kg" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter><radialGradient id="kh" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#E6C98E" stop-opacity=".16"/><stop offset="1" stop-color="#E6C98E" stop-opacity="0"/></radialGradient>' + (extra || '') + '</defs><circle cx="130" cy="130" r="128" fill="url(#kh)"/>'; }
  function bezel(r){ var s = '<circle cx="130" cy="130" r="' + (r + 4) + '" fill="none" stroke="rgba(230,201,142,.22)" stroke-dasharray="1 5"/>'; return s; }
  function center(big, label, sz){ return '<text x="130" y="' + (label ? 138 : 142) + '" text-anchor="middle" font-family="' + SER + '" font-style="italic" font-size="' + (sz || 44) + '" fill="' + GD + '">' + big + '</text>' + (label ? '<text x="130" y="158" text-anchor="middle" font-size="8.5" letter-spacing="2.2" fill="rgba(237,230,214,.55)" font-family="' + SAN + '">' + label + '</text>' : ''); }
  function lab(x, y, t, anc, col){ return '<text x="' + f1(x) + '" y="' + f1(y) + '" text-anchor="' + (anc || 'middle') + '" font-size="10" fill="' + (col || 'rgba(237,230,214,.5)') + '" font-family="' + SAN + '">' + t + '</text>'; }
  // 1. vòng 12 tháng của hành trình
  function vizYear(months){
    var mx = Math.max.apply(null, months) || 1, s = svgOpen() + bezel(118), pts = [];
    for (var m = 0; m < 12; m++) { var p = pt(96, m * 30 + 15), v = months[m]; pts.push(p);
      s += '<circle class="db" style="animation-delay:' + (.3 + m * .08).toFixed(2) + 's" cx="' + f1(p[0]) + '" cy="' + f1(p[1]) + '" r="' + (v ? 3 + 5 * v / mx : 2.2) + '" fill="' + (v ? GD : 'none') + '" stroke="' + (v ? 'none' : 'rgba(237,230,214,.35)') + '"' + (v / mx > .6 ? ' filter="url(#kg)"' : '') + '/>';
      var lp = pt(116, m * 30 + 15); s += lab(lp[0], lp[1] + 3.5, 'T' + (m + 1), 'middle', v ? 'rgba(230,201,142,.85)' : 'rgba(237,230,214,.35)'); }
    s += '<circle class="ln" cx="130" cy="130" r="96" pathLength="1" fill="none" stroke="rgba(230,201,142,.45)" stroke-width="1" transform="rotate(-75 130 130)"/>';
    var on = months.filter(function(v){ return v > 0; }).length;
    return s + center(on, 'THÁNG CÓ DẤU ẤN') + '</svg>';
  }
  // 1b. hoa hồng 12 tháng: cánh dài theo số bài trong tháng, tháng chăm nhất sáng vàng
  function vizRose(months, busiest){
    var mx = Math.max.apply(null, months) || 1, s = svgOpen() + bezel(116);
    [40, 70, 100].forEach(function(r){ s += '<circle cx="130" cy="130" r="' + r + '" fill="none" stroke="' + FA + '" stroke-dasharray="1 4"/>'; });
    for (var m = 0; m < 12; m++) { var v = months[m], on = m + 1 === busiest, r = 34 + 66 * v / mx, a0 = m * 30 + 3, a1 = (m + 1) * 30 - 3, p0 = pt(30, a0), p1 = pt(r, a0), p2 = pt(r, a1), p3 = pt(30, a1);
      s += '<path class="db" style="animation-delay:' + (.3 + m * .07).toFixed(2) + 's" d="M' + f1(p0[0]) + ' ' + f1(p0[1]) + ' L' + f1(p1[0]) + ' ' + f1(p1[1]) + ' A' + f1(r) + ' ' + f1(r) + ' 0 0 1 ' + f1(p2[0]) + ' ' + f1(p2[1]) + ' L' + f1(p3[0]) + ' ' + f1(p3[1]) + ' A30 30 0 0 0 ' + f1(p0[0]) + ' ' + f1(p0[1]) + 'Z" fill="' + (on ? 'rgba(243,227,188,.55)' : v ? 'rgba(230,201,142,.2)' : 'rgba(237,230,214,.04)') + '" stroke="' + (on ? GL2 : v ? 'rgba(230,201,142,.6)' : FA) + '" stroke-width="' + (on ? 1.6 : 1) + '"' + (on ? ' filter="url(#kg)"' : '') + '/>';
      var lp = pt(112, m * 30 + 15); s += lab(lp[0], lp[1] + 3.5, 'T' + (m + 1), 'middle', on ? GD : v ? 'rgba(237,230,214,.6)' : 'rgba(237,230,214,.28)'); }
    s += '<circle cx="130" cy="130" r="28" fill="#0A0F1E" stroke="rgba(230,201,142,.5)"/>';
    return s + '<text x="130" y="137" text-anchor="middle" font-family="' + SER + '" font-style="italic" font-size="22" fill="' + GD + '">T' + busiest + '</text></svg>';
  }
  // 2. mỗi bài kiểm tra là một chấm trên vòng
  function vizTests(t){
    var n = Math.min(72, t.total || 0), off = Math.min(n, t.official || 0), s = svgOpen() + bezel(112);
    for (var i = 0; i < n; i++) { var p = pt(n > 36 ? 98 : 94, i * 360 / n), o = i < off;
      s += '<circle class="db" style="animation-delay:' + (.3 + i * Math.min(.08, 2.4 / n)).toFixed(2) + 's" cx="' + f1(p[0]) + '" cy="' + f1(p[1]) + '" r="' + (n > 36 ? 3 : 5) + '" fill="' + (o ? GD : 'none') + '" stroke="' + GD + '" stroke-width="1.2"' + (o ? ' filter="url(#kg)"' : '') + '/>'; }
    s += '<circle cx="130" cy="130" r="70" fill="none" stroke="' + FA + '"/>';
    return s + center(t.total, 'BÀI KIỂM TRA', 52) + '</svg>';
  }
  // 3. đồng hồ đo điểm cao nhất
  function vizGauge(pct){
    var s = svgOpen(), A0 = -135, A1 = 135, r = 98, arc = function(a, b, rr){ var p = pt(rr, a), q = pt(rr, b); return 'M' + f1(p[0]) + ' ' + f1(p[1]) + ' A' + rr + ' ' + rr + ' 0 ' + (b - a > 180 ? 1 : 0) + ' 1 ' + f1(q[0]) + ' ' + f1(q[1]); };
    for (var k = 0; k <= 50; k++) { var a = A0 + k * 270 / 50, big = k % 5 === 0, p1 = pt(r + 10, a), p2 = pt(r + (big ? 20 : 15), a); s += '<line x1="' + f1(p1[0]) + '" y1="' + f1(p1[1]) + '" x2="' + f1(p2[0]) + '" y2="' + f1(p2[1]) + '" stroke="' + (k * 2 <= pct ? 'rgba(230,201,142,.8)' : FA) + '" stroke-width="' + (big ? 1.6 : 1) + '"/>'; if (big && k % 25 === 0) { var lp = pt(r + 30, a); s += lab(lp[0], lp[1] + 3, k * 2); } }
    s += '<path d="' + arc(A0, A1, r) + '" fill="none" stroke="' + FA + '" stroke-width="6" stroke-linecap="round"/>';
    s += '<path class="ln" d="' + arc(A0, A0 + 270 * pct / 100, r) + '" pathLength="1" fill="none" stroke="' + GD + '" stroke-width="6" stroke-linecap="round" filter="url(#kg)"/>';
    var tip = pt(r, A0 + 270 * pct / 100); s += '<circle class="dt" style="animation-delay:1.5s" cx="' + f1(tip[0]) + '" cy="' + f1(tip[1]) + '" r="6" fill="' + GL2 + '" filter="url(#kg)"/>';
    return s + center(pct + '<tspan font-size="24">%</tspan>', 'ĐIỂM CAO NHẤT', 56) + '</svg>';
  }
  // 4. đường đi lên từ điểm đầu năm tới điểm gần nhất
  function vizRise(a, b){
    var s = svgOpen('<linearGradient id="kra" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#E6C98E" stop-opacity=".3"/><stop offset="1" stop-color="#E6C98E" stop-opacity="0"/></linearGradient>'), X0 = 40, X1 = 220, Y = function(v){ return 210 - v * 1.6; };
    [0, 50, 100].forEach(function(v){ s += '<line x1="30" x2="230" y1="' + Y(v) + '" y2="' + Y(v) + '" stroke="' + FA + '" stroke-dasharray="2 4"/>' + lab(24, Y(v) + 3, v, 'end'); });
    var y0 = Y(a), y1 = Y(b), d = 'M' + X0 + ' ' + f1(y0) + ' C' + (X0 + 80) + ' ' + f1(y0) + ' ' + (X1 - 80) + ' ' + f1(y1) + ' ' + X1 + ' ' + f1(y1);
    s += '<path class="dt" style="animation-delay:1.3s" d="' + d + ' L' + X1 + ' 210 L' + X0 + ' 210Z" fill="url(#kra)"/><path class="ln" d="' + d + '" pathLength="1" fill="none" stroke="' + GD + '" stroke-width="2.4" filter="url(#kg)"/>';
    s += '<circle cx="' + X0 + '" cy="' + f1(y0) + '" r="5" fill="#0A0F1E" stroke="' + GD + '" stroke-width="1.6"/><circle class="dt" style="animation-delay:1.6s" cx="' + X1 + '" cy="' + f1(y1) + '" r="6.5" fill="' + GL2 + '" filter="url(#kg)"/>';
    s += lab(X0, y0 + 22, 'Đầu năm ' + a + '%', 'start') + lab(X1, y1 - 14, 'Gần nhất ' + b + '%', 'end', GD);
    return s + '</svg>';
  }
  // 5. mạng nhện các mảng kiến thức
  function vizRadar(areas){
    var A = areas.slice(0, 6), n = A.length, s = svgOpen(); if (n < 3) return vizGauge(A[0] ? A[0].pct : 0);
    [25, 50, 75, 100].forEach(function(v){ var d = ''; for (var i = 0; i < n; i++) { var p = pt(v * .9, i * 360 / n); d += (i ? 'L' : 'M') + f1(p[0]) + ' ' + f1(p[1]); } s += '<path d="' + d + 'Z" fill="none" stroke="' + (v === 100 ? 'rgba(230,201,142,.35)' : FA) + '"/>'; });
    var d = ''; A.forEach(function(a, i){ var ang = i * 360 / n, p = pt(90, ang), q = pt(a.pct * .9, ang), lp = pt(112, ang); s += '<line x1="130" y1="130" x2="' + f1(p[0]) + '" y2="' + f1(p[1]) + '" stroke="' + FA + '"/>'; d += (i ? 'L' : 'M') + f1(q[0]) + ' ' + f1(q[1]);
      var nm = a.name.length > 16 ? a.name.slice(0, 15) + '…' : a.name; s += lab(lp[0], lp[1] + 3, nm, Math.abs(lp[0] - 130) < 10 ? 'middle' : (lp[0] > 130 ? 'start' : 'end'), i === 0 ? GD : null); });
    s += '<path class="dt" style="animation-delay:.6s" d="' + d + 'Z" fill="rgba(230,201,142,.18)" stroke="' + GD + '" stroke-width="1.8" stroke-linejoin="round" filter="url(#kg)"/>';
    A.forEach(function(a, i){ var q = pt(a.pct * .9, i * 360 / n); s += '<circle class="dt" style="animation-delay:' + (.8 + i * .1).toFixed(2) + 's" cx="' + f1(q[0]) + '" cy="' + f1(q[1]) + '" r="3.2" fill="' + GL2 + '"/>'; });
    return s + '</svg>';
  }
  // 6. buổi học có mặt theo tháng: mỗi buổi một chấm trên nan của tháng
  function vizAttend(months, total){
    var s = svgOpen() + bezel(118);
    for (var m = 0; m < 12; m++) { var a = m * 30, p0 = pt(62, a), p1 = pt(112, a); s += '<line x1="' + f1(p0[0]) + '" y1="' + f1(p0[1]) + '" x2="' + f1(p1[0]) + '" y2="' + f1(p1[1]) + '" stroke="' + FA + '"/>';
      for (var k = 0; k < Math.min(6, months[m] || 0); k++) { var q = pt(70 + k * 9, a); s += '<circle class="db" style="animation-delay:' + (.3 + m * .06 + k * .05).toFixed(2) + 's" cx="' + f1(q[0]) + '" cy="' + f1(q[1]) + '" r="3.6" fill="' + GD + '" filter="url(#kg)"/>'; }
      var lp = pt(124, a); if (m % 3 === 0) s += lab(lp[0], lp[1] + 3, 'T' + (m + 1)); }
    return s + center(total, 'BUỔI CÓ MẶT', 50) + '</svg>';
  }
  // 6b. điểm tuân thủ: mỗi bài một cung, độ đầy theo điểm (tối đa 20)
  function vizComp(c){
    var ex = c.exams || [], n = Math.max(1, ex.length), s = svgOpen() + bezel(116), gap = n > 1 ? 8 : 0;
    for (var i = 0; i < n; i++) { var e = ex[i] || { pts: 0 }, a0 = i * 360 / n + gap / 2, a1 = (i + 1) * 360 / n - gap / 2, af = a0 + (a1 - a0) * Math.min(1, e.pts / 20);
      var arc = function(r, x, y){ var p = pt(r, x), q = pt(r, y); return 'M' + f1(p[0]) + ' ' + f1(p[1]) + ' A' + r + ' ' + r + ' 0 ' + (y - x > 180 ? 1 : 0) + ' 1 ' + f1(q[0]) + ' ' + f1(q[1]); };
      s += '<path d="' + arc(98, a0, a1) + '" fill="none" stroke="' + FA + '" stroke-width="9" stroke-linecap="round"/>';
      if (e.pts > 0) s += '<path class="db" style="animation-delay:' + (.4 + i * .15).toFixed(2) + 's" d="' + arc(98, a0, af) + '" fill="none" stroke="' + (e.pts >= 20 ? GL2 : GD) + '" stroke-width="9" stroke-linecap="round"' + (e.pts >= 20 ? ' filter="url(#kg)"' : '') + '/>';
      var lp = pt(118, (a0 + a1) / 2); if (n <= 8) s += lab(lp[0], lp[1] + 3.5, e.pts, 'middle', e.pts >= 20 ? GD : null); }
    s += '<circle cx="130" cy="130" r="74" fill="none" stroke="' + FA + '" stroke-dasharray="1 4"/>';
    return s + center(c.total + '<tspan font-size="20" fill="rgba(237,230,214,.55)"> / ' + c.max + '</tspan>', 'ĐIỂM TUÂN THỦ', 46) + '</svg>';
  }
  // 7. chương trình: vòng đăng ký và vòng xác nhận
  function vizProg(reg, conf){
    var s = svgOpen() + bezel(114), seg = function(r, n, tot, col, w, dl){ var o = '', g = 6; for (var i = 0; i < tot; i++) { var a = i * 360 / tot + g / 2, b = (i + 1) * 360 / tot - g / 2, p = pt(r, a), q = pt(r, b); o += '<path class="db" style="animation-delay:' + (dl + i * .12).toFixed(2) + 's" d="M' + f1(p[0]) + ' ' + f1(p[1]) + ' A' + r + ' ' + r + ' 0 ' + (b - a > 180 ? 1 : 0) + ' 1 ' + f1(q[0]) + ' ' + f1(q[1]) + '" fill="none" stroke="' + (i < n ? col : FA) + '" stroke-width="' + w + '" stroke-linecap="round"' + (i < n && col === GD ? ' filter="url(#kg)"' : '') + '/>'; } return o; };
    s += seg(100, reg, reg, 'rgba(230,201,142,.55)', 5, .3) + seg(82, conf, reg, GD, 8, .8);
    return s + center(reg, 'CHƯƠNG TRÌNH', 52) + lab(130, 178, conf + ' có mặt / xác nhận', 'middle', GD) + '</svg>';
  }
  // 8. tự học: ba quả cầu theo số lần
  function vizSelf(se){
    var it = [[se.docs, 'học liệu', 130, 70], [se.product, 'tra cứu SP', 72, 170], [se.kai, 'hỏi KAI', 188, 170]], mx = Math.max(se.docs || 0, se.product || 0, se.kai || 0, 1), s = svgOpen();
    s += '<path d="M130 70 L72 170 L188 170Z" fill="none" stroke="' + FA + '" stroke-dasharray="2 5"/>';
    it.forEach(function(x, i){ var v = x[0] || 0, r = 16 + 30 * Math.sqrt(v / mx); s += '<g class="db" style="animation-delay:' + (.4 + i * .25) + 's"><circle cx="' + x[2] + '" cy="' + x[3] + '" r="' + f1(r + 7) + '" fill="none" stroke="rgba(230,201,142,.25)" stroke-dasharray="1 4"/><circle cx="' + x[2] + '" cy="' + x[3] + '" r="' + f1(r) + '" fill="' + (v ? 'rgba(230,201,142,.14)' : 'none') + '" stroke="' + (v ? GD : FA) + '" stroke-width="1.4"' + (v ? ' filter="url(#kg)"' : '') + '/>' +
      '<text x="' + x[2] + '" y="' + (x[3] + 7) + '" text-anchor="middle" font-family="' + SER + '" font-style="italic" font-size="' + (r > 30 ? 26 : 19) + '" fill="' + GD + '">' + v + '</text>' + lab(x[2], x[3] + r + 20, x[1]) + '</g>'; });
    return s + '</svg>';
  }
  // 9. con dấu danh hiệu: vòng mảnh, vạch chia, tên chạy theo viền, biểu tượng nét vàng
  var EMB = {
    star: '<path d="M0-22l6.5 13.5 14.8 2.1-10.7 10.4 2.5 14.7L0 11.6l-13.1 7.1 2.5-14.7L-21.3-6.4l14.8-2.1z"/>',
    rise: '<path d="M-22 14l14-14 10 10 20-20M8-10h14v14"/>',
    steady: '<path d="M0-22l17 7v11C17 7 10 17 0 21-10 17-17 7-17-4v-11z"/><path d="M-7 0l5 5 9-10"/>',
    learner: '<path d="M-24-5L0-16 24-5 0 6z"/><path d="M-14 0v11c7 6 21 6 28 0V0M24-5v13"/>',
    practice: '<path d="M-20 18h40M-12 18V4M0 18V-16M12 18V-4"/>',
    pass: '<circle r="20"/><path d="M-9 0l6 6 12-12"/>',
    start: '<path d="M-12 22v-42m0 0h24l-6 8 6 8h-24"/>'
  };
  function vizSeal(key, name, year){
    var s = svgOpen('<path id="ksr" d="M130 130 m-101 0 a101 101 0 1 1 202 0 a101 101 0 1 1 -202 0"/>');
    s += '<g class="krc-spin"><circle cx="130" cy="130" r="122" fill="none" stroke="rgba(230,201,142,.4)" stroke-dasharray="1 4"/></g>';
    s += '<circle cx="130" cy="130" r="112" fill="none" stroke="' + GD + '" stroke-width="1.2"/><circle cx="130" cy="130" r="90" fill="none" stroke="' + GD + '" stroke-width="1.2"/><circle cx="130" cy="130" r="86" fill="none" stroke="rgba(230,201,142,.35)"/>';
    for (var k = 0; k < 72; k++) { var big = k % 6 === 0, p1 = pt(86, k * 5), p2 = pt(big ? 76 : 80, k * 5); s += '<line x1="' + f1(p1[0]) + '" y1="' + f1(p1[1]) + '" x2="' + f1(p2[0]) + '" y2="' + f1(p2[1]) + '" stroke="' + (big ? GD : 'rgba(230,201,142,.4)') + '" stroke-width="' + (big ? 1.4 : .8) + '"/>'; }
    var txt = (String(name).toUpperCase() + '  ✦  HÀNH TRÌNH ' + year + '  ✦  ');
    s += '<text font-family="' + SAN + '" font-size="10.5" letter-spacing="3.2" fill="' + GD + '"><textPath href="#ksr" startOffset="0">' + esc(txt + txt) + '</textPath></text>';
    s += '<g class="dt" style="animation-delay:.6s" transform="translate(130 120) scale(1.35)" fill="none" stroke="' + GL2 + '" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" filter="url(#kg)">' + (EMB[key] || EMB.start) + '</g>';
    s += '<text x="130" y="170" text-anchor="middle" font-family="' + SER + '" font-style="italic" font-size="17" fill="' + GD + '">' + year + '</text>';
    return s + '</svg>';
  }

  /* đồng hồ 24 giờ vẽ tay: mỗi giờ một vạch, khung giờ học nhiều nhất sáng vàng */
  function dial(ck){
    var C = 130, mx = Math.max.apply(null, ck.hours) || 1, bars = '', lab = '', inWin = function(h){ return ((h - ck.from + 24) % 24) < 3; };
    for (var h = 0; h < 24; h++) { var an = (h * 15 - 90) * Math.PI / 180, v = ck.hours[h], L = 6 + 46 * v / mx, r0 = 66, on = inWin(h);
      var x1 = C + r0 * Math.cos(an), y1 = C + r0 * Math.sin(an), x2 = C + (r0 + L) * Math.cos(an), y2 = C + (r0 + L) * Math.sin(an);
      bars += '<line class="db" style="animation-delay:' + (.4 + h * .04).toFixed(2) + 's" x1="' + x1.toFixed(1) + '" y1="' + y1.toFixed(1) + '" x2="' + x2.toFixed(1) + '" y2="' + y2.toFixed(1) + '" stroke="' + (on ? '#F3E3BC' : (v ? 'rgba(230,201,142,.55)' : 'rgba(237,230,214,.16)')) + '" stroke-width="' + (on ? 7 : 5) + '" stroke-linecap="round"' + (on ? ' filter="url(#krcGlw)"' : '') + '/>'; }
    [0, 6, 12, 18].forEach(function(h){ var an = (h * 15 - 90) * Math.PI / 180; lab += '<text x="' + (C + 124 * Math.cos(an)).toFixed(1) + '" y="' + (C + 124 * Math.sin(an) + 4).toFixed(1) + '" text-anchor="middle" font-size="11" fill="rgba(237,230,214,.5)" font-family="Be Vietnam Pro,sans-serif">' + h + 'h</text>'; });
    var a0 = (ck.from * 15 - 90 - 6) * Math.PI / 180, a1 = ((ck.from + 3) * 15 - 90 - 9) * Math.PI / 180, R2 = 58;
    var arc = '<path class="da" d="M' + (C + R2 * Math.cos(a0)).toFixed(1) + ' ' + (C + R2 * Math.sin(a0)).toFixed(1) + ' A' + R2 + ' ' + R2 + ' 0 0 1 ' + (C + R2 * Math.cos(a1)).toFixed(1) + ' ' + (C + R2 * Math.sin(a1)).toFixed(1) + '" pathLength="1" fill="none" stroke="#E6C98E" stroke-width="2" stroke-linecap="round"/>';
    return '<svg class="krc-dial" viewBox="0 0 260 260" xmlns="http://www.w3.org/2000/svg"><defs><filter id="krcGlw" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>' +
      '<circle cx="130" cy="130" r="122" fill="none" stroke="rgba(230,201,142,.18)" stroke-dasharray="1 5"/>' + bars + arc + lab +
      '<text x="130" y="140" text-anchor="middle" font-family="KrcSerif,Georgia,serif" font-style="italic" font-size="42" fill="#E6C98E">' + ck.peak + 'h</text><text x="130" y="160" text-anchor="middle" font-size="9.5" letter-spacing="2" fill="rgba(237,230,214,.55)" font-family="Be Vietnam Pro,sans-serif">GIỜ CAO ĐIỂM</text></svg>';
  }
  /* toàn bộ CSS của story (A: thư mục tài nguyên, G: dải vàng, GRAIN: lớp hạt) */
  function cssText(A, G, GRAIN){ return (
      "@font-face{font-family:'KrcSerif';font-style:italic;font-weight:500;font-display:swap;src:url(" + A + "fonts/lora-vietnamese-500-italic.woff2) format('woff2');unicode-range:U+0102-0103,U+0110-0111,U+0128-0129,U+0168-0169,U+01A0-01A1,U+01AF-01B0,U+0300-0301,U+0303-0304,U+0308-0309,U+0323,U+0329,U+1EA0-1EF9,U+20AB}" +
      "@font-face{font-family:'KrcSerif';font-style:italic;font-weight:500;font-display:swap;src:url(" + A + "fonts/lora-latin-500-italic.woff2) format('woff2');unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+2074,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD}" +
      '.krc-pill{position:fixed;left:50%;bottom:max(18px,env(safe-area-inset-bottom));transform:translateX(-50%);z-index:2147483000;display:flex;align-items:center;gap:12px;padding:9px 22px 9px 9px;border:1px solid rgba(230,201,142,.55);border-radius:999px;cursor:pointer;font:500 14.5px/1.2 "Be Vietnam Pro",system-ui,sans-serif;color:#F3E3BC;background:rgba(10,15,30,.93);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);box-shadow:0 18px 40px -14px rgba(5,10,25,.7),inset 0 1px 0 rgba(255,255,255,.06);animation:krcPillIn .7s cubic-bezier(.2,.8,.2,1) both}' +
      '.krc-pill i{display:grid;place-items:center;width:34px;height:34px;border-radius:50%;background:' + G + ';color:#2A1F0B;box-shadow:0 0 0 0 rgba(230,201,142,.6);animation:krcPulse 2.4s ease-out infinite}' +
      '.krc-pill b{font-family:KrcSerif,Georgia,serif;font-style:italic;font-weight:500;font-size:16.5px;color:#E6C98E}' +
      '@keyframes krcPillIn{from{opacity:0;transform:translate(-50%,14px)}to{opacity:1;transform:translate(-50%,0)}}' +
      '@keyframes krcPulse{0%{box-shadow:0 0 0 0 rgba(230,201,142,.55)}80%,100%{box-shadow:0 0 0 12px rgba(230,201,142,0)}}' +
      '.krc-ov{position:fixed;inset:0;z-index:2147483200;display:grid;place-items:center;background:rgba(4,7,16,.9);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);animation:krcIn .4s ease;font-family:"Be Vietnam Pro",system-ui,sans-serif}' +
      '@keyframes krcIn{from{opacity:0}to{opacity:1}}' +
      '.krc-st{position:relative;width:min(420px,100vw,calc(100dvh * .5625));height:min(100dvh,calc(min(420px,100vw) / .5625));overflow:hidden;border-radius:clamp(0px,calc((100vw - 420px) * 9),26px);color:#EDE6D6;background:#0A0F1E;user-select:none;-webkit-user-select:none;box-shadow:0 50px 100px -24px rgba(0,0,0,.8),0 0 0 1px rgba(230,201,142,.16)}' +
      '.krc-glow{position:absolute;inset:-20%;transition:background 1.2s ease;pointer-events:none}' +
      '.krc-grain{position:absolute;inset:0;background-image:' + GRAIN + ';opacity:.07;mix-blend-mode:overlay;pointer-events:none}' +
      '.krc-deco,.krc-fx{position:absolute;inset:0;pointer-events:none}' +
      '.krc-path{position:absolute;inset:0;width:100%;height:100%;opacity:.55}' +
      '.krc-path path{stroke-dasharray:1;stroke-dashoffset:1;animation:krcDraw 2.6s cubic-bezier(.4,0,.2,1) .2s forwards}' +
      '@keyframes krcDraw{to{stroke-dashoffset:0}}' +
      '.krc-spark{position:absolute;animation:krcTw 3.2s ease-in-out infinite}' +
      '@keyframes krcTw{0%,100%{opacity:.15;transform:scale(.6) rotate(0)}50%{opacity:1;transform:scale(1) rotate(45deg)}}' +
      '.krc-bars{position:absolute;top:14px;left:16px;right:16px;display:flex;gap:5px;z-index:3}' +
      '.krc-bars span{flex:1;height:2px;border-radius:2px;background:rgba(237,230,214,.18);overflow:hidden}' +
      '.krc-bars b{display:block;height:100%;width:0;background:#E6C98E}' +
      '.krc-top{position:absolute;top:28px;left:18px;right:12px;display:flex;align-items:center;justify-content:space-between;z-index:4}' +
      '.krc-brand{display:flex;align-items:center;gap:9px;font-size:11px;font-weight:600;letter-spacing:.22em;text-transform:uppercase;color:rgba(237,230,214,.75)}' +
      '.krc-brand img{height:20px;opacity:.9;filter:brightness(0) invert(1) sepia(.5) saturate(1.4) hue-rotate(5deg)}' +
      '.krc-brand em{font-style:normal;color:#E6C98E}' +
      '.krc-ctl{display:flex;gap:8px}' +
      '.krc-ib{width:36px;height:36px;display:grid;place-items:center;border:1px solid rgba(237,230,214,.18);border-radius:50%;background:rgba(255,255,255,.04);color:#EDE6D6;font-size:20px;line-height:1;cursor:pointer;padding:0}' +
      '.krc-ib.on{border-color:rgba(230,201,142,.6);color:#E6C98E}' +
      '.krc-ib svg{width:17px;height:17px}' +
      '.krc-eq{display:flex;align-items:flex-end;gap:2px;height:13px}.krc-eq i{width:2px;background:currentColor;border-radius:1px;animation:krcEq 1s ease-in-out infinite}' +
      '.krc-eq i:nth-child(2){animation-delay:.2s}.krc-eq i:nth-child(3){animation-delay:.4s}.krc-eq i:nth-child(4){animation-delay:.1s}' +
      '@keyframes krcEq{0%,100%{height:3px}50%{height:13px}}' +
      '.krc-tap{position:absolute;top:72px;bottom:0;z-index:2;cursor:pointer}' +
      '.krc-tap.l{left:0;width:32%}.krc-tap.r{right:0;width:68%}' +
      '.krc-body{position:absolute;inset:76px 28px 48px;display:flex;flex-direction:column;justify-content:flex-end;z-index:1}' +
      '.krc-body>*{opacity:0;transform:translateY(16px);filter:blur(4px);animation:krcUp .9s cubic-bezier(.2,.8,.2,1) forwards}' +
      '.krc-body>*:nth-child(2){animation-delay:.15s}.krc-body>*:nth-child(3){animation-delay:.3s}.krc-body>*:nth-child(4){animation-delay:.45s}.krc-body>*:nth-child(5){animation-delay:.6s}.krc-body>*:nth-child(6){animation-delay:.75s}.krc-body>*:nth-child(7){animation-delay:.9s}' +
      '@keyframes krcUp{to{opacity:1;transform:none;filter:none}}' +
      '.krc-art{position:relative;align-self:center;width:64%;aspect-ratio:4/4.6;margin:0 auto auto;border-radius:999px 999px 20px 20px;padding:7px;border:1px solid rgba(230,201,142,.45)}' +
      '.krc-art div{width:100%;height:100%;border-radius:999px 999px 14px 14px;background-color:#E9EEF7;background-size:cover;background-position:center;filter:saturate(.88);animation:krcKB 9s ease-out both}' +
      '.krc-art.fit div{background-size:86%;background-repeat:no-repeat;background-color:#EEF2F9}' +
      '@keyframes krcKB{from{transform:scale(1.08)}to{transform:scale(1)}}' +
      '.krc-art{overflow:hidden}.krc-art:after{content:"";position:absolute;inset:7px;border-radius:999px 999px 14px 14px;background:linear-gradient(180deg,transparent 55%,rgba(10,15,30,.45));pointer-events:none}' +
      '.krc-art:before{content:"";position:absolute;left:50%;top:-1px;width:9px;height:9px;transform:translateX(-50%) rotate(45deg);background:#E6C98E;box-shadow:0 0 14px rgba(230,201,142,.8);z-index:1}' +
      '.krc-art.sm{width:50%}' +
      '.krc-hero{position:absolute;left:0;right:0;top:0;height:60%;background-size:cover;background-position:center 30%;filter:saturate(.8);-webkit-mask-image:linear-gradient(180deg,#000 30%,transparent);mask-image:linear-gradient(180deg,#000 30%,transparent);opacity:.8;animation:krcKB 12s ease-out both}' +
      '.krc-k{display:flex;align-items:center;gap:10px;font-size:10.5px;font-weight:600;letter-spacing:.26em;text-transform:uppercase;color:#E6C98E;margin:18px 0 10px}' +
      '.krc-k:before{content:"";width:22px;height:1px;background:#E6C98E}' +
      '.krc-h{font-size:24px;line-height:1.28;font-weight:600;letter-spacing:-.01em;margin:0 0 10px;color:#F6F0E2}' +
      '.krc-h i,.krc-serif{font-family:KrcSerif,Georgia,serif;font-style:italic;font-weight:500;color:#E6C98E}' +
      '.krc-p{font-size:14.5px;line-height:1.6;color:rgba(237,230,214,.72);margin:0 0 6px}' +
      '.krc-p b{color:#F6F0E2;font-weight:600}' +
      '.krc-big{font-family:KrcSerif,Georgia,serif;font-style:italic;font-weight:500;font-size:108px;line-height:.95;letter-spacing:-.02em;margin:0 0 4px;background:' + G + ';-webkit-background-clip:text;background-clip:text;color:transparent;padding-right:.1em;white-space:nowrap}' +
      '.krc-big small{font-size:.38em;margin-left:4px}' +
      '.krc-stats{display:grid;grid-template-columns:repeat(var(--n,4),1fr);margin-top:16px;border-top:1px solid rgba(230,201,142,.22)}' +
      '.krc-stats div{padding:12px 0 0;font-size:11px;line-height:1.35;color:rgba(237,230,214,.6)}' +
      '.krc-stats div+div{padding-left:10px;border-left:1px solid rgba(230,201,142,.14)}' +
      '.krc-stats b{display:block;font-size:21px;font-weight:600;color:#F6F0E2;margin-bottom:2px}' +
      '.krc-chart{width:100%;margin:6px 0 4px;overflow:visible}' +
      '.krc-chart .ln{stroke-dasharray:1;stroke-dashoffset:1;animation:krcDraw 1.8s cubic-bezier(.4,0,.2,1) .4s forwards}' +
      '.krc-chart .ar,.krc-chart .dt{opacity:0;animation:krcFade .6s ease forwards}.krc-chart .ar{animation-delay:1.4s;animation-duration:1s}' +
      '@keyframes krcFade{to{opacity:1}}' +
      '.krc-hb{margin:14px 0 0}.krc-hb div{margin:0 0 11px}' +
      '.krc-hb p{display:flex;justify-content:space-between;margin:0 0 5px;font-size:13px;color:rgba(237,230,214,.8)}.krc-hb p b{color:#F6F0E2;font-weight:600}' +
      '.krc-hb .tr{display:block;height:5px;border-radius:5px;background:rgba(237,230,214,.1);overflow:hidden}' +
      '.krc-hb .tr i{display:block;height:100%;border-radius:5px;background:' + G.replace('180deg', '90deg') + ';transform-origin:left;animation:krcBar 1.3s cubic-bezier(.2,.8,.2,1) both}' +
      '.krc-hb div:first-child .tr i{box-shadow:0 0 12px rgba(230,201,142,.6)}' +
      '@keyframes krcBar{from{transform:scaleX(0)}to{transform:none}}' +
      '.krc-tl{list-style:none;margin:14px 0 0;padding:0 0 0 18px;position:relative}' +
      '.krc-tl:before{content:"";position:absolute;left:4px;top:8px;bottom:8px;width:1px;background:linear-gradient(180deg,#E6C98E,rgba(230,201,142,.1))}' +
      '.krc-tl li{position:relative;padding:0 0 12px;font-size:14px;line-height:1.4;color:#F6F0E2}' +
      '.krc-tl li:before{content:"";position:absolute;left:-18px;top:5px;width:9px;height:9px;border-radius:50%;background:#0A0F1E;border:1px solid #E6C98E}' +
      '.krc-tl li.ok:before{background:#E6C98E;box-shadow:0 0 10px rgba(230,201,142,.7)}' +
      '.krc-tl small{display:block;font-size:11px;letter-spacing:.12em;color:rgba(230,201,142,.85);margin-bottom:2px}' +
      '.krc-tl small em{font-style:normal;color:rgba(237,230,214,.55);letter-spacing:.04em;margin-left:6px}' +
      '.krc-medal{align-self:center;width:226px;height:226px;margin:0 auto auto}' +
      '.krc-medal .lf{opacity:0;transform-box:fill-box;transform-origin:center;animation:krcLeaf .5s cubic-bezier(.2,.8,.2,1) forwards}' +
      '@keyframes krcLeaf{from{opacity:0;transform:scale(.2)}to{opacity:1;transform:none}}' +
      '.krc-medal .md{transform-box:fill-box;transform-origin:center;animation:krcSpin 1.1s cubic-bezier(.2,.8,.2,1) both}' +
      '.krc-medal .sh{animation:krcSh 3.5s ease-in-out 1.4s infinite}' +
      '@keyframes krcSh{0%,60%,100%{transform:translateX(-120px)}30%{transform:translateX(120px)}}' +
      '@keyframes krcSpin{from{opacity:0;transform:scale(.5) rotate(-30deg)}to{opacity:1;transform:none}}' +
      '.krc-btns{display:flex;gap:10px;margin-top:20px;position:relative;z-index:4}' +
      '.krc-btn{flex:1;padding:13px 10px;border-radius:999px;font:600 14px "Be Vietnam Pro",system-ui,sans-serif;letter-spacing:.02em;cursor:pointer;border:0;background:' + G + ';color:#2A1F0B}' +
      '.krc-btn.o{background:transparent;color:#E6C98E;border:1px solid rgba(230,201,142,.5)}' +
      '.krc-wm{position:absolute!important;left:0;top:-14px;white-space:nowrap;width:max-content;pointer-events:none;font-family:KrcSerif,Georgia,serif;font-style:italic;font-size:164px;line-height:1;color:rgba(230,201,142,.05);-webkit-text-stroke:1.4px rgba(230,201,142,.55);animation-duration:1.2s!important}' +
      '.krc-wm span{display:inline-block;animation:krcYear 4.6s cubic-bezier(.45,0,.55,1) calc(1.6s + var(--i) * .9s) both}' +
      '.krc-wm2{top:60px!important;color:transparent;-webkit-text-stroke:1.4px rgba(230,201,142,.2)}.krc-wm2 span{animation:krcYearIn 4.2s cubic-bezier(.3,.7,.3,1) calc(.5s + var(--i) * .45s) both}' +
      '@keyframes krcYearIn{0%{opacity:0;filter:blur(10px);transform:translateY(22px) scale(.95);color:transparent;-webkit-text-stroke-color:rgba(230,201,142,.15)}45%{opacity:1;filter:none;transform:none;color:transparent;-webkit-text-stroke-color:rgba(230,201,142,.7)}100%{opacity:1;filter:drop-shadow(0 0 14px rgba(230,201,142,.35));transform:none;color:rgba(230,201,142,.22);-webkit-text-stroke-color:rgba(243,227,188,.95)}}' +
      '@keyframes krcYear{0%{opacity:1;filter:blur(0);transform:none}40%{opacity:.7;filter:blur(1.5px)}100%{opacity:0;filter:blur(10px);transform:translateY(-26px) scale(1.06)}}' +
      '.krc-q{font-family:KrcSerif,Georgia,serif;font-style:italic;font-weight:500;font-size:21px;line-height:1.45;color:#F6F0E2;margin:0 0 12px}' +
      '.krc-qh{font-family:KrcSerif,Georgia,serif;font-style:italic;font-weight:500;font-size:38px;line-height:1.18;margin:0 0 22px;background:' + G + ';-webkit-background-clip:text;background-clip:text;color:transparent;padding-bottom:4px}' +
      '.krc-body.last{z-index:3}' +
      /* màn Vinh danh */
      '.krc-body.honor{justify-content:center;align-items:center;text-align:center}' +
      '.krc-body.honor:before{content:"";position:absolute;left:50%;top:-80px;width:360px;height:520px;transform:translateX(-50%);background:radial-gradient(50% 60% at 50% 0,rgba(243,227,188,.22),transparent 70%);pointer-events:none;animation:krcFade 1.6s ease both}' +
      '.krc-hon{position:relative;width:250px;height:250px;margin:0 auto 6px;animation-name:krcHon!important;animation-duration:1.4s!important}' +
      '@keyframes krcHon{0%{opacity:0;transform:scale(.6) rotate(-12deg);filter:blur(6px)}70%{opacity:1;transform:scale(1.04);filter:none}100%{opacity:1;transform:none;filter:none}}' +
      '.krc-hon:before{content:"";position:absolute;inset:-70px;border-radius:50%;background:repeating-conic-gradient(from 0deg,rgba(243,227,188,.16) 0deg 2deg,transparent 2deg 15deg);-webkit-mask:radial-gradient(closest-side,#000 30%,transparent 100%);mask:radial-gradient(closest-side,#000 30%,transparent 100%);animation:krcRot 50s linear infinite}' +
      '.krc-hon .krc-viz{position:relative;width:250px;height:250px;margin:0}' +
      '.krc-body.honor .krc-k{justify-content:center;margin:8px 0 6px}.krc-body.honor .krc-k:after{content:"";width:22px;height:1px;background:#E6C98E}' +
      '.krc-ht{margin:0;font-family:KrcSerif,Georgia,serif;font-style:italic;font-weight:500;font-size:40px;line-height:1.1;background:linear-gradient(100deg,#B88E4A 0%,#E6C98E 30%,#FFF6DC 45%,#E6C98E 60%,#B88E4A 100%);background-size:250% 100%;-webkit-background-clip:text;background-clip:text;color:transparent;animation:krcUp .9s cubic-bezier(.2,.8,.2,1) .5s forwards,krcShine 4s ease-in-out 1.6s infinite!important}' +
      '.krc-ht span{display:block;font-size:20px;letter-spacing:.5em;margin:6px 0 0 .5em;font-style:normal;font-family:"Be Vietnam Pro",sans-serif;font-weight:600}' +
      '@keyframes krcShine{0%{background-position:100% 0}50%,100%{background-position:0 0}}' +
      '.krc-orn{display:flex;align-items:center;justify-content:center;gap:10px;margin:14px 0 12px}.krc-orn i{width:56px;height:1px;background:linear-gradient(90deg,transparent,#E6C98E)}.krc-orn i:last-child{transform:scaleX(-1)}.krc-orn b{width:7px;height:7px;transform:rotate(45deg);background:#E6C98E;box-shadow:0 0 10px rgba(230,201,142,.8)}' +
      '.krc-l3{margin:0 0 3px;font-size:15px;line-height:1.5;color:#F6F0E2}' +
      '.krc-body.honor>.krc-l3:nth-of-type(1){animation-delay:1s}.krc-body.honor>.krc-l3:nth-of-type(2){animation-delay:1.35s}.krc-body.honor>.krc-l3:nth-of-type(3){animation-delay:1.7s}' +
      '.krc-why{margin-top:14px;padding:8px 14px;border:1px solid rgba(230,201,142,.4);border-radius:999px;font-size:12px;line-height:1.4;color:rgba(237,230,214,.75);background:rgba(230,201,142,.06);animation-delay:2.1s!important}' +
      '.krc-dial,.krc-viz{align-self:center;width:240px;height:240px;margin:26px auto auto;overflow:visible;flex:none}' +
      '.krc-viz .db{opacity:0;animation:krcFade .5s ease forwards}.krc-viz .dt{opacity:0;animation:krcFade .6s ease forwards}' +
      '.krc-viz .ln{stroke-dasharray:1;stroke-dashoffset:1;animation:krcDraw 1.6s cubic-bezier(.4,0,.2,1) .4s forwards}' +
      '.krc-spin{transform-origin:130px 130px;animation:krcRot 40s linear infinite}@keyframes krcRot{to{transform:rotate(360deg)}}' +
      '.krc-dial .db{opacity:0;transform-box:fill-box;transform-origin:center;animation:krcFade .5s ease forwards}' +
      '.krc-dial .da{stroke-dasharray:1;stroke-dashoffset:1;animation:krcDraw 1.2s ease 1.6s forwards}' +
      '.krc-share{width:100%;margin-top:18px;position:relative;z-index:4;flex:none}' +
      '.krc-vp{position:absolute;inset:0;z-index:10;display:grid;place-items:center;padding:24px;background:rgba(6,9,20,.92);-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px);animation:krcIn .3s ease}' +
      '.krc-vbox{width:100%}.krc-vbox .krc-k{margin-top:0}' +
      '.krc-prog{height:4px;border-radius:4px;background:rgba(237,230,214,.12);overflow:hidden;margin:18px 0 8px}.krc-prog i{display:block;height:100%;width:0;background:' + G.replace('180deg', '90deg') + ';transition:width .25s linear}' +
      '.krc-vid{display:block;width:62%;margin:6px auto 4px;border-radius:14px;border:1px solid rgba(230,201,142,.4);background:#000;aspect-ratio:9/16}' +
      '.krc-lk{background:none;border:0;color:rgba(237,230,214,.6);font:500 13px "Be Vietnam Pro",sans-serif;cursor:pointer;text-decoration:underline}' +
      '.krc-foot{position:absolute;bottom:16px;left:28px;right:28px;display:flex;justify-content:space-between;font-size:10.5px;letter-spacing:.18em;color:rgba(237,230,214,.42);z-index:1}' +
      '.krc-snd{position:absolute;left:50%;top:72px;white-space:nowrap;transform:translateX(-50%);z-index:5;display:flex;align-items:center;gap:8px;padding:8px 14px;border-radius:999px;border:1px solid rgba(230,201,142,.4);background:rgba(10,15,30,.7);color:#E6C98E;font:500 12px "Be Vietnam Pro",sans-serif;letter-spacing:.06em;cursor:pointer;animation:krcFade .6s ease 1.5s both}' +
      '@media (prefers-reduced-motion:reduce){.krc-body>*,.krc-path path,.krc-chart *,.krc-medal *,.krc-pill,.krc-pill i,.krc-spark,.krc-art div,.krc-hero,.krc-hb i{animation:none!important;opacity:1!important;transform:none!important;filter:none!important;stroke-dashoffset:0!important}}'
    ); }
  window.RecapArt = { cssText: cssText, vizComp: vizComp, pt: pt, f1: f1, svgOpen: svgOpen, bezel: bezel, center: center, lab: lab, vizYear: vizYear, vizRose: vizRose, vizTests: vizTests, vizGauge: vizGauge, vizRise: vizRise, vizRadar: vizRadar, vizAttend: vizAttend, vizProg: vizProg, vizSelf: vizSelf, vizSeal: vizSeal, dial: dial };
})();
