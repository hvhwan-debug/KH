/* Popup chúc mừng Giáng sinh toàn hệ thống. Chỉ hiện khi biết tên người nhận (máy chủ trả `xmas`), 1 lần/ngày/thiết bị, trong 24–25/12/2026 (giờ VN).
   Xem thử: thêm ?xmas=1 vào địa chỉ trang. Gọi tay: XmasGreet.show({who:'Anh Hoan',hon:'Anh'}) */
(function(){
  if (window.XmasGreet) return;
  var open = false;
  function vn(){ return new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10); }
  function inWindow(){ var d = vn(); return d >= '2026-12-24' && d <= '2026-12-25'; }
  function force(){ try { return /[?&]xmas=1/.test(location.search); } catch (e) { return false; } }
  function seen(w){ try { return localStorage.getItem('kh_xgreet') === vn() + '|' + w; } catch (e) { return false; } }
  function mark(w){ try { localStorage.setItem('kh_xgreet', vn() + '|' + w); } catch (e) {} }
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return { '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]; }); }
  function css(){
    if (document.getElementById('kxgCss')) return;
    var lk = document.createElement('link'); lk.rel = 'stylesheet'; lk.href = '/kiemtra/xmas-fonts.css?v=1'; document.head.appendChild(lk);
    var st = document.createElement('style'); st.id = 'kxgCss';
    st.textContent =
      '.kxg-ov{position:fixed;inset:0;z-index:2147483100;display:grid;place-items:center;padding:16px;background:rgba(6,22,60,.6);-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px);animation:kxgIn .25s ease}' +
      '@keyframes kxgIn{from{opacity:0}to{opacity:1}}@keyframes kxgPop{from{opacity:0;transform:translateY(14px) scale(.97)}to{opacity:1;transform:none}}' +
      /* Máy tính: nền ngang 16:9 */
      '.kxg-card{container-type:inline-size;position:relative;width:min(960px,calc(100vw - 32px),calc((100vh - 32px) * 1.7794));aspect-ratio:1673/940;border-radius:2.4cqw;overflow:hidden;background:#DCE9FB url(/kiemtra/xmas-bg3.jpg?v=1) center/cover no-repeat;box-shadow:0 30px 70px -18px rgba(5,25,70,.65);font-family:"Nunito","Be Vietnam Pro",system-ui,sans-serif;color:#1E2B45;animation:kxgPop .4s cubic-bezier(.2,.9,.3,1.1)}' +
      '.kxg-x{position:absolute;top:1.6cqw;right:1.6cqw;width:max(34px,3.6cqw);height:max(34px,3.6cqw);border:0;border-radius:50%;background:rgba(255,255,255,.85);color:#33507F;font-size:max(20px,2.2cqw);line-height:1;cursor:pointer;z-index:2}' +
      '.kxg-in{position:absolute;left:18cqw;top:3.5cqw;width:54cqw}' +
      '.kxg-title{display:block;width:30cqw;height:auto;margin:0 auto}' +
      '.kxg-yr{margin:-.3cqw 0 .6cqw;text-align:center;font-family:"Lora",Georgia,serif;font-style:italic;font-weight:500;font-size:1.5cqw;letter-spacing:.45cqw;color:#B8893A}' +
      '.kxg-hi{margin:0 0 .9cqw;font-family:"Lora",Georgia,serif;font-style:italic;font-weight:500;font-size:2.1cqw;color:#111C33}.kxg-hi b{color:#0B3F94;font-weight:500}' +
      '.kxg-r{display:flex;align-items:flex-start;gap:1.4cqw;margin:0 0 .8cqw}.kxg-r img{flex:0 0 auto;width:4.4cqw;height:4.4cqw;border-radius:1.1cqw}' +
      '.kxg-r p{margin:0;font-size:1.5cqw;line-height:1.5;font-weight:400;color:#1E2B45}' +
      '.kxg-w{margin:.9cqw 0 0;padding:1cqw 2cqw;border-radius:3.2cqw;background:rgba(255,255,255,.8);border:1px solid #D9B776;font-family:"Lora",Georgia,serif;font-style:italic;font-weight:500;font-size:1.6cqw;line-height:1.4;color:#0B3F94;text-align:center}' +
      '.kxg-btn{display:block;margin:1cqw auto 0;min-height:max(40px,4.2cqw);padding:0 3cqw;border:0;border-radius:99px;background:#0B4FA8;color:#fff;font-family:inherit;font-weight:600;font-size:max(14px,1.6cqw);line-height:1;cursor:pointer;outline:none;box-shadow:0 12px 24px -12px rgba(11,79,168,.8)}' +
      '.kxg-btn:focus-visible,.kxg-x:focus-visible{box-shadow:0 0 0 3px rgba(31,102,224,.35)}' +
      /* Di động: nền dọc 9:16 */
      '@media(max-width:700px),(max-aspect-ratio:1/1){.kxg-card{width:min(430px,calc(100vw - 32px),calc((100vh - 32px) * .5628));aspect-ratio:941/1672;border-radius:6cqw;background-image:url(/kiemtra/xmas-bg2.jpg?v=1)}' +
      '.kxg-x{top:3.5cqw;right:3.5cqw;width:9cqw;height:9cqw;font-size:5.4cqw}' +
      '.kxg-in{left:6cqw;top:14cqw;width:88cqw}.kxg-title{width:62cqw;margin:0 0 0 26cqw}' +
      '.kxg-yr{font-size:3.8cqw;letter-spacing:1.2cqw;margin:-.5cqw 0 1.6cqw 26cqw;width:62cqw;text-align:center}.kxg-hi{font-size:4.8cqw;margin:0 0 1.8cqw}.kxg-r{gap:3cqw;margin:0 0 1.6cqw}.kxg-r img{width:11cqw;height:11cqw;border-radius:2.8cqw}.kxg-r p{font-size:3.4cqw}' +
      '.kxg-w{margin:2.4cqw 0 0;padding:2.4cqw 3cqw;font-size:3.7cqw;border-radius:6cqw}' +
      '.kxg-btn{margin:3cqw 0 0;width:52cqw;min-height:10.5cqw;font-size:4cqw}}' +
      '@media(prefers-reduced-motion:reduce){.kxg-ov,.kxg-card{animation:none}}';
    document.head.appendChild(st);
  }
  function show(o){
    o = o || {}; var who = String(o.who || '').trim();
    if (open || !who || !(force() || (inWindow() && !seen(who)))) return;
    var hon = String(o.hon || 'anh/chị');
    open = true; css(); mark(who);
    var B = '/kiemtra/', ov = document.createElement('div'); ov.className = 'kxg-ov'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', 'Chúc mừng Giáng sinh');
    function row(i, t){ return '<div class="kxg-r"><img src="' + B + 'xmas-i' + i + '.png?v=2" alt=""><p>' + t + '</p></div>'; }
    ov.innerHTML = '<div class="kxg-card"><button type="button" class="kxg-x" aria-label="Đóng">×</button><div class="kxg-in">' +
      '<img class="kxg-title" src="' + B + 'xmas-title.png?v=2" alt="Merry Christmas"><p class="kxg-yr">— 2026 —</p>' +
      '<p class="kxg-hi">Xin chào <b>' + esc(who) + ',</b></p>' +
      row(1, 'Một năm nữa đang dần khép lại với nhiều trải nghiệm, thử thách và những dấu mốc đáng nhớ.') +
      row(2, 'Giáng sinh là dịp để chúng ta sống chậm lại một chút, tận hưởng không khí lễ hội và dành thời gian cho những người thân yêu.') +
      row(3, 'Chúc ' + esc(hon.toLowerCase()) + ' và gia đình một mùa Noel thật ấm áp, an lành và tràn ngập tiếng cười. Mong rằng những ngày cuối năm sẽ mang đến nhiều niềm vui và thật nhiều năng lượng tích cực.') +
      '<p class="kxg-w">Giáng sinh an lành – Năm mới rực rỡ –<br>Hành trình mới nhiều thành công!</p>' +
      '<button type="button" class="kxg-btn">↗&nbsp; Truy cập hệ thống</button></div></div>';
    function close(){ open = false; document.removeEventListener('keydown', key); ov.remove(); }
    function key(e){ if (e.key === 'Escape') close(); }
    ov.querySelector('.kxg-x').onclick = close; ov.querySelector('.kxg-btn').onclick = function(){ close(); try { if (!/^\/kiemtra\/?(index\.html)?$/.test(location.pathname)) location.href = '/kiemtra/'; } catch (e) {} };
    ov.addEventListener('click', function(e){ if (e.target === ov) close(); });
    document.addEventListener('keydown', key); document.body.appendChild(ov);
  }
  window.XmasGreet = { show: show };
})();
