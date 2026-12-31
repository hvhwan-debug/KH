/* Trợ lý phân tích AI cho quản trị viên: nút nổi + khung chat. Chỉ nạp ở các trang quản trị. */
(function(){
  if (window.__aiHelper) return; window.__aiHelper = 1;
  var page = (location.pathname.split('/').pop() || '').replace(/\.html$/, '') || 'index';
  var hist = [], busy = false, scope = 'page';
  var css = '.aia-fab{position:fixed;right:20px;bottom:20px;z-index:9998;display:flex;align-items:center;gap:8px;border:0;border-radius:999px;padding:13px 18px;font:800 14px/1 inherit;font-family:inherit;color:#fff;cursor:pointer;background:linear-gradient(110deg,#0560d8,#1a8cff 55%,#36b4ff);box-shadow:0 10px 26px #0872e855,inset 0 1px 0 #ffffff55}.aia-fab svg{width:18px;height:18px}.aia-fab:hover{transform:translateY(-1px)}' +
  '.aia-box{position:fixed;right:20px;bottom:76px;z-index:9999;width:min(720px,calc(100vw - 24px));height:min(600px,calc(100vh - 100px));display:none;flex-direction:column;background:#fff;border:1px solid #dce9fb;border-radius:20px;box-shadow:0 22px 60px #10265f33;overflow:hidden;font-family:inherit;color:#263e6e}.aia-box.on{display:flex}' +
  '.aia-h{display:flex;align-items:center;justify-content:space-between;padding:14px 16px;background:linear-gradient(110deg,#0560d8,#1a8cff);color:#fff}.aia-h b{font-size:15px}.aia-h small{display:block;opacity:.85;font-size:11px;margin-top:2px}.aia-x{border:0;background:#ffffff26;color:#fff;width:28px;height:28px;border-radius:50%;cursor:pointer;font-size:16px}' +
  '.aia-bar{display:flex;gap:6px;padding:10px 12px;border-bottom:1px solid #e4edf9;flex-wrap:wrap}.aia-chip{border:1px solid #cfe0f7;background:#f3f8ff;color:#0a5bd0;border-radius:999px;padding:7px 12px;font:700 12px inherit;font-family:inherit;cursor:pointer}.aia-chip.on{background:#0872e8;color:#fff;border-color:#0872e8}' +
  '.aia-log{flex:1;overflow:auto;padding:14px;display:flex;flex-direction:column;gap:10px;background:#f7faff}.aia-m{max-width:88%;padding:10px 13px;border-radius:14px;font-size:13.5px;line-height:1.5;white-space:pre-wrap;word-break:break-word}.aia-m.u{align-self:flex-end;background:#0872e8;color:#fff;border-bottom-right-radius:4px}.aia-m.a{align-self:flex-start;background:#fff;border:1px solid #dce9fb;border-bottom-left-radius:4px}.aia-m.e{background:#fff1f1;border-color:#f5c2c2;color:#a02020}.aia-m.t{color:#6b7a96;font-style:italic}' +
  '.aia-f{display:flex;gap:8px;padding:10px 12px;border-top:1px solid #e4edf9;background:#fff}.aia-f textarea{flex:1;resize:none;border:1px solid #cfe0f7;border-radius:12px;padding:9px 11px;font:inherit;font-size:14px;height:40px;max-height:90px}.aia-f textarea:focus{outline:2px solid #bcd9ff}.aia-f button{border:0;border-radius:12px;background:#0872e8;color:#fff;font-weight:800;padding:0 16px;cursor:pointer}.aia-f button:disabled{opacity:.5}' +
  '.aia-m.a:not(.t):not(.e){white-space:normal;max-width:96%}.aia-m p{margin:0 0 8px}.aia-m p:last-child,.aia-m ul:last-child,.aia-m ol:last-child{margin-bottom:0}.aia-m ul,.aia-m ol{margin:0 0 8px;padding-left:20px}.aia-m li{margin:3px 0}.aia-m h4{margin:6px 0 6px;font-size:14px;color:#10265f}.aia-m code{background:#eef4fb;border-radius:4px;padding:0 4px;font-size:12.5px}' +
  '.aia-tw{overflow-x:auto;margin:6px 0 10px;border:1px solid #dce9fb;border-radius:12px}.aia-tw table{border-collapse:collapse;width:100%;min-width:100%;table-layout:auto;font-size:12.5px;background:#fff}.aia-tw th,.aia-tw td{word-break:normal!important;overflow-wrap:normal!important;hyphens:none!important;text-transform:none!important;letter-spacing:0!important}.aia-tw th:first-child,.aia-tw td:first-child{min-width:150px;max-width:230px;white-space:normal}.aia-tw td{min-width:48px}.aia-tw th{background:#eaf3ff;color:#10265f;font-weight:800;text-align:left;padding:8px 8px;white-space:normal;vertical-align:bottom;line-height:1.25}.aia-tw td{padding:7px 8px;border-top:1px solid #e8f0fb;color:#263e6e;vertical-align:top}.aia-tw tr:nth-child(even) td{background:#f8fbff}' + '@media print{.aia-fab,.aia-box{display:none!important}}';
  css += '@media(max-width:700px){.aia-box{left:8px!important;right:8px!important;width:auto!important;max-width:none!important;box-sizing:border-box!important;height:calc(100vh - 110px)!important;height:calc(100dvh - 110px)!important;bottom:80px!important}.aia-box *{min-width:0}.aia-m{max-width:94%!important}.aia-f{gap:6px}.aia-f textarea{min-width:0;width:100%;font-size:16px}.aia-f button{flex:0 0 auto}.aia-bar{padding:8px}}';
  css += '@media(max-width:700px){.aia-fab{font-size:0!important;gap:0!important;padding:13px!important;right:14px!important;bottom:16px!important}.aia-fab svg{width:24px!important;height:24px!important}}';
  css += '.aia-fab.aia-inbar{position:static!important;flex:0 0 auto;width:40px;height:40px;padding:0!important;margin:0 0 0 auto;justify-content:center;font-size:0!important;gap:0!important;border-radius:12px;box-shadow:none}.aia-fab.aia-inbar svg{width:20px!important;height:20px!important}.aia-inbar~.kt-burger{margin-left:0}';
  var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
  var fab = document.createElement('button'); fab.type = 'button'; fab.className = 'aia-fab';
  fab.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"/></svg>Hỏi trợ lý';
  var box = document.createElement('div'); box.className = 'aia-box';
  box.innerHTML = '<div class="aia-h"><div><b>Trợ lý AI</b><small>Hướng dẫn đăng ký, tra cứu, học liệu</small></div><button type="button" class="aia-x" aria-label="Đóng">×</button></div>' +
        '<div class="aia-log"><div class="aia-m a">Xin chào bạn! 😊 Mình là trợ lý đào tạo, rất vui được giúp bạn đăng ký chương trình, xác thực kết quả và vào học liệu nha. Ví dụ: "Tuần này có chương trình nào?", "Hạn đăng ký là khi nào?".</div></div>' +
    '<form class="aia-f"><textarea rows="1" placeholder="Bạn cần hỗ trợ gì?" maxlength="800"></textarea><button type="submit">Gửi</button></form>';
  document.body.appendChild(box); document.body.appendChild(fab);
  var log = box.querySelector('.aia-log'), ta = box.querySelector('textarea'), btn = box.querySelector('.aia-f button');

  function esc(t){ return String(t).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
  function inl(t){ return esc(t).replace(/\*\*(.+?)\*\*/g,'<b>$1</b>').replace(/`([^`]+)`/g,'<code>$1</code>'); }
  function cells(l){ return l.trim().replace(/^\||\|$/g,'').split('|').map(function(c){ return c.trim(); }); }
  function md(src){
    var L = String(src).replace(/\r/g,'').split('\n'), out = [], i = 0;
    while (i < L.length) {
      var l = L[i];
      if (!l.trim()) { i++; continue; }
      if (/^\s*\|.*\|\s*$/.test(l) && i + 1 < L.length && /^\s*\|?\s*:?-{2,}/.test(L[i+1])) {
        var head = cells(l); i += 2; var rows = [];
        while (i < L.length && /^\s*\|.*\|\s*$/.test(L[i])) { rows.push(cells(L[i])); i++; }
        out.push('<div class="aia-tw"><table><thead><tr>' + head.map(function(c){ return '<th>' + inl(c) + '</th>'; }).join('') + '</tr></thead><tbody>' +
          rows.map(function(r){ return '<tr>' + head.map(function(_, k){ return '<td>' + inl(r[k] == null ? '' : r[k]) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>');
        continue;
      }
      if (/^\s*#{1,4}\s+/.test(l)) { out.push('<h4>' + inl(l.replace(/^\s*#{1,4}\s+/,'')) + '</h4>'); i++; continue; }
      if (/^\s*([-*•]|\d+[.)])\s+/.test(l)) {
        var ord = /^\s*\d+[.)]/.test(l), items = [];
        while (i < L.length && /^\s*([-*•]|\d+[.)])\s+/.test(L[i])) { items.push('<li>' + inl(L[i].replace(/^\s*([-*•]|\d+[.)])\s+/,'')) + '</li>'); i++; }
        out.push((ord ? '<ol>' : '<ul>') + items.join('') + (ord ? '</ol>' : '</ul>')); continue;
      }
      var para = [l]; i++;
      while (i < L.length && L[i].trim() && !/^\s*(\||#|[-*•]\s|\d+[.)]\s)/.test(L[i])) { para.push(L[i]); i++; }
      out.push('<p>' + inl(para.join(' ')) + '</p>');
    }
    return out.join('');
  }
  function add(cls, text, rich){ var d = document.createElement('div'); d.className = 'aia-m ' + cls; if (rich) d.innerHTML = md(text); else d.textContent = text; log.appendChild(d); log.scrollTop = log.scrollHeight; return d; }
  async function ask(payload, shown){
    if (busy) return; busy = true; btn.disabled = true;
    add('u', shown); var w = add('t', 'Đang phân tích...');
    try {
      var r = await fetch('/api/ai-helper', { method:'POST', headers:{ 'Content-Type':'application/json', 'X-Requested-With':'livotec' }, credentials:'same-origin', body: JSON.stringify(Object.assign({ page: page, history: hist }, payload)) });
      var j = null; try { j = await r.json(); } catch(e){}
      w.remove();
      if (j && j.ok) { add('a', j.answer, true); hist.push({ role:'user', content: shown }, { role:'assistant', content: j.answer }); hist = hist.slice(-8); }
      else add('a e', (j && j.error) || 'Không phân tích được, thử lại.');
    } catch(e){ w.remove(); add('a e', 'Không kết nối được máy chủ.'); }
    busy = false; btn.disabled = false;
  }
  // Điện thoại: đưa nút "Hỏi AI" lên thanh đầu trang (biểu tượng nhỏ), không để nổi che nội dung.
  var mq = window.matchMedia('(max-width:860px)');
  function placeFab(){
    var host = mq.matches && [].filter.call(document.querySelectorAll('.topbar,.as-mbar,.top-in,#ktBar'), function(h){ return getComputedStyle(h).display !== 'none'; })[0];
    var before = null;
    if (host) before = host.querySelector(':scope > .kt-burger') || (host.classList.contains('topbar') ? host.querySelector(':scope > .ibtn:last-of-type') : null);
    fab.classList.toggle('aia-inbar', !!host);
    var to = host || document.body;
    if (fab.parentNode !== to) to.insertBefore(fab, before);
  }
  if (document.readyState === 'complete') placeFab(); else window.addEventListener('load', placeFab);
  if (mq.addEventListener) mq.addEventListener('change', placeFab);
  fab.addEventListener('click', function(){ box.classList.toggle('on'); if (box.classList.contains('on')) ta.focus(); });
  box.querySelector('.aia-x').addEventListener('click', function(){ box.classList.remove('on'); });
  box.querySelector('form').addEventListener('submit', function(e){ e.preventDefault(); var q = ta.value.trim(); if (!q) return; ta.value = ''; ask({ question: q }, q); });
  ta.addEventListener('keydown', function(e){ if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); box.querySelector('form').requestSubmit(); } });
})();

/* Hành trình 2026: thẻ mời hiện một lần ở các trang nhân viên (xem kiemtra/recap-invite.js) */
(function(){ if (window.__recapInvite) return; var s = document.createElement('script'); s.src = '/kiemtra/recap-invite.js?v=1'; s.defer = true; document.head.appendChild(s); })();
