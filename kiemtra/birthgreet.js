/* Popup chúc mừng sinh nhật cho nhân viên vào hệ thống đúng ngày sinh.
   Gọi: BirthGreet.show({ who:'Anh Hoan', hon:'Anh' })  (máy chủ chỉ trả `bday` khi hôm nay đúng ngày + tháng sinh, theo giờ Việt Nam).
   Mỗi người chỉ hiện 1 lần/ngày trên thiết bị này. Dùng ảnh minh hoạ của email chúc mừng (bd-title.png, bd-illus.png). */
(function(){
  if (window.BirthGreet) return;
  var open = false;
  function today(){ try { return new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10); } catch (e) { return ''; } }
  function seen(w){ try { return localStorage.getItem('kh_bgreet') === today() + '|' + w; } catch (e) { return false; } }
  function mark(w){ try { localStorage.setItem('kh_bgreet', today() + '|' + w); } catch (e) {} }
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return { '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]; }); }
  function css(){
    if (document.getElementById('kbgCss')) return;
    var st = document.createElement('style'); st.id = 'kbgCss';
    st.textContent =
      '.kbg-ov{position:fixed;inset:0;z-index:2147483100;display:grid;place-items:center;padding:16px;background:rgba(8,28,70,.55);-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px);font-family:"Be Vietnam Pro",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;animation:kbgIn .25s ease}' +
      '@keyframes kbgIn{from{opacity:0}to{opacity:1}}@keyframes kbgPop{from{opacity:0;transform:translateY(14px) scale(.96)}to{opacity:1;transform:none}}' +
      '.kbg-cv{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}' +
      '.kbg-card{position:relative;width:100%;max-width:560px;max-height:calc(100vh - 32px);overflow:auto;background:linear-gradient(180deg,#F4F9FF 0%,#E3F0FF 100%);border-radius:26px;padding:26px 26px 22px;box-shadow:0 30px 70px -18px rgba(5,25,70,.6);color:#1E2B45;text-align:center;animation:kbgPop .4s cubic-bezier(.2,.9,.3,1.1)}' +
      '.kbg-x{position:absolute;top:10px;right:10px;width:38px;height:38px;border:0;border-radius:50%;background:rgba(255,255,255,.8);color:#5D6F8E;font-size:22px;line-height:1;cursor:pointer}' +
      '.kbg-title{display:block;margin:0 auto;width:min(86%,340px);height:auto}' +
      '.kbg-body{display:flex;align-items:center;gap:14px;margin-top:8px;text-align:left}' +
      '.kbg-art{flex:0 0 auto;width:132px;height:auto}' +
      '.kbg-hi{margin:0 0 8px;font-size:19px;color:#111C33}.kbg-hi b{color:#1D6FEA;font-weight:800}' +
      '.kbg-tx{margin:0;font-size:14.5px;line-height:1.65;color:#33507F}.kbg-tx strong{color:#0B3F94}' +
      '.kbg-btn{display:block;width:100%;margin-top:16px;min-height:50px;border:0;border-radius:99px;background:linear-gradient(100deg,#0869df,#08b9d4);color:#fff;font-family:inherit;font-weight:800;font-size:16px;line-height:1;cursor:pointer;outline:none;box-shadow:0 14px 28px -14px rgba(8,140,232,.8)}' +
      '.kbg-btn:focus-visible,.kbg-x:focus-visible{box-shadow:0 0 0 3px rgba(31,102,224,.35)}@media(max-width:520px){.kbg-card{padding:22px 18px 18px}.kbg-body{flex-direction:column;text-align:center}.kbg-art{width:108px}}' +
      '@media(prefers-reduced-motion:reduce){.kbg-ov,.kbg-card{animation:none}}';
    document.head.appendChild(st);
  }
  function confetti(cv){
    if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var ctx = cv.getContext('2d'), W = cv.width = window.innerWidth, H = cv.height = window.innerHeight, N = W < 640 ? 50 : 90, cols = ['#1D6FEA','#08b9d4','#FFC93C','#FF6B8B','#7C5CFF','#3DD68C'], ps = [], t0 = performance.now(), raf = 0;
    for (var i = 0; i < N; i++) ps.push({ x: Math.random() * W, y: -20 - Math.random() * H * .6, w: 6 + Math.random() * 6, h: 9 + Math.random() * 7, v: 90 + Math.random() * 120, sw: 20 + Math.random() * 40, ph: Math.random() * 6.3, r: Math.random() * 6.3, rs: (Math.random() - .5) * 8, c: cols[i % cols.length] });
    var last = t0;
    (function f(t){
      var dt = Math.min(.05, (t - last) / 1000); last = t; ctx.clearRect(0, 0, W, H);
      var live = 0;
      ps.forEach(function(p){ p.y += p.v * dt; p.ph += dt * 2; p.r += p.rs * dt; if (p.y < H + 20) live++; ctx.save(); ctx.translate(p.x + Math.sin(p.ph) * p.sw, p.y); ctx.rotate(p.r); ctx.fillStyle = p.c; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); ctx.restore(); });
      if (live && t - t0 < 9000 && document.body.contains(cv)) raf = requestAnimationFrame(f); else ctx.clearRect(0, 0, W, H);
    })(t0);
  }
  function show(o){
    o = o || {}; var who = String(o.who || '').trim(), hon = String(o.hon || who.split(/\s+/)[0] || 'bạn').toLowerCase();
    if (open || !who || seen(who)) return;
    open = true; css(); mark(who);
    var base = '/kiemtra/', ov = document.createElement('div'); ov.className = 'kbg-ov'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', 'Chúc mừng sinh nhật');
    ov.innerHTML = '<canvas class="kbg-cv"></canvas><div class="kbg-card"><button type="button" class="kbg-x" aria-label="Đóng">×</button>' +
      '<img class="kbg-title" src="' + base + 'bd-title.png?v=1" alt="Chúc mừng Sinh nhật!">' +
      '<div class="kbg-body"><img class="kbg-art" src="' + base + 'bd-illus.png?v=1" alt="">' +
      '<div><p class="kbg-hi">Xin chào <b>' + esc(who) + '</b>,</p>' +
      '<p class="kbg-tx">Hôm nay là ngày sinh nhật của ' + esc(hon) + '! Mỗi tuổi mới là một chương mới của hành trình trưởng thành. Chúc ' + esc(hon) + ' tuổi mới: <strong>học hỏi không ngừng – phát triển mỗi ngày – thành công trên hành trình riêng!</strong></p></div></div>' +
      '<button type="button" class="kbg-btn">Cảm ơn hệ thống</button></div>';
    function close(){ open = false; document.removeEventListener('keydown', key); ov.remove(); }
    function key(e){ if (e.key === 'Escape') close(); }
    ov.querySelector('.kbg-x').onclick = close; ov.querySelector('.kbg-btn').onclick = close;
    ov.addEventListener('click', function(e){ if (e.target === ov) close(); });
    document.addEventListener('keydown', key);
    document.body.appendChild(ov); confetti(ov.querySelector('.kbg-cv'));
    
  }
  window.BirthGreet = { show: show };
})();
