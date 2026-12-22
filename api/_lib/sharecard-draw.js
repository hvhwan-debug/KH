// TỰ SINH bởi dev/sync-sharecard.js từ khối <share-card> của kiemtra/index.html. KHÔNG sửa tay (sửa ở index.html rồi chạy lại script).
// MK() trả về một context 2D rỗng dùng để đo chữ.
module.exports = function (MK) {
  function scoreTierClass(pct){
    var p = Number(pct) || 0;
    if (p < 60) return 'sc-red';
    if (p < 70) return 'sc-yellow';
    if (p < 90) return 'sc-blue';
    return 'sc-green';
  }

// ẢNH KẾT QUẢ (mẫu thiết kế mới): nền xanh dương sáng + cúp vàng, vòng điểm xanh lá, khung trắng chỉ số + mã QR xác thực.
// Chiều cao tự tính theo nội dung (tên đề / tên người dài, có hay không có điểm tuân thủ, mã QR).
var SC = { W:1080, M:28, PAD:60, F:'"Be Vietnam Pro","Segoe UI",Roboto,Arial,sans-serif', BG:'#0A4DB0', INK:'#0A2552', MUTED:'#5A6E90', BRAND:'#0A63C4', DEEP:'#0B3F94', LINE:'#D7E3F4' };
function scWrap(ctx, text, font, maxW, maxLines){
  ctx.font = font; var words = String(text||'').split(/\s+/), lines = [], cur = '';
  words.forEach(function(w){ var t = cur ? cur + ' ' + w : w; if (ctx.measureText(t).width > maxW && cur){ lines.push(cur); cur = w; } else cur = t; });
  if (cur) lines.push(cur);
  if (lines.length > maxLines){ lines = lines.slice(0, maxLines); var l = lines[maxLines-1]; while (l && ctx.measureText(l + '…').width > maxW) l = l.replace(/\s*\S*$/, ''); lines[maxLines-1] = l + '…'; }
  return lines;
}
// Bố cục: tính trước mọi vị trí để chiều cao ảnh khớp nội dung
function scLayout(d){
  var c = MK(), W = SC.W, cx = SC.M, cw = W - 2*SC.M, P = cx + SC.PAD, R = cx + cw - SC.PAD;
  var L = { cx:cx, cy:SC.M, cw:cw, P:P, R:R };
  L.comp = false; // đã bỏ huy hiệu điểm tuân thủ (đặt ở góc/thay vòng tròn % trông mất thẩm mỹ) — điểm tuân thủ giờ chỉ hiện ở hàng thông số dạng chữ bên dưới
  L.art = !!(d.passed === false && !d.practice && d.failImg && d.failImg.width); // chỉ còn ảnh "Chưa đạt"; đã bỏ chiếc cúp vàng ở thẻ kết quả
  L.trophyX = (L.comp || !L.art) ? cx + cw + 8 : cx + cw - 244; L.trophyB = (L.comp || !L.art) ? L.cy : L.cy + 332;                       // vùng chiếc cúp (góc phải trên): chữ không được đè lên
  L.titleLines = scWrap(c, d.title, '700 32px ' + SC.F, L.trophyX - P - 8, 2);
  L.pillY = L.cy + 134 + (L.titleLines.length - 1) * 44 + 30;
  L.ringR = 132; L.ringW = 22; L.ringO = L.ringR + L.ringW / 2;
  L.ringCX = cx + 54 + L.ringO; L.divX = L.ringCX + L.ringO + 24; L.nx = L.divX + 40;
  L.heroY = L.pillY + 48 + 46;
  var nameW = L.heroY > L.trophyB - 36 ? R - L.nx : L.trophyX - L.nx - 16, f = 42;
  var nl = scWrap(c, d.name, '800 42px ' + SC.F, nameW, 1);
  if (/…$/.test(nl[0] || '')){ f = 36; nl = scWrap(c, d.name, '800 36px ' + SC.F, nameW, 2); if (/…$/.test(nl[nl.length-1] || '')){ f = 30; nl = scWrap(c, d.name, '800 30px ' + SC.F, nameW, 3); } }
  L.nameFont = f; L.nameLines = nl;
  var y = f + (nl.length - 1) * (f + 8);                                    // chân chữ dòng tên cuối, tính từ đỉnh khối chữ
  if (d.code) y += 48; if (d.manager) y += 36;
  L.scoreDY = y + 76;
  L.hasBar = !!(d.wrong != null && d.blank != null && d.total);
  L.awayLine = d.away >= 4;                                                  // từ lần rời thứ 4: thêm một dòng nhỏ "Số lần rời khỏi màn hình" dưới dòng Sai / Bỏ trống
  var textH = L.scoreDY + (L.hasBar ? 78 + 8 : 10) + (L.awayLine ? 34 : 0), heroH = Math.max(2 * L.ringO + 8, textH);
  L.ringCY = L.heroY + heroH / 2; L.textTop = L.heroY + (heroH - textH) / 2;
  L.cut = L.heroY + heroH + 32;                                              // mép trên khung trắng
  L.qrS = d.qr ? 168 : 0;
  L.iconY = L.cut + 58; L.valY = L.cut + 120; L.labY = L.cut + 160; L.sepY = L.cut + 212;
  L.vpY = L.sepY + 34; L.vpH = 54; L.noteY = L.vpY + L.vpH + 38; L.linkY = L.noteY + 42;
  L.qrX = cx + cw - 44 - L.qrS; L.qrY = L.vpY - 2;
  var contentB = Math.max(L.linkY + 16, d.qr ? L.qrY + L.qrS + 8 : 0);
  L.tagY = 0;                                                                // dòng giới thiệu nền tảng: chữ nhỏ trong dải sóng chân thẻ
  L.waveTop = contentB + 24; L.cardB = L.waveTop + 96; L.H = L.cardB + SC.M;
  L.cats = [];
  return L;
}
function shareCardHeight(d){ return scLayout(d).H; }
function drawShareCard(ctx, W, H, d){
  var F = SC.F, INK = SC.INK, MUTED = SC.MUTED, L = scLayout(d), cx = L.cx, cy = L.cy, cw = L.cw, P = L.P, R = L.R, cut = L.cut, cb = L.cardB;
  function rr(x, y, w, h, r){ ctx.beginPath(); ctx.moveTo(x+r,y); ctx.arcTo(x+w,y,x+w,y+h,r); ctx.arcTo(x+w,y+h,x,y+h,r); ctx.arcTo(x,y+h,x,y,r); ctx.arcTo(x,y,x+w,y,r); ctx.closePath(); }
  function txt(t, x, y, size, weight, color, align, ls){ ctx.font = weight + ' ' + size + 'px ' + F; ctx.fillStyle = color; ctx.textAlign = align || 'left'; ctx.textBaseline = 'alphabetic'; if (ls && 'letterSpacing' in ctx) ctx.letterSpacing = ls + 'px'; ctx.fillText(t, x, y); if ('letterSpacing' in ctx) ctx.letterSpacing = '0px'; }
  function width(t, font, ls){ ctx.font = font; if (ls && 'letterSpacing' in ctx) ctx.letterSpacing = ls + 'px'; var w = ctx.measureText(t).width; if ('letterSpacing' in ctx) ctx.letterSpacing = '0px'; return w; }
  function lg(x0, y0, x1, y1, stops){ var g = ctx.createLinearGradient(x0, y0, x1, y1); stops.forEach(function(s){ g.addColorStop(s[0], s[1]); }); return g; }
  function rg(x, y, r0, r1, stops){ var g = ctx.createRadialGradient(x, y, r0, x, y, r1); stops.forEach(function(s){ g.addColorStop(s[0], s[1]); }); return g; }
  // ---- biểu tượng nét đơn giản (x, y = tâm; s = cỡ)
  function icCheck(x, y, s, col, lw){ ctx.save(); ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.beginPath(); ctx.moveTo(x - .42*s, y + .02*s); ctx.lineTo(x - .1*s, y + .34*s); ctx.lineTo(x + .46*s, y - .3*s); ctx.stroke(); ctx.restore(); }
  function icPerson(x, y, s, col, a){ ctx.save(); ctx.globalAlpha = a == null ? 1 : a; ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y - .24*s, .2*s, 0, Math.PI*2); ctx.fill(); ctx.beginPath(); ctx.ellipse(x, y + .5*s, .38*s, .32*s, 0, Math.PI, Math.PI*2); ctx.closePath(); ctx.fill(); ctx.restore(); }
  function icGroup(x, y, s, col){ icPerson(x - .56*s, y + .08*s, s*.78, col, .7); icPerson(x + .56*s, y + .08*s, s*.78, col, .7); icPerson(x, y, s, col, 1); }
  function icTarget(x, y, s, col){ ctx.save(); ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineCap = 'round'; ctx.lineWidth = s*.085; ctx.beginPath(); ctx.arc(x, y, s*.42, 0, Math.PI*2); ctx.stroke(); ctx.beginPath(); ctx.arc(x, y, s*.24, 0, Math.PI*2); ctx.stroke(); ctx.beginPath(); ctx.arc(x, y, s*.07, 0, Math.PI*2); ctx.fill(); ctx.lineWidth = s*.09; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + s*.5, y - s*.5); ctx.stroke(); ctx.beginPath(); ctx.moveTo(x + s*.5, y - s*.5); ctx.lineTo(x + s*.5, y - s*.27); ctx.moveTo(x + s*.5, y - s*.5); ctx.lineTo(x + s*.27, y - s*.5); ctx.stroke(); ctx.restore(); }
  function icClock(x, y, s, col){ ctx.save(); ctx.strokeStyle = col; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = s*.09; ctx.beginPath(); ctx.arc(x, y, s*.44, 0, Math.PI*2); ctx.stroke(); ctx.beginPath(); ctx.moveTo(x, y - s*.24); ctx.lineTo(x, y); ctx.lineTo(x + s*.2, y + s*.12); ctx.stroke(); ctx.restore(); }
  function icTimer(x, y, s, col){ ctx.save(); ctx.strokeStyle = col; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = s*.09; ctx.beginPath(); ctx.arc(x, y + s*.06, s*.4, 0, Math.PI*2); ctx.stroke(); ctx.beginPath(); ctx.moveTo(x - s*.12, y - s*.46); ctx.lineTo(x + s*.12, y - s*.46); ctx.moveTo(x, y - s*.46); ctx.lineTo(x, y - s*.34); ctx.moveTo(x, y + s*.06); ctx.lineTo(x + s*.2, y - s*.12); ctx.stroke(); ctx.restore(); }
  function icCal(x, y, s, col){ ctx.save(); ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineCap = 'round'; ctx.lineWidth = s*.08; rr(x - .44*s, y - .34*s, .88*s, .8*s, .12*s); ctx.stroke(); rr(x - .44*s, y - .34*s, .88*s, .24*s, .1*s); ctx.fill(); ctx.beginPath(); ctx.moveTo(x - .22*s, y - .5*s); ctx.lineTo(x - .22*s, y - .26*s); ctx.moveTo(x + .22*s, y - .5*s); ctx.lineTo(x + .22*s, y - .26*s); ctx.stroke(); for (var i = 0; i < 3; i++) for (var j = 0; j < 2; j++){ ctx.fillRect(x - .3*s + i*.24*s, y + .02*s + j*.22*s, .13*s, .13*s); } ctx.restore(); }
  function icLink(x, y, s, col){ ctx.save(); ctx.strokeStyle = col; ctx.lineWidth = s*.1; ctx.lineCap = 'round'; ctx.translate(x, y); ctx.rotate(-Math.PI/4); rr(-.5*s, -.17*s, .62*s, .34*s, .17*s); ctx.stroke(); rr(-.12*s, -.17*s, .62*s, .34*s, .17*s); ctx.stroke(); ctx.restore(); }
  // ---- chiếc cúp vàng 3D (vẽ bằng nét vẽ). Gốc toạ độ ở giữa thân cúp; miệng cúp ≈ -72, chân đế ≈ +112, bục ≈ +158.
  function trophy(ox, oy, k){
    ctx.save(); ctx.translate(ox, oy); ctx.scale(k, k);
    function goldH(x0, x1){ return lg(x0, 0, x1, 0, [[0, '#6E3F00'], [.1, '#B87400'], [.22, '#EBA919'], [.36, '#FFE07A'], [.46, '#FFF6C4'], [.54, '#FFE27F'], [.68, '#E9A416'], [.86, '#B87500'], [1, '#6B3C00']]); }
    function leaf(x, y, ang, len, wid, col){
      ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.bezierCurveTo(len*.25, -wid*1.05, len*.72, -wid*.9, len, 0); ctx.bezierCurveTo(len*.72, wid*.9, len*.25, wid*1.05, 0, 0);
      ctx.fillStyle = lg(0, -wid, len, wid, [[0, '#FFF3B0'], [.45, col], [1, '#B87400']]); ctx.fill();
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.bezierCurveTo(len*.3, -wid*.1, len*.7, -wid*.05, len, 0); ctx.bezierCurveTo(len*.7, wid*.3, len*.3, wid*.5, 0, 0); ctx.fillStyle = 'rgba(120,70,0,.28)'; ctx.fill();
      ctx.strokeStyle = 'rgba(255,248,200,.8)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(2, 0); ctx.lineTo(len*.88, 0); ctx.stroke(); ctx.restore();
    }
    function branch(x0, y0, cx1, cy1, cx2, cy2, x1, y1, n, sd, sc){
      ctx.lineCap = 'round'; ctx.strokeStyle = 'rgba(190,120,10,.95)'; ctx.lineWidth = 3.2; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.bezierCurveTo(cx1, cy1, cx2, cy2, x1, y1); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,235,150,.7)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x0, y0 - 1); ctx.bezierCurveTo(cx1, cy1 - 1, cx2, cy2 - 1, x1, y1 - 1); ctx.stroke();
      for (var i = 1; i <= n; i++){
        var t = i / (n + 1), u = 1 - t, px = u*u*u*x0 + 3*u*u*t*cx1 + 3*u*t*t*cx2 + t*t*t*x1, py = u*u*u*y0 + 3*u*u*t*cy1 + 3*u*t*t*cy2 + t*t*t*y1;
        var dx = 3*u*u*(cx1 - x0) + 6*u*t*(cx2 - cx1) + 3*t*t*(x1 - cx2), dy = 3*u*u*(cy1 - y0) + 6*u*t*(cy2 - cy1) + 3*t*t*(y1 - cy2), ang = Math.atan2(dy, dx), L = (30 - 10*t) * sc;
        leaf(px, py, ang - sd*0.72, L, 8.4*sc, i % 2 ? '#F6C23A' : '#FFD35C'); leaf(px, py, ang + sd*0.72, L*.92, 8.2*sc, i % 2 ? '#EDAE22' : '#F8C940');
      }
      leaf(x1, y1, Math.atan2(y1 - cy2, x1 - cx2), 26*sc, 7.4*sc, '#FFD35C');
    }
    function sparkle(x, y, s, a){ ctx.save(); ctx.translate(x, y); ctx.fillStyle = rg(0, 0, 0, s*1.1, [[0, 'rgba(255,255,255,' + a + ')'], [1, 'rgba(255,255,255,0)']]); ctx.fillRect(-s*1.2, -s*1.2, s*2.4, s*2.4); ctx.fillStyle = 'rgba(255,255,255,' + Math.min(1, a + .1) + ')'; ctx.beginPath(); ctx.moveTo(0, -s); ctx.quadraticCurveTo(s*.12, -s*.12, s, 0); ctx.quadraticCurveTo(s*.12, s*.12, 0, s); ctx.quadraticCurveTo(-s*.12, s*.12, -s, 0); ctx.quadraticCurveTo(-s*.12, -s*.12, 0, -s); ctx.fill(); ctx.restore(); }
    // quầng sáng + tia nắng phía sau cúp
    ctx.fillStyle = rg(0, -30, 0, 200, [[0, 'rgba(255,236,160,.62)'], [.5, 'rgba(255,214,120,.22)'], [1, 'rgba(255,214,120,0)']]); ctx.fillRect(-220, -220, 440, 440);
    ctx.save(); ctx.translate(0, -40); for (var r = 0; r < 8; r++){ ctx.rotate(Math.PI/4); ctx.fillStyle = 'rgba(255,255,255,.035)'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-7, -170); ctx.lineTo(7, -170); ctx.closePath(); ctx.fill(); } ctx.restore();
    // bục xanh kính hai bậc
    function cyl(x, y, rx, ry, h, top, side){
      ctx.fillStyle = lg(x - rx, 0, x + rx, 0, side); ctx.beginPath(); ctx.ellipse(x, y + h, rx, ry, 0, 0, Math.PI*2); ctx.fill(); ctx.fillRect(x - rx, y, rx*2, h);
      ctx.fillStyle = lg(0, y, 0, y + h + ry, [[0, 'rgba(255,255,255,.22)'], [.35, 'rgba(255,255,255,0)'], [1, 'rgba(0,20,70,.35)']]); ctx.fillRect(x - rx, y, rx*2, h); ctx.beginPath(); ctx.ellipse(x, y + h, rx, ry, 0, 0, Math.PI); ctx.fill();
      ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI*2); ctx.fillStyle = lg(x - rx, y - ry, x + rx, y + ry, top); ctx.fill();
      ctx.save(); ctx.shadowColor = 'rgba(120,225,255,.9)'; ctx.shadowBlur = 12; ctx.strokeStyle = 'rgba(200,242,255,.95)'; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI*2); ctx.stroke(); ctx.restore();
    }
    ctx.save(); ctx.translate(0, 160); ctx.scale(1, .4); ctx.fillStyle = rg(0, 0, 0, 190, [[0, 'rgba(90,200,255,.6)'], [1, 'rgba(90,200,255,0)']]); ctx.fillRect(-210, -210, 420, 420); ctx.restore();
    cyl(0, 156, 136, 25, 26, [[0, '#4FA8FF'], [.5, '#C4EAFF'], [1, '#2A7FE8']], [[0, '#0A3A96'], [.18, '#2C7FEA'], [.42, '#7CC2FF'], [.62, '#2A74E0'], [.86, '#14489F'], [1, '#0A2C7A']]);
    cyl(0, 128, 104, 19, 24, [[0, '#62B5FF'], [.5, '#E0F5FF'], [1, '#3A8CF0']], [[0, '#0C3F9E'], [.18, '#3487F0'], [.42, '#8DCBFF'], [.62, '#2C79E6'], [.86, '#164EA6'], [1, '#0A2F80']]);
    // viền vàng quanh bậc trên + bóng đổ + phản chiếu của đế cúp
    ctx.strokeStyle = 'rgba(255,214,110,.85)'; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.ellipse(0, 150, 104, 19, 0, .08*Math.PI, .92*Math.PI); ctx.stroke();
    ctx.fillStyle = 'rgba(0,28,92,.5)'; ctx.beginPath(); ctx.ellipse(0, 130, 66, 10, 0, 0, Math.PI*2); ctx.fill();
    ctx.fillStyle = rg(0, 130, 0, 70, [[0, 'rgba(255,225,140,.55)'], [1, 'rgba(255,225,140,0)']]); ctx.beginPath(); ctx.ellipse(0, 130, 76, 12, 0, 0, Math.PI*2); ctx.fill();
    // nguyệt quế hai bên (trái dài hơn, phải ngắn hơn)
    branch(-86, 116, -132, 90, -146, 12, -116, -62, 7, 1, 1.12);
    branch(86, 118, 132, 100, 142, 40, 120, -14, 5, -1, 1.04);
    // đế + chân cúp
    ctx.fillStyle = 'rgba(70,35,0,.55)'; ctx.beginPath(); ctx.ellipse(0, 118, 62, 11, 0, 0, Math.PI*2); ctx.fill();
    ctx.fillStyle = goldH(-60, 60); ctx.beginPath(); ctx.ellipse(0, 112, 60, 12, 0, 0, Math.PI*2); ctx.fill();
    ctx.fillStyle = goldH(-52, 52); ctx.beginPath(); ctx.moveTo(-9, 78); ctx.bezierCurveTo(-10, 94, -32, 100, -54, 110); ctx.lineTo(54, 110); ctx.bezierCurveTo(32, 100, 10, 94, 9, 78); ctx.closePath(); ctx.fill();
    ctx.fillStyle = lg(0, 78, 0, 112, [[0, 'rgba(255,255,255,.25)'], [1, 'rgba(90,40,0,.25)']]); ctx.fill();
    ctx.beginPath(); ctx.ellipse(0, 108, 52, 9, 0, 0, Math.PI*2); ctx.fillStyle = lg(0, 98, 0, 118, [[0, '#FFF1A8'], [1, '#C98400']]); ctx.fill();
    ctx.strokeStyle = 'rgba(255,250,215,.85)'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.ellipse(0, 108, 50, 8, 0, Math.PI*1.05, Math.PI*1.95); ctx.stroke();
    // núm tròn giữa chân
    ctx.fillStyle = rg(-6, 62, 2, 22, [[0, '#FFF6C8'], [.5, '#E9A818'], [1, '#8E5400']]); ctx.beginPath(); ctx.ellipse(0, 66, 20, 11, 0, 0, Math.PI*2); ctx.fill();
    ctx.fillStyle = goldH(-9, 9); ctx.beginPath(); ctx.moveTo(-15, 40); ctx.bezierCurveTo(-8, 52, -8, 58, -9, 62); ctx.lineTo(9, 62); ctx.bezierCurveTo(8, 58, 8, 52, 15, 40); ctx.closePath(); ctx.fill();
    // quai cầm: dải vàng thon, uốn cong, có đường sáng + đầu cuộn
    [-1, 1].forEach(function(sd){
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.strokeStyle = '#7A4600'; ctx.lineWidth = 10.5; ctx.beginPath(); ctx.moveTo(sd*64, -64); ctx.bezierCurveTo(sd*98, -104, sd*124, -56, sd*96, -20); ctx.bezierCurveTo(sd*84, -4, sd*68, -6, sd*58, -18); ctx.stroke();
      ctx.strokeStyle = lg(sd*50, -100, sd*120, 0, [[0, '#FFE680'], [.45, '#EBA919'], [1, '#B26A00']]); ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(sd*64, -64); ctx.bezierCurveTo(sd*98, -104, sd*124, -56, sd*96, -20); ctx.bezierCurveTo(sd*84, -4, sd*68, -6, sd*58, -18); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,250,210,.9)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(sd*66, -68); ctx.bezierCurveTo(sd*98, -106, sd*122, -58, sd*97, -24); ctx.stroke();
      ctx.fillStyle = '#E9A818'; ctx.beginPath(); ctx.arc(sd*58, -17, 5.5, 0, Math.PI*2); ctx.fill(); ctx.fillStyle = 'rgba(255,245,190,.9)'; ctx.beginPath(); ctx.arc(sd*57, -19, 2, 0, Math.PI*2); ctx.fill();
    });
    // thân cúp
    ctx.fillStyle = goldH(-74, 74); ctx.beginPath(); ctx.moveTo(-70, -72); ctx.bezierCurveTo(-80, -26, -56, 16, -16, 42); ctx.lineTo(16, 42); ctx.bezierCurveTo(56, 16, 80, -26, 70, -72); ctx.closePath(); ctx.fill();
    ctx.fillStyle = lg(0, -72, 0, 40, [[0, 'rgba(255,255,255,.2)'], [.55, 'rgba(255,255,255,0)'], [1, 'rgba(90,40,0,.4)']]); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.62)'; ctx.beginPath(); ctx.moveTo(-52, -60); ctx.bezierCurveTo(-56, -24, -42, 8, -24, 28); ctx.lineTo(-33, 24); ctx.bezierCurveTo(-48, 4, -61, -24, -58, -56); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.22)'; ctx.beginPath(); ctx.moveTo(46, -58); ctx.bezierCurveTo(50, -26, 40, 2, 26, 22); ctx.lineTo(32, 22); ctx.bezierCurveTo(46, 0, 56, -26, 52, -56); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(100,50,0,.3)'; ctx.beginPath(); ctx.moveTo(38, -64); ctx.bezierCurveTo(48, -22, 34, 12, 12, 38); ctx.lineTo(21, 38); ctx.bezierCurveTo(46, 12, 60, -26, 56, -64); ctx.closePath(); ctx.fill();
    // miệng cúp: viền sáng + lòng cúp tối
    ctx.beginPath(); ctx.ellipse(0, -72, 71, 16, 0, 0, Math.PI*2); ctx.fillStyle = goldH(-71, 71); ctx.fill();
    ctx.beginPath(); ctx.ellipse(0, -70, 62, 12, 0, 0, Math.PI*2); ctx.fillStyle = lg(0, -82, 0, -58, [[0, '#4A2700'], [.6, '#9A5C00'], [1, '#D9A020']]); ctx.fill();
    ctx.fillStyle = 'rgba(255,230,140,.35)'; ctx.beginPath(); ctx.ellipse(0, -64, 40, 4, 0, 0, Math.PI); ctx.fill();
    ctx.strokeStyle = 'rgba(255,252,220,.95)'; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.ellipse(0, -72, 70, 15, 0, Math.PI*1.04, Math.PI*1.96); ctx.stroke();
    // ngôi sao nổi khối (lớp tối lệch xuống, lớp vàng, lớp sáng nhỏ)
    function star(cx, cy, rO, rI){ ctx.beginPath(); for (var i = 0; i < 10; i++){ var an = -Math.PI/2 + i*Math.PI/5, rd = i % 2 ? rI : rO; ctx.lineTo(cx + Math.cos(an)*rd, cy + Math.sin(an)*rd); } ctx.closePath(); }
    ctx.save(); ctx.lineJoin = 'round'; star(0, -22, 29, 13); ctx.fillStyle = '#9C5A00'; ctx.fill(); ctx.restore();
    ctx.save(); ctx.lineJoin = 'round'; ctx.shadowColor = 'rgba(110,55,0,.55)'; ctx.shadowBlur = 7; ctx.shadowOffsetY = 3; star(0, -25, 28, 12.5); ctx.fillStyle = lg(-22, -50, 22, 4, [[0, '#FFF8D2'], [.5, '#FFD75E'], [1, '#E0A012']]); ctx.fill(); ctx.restore();
    ctx.save(); ctx.lineJoin = 'round'; star(0, -25, 28, 12.5); ctx.strokeStyle = 'rgba(176,108,0,.9)'; ctx.lineWidth = 1.6; ctx.stroke(); star(-1, -26, 17, 7.5); ctx.fillStyle = 'rgba(255,255,255,.4)'; ctx.fill(); ctx.restore();
    // lấp lánh
    sparkle(-38, -86, 20, .95); sparkle(104, -92, 11, .85); sparkle(-112, -30, 9, .8); sparkle(78, -122, 8, .7);
    ctx.restore();
  }
  var neutral = d.passed !== true && d.passed !== false;
  var pct = Math.max(0, Math.min(100, d.pct || 0)), tier = scoreTierClass(pct);
  // ---- nền ngoài thẻ
  ctx.fillStyle = lg(0, 0, 0, H, [[0, '#0B63DB'], [.55, '#0A4FB8'], [1, '#083A92']]); ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = rg(W*.55, 0, 0, W*.95, [[0, 'rgba(86,196,255,.5)'], [1, 'rgba(86,196,255,0)']]); ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(120,190,255,.16)'; ctx.beginPath(); ctx.moveTo(0, H - 130); ctx.bezierCurveTo(W*.3, H - 40, W*.6, H - 200, W, H - 110); ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.fill();
  // ---- thẻ: viền sáng + nền xanh
  ctx.save(); ctx.shadowColor = 'rgba(80,190,255,.6)'; ctx.shadowBlur = 32; rr(cx, cy, cw, cb - cy, 38); ctx.fillStyle = '#0A4EB0'; ctx.fill(); ctx.restore();
  ctx.save(); rr(cx, cy, cw, cb - cy, 38); ctx.clip();
  ctx.fillStyle = lg(cx, cy, cx + cw, cut, [[0, '#0A3E96'], [.5, '#0B55BE'], [1, '#1370D8']]); ctx.fillRect(cx, cy, cw, cb - cy);
  ctx.fillStyle = rg(cx + cw - 140, cy + 150, 0, 320, [[0, 'rgba(120,215,255,.5)'], [1, 'rgba(120,215,255,0)']]); ctx.fillRect(cx, cy, cw, cut - cy);
  ctx.fillStyle = lg(cx + cw*.78, cy, cx + cw, cy + 260, [[0, 'rgba(255,255,255,.34)'], [1, 'rgba(255,255,255,0)']]); ctx.beginPath(); ctx.moveTo(cx + cw*.74, cy); ctx.lineTo(cx + cw*.93, cy); ctx.lineTo(cx + cw, cy + 250); ctx.lineTo(cx + cw*.86, cy + 120); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = lg(cx + cw*.86, cy, cx + cw, cy + 190, [[0, 'rgba(255,255,255,.75)'], [1, 'rgba(255,255,255,0)']]); ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(cx + cw*.86, cy); ctx.lineTo(cx + cw, cy + 190); ctx.stroke();
  ctx.fillStyle = lg(cx + cw*.3, 0, cx + cw, 0, [[0, 'rgba(255,255,255,0)'], [1, 'rgba(140,215,255,.32)']]); ctx.beginPath(); ctx.moveTo(cx + cw*.3, cut + 14); ctx.bezierCurveTo(cx + cw*.55, cut - 70, cx + cw*.78, cut - 110, cx + cw, cut - 200); ctx.lineTo(cx + cw, cut + 14); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = lg(cx + cw*.3, 0, cx + cw, 0, [[0, 'rgba(255,255,255,0)'], [1, 'rgba(255,255,255,.7)']]); ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(cx + cw*.3, cut + 14); ctx.bezierCurveTo(cx + cw*.55, cut - 70, cx + cw*.78, cut - 110, cx + cw, cut - 200); ctx.stroke();
  ctx.fillStyle = 'rgba(90,205,255,.22)'; ctx.beginPath(); ctx.moveTo(cx + cw*.5, cut + 14); ctx.bezierCurveTo(cx + cw*.7, cut - 36, cx + cw*.86, cut - 56, cx + cw, cut - 96); ctx.lineTo(cx + cw, cut + 14); ctx.closePath(); ctx.fill();
  // ---- khung trắng phía dưới (bo tròn hai góc trên)
  ctx.fillStyle = lg(0, cut, 0, cb, [[0, '#FFFFFF'], [.65, '#F1F7FF'], [1, '#D9E9FF']]);
  ctx.beginPath(); ctx.moveTo(cx, cb); ctx.lineTo(cx, cut + 36); ctx.arcTo(cx, cut, cx + 36, cut, 36); ctx.lineTo(cx + cw - 36, cut); ctx.arcTo(cx + cw, cut, cx + cw, cut + 36, 36); ctx.lineTo(cx + cw, cb); ctx.closePath(); ctx.fill();
  // ---- sóng chân thẻ + đường vàng
  var wt = L.waveTop;
  ctx.fillStyle = lg(cx, cb - 140, cx + cw, cb, [[0, '#55B0FF'], [.5, '#1F82EA'], [1, '#0A4DB5']]); ctx.beginPath(); ctx.moveTo(cx, wt + 40); ctx.bezierCurveTo(cx + cw*.22, wt - 8, cx + cw*.5, wt + 64, cx + cw*.78, wt + 30); ctx.bezierCurveTo(cx + cw*.88, wt + 16, cx + cw*.95, wt + 4, cx + cw, wt - 6); ctx.lineTo(cx + cw, cb); ctx.lineTo(cx, cb); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.65)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(cx, wt + 40); ctx.bezierCurveTo(cx + cw*.22, wt - 8, cx + cw*.5, wt + 64, cx + cw*.78, wt + 30); ctx.bezierCurveTo(cx + cw*.88, wt + 16, cx + cw*.95, wt + 4, cx + cw, wt - 6); ctx.stroke();
  ctx.fillStyle = 'rgba(6,50,130,.55)'; ctx.beginPath(); ctx.moveTo(cx, wt + 74); ctx.bezierCurveTo(cx + cw*.25, wt + 34, cx + cw*.55, wt + 96, cx + cw, wt + 36); ctx.lineTo(cx + cw, cb); ctx.lineTo(cx, cb); ctx.closePath(); ctx.fill();
  ctx.save(); ctx.shadowColor = 'rgba(255,214,120,.8)'; ctx.shadowBlur = 10; ctx.lineWidth = 4.5; ctx.lineCap = 'round'; ctx.strokeStyle = lg(cx, 0, cx + cw, 0, [[0, 'rgba(255,214,120,0)'], [.4, '#F6C968'], [.75, '#FFE7A6'], [1, 'rgba(255,214,120,0)']]); ctx.beginPath(); ctx.moveTo(cx, wt + 70); ctx.bezierCurveTo(cx + cw*.25, wt + 30, cx + cw*.55, wt + 92, cx + cw, wt + 32); ctx.stroke(); ctx.restore();
  // ---- cúp
  // ảnh cúp (trophy-photo.webp) nếu đã tải được; không có thì vẽ cúp bằng nét như cũ
  // chưa đạt (không phải thi thử): ảnh "Chưa đạt" (fail-photo.webp) thay cho cúp
  // bài có điểm tuân thủ (không phải thi thử): huy hiệu "N điểm tuân thủ" thay cho cúp / ảnh chưa đạt
  var failArt = d.passed === false && !d.practice && d.failImg && d.failImg.width;
  if (L.comp){ /* huy hiệu điểm tuân thủ được vẽ ở chỗ ô tròn % (bên dưới) */ }
  else if (failArt){ var fW = 250, fH = fW * d.failImg.height / d.failImg.width; ctx.drawImage(d.failImg, cx + cw - 124 - fW / 2, L.cy + 214 + 150 - fH, fW, fH); }

  // ---- tiêu đề + nhãn trạng thái
  var xh = P + 10;
  rr(xh, cy + 58, 5, 28, 3); ctx.fillStyle = lg(0, cy + 58, 0, cy + 86, [[0, '#8FE3FF'], [1, '#2BA8FF']]); ctx.fill();
  txt('KẾT QUẢ BÀI KIỂM TRA', xh + 20, cy + 80, 21, 500, 'rgba(255,255,255,.85)', 'left', 2.2);
  L.titleLines.forEach(function(l, i){ txt(l, xh, cy + 134 + i*44, 32, 700, '#fff'); });
  var pill;
  if (d.practice) pill = { a:'THI THỬ', b:'Không chính thức', c1:'rgba(246,200,95,.34)', c2:'rgba(240,169,58,.2)', bd:'#FFD98A', ic:'#F0A93A', mark:'!', col:'#FFF3D0' };
  else if (neutral) pill = { a:'ĐÃ HOÀN THÀNH', b:'', c1:'rgba(60,215,120,.4)', c2:'rgba(30,170,100,.22)', bd:'#7CF2A2', ic:'#2FCB79', mark:'ok', col:'#FFFFFF' };
  else if (d.passed) pill = { a:'ĐẠT', b: d.passScore ? 'Ngưỡng đạt ' + d.passScore + '%' : '', c1:'rgba(60,215,120,.4)', c2:'rgba(30,170,100,.22)', bd:'#7CF2A2', ic:'#2FCB79', mark:'ok', col:'#FFFFFF' };
  else pill = { a:'CHƯA ĐẠT', b: d.passScore ? 'Ngưỡng đạt ' + d.passScore + '%' : '', c1:'rgba(255,120,95,.38)', c2:'rgba(230,80,60,.22)', bd:'#FFA592', ic:'#F0603F', mark:'!', col:'#FFFFFF' };
  var wa = width(pill.a, '800 21px ' + F, 1.2), wb = pill.b ? width(pill.b, '600 18px ' + F) : 0, pw = 62 + wa + (pill.b ? 26 + wb : 0) + 24, py = L.pillY;
  ctx.save(); ctx.shadowColor = pill.bd; ctx.shadowBlur = 16; rr(xh, py, pw, 48, 24); ctx.fillStyle = lg(xh, 0, xh + pw, 0, [[0, pill.c1], [1, pill.c2]]); ctx.fill(); ctx.restore(); rr(xh, py, pw, 48, 24); ctx.fillStyle = lg(0, py, 0, py + 48, [[0, 'rgba(255,255,255,.2)'], [.5, 'rgba(255,255,255,0)']]); ctx.fill(); ctx.strokeStyle = pill.bd; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.beginPath(); ctx.arc(xh + 29, py + 24, 15, 0, Math.PI*2); ctx.fillStyle = pill.ic; ctx.fill();
  if (pill.mark === 'ok') icCheck(xh + 29, py + 24, 22, '#fff', 3.6); else txt(pill.mark, xh + 29, py + 32, 22, 800, '#fff', 'center');
  txt(pill.a, xh + 54, py + 32, 21, 800, pill.col, 'left', 1.2);
  if (pill.b){ txt('|', xh + 54 + wa + 12, py + 31, 20, 400, 'rgba(255,255,255,.55)'); txt(pill.b, xh + 54 + wa + 26, py + 31, 18, 600, 'rgba(255,255,255,.92)'); }
  // ---- huy hiệu điểm tuân thủ (nếu có) hoặc vòng tỉ lệ đúng
  var rx = L.ringCX, ry = L.ringCY, Rr = L.ringR;
  if (L.comp){
    var cI = d.compImg, cH = 2 * L.ringO + 36, cW = cH * cI.width / cI.height; if (cW > 2 * L.ringO + 40){ cW = 2 * L.ringO + 40; cH = cW * cI.height / cI.width; }
    ctx.save(); ctx.shadowColor = 'rgba(0,20,80,.45)'; ctx.shadowBlur = 26; ctx.shadowOffsetY = 12; ctx.drawImage(cI, rx - cW / 2, ry - cH / 2, cW, cH); ctx.restore();
  } else {
    // vòng tỉ lệ đúng: màu theo mốc điểm, phát sáng + bụi sáng + đốm lấp lánh (đúng 100% rực rỡ nhất, 70-99% dịu hơn; dưới 70% vòng trơn, không lấp lánh)
    var rcol = tier === 'sc-red' ? ['#FF9C8E', '#F0594F'] : tier === 'sc-yellow' ? ['#FFD98A', '#F0A93A'] : tier === 'sc-blue' ? ['#A8D2FF', '#3B82F6'] : ['#7AE8B4', '#14A558'], rw = 20;
    var shine = pct >= 70, hi = pct >= 90;
    var gc = hi ? '40,230,200' : tier === 'sc-red' ? '255,130,110' : tier === 'sc-yellow' ? '255,200,90' : '110,185,255';
    if (shine){
      // Vòng mảnh phát sáng; từ 90% chuyển màu xanh lá -> xanh ngọc theo chiều kim đồng hồ, dưới 90% dùng màu của mốc điểm
      var srw = 16, a1s = -Math.PI/2 + Math.PI*2*Math.max(pct, 2)/100, full = pct >= 100;
      ctx.fillStyle = rg(rx, ry, Rr - 20, Rr + 46, [[0, 'rgba(' + gc + ',0)'], [.45, 'rgba(' + gc + ',' + (full ? .16 : .11) + ')'], [1, 'rgba(' + gc + ',0)']]);
      ctx.beginPath(); ctx.arc(rx, ry, Rr + 46, 0, Math.PI*2); ctx.fill();
      ctx.fillStyle = 'rgba(4,28,86,.55)'; ctx.beginPath(); ctx.arc(rx, ry, Rr - srw / 2, 0, Math.PI*2); ctx.fill();
      ctx.lineWidth = srw; ctx.lineCap = 'round'; ctx.strokeStyle = 'rgba(255,255,255,.13)'; ctx.beginPath(); ctx.arc(rx, ry, Rr, 0, Math.PI*2); ctx.stroke();
      var ringGrad;
      if (!hi) ringGrad = lg(rx - Rr, ry - Rr, rx + Rr, ry + Rr, [[0, rcol[0]], [1, rcol[1]]]);
      else if (ctx.createConicGradient){ ringGrad = ctx.createConicGradient(-Math.PI/2, rx, ry);
        [[0, '#C8FAD0'], [.1, '#A6F27A'], [.24, '#C2F23C'], [.34, '#9BEF3E'], [.46, '#4EE68E'], [.58, '#24DCC4'], [.72, '#18D0EC'], [.86, '#2EE3D6'], [1, '#C8FAD0']].forEach(function(c){ ringGrad.addColorStop(c[0], c[1]); }); }
      else ringGrad = lg(rx + Rr, ry - Rr, rx - Rr, ry + Rr, [[0, '#8EF27A'], [.5, '#43E6A4'], [1, '#1FCFE8']]);
      ctx.save(); ctx.shadowColor = hi ? 'rgba(70,240,190,.95)' : 'rgba(' + gc + ',.95)'; ctx.shadowBlur = full ? 30 : 21; ctx.strokeStyle = ringGrad; ctx.lineCap = full ? 'butt' : 'round';
      ctx.beginPath(); ctx.arc(rx, ry, Rr, -Math.PI/2, full ? Math.PI * 1.5 : a1s); ctx.stroke(); ctx.shadowBlur = 0;
      ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(255,255,255,.28)'; ctx.beginPath(); ctx.arc(rx, ry, Rr + 1, -Math.PI/2, full ? Math.PI * 1.5 : a1s); ctx.stroke(); ctx.restore(); // lõi sáng giữa vòng (hiệu ứng ống phát sáng)
      ctx.save(); ctx.lineWidth = 1.6; ctx.strokeStyle = 'rgba(255,255,255,.38)'; ctx.beginPath(); ctx.arc(rx, ry, Rr + srw / 2 - 2.5, -Math.PI/2, full ? Math.PI * 1.5 : a1s); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,.22)'; ctx.beginPath(); ctx.arc(rx, ry, Rr - srw / 2 + 2.5, -Math.PI/2, full ? Math.PI * 1.5 : a1s); ctx.stroke(); ctx.restore();
      // bụi sáng thưa, dày hơn ở phía trên-phải (cố định, ảnh trình duyệt và máy chủ giống nhau)
      var sd = 11; var rnd = function(){ sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
      for (var di = 0; di < (full ? 46 : 26); di++){
        var top = di < 30, ang = top ? -Math.PI * (.62 - rnd() * .62) : rnd() * Math.PI * 2, dist = Rr + 12 + rnd() * (top ? 48 : 30), dr = .5 + rnd() * 1.5, al = .25 + rnd() * .55;
        var dx = rx + Math.cos(ang) * dist, dy = ry + Math.sin(ang) * dist;
        ctx.fillStyle = rg(dx, dy, 0, dr * 2.2, [[0, 'rgba(240,255,250,' + al + ')'], [1, 'rgba(150,255,230,0)']]); ctx.beginPath(); ctx.arc(dx, dy, dr * 2.2, 0, Math.PI*2); ctx.fill();
      }
      // chớp sáng kiểu ánh đèn (lens flare): lõi trắng + quầng + các tia mảnh thuôn hai đầu
      var glint = function(ang, s, rays){
        var x = rx + Math.cos(ang) * Rr, y = ry + Math.sin(ang) * Rr;
        ctx.save(); ctx.translate(x, y);
        ctx.fillStyle = rg(0, 0, 0, s * 1.7, [[0, 'rgba(255,255,255,1)'], [.22, 'rgba(250,255,230,.85)'], [.5, hi ? 'rgba(200,255,150,.32)' : 'rgba(' + gc + ',.32)'], [1, hi ? 'rgba(150,255,170,0)' : 'rgba(' + gc + ',0)']]);
        ctx.beginPath(); ctx.arc(0, 0, s * 1.7, 0, Math.PI*2); ctx.fill();
        rays.forEach(function(r){
          ctx.save(); ctx.rotate(r[0] * Math.PI / 180); var L = s * r[1], w = s * r[2];
          ctx.fillStyle = lg(-L, 0, L, 0, [[0, 'rgba(255,255,255,0)'], [.5, 'rgba(255,255,255,' + r[3] + ')'], [1, 'rgba(255,255,255,0)']]);
          ctx.beginPath(); ctx.moveTo(-L, 0); ctx.quadraticCurveTo(0, -w, L, 0); ctx.quadraticCurveTo(0, w, -L, 0); ctx.fill(); ctx.restore();
        });
        ctx.fillStyle = 'rgba(255,255,255,1)'; ctx.beginPath(); ctx.arc(0, 0, s * .28, 0, Math.PI*2); ctx.fill();
        ctx.restore();
      };
      // Đúng 100% mới có chớp sáng lớn; dưới 100% hai chớp nhỏ hơn, chỉ đặt trên phần vòng đã tô
      if (!full){ if (pct >= 14) glint(-Math.PI * .26, 22, [[-42, 2, .065, .8], [48, 1.35, .05, .65], [0, 1, .035, .4], [90, 1, .035, .4]]); if (pct >= 63) glint(Math.PI * .73, 12, [[-42, 1.6, .045, .5], [48, 1, .035, .35]]); }
      else {
      glint(-Math.PI * .26, 30, [[-42, 2.3, .08, .95], [48, 1.6, .065, .85], [0, 1.3, .04, .6], [90, 1.3, .04, .6], [-18, .95, .03, .45], [-66, .95, .03, .45], [22, .75, .025, .35], [70, .75, .025, .35]]);
      glint(Math.PI * .73, 18, [[-42, 1.8, .05, .65], [48, 1.1, .04, .45]]);
      }
    } else {
      ctx.fillStyle = 'rgba(6,36,100,.32)'; ctx.beginPath(); ctx.arc(rx, ry, Rr - rw / 2, 0, Math.PI*2); ctx.fill();
      ctx.lineWidth = rw; ctx.lineCap = 'round'; ctx.strokeStyle = 'rgba(255,255,255,.16)'; ctx.beginPath(); ctx.arc(rx, ry, Rr, 0, Math.PI*2); ctx.stroke();
      if (pct > 0){ var a1 = -Math.PI/2 + Math.PI*2*Math.max(pct, 2)/100; ctx.strokeStyle = lg(rx - Rr, ry - Rr, rx + Rr, ry + Rr, [[0, rcol[0]], [1, rcol[1]]]); ctx.beginPath(); ctx.arc(rx, ry, Rr, -Math.PI/2, a1); ctx.stroke(); }
    }
    txt(pct + '%', rx, ry + 24, 70, 800, '#fff', 'center');
    txt('tỉ lệ đúng', rx, ry + 60, 20, 600, 'rgba(255,255,255,.85)', 'center');
  }
  // ---- đường ngăn dọc + thông tin người làm bài
  ctx.strokeStyle = 'rgba(255,255,255,.3)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(L.divX, ry - 124); ctx.lineTo(L.divX, ry + 124); ctx.stroke();
  var nx = L.nx, ny = L.textTop + L.nameFont;
  L.nameLines.forEach(function(l, i){ txt(l, nx, ny + i*(L.nameFont + 8), L.nameFont, 800, '#fff'); });
  ny += (L.nameLines.length - 1) * (L.nameFont + 8);
  if (d.code){ ny += 48; icPerson(nx + 14, ny - 8, 26, '#8FD6FF'); txt('Mã NV: ' + d.code, nx + 42, ny, 22, 500, 'rgba(235,245,255,.95)'); }
  if (d.manager){ ny += 36; icGroup(nx + 14, ny - 8, 20, '#8FD6FF'); ctx.font = '500 22px ' + F; var full = 'Quản lí: ' + d.manager, mg = full, avail = R - nx - 42; if (ctx.measureText(mg).width > avail){ while (ctx.measureText(mg + '…').width > avail && mg.length > 12) mg = mg.slice(0, -1); mg = mg.replace(/\s+$/, '') + '…'; } txt(mg, nx + 42, ny, 22, 500, 'rgba(235,245,255,.95)'); }
  var sb = L.textTop + L.scoreDY, st = (d.score != null ? d.score : '–') + '/' + (d.total != null ? d.total : '–');
  txt(st, nx, sb, 58, 800, '#fff'); var w1 = width(st, '800 58px ' + F); txt('câu đúng', nx + w1 + 14, sb, 26, 500, 'rgba(255,255,255,.9)');
  if (L.hasBar){
    var bw = R - nx, bx2 = nx, byy = sb + 25, bh = 22, segs = [[d.score || 0, null], [d.wrong, '#FF6B5E'], [d.blank, 'rgba(255,255,255,.5)']];
    rr(nx, byy, bw, bh, 11); ctx.fillStyle = 'rgba(4,34,100,.55)'; ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,.22)'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.save(); ctx.shadowColor = 'rgba(60,210,140,.4)'; ctx.shadowBlur = 16; rr(nx + 1, byy + 1, bw - 2, bh - 2, 10); ctx.clip();
    segs.forEach(function(sg){ var w2 = bw * sg[0] / d.total; if (w2 > 0){ ctx.fillStyle = sg[1] || lg(nx, 0, nx + bw, 0, [[0, '#4BD79A'], [1, '#14A558']]); ctx.fillRect(bx2, byy, w2, bh); bx2 += w2; } });
    ctx.fillStyle = lg(0, byy, 0, byy + bh, [[0, 'rgba(255,255,255,.5)'], [.55, 'rgba(255,255,255,.06)'], [1, 'rgba(0,60,20,.18)']]); ctx.fillRect(nx, byy, bw, bh);
    ctx.restore();
    var t1 = 'Sai: ' + d.wrong, t2 = 'Bỏ trống: ' + d.blank, wsa = width(t1, '500 21px ' + F);
    txt(t1, nx, sb + 80, 21, 500, 'rgba(255,255,255,.92)'); ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(nx + wsa + 16, sb + 64); ctx.lineTo(nx + wsa + 16, sb + 84); ctx.stroke(); txt(t2, nx + wsa + 32, sb + 80, 21, 500, 'rgba(255,255,255,.92)');
    if (L.comp){ var wsb = width(t2, '500 21px ' + F), px = nx + wsa + 32 + wsb + 16; ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(px, sb + 64); ctx.lineTo(px, sb + 84); ctx.stroke(); txt('Tỉ lệ đúng: ' + pct + '%', px + 16, sb + 80, 21, 700, '#fff'); }
  } else if (L.comp){ txt('Tỉ lệ đúng: ' + pct + '%', nx, sb + 52, 24, 700, '#fff'); }
  if (L.awayLine){ var ayb = L.hasBar ? sb + 116 : sb + 56, al = 'Số lần rời khỏi màn hình khi đang làm bài: ', aw0 = width(al, '500 19px ' + F); txt(al, nx, ayb, 19, 500, 'rgba(255,255,255,.88)'); txt(d.away + ' lần' + (d.awayText ? ' (' + d.awayText + ')' : ''), nx + aw0, ayb, 19, 800, '#FFA89B'); }
  // ---- chỉ số phụ (khung trắng)
  var cols = [];
  if (d.compliance != null) cols.push(['target', d.compliance + ' điểm', d.practice ? 'Tuân thủ nếu thi thật' : 'Điểm tuân thủ', '#A35F0B']);
  if (d.clock) cols.push(['clock', d.clock, 'Thời gian làm bài', INK]);
  if (d.compliance == null && d.avgSec != null) cols.push(['timer', d.avgSec + ' giây', 'Trung bình mỗi câu', INK]);
  if (d.submittedText){ var sp = d.submittedText.split(' '); cols.push(['cal', sp[0], 'Nộp bài: ' + (sp[1] || ''), INK]); }
  cols = cols.slice(0, 3);
  var sx0 = cx + 40, cwid = (cw - 80) / Math.max(1, cols.length);
  cols.forEach(function(c, i){
    var mx = sx0 + cwid*i + cwid/2;
    if (i){ ctx.strokeStyle = SC.LINE; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(sx0 + cwid*i, L.iconY - 34); ctx.lineTo(sx0 + cwid*i, L.labY + 12); ctx.stroke(); }
    (c[0] === 'target' ? icTarget : c[0] === 'clock' ? icClock : c[0] === 'timer' ? icTimer : icCal)(mx, L.iconY, 46, '#1B6FE8');
    var size = 40; while (size > 26 && width(c[1], '800 ' + size + 'px ' + F) > cwid - 40) size -= 2;
    txt(c[1], mx, L.valY, size, 800, c[3], 'center'); txt(c[2], mx, L.labY, 22, 500, MUTED, 'center');
  });
  ctx.strokeStyle = SC.LINE; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(cx + 44, L.sepY); ctx.lineTo(cx + cw - 44, L.sepY); ctx.stroke();
  // ---- xác thực
  var vx = cx + 42, vw = (d.qr ? L.qrX - 28 : cx + cw - 42) - vx;
  ctx.save(); ctx.shadowColor = 'rgba(10,60,140,.12)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 4; rr(vx, L.vpY, vw, L.vpH, 27); ctx.fillStyle = lg(vx, 0, vx + vw, 0, [[0, '#E1F4E8'], [1, '#EEF4FB']]); ctx.fill(); ctx.restore();
  ctx.beginPath(); ctx.arc(vx + 34, L.vpY + 27, 20, 0, Math.PI*2); ctx.fillStyle = lg(vx + 14, L.vpY + 7, vx + 54, L.vpY + 47, [[0, '#2BBE5E'], [1, '#12923F']]); ctx.fill(); icCheck(vx + 34, L.vpY + 28, 26, '#fff', 4.2);
  var vt = 'Đã xác thực bởi hệ thống lúc ' + d.stampText, vs = 25; while (vs > 18 && width(vt, '700 ' + vs + 'px ' + F) > vw - 86) vs -= 1;
  txt(vt, vx + 66, L.vpY + 27 + vs*0.35, vs, 700, SC.INK);
  txt('Người gửi xác nhận đã xem và đồng ý với kết quả bài kiểm tra.', cx + 66, L.noteY, 21, 500, '#2B3F66');
  icLink(cx + 80, L.linkY - 7, 26, SC.BRAND);
  var lt = d.qr ? 'Quét QR để xem bản gốc' : 'Mã minh chứng ' + (d.proof || ''), lw0 = width(lt, '600 21px ' + F);
  txt(lt, cx + 106, L.linkY, 21, 600, SC.BRAND); txt('·', cx + 106 + lw0 + 14, L.linkY, 21, 700, SC.BRAND); txt(d.host, cx + 106 + lw0 + 30, L.linkY, 21, 700, SC.BRAND);
  var qrBox = null;
  if (d.qr){
    var qs = L.qrS, qx = L.qrX, qy = L.qrY; qrBox = { x: qx, y: qy, w: qs, h: qs };
    ctx.save(); ctx.shadowColor = 'rgba(10,60,140,.22)'; ctx.shadowBlur = 20; ctx.shadowOffsetY = 6; rr(qx, qy, qs, qs, 22); ctx.fillStyle = '#fff'; ctx.fill(); ctx.restore();
    rr(qx, qy, qs, qs, 22); ctx.lineWidth = 2; ctx.strokeStyle = '#D2E0F2'; ctx.stroke();
    var n = d.qr.length, cell = Math.max(2, Math.floor((qs - 30) / n)), o = (qs - cell*n) / 2;
    ctx.fillStyle = INK; for (var qr = 0; qr < n; qr++) for (var qc = 0; qc < n; qc++) if (d.qr[qr][qc]) ctx.fillRect(qx + o + qc*cell, qy + o + qr*cell, cell, cell);
  }
  // ---- dòng giới thiệu nền tảng: một dòng chữ nhỏ, mờ, giữa dải sóng xanh dưới cùng (dưới đường vàng)
  txt('Nền tảng kiểm tra và đánh giá năng lực trực tuyến tích hợp AI dành cho đội ngũ Kinh doanh Kênh GT.', cx + cw / 2, cb - 13, 13, 500, 'rgba(255,255,255,.72)', 'center');
  // ---- thi thử: hoa văn chìm chỉ ở khung trắng, không phủ lên mã QR
  if (d.practice){
    ctx.save(); ctx.beginPath(); ctx.rect(cx, cut + 6, cw, L.waveTop - cut - 6);
    if (qrBox) ctx.rect(qrBox.x - 6, qrBox.y - 6, qrBox.w + 12, qrBox.h + 12);
    try { ctx.clip('evenodd'); } catch (e) { ctx.clip(); }
    ctx.fillStyle = 'rgba(201,138,27,.08)'; ctx.font = '800 26px ' + F; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (var ty = cut - 20, row = 0; ty < L.waveTop + 80; ty += 150, row++) for (var tx = cx - 40 + (row % 2 ? 140 : 0); tx < cx + cw + 80; tx += 280){ ctx.save(); ctx.translate(tx, ty); ctx.rotate(-0.42); ctx.fillText('T H I   T H Ử', 0, 0); ctx.restore(); }
    ctx.restore();
  }
  ctx.restore();
  // viền sáng quanh thẻ
  rr(cx + 1.5, cy + 1.5, cw - 3, cb - cy - 3, 37); ctx.lineWidth = 3; ctx.strokeStyle = lg(0, cy, 0, cb, [[0, 'rgba(130,220,255,.95)'], [1, 'rgba(70,160,255,.85)']]); ctx.stroke();
}
  return { SC: SC, height: shareCardHeight, draw: drawShareCard };
};
