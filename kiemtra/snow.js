/* Tuyết rơi mùa Giáng sinh cho toàn hệ thống. Nhẹ (canvas, tự dừng khi tab ẩn), không chặn thao tác (pointer-events:none),
   tôn trọng "giảm chuyển động" của máy. Nút ❄ góc trái dưới để tắt/bật (nhớ lựa chọn). */
(function(){
  'use strict';
  if (window.__snow) return; window.__snow = 1;
  var END = Date.UTC(2026, 11, 25, 17, 0, 0); // 00:00 ngày 26/12/2026 (giờ Việt Nam, UTC+7): hết hạn thì tự kết thúc
  if (Date.now() >= END) return;
  var KEY = 'kh-snow-off', off = false;
  try { off = localStorage.getItem(KEY) === '1'; } catch (e) {}
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce) return;
  var cv = document.createElement('canvas'), ctx = cv.getContext('2d');
  cv.setAttribute('aria-hidden', 'true');
  cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:100';
  var W = 0, H = 0, dpr = 1, flakes = [], raf = 0, last = 0, chk = 0, btn = null;
  var sprites = [];
  function mkFlake(kind){ // bông tuyết 6 cánh: trắng, có viền sáng xanh nhạt để nhìn rõ cả trên nền sáng
    var S = 64, c = document.createElement('canvas'); c.width = c.height = S; var g = c.getContext('2d');
    g.translate(S / 2, S / 2); g.lineCap = 'round';
    for (var pass = 0; pass < 2; pass++) {
      g.strokeStyle = pass ? '#ffffff' : 'rgba(90,150,225,.95)'; g.lineWidth = pass ? 3 : 6;
      for (var i = 0; i < 6; i++) {
        g.save(); g.rotate(i * Math.PI / 3); g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -26);
        if (kind !== 2) { var y = kind === 0 ? -15 : -18, l = kind === 0 ? 8 : 6; g.moveTo(0, y); g.lineTo(-l, y - l); g.moveTo(0, y); g.lineTo(l, y - l); }
        if (kind === 1) { g.moveTo(0, -9); g.lineTo(-4, -13); g.moveTo(0, -9); g.lineTo(4, -13); }
        g.stroke(); g.restore();
      }
    }
    return c;
  }
  function mkDot(){ // hạt tuyết nhỏ mềm
    var S = 24, c = document.createElement('canvas'); c.width = c.height = S; var g = c.getContext('2d');
    g.shadowColor = 'rgba(90,150,225,.9)'; g.shadowBlur = 4; g.fillStyle = '#fff'; g.beginPath(); g.arc(S / 2, S / 2, 5, 0, 6.2832); g.fill(); return c;
  }
  function count(){ return W < 640 ? 16 : Math.max(24, Math.min(70, Math.round(W / 24))); }
  function scale(){ return W < 640 ? .62 : 1; }
  function make(init){
    var dot = Math.random() < .4;
    return { x: Math.random() * W, y: init ? Math.random() * H : -20 - Math.random() * 40, dot: dot, k: (Math.random() * 3) | 0,
      r: (dot ? 2 + Math.random() * 2.2 : 6 + Math.random() * 6) * scale(), v: 24 + Math.random() * 40, sw: 8 + Math.random() * 22, ph: Math.random() * 6.28, sp: .4 + Math.random() * .9,
      rot: Math.random() * 6.28, rs: (Math.random() - .5) * .9, o: .7 + Math.random() * .3 };
  }
  function resize(){
    dpr = Math.min(2, window.devicePixelRatio || 1); W = window.innerWidth; H = window.innerHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var n = count(); while (flakes.length < n) flakes.push(make(true)); flakes.length = n;
  }
  function frame(t){
    raf = requestAnimationFrame(frame);
    if (t - chk > 60000) { chk = t; if (Date.now() >= END) { stop(); cv.remove(); if (btn) btn.remove(); return; } }
    var dt = Math.min(.05, (t - last) / 1000 || .016); last = t;
    ctx.clearRect(0, 0, W, H);
    for (var i = 0; i < flakes.length; i++) {
      var f = flakes[i]; f.y += f.v * dt; f.ph += f.sp * dt;
      var x = f.x + Math.sin(f.ph) * f.sw;
      if (f.y > H + 10) { flakes[i] = make(false); continue; }
      ctx.globalAlpha = f.o; var d = f.r * 2;
      if (f.dot) ctx.drawImage(sprites[3], x - f.r * 2.4, f.y - f.r * 2.4, f.r * 4.8, f.r * 4.8);
      else { f.rot += f.rs * dt; ctx.save(); ctx.translate(x, f.y); ctx.rotate(f.rot); ctx.drawImage(sprites[f.k], -f.r, -f.r, d, d); ctx.restore(); }
    }
    ctx.globalAlpha = 1;
  }
  function start(){ if (raf || off || document.hidden) return; last = performance.now(); raf = requestAnimationFrame(frame); }
  function stop(){ if (raf) cancelAnimationFrame(raf); raf = 0; ctx.clearRect(0, 0, W, H); }
  function init(){
    sprites = [mkFlake(0), mkFlake(1), mkFlake(2), mkDot()]; document.body.appendChild(cv); resize();
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', function(){ if (document.hidden) { if (raf) cancelAnimationFrame(raf); raf = 0; } else start(); });
    var b = btn = document.createElement('button'); b.type = 'button';
    function label(){ b.textContent = '❄'; b.title = off ? 'Bật tuyết rơi' : 'Tắt tuyết rơi'; b.setAttribute('aria-label', b.title); b.style.opacity = off ? '.45' : '1'; }
    b.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:101;width:34px;height:34px;border-radius:50%;border:1px solid #cfe2fb;background:rgba(255,255,255,.92);color:#2a7de1;font-size:17px;line-height:1;cursor:pointer;box-shadow:0 4px 12px rgba(20,70,150,.18);padding:0;display:grid;place-items:center';
    label();
    b.onclick = function(){ off = !off; try { localStorage.setItem(KEY, off ? '1' : '0'); } catch (e) {} label(); if (off) stop(); else start(); };
    document.body.appendChild(b);
    start();
  }
  if (document.body) init(); else document.addEventListener('DOMContentLoaded', init);
})();
