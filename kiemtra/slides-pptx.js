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
