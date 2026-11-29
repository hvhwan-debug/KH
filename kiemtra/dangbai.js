/* Mục "Đăng bài" trong trang quản trị (kiemtra/admin). JS thuần, không thư viện.
   Gọi Azure Function /api/fb-post của chính KH (cùng phiên đăng nhập admin), không cần máy chủ riêng.
   AI viết bài theo hồ sơ trang + quy tắc phân phối của Meta, đăng ngay hoặc hẹn giờ (Facebook tự giữ lịch),
   lấy chỉ số 30 ngày và rút "công thức" để các bài sau sát gu người đọc hơn.
   Mọi chữ lấy từ máy chủ/AI chèn bằng textContent (không dùng innerHTML). */
(function () {
  'use strict';

  var API = '/api/fb-post';
  var DRAFT = 'dangbai.draft.v2';
  var CHUNK = 3 * 1024 * 1024;
  var KINDS = [['text', 'Bài chữ'], ['photo', 'Bài ảnh'], ['reel', 'Reels']];
  var STATUS = { sending: 'Đang gửi', uploading: 'Facebook đang nhận video', scheduled: 'Đã hẹn giờ', posted: 'Đã đăng', failed: 'Lỗi' };
  var TZ = 'Asia/Ho_Chi_Minh';

  var root = null, mounted = false, data = null, el = {};
  var draft = loadDraft();
  var file = null, fileUrl = '', fileInfo = null, frames = [], framesP = null, upId = '', renderUrl = '', renderOv = '', renderReady = false, localOut = null, localOutUrl = '', logoImg = null, lintTimer = 0, lastLint = { block: [], warn: [] };

  /* ---------- tiện ích ---------- */
  function loadDraft() { try { return Object.assign({ kind: 'text', idea: '', caption: '', overlay: '', when: 'now', at: '' }, JSON.parse(localStorage.getItem(DRAFT)) || {}); } catch (_) { return { kind: 'text', idea: '', caption: '', overlay: '', when: 'now', at: '' }; } }
  function saveDraft() { try { localStorage.setItem(DRAFT, JSON.stringify(draft)); } catch (_) {} }
  function h(tag, attrs) {
    var e = document.createElement(tag); attrs = attrs || {};
    Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v;
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
      else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
    });
    (function add(list) { list.forEach(function (c) { if (c == null || c === false) return; if (Array.isArray(c)) return add(c); e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); }); })(Array.prototype.slice.call(arguments, 2));
    return e;
  }
  function say(node, text, kind) { node.textContent = text || ''; node.className = 'db-msg' + (kind ? ' ' + kind : ''); }
  function fmt(ts, opt) { try { return new Date(ts).toLocaleString('vi-VN', Object.assign({ timeZone: TZ, hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }, opt || {})); } catch (_) { return ''; } }
  function num(n) { return n == null ? '–' : Number(n).toLocaleString('vi-VN'); }
  function busy(btn, on, label) { if (!btn) return; if (on) { btn.dataset.l = btn.textContent; btn.textContent = label || 'Đang làm…'; btn.disabled = true; } else { btn.textContent = btn.dataset.l || btn.textContent; btn.disabled = false; } }

  async function call(method, body, query) {
    var r = await fetch(API + (query || ''), { method: method, credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'livotec' }, body: body ? JSON.stringify(body) : undefined });
    var j = {}; try { j = await r.json(); } catch (_) {}
    if (j && j.items) { data = Object.assign(data || {}, j); renderAll(); }
    if (!r.ok && !(r.status === 202)) { var e = new Error(j.error || ('Lỗi máy chủ (' + r.status + ')')); e.status = r.status; e.body = j; throw e; }
    return j;
  }

  /* ---------- CSS ---------- */
  function injectCss() {
    if (document.getElementById('db2-style')) return;
    var css = [
      '.db{display:grid;gap:14px;grid-template-columns:minmax(0,1fr)}',
      '.db>*{min-width:0}',
      '.db h2{margin:0;font-size:19px;letter-spacing:-.01em}',
      '.db h3{margin:0 0 10px;font-size:15px}',
      '.db .card{margin:0}',
      '.db-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}',
      '.db-in{width:100%;box-sizing:border-box;border:1.5px solid var(--line);background:var(--surface);color:var(--ink);border-radius:12px;padding:10px 12px;font:inherit;font-size:14px;line-height:1.5}',
      '.db-in:focus{outline:2px solid var(--brand);outline-offset:1px}',
      'textarea.db-in{min-height:84px;resize:vertical}',
      'textarea.db-cap{min-height:220px;font-size:15px;line-height:1.6}',
      '.db-lab{display:flex;justify-content:space-between;gap:8px;font-size:12.5px;color:var(--muted);margin:12px 0 5px;font-weight:600}',
      '.db-btn{border:1.5px solid var(--line);background:var(--surface);color:var(--ink);padding:9px 14px;border-radius:12px;font:inherit;font-weight:600;font-size:13.5px;cursor:pointer}',
      '.db-btn:focus-visible{outline:2px solid var(--brand);outline-offset:2px}',
      '.db-btn.pri{background:var(--brand);color:#fff;border-color:var(--brand)}',
      '.db-btn.big{padding:12px 18px;font-size:15px}',
      '.db-btn.ghost{border-color:transparent;background:transparent;color:var(--brand);padding:6px 8px}',
      '.db-btn.bad{color:var(--bad)}',
      '.db-btn[disabled]{opacity:.55;cursor:wait}',
      '.db-seg{display:inline-flex;border:1.5px solid var(--line);border-radius:12px;overflow:hidden;background:var(--surface)}',
      '.db-seg button{border:0;background:transparent;color:var(--muted);padding:8px 14px;font:inherit;font-size:13.5px;font-weight:600;cursor:pointer}',
      '.db-seg button+button{border-left:1.5px solid var(--line)}',
      '.db-seg button[aria-pressed="true"]{background:var(--brand);color:#fff}',
      '.db-msg{font-size:13px;margin-top:8px;line-height:1.45;overflow-wrap:anywhere}',
      '.db-msg:empty{display:none}',
      '.db-msg.ok{color:var(--ok)}.db-msg.err{color:var(--bad)}.db-msg.warn{color:var(--warn)}',
      '.db-meta{font-size:12.5px;color:var(--muted);line-height:1.5;overflow-wrap:anywhere}',
      '.db-page{display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap}',
      '.db-dot{display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--ok);margin-right:6px;vertical-align:1px}',
      '.db-dot.off{background:var(--bad)}',
      '.db-setup{background:var(--warn-soft);color:var(--ink);border-radius:12px;padding:12px 14px;font-size:13.5px;line-height:1.6}',
      '.db-setup code{background:var(--surface);padding:1px 6px;border-radius:6px;font-size:12.5px}',
      '.db-compose{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);gap:18px}',
      '@media (max-width:900px){.db-compose{grid-template-columns:minmax(0,1fr)}}',
      '.db-check{border-radius:12px;padding:10px 12px;font-size:13px;line-height:1.5;margin-top:8px}',
      '.db-check.ok{background:var(--ok-soft);color:var(--ok)}',
      '.db-check.bad{background:var(--bad-soft);color:var(--bad)}',
      '.db-check.warn{background:var(--warn-soft);color:var(--warn)}',
      '.db-ideas{display:grid;gap:8px;margin-top:10px}',
      '.db-idea{text-align:left;border:1.5px solid var(--line);background:var(--surface);color:var(--ink);border-radius:12px;padding:10px 12px;font:inherit;cursor:pointer;line-height:1.45}',
      '.db-idea:hover{border-color:var(--brand)}',
      '.db-idea b{display:block;font-size:14px}',
      '.db-idea span{display:block;font-size:12.5px;color:var(--muted);margin-top:3px}',
      '.db-tag{display:inline-block;font-size:11px;font-weight:700;padding:2px 8px;border-radius:999px;background:var(--bg);color:var(--muted);margin-right:6px;vertical-align:1px}',
      '.db-tag.posted{background:var(--ok-soft);color:var(--ok)}.db-tag.scheduled{background:#E3EEFB;color:var(--brand-deep)}.db-tag.failed{background:var(--bad-soft);color:var(--bad)}.db-tag.uploading,.db-tag.sending{background:var(--warn-soft);color:var(--warn)}',
      /* Bản xem trước: mô phỏng bài trên bảng tin Facebook để thấy phần hiện trước nút "Xem thêm" */
      '.db-fb{border:1px solid var(--line);border-radius:14px;background:var(--surface);overflow:hidden}',
      '.db-fb-head{display:flex;gap:10px;align-items:center;padding:12px 12px 6px}',
      '.db-fb-ava{width:36px;height:36px;border-radius:50%;background:var(--brand);color:#fff;display:flex;align-items:center;justify-content:center;font-weight:700;flex:none}',
      '.db-fb-name{font-weight:700;font-size:14px}',
      '.db-fb-text{padding:4px 12px 12px;font-size:14.5px;line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere}',
      '.db-fb-more{color:var(--muted);font-weight:600}',
      '.db-fb-media{background:var(--bg);display:flex;align-items:center;justify-content:center;min-height:120px;color:var(--muted);font-size:13px}',
      '.db-fb-media img,.db-fb-media video{display:block;width:100%;max-height:460px;object-fit:contain;background:#000}',
      '.db-fb-ov{position:relative}',
      '.db-fb-ov span{position:absolute;left:8%;right:8%;top:10%;text-align:center;color:#fff;font-weight:800;font-size:18px;text-shadow:0 2px 6px rgba(0,0,0,.8)}',
      '.db-list{display:grid;gap:8px}',
      '.db-post{border:1px solid var(--line);border-radius:12px;padding:10px 12px;background:var(--surface)}',
      '.db-post p{margin:6px 0 0;font-size:13.5px;line-height:1.45;white-space:pre-wrap;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}',
      '.db-scroll{overflow-x:auto}',
      '.db-table{border-collapse:collapse;width:100%;font-size:13px;min-width:620px}',
      '.db-table th,.db-table td{padding:8px;border-bottom:1px solid var(--line);text-align:right;white-space:nowrap;vertical-align:top}',
      '.db-table th:nth-child(2),.db-table td:nth-child(2),.db-table th:first-child,.db-table td:first-child{text-align:left}',
      '.db-table td:nth-child(2){white-space:normal;max-width:320px}',
      '.db-table th{color:var(--muted);font-weight:600}',
      '.db-rules{white-space:pre-wrap;font-size:13.5px;line-height:1.6;background:var(--bg);border-radius:12px;padding:12px;margin-top:10px;overflow-wrap:anywhere}',
      '.db-grid2{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:0 14px}',
      '@media (max-width:700px){.db-grid2{grid-template-columns:minmax(0,1fr)}}',
      '.db-trends{display:grid;gap:8px;margin-top:10px}',
      '.db-tr{display:grid;grid-template-columns:56px minmax(0,1fr);gap:10px;align-items:start;border:1px solid var(--line);border-radius:12px;padding:8px 10px;background:var(--surface)}',
      '.db-tr img,.db-tr .db-noimg{width:56px;height:56px;border-radius:10px;object-fit:cover;background:var(--bg);display:block}',
      '.db-tr b{display:block;font-size:14px;line-height:1.4;overflow-wrap:anywhere}',
      '.db-num{font-weight:700;color:var(--brand-deep)}',
      '.db-sl{display:grid;margin-top:8px;border:1px solid var(--line);border-radius:12px;overflow:hidden}',
      '.db-sr{display:grid;grid-template-columns:auto auto minmax(0,1fr) auto;gap:4px 10px;align-items:center;padding:7px 10px;background:var(--surface);font-size:13px}',
      '.db-sr-link{cursor:pointer}',
      '.db-sr-link:hover{background:var(--bg)}',
      '.db-sr+.db-sr{border-top:1px solid var(--line)}',
      '.db-sr .db-tag{margin:0}',
      '.db-sm{color:var(--muted);font-size:12px;white-space:nowrap}',
      '.db-sc{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.db-se{grid-column:2/4;color:var(--bad);font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.db-sa{display:flex;gap:4px;align-items:center;justify-content:flex-end;grid-column:4;grid-row:1}',
      '.db-btn.sm{padding:4px 9px;font-size:12px;border-radius:8px}',
      '.db-x{border:0;background:transparent;color:var(--muted);font-size:18px;line-height:1;cursor:pointer;padding:2px 6px;border-radius:6px}',
      '.db-x:hover{color:var(--bad);background:var(--bad-soft)}',
      '@media (max-width:620px){.db-sr{grid-template-columns:auto minmax(0,1fr) auto}.db-sm{display:none}.db-se{grid-column:1/3}.db-sa{grid-column:3}}',
      '.db-steps{list-style:none;display:flex;margin:14px 0 4px;padding:0}',
      '.db-step{flex:1 1 0;min-width:0;position:relative}',
      '.db-step:not(:last-child)::after{content:"";position:absolute;top:15px;left:calc(50% + 18px);right:calc(-50% + 18px);height:2px;background:var(--line);border-radius:2px}',
      '.db-step.done:not(:last-child)::after{background:var(--ok)}',
      '.db-step button{display:flex;flex-direction:column;align-items:center;gap:5px;width:100%;border:0;background:none;padding:0 2px;font:inherit;cursor:pointer;color:var(--muted)}',
      '.db-step-n{width:30px;height:30px;border-radius:50%;display:grid;place-items:center;font-size:13px;font-weight:800;background:var(--surface);border:2px solid var(--line);color:var(--muted);transition:background .2s,border-color .2s,color .2s}',
      '.db-step-t{font-size:12.5px;font-weight:600;text-align:center;line-height:1.25;overflow:hidden;text-overflow:ellipsis;max-width:100%}',
      '.db-step.done .db-step-n{background:var(--ok);border-color:var(--ok);color:#fff}',
      '.db-step.done .db-step-t{color:var(--ink)}',
      '.db-step.on .db-step-n{background:var(--brand);border-color:var(--brand);color:#fff;box-shadow:0 0 0 4px rgba(10,99,196,.15)}',
      '.db-step.on .db-step-t{color:var(--brand-deep);font-weight:800}',
      '.db-step.warn .db-step-n{background:var(--bad-soft);border-color:var(--bad);color:var(--bad)}',
      '.db-step button:focus-visible .db-step-n{outline:2px solid var(--brand);outline-offset:2px}',
      '.db-prog{width:100%;max-width:520px}',
      '.db-prog[hidden]{display:none}',
      '.db-prog-l{font-size:12.5px;font-weight:600;color:var(--brand-deep);margin-bottom:5px}',
      '.db-prog-t{height:8px;border-radius:99px;background:var(--bg);overflow:hidden;position:relative}',
      '.db-prog-t i{display:block;height:100%;width:0;border-radius:99px;background:var(--brand);transition:width .3s ease}',
      '.db-prog.ind .db-prog-t i{width:35%;position:absolute;animation:dbind 1.1s ease-in-out infinite}',
      '@keyframes dbind{0%{left:-35%}100%{left:100%}}',
      '@media (prefers-reduced-motion:reduce){.db-prog.ind .db-prog-t i{animation:none;width:100%;opacity:.5}}',
      '.db-secnav{display:none}',
      '.db-dl{text-decoration:none;margin-top:8px;display:inline-flex;align-items:center;justify-content:center}',
      '.db-dl[hidden],[hidden].db-btn{display:none!important}',
      '.db-pubbar{display:flex;flex-direction:column;gap:6px;margin-top:14px;align-items:flex-start}',
      'input[type=file].db-in::file-selector-button{border:1.5px solid var(--line);background:var(--bg);color:var(--ink);border-radius:10px;padding:8px 14px;font:inherit;font-weight:600;margin-right:10px;cursor:pointer}',
      '@media (max-width:760px){' +
        '.db{gap:10px}' +
        '.db .card{padding:14px}' +
        '.db h3{font-size:16px}' +
        '.db-secnav{display:flex;gap:6px;overflow-x:auto;position:sticky;top:calc(58px + env(safe-area-inset-top,0px));z-index:20;margin:0 -10px;padding:8px 10px;background:rgba(238,241,245,.94);backdrop-filter:blur(10px);scrollbar-width:none}' +
        '.db-secnav::-webkit-scrollbar{display:none}' +
        '.db-secnav button{flex:0 0 auto;border:1.5px solid var(--line);background:var(--surface);color:var(--muted);border-radius:999px;padding:8px 14px;font:inherit;font-size:13.5px;font-weight:700;min-height:38px}' +
        '.db-secnav button[aria-current=true]{background:var(--brand);border-color:var(--brand);color:#fff}' +
        '.db-in,textarea.db-in,select.db-in{font-size:16px!important}' +
        '.db-lab{flex-wrap:wrap;row-gap:2px}' +
        '.db-lab span+span{font-weight:500;font-size:12px}' +
        'textarea.db-cap{min-height:150px}' +
        '.db-btn{min-height:44px;padding:10px 16px}' +
        '.db-btn.sm{min-height:36px}' +
        '.db-row>.db-btn{flex:1 1 auto}' +
        '.db-seg{display:flex;width:100%}' +
        '.db-seg button{flex:1;min-height:42px;padding:8px 6px}' +
        '.db-compose{gap:0}' +
        '.db-prevcol{margin:14px 0 4px}' +
        '.db-prevcol h3{font-size:14px;margin-bottom:8px}' +
        '.db-fb-media video,.db-fb-media img{max-height:58vh}' +
        '.db-pubbar{position:sticky;bottom:calc(76px + env(safe-area-inset-bottom,0px));z-index:15;margin:14px -14px -14px;padding:10px 14px 12px;background:rgba(255,255,255,.96);backdrop-filter:blur(10px);border-top:1px solid var(--line);border-radius:0 0 16px 16px;align-items:stretch}' +
        '.db-pubbar .db-btn{width:100%;min-height:50px;font-size:16px}' +
        '.db-pubbar .db-msg{margin:0}' +
        '.db-prog{max-width:none}' +
        '.db-step-t{font-size:11px}' +
        '.db-step-n{width:26px;height:26px;font-size:12px}' +
        '.db-step:not(:last-child)::after{top:13px}' +
        '.db-trends{display:flex;overflow-x:auto;scroll-snap-type:x mandatory;gap:10px;margin:10px -14px 0;padding:0 14px 6px}' +
        '.db-tr{flex:0 0 82%;scroll-snap-align:start;grid-template-columns:1fr;gap:8px}' +
        '.db-tr img,.db-tr .db-noimg{width:100%;height:auto;aspect-ratio:16/9}' +
        '.db-tr .db-row .db-btn{flex:1 1 auto}' +
        '.db-ideas .db-idea{padding:12px}' +
        '.db-page h2{font-size:18px}' +
        '.db-table{font-size:12.5px}' +
      '}',
      'details.db-more>summary{cursor:pointer;font-weight:700;font-size:15px;list-style:none}',
      'details.db-more>summary::-webkit-details-marker{display:none}',
      'details.db-more>summary::after{content:"Mở";float:right;font-size:12.5px;color:var(--brand);font-weight:600}',
      'details.db-more[open]>summary::after{content:"Thu gọn"}'
    ].join('\n');
    document.head.appendChild(h('style', { id: 'db2-style', text: css }));
  }

  /* ---------- dựng giao diện ---------- */
  function build() {
    injectCss();
    el.page = h('div', { class: 'card' });
    el.trends = h('div', { class: 'card' });
    el.compose = buildCompose();
    el.sent = h('div', { class: 'card' });
    el.perf = h('div', { class: 'card' });
    el.profile = buildProfile();
    el.trends.id = 'db-sec-trends'; el.compose.id = 'db-sec-compose'; el.sent.id = 'db-sec-sent'; el.perf.id = 'db-sec-perf'; el.profile.id = 'db-sec-profile';
    var secs = [['db-sec-trends', 'Xu hướng'], ['db-sec-compose', 'Soạn bài'], ['db-sec-sent', 'Đã gửi'], ['db-sec-perf', 'Hiệu suất'], ['db-sec-profile', 'Hồ sơ']];
    el.secnav = h('nav', { class: 'db-secnav', 'aria-label': 'Các mục Đăng bài' }, secs.map(function (x) {
      return h('button', { type: 'button', 'data-sec': x[0], text: x[1], onclick: function () {
        var t = document.getElementById(x[0]); if (!t) return;
        if (x[0] === 'db-sec-profile') t.open = true;
        var y = t.getBoundingClientRect().top + window.scrollY - 110; window.scrollTo({ top: y, behavior: 'smooth' });
      } });
    }));
    setTimeout(watchSections, 0);
    return h('div', { class: 'db' }, el.page, el.secnav, el.trends, el.compose, el.sent, el.perf, el.profile);
  }

  function buildCompose() {
    el.seg = h('div', { class: 'db-seg', role: 'group', 'aria-label': 'Loại bài' }, KINDS.map(function (k) {
      return h('button', { type: 'button', 'data-k': k[0], onclick: function () { setKind(k[0]); }, text: k[1] });
    }));
    el.idea = h('textarea', { class: 'db-in', placeholder: 'Viết vài chữ về điều bạn muốn đăng, ví dụ: mèo nhìn thẳng vào mắt sen rồi gạt ly nước rơi khỏi bàn. Để trống thì AI tự chọn đề tài hợp dịp.', oninput: function () { draft.idea = el.idea.value; saveDraft(); } });
    el.ideaMsg = h('div', { class: 'db-msg' });
    el.ideas = h('div', { class: 'db-ideas' });
    el.btnIdeas = h('button', { type: 'button', class: 'db-btn', onclick: doIdeas, text: 'Gợi ý đề tài hôm nay' });
    el.btnWrite = h('button', { type: 'button', class: 'db-btn pri', onclick: doWrite, text: 'AI viết bài' });

    el.ovWrap = h('div', null,
      h('label', { class: 'db-lab', for: 'dbOv' }, h('span', { text: 'Chữ trên 3 giây đầu video' }), h('span', { text: 'chèn khi dựng video' })),
      el.ov = h('input', { id: 'dbOv', class: 'db-in', maxlength: '120', oninput: function () { draft.overlay = el.ov.value; saveDraft(); renderSteps(); if ((renderUrl || localOut) && el.ov.value !== renderOv) say(el.renderMsg, 'Chữ đã đổi so với bản dựng. Bấm dựng lại để cập nhật video.', 'warn'); renderPreview(); } }));
    el.capCount = h('span');
    el.cap = h('textarea', { id: 'dbCap', class: 'db-in db-cap', placeholder: 'Nội dung bài viết sẽ hiện ở đây sau khi AI viết. Bạn sửa trực tiếp được.', oninput: onCaption });
    el.check = h('div', { class: 'db-check', hidden: true });
    el.why = h('div', { class: 'db-meta', style: 'margin-top:6px' });

    el.fileWrap = h('div', null,
      h('label', { class: 'db-lab', for: 'dbFile' }, el.fileLab = h('span', { text: 'Ảnh' }), el.fileHint = h('span')),
      el.file = h('input', { id: 'dbFile', type: 'file', class: 'db-in', onchange: onFile }),
      el.fileMsg = h('div', { class: 'db-msg' }),
      el.renderBox = h('div', { style: 'margin-top:8px' },
        h('div', { class: 'db-row' },
          el.btnRender = h('button', { type: 'button', class: 'db-btn', onclick: doRender, text: 'Dựng 9:16 + chữ + logo' }),
          el.logoChk = h('label', { class: 'db-meta', style: 'display:flex;gap:6px;align-items:center;white-space:nowrap;flex:none' }, el.logoIn = h('input', { type: 'checkbox', checked: true }), h('span', { text: 'Chèn logo' }))),
        el.renderMsg = h('div', { class: 'db-msg' }),
        el.dlRender = h('a', { class: 'db-btn db-dl', hidden: true, target: '_blank', rel: 'noopener', text: 'Tải video đã dựng về máy' })));

    el.whenSel = h('div', { class: 'db-seg', role: 'group', 'aria-label': 'Thời điểm đăng' },
      [['now', 'Đăng ngay'], ['golden', 'Giờ vàng'], ['at', 'Chọn giờ']].map(function (w) { return h('button', { type: 'button', 'data-w': w[0], onclick: function () { setWhen(w[0]); }, text: w[1] }); }));
    el.at = h('input', { type: 'datetime-local', class: 'db-in', style: 'max-width:260px;margin-top:8px', onchange: function () { draft.at = el.at.value; saveDraft(); renderWhen(); } });
    el.whenHint = h('div', { class: 'db-meta', style: 'margin-top:6px' });
    el.btnPub = h('button', { type: 'button', class: 'db-btn pri big', onclick: doPublish, text: 'Đăng lên Fanpage' });
    el.pubMsg = h('div', { class: 'db-msg' });

    el.preview = h('div', { class: 'db-fb' });

    el.steps = h('ol', { class: 'db-steps', 'aria-label': 'Tiến độ soạn bài' });
    var left = h('div', null,
      h('div', { class: 'db-row', style: 'justify-content:space-between' }, h('h3', { style: 'margin:0', text: 'Soạn bài' }), el.seg),
      el.steps,
      h('label', { class: 'db-lab', for: 'dbIdea' }, h('span', { text: 'Ý tưởng' })),
      el.idea,
      h('div', { class: 'db-row', style: 'margin-top:8px' }, el.btnWrite, el.btnIdeas),
      el.ideaMsg, el.ideas,
      el.ovWrap,
      h('label', { class: 'db-lab', for: 'dbCap' }, h('span', { text: 'Bài viết' }), el.capCount),
      el.cap, el.check, el.why,
      el.fileWrap,
      el.whenLab = h('label', { class: 'db-lab' }, h('span', { text: 'Thời điểm' })),
      el.whenSel, el.at, el.whenHint,
      el.pubBar = h('div', { class: 'db-pubbar' },
        el.prog = h('div', { class: 'db-prog', hidden: true, role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100' },
          el.progLab = h('div', { class: 'db-prog-l' }), h('div', { class: 'db-prog-t' }, el.progBar = h('i'))),
        el.btnPub, el.pubMsg));
    el.idea.id = 'dbIdea';
    var right = el.prevCol = h('div', { class: 'db-prevcol' }, h('h3', { text: 'Xem trước trên bảng tin' }), el.preview,
      h('div', { class: 'db-meta', style: 'margin-top:8px', text: 'Người xem chỉ thấy vài dòng đầu trước chữ "Xem thêm", nên câu mở là phần quan trọng nhất.' }));
    el.leftCol = left; el.grid = h('div', { class: 'db-compose' }, left, right);
    return h('div', { class: 'card' }, el.grid);
  }

  function buildProfile() {
    var f = {};
    function field(key, label, ph, area) {
      f[key] = h(area ? 'textarea' : 'input', { class: 'db-in', placeholder: ph || '' });
      return h('div', null, h('label', { class: 'db-lab' }, h('span', { text: label })), f[key]);
    }
    el.pf = f;
    el.pfMsg = h('div', { class: 'db-msg' });
    var save = h('button', { type: 'button', class: 'db-btn pri', text: 'Lưu hồ sơ trang', onclick: async function () {
      busy(save, true, 'Đang lưu…');
      try { await call('POST', { op: 'profile', profile: { name: f.name.value, topic: f.topic.value, voice: f.voice.value, audience: f.audience.value, hashtags: f.hashtags.value, avoid: f.avoid.value, examples: f.examples.value } }); say(el.pfMsg, 'Đã lưu. AI sẽ viết theo hồ sơ này.', 'ok'); }
      catch (e) { say(el.pfMsg, e.message, 'err'); } finally { busy(save, false); }
    } });
    var reset = h('button', { type: 'button', class: 'db-btn', text: 'Khôi phục mặc định', onclick: async function () {
      if (!confirm('Đưa hồ sơ trang về mặc định?')) return;
      try { await call('POST', { op: 'profile', reset: true }); say(el.pfMsg, 'Đã khôi phục.', 'ok'); } catch (e) { say(el.pfMsg, e.message, 'err'); }
    } });
    return h('details', { class: 'card db-more' }, h('summary', { text: 'Hồ sơ trang' }),
      h('div', { class: 'db-meta', style: 'margin-top:6px', text: 'AI dựa vào đây để viết đúng chủ đề và giọng của trang. Sửa cho khớp Fanpage của bạn.' }),
      h('div', { class: 'db-grid2' },
        field('name', 'Tên trang'), field('hashtags', 'Hashtag luôn có', '#chomeohaihuoc #senboss')),
      field('topic', 'Chủ đề trang', '', true), field('voice', 'Giọng văn', '', true),
      field('audience', 'Người đọc', '', true),
      field('avoid', 'Từ cần tránh (cách nhau dấu phẩy)', 'ví dụ: đánh, đập, hành hạ', true),
      field('examples', 'Caption mẫu bạn thích (mỗi dòng một mẫu, AI học giọng chứ không chép)', 'Dán caption Reels bạn thấy hay, mỗi dòng một caption', true),
      h('div', { class: 'db-row', style: 'margin-top:12px' }, save, reset), el.pfMsg,
      buildLogo());
  }


  function buildLogo() {
    var inp = h('input', { type: 'file', class: 'db-in', accept: 'image/png,image/webp', style: 'max-width:340px' });
    var msg = h('div', { class: 'db-msg' });
    el.logoState = h('span', { class: 'db-meta' });
    var btn = h('button', { type: 'button', class: 'db-btn', text: 'Lưu logo', onclick: async function () {
      var f = inp.files && inp.files[0];
      if (!f) return say(msg, 'Chọn ảnh logo PNG (nên có nền trong suốt).', 'err');
      if (!/^image\/(png|webp)$/.test(f.type) || f.size > 5 * 1048576) return say(msg, 'Logo cần PNG hoặc WebP, tối đa 5 MB.', 'err');
      busy(btn, true, 'Đang lưu…'); say(msg, '');
      try { var id = await upload(f, 'image'); await call('POST', { op: 'logo', uploadId: id }); inp.value = ''; logoImg = null; say(msg, data && data.cld ? 'Đã lưu logo. Video dựng từ giờ sẽ có logo ở góc dưới bên phải.' : 'Đã lưu logo. Khi có Cloudinary, video dựng sẽ tự chèn logo này ở góc dưới bên phải.', 'ok'); }
      catch (e) { say(msg, e.message, 'err'); } finally { busy(btn, false); }
    } });
    var rm = h('button', { type: 'button', class: 'db-btn ghost bad', text: 'Bỏ logo', onclick: async function () {
      if (!confirm('Bỏ logo khỏi các video dựng sau?')) return;
      try { await call('POST', { op: 'logoRemove' }); logoImg = null; } catch (e) { say(msg, e.message, 'err'); }
    } });
    el.logoRm = rm;
    return h('div', { style: 'margin-top:16px' },
      h('label', { class: 'db-lab' }, h('span', { text: 'Logo Fanpage chèn lên video' }), el.logoState),
      h('div', { class: 'db-row' }, inp, btn, rm), msg);
  }

  // Điện thoại: đưa khung xem trước lên ngay dưới ô chọn video (trước phần Thời điểm) để làm theo thứ tự từ trên xuống
  var mq = window.matchMedia ? window.matchMedia('(max-width: 760px)') : null;
  function placePreview() {
    if (!el.prevCol || !el.leftCol) return;
    if (mq && mq.matches) { if (el.prevCol.parentNode !== el.leftCol) el.leftCol.insertBefore(el.prevCol, el.whenLab); }
    else if (el.prevCol.parentNode !== el.grid) el.grid.appendChild(el.prevCol);
  }
  if (mq) { if (mq.addEventListener) mq.addEventListener('change', placePreview); else if (mq.addListener) mq.addListener(placePreview); }
  function watchSections() {
    if (!window.IntersectionObserver || !el.secnav) return;
    var io = new IntersectionObserver(function (ents) {
      ents.forEach(function (e) {
        if (!e.isIntersecting) return;
        Array.prototype.forEach.call(el.secnav.children, function (b) { b.setAttribute('aria-current', String(b.getAttribute('data-sec') === e.target.id)); });
      });
    }, { rootMargin: '-120px 0px -60% 0px' });
    ['trends', 'compose', 'sent', 'perf', 'profile'].forEach(function (k) { var n = el[k]; if (n) io.observe(n); });
  }

  /* ---------- tự tiếp tục khi Facebook đang nhận video chậm (khỏi phải tự bấm "Tiếp tục") ---------- */
  var autoContTimer = {}, autoContTries = {};
  var AUTO_CONT_MAX_TRIES = 24; // ~ hơn 10 phút, giữ tab mở
  function autoContinue(id, delayMs) {
    if (autoContTimer[id]) return; // đã có hẹn giờ thử lại cho bài này rồi
    autoContTimer[id] = setTimeout(async function () {
      delete autoContTimer[id];
      autoContTries[id] = (autoContTries[id] || 0) + 1;
      try {
        var r = await call('POST', { op: 'continue', id: id });
        if (r.pending && autoContTries[id] < AUTO_CONT_MAX_TRIES) autoContinue(id, 15000);
      } catch (e) {
        if (autoContTries[id] < AUTO_CONT_MAX_TRIES) autoContinue(id, 20000); // lỗi mạng tạm thời, thử lại sau
      }
    }, delayMs || 8000);
  }

  /* ---------- tiến độ ---------- */
  var posted = false;
  function setProg(frac, label) {
    if (!el.prog) return;
    if (frac == null) { el.prog.hidden = true; return; }
    el.prog.hidden = false; el.progLab.textContent = label || '';
    var ind = frac < 0; el.prog.classList.toggle('ind', ind);
    var pct = ind ? 0 : Math.max(2, Math.min(100, Math.round(frac * 100)));
    el.progBar.style.width = ind ? '' : pct + '%';
    if (ind) el.prog.removeAttribute('aria-valuenow'); else el.prog.setAttribute('aria-valuenow', String(pct));
  }
  function stepList() {
    var k = draft.kind, cap = el.cap ? el.cap.value.trim() : '', ov = el.ov ? el.ov.value.trim() : '';
    var needArt = k === 'reel' && !!(ov || (el.logoIn && el.logoIn.checked));
    var rendered = !!((localOut || (renderUrl && renderReady)) && renderOv === (el.ov ? el.ov.value : ''));
    var list = [];
    if (k === 'text') list.push({ t: 'Ý tưởng', done: !!(el.idea && el.idea.value.trim()) || !!cap, go: el.idea });
    else list.push({ t: k === 'reel' ? 'Chọn video' : 'Chọn ảnh', done: !!file, go: el.file });
    list.push({ t: 'Viết bài', done: !!cap && !lastLint.block.length, go: el.cap, warn: !!cap && lastLint.block.length > 0 });
    if (k === 'reel') list.push({ t: needArt ? 'Dựng video' : 'Dựng (bỏ qua)', done: needArt ? rendered : !!file, go: el.btnRender });
    list.push({ t: draft.when === 'now' ? 'Đăng' : 'Hẹn giờ', done: posted, go: el.btnPub });
    return list;
  }
  function renderSteps() {
    if (!el.steps) return;
    var list = stepList(), active = -1;
    for (var i = 0; i < list.length; i++) if (!list[i].done) { active = i; break; }
    el.steps.replaceChildren();
    list.forEach(function (st, i) {
      var cls = 'db-step' + (st.done ? ' done' : '') + (i === active ? ' on' : '') + (st.warn ? ' warn' : '');
      el.steps.appendChild(h('li', { class: cls },
        h('button', { type: 'button', 'aria-current': i === active ? 'step' : false, onclick: function () { if (st.go) { st.go.scrollIntoView({ behavior: 'smooth', block: 'center' }); try { st.go.focus({ preventScroll: true }); } catch (_) {} } } },
          h('span', { class: 'db-step-n', 'aria-hidden': 'true', text: st.done ? '✓' : String(i + 1) }),
          h('span', { class: 'db-step-t', text: st.t }))));
    });
  }

  /* ---------- hiển thị ---------- */
  function renderAll() { if (!root) return; renderPage(); renderTrends(); renderRenderBox(); renderProfile(); renderSent(); renderPerf(); renderWhen(); renderPreview(); }

  function renderPage() {
    var c = el.page; c.replaceChildren();
    if (!data) { c.appendChild(h('div', { class: 'db-meta', text: 'Đang tải…' })); return; }
    var p = data.page;
    var left = h('div', null, h('h2', { text: p && p.name ? p.name : (data.profile && data.profile.name) || 'Fanpage' }),
      h('div', { class: 'db-meta', style: 'margin-top:4px' },
        h('span', { class: 'db-dot' + (data.fb && !data.fbError ? '' : ' off') }),
        data.fb ? (data.fbError ? 'Kết nối Facebook lỗi' : 'Đã kết nối Facebook' + (p && p.followers ? ', ' + num(p.followers) + ' người theo dõi' : '')) : 'Chưa kết nối Facebook',
        '   ', h('span', { class: 'db-dot' + (data.ai ? '' : ' off') }), data.ai ? 'AI sẵn sàng' : 'Chưa cấu hình AI'));
    var right = p && p.link ? h('a', { class: 'db-btn', href: p.link, target: '_blank', rel: 'noopener noreferrer', style: 'text-decoration:none', text: 'Mở Fanpage' }) : null;
    c.appendChild(h('div', { class: 'db-page' }, left, right));
    if (data.fbError) c.appendChild(h('div', { class: 'db-check bad', text: data.fbError }));
    if (!data.fb) c.appendChild(setupBox());
    if (data.fb) c.appendChild(buildFbPerms());
    if (!data.cld) {
      var cm = data.cldMissing || { miss: [], near: [] };
      c.appendChild(h('div', { class: 'db-meta', style: 'margin-top:8px', text: 'Chưa cấu hình Cloudinary nên chưa dựng video 9:16 có chữ và logo được.' + (cm.miss.length ? ' Azure đang thiếu: ' + cm.miss.join(', ') + '.' : '') + (cm.near.length ? ' Có biến tên gần giống, kiểm tra lại chính tả: ' + cm.near.join(', ') + '.' : '') + ' Sau khi thêm, bấm Apply rồi Confirm, chờ khoảng 1 phút.' }));
    }
  }
  var FB_SCOPE_LABEL = {
    pages_show_list: 'Xem danh sách Trang bạn quản lý',
    pages_read_engagement: 'Đọc nội dung và tương tác của Trang',
    pages_manage_posts: 'Đăng, sửa, xoá bài viết của Trang',
    read_insights: 'Đọc chỉ số Insights của Trang',
    pages_read_user_content: 'Lấy danh sách bài đã đăng của Trang (cần cho "Cập nhật chỉ số")'
  };
  function buildFbPerms() {
    var box = h('div', { style: 'margin-top:8px' });
    var msg = h('div', { class: 'db-msg' });
    var btn = h('button', { type: 'button', class: 'db-btn', text: 'Kiểm tra quyền Facebook Token', onclick: async function () {
      busy(btn, true, 'Đang kiểm tra…');
      try {
        var r = await call('GET', null, '?perms=1');
        renderFbPerms(box, msg, r.fbPerms, r.fbPermsError);
      } catch (e) { say(msg, e.message, 'err'); } finally { busy(btn, false); }
    } });
    box.appendChild(h('div', { class: 'db-row' }, btn));
    box.appendChild(msg);
    return box;
  }
  function renderFbPerms(box, msg, perms, err) {
    while (box.children.length > 1) box.removeChild(box.lastChild); // giữ lại hàng nút, xoá kết quả cũ
    if (err) { say(msg, err, 'err'); return; }
    if (!perms) { say(msg, 'Chưa có kết quả.', 'err'); return; }
    say(msg, '');
    if (perms.ok) { box.appendChild(h('div', { class: 'db-check ok', text: 'Token đủ cả 4 quyền cần thiết và còn hiệu lực.' })); return; }
    if (!perms.isValid) { box.appendChild(h('div', { class: 'db-check bad', text: 'Token không còn hợp lệ (hết hạn hoặc bị thu hồi). Tạo token Trang mới.' })); }
    if (perms.missing && perms.missing.length) {
      box.appendChild(h('div', { class: 'db-check bad' },
        h('div', { text: 'Token đang thiếu ' + perms.missing.length + ' quyền: ' + perms.missing.map(function (s) { return (FB_SCOPE_LABEL[s] || s) + ' (' + s + ')'; }).join(', ') + '.' }),
        h('div', { style: 'margin-top:6px', text: 'Cách cấp lại: mở Graph API Explorer (developers.facebook.com/tools/explorer) → chọn đúng App Facebook của bạn → bên phải, mục "Permissions", tick đủ các quyền còn thiếu ở trên cùng với các quyền đang có → chọn Trang của bạn ở ô User/Page → bấm "Generate Access Token" và xác nhận cấp quyền → copy token mới, dán vào biến môi trường FB_PAGE_ACCESS_TOKEN ở nơi chạy máy chủ (ví dụ Azure Static Web Apps > Configuration), rồi khởi động lại.' })));
    }
  }
  function setupBox() {
    return h('div', { class: 'db-setup', style: 'margin-top:12px' },
      h('b', { text: 'Để đăng được lên Fanpage, cần 2 giá trị trong Azure: ' }),
      'mở Azure Portal, vào Static Web App của KH, chọn Environment variables, thêm ', h('code', { text: 'FB_PAGE_ID' }), ' (ID của trang) và ', h('code', { text: 'FB_PAGE_ACCESS_TOKEN' }),
      ' (token Trang dài hạn có quyền pages_manage_posts, pages_read_engagement, pages_show_list), bấm Apply. Trong lúc chờ, AI viết bài vẫn dùng được.');
  }

  function renderProfile() {
    if (!data || !data.profile || !el.pf) return;
    if (el.logoState) { el.logoState.textContent = data.logo ? 'Đang dùng logo đã lưu (' + fmt(data.logo.at) + ')' : 'Đang dùng logo mặc định của Đom'; el.logoRm.hidden = !data.logo; }
    Object.keys(el.pf).forEach(function (k) { if (document.activeElement !== el.pf[k]) el.pf[k].value = data.profile[k] || ''; });
  }

  function setKind(k) {
    draft.kind = k; saveDraft();
    Array.prototype.forEach.call(el.seg.children, function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-k') === k)); });
    el.ovWrap.hidden = k !== 'reel';
    el.fileWrap.hidden = k === 'text';
    renderRenderBox();
    el.fileLab.textContent = k === 'reel' ? 'Video Reels' : 'Ảnh';
    el.file.accept = k === 'reel' ? 'video/mp4,video/quicktime' : 'image/jpeg,image/png,image/webp';
    el.fileHint.textContent = k === 'reel' ? 'MP4, dọc 9:16, 3–90 giây, tối đa 300 MB' : 'JPG, PNG hoặc WebP, tối đa 10 MB';
    if (file && ((k === 'reel') !== /^video/.test(file.type))) clearFile();
    renderPreview(); renderSteps();
  }
  function setWhen(w) {
    draft.when = w; saveDraft();
    Array.prototype.forEach.call(el.whenSel.children, function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-w') === w)); });
    renderWhen(); renderSteps();
  }
  function nextGoldenLocal() {
    var gl = (data && data.golden && data.golden.length) ? data.golden : [{ hour: 20, fallback: true }], best = gl[0].avg || 0;
    var hrs = gl.filter(function (g) { return g.fallback || g.avg >= best * 0.8; }).map(function (g) { return g.hour; });
    var now = Date.now() + 20 * 60000, best = null;
    for (var d = 0; d < 8; d++) hrs.forEach(function (hr) {
      var vn = new Date(Date.now() + 7 * 3600000); vn.setUTCHours(hr, 0, 0, 0); vn.setUTCDate(vn.getUTCDate() + d);
      var t = vn.getTime() - 7 * 3600000; if (t > now && (best == null || t < best)) best = t;
    });
    return best;
  }
  function renderWhen() {
    el.at.hidden = draft.when !== 'at';
    if (el.at.value !== draft.at) el.at.value = draft.at || '';
    var g = (data && data.golden) || [];
    if (draft.when === 'golden') {
      var t = nextGoldenLocal();
      el.whenHint.textContent = (t ? 'Dự kiến ' + fmt(t, { weekday: 'long' }) + '. ' : '') + (g.length && !g[0].fallback ? 'Tính từ chỉ số 30 ngày (giờ tốt nhất: ' + g[0].hour + 'h).' : 'Chưa đủ chỉ số nên tạm dùng 20h và 11h. Bấm "Cập nhật chỉ số" để tính theo trang của bạn.');
    } else if (draft.when === 'at') el.whenHint.textContent = 'Facebook giữ lịch và tự đăng, bạn có thể tắt máy. Giờ hẹn cách hiện tại từ 15 phút đến 29 ngày.';
    else el.whenHint.textContent = '';
    el.btnPub.textContent = draft.when === 'now' ? 'Đăng lên Fanpage' : 'Hẹn giờ đăng';
  }

  function onCaption() {
    draft.caption = el.cap.value; saveDraft(); posted = false;
    el.capCount.textContent = el.cap.value.length ? el.cap.value.length + ' ký tự' : '';
    renderPreview();
    clearTimeout(lintTimer);
    lintTimer = setTimeout(runLint, 450);
  }
  async function runLint() {
    var t = el.cap.value + '\n' + (draft.kind === 'reel' ? el.ov.value : '');
    if (!el.cap.value.trim()) { el.check.hidden = true; lastLint = { block: [], warn: [] }; return; }
    try { var r = await call('POST', { op: 'lint', text: t }); lastLint = r; } catch (_) { return; }
    el.check.hidden = false;
    if (lastLint.block.length) { el.check.className = 'db-check bad'; el.check.textContent = 'Chưa đăng được: ' + lastLint.block.join('; ') + '. Facebook giảm phân phối bài xin tương tác, hãy thay bằng một câu hỏi tự nhiên.'; }
    else if (lastLint.warn.length) { el.check.className = 'db-check warn'; el.check.textContent = 'Nên xem lại: ' + lastLint.warn.join('; ') + '.'; }
    else { el.check.className = 'db-check ok'; el.check.textContent = 'Đạt quy tắc: không xin tương tác, không giật tít.'; }
    renderSteps();
  }

  function renderPreview() {
    if (!el.preview) return;
    var p = el.preview; p.replaceChildren();
    var name = (data && data.page && data.page.name) || (data && data.profile && data.profile.name) || 'Fanpage';
    p.appendChild(h('div', { class: 'db-fb-head' }, h('div', { class: 'db-fb-ava', text: name.trim().charAt(0).toUpperCase() || 'F' }),
      h('div', null, h('div', { class: 'db-fb-name', text: name }), h('div', { class: 'db-meta', text: draft.kind === 'reel' ? 'Reels' : 'Vừa xong' }))));
    var t = el.cap.value.trim();
    var lines = t.split('\n'), short = lines.slice(0, 3).join('\n');
    if (short.length > 180) short = short.slice(0, 180).replace(/\s+\S*$/, '');
    var cut = short.length < t.length;
    p.appendChild(h('div', { class: 'db-fb-text' }, t ? short : h('span', { class: 'db-meta', text: 'Chưa có nội dung' }), cut ? h('span', { class: 'db-fb-more', text: '… Xem thêm' }) : null));
    if (draft.kind !== 'text') {
      var m = h('div', { class: 'db-fb-media db-fb-ov' });
      if (draft.kind === 'reel' && localOutUrl) m.appendChild(h('video', { src: localOutUrl, controls: true, playsinline: true, muted: true }));
      else if (draft.kind === 'reel' && renderUrl) m.appendChild(h('video', { src: renderUrl, controls: true, playsinline: true, muted: true }));
      else if (fileUrl) m.appendChild(draft.kind === 'reel' ? h('video', { src: fileUrl, controls: true, playsinline: true, muted: true }) : h('img', { src: fileUrl, alt: '' }));
      else m.appendChild(h('span', { style: 'position:static;color:var(--muted);text-shadow:none;font-weight:600;font-size:13px', text: draft.kind === 'reel' ? 'Chưa chọn video' : 'Chưa chọn ảnh' }));
      if (draft.kind === 'reel' && !renderUrl && !localOutUrl && el.ov.value.trim() && fileUrl) m.appendChild(h('span', { text: el.ov.value.trim() }));
      p.appendChild(m);
    }
  }

  function clearFile() { if (fileUrl) URL.revokeObjectURL(fileUrl); file = null; fileUrl = ''; fileInfo = null; frames = []; upId = ''; renderUrl = ''; renderOv = ''; renderReady = false; clearLocal(); if (el.renderMsg) say(el.renderMsg, ''); el.file.value = ''; say(el.fileMsg, ''); renderRenderBox(); renderSteps(); }
  function onFile() {
    var f = el.file.files && el.file.files[0];
    if (fileUrl) URL.revokeObjectURL(fileUrl);
    file = f || null; fileUrl = f ? URL.createObjectURL(f) : ''; fileInfo = null; frames = []; upId = ''; renderUrl = ''; renderOv = ''; renderReady = false; clearLocal(); say(el.fileMsg, ''); say(el.renderMsg, ''); renderRenderBox(); posted = false; renderSteps();
    if (!f) return renderPreview();
    var isV = draft.kind === 'reel';
    if (isV && !/^video\/(mp4|quicktime)$/.test(f.type)) { say(el.fileMsg, 'Reels cần video MP4 hoặc MOV.', 'err'); clearFile(); return renderPreview(); }
    if (!isV && !/^image\/(jpeg|png|webp)$/.test(f.type)) { say(el.fileMsg, 'Ảnh chỉ nhận JPG, PNG hoặc WebP.', 'err'); clearFile(); return renderPreview(); }
    if (f.size > (isV ? 300 : 10) * 1048576) { say(el.fileMsg, 'Tệp quá lớn.', 'err'); clearFile(); return renderPreview(); }
    if (isV) {
      var v = document.createElement('video'); v.preload = 'metadata'; v.muted = true;
      v.onloadedmetadata = function () {
        fileInfo = { d: v.duration, w: v.videoWidth, h: v.videoHeight }; var warn = [];
        if (v.duration < 3 || v.duration > 90) warn.push('độ dài ' + Math.round(v.duration) + ' giây (Reels cần 3–90 giây)');
        if (v.videoWidth && (Math.min(v.videoWidth, v.videoHeight) < 540)) warn.push('độ phân giải thấp ' + v.videoWidth + '×' + v.videoHeight + ' (tối thiểu 540×960)');
        if (v.videoWidth && v.videoHeight && v.videoWidth >= v.videoHeight) warn.push('video ngang, Reels nên dọc 9:16');
        say(el.fileMsg, warn.length ? 'Cần xem lại: ' + warn.join('; ') + '.' : 'Video ' + Math.round(v.duration) + ' giây, ' + v.videoWidth + '×' + v.videoHeight + '. Hợp chuẩn Reels.', warn.length ? 'warn' : 'ok');
      };
      v.src = fileUrl;
      framesP = grabFrames(f).then(function (fr) { if (file === f) frames = fr; });
    } else framesP = grabFrames(f).then(function (fr) { if (file === f) frames = fr; });
    renderPreview();
  }



  // Chụp 4 khung hình rải đều trong video (hoặc thu nhỏ ảnh) để AI "xem" trước khi viết; chỉ gửi ảnh nhỏ, không gửi cả video
  function shrink(src, w, h) {
    var sc = Math.min(1, 512 / Math.max(w, h)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * sc)); c.height = Math.max(1, Math.round(h * sc));
    c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.7);
  }
  function grabFrames(f) {
    return new Promise(function (resolve) {
      var url = URL.createObjectURL(f), out = [], fin = false, done = function () { if (fin) return; fin = true; URL.revokeObjectURL(url); resolve(out); };
      if (/^image\//.test(f.type)) {
        var im = new Image(); im.onload = function () { try { out.push(shrink(im, im.naturalWidth, im.naturalHeight)); } catch (_) {} done(); }; im.onerror = done; im.src = url; return;
      }
      var v = document.createElement('video'); v.muted = true; v.preload = 'auto'; v.playsInline = true;
      var marks = [], k = 0, timer = setTimeout(done, 15000);
      function next() { if (k >= marks.length) { clearTimeout(timer); return done(); } v.currentTime = marks[k]; }
      v.onloadedmetadata = function () { var d = v.duration || 0; marks = d > 0 ? [0.12, 0.38, 0.62, 0.88].map(function (p) { return d * p; }) : []; next(); };
      v.onseeked = function () { try { out.push(shrink(v, v.videoWidth, v.videoHeight)); } catch (_) {} k++; next(); };
      v.onerror = function () { clearTimeout(timer); done(); };
      v.src = url;
    });
  }

  /* ---------- xu hướng hôm nay ---------- */
  var SUBS = ['cats', 'FunnyAnimals', 'WhatsWrongWithYourDog'];
  async function scanInBrowser() {
    var now = Date.now() / 1000, items = [], errors = [];
    await Promise.all(SUBS.map(async function (sub) {
      var ctl = new AbortController(), tm = setTimeout(function () { ctl.abort(); }, 12000);
      try {
        var r = await fetch('https://www.reddit.com/r/' + sub + '/top.json?t=day&limit=100&raw_json=1', { signal: ctl.signal, credentials: 'omit' });
        if (!r.ok) { errors.push('r/' + sub + ': Reddit trả ' + r.status); return; }
        var j = await r.json();
        ((j.data && j.data.children) || []).forEach(function (c) {
          var d = c.data || {}; if (d.over_18 || d.stickied) return;
          var rv = (d.media && d.media.reddit_video) || (d.secure_media && d.secure_media.reddit_video);
          if (!d.is_video || !rv) return;
          var dur = Number(rv.duration) || 0, age = (now - Number(d.created_utc)) / 3600;
          if (!(dur > 0 && dur < 60) || !(age > 0 && age <= 24)) return;
          items.push({ id: 'rd_' + d.id, sub: sub, title: String(d.title || '').slice(0, 200), link: 'https://www.reddit.com' + String(d.permalink || ''),
            ups: Number(d.ups) || 0, comments: Number(d.num_comments) || 0, hours: Math.round(age * 10) / 10, perHour: Math.round((Number(d.ups) || 0) / Math.max(1, age)),
            duration: Math.round(dur), thumb: /^https:\/\//.test(d.thumbnail || '') ? d.thumbnail : '', vertical: rv.height > rv.width });
        });
      } catch (e) { errors.push('r/' + sub + ': ' + (e.name === 'AbortError' ? 'quá thời gian' : 'trình duyệt không gọi được Reddit')); }
      finally { clearTimeout(tm); }
    }));
    items.sort(function (a, b) { return b.perHour - a.perHour; });
    return { items: items.slice(0, 20), errors: errors };
  }

  var trendAll = false, trendOpen = (function () { try { return localStorage.getItem('dangbai.trend.open') !== '0'; } catch (_) { return true; } })();
  function renderTrends() {
    var c = el.trends; c.replaceChildren();
    var msg = h('div', { class: 'db-msg' });
    var btn = h('button', { type: 'button', class: 'db-btn pri', text: 'Quét xu hướng hôm nay', onclick: async function () {
      busy(btn, true, 'Đang quét Reddit…'); say(msg, '');
      try {
        // Quét bằng trình duyệt của bạn trước (Reddit thường chặn IP máy chủ Azure), không được mới nhờ máy chủ
        var r = await scanInBrowser();
        await call('POST', { op: 'trends', reddit: { items: r.items } });
      } catch (e) { say(msg, e.message, 'err'); } finally { busy(btn, false); }
    } });
    var t = data && data.trends;
    var tog = h('button', { type: 'button', class: 'db-btn ghost', 'aria-expanded': String(trendOpen), text: trendOpen ? 'Thu gọn' : 'Mở rộng', onclick: function () {
      trendOpen = !trendOpen; try { localStorage.setItem('dangbai.trend.open', trendOpen ? '1' : '0'); } catch (_) {} renderTrends();
    } });
    c.appendChild(h('div', { class: 'db-row', style: 'justify-content:space-between' },
      h('div', null, h('h3', { style: 'margin:0', text: 'Xu hướng hôm nay' + (t && t.items && t.items.length && !trendOpen ? ' (' + t.items.length + ' clip)' : '') }),
        h('div', { class: 'db-meta', text: t ? 'Quét lúc ' + fmt(t.at) + '. Clip chó mèo dưới 60 giây đăng trong 24 giờ, xếp theo tốc độ tăng mỗi giờ.' : 'Shorts chó mèo Việt Nam trên YouTube đang lên nhanh trong 24 giờ.' })),
      h('div', { class: 'db-row' }, tog, btn)));
    c.appendChild(msg);
    if (!trendOpen) return;
    // Facebook và TikTok không có API xu hướng công khai: mở thẳng trang tìm kiếm để xem bằng tài khoản của bạn
    var kwSel = h('select', { class: 'db-in', style: 'max-width:220px', 'aria-label': 'Từ khóa' },
      ['mèo hài hước', 'chó hài hước', 'sen và boss', 'funny cat', 'funny dog'].map(function (k) { return h('option', { value: k, text: k }); }));
    var links = [
      ['TikTok', function (q) { return 'https://www.tiktok.com/search/video?q=' + encodeURIComponent(q); }],
      ['Facebook Reels', function (q) { return 'https://www.facebook.com/search/videos/?q=' + encodeURIComponent(q); }],
      ['YouTube Shorts', function (q) { return 'https://www.youtube.com/results?search_query=' + encodeURIComponent(q) + '&sp=EgQIAhgB'; }],
      ['TikTok thịnh hành', function () { return 'https://ads.tiktok.com/business/creativecenter/inspiration/popular/hashtag/pc/vi'; }]
    ];
    var linkRow = h('div', { class: 'db-row', style: 'margin-top:10px' }, h('span', { class: 'db-meta', text: 'Xem trực tiếp:' }), kwSel);
    links.forEach(function (L) {
      linkRow.appendChild(h('a', { class: 'db-btn', href: '#', target: '_blank', rel: 'noopener noreferrer', style: 'text-decoration:none', text: L[0],
        onclick: function (ev) { ev.currentTarget.href = L[1](kwSel.value); } }));
    });
    c.appendChild(linkRow);
    // Khóa YouTube: dán và kiểm tra ngay tại đây, không cần vào Azure
    var ykIn = h('input', { class: 'db-in', type: 'password', autocomplete: 'off', placeholder: data && data.ytKey ? 'Đang dùng khóa ' + data.ytKey + ' (dán khóa mới để thay)' : 'Dán khóa YouTube API (bắt đầu bằng AIza…)', style: 'max-width:420px' });
    var ykMsg = h('div', { class: 'db-msg' });
    var ykBtn = h('button', { type: 'button', class: 'db-btn', text: 'Lưu & kiểm tra', onclick: async function () {
      if (!ykIn.value.trim()) return say(ykMsg, 'Dán khóa vào ô trước.', 'err');
      busy(ykBtn, true, 'Đang kiểm tra…');
      try { var r = await call('POST', { op: 'ytKey', key: ykIn.value }); ykIn.value = ''; say(ykMsg, r.msg, 'ok'); } catch (e) { say(ykMsg, e.message, 'err'); } finally { busy(ykBtn, false); }
    } });
    var ykBox = h('details', { style: 'margin-top:10px' + (data && data.ytKey ? '' : ''), open: !(data && data.ytKey) },
      h('summary', { class: 'db-meta', style: 'cursor:pointer', text: data && data.ytKey ? 'Khóa YouTube: ' + data.ytKey : 'Thêm khóa YouTube để quét Shorts chó mèo tự động' }),
      h('div', { class: 'db-row', style: 'margin-top:8px' }, ykIn, ykBtn,
        h('a', { class: 'db-btn ghost', href: 'https://console.cloud.google.com/apis/credentials', target: '_blank', rel: 'noopener noreferrer', style: 'text-decoration:none', text: 'Lấy khóa ở đâu?' })),
      h('div', { class: 'db-meta', style: 'margin-top:6px', text: 'Khóa bắt đầu bằng AIza, dài 39 ký tự. Dự án Google của khóa phải bật YouTube Data API v3 (console.cloud.google.com/apis/library/youtube.googleapis.com).' }),
      ykMsg);
    c.appendChild(ykBox);
    c.appendChild(h('div', { class: 'db-meta', style: 'margin-top:6px', text: 'Thấy clip hay ở đâu thì gõ tóm tắt tình huống vào ô Ý tưởng bên dưới (ví dụ: "chó giả vờ ngủ khi bị gọi tắm") rồi bấm AI viết bài.' }));
    if (!t) return;
    if (t.errors && t.errors.length) c.appendChild(h('div', { class: 'db-msg warn', text: t.errors.join('. ') + '.' }));
    if (!t.items.length) {
      c.appendChild(h('div', { class: 'db-meta', style: 'margin-top:8px', text: data && data.ytKey ? 'Chưa có Shorts chó mèo Việt Nam nào đạt điều kiện trong 24 giờ. Thử quét lại sau vài giờ.' : 'Chưa lấy được clip thật vì chưa có khóa YouTube hợp lệ. Dán khóa ở ô bên trên là quét được ngay.' }));
      return;
    }
    c.appendChild(h('div', { class: 'db-meta', style: 'margin-top:8px', text: 'Clip là của người khác nên chỉ dùng làm ý tưởng: quay lại tình huống tương tự với boss nhà bạn.' }));
    var list = h('div', { class: 'db-trends' });
    var shown = trendAll ? t.items.slice(0, 20) : t.items.slice(0, 3);
    shown.forEach(function (it) {
      list.appendChild(h('div', { class: 'db-tr' },
        it.thumb ? h('img', { src: it.thumb, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' }) : h('div', { class: 'db-noimg' }),
        h('div', null,
          h('b', { text: it.title }),
          h('div', { class: 'db-meta', style: 'margin-top:3px' }, h('span', { class: 'db-num', text: num(it.perHour) + (it.src === 'yt' ? ' lượt xem/giờ' : ' upvote/giờ') }), ', ' + num(it.ups) + (it.src === 'yt' ? ' lượt xem, ' + (it.likes ? num(it.likes) + ' thích, ' : '') : ' upvote, ') + num(it.comments) + ' bình luận, ' + it.duration + ' giây, ' + (it.src === 'yt' ? 'YouTube · ' + it.sub : 'r/' + it.sub) + ', ' + it.hours + ' giờ trước'),
          h('div', { class: 'db-row', style: 'margin-top:6px' },
            h('button', { type: 'button', class: 'db-btn', text: 'Chọn làm ý tưởng', onclick: function () {
              setKind('reel');
              el.idea.value = 'Tình huống đang hot (clip "' + it.title + '"): quay lại cảnh tương tự với boss nhà mình, viết theo kiểu sen – boss.';
              draft.idea = el.idea.value; saveDraft();
              el.idea.scrollIntoView({ behavior: 'smooth', block: 'center' }); doWrite();
            } }),
            /^https:\/\/www\.(reddit|youtube)\.com\//.test(it.link) ? h('a', { class: 'db-btn ghost', href: it.link, target: '_blank', rel: 'noopener noreferrer', style: 'text-decoration:none', text: 'Xem clip gốc' }) : null))));
    });
    c.appendChild(list);
    if (t.items.length > 3) c.appendChild(h('button', { type: 'button', class: 'db-btn ghost', style: 'margin-top:6px', text: trendAll ? 'Thu gọn còn 3 clip' : 'Xem thêm ' + (Math.min(t.items.length, 20) - 3) + ' clip', onclick: function () { trendAll = !trendAll; renderTrends(); } }));
  }

  /* ---------- dựng video bằng Cloudinary ---------- */
  // Link tải: thêm fl_attachment để Cloudinary trả về dạng tải xuống, tên tệp dom-reel-<ngày>.mp4
  function dlUrl(u) { var name = 'dom-reel-' + new Date().toISOString().slice(0, 10); return String(u).replace('/video/upload/', '/video/upload/fl_attachment:' + name + '/'); }
  function renderRenderBox() {
    if (!el.renderBox) return;
    if (el.dlRender) {
      el.dlRender.hidden = !(localOutUrl || renderUrl);
      if (localOutUrl) { el.dlRender.href = localOutUrl; el.dlRender.setAttribute('download', 'dom-reel-' + new Date().toISOString().slice(0, 10) + (localOut && /webm/.test(localOut.type) ? '.webm' : '.mp4')); el.dlRender.removeAttribute('target'); }
      else if (renderUrl) { el.dlRender.href = dlUrl(renderUrl); el.dlRender.removeAttribute('download'); el.dlRender.setAttribute('target', '_blank'); }
    }
    el.renderBox.hidden = draft.kind !== 'reel' || !file;
    el.btnRender.disabled = !(canLocal() || (data && data.cld));
    el.btnRender.title = '';
    el.logoChk.hidden = false;
  }
  async function doRenderCloud(onExternalProg) {
    if (!file) return;
    busy(el.btnRender, true, 'Đang tải lên…'); say(el.renderMsg, '');
    try {
      if (!upId) upId = await upload(file, 'video', function (p) { el.btnRender.textContent = 'Đang tải lên ' + p + '%'; setProg(p / 100, 'Đang tải video lên để Cloudinary dựng… ' + p + '%'); typeof onExternalProg === 'function' && onExternalProg(p / 100, 'Đang tải video lên để Cloudinary dựng…', p); });
      el.btnRender.textContent = 'Cloudinary đang dựng…';
      var r = await call('POST', { op: 'render', uploadId: upId, overlay: el.ov.value, logo: !!el.logoIn.checked });
      renderUrl = r.renderUrl; renderOv = el.ov.value; renderReady = !!r.ready;
      if (!r.ready) {
        // Cloudinary đang dựng nền: hỏi lại mỗi 4 giây, tối đa khoảng 4 phút
        for (var i = 0; i < 60 && !renderReady; i++) {
          var lab = 'Cloudinary đang dựng video… ' + (i * 4) + ' giây';
          el.btnRender.textContent = 'Cloudinary đang dựng… ' + (i * 4) + 's'; setProg(-1, lab); typeof onExternalProg === 'function' && onExternalProg(-1, lab);
          await new Promise(function (res) { setTimeout(res, 4000); });
          var ck = await call('POST', { op: 'renderCheck', url: renderUrl });
          if (ck.ready) renderReady = true;
          else if (!ck.processing) throw new Error('Cloudinary không dựng được video: ' + (ck.why || ('mã ' + ck.status)));
        }
        if (!renderReady) throw new Error('Cloudinary dựng quá lâu. Thử lại sau ít phút hoặc dùng video ngắn hơn.');
        r.ready = true;
      }
      typeof onExternalProg === 'function' && onExternalProg(null);
      say(el.renderMsg, r.ready ? 'Đã dựng xong bản 9:16. Xem ở khung bên phải, nút đăng sẽ dùng bản này.' : 'Cloudinary vẫn đang dựng, khung xem trước sẽ hiện sau ít giây. Nút đăng sẽ dùng bản này.', r.ready ? 'ok' : 'warn');
      renderPreview(); return true;
    } catch (e) { typeof onExternalProg === 'function' && onExternalProg(null); say(el.renderMsg, e.message, 'err'); return false; } finally { setProg(null); busy(el.btnRender, false); renderRenderBox(); renderSteps(); }
  }


  /* ---------- dựng video ngay trên trình duyệt (không cần Cloudinary) ---------- */
  function recMime() {
    if (!window.MediaRecorder) return '';
    var list = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1.42E01F,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
    for (var i = 0; i < list.length; i++) { try { if (MediaRecorder.isTypeSupported(list[i])) return list[i]; } catch (_) {} }
    return '';
  }
  function canLocal() { return !!(recMime() && HTMLCanvasElement.prototype.captureStream); }
  function clearLocal() { if (localOutUrl) URL.revokeObjectURL(localOutUrl); localOut = null; localOutUrl = ''; }
  var DEFAULT_LOGO = '/kiemtra/dom-logo.png';
  function loadImg(src) { return new Promise(function (res) { var im = new Image(); im.onload = function () { res(im); }; im.onerror = function () { res(null); }; im.src = src; }); }
  // Logo đã lưu ở Hồ sơ trang; chưa lưu thì dùng logo mặc định của trang Đom
  async function getLogo() {
    if (logoImg) return logoImg;
    if (data && data.logo) { try { var r = await call('POST', { op: 'logoData' }); if (r.dataUrl) logoImg = await loadImg(r.dataUrl); } catch (_) {} }
    if (!logoImg) logoImg = await loadImg(DEFAULT_LOGO);
    return logoImg;
  }
  function wrapLines(ctx, text, maxW) {
    var words = String(text).split(/\s+/), lines = [], cur = '';
    words.forEach(function (w) { var t = cur ? cur + ' ' + w : w; if (ctx.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t; });
    if (cur) lines.push(cur); return lines.slice(0, 3);
  }
  function renderLocal(srcFile, overlay, withLogo, onProg) {
    return new Promise(async function (resolve, reject) {
      var W = 1080, H = 1920, logo = withLogo ? await getLogo() : null;
      var cv = document.createElement('canvas'); cv.width = W; cv.height = H; var ctx = cv.getContext('2d');
      var v = document.createElement('video'); v.src = URL.createObjectURL(srcFile); v.playsInline = true; v.preload = 'auto'; v.crossOrigin = 'anonymous';
      var ac = null, dest = null;
      try { ac = new (window.AudioContext || window.webkitAudioContext)(); dest = ac.createMediaStreamDestination(); ac.createMediaElementSource(v).connect(dest); } catch (_) { ac = null; }
      await new Promise(function (res, rej) { v.onloadedmetadata = res; v.onerror = function () { rej(new Error('Trình duyệt không đọc được video này.')); }; }).catch(reject);
      if (!v.videoWidth) return;
      ctx.font = "800 66px 'Be Vietnam Pro', 'Segoe UI', Arial, sans-serif";
      var lines = overlay ? wrapLines(ctx, overlay.trim(), 940) : [];
      function draw() {
        var vw = v.videoWidth, vh = v.videoHeight, sc = Math.max(W / vw, H / vh), dw = vw * sc, dh = vh * sc;
        ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
        ctx.drawImage(v, (W - dw) / 2, (H - dh) / 2, dw, dh);
        if (lines.length) {
          ctx.font = "800 66px 'Be Vietnam Pro', 'Segoe UI', Arial, sans-serif"; ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.lineJoin = 'round';
          lines.forEach(function (ln, i) { var y = 230 + i * 82; ctx.lineWidth = 12; ctx.strokeStyle = 'rgba(0,0,0,.85)'; ctx.strokeText(ln, W / 2, y); ctx.fillStyle = '#fff'; ctx.fillText(ln, W / 2, y); });
        }
        if (logo) { var lw = 250, lh = lw * logo.naturalHeight / logo.naturalWidth; ctx.globalAlpha = 0.95; ctx.drawImage(logo, W - lw - 36, H - lh - 170, lw, lh); ctx.globalAlpha = 1; }
      }
      var stream = cv.captureStream(30);
      if (dest) dest.stream.getAudioTracks().forEach(function (t) { stream.addTrack(t); });
      var mime = recMime(), chunks = [], rec;
      try { rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8000000, audioBitsPerSecond: 128000 }); } catch (e) { return reject(new Error('Trình duyệt không ghi được video.')); }
      rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
      rec.onstop = function () {
        URL.revokeObjectURL(v.src); if (ac) ac.close();
        var type = mime.split(';')[0], blob = new Blob(chunks, { type: type });
        resolve(new File([blob], 'dom-reel.' + (/webm/.test(type) ? 'webm' : 'mp4'), { type: type }));
      };
      var raf = 0, step = function () { draw(); onProg && onProg(v.currentTime, v.duration); if (!v.ended && !v.paused) raf = (v.requestVideoFrameCallback ? v.requestVideoFrameCallback(step) : requestAnimationFrame(step)); };
      v.onended = function () { draw(); setTimeout(function () { rec.stop(); }, 150); };
      draw(); rec.start(1000);
      try { if (ac && ac.state === 'suspended') await ac.resume(); await v.play(); } catch (e) { rec.stop(); return reject(new Error('Không phát được video để dựng: ' + e.message)); }
      step();
    });
  }
  async function doRender(onExternalProg) {
    if (!file) return false;
    // Ưu tiên Cloudinary nếu đã cấu hình: luôn ép đúng chuẩn H.264/AAC nên chắc chắn Facebook phát được.
    // Dựng ngay trên trình duyệt tuỳ loại máy/trình duyệt có thể ra định dạng khác, từng gặp trường hợp tải lên "thành công"
    // nhưng Facebook phát ra màn hình trắng — chỉ dùng khi chưa có Cloudinary.
    if (data && data.cld) return doRenderCloud(onExternalProg);
    if (!canLocal()) return doRenderCloud(onExternalProg);
    busy(el.btnRender, true, 'Đang dựng trên máy…'); say(el.renderMsg, 'Đang dựng ngay trên trình duyệt: giữ tab này mở, mất bằng độ dài video.', 'warn');
    try {
      setProg(0, 'Đang dựng video trên máy…'); typeof onExternalProg === 'function' && onExternalProg(0, 'Đang dựng video trên máy…');
      var out = await renderLocal(file, el.ov.value, !!(el.logoIn && el.logoIn.checked), function (t, d) {
        var frac = d ? t / d : 0, pct = Math.round(frac * 100);
        var lab = 'Đang dựng video ' + Math.floor(t) + '/' + Math.round(d || 0) + ' giây — ' + pct + '% (giữ tab này mở)';
        el.btnRender.textContent = 'Đang dựng… ' + pct + '%';
        setProg(frac, lab); typeof onExternalProg === 'function' && onExternalProg(frac, lab, pct);
      });
      setProg(null); typeof onExternalProg === 'function' && onExternalProg(null);
      clearLocal(); localOut = out; localOutUrl = URL.createObjectURL(out); renderOv = el.ov.value; renderUrl = ''; renderReady = true;
      say(el.renderMsg, 'Đã dựng xong bản 9:16 có chữ' + (el.logoIn && el.logoIn.checked ? ' và logo' : '') + ' (' + Math.round(out.size / 1048576 * 10) / 10 + ' MB). Xem bên phải, nút đăng sẽ dùng bản này.', 'ok');
      renderPreview(); return true;
    } catch (e) { setProg(null); typeof onExternalProg === 'function' && onExternalProg(null); say(el.renderMsg, e.message, 'err'); return false; }
    finally { busy(el.btnRender, false); renderRenderBox(); renderSteps(); }
  }

  /* ---------- AI ---------- */
  async function doIdeas() {
    busy(el.btnIdeas, true, 'AI đang nghĩ…'); say(el.ideaMsg, ''); el.ideas.replaceChildren();
    try {
      var r = await call('POST', { op: 'ideas', focus: el.idea.value.trim() });
      if (!r.ideas || !r.ideas.length) return say(el.ideaMsg, 'AI chưa đưa ra ý tưởng, thử lại nhé.', 'warn');
      r.ideas.forEach(function (it) {
        el.ideas.appendChild(h('button', { type: 'button', class: 'db-idea', onclick: function () {
          el.idea.value = it.idea; draft.idea = it.idea; setKind(it.kind); saveDraft(); el.ideas.replaceChildren(); doWrite();
        } }, h('b', null, h('span', { class: 'db-tag', style: 'display:inline-block;margin:0 6px 0 0', text: (KINDS.filter(function (k) { return k[0] === it.kind; })[0] || KINDS[0])[1] }), it.title), h('span', { text: it.idea }), it.angle ? h('span', { text: it.angle }) : null));
      });
      say(el.ideaMsg, 'Bấm một ý tưởng để AI viết luôn.', 'ok');
    } catch (e) { say(el.ideaMsg, e.message, 'err'); } finally { busy(el.btnIdeas, false); }
  }
  async function doWrite() {
    if (el.cap.value.trim() && !confirm('AI sẽ viết lại và thay nội dung đang có. Tiếp tục?')) return;
    busy(el.btnWrite, true, 'AI đang viết…'); say(el.ideaMsg, '');
    try {
      if (draft.kind !== 'text' && file && framesP) { el.btnWrite.textContent = 'AI đang xem video…'; await framesP; }
      var useF = draft.kind !== 'text' && file ? frames : [];
      var r = await call('POST', { op: 'write', kind: draft.kind, idea: el.idea.value.trim(), frames: useF, fileName: draft.kind !== 'text' && file ? file.name : '' });
      el.cap.value = r.caption || ''; if (draft.kind === 'reel') { el.ov.value = r.overlay || ''; draft.overlay = el.ov.value; }
      el.why.textContent = (r.saw ? 'AI đã xem ' + r.saw + ' khung hình. ' : r.noVision ? 'Mô hình AI hiện tại không xem được hình nên viết theo ý tưởng và tên tệp. ' : (draft.kind !== 'text' && !file ? 'Chọn video/ảnh trước rồi bấm AI viết để bài khớp nội dung. ' : '')) + (r.why ? 'Vì sao: ' + r.why : '');
      onCaption(); clearTimeout(lintTimer); runLint();
      el.cap.focus();
    } catch (e) { say(el.ideaMsg, e.message, 'err'); } finally { busy(el.btnWrite, false); }
  }

  /* ---------- đăng ---------- */
  async function upload(f, kind, onProg) {
    var id = '', n = Math.max(1, Math.ceil(f.size / CHUNK));
    for (var i = 0; i < n; i++) {
      var part = f.slice(i * CHUNK, Math.min(f.size, (i + 1) * CHUNK));
      var b64 = await new Promise(function (res, rej) { var r = new FileReader(); r.onload = function () { res(String(r.result).split(',')[1] || ''); }; r.onerror = function () { rej(new Error('Không đọc được tệp.')); }; r.readAsDataURL(part); });
      var j = await call('POST', { op: 'upload', kind: kind, idx: i, mime: f.type, size: f.size, uploadId: id, data: b64, last: i === n - 1 });
      id = j.uploadId; onProg && onProg(Math.round((i + 1) / n * 100));
    }
    return id;
  }
  async function doPublish() {
    var cap = el.cap.value.trim();
    if (cap.length < 5) return say(el.pubMsg, 'Bài viết đang trống.', 'err');
    await runLint();
    if (lastLint.block.length) return say(el.pubMsg, 'Sửa các chỗ vi phạm ở trên trước khi đăng.', 'err');
    if (draft.kind !== 'text' && !file) return say(el.pubMsg, draft.kind === 'reel' ? 'Chưa chọn video.' : 'Chưa chọn ảnh.', 'err');
    if (!data || !data.fb) return say(el.pubMsg, 'Chưa kết nối Facebook (xem hướng dẫn ở đầu trang).', 'err');
    var when = 'now';
    if (draft.when === 'golden') { when = 'golden'; }
    else if (draft.when === 'at') {
      var t = draft.at ? new Date(draft.at).getTime() : NaN;
      if (!(t > Date.now() + 15 * 60000)) return say(el.pubMsg, 'Chọn giờ hẹn cách hiện tại ít nhất 15 phút.', 'err');
      when = t;
    }
    // Luôn dựng lại cho đúng 9:16 với mọi bài Reels, kể cả khi không chèn chữ hay logo — video gốc sai tỷ lệ
    // mà đăng thẳng sẽ bị viền đen trên Facebook và dễ không được xếp vào tab Reels.
    var wantsArt = draft.kind === 'reel';
    if (draft.kind === 'reel' && wantsArt && !((localOut || (renderUrl && renderReady)) && renderOv === el.ov.value)) {
      if (canLocal() || data.cld) {
        // Tự dựng đúng 9:16 (kèm chữ/logo nếu có) trước khi đăng; đẩy % lên cả dòng chữ lẫn nút bấm để thấy rõ đang chạy
        say(el.pubMsg, 'Đang dựng video đúng 9:16 trước khi đăng… 0%', 'warn');
        el.btnPub.textContent = 'Đang dựng… 0%';
        var okR = await doRender(function (frac, label, pct) {
          if (frac == null) return;
          say(el.pubMsg, 'Đang dựng video đúng 9:16 trước khi đăng… ' + (pct != null ? pct + '%' : ''), 'warn');
          el.btnPub.textContent = 'Đang dựng… ' + (pct != null ? pct + '%' : '');
        });
        el.btnPub.textContent = 'Đăng lên Fanpage';
        if (!okR) return say(el.pubMsg, 'Chưa dựng được video đúng 9:16 (xem lỗi ở trên). Sửa rồi bấm đăng lại.', 'err');
      } else if (!confirm('Trình duyệt này không dựng được video nên sẽ đăng video GỐC, có thể sai tỷ lệ 9:16 và bị viền đen. Vẫn đăng?')) return;
    }
    busy(el.btnPub, true, 'Đang gửi…'); say(el.pubMsg, '');
    try {
      var up = '';
      if (draft.kind === 'reel' && localOut) up = await upload(localOut, 'video', function (p) { el.btnPub.textContent = 'Đang tải lên ' + p + '%'; setProg(p / 100, 'Đang tải video lên… ' + p + '%'); });
      else if (draft.kind !== 'text' && !(draft.kind === 'reel' && renderUrl)) up = upId || await upload(file, draft.kind === 'reel' ? 'video' : 'image', function (p) { el.btnPub.textContent = 'Đang tải lên ' + p + '%'; setProg(p / 100, 'Đang tải ' + (draft.kind === 'reel' ? 'video' : 'ảnh') + ' lên… ' + p + '%'); });
      el.btnPub.textContent = 'Đang gửi Facebook…'; setProg(-1, 'Đang gửi sang Facebook…');
      var r = await call('POST', { op: 'publish', kind: draft.kind, caption: cap, overlay: el.ov.value, uploadId: up || upId, renderUrl: draft.kind === 'reel' && !localOut ? renderUrl : '', when: when });
      if (r.pending) { say(el.pubMsg, (r.msg || 'Facebook đang nhận video, đang tự chờ và thử lại.') + ' Giữ tab này mở, không cần bấm gì thêm.', 'warn'); if (r.item) autoContinue(r.item, 8000); }
      else {
        say(el.pubMsg, r.when ? 'Đã hẹn giờ ' + fmt(r.when, { weekday: 'long' }) + '. Facebook sẽ tự đăng.' : 'Đã đăng lên Fanpage.', 'ok'); posted = true;
        el.cap.value = ''; el.ov.value = ''; el.idea.value = ''; el.why.textContent = ''; draft.caption = draft.overlay = draft.idea = ''; saveDraft(); clearFile(); onCaption(); el.check.hidden = true;
      }
    } catch (e) { say(el.pubMsg, e.message, 'err'); } finally { setProg(null); busy(el.btnPub, false); renderWhen(); renderSteps(); if (posted) setTimeout(function () { posted = false; renderSteps(); }, 8000); }
  }

  /* ---------- bài đã gửi ---------- */
  var sentAll = false;
  function shortErr(t) { t = String(t || '').replace(/^Facebook:\s*/, '').split(/\s+(Token |Facebook đang)/)[0]; return t.length > 110 ? t.slice(0, 108).replace(/\s+\S*$/, '') + '…' : t; }
  function renderSent() {
    var c = el.sent; c.replaceChildren();
    var items = (data && data.items) || [];
    var failed = items.filter(function (x) { return x.status === 'failed'; }).length;
    var head = h('div', { class: 'db-row', style: 'justify-content:space-between' }, h('h3', { style: 'margin:0', text: 'Bài đã gửi' + (items.length ? ' (' + items.length + ')' : '') }));
    if (failed) head.appendChild(h('button', { type: 'button', class: 'db-btn ghost bad', text: 'Xoá ' + failed + ' bài lỗi', onclick: async function () {
      if (!confirm('Xoá ' + failed + ' bài lỗi khỏi danh sách? (Không ảnh hưởng bài trên Facebook.)')) return;
      try { await call('POST', { op: 'clearFailed' }); } catch (e) { alert(e.message); }
    } }));
    c.appendChild(head);
    if (!items.length) { c.appendChild(h('div', { class: 'db-meta', style: 'margin-top:6px', text: 'Chưa có bài nào. Bài đăng hoặc hẹn giờ từ đây sẽ hiện ở danh sách này.' })); return; }
    var list = h('div', { class: 'db-sl' });
    var show = sentAll ? items.slice(0, 40) : items.slice(0, 5);
    show.forEach(function (it) {
      var acts = [];
      if (it.status === 'uploading') {
        autoContinue(it.id, 10000); // tự thử lại nền, nút bên dưới chỉ để bấm ngay cho nhanh nếu muốn
        acts.push(h('button', { type: 'button', class: 'db-btn sm', text: 'Tiếp tục ngay', onclick: async function (ev) {
          busy(ev.target, true, '…');
          try { var r = await call('POST', { op: 'continue', id: it.id }); if (r.pending) say(el.pubMsg, r.msg || 'Facebook vẫn đang nhận video, hệ thống sẽ tự thử lại.', 'warn'); } catch (e) { alert(e.message); } finally { busy(ev.target, false); }
        } }));
      }
      if (it.status === 'failed') acts.push(h('button', { type: 'button', class: 'db-btn sm', title: 'Đưa lại vào ô soạn', text: 'Soạn lại', onclick: function () {
        setKind(it.kind); el.cap.value = it.caption; el.ov.value = it.overlay || ''; draft.overlay = el.ov.value; onCaption(); el.cap.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } }));
      var fbLink = it.link || (it.postId && /^\d+_\d+$/.test(it.postId) ? 'https://www.facebook.com/' + it.postId : '');
      if (fbLink && it.status === 'posted') acts.push(h('a', { class: 'db-btn sm', href: fbLink, target: '_blank', rel: 'noopener noreferrer', style: 'text-decoration:none', text: 'Xem' }));
      if (it.status !== 'sending') acts.push(h('button', { type: 'button', class: 'db-x', title: 'Xoá khỏi danh sách (không xoá trên Facebook)', 'aria-label': 'Xoá khỏi danh sách', text: '×', onclick: async function () {
        try { await call('POST', { op: 'remove', id: it.id }); } catch (e) { alert(e.message); }
      } }));
      var clickable = fbLink && it.status === 'posted';
      list.appendChild(h('div', {
        class: 'db-sr' + (clickable ? ' db-sr-link' : ''),
        title: clickable ? 'Bấm để mở bài trên Facebook' : '',
        onclick: clickable ? function (ev) { if (ev.target.closest('button,a')) return; window.open(fbLink, '_blank', 'noopener'); } : null
      },
        h('span', { class: 'db-tag ' + it.status, text: STATUS[it.status] || it.status }),
        h('span', { class: 'db-sm', text: (it.status === 'scheduled' && it.when ? '⏰ ' + fmt(it.when) : fmt(it.createdAt)) + ' · ' + ((KINDS.filter(function (k) { return k[0] === it.kind; })[0] || KINDS[0])[1]) }),
        h('span', { class: 'db-sc', title: it.caption, text: it.caption.replace(/\s+/g, ' ') }),
        it.error ? h('span', { class: 'db-se', title: it.error, text: shortErr(it.error) }) : null,
        h('span', { class: 'db-sa' }, acts)));
    });
    c.appendChild(list);
    if (items.length > 5) c.appendChild(h('button', { type: 'button', class: 'db-btn ghost', style: 'margin-top:6px', text: sentAll ? 'Thu gọn' : 'Xem thêm ' + (Math.min(items.length, 40) - 5) + ' bài', onclick: function () { sentAll = !sentAll; renderSent(); } }));
  }

  /* ---------- hiệu suất ---------- */
  function renderPerf() {
    var c = el.perf; c.replaceChildren();
    var msg = h('div', { class: 'db-msg' });
    var bM = h('button', { type: 'button', class: 'db-btn', text: 'Cập nhật chỉ số', onclick: async function () {
      busy(bM, true, 'Đang lấy từ Facebook…'); try { await call('POST', { op: 'metrics' }); } catch (e) { say(msg, e.message, 'err'); } finally { busy(bM, false); }
    } });
    var bA = h('button', { type: 'button', class: 'db-btn pri', text: 'AI nhận xét giờ vàng & nội dung', onclick: async function () {
      busy(bA, true, 'AI đang phân tích…'); try { await call('POST', { op: 'analyze' }); } catch (e) { say(msg, e.message, 'err'); } finally { busy(bA, false); }
    } });
    var m = data && data.metrics;
    c.appendChild(h('div', { class: 'db-row', style: 'justify-content:space-between' },
      h('div', null, h('h3', { style: 'margin:0', text: 'Hiệu suất 30 ngày' }), h('div', { class: 'db-meta', text: m ? 'Cập nhật ' + fmt(m.at) + ', ' + m.posts.length + ' bài' : 'Chưa có chỉ số.' })),
      h('div', { class: 'db-row' }, bM, bA)));
    c.appendChild(msg);
    if (m && m.posts.length) {
      var top = m.posts.slice().sort(function (a, b) { return b.score - a.score; }).slice(0, 10);
      var tb = h('tbody');
      top.forEach(function (p) {
        tb.appendChild(h('tr', null, h('td', { text: fmt(p.created) }),
          h('td', null, p.link && /^https:\/\/(www\.|web\.|m\.)?facebook\.com\//.test(p.link) ? h('a', { href: p.link, target: '_blank', rel: 'noopener noreferrer', text: (p.text || '(không có chữ)').slice(0, 90) }) : (p.text || '(không có chữ)').slice(0, 90)),
          h('td', { text: num(p.reactions) }), h('td', { text: num(p.comments) }), h('td', { text: num(p.shares) }), m.viewsOk ? h('td', { text: num(p.views) }) : null, m.reachOk ? h('td', { text: num(p.reach) }) : null));
      });
      c.appendChild(h('div', { class: 'db-scroll', style: 'margin-top:10px' }, h('table', { class: 'db-table' },
        h('thead', null, h('tr', null, h('th', { text: 'Ngày giờ' }), h('th', { text: 'Bài (10 bài tương tác tốt nhất)' }), h('th', { text: 'Cảm xúc' }), h('th', { text: 'Bình luận' }), h('th', { text: 'Chia sẻ' }), m.viewsOk ? h('th', { text: 'Lượt xem' }) : null, m.reachOk ? h('th', { text: 'Tiếp cận' }) : null)), tb)));
      var g = data.golden || [];
      if (g.length && !g[0].fallback) c.appendChild(h('div', { class: 'db-meta', style: 'margin-top:8px', text: 'Giờ đăng có tương tác trung bình cao nhất: ' + g.map(function (x) { return x.hour + 'h (' + x.n + ' bài)'; }).join(', ') + '.' }));
    }
    var r = data && data.rules;
    if (r && r.text) {
      var clr = h('button', { type: 'button', class: 'db-btn ghost bad', text: 'Bỏ công thức', onclick: async function () { if (confirm('Bỏ công thức này? AI sẽ viết theo quy tắc chung.')) { try { await call('POST', { op: 'clearRules' }); } catch (e) { say(msg, e.message, 'err'); } } } });
      c.appendChild(h('div', { style: 'margin-top:14px' },
        h('div', { class: 'db-row', style: 'justify-content:space-between' }, h('b', { text: 'Công thức AI đang áp dụng khi viết bài' }), clr),
        h('div', { class: 'db-meta', text: 'Rút từ ' + r.sample + ' bài, ' + fmt(r.at) + '. Mẫu nhỏ nên chỉ là xu hướng tham khảo.' }),
        r.summary ? h('div', { class: 'db-meta', style: 'margin-top:4px', text: r.summary }) : null,
        h('div', { class: 'db-rules', text: r.text })));
    }
  }

  /* ---------- gắn vào trang admin ---------- */
  async function load() {
    try { var r = await call('GET', null, '?page=1'); data = r; renderAll(); }
    catch (e) { el.page.replaceChildren(h('div', { class: 'db-msg err', text: e.status === 403 ? 'Chỉ quản trị viên dùng được mục này.' : e.status === 404 ? 'Máy chủ chưa có chức năng Đăng bài (đợi Azure deploy xong rồi tải lại trang).' : e.message })); }
  }
  window.DangBai = {
    mount: function (container) {
      if (!root) {
        root = build();
        el.idea.value = draft.idea; el.cap.value = draft.caption; el.ov.value = draft.overlay;
        setKind(draft.kind); setWhen(draft.when); onCaption(); placePreview(); renderSteps();
        if (el.logoIn) el.logoIn.addEventListener('change', renderSteps); el.idea.addEventListener('input', renderSteps);
      }
      container.replaceChildren(root);
      if (!mounted) { mounted = true; renderAll(); load(); }
    }
  };
})();
