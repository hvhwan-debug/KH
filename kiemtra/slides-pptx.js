// Xuất bài giảng sang PowerPoint (.pptx) ngay trong trình duyệt, bằng PptxGenJS (kiemtra/vendor/export/pptx-make.js).
// Dựng bằng hình khối và chữ gốc của PowerPoint nên người dùng chỉnh sửa tiếp được. window.KHPptx(deck, examUrl)
(function(){
  var NAVY = '0A2A6B', BLUE = '0A64D8', SKY = '36B4FF', INK = '24385F', MUTE = '5B6F8F', PALE = 'EEF6FF', LINE = 'CFE1FA', YEL = 'FFC928', CREAM = 'FFF7DC', CREAMLN = 'F6DF9A', BROWN = '5A4300', DARK = '0A3F9E';
  var FONT = 'Calibri', W = 13.333, H = 7.5, ROM = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
  function clean(t){ return String(t == null ? '' : t).replace(/\*\*/g, ''); }
  function runs(t, base, hi){ // **cụm nhấn** -> chữ màu nhấn
    var out = [], parts = String(t == null ? '' : t).split(/\*\*/);
    parts.forEach(function(p, i){ if (!p) return; var o = Object.assign({}, base); if (i % 2) { o.color = hi || BLUE; o.bold = true; } out.push({ text: p, options: o }); });
    return out.length ? out : [{ text: '', options: base }];
  }
  function loadLib(){
    return new Promise(function(res, rej){
      if (window.PptxGenJS) return res(window.PptxGenJS);
      var sc = document.createElement('script'); sc.src = '/kiemtra/vendor/export/pptx-make.js';
      sc.onload = function(){ res(window.PptxGenJS); }; sc.onerror = function(){ rej(new Error('Không nạp được thư viện PowerPoint.')); };
      document.head.appendChild(sc);
    });
  }
  function toData(url){ // ảnh -> PNG data URL kèm tỉ lệ (webp/png đều dùng được trong PowerPoint)
    return new Promise(function(res){
      var im = new Image(); im.onload = function(){ try { var c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; c.getContext('2d').drawImage(im, 0, 0); res({ data: c.toDataURL('image/png'), r: im.naturalWidth / im.naturalHeight }); } catch (e) { res(null); } };
      im.onerror = function(){ res(null); }; im.src = url;
    });
  }
  function qrData(url){
    return new Promise(function(res){
      function go(){ try { var q = window.qrcode(0, 'M'); q.addData(url); q.make(); res(q.createDataURL(10, 2)); } catch (e) { res(''); } }
      if (window.qrcode) return go();
      var sc = document.createElement('script'); sc.src = '/kiemtra/vendor/export/qr-make.js'; sc.onload = go; sc.onerror = function(){ res(''); }; document.head.appendChild(sc);
    });
  }
  function lecturerNotes(s){
    var nt = s.notes || '';
    if (s.type === 'arg' || s.type === 'section') {
      var ex = (s.sub ? 'Luận điểm: ' + s.sub + '. ' : '') + (s.args || []).map(function(a, q){ return 'Luận cứ ' + 'abcdefgh'.charAt(q + (s.off || 0)) + ': ' + a.t + (a.e ? ' Dẫn chứng: ' + a.e : ''); }).join(' | ');
      if (ex && nt.indexOf('Luận điểm') < 0) nt = (nt ? nt + ' — ' : '') + ex;
    }
    return nt;
  }
  function circle(sl, x, y, d, fill, txt, size){
    sl.addShape('ellipse', { x: x, y: y, w: d, h: d, fill: { color: fill }, line: { color: fill, width: 0 } });
    if (txt != null) sl.addText(String(txt), { x: x, y: y, w: d, h: d, align: 'center', valign: 'middle', fontFace: FONT, fontSize: size || 16, bold: true, color: 'FFFFFF', margin: 0 });
  }
  function darkBg(sl, pptx){
    sl.background = { color: '0A55C8' };
    sl.addShape('ellipse', { x: 8.7, y: 3.6, w: 7, h: 7, fill: { color: 'FFFFFF', transparency: 92 }, line: { color: 'FFFFFF', width: 0, transparency: 100 } });
    sl.addShape('ellipse', { x: -2, y: -2.6, w: 5.6, h: 5.6, fill: { color: 'FFFFFF', transparency: 94 }, line: { color: 'FFFFFF', width: 0, transparency: 100 } });
  }
  function title(sl, t, y, color, size){
    sl.addText(runs(t, { fontFace: FONT, fontSize: size || 30, bold: true, color: color || NAVY }, color ? YEL : BLUE), { x: 1.08, y: y == null ? 0.55 : y, w: W - 1.88, h: 1, valign: 'middle', margin: 0 });
    var ty = y == null ? 0.55 : y; sl.addShape('roundRect', { x: 0.8, y: ty + 0.2, w: 0.09, h: 0.6, rectRadius: 0.04, fill: { color: BLUE }, line: { color: BLUE, width: 0 } });
  }
  function foot(sl, k, n, light){
    sl.addText((k + 1) + ' / ' + n, { x: W - 1.7, y: H - 0.55, w: 1.1, h: 0.3, align: 'right', fontFace: FONT, fontSize: 11, color: light ? 'CFE4FF' : '8FA3C4', margin: 0 });
  }
  function bar(sl){}
  function barH(sl){ sl.addShape('rect', { x: 0.8, y: 0.42, w: 0.9, h: 0.07, fill: { color: BLUE }, line: { color: BLUE, width: 0 } }); }

  function build(pptx, deck, logo, qr, examUrl, duo, phGoal, phAgenda, arts){
    var sec = 0, sub = 0, n = deck.slides.length;
    deck.slides.forEach(function(s, k){
      var sl = pptx.addSlide(), b = s.bullets || [];
      if (s.type === 'title') {
        darkBg(sl);
        sl.addText('ĐÀO TẠO NỘI BỘ', { x: 0.8, y: 2.1, w: 6, h: 0.35, fontFace: FONT, fontSize: 13, bold: true, color: YEL, charSpacing: 4, margin: 0 });
        sl.addText(runs(s.title, { fontFace: FONT, fontSize: 42, bold: true, color: 'FFFFFF' }, YEL), { x: 0.8, y: 2.5, w: 10.5, h: 2.2, valign: 'top', margin: 0 });
        if (duo) sl.addImage({ data: duo.data, x: W - 4.2 * duo.r, y: H - 4.2, w: 4.2 * duo.r, h: 4.2 });
        if (s.sub || deck.subtitle) sl.addText(s.sub || deck.subtitle, { x: 0.8, y: 4.9, w: 9, h: 0.9, valign: 'top', fontFace: FONT, fontSize: 20, color: 'CFE4FF', margin: 0 });
      } else if (s.type === 'section') {
        sec++; darkBg(sl);
        var pa = arts && arts[s.icon];
        if (pa) { sl.addImage({ data: pa.data, x: 5.2, y: 0, w: W - 5.2, h: H, sizing: { type: 'cover', w: W - 5.2, h: H } }); sl.addShape('rect', { x: 0, y: 0, w: W, h: H, fill: { color: '06357F', transparency: 38 }, line: { color: '06357F', width: 0, transparency: 100 } }); sl.addShape('rect', { x: 0, y: 0, w: 7.4, h: H, fill: { color: '04215A', transparency: 12 }, line: { color: '04215A', width: 0, transparency: 100 } }); sl.addShape('rect', { x: 7.4, y: 0, w: 1.6, h: H, fill: { color: '04215A', transparency: 55 }, line: { color: '04215A', width: 0, transparency: 100 } }); sl.addShape('roundRect', { x: 0.8, y: H - 0.85, w: 1.5, h: 0.08, rectRadius: 0.04, fill: { color: YEL }, line: { color: YEL, width: 0 } }); }
        sl.addText('PHẦN ' + (ROM[sec - 1] || sec), { x: 0.8, y: 2.0, w: 6, h: 0.4, fontFace: FONT, fontSize: 14, bold: true, color: YEL, charSpacing: 4, margin: 0 });
        sl.addText(runs(s.title, { fontFace: FONT, fontSize: 40, bold: true, color: 'FFFFFF' }, YEL), { x: 0.8, y: 2.5, w: 11, h: 1.8, valign: 'top', margin: 0 });
        if (s.sub) { sl.addShape('roundRect', { x: 0.8, y: 4.6, w: 8.6, h: 1.0, rectRadius: 0.12, fill: { color: 'FFFFFF', transparency: 85 }, line: { color: 'FFFFFF', width: 0.75, transparency: 60 } }); sl.addText(s.sub, { x: 1.05, y: 4.6, w: 8.1, h: 1.0, valign: 'middle', fontFace: FONT, fontSize: 18, bold: true, color: 'FFFFFF', margin: 0 }); }
      } else if (s.type === 'thanks') {
        darkBg(sl);
        sl.addShape('rect', { x: W / 2 - 0.6, y: 2.45, w: 1.2, h: 0.08, fill: { color: YEL }, line: { color: YEL, width: 0 } });
        sl.addText(runs(s.title || 'Trân trọng **cảm ơn**', { fontFace: FONT, fontSize: 54, bold: true, color: 'FFFFFF' }, YEL), { x: 0.8, y: 2.7, w: W - 1.6, h: 1.4, align: 'center', valign: 'middle', margin: 0 });
        if (s.sub) sl.addText(s.sub, { x: 0.8, y: 4.3, w: W - 1.6, h: 0.7, align: 'center', fontFace: FONT, fontSize: 20, color: 'CFE4FF', margin: 0 });
      } else if (s.type === 'end') {
        darkBg(sl); if (duo) sl.addImage({ data: duo.data, x: W - 3.4 * duo.r, y: H - 3.4, w: 3.4 * duo.r, h: 3.4 });
        sl.addText('HÀNH ĐỘNG TIẾP THEO', { x: 0.8, y: 1.0, w: 7, h: 0.35, fontFace: FONT, fontSize: 13, bold: true, color: YEL, charSpacing: 4, margin: 0 });
        sl.addText(runs(s.title, { fontFace: FONT, fontSize: 36, bold: true, color: 'FFFFFF' }, YEL), { x: 0.8, y: 1.4, w: 11, h: 1.2, valign: 'middle', margin: 0 });
        b.slice(0, 5).forEach(function(t, q){ circle(sl, 0.8, 2.95 + q * 0.78, 0.18, YEL); sl.addText(clean(t), { x: 1.2, y: 2.78 + q * 0.78, w: 10.8, h: 0.52, valign: 'middle', fontFace: FONT, fontSize: 20, color: 'FFFFFF', margin: 0 }); });
      } else if (s.type === 'qr') {
        barH(sl); sl.addText('KIỂM TRA SAU ĐÀO TẠO', { x: 0.8, y: 0.75, w: 6, h: 0.3, fontFace: FONT, fontSize: 12, bold: true, color: BLUE, charSpacing: 4, margin: 0 });
        sl.addText(runs(s.title, { fontFace: FONT, fontSize: 34, bold: true, color: NAVY }), { x: 0.8, y: 1.1, w: 6.9, h: 1.6, valign: 'top', margin: 0 });
        if (s.sub) sl.addText(s.sub, { x: 0.8, y: 2.8, w: 6.7, h: 0.9, valign: 'top', fontFace: FONT, fontSize: 18, color: MUTE, margin: 0 });
        ['Mở camera điện thoại', 'Quét mã bên cạnh', 'Nhập mã nhân viên và làm bài'].forEach(function(t, q){ circle(sl, 0.8, 4.1 + q * 0.8, 0.5, BLUE, q + 1, 16); sl.addText(t, { x: 1.5, y: 4.1 + q * 0.8, w: 6, h: 0.5, valign: 'middle', fontFace: FONT, fontSize: 19, bold: true, color: INK, margin: 0 }); });
        sl.addShape('roundRect', { x: 8.35, y: 1.45, w: 4.2, h: 4.9, rectRadius: 0.2, fill: { color: 'FFFFFF' }, line: { color: LINE, width: 2 }, shadow: { type: 'outer', color: '0A3A8C', opacity: 0.18, blur: 12, offset: 3, angle: 90 } });
        if (qr) sl.addImage({ data: qr, x: 8.7, y: 1.8, w: 3.5, h: 3.5 });
        sl.addText(examUrl || '', { x: 8.5, y: 5.45, w: 3.9, h: 0.7, align: 'center', valign: 'top', fontFace: FONT, fontSize: 10, color: MUTE, margin: 0 });
      } else if (s.type === 'goal' || s.type === 'agenda') {
        bar(sl); title(sl, s.title || (s.type === 'goal' ? 'Mục tiêu bài học' : 'Nội dung chính'));
        var ph = s.type === 'goal' ? phGoal : phAgenda, rw = ph ? W - 1.6 - 4.0 : W - 1.6;
        if (ph) sl.addImage({ data: ph.data, x: W - 0.8 - 3.6, y: 1.85, w: 3.6, h: 4.7, sizing: { type: 'cover', w: 3.6, h: 4.7 } });
        var m = Math.min(b.length, 6), gap = Math.min(0.95, 4.9 / Math.max(m, 1));
        b.slice(0, 6).forEach(function(t, q){
          var y = 1.85 + q * gap; sl.addShape('roundRect', { x: 0.8, y: y, w: rw, h: gap - 0.14, rectRadius: 0.1, fill: { color: PALE }, line: { color: LINE, width: 0.75 } });
          circle(sl, 1.0, y + (gap - 0.14 - 0.5) / 2, 0.5, BLUE, s.type === 'agenda' ? (ROM[q] || q + 1) : q + 1, 15);
          sl.addText(clean(t), { x: 1.75, y: y, w: rw - 1.6, h: gap - 0.14, valign: 'middle', fontFace: FONT, fontSize: 19, bold: true, color: NAVY, margin: 0 });
        });
        if (s.type === 'agenda' && s.sub) sl.addText(s.sub, { x: 0.8, y: H - 0.65, w: 6, h: 0.3, fontFace: FONT, fontSize: 12, color: MUTE, margin: 0 });
      } else if (s.type === 'arg') {
        if (!s.off) sub++; bar(sl);
        sl.addText([{ text: sub + '. ', options: { color: BLUE, bold: true, fontFace: FONT, fontSize: 30 } }].concat(runs(String(s.title || '').replace(/^\s*(\*\*)?\d+[.)]\s*/, '$1'), { fontFace: FONT, fontSize: 30, bold: true, color: NAVY })), { x: 0.8, y: 0.55, w: W - 1.6, h: 0.9, valign: 'middle', margin: 0 });
        var y0 = 1.6;
        if (s.sub) { sl.addShape('roundRect', { x: 0.8, y: y0, w: W - 1.6, h: 0.75, rectRadius: 0.1, fill: { color: CREAM }, line: { color: CREAMLN, width: 0.75 } }); sl.addText(s.sub, { x: 1.05, y: y0, w: W - 2.1, h: 0.75, valign: 'middle', fontFace: FONT, fontSize: 18, bold: true, color: BROWN, margin: 0 }); y0 += 0.95; }
        var A = (s.args || []).slice(0, 5), room = H - y0 - 0.7, ah = Math.min(1.5, (room - 0.12 * (A.length - 1)) / Math.max(A.length, 1)), big = A.length <= 2;
        A.forEach(function(a, q){
          var y = y0 + q * (ah + 0.12); sl.addShape('roundRect', { x: 0.8, y: y, w: W - 1.6, h: ah, rectRadius: 0.1, fill: { color: 'FFFFFF' }, line: { color: LINE, width: 0.75 } });
          sl.addShape('rect', { x: 0.8, y: y + 0.1, w: 0.07, h: ah - 0.2, fill: { color: BLUE }, line: { color: BLUE, width: 0 } }); circle(sl, 1.0, y + 0.18, 0.46, BLUE, 'abcdefgh'.charAt(q + (s.off || 0)), 15);
          var txt = [{ text: clean(a.t), options: { fontFace: FONT, fontSize: big ? 21 : 17, bold: true, color: NAVY, breakLine: !!a.e } }];
          if (a.e) txt.push({ text: String(a.e).replace(/^\s*Ví dụ (?:minh hoạ|minh họa|thực tế)\s*:\s*/i, ''), options: { fontFace: FONT, fontSize: big ? 17 : 14, color: '3B4F73' } });
          sl.addText(txt, { x: 1.7, y: y, w: W - 3.2, h: ah, valign: 'middle', margin: 0 });
        });
      } else if (s.type === 'table' && s.table && s.table.head.length) {
        bar(sl); title(sl, s.title, 0.55, NAVY, 28);
        var rows = [s.table.head.map(function(h){ return { text: clean(h), options: { bold: true, color: 'FFFFFF', fill: { color: BLUE }, fontFace: FONT, fontSize: 15, align: 'center', valign: 'middle' } }; })];
        s.table.rows.forEach(function(r, ri){ rows.push(r.map(function(c, ci){ return { text: clean(c), options: { fontFace: FONT, fontSize: 14, bold: ci === 0, color: ci === 0 ? NAVY : INK, fill: { color: ri % 2 ? PALE : 'FFFFFF' }, valign: 'middle' } }; })); });
        sl.addTable(rows, { x: 0.8, y: 1.75, w: W - 1.6, border: { type: 'solid', color: LINE, pt: 0.75 }, margin: [0.08, 0.12, 0.08, 0.12] });
      } else if (s.type === 'steps') {
        bar(sl); title(sl, s.title); var m2 = Math.min(b.length, 5), cw = (W - 1.6 - 0.2 * (m2 - 1)) / Math.max(m2, 1);
        b.slice(0, 5).forEach(function(t, q){ var x = 0.8 + q * (cw + 0.2); sl.addShape('roundRect', { x: x, y: 2.0, w: cw, h: 3.6, rectRadius: 0.12, fill: { color: PALE }, line: { color: LINE, width: 0.75 } }); circle(sl, x + 0.25, 2.25, 0.6, q === m2 - 1 && m2 > 2 ? 'FF9F1C' : ['4AA4FF', '2B8CF0', '0A67E0', '0653B8'][Math.min(q, 3)], q + 1, 20); if (q === m2 - 1 && m2 > 2) sl.addShape('rect', { x: x + 0.12, y: 5.5, w: cw - 0.24, h: 0.07, fill: { color: YEL }, line: { color: YEL, width: 0 } }); sl.addText(clean(t), { x: x + 0.2, y: 3.1, w: cw - 0.4, h: 2.3, valign: 'top', fontFace: FONT, fontSize: 17, bold: true, color: NAVY, margin: 0 }); });
      } else if (s.type === 'compare' && s.cols && s.cols.length) {
        bar(sl); title(sl, s.title); var cw2 = (W - 1.6 - 0.3) / 2;
        s.cols.slice(0, 2).forEach(function(c, q){ var two = s.cols.length === 2, ok = !two || q === 0, x = 0.8 + q * (cw2 + 0.3), col = ok ? '12A05A' : 'E5532A', tint = ok ? 'EEFAF3' : 'FFF4F0', mk = ok ? '✓' : '✕'; sl.addShape('roundRect', { x: x, y: 1.9, w: cw2, h: 4.4, rectRadius: 0.14, fill: { color: tint }, line: { color: col, width: 1 }, shadow: { type: 'outer', color: '0A3A8C', opacity: 0.12, blur: 10, offset: 3, angle: 90 } }); sl.addShape('rect', { x: x + 0.14, y: 1.9, w: cw2 - 0.28, h: 0.09, fill: { color: col }, line: { color: col, width: 0 } }); circle(sl, x + 0.3, 2.2, 0.62, col, mk, 20); sl.addText(clean(c.h), { x: x + 1.1, y: 2.2, w: cw2 - 1.4, h: 0.62, valign: 'middle', fontFace: FONT, fontSize: 22, bold: true, color: col, margin: 0 }); c.items.slice(0, 5).forEach(function(t, qi){ var yy = 3.15 + qi * 0.62; circle(sl, x + 0.35, yy + 0.08, 0.34, col, mk, 11); sl.addText(clean(t), { x: x + 0.85, y: yy, w: cw2 - 1.15, h: 0.5, valign: 'middle', fontFace: FONT, fontSize: 17, color: INK, margin: 0 }); }); });
        if (s.cols.length === 2) circle(sl, W / 2 - 0.35, 3.9, 0.7, NAVY, 'VS', 14);
      } else if (s.type === 'grid') {
        bar(sl); title(sl, s.title); var g = b.slice(0, 6), cols = g.length > 4 ? 3 : 2, cw3 = (W - 1.6 - 0.25 * (cols - 1)) / cols, rh = g.length > 3 ? 2.1 : 3.8;
        g.forEach(function(t, q){ var x = 0.8 + (q % cols) * (cw3 + 0.25), y = 1.9 + Math.floor(q / cols) * (rh + 0.25), p = clean(t).split(/:\s+/), hd = p.length > 1 ? p[0] : '', bd = p.length > 1 ? p.slice(1).join(': ') : clean(t); sl.addShape('roundRect', { x: x, y: y, w: cw3, h: rh, rectRadius: 0.12, fill: { color: PALE }, line: { color: LINE, width: 0.75 } }); sl.addText('0' + (q + 1), { x: x + 0.25, y: y + 0.12, w: 1, h: 0.4, fontFace: FONT, fontSize: 16, bold: true, color: BLUE, margin: 0 }); var tx = []; if (hd) tx.push({ text: hd, options: { bold: true, fontSize: 18, color: NAVY, fontFace: FONT, breakLine: true } }); tx.push({ text: bd, options: { fontSize: 15, color: INK, fontFace: FONT } }); sl.addText(tx, { x: x + 0.25, y: y + 0.55, w: cw3 - 0.5, h: rh - 0.7, valign: 'top', margin: 0 }); });
      } else if (s.type === 'stat') {
        barH(sl); sl.addText(clean(s.title), { x: 0.8, y: 1.8, w: W - 1.6, h: 2.2, align: 'center', valign: 'middle', fontFace: FONT, fontSize: 80, bold: true, color: BLUE, margin: 0 }); if (s.sub) sl.addText(s.sub, { x: 1.5, y: 4.2, w: W - 3, h: 1.2, align: 'center', valign: 'top', fontFace: FONT, fontSize: 22, color: INK, margin: 0 });
      } else if (s.type === 'quote') {
        darkBg(sl); sl.addText('“', { x: 0.8, y: 0.9, w: 2, h: 1.6, fontFace: 'Georgia', fontSize: 120, bold: true, color: YEL, margin: 0 }); sl.addText(runs(s.title, { fontFace: FONT, fontSize: 34, bold: true, color: 'FFFFFF' }, YEL), { x: 1.2, y: 2.3, w: W - 2.4, h: 3, valign: 'top', margin: 0 }); if (s.sub) sl.addText(s.sub, { x: 1.2, y: 5.5, w: W - 2.4, h: 0.8, fontFace: FONT, fontSize: 18, color: 'CFE4FF', margin: 0 });
      } else if (s.type === 'poll') {
        barH(sl); sl.addText('TƯƠNG TÁC', { x: 0.8, y: 0.75, w: 6, h: 0.3, fontFace: FONT, fontSize: 12, bold: true, color: BLUE, charSpacing: 4, margin: 0 });
        sl.addText(runs(s.title, { fontFace: FONT, fontSize: 30, bold: true, color: NAVY }), { x: 0.8, y: 1.1, w: W - 1.6, h: 1.5, valign: 'top', margin: 0 });
        b.slice(0, 4).forEach(function(t, q){ var y = 2.9 + q * 0.95; sl.addShape('roundRect', { x: 0.8, y: y, w: 8.6, h: 0.8, rectRadius: 0.4, fill: { color: PALE }, line: { color: LINE, width: 1 } }); circle(sl, 0.95, y + 0.12, 0.56, BLUE, 'ABCD'.charAt(q), 16); sl.addText(clean(t), { x: 1.7, y: y, w: 7.5, h: 0.8, valign: 'middle', fontFace: FONT, fontSize: 19, bold: true, color: NAVY, margin: 0 }); });
      } else if (['cards', 'columns', 'branch', 'matrix'].indexOf(s.type) >= 0 && (s.cols || []).filter(function(c){ return c && (c.h || (c.items || []).length); }).length >= 2) {
        bar(sl); title(sl, s.title);
        var PC = ['0872E8', 'FF8A3D', '12A874', '7A5AF8', 'E5532A', '0AA3C2'], CL = (s.type === 'matrix' ? s.cols : s.cols.filter(function(c){ return c && (c.h || (c.items || []).length); })).slice(0, s.type === 'matrix' ? 4 : s.type === 'columns' ? 4 : s.type === 'branch' ? 5 : 6), cn = CL.length, y0 = 1.8, ah = H - y0 - 0.75;
        var items = function(c, x, y, w, h, col, fs){ if (!(c.items || []).length) return; sl.addText(c.items.map(function(t){ return { text: clean(t), options: { bullet: { code: '25CF', color: col }, breakLine: true, fontFace: FONT, fontSize: fs, color: INK, paraSpaceAfter: 5 } }; }), { x: x, y: y, w: w, h: h, valign: 'top', margin: 0 }); };
        if (s.type === 'cards') {
          var per = (cn === 2 || cn === 4) ? 2 : 3, rows = Math.ceil(cn / per), gw = (W - 1.6 - 0.25 * (per - 1)) / per, gh = (ah - 0.25 * (rows - 1)) / rows;
          CL.forEach(function(c, q){ var x = 0.8 + (q % per) * (gw + 0.25), y = y0 + Math.floor(q / per) * (gh + 0.25), col = PC[q % 6]; sl.addShape('roundRect', { x: x, y: y, w: gw, h: gh, rectRadius: 0.12, fill: { color: 'FFFFFF' }, line: { color: LINE, width: 0.75 } }); sl.addShape('rect', { x: x + 0.12, y: y, w: gw - 0.24, h: 0.09, fill: { color: col }, line: { color: col, width: 0 } }); circle(sl, x + 0.2, y + 0.25, 0.5, col, q + 1, 15); sl.addText(clean(c.h), { x: x + 0.85, y: y + 0.2, w: gw - 1.05, h: 0.6, valign: 'middle', fontFace: FONT, fontSize: 17, bold: true, color: NAVY, margin: 0 }); items(c, x + 0.25, y + 0.95, gw - 0.5, gh - 1.1, col, 14); });
        } else if (s.type === 'columns') {
          var cw4 = (W - 1.6 - 0.25 * (cn - 1)) / cn;
          CL.forEach(function(c, q){ var x = 0.8 + q * (cw4 + 0.25), col = PC[q % 6]; sl.addShape('roundRect', { x: x, y: y0, w: cw4, h: ah, rectRadius: 0.1, fill: { color: 'FFFFFF' }, line: { color: LINE, width: 0.75 } }); sl.addShape('rect', { x: x, y: y0, w: cw4, h: 0.75, fill: { color: col }, line: { color: col, width: 0 } }); sl.addText(clean(c.h), { x: x + 0.1, y: y0, w: cw4 - 0.2, h: 0.75, align: 'center', valign: 'middle', fontFace: FONT, fontSize: 16, bold: true, color: 'FFFFFF', margin: 0 }); items(c, x + 0.2, y0 + 0.95, cw4 - 0.4, ah - 1.1, col, 14); });
        } else if (s.type === 'branch') {
          sl.addShape('ellipse', { x: 0.8, y: y0 + ah / 2 - 1.3, w: 2.6, h: 2.6, fill: { color: NAVY }, line: { color: 'BCD9FB', width: 4 } }); sl.addText(clean(s.sub || 'Vấn đề trọng tâm'), { x: 0.95, y: y0 + ah / 2 - 1.3, w: 2.3, h: 2.6, align: 'center', valign: 'middle', fontFace: FONT, fontSize: 16, bold: true, color: 'FFFFFF', margin: 0 });
          var bh = (ah - 0.15 * (cn - 1)) / cn, bx = 4.5; sl.addShape('rect', { x: 3.4, y: y0 + ah / 2 - 0.02, w: 0.55, h: 0.04, fill: { color: '9FD0FF' }, line: { color: '9FD0FF', width: 0 } }); sl.addShape('rect', { x: 3.95, y: y0 + bh / 2, w: 0.04, h: ah - bh, fill: { color: '9FD0FF' }, line: { color: '9FD0FF', width: 0 } });
          CL.forEach(function(c, q){ var y = y0 + q * (bh + 0.15), col = PC[q % 6]; sl.addShape('rect', { x: 3.95, y: y + bh / 2 - 0.02, w: 0.55, h: 0.04, fill: { color: '9FD0FF' }, line: { color: '9FD0FF', width: 0 } }); sl.addShape('roundRect', { x: bx, y: y, w: W - bx - 0.8, h: bh, rectRadius: 0.1, fill: { color: 'FFFFFF' }, line: { color: LINE, width: 0.75 } }); sl.addShape('rect', { x: bx, y: y + 0.08, w: 0.09, h: bh - 0.16, fill: { color: col }, line: { color: col, width: 0 } }); sl.addText(clean(c.h), { x: bx + 0.3, y: y, w: 2.8, h: bh, valign: 'middle', fontFace: FONT, fontSize: 16, bold: true, color: col, margin: 0 }); items(c, bx + 3.3, y + 0.08, W - bx - 4.3, bh - 0.16, col, 13); });
        } else {
          var ax = String(s.sub || '').split('|'), mw = (W - 2.4 - 0.2) / 2, mh = (ah - 0.6 - 0.2) / 2;
          CL.forEach(function(c, q){ var x = 1.6 + (q % 2) * (mw + 0.2), y = y0 + Math.floor(q / 2) * (mh + 0.2), col = PC[[2, 0, 1, 3][q]]; sl.addShape('roundRect', { x: x, y: y, w: mw, h: mh, rectRadius: 0.1, fill: { color: 'FFFFFF' }, line: { color: col, width: 1.25 } }); sl.addShape('rect', { x: x + 0.12, y: y, w: mw - 0.24, h: 0.09, fill: { color: col }, line: { color: col, width: 0 } }); sl.addText(clean(c.h), { x: x + 0.25, y: y + 0.18, w: mw - 0.5, h: 0.5, valign: 'middle', fontFace: FONT, fontSize: 17, bold: true, color: col, margin: 0 }); items(c, x + 0.25, y + 0.75, mw - 0.5, mh - 0.85, col, 14); });
          sl.addText(clean((ax[0] || '').trim()), { x: 1.6, y: y0 + ah - 0.45, w: W - 2.4, h: 0.4, align: 'center', fontFace: FONT, fontSize: 14, bold: true, color: BLUE, margin: 0 }); sl.addText(clean((ax[1] || '').trim()), { x: 0.5, y: y0, w: 0.8, h: ah - 0.6, rotate: 270, align: 'center', valign: 'middle', fontFace: FONT, fontSize: 14, bold: true, color: BLUE, margin: 0 });
        }
      } else if (['cycle', 'timeline', 'funnel'].indexOf(s.type) >= 0 && b.length >= 3) {
        bar(sl); title(sl, s.title);
        var PC2 = ['0872E8', 'FF8A3D', '12A874', '7A5AF8', 'E5532A', '0AA3C2'], tn = Math.min(b.length, s.type === 'funnel' ? 5 : 6), tp = function(t){ var m = clean(t).replace(/^[^A-Za-zÀ-ỹ0-9]+/, ''), k = m.indexOf(':'); return k > 0 && k < 48 ? [m.slice(0, k).trim(), m.slice(k + 1).trim()] : [m, '']; };
        if (s.type === 'cycle') {
          var cx = W / 2, cy = 4.2, rx = 4.3, ry = 1.95; sl.addShape('ellipse', { x: cx - rx, y: cy - ry, w: rx * 2, h: ry * 2, fill: { color: 'FFFFFF', transparency: 100 }, line: { color: '9FD0FF', width: 2, dashType: 'dash' } }); sl.addText(clean(s.sub || 'Lặp lại mỗi ngày'), { x: cx - 1.5, y: cy - 0.5, w: 3, h: 1, align: 'center', valign: 'middle', fontFace: FONT, fontSize: 16, bold: true, color: NAVY, margin: 0 });
          for (var q = 0; q < tn; q++) { var an = -Math.PI / 2 + q * 2 * Math.PI / tn, px = cx + rx * Math.cos(an), py = cy + ry * Math.sin(an), pr = tp(b[q]), col = PC2[q % 6]; sl.addShape('roundRect', { x: px - 1.6, y: py - 0.42, w: 3.2, h: 0.84, rectRadius: 0.12, fill: { color: 'FFFFFF' }, line: { color: LINE, width: 0.75 }, shadow: { type: 'outer', color: '0A3A8C', opacity: 0.15, blur: 8, offset: 2, angle: 90 } }); circle(sl, px - 1.5, py - 0.26, 0.52, col, q + 1, 14); sl.addText(pr[1] ? [{ text: pr[0], options: { bold: true, fontSize: 14, color: NAVY, breakLine: true, fontFace: FONT } }, { text: pr[1], options: { fontSize: 11, color: INK, fontFace: FONT } }] : [{ text: pr[0], options: { bold: true, fontSize: 14, color: NAVY, fontFace: FONT } }], { x: px - 0.9, y: py - 0.4, w: 2.45, h: 0.8, valign: 'middle', margin: 0 }); }
        } else if (s.type === 'timeline') {
          var lw = W - 1.6, sw = lw / tn, ly = 4.2; sl.addShape('rect', { x: 0.8, y: ly - 0.04, w: lw, h: 0.08, fill: { color: '9FD0FF' }, line: { color: '9FD0FF', width: 0 } });
          for (var q2 = 0; q2 < tn; q2++) { var pr2 = tp(b[q2]), col2 = PC2[q2 % 6], x2 = 0.8 + q2 * sw, up = q2 % 2 === 0, cwd = sw - 0.15; circle(sl, x2 + sw / 2 - 0.3, ly - 0.3, 0.6, col2, q2 + 1, 15); sl.addShape('roundRect', { x: x2 + 0.07, y: up ? ly - 2.05 : ly + 0.55, w: cwd, h: 1.5, rectRadius: 0.1, fill: { color: 'FFFFFF' }, line: { color: col2, width: 1 } }); sl.addText(pr2[1] ? [{ text: pr2[0], options: { bold: true, fontSize: 14, color: col2, breakLine: true, fontFace: FONT } }, { text: pr2[1], options: { fontSize: 12, color: INK, fontFace: FONT } }] : [{ text: pr2[0], options: { bold: true, fontSize: 14, color: col2, fontFace: FONT } }], { x: x2 + 0.17, y: up ? ly - 2.05 : ly + 0.55, w: cwd - 0.2, h: 1.5, align: 'center', valign: 'middle', margin: 0 }); }
        } else {
          var fh = Math.min(0.95, (H - 1.9 - 0.75 - 0.12 * (tn - 1)) / tn);
          for (var q3 = 0; q3 < tn; q3++) { var pr3 = tp(b[q3]), fw = (W - 1.6) * (1 - q3 * 0.52 / tn), fx = (W - fw) / 2, fy = 1.9 + q3 * (fh + 0.12), shade = ['3F8EF5', '2F7FEA', '1F6FDD', '1560CC', '0A50B8'][q3]; sl.addShape('roundRect', { x: fx, y: fy, w: fw, h: fh, rectRadius: 0.1, fill: { color: shade }, line: { color: shade, width: 0 } }); sl.addText(pr3[1] ? [{ text: pr3[0] + '  ', options: { bold: true, fontSize: 16, color: 'FFFFFF', fontFace: FONT } }, { text: pr3[1], options: { fontSize: 13, color: 'FFFFFF', fontFace: FONT } }] : [{ text: pr3[0], options: { bold: true, fontSize: 16, color: 'FFFFFF', fontFace: FONT } }], { x: fx + 0.2, y: fy, w: fw - 0.4, h: fh, align: 'center', valign: 'middle', margin: 0 }); }
        }
      } else if (['pyramid', 'ladder', 'chevron', 'checklist', 'dialog'].indexOf(s.type) >= 0 && b.length >= 2) {
        bar(sl); title(sl, s.title);
        var PC3 = ['0872E8', 'FF8A3D', '12A874', '7A5AF8', 'E5532A', '0AA3C2'], y1 = 1.85, ar = H - y1 - 0.75, tp3 = function(t){ var m = clean(t).replace(/^[^A-Za-zÀ-ỹ0-9]+/, ''), k = m.indexOf(':'); return k > 0 && k < 48 ? [m.slice(0, k).trim(), m.slice(k + 1).trim()] : [m, '']; }, two = function(pr, hs, ds, hc, dc){ return pr[1] ? [{ text: pr[0], options: { bold: true, fontSize: hs, color: hc, breakLine: true, fontFace: FONT } }, { text: pr[1], options: { fontSize: ds, color: dc, fontFace: FONT } }] : [{ text: pr[0], options: { bold: true, fontSize: hs, color: hc, fontFace: FONT } }]; };
        if (s.type === 'pyramid') {
          var pn = Math.min(b.length, 5), ph = Math.min(0.95, (ar - 0.1 * (pn - 1)) / pn);
          for (var a1 = 0; a1 < pn; a1++) { var pr = tp3(b[a1]), col = PC3[a1 % 6], pw = 1.2 + (a1 + 1) * (4.6 / pn), py = y1 + a1 * (ph + 0.1); sl.addShape('roundRect', { x: 0.8 + (5.8 - pw) / 2, y: py, w: pw, h: ph, rectRadius: 0.08, fill: { color: col }, line: { color: col, width: 0 } }); sl.addText(String(a1 + 1), { x: 0.8 + (5.8 - pw) / 2, y: py, w: pw, h: ph, align: 'center', valign: 'middle', fontFace: FONT, fontSize: 18, bold: true, color: 'FFFFFF', margin: 0 }); sl.addText(two(pr, 17, 13, col, INK), { x: 7.0, y: py, w: W - 7.8, h: ph, valign: 'middle', margin: 0 }); }
        } else if (s.type === 'ladder') {
          var ln = Math.min(b.length, 5), lw = (W - 1.6 - 0.2 * (ln - 1)) / ln;
          for (var a2 = 0; a2 < ln; a2++) { var pr2 = tp3(b[a2]), col2 = PC3[a2 % 6], hh = ar * (0.4 + 0.6 * a2 / Math.max(ln - 1, 1)), xx = 0.8 + a2 * (lw + 0.2), yy = y1 + ar - hh; sl.addShape('roundRect', { x: xx, y: yy, w: lw, h: hh, rectRadius: 0.08, fill: { color: 'FFFFFF' }, line: { color: col2, width: 1.25 } }); sl.addShape('rect', { x: xx + 0.1, y: yy, w: lw - 0.2, h: 0.09, fill: { color: col2 }, line: { color: col2, width: 0 } }); circle(sl, xx + 0.18, yy + 0.25, 0.5, col2, a2 + 1, 15); sl.addText(two(pr2, 15, 12, NAVY, INK), { x: xx + 0.18, y: yy + 0.9, w: lw - 0.36, h: Math.max(hh - 1.0, 0.5), valign: 'top', margin: 0 }); }
        } else if (s.type === 'chevron') {
          var vn = Math.min(b.length, 5), vw = (W - 1.6) / vn;
          for (var a3 = 0; a3 < vn; a3++) { var pr3 = tp3(b[a3]), col3 = PC3[a3 % 6], vx = 0.8 + a3 * vw; sl.addShape('chevron', { x: vx, y: y1 + 0.3, w: vw + 0.15, h: 1.2, fill: { color: col3 }, line: { color: 'FFFFFF', width: 1 } }); sl.addText(pr3[0], { x: vx + 0.45, y: y1 + 0.3, w: vw - 0.7, h: 1.2, align: 'center', valign: 'middle', fontFace: FONT, fontSize: 15, bold: true, color: 'FFFFFF', margin: 0 }); if (pr3[1]) sl.addText(pr3[1], { x: vx + 0.2, y: y1 + 1.8, w: vw - 0.3, h: 2.6, valign: 'top', align: 'center', fontFace: FONT, fontSize: 14, color: INK, margin: 0 }); }
        } else if (s.type === 'checklist') {
          var cks = b.slice(0, 8), cc = cks.length > 4 ? 2 : 1, rr = Math.ceil(cks.length / cc), cwk = (W - 1.6 - 0.3 * (cc - 1)) / cc, chh = Math.min(0.85, (ar - 0.15 * (rr - 1)) / rr);
          cks.forEach(function(t, q){ var kx = 0.8 + (q % cc) * (cwk + 0.3), ky = y1 + Math.floor(q / cc) * (chh + 0.15); sl.addShape('roundRect', { x: kx, y: ky, w: cwk, h: chh, rectRadius: 0.1, fill: { color: 'FFFFFF' }, line: { color: LINE, width: 0.75 } }); circle(sl, kx + 0.2, ky + (chh - 0.5) / 2, 0.5, '12A874', '✓', 16); sl.addText(clean(t), { x: kx + 0.9, y: ky, w: cwk - 1.1, h: chh, valign: 'middle', fontFace: FONT, fontSize: 16, bold: true, color: NAVY, margin: 0 }); });
        } else {
          var dl = b.slice(0, 8), dh = Math.min(0.8, (ar - 0.12 * (dl.length - 1)) / dl.length);
          dl.forEach(function(t, q){ var m = /^\s*([^:]{1,24}):\s*(.*)$/.exec(t), who = m ? m[1].trim() : '', say = (m ? m[2] : t).replace(/^["“]|["”]$/g, ''), cus = /^(khách|kh\b|khach|customer)/i.test(who), bw = 8.4, bx = cus ? 0.8 : W - 0.8 - bw, by = y1 + q * (dh + 0.12); sl.addShape('roundRect', { x: bx, y: by, w: bw, h: dh, rectRadius: 0.2, fill: { color: cus ? 'FFFFFF' : BLUE }, line: { color: cus ? LINE : BLUE, width: 1 } }); sl.addText((who ? [{ text: who.toUpperCase() + '  ', options: { bold: true, fontSize: 10, color: cus ? MUTE : 'CFE6FF', fontFace: FONT } }] : []).concat([{ text: say, options: { fontSize: 15, color: cus ? INK : 'FFFFFF', fontFace: FONT } }]), { x: bx + 0.25, y: by, w: bw - 0.5, h: dh, valign: 'middle', margin: 0 }); });
        }
      } else if (['highlight', 'faq', 'spectrum', 'iconrow'].indexOf(s.type) >= 0 && b.length >= 2) {
        bar(sl); title(sl, s.title);
        var PC4 = ['0872E8', 'FF8A3D', '12A874', '7A5AF8', 'E5532A', '0AA3C2'], y2 = 1.85, ar2 = H - y2 - 0.75, tp4 = function(t){ var m = clean(t).replace(/^[^A-Za-zÀ-ỹ0-9]+/, ''), k = m.indexOf(':'); return k > 0 && k < 48 ? [m.slice(0, k).trim(), m.slice(k + 1).trim()] : [m, '']; };
        if (s.type === 'highlight') {
          sl.addShape('roundRect', { x: 0.8, y: y2 + 0.2, w: W - 1.6, h: 2.2, rectRadius: 0.2, fill: { color: NAVY }, line: { color: NAVY, width: 0 } }); sl.addText(clean(b[0]), { x: 1.2, y: y2 + 0.2, w: W - 2.4, h: 2.2, align: 'center', valign: 'middle', fontFace: FONT, fontSize: 30, bold: true, color: 'FFFFFF', margin: 0 });
          var hs = b.slice(1, 4), hw = (W - 1.6 - 0.25 * (hs.length - 1)) / Math.max(hs.length, 1); hs.forEach(function(t, q){ var hx = 0.8 + q * (hw + 0.25); sl.addShape('roundRect', { x: hx, y: y2 + 2.8, w: hw, h: 1.5, rectRadius: 0.12, fill: { color: 'FFFFFF' }, line: { color: PC4[q % 6], width: 1.25 } }); sl.addText(clean(t), { x: hx + 0.2, y: y2 + 2.8, w: hw - 0.4, h: 1.5, align: 'center', valign: 'middle', fontFace: FONT, fontSize: 17, bold: true, color: NAVY, margin: 0 }); });
        } else if (s.type === 'faq') {
          var fp = [], fc = null; b.forEach(function(t){ var m = /^\s*(hỏi|câu hỏi|h|q)\s*[:.]\s*(.*)$/i.exec(t), a2 = /^\s*(đáp|trả lời|đ|a)\s*[:.]\s*(.*)$/i.exec(t); if (m) { fc = { q: m[2], a: '' }; fp.push(fc); } else if (a2 && fc) fc.a = a2[2]; else if (fc && !fc.a) fc.a = t; else { fc = { q: t, a: '' }; fp.push(fc); } });
          var fn = Math.min(fp.length, 4), fh = Math.min(1.35, (ar2 - 0.2 * (fn - 1)) / Math.max(fn, 1)); fp.slice(0, 4).forEach(function(x, q){ var fy = y2 + q * (fh + 0.2), col = PC4[q % 6]; sl.addShape('roundRect', { x: 0.8, y: fy, w: W - 1.6, h: fh, rectRadius: 0.1, fill: { color: 'FFFFFF' }, line: { color: LINE, width: 0.75 } }); sl.addShape('rect', { x: 0.8, y: fy + 0.08, w: 0.09, h: fh - 0.16, fill: { color: col }, line: { color: col, width: 0 } }); circle(sl, 1.1, fy + (fh - 0.5) / 2, 0.5, col, '?', 16); sl.addText([{ text: clean(x.q), options: { bold: true, fontSize: 17, color: NAVY, breakLine: !!x.a, fontFace: FONT } }].concat(x.a ? [{ text: clean(x.a), options: { fontSize: 14, color: INK, fontFace: FONT } }] : []), { x: 1.85, y: fy, w: W - 3.0, h: fh, valign: 'middle', margin: 0 }); });
        } else if (s.type === 'spectrum') {
          var sn = Math.min(b.length, 5), sw2 = (W - 1.6) / sn, ax3 = String(s.sub || '').split('|'), sy = y2 + 1.2; sl.addShape('roundRect', { x: 0.8, y: sy, w: W - 1.6, h: 0.22, rectRadius: 0.1, fill: { color: 'FFC928' }, line: { color: 'FFC928', width: 0 } });
          for (var k2 = 0; k2 < sn; k2++) { var p4 = tp4(b[k2]), cx2 = 0.8 + k2 * sw2 + sw2 / 2; circle(sl, cx2 - 0.35, sy - 0.24, 0.7, PC4[k2 % 6], k2 + 1, 16); sl.addText(p4[1] ? [{ text: p4[0], options: { bold: true, fontSize: 16, color: NAVY, breakLine: true, fontFace: FONT } }, { text: p4[1], options: { fontSize: 13, color: INK, fontFace: FONT } }] : [{ text: p4[0], options: { bold: true, fontSize: 16, color: NAVY, fontFace: FONT } }], { x: cx2 - sw2 / 2 + 0.1, y: sy + 0.7, w: sw2 - 0.2, h: 1.6, align: 'center', valign: 'top', margin: 0 }); }
          if (ax3[0] || ax3[1]) { sl.addText(clean((ax3[0] || '').trim()), { x: 0.8, y: sy + 2.5, w: 3, h: 0.4, fontFace: FONT, fontSize: 13, bold: true, color: BLUE, margin: 0 }); sl.addText(clean((ax3[1] || '').trim()), { x: W - 3.8, y: sy + 2.5, w: 3, h: 0.4, align: 'right', fontFace: FONT, fontSize: 13, bold: true, color: BLUE, margin: 0 }); }
        } else {
          var inn = Math.min(b.length, 5), iw = (W - 1.6 - 0.25 * (inn - 1)) / inn;
          for (var k3 = 0; k3 < inn; k3++) { var p5 = tp4(b[k3]), ix = 0.8 + k3 * (iw + 0.25); sl.addShape('roundRect', { x: ix, y: y2 + 0.4, w: iw, h: 3.6, rectRadius: 0.12, fill: { color: 'FFFFFF' }, line: { color: LINE, width: 0.75 } }); circle(sl, ix + iw / 2 - 0.5, y2 + 0.7, 1.0, PC4[k3 % 6], k3 + 1, 22); sl.addText(p5[1] ? [{ text: p5[0], options: { bold: true, fontSize: 17, color: NAVY, breakLine: true, fontFace: FONT } }, { text: p5[1], options: { fontSize: 14, color: INK, fontFace: FONT } }] : [{ text: p5[0], options: { bold: true, fontSize: 17, color: NAVY, fontFace: FONT } }], { x: ix + 0.2, y: y2 + 1.95, w: iw - 0.4, h: 1.9, align: 'center', valign: 'top', margin: 0 }); }
        }
      } else if (s.type === 'beforeafter' && s.cols && s.cols.length >= 2) {
        bar(sl); title(sl, s.title); var bw = (W - 1.6 - 1.0) / 2;
        s.cols.slice(0, 2).forEach(function(c, q){ var bx = 0.8 + q * (bw + 1.0), col = q ? '12A05A' : 'E5532A'; sl.addShape('roundRect', { x: bx, y: 1.9, w: bw, h: 4.4, rectRadius: 0.14, fill: { color: q ? 'EEFAF3' : 'FFF4F0' }, line: { color: col, width: 1 } }); sl.addText(clean(c.h || (q ? 'Sau' : 'Trước')), { x: bx + 0.3, y: 2.1, w: bw - 0.6, h: 0.6, valign: 'middle', fontFace: FONT, fontSize: 22, bold: true, color: col, margin: 0 }); sl.addText((c.items || []).slice(0, 5).map(function(t){ return { text: clean(t), options: { bullet: { code: '25CF', color: col }, breakLine: true, fontFace: FONT, fontSize: 17, color: INK, paraSpaceAfter: 8 } }; }), { x: bx + 0.3, y: 2.9, w: bw - 0.6, h: 3.2, valign: 'top', margin: 0 }); });
        circle(sl, W / 2 - 0.4, 3.8, 0.8, NAVY, '→', 22);
      } else { // content
        bar(sl); title(sl, s.title);
        if (b.length) sl.addText(b.slice(0, 6).map(function(t){ return { text: clean(t), options: { bullet: { code: '25CF', color: BLUE }, breakLine: true, fontFace: FONT, fontSize: 21, color: INK, paraSpaceAfter: 12 } }; }), { x: 0.9, y: 1.9, w: W - 1.8, h: 4.7, valign: 'top', margin: 0 });
        else if (s.sub) sl.addText(s.sub, { x: 0.9, y: 1.9, w: W - 1.8, h: 4, valign: 'top', fontFace: FONT, fontSize: 22, color: INK, margin: 0 });
      }
      foot(sl, k, n, ['title', 'section', 'thanks', 'end', 'quote'].indexOf(s.type) >= 0);
      var nt = lecturerNotes(s); if (nt) sl.addNotes(nt);
    });
  }

  function driveNote(j){ // thông báo kết quả lưu Drive (dạng hộp nhỏ giữa màn hình, có link mở file)
    var o = document.createElement('div'); o.setAttribute('role', 'dialog'); o.style.cssText = 'position:fixed;inset:0;z-index:99;background:rgba(10,37,82,.55);display:flex;align-items:center;justify-content:center;padding:16px';
    var b = document.createElement('div'); b.style.cssText = 'background:#fff;color:#17325E;border-radius:18px;padding:22px;max-width:440px;width:100%;font:15px/1.6 system-ui,sans-serif;box-shadow:0 40px 80px -30px rgba(0,0,0,.6)';
    var t = document.createElement('div');
    if (j && j.ok) { t.innerHTML = '<b>Đã lưu vào Google Drive</b> dưới dạng Google Slides (chỉnh sửa tiếp được).<br>'; var a = document.createElement('a'); a.href = j.link; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'Mở file "' + j.name + '"'; a.style.cssText = 'color:#0056C3;font-weight:700'; t.appendChild(a); }
    else { t.textContent = (j && j.error) || 'Không lưu được vào Drive.'; if (j && j.needConnect) t.textContent += ' Vào trang quản trị, bấm "Kết nối Google Drive" một lần rồi thử lại.'; }
    var c = document.createElement('button'); c.type = 'button'; c.textContent = 'Đóng'; c.style.cssText = 'margin-top:14px;float:right;padding:8px 18px;border-radius:10px;border:1px solid #BFE0FB;background:#fff;font-weight:700;cursor:pointer';
    c.onclick = function(){ o.remove(); }; o.onclick = function(e){ if (e.target === o) o.remove(); };
    b.appendChild(t); b.appendChild(c); o.appendChild(b); document.body.appendChild(o);
  }
  window.KHPptx = function(deck, examUrl, toDrive){
    var btn = document.getElementById('dl'), old = btn ? btn.textContent : '';
    if (btn) btn.textContent = toDrive ? 'Đang lưu vào Drive…' : 'Đang tạo PPT…';
    var ic = {}; deck.slides.forEach(function(x){ if (x.type === 'section' && x.icon) ic[x.icon] = 1; }); var icn = Object.keys(ic);
    Promise.all(icn.map(function(k){ return toData('/kiemtra/slide-art-' + k + '.webp'); })).then(function(ar){ var arts = {}; icn.forEach(function(k, i){ if (ar[i]) arts[k] = ar[i]; }); return Promise.all([loadLib(), toData('/kiemtra/logo-kh.png?v=5'), examUrl ? qrData(examUrl) : Promise.resolve(''), toData('/kiemtra/slide-duo.webp'), toData('/kiemtra/reg-visual.webp'), toData('/kiemtra/slide-art-team.webp')]).then(function(r){ r.push(arts); return r; }); }).then(function(r){
      var pptx = new r[0](); pptx.layout = 'LAYOUT_WIDE'; pptx.title = deck.title || 'Bài giảng'; pptx.author = 'Knowledge Hub';
      build(pptx, deck, r[1], r[2], examUrl, r[3], r[4], r[5], r[6]);
      var nm = String(deck.title || 'Bai giang').replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 80) || 'Bai giang';
      if (!toDrive) return pptx.writeFile({ fileName: nm + '.pptx' });
      return pptx.write({ outputType: 'base64' }).then(function(b64){
        return fetch('/api/kt-admin', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'livotec' }, body: JSON.stringify({ op: 'driveUpload', kind: 'pptx', name: nm, dataBase64: b64 }) })
          .then(function(r){ return r.json().catch(function(){ return null; }); }).then(function(j){ driveNote(j); });
      });
    }).catch(function(e){ if (toDrive) driveNote({ ok: false, error: (e && e.message) || 'Không lưu được vào Drive.' }); else alert((e && e.message) || 'Không tạo được file PowerPoint.'); }).then(function(){ if (btn) btn.textContent = old; });
  };
})();
