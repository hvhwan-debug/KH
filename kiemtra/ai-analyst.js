/* Trợ lý phân tích AI cho quản trị viên: nút nổi + khung chat. Chỉ nạp ở các trang quản trị. */
(function(){
  if (window.__aiAnalyst) return; window.__aiAnalyst = 1;
  var page = (location.pathname.split('/').pop() || '').replace(/\.html$/, '') || 'index';
  var hist = [], busy = false, scope = 'page';
  var css = '.aia-fab{position:fixed;right:20px;bottom:20px;z-index:9998;display:flex;align-items:center;gap:8px;border:0;border-radius:999px;padding:13px 18px;font:800 14px/1 inherit;font-family:inherit;color:#fff;cursor:pointer;background:linear-gradient(110deg,#0560d8,#1a8cff 55%,#36b4ff);box-shadow:0 10px 26px #0872e855,inset 0 1px 0 #ffffff55}.aia-fab svg{width:18px;height:18px}.aia-fab:hover{transform:translateY(-1px)}' +
  '.aia-box{position:fixed;right:20px;bottom:76px;z-index:9999;width:min(720px,calc(100vw - 24px));height:min(600px,calc(100vh - 100px));display:none;flex-direction:column;background:#fff;border:1px solid #dce9fb;border-radius:20px;box-shadow:0 22px 60px #10265f33;overflow:hidden;font-family:inherit;color:#263e6e}.aia-box.on{display:flex}' +
  '.aia-h{display:flex;align-items:center;justify-content:space-between;padding:14px 16px;background:linear-gradient(110deg,#0560d8,#1a8cff);color:#fff}.aia-h b{font-size:15px}.aia-h small{display:block;opacity:.85;font-size:11px;margin-top:2px}.aia-x{border:0;background:#ffffff26;color:#fff;width:28px;height:28px;border-radius:50%;cursor:pointer;font-size:16px}' +
  '.aia-bar{display:flex;gap:6px;padding:10px 12px;border-bottom:1px solid #e4edf9;flex-wrap:wrap}.aia-chip{border:1px solid #cfe0f7;background:#f3f8ff;color:#0a5bd0;border-radius:999px;padding:7px 12px;font:700 12px inherit;font-family:inherit;cursor:pointer}.aia-chip{display:inline-flex;align-items:center;gap:6px}.aia-i{width:14px;height:14px;flex:none}.aia-chip.on{background:#0872e8;color:#fff;border-color:#0872e8}' +
  '.aia-log{flex:1;overflow:auto;padding:14px;display:flex;flex-direction:column;gap:10px;background:#f7faff}.aia-m{max-width:88%;padding:10px 13px;border-radius:14px;font-size:13.5px;line-height:1.5;white-space:pre-wrap;word-break:break-word}.aia-m.u{align-self:flex-end;background:#0872e8;color:#fff;border-bottom-right-radius:4px}.aia-m.a{align-self:flex-start;background:#fff;border:1px solid #dce9fb;border-bottom-left-radius:4px}.aia-m.e{background:#fff1f1;border-color:#f5c2c2;color:#a02020}.aia-m.t{color:#6b7a96;font-style:italic}' +
  '.aia-f{display:flex;gap:8px;padding:10px 12px;border-top:1px solid #e4edf9;background:#fff}.aia-f textarea{flex:1;resize:none;border:1px solid #cfe0f7;border-radius:12px;padding:9px 11px;font:inherit;font-size:14px;height:40px;max-height:90px}.aia-f textarea:focus{outline:2px solid #bcd9ff}.aia-f button{border:0;border-radius:12px;background:#0872e8;color:#fff;font-weight:800;padding:0 16px;cursor:pointer}.aia-f button:disabled{opacity:.5}' +
  '.aia-m.a:not(.t):not(.e){white-space:normal;max-width:96%}.aia-m p{margin:0 0 8px}.aia-m p:last-child,.aia-m ul:last-child,.aia-m ol:last-child{margin-bottom:0}.aia-m ul,.aia-m ol{margin:0 0 8px;padding-left:20px}.aia-m li{margin:3px 0}.aia-m h4{margin:6px 0 6px;font-size:14px;color:#10265f}.aia-m code{background:#eef4fb;border-radius:4px;padding:0 4px;font-size:12.5px}' +
  '.aia-tw{overflow-x:auto;margin:6px 0 10px;border:1px solid #dce9fb;border-radius:12px}.aia-tw table{border-collapse:collapse;width:100%;min-width:100%;table-layout:auto;font-size:12.5px;background:#fff}.aia-tw th,.aia-tw td{word-break:normal!important;overflow-wrap:normal!important;hyphens:none!important;text-transform:none!important;letter-spacing:0!important}.aia-tw th:first-child,.aia-tw td:first-child{min-width:150px;max-width:230px;white-space:normal}.aia-tw td{min-width:48px}.aia-tw th{background:#eaf3ff;color:#10265f;font-weight:800;text-align:left;padding:8px 8px;white-space:normal;vertical-align:bottom;line-height:1.25}.aia-tw td{padding:7px 8px;border-top:1px solid #e8f0fb;color:#263e6e;vertical-align:top}.aia-tw tr:nth-child(even) td{background:#f8fbff}' + '@media print{.aia-fab,.aia-box{display:none!important}}';
  css += '.aia-pc{background:#fff;border:1px solid #bcd6f7;border-radius:14px;padding:12px;margin-top:8px;font-size:13px}.aia-pc h5{margin:0 0 8px;font-size:13px;color:#0a4fb8}.aia-pc table{width:100%;border-collapse:collapse}.aia-pc td{padding:5px 6px;border-top:1px solid #edf3fc;vertical-align:top}.aia-pc td:first-child{width:34%;color:#5b6f8f;font-weight:700}.aia-pc s{color:#a3adbd;margin-right:6px}.aia-pc .go{margin-top:10px;display:flex;gap:8px}.aia-pc button{border:0;border-radius:10px;padding:9px 16px;font:800 13px inherit;font-family:inherit;cursor:pointer}.aia-pc .ok{background:linear-gradient(110deg,#0560d8,#1a8cff);color:#fff}.aia-pc .no{background:#eef3fb;color:#44566f}.aia-pc button:disabled{opacity:.6;cursor:default}';
  css += '@media(max-width:700px){.aia-box{left:8px!important;right:8px!important;width:auto!important;max-width:none!important;box-sizing:border-box!important;height:calc(100vh - 110px)!important;height:calc(100dvh - 110px)!important;bottom:80px!important}.aia-box *{min-width:0}.aia-m{max-width:94%!important}.aia-f{gap:6px}.aia-f textarea{min-width:0;width:100%;font-size:16px}.aia-f button{flex:0 0 auto}.aia-bar{padding:8px}}';
  css += '.aia-ck{margin:8px 0;border:1px solid #d5e6fc;border-radius:12px;padding:8px 10px;background:#f7fbff;font-size:12.5px}.aia-ck b{display:block;color:#0a4fb8;margin-bottom:5px}.aia-ck div{display:flex;gap:7px;align-items:flex-start;padding:2px 0;color:#24385f}.aia-ck i{flex:none;width:12px;height:12px;border-radius:50%;margin-top:3px;background:#1aa56a;box-shadow:inset 0 0 0 3px #fff,0 0 0 1.5px #1aa56a}.aia-ck .n i{background:#f0a21c;box-shadow:inset 0 0 0 3px #fff,0 0 0 1.5px #f0a21c}.aia-ck .n span{color:#7a4b00}.aia-ck em{font-style:normal;color:#a06a10}';
  css += '.aia-dk .otw{max-height:420px;overflow:auto;border:1px solid #cfe0f7;border-radius:12px}.aia-dk table.ot{width:100%;border-collapse:collapse;font-size:12.5px;table-layout:fixed}.ot th{position:sticky;top:0;background:#0a64d8;color:#fff;text-align:left;padding:7px 8px;font-size:11.5px;letter-spacing:.04em;text-transform:uppercase;z-index:1}.ot td{border-top:1px solid #e3edfb;padding:3px 4px;vertical-align:top}.ot th.k{color:#fff}.ot .k{width:46px;text-align:center;font-weight:800;color:#0a4fb8;padding-top:9px}.ot .m{width:54px}.ot .x{width:26px;text-align:center}.aia-dk .ot textarea{width:100%;box-sizing:border-box;border:1px solid transparent;border-radius:7px;padding:5px 6px!important;font:inherit;font-size:12.5px;resize:none;overflow:hidden;background:transparent;min-height:0!important;max-height:none!important;line-height:1.35;margin:0;box-shadow:none}.ot textarea:hover{background:#f6faff}.ot textarea:focus{outline:none;border-color:#7fb6f5;background:#fff}.ot tr.sec td{background:#e7f1ff}.ot tr.sec textarea{font-weight:800;color:#0a2a6b}.ot tr.sub td{background:#f4f9ff}.ot tr.sub textarea{font-weight:700}.ot tr.clm textarea{font-style:italic;color:#6a4d00;background:#fff8e1}.ot tr.mth textarea{color:#0a4f8f;background:#eaf5ff}.ot tr.slr textarea{color:#0b5d3b;background:#eafaf1}tr.slr .k{color:#128a4a;font-size:10.5px;padding-top:10px}tr.mth .k{color:#0a64d8;font-size:10.5px;padding-top:10px}.ot tr.clm .k{color:#b88400;font-size:10.5px;padding-top:10px}.ot .del{border:0;background:none;color:#b0bdd0;cursor:pointer;font-size:15px;padding:4px}.ot .del:hover{color:#d33}.ot .add{border:0;background:none;color:#0a64d8;font:700 11.5px inherit;font-family:inherit;cursor:pointer;padding:5px 6px}.ot tr.tbl textarea{font-family:monospace;font-size:11.5px;overflow:auto}.aia-dk .otw~textarea{display:none}';
  css += '.aia-dk textarea{width:100%;box-sizing:border-box;min-height:200px;max-height:340px;resize:vertical;border:1px solid #cfe0f7;border-radius:10px;padding:9px 10px;font:inherit;font-size:13px;line-height:1.5;color:#10265f;margin:6px 0}.aia-dk .hint{color:#6b7c93;font-size:12px}.aia-dk ol{margin:6px 0 4px;padding-left:20px}.aia-dk .go{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px}.aia-dk .go button,.aia-dk .go a{border:0;border-radius:999px;padding:9px 16px;font:800 13px inherit;font-family:inherit;cursor:pointer;text-decoration:none;display:inline-block}.aia-dk .go .ok,.aia-dk .go a{background:#0872e8;color:#fff}.aia-dk .go .no{background:#eef3fb;color:#41546f}.aia-dk button:disabled{opacity:.6}';
  css += '.aia-fab.aia-inbar{position:static!important;flex:0 0 auto;width:40px;height:40px;padding:0!important;margin:0 0 0 auto;justify-content:center;font-size:0!important;gap:0!important;border-radius:12px;box-shadow:none}.aia-fab.aia-inbar svg{width:20px!important;height:20px!important}.aia-inbar~.kt-burger{margin-left:0}';
  var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
  var fab = document.createElement('button'); fab.type = 'button'; fab.className = 'aia-fab';
  fab.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"/></svg>Phân tích AI';
  var box = document.createElement('div'); box.className = 'aia-box';
  box.innerHTML = '<div class="aia-h"><div><b>Trợ lý phân tích AI</b><small>Đọc số liệu tổng hợp; chỉ đọc tên + ngày sinh khi bạn hỏi về sinh nhật</small></div><button type="button" class="aia-x" aria-label="Đóng">×</button></div>' +
    '<div class="aia-bar"><button type="button" class="aia-chip" data-a="analyze"><svg class="aia-i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"/></svg>Phân tích trang này</button><button type="button" class="aia-chip on" data-s="page">Trang này</button><button type="button" class="aia-chip" data-s="web">Toàn web</button><button type="button" class="aia-chip" data-s="prog"><svg class="aia-i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M8 3v4M16 3v4M3.5 10h17M8 14.5h3M13 14.5h3"/></svg>Lập/sửa khóa học</button></div>' +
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

  // Outline hiển thị dạng BẢNG (Mục | Nội dung | Dẫn chứng | Phút); nội dung được ghi ngược vào textarea ẩn theo cùng định dạng văn bản
  function outlineTable(host, ta){
    var ROM = ['I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII','XIII','XIV'], M = parseOL(ta.value);
    function parseOL(t){
      var m = { obj: [], secs: [], ex: [], total: 0 }, sec = null, sub = null, inObj = false, inSch = false, tbl = null;
      String(t || '').split(/\r?\n/).forEach(function(ln){
        ln = ln.trim(); if (!ln) { tbl = null; return; } var x;
        if (inSch && ln[0] !== '#') { x = /^[-*•]\s*(.*?)\s*\|\s*(\d{1,3})\s*phút\s*\|\s*sau phần\s*(\d{1,2})/i.exec(ln); if (x) m.ex.push({ label: x[1], min: x[2], pos: +x[3] }); }
        else if ((x = /^##\s+(.*)$/.exec(ln))) { tbl = null; inObj = false; inSch = false; if (sec) { sub = { title: x[1].replace(/^\d+[.)]\s*/, ''), claim: '', args: [] }; sec.subs.push(sub); } }
        else if (/^#/.test(ln)) { tbl = null; sub = null; var h = /^#\s*(.*?)(?:\s*\((\d{1,3})\s*phút\))?$/i.exec(ln), tt = h[1].replace(/^(?:phần\s+)?[IVXLC]+[.):\-]\s+/i, '');
          if (/^lịch tổ chức/i.test(tt)) { inSch = true; inObj = false; sec = null; m.total = +(h[2] || 0); }
          else if (inSch = false, /^mục tiêu\b/i.test(tt)) { inObj = true; sec = null; } else { inObj = false; sec = { title: tt, min: h[2] || '', claim: '', method: '', sl: [], subs: [], tbl: '', pts: [] }; m.secs.push(sec); } }
        else if (inObj) m.obj.push(ln.replace(/^[-*•]\s*/, ''));
        else if (sec && /^@\s*/.test(ln)) { sec.sl.push(ln.replace(/^@\s*/, '').replace(/^slide\s*\d+\s*[:.\-]\s*/i, '')); }
        else if (sec && /^>\s*hoạt động\s*:/i.test(ln)) { sec.method = ln.replace(/^>\s*hoạt động\s*:\s*/i, ''); }
        else if (sec && /^>/.test(ln)) { var c = ln.replace(/^>\s*(?:luận điểm\s*:\s*)?/i, ''); if (sub) sub.claim = c; else sec.claim = c; }
        else if (sec && ln[0] === '|') { sec.tbl += (sec.tbl ? '\n' : '') + ln; }
        else if (sec && (x = /^[-*•]\s*[a-h][.)]\s+(.*)$/i.exec(ln))) { if (!sub) { sub = { title: '', claim: '', args: [] }; sec.subs.push(sub); } var p = x[1].split(/\s*\|\|\s*/); sub.args.push({ t: p[0], e: (p[1] || '').replace(/^dẫn chứng\s*:\s*/i, '') }); }
        else if (sec) sec.pts.push(ln.replace(/^[-*•]\s*/, ''));
      });
      return m;
    }
    function ser(){
      var o = [], nSl = 0;
      if (M.obj.length) o.push('# MỤC TIÊU\n' + M.obj.map(function(p){ return '- ' + p; }).join('\n'));
      M.secs.forEach(function(s, i){
        var t = '# ' + ROM[i] + '. ' + s.title + (s.min ? ' (' + s.min + ' phút)' : '');
        if (s.claim) t += '\n> Luận điểm: ' + s.claim;
        if (s.method) t += '\n> Hoạt động: ' + s.method;
        s.sl.forEach(function(l){ t += '\n@ Slide ' + (++nSl) + ': ' + l; });
        s.subs.forEach(function(u, k){ t += '\n## ' + (k + 1) + '. ' + u.title; if (u.claim) t += '\n> Luận điểm: ' + u.claim; u.args.forEach(function(a, q){ t += '\n- ' + 'abcdefgh'.charAt(q) + '. ' + a.t + (a.e ? ' || Dẫn chứng: ' + a.e : ''); }); });
        s.pts.forEach(function(p){ t += '\n- ' + p; }); if (s.tbl) t += '\n' + s.tbl; o.push(t);
      });
      if (M.ex.length) o.push('# LỊCH TỔ CHỨC (' + (M.total || 0) + ' phút)\n' + M.ex.map(function(e){ return '- ' + e.label + ' | ' + (e.min || 0) + ' phút | sau phần ' + e.pos; }).join('\n'));
      ta.value = o.join('\n\n');
    }

    // Lịch tổ chức: dòng thời gian theo giờ, gồm các phần nội dung và các dòng mở đầu, giải lao, kiểm tra, hỏi đáp; tổng phải bằng thời lượng dự kiến
    function hm(t){ return ('0' + Math.floor(t / 60)).slice(-2) + ':' + ('0' + (t % 60)).slice(-2); }
    function timeline(){
      var items = [], c = 0;
      function exAt(pos){ M.ex.forEach(function(e, i){ if (+e.pos === pos) items.push({ ex: i, label: e.label, min: +e.min || 0 }); }); }
      exAt(0);
      M.secs.forEach(function(s, i){ items.push({ sec: i, label: ROM[i] + '. ' + s.title, min: +s.min || 0 }); exAt(i + 1); });
      M.ex.forEach(function(e, i){ if (+e.pos > M.secs.length || +e.pos < 0) items.push({ ex: i, label: e.label, min: +e.min || 0 }); });
      items.forEach(function(it){ it.at = c; c += it.min; });
      return { items: items, sum: c };
    }
    function schHtml(){
      var T = timeline(), want = M.total || 0, diff = want ? want - T.sum : 0;
      var h = '<table class="ot" style="margin-top:10px"><thead><tr><th class="k">Giờ</th><th>Lịch tổ chức theo thời gian dự kiến</th><th></th><th class="m">Phút</th><th class="x"></th></tr></thead><tbody>';
      T.items.forEach(function(it){
        var isEx = it.ex != null;
        h += '<tr class="' + (isEx ? 'clm' : 'sub') + '"><td class="k" data-at="1">' + hm(it.at) + '</td><td>' + (isEx ? '<input data-xl="' + it.ex + '" value="' + esc(it.label) + '" style="width:100%;box-sizing:border-box;border:1px solid #cfe0f7;border-radius:6px;padding:4px 6px;font:inherit">' : esc(it.label)) + '</td><td></td><td class="m">' + (isEx ? '<input data-xm="' + it.ex + '" value="' + esc(String(it.min)) + '" style="width:40px;border:1px solid #cfe0f7;border-radius:6px;padding:3px">' : it.min) + '</td><td class="x">' + (isEx ? '<button type="button" class="del" data-d="x' + it.ex + '">×</button>' : '') + '</td></tr>';
      });
      h += '<tr><td></td><td colspan="4"><button type="button" class="add" data-a="ex">+ Thêm dòng thời gian</button></td></tr>';
      h += '<tr class="sec"><td class="k">Tổng</td><td colspan="2" data-tot="1">' + totMsg(T.sum, want) + '</td><td class="m"><b>' + T.sum + '</b></td><td class="x"></td></tr>';
      if (want) h += '<tr data-balr="1"' + (diff ? '' : ' style="display:none"') + '><td></td><td colspan="4"><button type="button" class="add" data-a="bal">Cân lại phút các phần cho đủ ' + want + ' phút</button></td></tr>';
      return h + '</tbody></table>';
    }
    function totMsg(sum, want){ return want ? (sum === want ? '<span style="color:#0a7a3d">Khớp thời lượng dự kiến ' + want + ' phút</span>' : '<span style="color:#c0392b">' + (sum < want ? 'Thiếu ' + (want - sum) : 'Thừa ' + (sum - want)) + ' phút so với dự kiến ' + want + ' phút</span>') : 'Tổng thời gian dự kiến'; }
    function renderSch(){ var d = host.querySelector('.sch'); if (d) d.innerHTML = (M.ex.length || M.total) ? schHtml() : ''; }
    function updSch(){
      var T = timeline(), d = host.querySelector('.sch'); if (!d) return;
      var ats = d.querySelectorAll('[data-at]'); T.items.forEach(function(it, i){ if (ats[i]) ats[i].textContent = hm(it.at); });
      var tot = d.querySelector('[data-tot]'); if (tot) { tot.innerHTML = totMsg(T.sum, M.total || 0); tot.parentNode.querySelector('.m b').textContent = T.sum; }
      var br = d.querySelector('[data-balr]'); if (br) br.style.display = (M.total && T.sum !== M.total) ? '' : 'none';
    }
    function balance(){
      var T = timeline(), want = M.total, exSum = M.ex.reduce(function(a, e){ return a + (+e.min || 0); }, 0), avail = Math.max(M.secs.length, want - exSum), cur = M.secs.reduce(function(a, s){ return a + (+s.min || 0); }, 0) || M.secs.length, left = avail, mins = M.secs.map(function(s, i){ var v = Math.max(1, Math.floor(((+s.min || cur / M.secs.length) / cur) * avail)); left -= v; return v; });
      for (var g = 0; left !== 0 && g < 500 && mins.length; g++) { var i = g % mins.length; if (left > 0) { mins[i]++; left--; } else if (mins[i] > 1) { mins[i]--; left++; } }
      M.secs.forEach(function(s, i){ s.min = String(mins[i]); });
    }
    function cell(v, set, cls){ return '<textarea rows="1" spellcheck="false" data-s="' + set + '">' + esc(v) + '</textarea>'; }
    var H = [];
    function row(cls, k, a, b, mn, del){ H.push('<tr class="' + cls + '"><td class="k">' + k + '</td><td>' + a + '</td><td>' + (b == null ? '' : b) + '</td><td class="m">' + (mn || '') + '</td><td class="x">' + (del || '') + '</td></tr>'); }
    var view = 'o';
    function renderSlides(){
      var n = 0, h = [];
      M.secs.forEach(function(sc, i){
        h.push('<tr class="sec"><td class="k">' + ROM[i] + '</td><td colspan="3">' + esc(sc.title) + '</td><td class="x"></td></tr>');
        sc.sl.forEach(function(l, j){ n++; h.push('<tr class="slr"><td class="k">Slide ' + n + '</td><td colspan="3"><textarea rows="2" spellcheck="false" data-sl="' + i + '_' + j + '">' + esc(l) + '</textarea></td><td class="x"><button type="button" class="del" data-d="l' + i + '_' + j + '">×</button></td></tr>'); });
        h.push('<tr><td></td><td colspan="4"><button type="button" class="add" data-a="l' + i + '">+ Thêm slide vào phần này</button></td></tr>');
      });
      return '<table class="ot"><thead><tr><th class="k">Slide</th><th colspan="3">Nội dung hiển thị trên slide (' + n + ' slide)</th><th class="x"></th></tr></thead><tbody>' + h.join('') + '</tbody></table>';
    }
    function tabs(){ return '<div class="otabs" style="display:flex;gap:6px;margin:0 0 8px"><button type="button" class="btn sm' + (view === 'o' ? ' pri' : '') + '" data-v="o">Outline</button><button type="button" class="btn sm' + (view === 's' ? ' pri' : '') + '" data-v="s">Bản trình bày (từng slide)</button></div>'; }
    function render(){
      H = [];
      M.obj.forEach(function(p, i){ row('obj', i ? '•' : 'MỤC TIÊU ĐÀO TẠO', cell(p), '', '', '<button type="button" class="del" data-d="o' + i + '">×</button>'); });
      H.push('<tr><td></td><td colspan="4"><button type="button" class="add" data-a="obj">+ Thêm mục tiêu đào tạo</button></td></tr>');
      M.secs.forEach(function(s, i){
        row('sec', ROM[i], cell(s.title), '', '<input value="' + esc(s.min) + '" data-m="' + i + '" style="width:40px;border:1px solid #cfe0f7;border-radius:6px;padding:3px">', '<button type="button" class="del" data-d="s' + i + '">×</button>');
        row('clm', 'Luận điểm', cell(s.claim), '', '', '');
        row('mth', 'Hoạt động', cell(s.method), '', '', '');
        s.subs.forEach(function(u, k){
          row('sub', (k + 1) + '.', cell(u.title), '', '', '<button type="button" class="del" data-d="u' + i + '_' + k + '">×</button>');
          row('clm', 'Luận điểm', cell(u.claim), '', '', '');
          u.args.forEach(function(a, q){ row('arg', 'abcdefgh'.charAt(q) + '.', cell(a.t), cell(a.e), '', '<button type="button" class="del" data-d="a' + i + '_' + k + '_' + q + '">×</button>'); });
          H.push('<tr><td></td><td colspan="4"><button type="button" class="add" data-a="a' + i + '_' + k + '">+ Thêm luận cứ</button></td></tr>');
        });
        H.push('<tr><td></td><td colspan="4"><button type="button" class="add" data-a="u' + i + '">+ Thêm tiểu mục</button></td></tr>');
        if (s.tbl) row('tbl', 'Bảng', '<textarea rows="3" spellcheck="false" data-s="t' + i + '">' + esc(s.tbl) + '</textarea>', '', '', '<button type="button" class="del" data-d="t' + i + '">×</button>');
      });
      H.push('<tr><td></td><td colspan="4"><button type="button" class="add" data-a="sec">+ Thêm phần</button></td></tr>');
      if (view === 's') { host.innerHTML = tabs() + renderSlides(); [].forEach.call(host.querySelectorAll('textarea'), fit); ser(); return; }
      host.innerHTML = tabs() + '<table class="ot"><thead><tr><th class="k">Mục</th><th>Nội dung (luận điểm / luận cứ)</th><th>Dẫn chứng</th><th class="m">Phút</th><th class="x"></th></tr></thead><tbody>' + H.join('') + '</tbody></table><div class="sch"></div>'; renderSch();
      [].forEach.call(host.querySelectorAll('textarea'), fit);
      ser();
    }
    function fit(t){ t.style.height = 'auto'; t.style.height = (t.scrollHeight + 2) + 'px'; }
    host._refit = function(){ [].forEach.call(host.querySelectorAll('textarea'), fit); }; // gọi lại khi bảng vừa hiện ra (tab đang ẩn thì chiều cao đo được bằng 0)
    function target(el){ // đường dẫn của ô: thứ tự textarea theo đúng thứ tự dựng bảng
      var all = [].slice.call(host.querySelectorAll('textarea')), idx = all.indexOf(el), n = 0, out = null;
      function hit(fnSet){ if (n++ === idx) out = fnSet; }
      M.obj.forEach(function(p, i){ hit(function(v){ M.obj[i] = v; }); });
      M.secs.forEach(function(s, i){
        hit(function(v){ s.title = v; }); hit(function(v){ s.claim = v; }); hit(function(v){ s.method = v; });
        s.subs.forEach(function(u){ hit(function(v){ u.title = v; }); hit(function(v){ u.claim = v; }); u.args.forEach(function(a){ hit(function(v){ a.t = v; }); hit(function(v){ a.e = v; }); }); });
        if (s.tbl) hit(function(v){ s.tbl = v; });
      });
      return out;
    }
    host.addEventListener('input', function(e){
      var t = e.target; if (t.dataset && t.dataset.sl) { var q = t.dataset.sl.split('_').map(Number); M.secs[q[0]].sl[q[1]] = t.value.replace(/\n/g, ' '); fit(t); ser(); return; }
      if (t.tagName === 'TEXTAREA') { var set = target(t); if (set) set(t.value.replace(/\n(?!\|)/g, t.dataset.s && (t.dataset.s[0] === 't' || t.dataset.s[0] === 'l') ? '\n' : ' ')); fit(t); ser(); }
      else if (t.dataset && t.dataset.m != null) { M.secs[+t.dataset.m].min = t.value.replace(/\D/g, '').slice(0, 3); ser(); updSch(); }
      else if (t.dataset && t.dataset.xm != null) { M.ex[+t.dataset.xm].min = t.value.replace(/\D/g, '').slice(0, 3); ser(); updSch(); }
      else if (t.dataset && t.dataset.xl != null) { M.ex[+t.dataset.xl].label = t.value.replace(/\|/g, '/'); ser(); }
    });
    host.addEventListener('click', function(e){
      var b = e.target.closest('button'); if (!b) return; var d = b.dataset.d, a = b.dataset.a, p;
      if (b.dataset.v) { view = b.dataset.v; render(); return; }
      if (d && d[0] === 'l') { var lq = d.slice(1).split('_').map(Number); M.secs[lq[0]].sl.splice(lq[1], 1); render(); return; }
      if (a && a[0] === 'l') { M.secs[+a.slice(1)].sl.push(''); render(); return; }
      if (d && d[0] === 'x') { M.ex.splice(+d.slice(1), 1); render(); return; }
      if (a === 'ex') { M.ex.push({ label: 'Nội dung bổ sung', min: '5', pos: M.secs.length }); render(); return; }
      if (a === 'bal') { balance(); render(); return; }
      if (d) { var k = d[0], r = d.slice(1).split('_').map(Number);
        if (k === 'o') { var prevTxt = ta.value, gone = M.obj[r[0]]; M.obj.splice(r[0], 1); setTimeout(function(){ host.dispatchEvent(new CustomEvent('objchange', { detail: { removed: gone, prev: prevTxt } })); }, 0); } else if (k === 's') M.secs.splice(r[0], 1); else if (k === 'u') M.secs[r[0]].subs.splice(r[1], 1); else if (k === 'a') M.secs[r[0]].subs[r[1]].args.splice(r[2], 1); else if (k === 't') M.secs[r[0]].tbl = ''; }
      else if (a === 'obj') M.obj.push('');
      else if (a === 'sec') M.secs.push({ title: 'Phần mới', min: '', claim: '', method: '', sl: [], subs: [], tbl: '', pts: [] });
      else if (a[0] === 'u') M.secs[+a.slice(1)].subs.push({ title: 'Tiểu mục mới', claim: '', args: [{ t: '', e: '' }] });
      else if (a[0] === 'a') { p = a.slice(1).split('_').map(Number); M.secs[p[0]].subs[p[1]].args.push({ t: '', e: '' }); }
      render();
    });
    render();
  }
  window.KHDeck = { outlineTable: outlineTable, esc: esc };
  // Soạn bài giảng 3 bước: outline (admin sửa được) -> slide (xem trước) -> lưu và mở. Chưa lưu gì cho tới khi bấm "Lưu".
  async function deckFlow(j){
    var d = add('a', j.message || 'Tôi sẽ soạn outline trước, bạn xem và sửa rồi tôi mới tạo slide.', false), w = add('t', 'Đang soạn outline...');
    var o = await API('/api/ai-deck', { op:'outline', id: j.id, topic: j.topic, minutes: j.minutes, audience: j.audience }); w.remove();
    if (!o || !o.ok) { add('a e', (o && o.error) || 'Không soạn được outline, thử lại.'); return; }
    var c = document.createElement('div'); c.className = 'aia-pc aia-dk';
    c.innerHTML = '<h5>Outline: ' + esc(o.title) + (o.name && o.name !== o.title ? ' (' + esc(o.name) + ')' : '') + '</h5><div class="hint">Outline theo khuôn: Mục tiêu đào tạo, các Phần I, II, mỗi phần có tiểu mục 1, 2 và luận cứ a, b kèm dẫn chứng. Bấm vào ô để sửa, bấm × để xoá dòng, bấm + để thêm, rồi bấm tạo slide.</div><textarea spellcheck="false"></textarea><div class="go"><button type="button" class="ok">Tạo slide từ outline</button><button type="button" class="no">Bỏ qua</button></div>';
    c.querySelector('textarea').value = o.text; c.querySelector('textarea').insertAdjacentHTML('beforebegin', '<div class="otw"></div>'); outlineTable(c.querySelector('.otw'), c.querySelector('textarea')); d.appendChild(c); log.scrollTop = log.scrollHeight;
    var ok = c.querySelector('.ok'), no = c.querySelector('.no'), go = c.querySelector('.go');
    no.onclick = function(){ go.innerHTML = '<span style="color:#8a98ad">Đã bỏ qua.</span>'; };
    ok.onclick = async function(){
      ok.disabled = no.disabled = true; ok.textContent = 'Đang viết slide (khoảng 30-60 giây)...';
      var s = await API('/api/ai-deck', { op:'slides', id: j.id, topic: j.topic, audience: j.audience, minutes: j.minutes, title: o.title, text: c.querySelector('textarea').value });
      if (!s || !s.ok) { ok.disabled = no.disabled = false; ok.textContent = 'Tạo slide từ outline'; add('a e', (s && s.error) || 'Không tạo được slide, thử lại.'); return; }
      var deck = s.deck, titles = deck.slides.filter(function(x){ return x.type === 'section' || x.type === 'title'; }).map(function(x){ return esc(x.title); });
      c.querySelector('textarea').style.display = 'none'; c.querySelector('.otw').style.display = 'none'; c.querySelector('.hint').innerHTML = 'Đã soạn <b>' + deck.slides.length + ' slide</b>. Các phần: ';
      var ol = document.createElement('ol'); ol.innerHTML = deck.slides.filter(function(x){ return x.type === 'section'; }).map(function(x){ return '<li>' + esc(x.title) + '</li>'; }).join(''); c.insertBefore(ol, go);
      if (s.check && s.check.items) { var ck = document.createElement('div'); ck.className = 'aia-ck'; ck.innerHTML = '<b>Kiểm tra tiêu chuẩn slide đào tạo: ' + s.check.passed + '/' + s.check.total + ' đạt</b>' + s.check.items.map(function(x){ return '<div class="' + (x.ok ? 'y' : 'n') + '"><i></i><span>' + esc(x.name) + (x.note && !x.ok ? ' <em>(' + esc(x.note) + ')</em>' : '') + '</span></div>'; }).join(''); c.insertBefore(ck, go); }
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
  async function progAsk(q, curId){
    if (busy) return; busy = true; btn.disabled = true;
    add('u', q); var w = add('t', 'Đang soạn...');
    try {
      var r = await fetch('/api/ai-program', { method:'POST', headers:{ 'Content-Type':'application/json', 'X-Requested-With':'livotec' }, credentials:'same-origin', body: JSON.stringify({ question: curId ? q + ' (đang xem chương trình có mã ' + curId + ')' : q, history: hist }) });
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
  [].forEach.call(box.querySelectorAll('.aia-chip[data-s]'), function(c){ c.addEventListener('click', function(){ scope = c.dataset.s; ta.placeholder = scope === 'prog' ? 'Ví dụ: Tạo khoá Kỹ năng thuyết trình 14h thứ Sáu tuần sau, 30 chỗ. Hoặc: Soạn outline và slide về xử lý từ chối, 60 phút...' : 'Hỏi về số liệu...'; [].forEach.call(box.querySelectorAll('.aia-chip[data-s]'), function(x){ x.classList.toggle('on', x === c); }); }); });
  box.querySelector('.aia-chip[data-a]').addEventListener('click', function(){ ask({ mode:'analyze' }, 'Phân tích trang này'); });
  box.querySelector('form').addEventListener('submit', function(e){ e.preventDefault(); var q = ta.value.trim(); if (!q) return; ta.value = '';
    // Lệnh soạn outline / slide / bài giảng luôn chuyển sang chế độ lập khoá học, kể cả khi đang ở "Trang này" hoặc "Toàn web" và gõ sai chính tả (ouline, outlin...)
    if (scope !== 'prog' && /ou?t?-?\s?line|ouline|outlin|slide|bài giảng|giáo án|trình chiếu|bố cục/i.test(q)) {
      scope = 'prog'; ta.placeholder = 'Ví dụ: Soạn outline và slide về xử lý từ chối, 60 phút...';
      [].forEach.call(box.querySelectorAll('.aia-chip[data-s]'), function(x){ x.classList.toggle('on', x.dataset.s === 'prog'); });
    }
    if (scope === 'prog') { var mm = /#p\/([A-Za-z0-9_-]{3,40})/.exec(location.hash); progAsk(q, mm ? mm[1] : ''); } else ask({ question: q }, q); });
  ta.addEventListener('keydown', function(e){ if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); box.querySelector('form').requestSubmit(); } });
})();
