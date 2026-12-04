/* Hộp thoại xin ngày sinh BẮT BUỘC (không đóng, không bỏ qua được; khóa cả trang cho tới khi khai xong) dùng chung cho Học liệu, Tra cứu, trang làm bài.
   Gọi: BirthAsk.ask({ tok, md })  — tok: vé ngắn hạn do máy chủ phát sau khi nhận diện; md: "MM-DD" nếu đã có ngày/tháng cũ.
   Chỉ hiện khi hồ sơ còn thiếu ngày sinh đầy đủ (máy chủ không phát vé nếu đã đủ, hoặc nếu quản trị viên tắt tính năng). */
(function(){
  if (window.BirthAsk) return;
  var KEY = 'kt_birthask_skip', open = false;
  function today(){ try { return new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10); } catch(e){ return ''; } }
  function skipped(){ try { return localStorage.getItem(KEY) === today(); } catch(e){ return false; } }
  function setSkip(){ try { localStorage.setItem(KEY, today()); } catch(e){} }
  function clearSkip(){ try { localStorage.removeItem(KEY); } catch(e){} }
  function css(){
    if (document.getElementById('kbaCss')) return;
    var st = document.createElement('style'); st.id = 'kbaCss';
    var CAL = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#2F7DE1" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/><path d="M8 14h.01M12 14h.01M16 14h.01M8 17h.01M12 17h.01" stroke-width="2.4"/></svg>';
    st.textContent =
      '.kba-ov,.kba-ov *{box-sizing:border-box}' +
      '.kba-ov{position:fixed;inset:0;z-index:2147483000;display:grid;place-items:center;padding:16px;background:rgba(8,28,70,.55);-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px);font-family:"Be Vietnam Pro",system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif}' +
      '@keyframes kbaIn{from{opacity:0;transform:translateY(14px) scale(.97)}to{opacity:1;transform:none}}@keyframes kbaFloat{0%,100%{transform:translateY(0)}50%{transform:translateY(-6px)}}' +
      '.kba-card{position:relative;width:100%;max-width:600px;max-height:calc(100vh - 32px);overflow:auto;border-radius:30px;padding:10px 6% 34px;text-align:center;color:#0B3F94;background:#EAF4FF url(/kiemtra/ba-bg.jpg?v=1) center/cover no-repeat;box-shadow:0 30px 70px -18px rgba(5,25,70,.6);animation:kbaIn .35s cubic-bezier(.2,.8,.2,1) both}' +
      '.kba-gift{display:block;width:min(52%,260px);height:auto;margin:0 auto;animation:kbaFloat 3.2s ease-in-out infinite}' +
      '.kba-card h2{margin:2px 0 4px;font-size:clamp(26px,7.2vw,38px);line-height:1.2;font-weight:800;letter-spacing:-.5px;color:#0B4BAE}' +
      '.kba-sub{margin:0 0 22px;font-size:14.5px;line-height:1.5;font-weight:600;color:#3F6FB5}' +
      '.kba-row{display:grid;grid-template-columns:1fr 1fr 1fr;gap:12px;margin:0 0 8px}' +
      '.kba-row label{display:block;text-align:left;font-size:15px;font-weight:700;color:#173F83}' +
      '.kba-row label span{display:flex;align-items:center;gap:7px;margin:0 0 8px 6px}' +
      '.kba-row select{display:block;width:100%;height:52px;border:1.5px solid #8EC0F5;border-radius:18px;padding:0 34px 0 14px;font:600 16px inherit;color:#173F83;background:#fff url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%2718%27 height=%2718%27 viewBox=%270 0 24 24%27 fill=%27none%27 stroke=%27%230B4BAE%27 stroke-width=%273%27 stroke-linecap=%27round%27 stroke-linejoin=%27round%27%3E%3Cpath d=%27m6 9 6 6 6-6%27/%3E%3C/svg%3E") right 12px center no-repeat;-webkit-appearance:none;appearance:none;cursor:pointer}' +
      '.kba-row select:focus{outline:none;border-color:#1F66E0;box-shadow:0 0 0 3px rgba(31,102,224,.2)}.kba-row select.bad{border-color:#E53935}' +
      '.kba-msg{min-height:22px;margin:6px 0 10px;font-size:13.5px;font-weight:700;color:#D32F2F}' +
      '.kba-btn{display:flex;align-items:center;justify-content:center;gap:12px;width:min(100%,430px);margin:6px auto 0;min-height:58px;border:0;border-radius:99px;font:800 19px inherit;cursor:pointer;color:#fff;background:linear-gradient(90deg,#1FB6FF,#0A57CC);box-shadow:0 12px 24px -8px rgba(10,87,204,.55)}' +
      '.kba-btn:disabled{opacity:.6;cursor:default}.kba-btn:focus-visible{box-shadow:0 0 0 4px rgba(31,102,224,.35)}' +
      '.kba-ok-t{margin:6px 0 0;font-size:15px;line-height:1.5;font-weight:600;color:#3F6FB5}' +
      '@media(max-width:460px){.kba-row{gap:8px}.kba-row select{height:48px;padding:0 28px 0 10px;font-size:15px;border-radius:15px}.kba-row label{font-size:14px}.kba-btn{min-height:54px;font-size:17px}}' +
      '@media(prefers-reduced-motion:reduce){.kba-card,.kba-gift{animation:none}}';
    st.setAttribute('data-cal', '1'); window.__kbaCal = CAL;
    document.head.appendChild(st);
  }
  function opts(from, to, label){ var h = '<option value="">' + label + '</option>'; if (from <= to) for (var i = from; i <= to; i++) h += '<option value="' + i + '">' + i + '</option>'; else for (var j = from; j >= to; j--) h += '<option value="' + j + '">' + j + '</option>'; return h; }
  function ask(b){
    if (!b || !b.tok || open) return;
    css(); open = true;
    var ov = document.createElement('div'); ov.className = 'kba-ov'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', 'Cập nhật ngày sinh');
    var y0 = new Date().getFullYear() - 16;
    var CAL = window.__kbaCal || '';
    ov.innerHTML = '<div class="kba-card"><img class="kba-gift" src="/kiemtra/ba-gift.png?v=1" alt="">' +
      '<h2>Cập nhật ngày sinh</h2><p class="kba-sub">Nhập ngày sinh để xác thực và tiếp tục sử dụng hệ thống</p>' +
      '<div class="kba-row"><label><span>' + CAL + 'Ngày</span><select id="kbaD" aria-label="Ngày sinh">' + opts(1, 31, 'Chọn ngày') + '</select></label><label><span>' + CAL + 'Tháng</span><select id="kbaM" aria-label="Tháng sinh">' + opts(1, 12, 'Chọn tháng') + '</select></label><label><span>' + CAL + 'Năm</span><select id="kbaY" aria-label="Năm sinh">' + opts(y0, 1950, 'Chọn năm') + '</select></label></div>' +
      '<div class="kba-msg" id="kbaMsg" role="alert"></div>' +
      '<button type="button" class="kba-btn" id="kbaSave">Lưu ngày sinh <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button></div>';
    document.body.appendChild(ov);
    var $ = function(id){ return document.getElementById(id); };
    if (b.md && /^\d{2}-\d{2}$/.test(b.md)){ $('kbaM').value = String(parseInt(b.md.slice(0, 2), 10)); $('kbaD').value = String(parseInt(b.md.slice(3), 10)); } // đã có ngày/tháng: chỉ xin thêm năm
    function close(){ if (ov.parentNode) ov.parentNode.removeChild(ov); open = false; document.removeEventListener('keydown', onKey, true); locked.forEach(function(el){ el.removeAttribute('inert'); }); }
    function onKey(e){ if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); } }
    document.addEventListener('keydown', onKey, true);
    var locked = []; // khóa thao tác (cả bàn phím) với phần còn lại của trang
    Array.prototype.forEach.call(document.body.children, function(el){ if (el !== ov && !el.hasAttribute('inert') && el.tagName !== 'SCRIPT' && el.tagName !== 'STYLE') { el.setAttribute('inert', ''); locked.push(el); } });
    $('kbaSave').addEventListener('click', function(){
      var d = $('kbaD'), m = $('kbaM'), y = $('kbaY'), msg = $('kbaMsg');
      [d, m, y].forEach(function(s){ s.classList.toggle('bad', !s.value); });
      if (!d.value || !m.value || !y.value){ msg.textContent = 'Vui lòng chọn đủ ngày, tháng và năm sinh.'; return; }
      var t = new Date(Date.UTC(+y.value, +m.value - 1, +d.value));
      if (t.getUTCMonth() !== +m.value - 1 || t.getUTCDate() !== +d.value){ d.classList.add('bad'); msg.textContent = 'Ngày sinh không tồn tại, vui lòng kiểm tra lại.'; return; }
      var iso = y.value + '-' + (m.value.length < 2 ? '0' + m.value : m.value) + '-' + (d.value.length < 2 ? '0' + d.value : d.value);
      var btn = $('kbaSave'); btn.disabled = true; msg.textContent = '';
      fetch('/api/kt-birth', { method:'POST', headers:{ 'Content-Type':'application/json', 'X-Requested-With':'livotec' }, credentials:'same-origin', body: JSON.stringify({ tok: b.tok, birth: iso }) })
        .then(function(r){ return r.json().catch(function(){ return {}; }); })
        .then(function(j){
          if (j && j.ok){ clearSkip(); ov.querySelector('.kba-card').innerHTML = '<img class="kba-gift" src="/kiemtra/ba-gift.png?v=1" alt=""><h2>Cảm ơn bạn đã cập nhật!</h2><p class="kba-ok-t">Hẹn gặp bạn vào ngày sinh nhật với một lời chúc thật đặc biệt nhé 🎁</p>'; setTimeout(close, 2200); return; }
          btn.disabled = false; msg.textContent = (j && j.error) || 'Không lưu được, vui lòng thử lại.';
          if (j && j.expired){ btn.textContent = 'Tải lại trang'; btn.disabled = false; btn.onclick = function(){ location.reload(); }; }
        })
        .catch(function(){ btn.disabled = false; msg.textContent = 'Không kết nối được máy chủ, vui lòng thử lại.'; });
    });
    setTimeout(function(){ try { $('kbaD').focus(); } catch(e){} }, 60);
  }
  window.BirthAsk = { ask: function(b){ setTimeout(function(){ ask(b); }, 900); } };
})();
