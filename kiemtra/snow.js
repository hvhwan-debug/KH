/* Tuyết rơi mùa Giáng sinh cho toàn hệ thống. Nhẹ (canvas, tự dừng khi tab ẩn), không chặn thao tác (pointer-events:none),
   tôn trọng "giảm chuyển động" của máy. Nút ❄ góc trái dưới để tắt/bật (nhớ lựa chọn). */
(function(){
  'use strict';
  if (window.__snow) return; window.__snow = 1;
  var KEY = 'kh-snow-off', off = false;
  try { off = localStorage.getItem(KEY) === '1'; } catch (e) {}
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce) return;
  var cv = document.createElement('canvas'), ctx = cv.getContext('2d');
  cv.setAttribute('aria-hidden', 'true');
  cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:100';
  var W = 0, H = 0, dpr = 1, flakes = [], raf = 0, last = 0, sprite = null;
  function mkSprite(){
    var s = 32, c = document.createElement('canvas'); c.width = c.height = s;
    var g = c.getContext('2d'), gr = g.createRadialGradient(s/2, s/2, 0, s/2, s/2, s/2);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.5, 'rgba(255,255,255,.95)'); gr.addColorStop(.72, 'rgba(150,195,245,.75)'); gr.addColorStop(1, 'rgba(150,195,245,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(s/2, s/2, s/2, 0, 6.2832); g.fill(); return c;
  }
  function count(){ return Math.max(24, Math.min(90, Math.round(W / 18))); }
  function make(init){
    return { x: Math.random() * W, y: init ? Math.random() * H : -10 - Math.random() * 40,
      r: 2.5 + Math.random() * 4.5, v: 22 + Math.random() * 38, sw: 8 + Math.random() * 22, ph: Math.random() * 6.28, sp: .4 + Math.random() * .9, o: .45 + Math.random() * .5 };
  }
  function resize(){
    dpr = Math.min(2, window.devicePixelRatio || 1); W = window.innerWidth; H = window.innerHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var n = count(); while (flakes.length < n) flakes.push(make(true)); flakes.length = n;
  }
  function frame(t){
    raf = requestAnimationFrame(frame);
    var dt = Math.min(.05, (t - last) / 1000 || .016); last = t;
    ctx.clearRect(0, 0, W, H);
    for (var i = 0; i < flakes.length; i++) {
      var f = flakes[i]; f.y += f.v * dt; f.ph += f.sp * dt;
      var x = f.x + Math.sin(f.ph) * f.sw;
      if (f.y > H + 10) { flakes[i] = make(false); continue; }
      ctx.globalAlpha = f.o; var d = f.r * 2; ctx.drawImage(sprite, x - f.r, f.y - f.r, d, d);
    }
    ctx.globalAlpha = 1;
  }
  function start(){ if (raf || off || document.hidden) return; last = performance.now(); raf = requestAnimationFrame(frame); }
  function stop(){ if (raf) cancelAnimationFrame(raf); raf = 0; ctx.clearRect(0, 0, W, H); }
  function init(){
    sprite = mkSprite(); document.body.appendChild(cv); resize();
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', function(){ if (document.hidden) { if (raf) cancelAnimationFrame(raf); raf = 0; } else start(); });
    var b = document.createElement('button'); b.type = 'button';
    function label(){ b.textContent = '❄'; b.title = off ? 'Bật tuyết rơi' : 'Tắt tuyết rơi'; b.setAttribute('aria-label', b.title); b.style.opacity = off ? '.45' : '1'; }
    b.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:101;width:34px;height:34px;border-radius:50%;border:1px solid #cfe2fb;background:rgba(255,255,255,.92);color:#2a7de1;font-size:17px;line-height:1;cursor:pointer;box-shadow:0 4px 12px rgba(20,70,150,.18);padding:0;display:grid;place-items:center';
    label();
    b.onclick = function(){ off = !off; try { localStorage.setItem(KEY, off ? '1' : '0'); } catch (e) {} label(); if (off) stop(); else start(); };
    document.body.appendChild(b);
    start();
  }
  if (document.body) init(); else document.addEventListener('DOMContentLoaded', init);
})();
