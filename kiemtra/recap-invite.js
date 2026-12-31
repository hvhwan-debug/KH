/* Thẻ mời "Hành trình 2026" - hiện MỘT lần trên mỗi thiết bị ở các trang nhân viên (nạp từ ai-helper.js), từ nay đến hết 31/01/2027 (giờ VN).
   Bấm "Xem ngay" -> /kiemtra/hanhtrinh.html (quét khuôn mặt -> story + tạo video). Không hiện ở trang làm bài kiểm tra. */
(function(){
  if (window.__recapInvite) return; window.__recapInvite = 1;
  var p = location.pathname;
  if (/\/kiemtra\/?$|\/kiemtra\/index\.html$|hanhtrinh\.html$|admin|quanli/.test(p)) return;
  var d = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
  if (d < '2026-12-15' || d > '2027-01-31') return;
  try { if (localStorage.getItem('kh_recap_inv')) return; } catch (e) { return; }
  function show(){
    if (document.getElementById('kriv')) return;
    var st = document.createElement('style');
    st.textContent = '#kriv{position:fixed;left:50%;bottom:max(18px,env(safe-area-inset-bottom));transform:translateX(-50%);z-index:2147483000;width:min(400px,calc(100vw - 24px));padding:18px 18px 16px;border-radius:20px;background:#0A0F1E radial-gradient(70% 90% at 90% 0,rgba(230,201,142,.22),transparent 70%);border:1px solid rgba(230,201,142,.45);box-shadow:0 24px 60px -18px rgba(5,10,25,.75);color:#EDE6D6;font-family:"Be Vietnam Pro",system-ui,sans-serif;animation:krivIn .6s cubic-bezier(.2,.8,.2,1) both}' +
      '@keyframes krivIn{from{opacity:0;transform:translate(-50%,24px)}to{opacity:1;transform:translate(-50%,0)}}' +
      '#kriv b.y{display:block;font-family:Georgia,serif;font-style:italic;font-size:34px;line-height:1;background:linear-gradient(180deg,#FBF1D6,#E6C98E 45%,#B88E4A);-webkit-background-clip:text;background-clip:text;color:transparent;margin-bottom:6px}' +
      '#kriv h3{margin:0 0 4px;font-size:17px;font-weight:600;color:#F6F0E2}#kriv p{margin:0 0 14px;font-size:13.5px;line-height:1.5;color:rgba(237,230,214,.75)}' +
      '#kriv .r{display:flex;gap:10px}#kriv a,#kriv button{flex:1;padding:11px 10px;border-radius:999px;font:600 14px "Be Vietnam Pro",sans-serif;text-align:center;text-decoration:none;cursor:pointer}' +
      '#kriv a{background:linear-gradient(180deg,#FBF1D6,#E6C98E 45%,#B88E4A);color:#2A1F0B;border:0}#kriv button{background:transparent;color:#E6C98E;border:1px solid rgba(230,201,142,.5)}' +
      '#kriv .x{position:absolute;top:8px;right:10px;flex:none;width:30px;height:30px;padding:0;border:0;color:rgba(237,230,214,.6);font-size:20px}';
    document.head.appendChild(st);
    var c = document.createElement('div'); c.id = 'kriv'; c.setAttribute('role', 'dialog'); c.setAttribute('aria-label', 'Hành trình 2026');
    c.innerHTML = '<button type="button" class="x" aria-label="Đóng">×</button><b class="y">2026</b><h3>Hành trình 2026 của bạn đã sẵn sàng</h3><p>Quét khuôn mặt để xem lại một năm học tập của bạn và tạo video chia sẻ.</p><div class="r"><a href="/kiemtra/hanhtrinh.html">Xem ngay</a><button type="button" class="later">Để sau</button></div>';
    document.body.appendChild(c);
    var done = function(){ try { localStorage.setItem('kh_recap_inv', '1'); } catch (e) {} };
    c.querySelector('a').addEventListener('click', done);
    c.querySelector('.later').addEventListener('click', function(){ done(); c.remove(); });
    c.querySelector('.x').addEventListener('click', function(){ done(); c.remove(); });
  }
  if (document.readyState === 'complete') setTimeout(show, 1800); else window.addEventListener('load', function(){ setTimeout(show, 1800); });
})();
