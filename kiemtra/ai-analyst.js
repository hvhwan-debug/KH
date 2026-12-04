/* Trợ lý phân tích AI cho quản trị viên: nút nổi + khung chat. Chỉ nạp ở các trang quản trị. */
(function(){
  if (window.__aiAnalyst) return; window.__aiAnalyst = 1;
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
  css += '.aia-pc{background:#fff;border:1px solid #bcd6f7;border-radius:14px;padding:12px;margin-top:8px;font-size:13px}.aia-pc h5{margin:0 0 8px;font-size:13px;color:#0a4fb8}.aia-pc table{width:100%;border-collapse:collapse}.aia-pc td{padding:5px 6px;border-top:1px solid #edf3fc;vertical-align:top}.aia-pc td:first-child{width:34%;color:#5b6f8f;font-weight:700}.aia-pc s{color:#a3adbd;margin-right:6px}.aia-pc .go{margin-top:10px;display:flex;gap:8px}.aia-pc button{border:0;border-radius:10px;padding:9px 16px;font:800 13px inherit;font-family:inherit;cursor:pointer}.aia-pc .ok{background:linear-gradient(110deg,#0560d8,#1a8cff);color:#fff}.aia-pc .no{background:#eef3fb;color:#44566f}.aia-pc button:disabled{opacity:.6;cursor:default}';
  css += '@media(max-width:700px){.aia-box{left:8px!important;right:8px!important;width:auto!important;max-width:none!important;box-sizing:border-box!important;height:calc(100vh - 110px)!important;height:calc(100dvh - 110px)!important;bottom:80px!important}.aia-box *{min-width:0}.aia-m{max-width:94%!important}.aia-f{gap:6px}.aia-f textarea{min-width:0;width:100%;font-size:16px}.aia-f button{flex:0 0 auto}.aia-bar{padding:8px}}';
  css += '.aia-dk textarea{width:100%;box-sizing:border-box;min-height:200px;max-height:340px;resize:vertical;border:1px solid #cfe0f7;border-radius:10px;padding:9px 10px;font:inherit;font-size:13px;line-height:1.5;color:#10265f;margin:6px 0}.aia-dk .hint{color:#6b7c93;font-size:12px}.aia-dk ol{margin:6px 0 4px;padding-left:20px}.aia-dk .go{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px}.aia-dk .go button,.aia-dk .go a{border:0;border-radius:999px;padding:9px 16px;font:800 13px inherit;font-family:inherit;cursor:pointer;text-decoration:none;display:inline-block}.aia-dk .go .ok,.aia-dk .go a{background:#0872e8;color:#fff}.aia-dk .go .no{background:#eef3fb;color:#41546f}.aia-dk button:disabled{opacity:.6}';
  var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
  var fab = document.createElement('button'); fab.type = 'button'; fab.className = 'aia-fab';
  fab.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"/></svg>Phân tích AI';
  var box = document.createElement('div'); box.className = 'aia-box';
  box.innerHTML = '<div class="aia-h"><div><b>Trợ lý phân tích AI</b><small>Đọc số liệu tổng hợp; chỉ đọc tên + ngày sinh khi bạn hỏi về sinh nhật</small></div><button type="button" class="aia-x" aria-label="Đóng">×</button></div>' +
    '<div class="aia-bar"><button type="button" class="aia-chip" data-a="analyze">✨ Phân tích trang này</button><button type="button" class="aia-chip on" data-s="page">Trang này</button><button type="button" class="aia-chip" data-s="web">Toàn web</button><button type="button" class="aia-chip" data-s="prog">🗓️ Lập/sửa khóa học</button></div>' +
    '<div class="aia-log"><div class="aia-m a">Xin chào! Bấm "Phân tích trang này" hoặc hỏi tôi bất kỳ điều gì về số liệu, ví dụ: "Chương trình nào sắp hết chỗ?", "Nhóm nào điểm thấp nhất?".</div></div>' +
    '<form class="aia-f"><textarea rows="1" placeholder="Hỏi về số liệu..." maxlength="800"></textarea><button type="submit">Gửi</button></form>';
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
  function card(j){
    var d = add('a', j.message || '', false);
    var c = document.createElement('div'); c.className = 'aia-pc';
    c.innerHTML = '<h5>' + (j.action === 'create' ? 'Khóa học mới' : 'Sửa: ' + esc(j.name || '')) + '</h5><table>' + j.changes.map(function(x){ return '<tr><td>' + esc(x.label) + '</td><td>' + (x.from ? '<s>' + esc(x.from) + '</s>' : '') + '<b>' + esc(x.to) + '</b></td></tr>'; }).join('') + '</table><div class="go"><button type="button" class="ok">Áp dụng</button><button type="button" class="no">Bỏ qua</button></div>';
    d.appendChild(c);
    var ok = c.querySelector('.ok'), no = c.querySelector('.no');
    no.onclick = function(){ c.querySelector('.go').innerHTML = '<span style="color:#8a98ad">Đã bỏ qua.</span>'; };
    ok.onclick = async function(){
      ok.disabled = no.disabled = true; ok.textContent = 'Đang lưu...';
      try {
        var r = await fetch('/api/ai-program', { method:'POST', headers:{ 'Content-Type':'application/json', 'X-Requested-With':'livotec' }, credentials:'same-origin', body: JSON.stringify({ op:'apply', action: j.action, id: j.id, fields: j.fields }) });
        var k = null; try { k = await r.json(); } catch(e){}
        c.querySelector('.go').innerHTML = k && k.ok ? '<b style="color:#128a4a">✓ Đã áp dụng: ' + esc(k.program.title) + '. Tải lại trang để thấy thay đổi.</b>' : '<span style="color:#c0392b">' + esc((k && k.error) || 'Không lưu được.') + '</span>';
      } catch(e){ c.querySelector('.go').innerHTML = '<span style="color:#c0392b">Không kết nối được máy chủ.</span>'; }
    };
    log.scrollTop = log.scrollHeight;
  }

  var API = function(path, body){ return fetch(path, { method:'POST', headers:{ 'Content-Type':'application/json', 'X-Requested-With':'livotec' }, credentials:'same-origin', body: JSON.stringify(body) }).then(function(r){ return r.json().catch(function(){ return null; }); }).catch(function(){ return null; }); };
  // Soạn bài giảng 3 bước: outline (admin sửa được) -> slide (xem trước) -> lưu và mở. Chưa lưu gì cho tới khi bấm "Lưu".
  async function deckFlow(j){
    var d = add('a', j.message || 'Tôi sẽ soạn outline trước, bạn xem và sửa rồi tôi mới tạo slide.', false), w = add('t', 'Đang soạn outline...');
    var o = await API('/api/ai-deck', { op:'outline', id: j.id, topic: j.topic, minutes: j.minutes, audience: j.audience }); w.remove();
    if (!o || !o.ok) { add('a e', (o && o.error) || 'Không soạn được outline, thử lại.'); return; }
    var c = document.createElement('div'); c.className = 'aia-pc aia-dk';
    c.innerHTML = '<h5>Outline: ' + esc(o.title) + (o.name && o.name !== o.title ? ' (' + esc(o.name) + ')' : '') + '</h5><div class="hint">Dòng bắt đầu bằng # là tên phần, dòng bắt đầu bằng - là ý chính. Bạn sửa trực tiếp rồi bấm tạo slide.</div><textarea spellcheck="false"></textarea><div class="go"><button type="button" class="ok">Tạo slide từ outline</button><button type="button" class="no">Bỏ qua</button></div>';
    c.querySelector('textarea').value = o.text; d.appendChild(c); log.scrollTop = log.scrollHeight;
    var ok = c.querySelector('.ok'), no = c.querySelector('.no'), go = c.querySelector('.go');
    no.onclick = function(){ go.innerHTML = '<span style="color:#8a98ad">Đã bỏ qua.</span>'; };
    ok.onclick = async function(){
      ok.disabled = no.disabled = true; ok.textContent = 'Đang viết slide (khoảng 30-60 giây)...';
      var s = await API('/api/ai-deck', { op:'slides', id: j.id, topic: j.topic, audience: j.audience, minutes: j.minutes, title: o.title, text: c.querySelector('textarea').value });
      if (!s || !s.ok) { ok.disabled = no.disabled = false; ok.textContent = 'Tạo slide từ outline'; add('a e', (s && s.error) || 'Không tạo được slide, thử lại.'); return; }
      var deck = s.deck, titles = deck.slides.filter(function(x){ return x.type === 'section' || x.type === 'title'; }).map(function(x){ return esc(x.title); });
      c.querySelector('textarea').style.display = 'none'; c.querySelector('.hint').innerHTML = 'Đã soạn <b>' + deck.slides.length + ' slide</b>. Các phần: ';
      var ol = document.createElement('ol'); ol.innerHTML = deck.slides.filter(function(x){ return x.type === 'section'; }).map(function(x){ return '<li>' + esc(x.title) + '</li>'; }).join(''); c.insertBefore(ol, go);
      go.innerHTML = '<button type="button" class="ok">Lưu và mở slide</button><button type="button" class="no">Bỏ qua</button>';
      go.querySelector('.no').onclick = function(){ go.innerHTML = '<span style="color:#8a98ad">Chưa lưu slide.</span>'; };
      go.querySelector('.ok').onclick = async function(){
        var b = go.querySelector('.ok'); b.disabled = true; b.textContent = 'Đang lưu...';
        var k = await API('/api/ai-deck', { op:'save', id: j.id, deck: deck });
        go.innerHTML = k && k.ok ? '<a href="/kiemtra/slides.html?id=' + encodeURIComponent(k.id) + '" target="_blank" rel="noopener">▶ Mở trình chiếu</a><span style="color:#128a4a;align-self:center;font-weight:700">✓ Đã lưu ' + k.slides + ' slide</span>' : '<span style="color:#c0392b">' + esc((k && k.error) || 'Không lưu được.') + '</span>';
      };
      log.scrollTop = log.scrollHeight;
    };
  }
  async function progAsk(q){
    if (busy) return; busy = true; btn.disabled = true;
    add('u', q); var w = add('t', 'Đang soạn...');
    try {
      var r = await fetch('/api/ai-program', { method:'POST', headers:{ 'Content-Type':'application/json', 'X-Requested-With':'livotec' }, credentials:'same-origin', body: JSON.stringify({ question: q, history: hist }) });
      var j = null; try { j = await r.json(); } catch(e){}
      w.remove();
      if (j && j.ok) { if (j.action === 'deck') deckFlow(j); else if (j.changes && j.changes.length) card(j); else add('a', j.message || ''); hist.push({ role:'user', content:q }, { role:'assistant', content: j.message || '' }); hist = hist.slice(-8); }
      else add('a e', (j && j.error) || 'Không soạn được, thử lại.');
    } catch(e){ w.remove(); add('a e', 'Không kết nối được máy chủ.'); }
    busy = false; btn.disabled = false;
  }
  async function ask(payload, shown){
    if (busy) return; busy = true; btn.disabled = true;
    add('u', shown); var w = add('t', 'Đang phân tích...');
    try {
      var r = await fetch('/api/ai-analyst', { method:'POST', headers:{ 'Content-Type':'application/json', 'X-Requested-With':'livotec' }, credentials:'same-origin', body: JSON.stringify(Object.assign({ page: page, scope: scope, history: hist }, payload)) });
      var j = null; try { j = await r.json(); } catch(e){}
      w.remove();
      if (j && j.ok) { add('a', j.answer, true); hist.push({ role:'user', content: shown }, { role:'assistant', content: j.answer }); hist = hist.slice(-8); }
      else add('a e', (j && j.error) || 'Không phân tích được, thử lại.');
    } catch(e){ w.remove(); add('a e', 'Không kết nối được máy chủ.'); }
    busy = false; btn.disabled = false;
  }
  fab.addEventListener('click', function(){ box.classList.toggle('on'); if (box.classList.contains('on')) ta.focus(); });
  box.querySelector('.aia-x').addEventListener('click', function(){ box.classList.remove('on'); });
  [].forEach.call(box.querySelectorAll('.aia-chip[data-s]'), function(c){ c.addEventListener('click', function(){ scope = c.dataset.s; ta.placeholder = scope === 'prog' ? 'Ví dụ: Tạo khoá Kỹ năng thuyết trình 14h thứ Sáu tuần sau, 30 chỗ. Hoặc: Soạn outline và slide về xử lý từ chối, 60 phút...' : 'Hỏi về số liệu...'; [].forEach.call(box.querySelectorAll('.aia-chip[data-s]'), function(x){ x.classList.toggle('on', x === c); }); }); });
  box.querySelector('.aia-chip[data-a]').addEventListener('click', function(){ ask({ mode:'analyze' }, '✨ Phân tích trang này'); });
  box.querySelector('form').addEventListener('submit', function(e){ e.preventDefault(); var q = ta.value.trim(); if (!q) return; ta.value = ''; if (scope === 'prog') progAsk(q); else ask({ question: q }, q); });
  ta.addEventListener('keydown', function(e){ if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); box.querySelector('form').requestSubmit(); } });
})();
