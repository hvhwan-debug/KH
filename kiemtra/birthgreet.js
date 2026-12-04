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
      '.kbg-ov{position:fixed;inset:0;z-index:2147483100;display:grid;place-items:center;padding:14px;background:rgba(8,28,70,.55);-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px);font-family:"Be Vietnam Pro",system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;animation:kbgIn .25s ease both}' +
      '@keyframes kbgIn{from{opacity:0}to{opacity:1}}@keyframes kbgPop{from{opacity:0;transform:translateY(14px) scale(.96)}to{opacity:1;transform:none}}' +
      '.kbg-cv{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}' +
      '.kbg-card{position:relative;width:100%;max-width:560px;max-height:calc(100vh - 28px);overflow:auto;border-radius:26px;padding:20px 18px 18px;background-size:cover;background-position:center top;box-shadow:0 30px 70px -18px rgba(8,28,70,.55);animation:kbgPop .35s cubic-bezier(.2,.8,.2,1) both}' +
      '.kbg-x{position:absolute;top:10px;right:10px;z-index:2;width:36px;height:36px;border:0;border-radius:50%;background:rgba(255,255,255,.85);color:#5D6F8E;font-size:22px;line-height:1;cursor:pointer}' +
      '.kbg-title{display:block;margin:0 auto;width:min(78%,300px);height:auto}' +
      '.kbg-hi{margin:10px 6px 0;font-size:15px;line-height:1.65;font-weight:700;font-style:italic;color:#111C33}.kbg-hi span{color:var(--ac)}' +
      '.kbg-in{margin:14px 6px 0;font-size:14px;line-height:1.65;color:#1E2B45}' +
      '.kbg-hero{display:block;margin:6px auto 0;width:100%;max-width:470px;height:auto}' +
      '.kbg-wish{margin:2px 0 0;padding:16px 18px;border-radius:18px;background:rgba(255,255,255,.78)}' +
      '.kbg-wish p{margin:0;font-size:14px;line-height:1.7;color:#1E2B45}' +
      '.kbg-cp{margin:12px 0 0;padding-top:12px;border-top:1px solid #C9D8EE;text-align:center;font-size:14.5px;line-height:1.6;font-weight:700;font-style:italic;color:var(--ac)}' +
      '.kbg-btn{display:block;width:100%;margin-top:16px;min-height:50px;border:0;border-radius:99px;background:var(--ac);color:#fff;font-family:inherit;font-weight:800;font-size:16px;line-height:1;cursor:pointer;box-shadow:0 8px 18px rgba(20,60,140,.25)}' +
      '.kbg-btn:focus-visible,.kbg-x:focus-visible{box-shadow:0 0 0 3px rgba(31,102,224,.35)}' +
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
  function brk(t){ return String(t).split(/(?<=[.!?]) /).map(esc).join('<br>'); }
  function fill(t, hon){ var h = hon.toLowerCase(); return String(t).split('[Tên]').join(hon).split('[anh/chị]').join(h).replace(/bạn(?! bè)/g, h); }
  function show(o){
    o = o || {}; var who = String(o.who || '').trim(), hon = String(o.hon || who.split(/\s+/)[0] || 'Anh');
    if (open || !who || seen(who)) return;
    open = true; mark(who); css();
    var m = new Date(Date.now() + 7 * 3600e3).getUTCMonth() + 1, MM = (m < 10 ? '0' : '') + m, base = '/kiemtra/';
    fetch(base + 'birthtxt.json?v=2').then(function(r){ return r.json(); }).catch(function(){ return null; }).then(function(D){
      var T = D && D.txt && D.txt[m], F = D && D.flowers && D.flowers[m] || { bg: '#EEF4FB', ac: '#2F6FB8' };
      if (!T) { open = false; return; }
      var given = who.split(/\s+/).pop(), who2 = (hon + ' ' + given).trim();
      var ov = document.createElement('div'); ov.className = 'kbg-ov'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', 'Chúc mừng sinh nhật');
      ov.style.setProperty('--ac', F.ac);
      ov.innerHTML = '<canvas class="kbg-cv"></canvas><div class="kbg-card" style="background-color:' + F.bg + ';background-image:url(' + base + 'email-bg-bd-' + MM + '.jpg?v=38)"><button type="button" class="kbg-x" aria-label="Đóng">×</button>' +
        '<img class="kbg-title" src="' + base + 'bd-title2.png?v=38" alt="Chúc mừng Sinh nhật!">' +
        '<p class="kbg-hi">Thân gửi <span>' + esc(who2.charAt(0).toLowerCase() + who2.slice(1)) + ',</span></p>' +
        '<p class="kbg-in">' + brk(fill(T[1], hon)) + '</p>' +
        '<img class="kbg-hero" src="' + base + 'bd-hero-' + MM + '.png?v=38" alt="Sinh nhật Tháng ' + m + '">' +
        '<div class="kbg-wish"><p>' + brk(fill(T[2], hon)) + '</p><div class="kbg-cp">' + esc(fill(T[3], hon)).split(' – ').join(' –<br>') + '</div></div>' +
        '<button type="button" class="kbg-btn">&#8599;&nbsp; Truy cập hệ thống</button></div>';
      function close(){ open = false; document.removeEventListener('keydown', key); ov.remove(); }
      function key(e){ if (e.key === 'Escape') close(); }
      ov.querySelector('.kbg-x').onclick = close; ov.querySelector('.kbg-btn').onclick = close;
      ov.addEventListener('click', function(e){ if (e.target === ov) close(); });
      document.addEventListener('keydown', key);
      document.body.appendChild(ov); confetti(ov.querySelector('.kbg-cv'));
    });
  }
  window.BirthGreet = { show: show };
})();
