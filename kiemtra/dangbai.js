/* Mục "Đăng bài" cho web KH, JS thuần, không phụ thuộc thư viện.
   Gọi Backend FastAPI (thư mục reels_api, các đường dẫn bắt đầu bằng /api).
   Giao diện nằm trong 1 DOM bền vững nên khi KH dựng lại trang thì nội dung đang nhập không mất.
   Mọi chữ lấy từ server/nguồn ngoài đều chèn bằng textContent (không dùng innerHTML). */
(function () {
  'use strict';

  var KEY = 'dangbai.cfg.v1';
  var BANNED = ['like', 'share', 'comment', 'tag', 'thả tim', 'thả haha', 'bình luận', 'chia sẻ', 'theo dõi',
    'đăng ký', 'subscribe', 'follow', 'đánh', 'đập', 'chém', 'thịt', 'hành hạ', 'giết', 'cầy', 'đòn',
    'tra tấn', 'máu', 'chết'];
  /* Chủ đề mặc định: chó mèo hài hước kiểu sen – boss (có cả từ khóa tiếng Việt cho YouTube) */
  var DEFAULT_SUBS = 'cats, FunnyAnimals, WhatsWrongWithYourDog';
  var DEFAULT_KWS = 'mèo hài hước, chó hài hước, sen và boss, funny cat shorts, funny dog shorts';
  var TREND_KEY = 'dangbai.trend.v1';

  var STATUSES = [['new', 'Chờ xử lý'], ['processed', 'Đã render'], ['scheduled', 'Đã hẹn giờ'],
    ['posted', 'Đã đăng'], ['skipped', 'Bỏ qua']];

  var cfg = loadCfg();
  var root = null, mounted = false;
  var st = { status: 'new', mode: 'crop', logo: true, overlay: true };
  var urls = [];
  var el = {};

  /* ---------- tiện ích ---------- */
  function loadCfg() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (_) { return {}; } }
  function saveCfg() { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch (_) {} }
  function configured() { return !!(cfg.url && cfg.key); }

  function h(tag, attrs) {
    var e = document.createElement(tag);
    attrs = attrs || {};
    Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
      else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
    });
    (function add(list) {
      list.forEach(function (c) {
        if (c == null || c === false) return;
        if (Array.isArray(c)) return add(c);
        e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
      });
    })(Array.prototype.slice.call(arguments, 2));
    return e;
  }

  function bannedIn(text) {
    var low = String(text).toLowerCase(), out = [];
    BANNED.forEach(function (w) {
      var re = new RegExp('(^|[^\\p{L}\\p{N}_])' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?=$|[^\\p{L}\\p{N}_])', 'u');
      if (re.test(low)) out.push(w);
    });
    return out;
  }

  function say(node, text, kind) { node.textContent = text || ''; node.className = 'db-msg' + (kind ? ' ' + kind : ''); }
  function num(x, d) { return x == null ? '—' : (d ? Number(x).toFixed(d) : Number(x).toLocaleString('vi-VN')); }
  function fmtTime(iso) {
    var o = { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' };
    try { return new Date(iso).toLocaleString('vi-VN', st.tz ? Object.assign({ timeZone: st.tz }, o) : o); }
    catch (_) { try { return new Date(iso).toLocaleString('vi-VN', o); } catch (__) { return iso; } }
  }

  function api(path, opts) {
    opts = opts || {};
    if (!configured()) return Promise.reject(new Error('Chưa cấu hình địa chỉ Backend và API key.'));
    var base = cfg.url.replace(/\/+$/, '');
    var headers = Object.assign({ 'X-API-Key': cfg.key }, opts.headers || {});
    return fetch(base + '/api' + path, { method: opts.method || 'GET', headers: headers, body: opts.body })
      .catch(function () {
        throw new Error('Không kết nối được Backend. Kiểm tra: backend đang chạy, địa chỉ đúng, ' +
          'domain web KH có trong ALLOWED_ORIGINS, và dùng HTTPS nếu backend ở VPS.');
      })
      .then(function (r) {
        if (opts.blob && r.ok) return r.blob();
        return r.text().then(function (t) {
          var j = null;
          try { j = JSON.parse(t); } catch (_) {}
          if (!r.ok) {
            var d = j && j.detail;
            throw new Error(typeof d === 'string' ? d : (d ? JSON.stringify(d) : 'Lỗi ' + r.status));
          }
          return j;
        });
      });
  }
  function post(path, obj) {
    return api(path, { method: 'POST', body: JSON.stringify(obj || {}), headers: { 'Content-Type': 'application/json' } });
  }

  /* ---------- CSS ---------- */
  function injectCss() {
    if (document.getElementById('db-style')) return;
    var css = [
      '.db-wrap{display:grid;grid-template-columns:minmax(0,1fr);gap:12px}',
      '.db-wrap>*{min-width:0}',
      '.db-wrap h2{margin:0 0 4px;font-size:18px}',
      '.db-wrap h3{margin:0 0 8px;font-size:15px}',
      '.db-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}',
      '.db-in{width:100%;box-sizing:border-box;border:1.5px solid var(--line);background:var(--surface);color:var(--ink);border-radius:12px;padding:10px 12px;font:inherit;font-size:14px}',
      '.db-in:focus{outline:2px solid var(--focus,var(--brand));outline-offset:1px}',
      'textarea.db-in{min-height:92px;resize:vertical}',
      '.db-lab{display:block;font-size:12.5px;color:var(--muted);margin:8px 0 4px}',
      '.db-chk{display:flex;gap:8px;align-items:flex-start;font-size:13px;margin:8px 0;line-height:1.4}',
      '.db-chk input{margin-top:2px}',
      '.db-btn{border:1.5px solid var(--line);background:var(--surface);color:var(--ink);padding:9px 14px;border-radius:12px;font:inherit;font-weight:600;font-size:13px;cursor:pointer}',
      '.db-btn.pri{background:var(--btn-grad,var(--brand));color:var(--on-brand,#fff);border-color:transparent}',
      '.db-btn.bad{color:var(--bad)}',
      '.db-btn[disabled]{opacity:.55;cursor:wait}',
      '.db-seg{display:flex;gap:6px;flex-wrap:wrap}',
      '.db-seg button{border:1.5px solid var(--line);background:var(--surface);color:var(--muted);padding:7px 12px;border-radius:999px;font:inherit;font-size:13px;font-weight:600;cursor:pointer}',
      '.db-seg button[aria-pressed="true"]{background:var(--ink);color:var(--bg);border-color:var(--ink)}',
      '.db-msg{font-size:13px;margin-top:8px;min-height:1em;line-height:1.45;overflow-wrap:anywhere}',
      '.db-msg.ok{color:var(--ok)}.db-msg.err{color:var(--bad)}.db-msg.warn{color:var(--warn)}',
      '.db-item{display:grid;grid-template-columns:minmax(0,200px) minmax(0,1fr);gap:14px}',
      '@media (max-width:620px){.db-item{grid-template-columns:minmax(0,1fr)}}',
      '.db-vid{background:var(--bg);border:1px dashed var(--line);border-radius:12px;min-height:120px;display:flex;align-items:center;justify-content:center;color:var(--muted);font-size:13px;overflow:hidden;text-align:center;padding:6px}',
      '.db-vid video{width:100%;max-height:420px;display:block;background:#000}',
      '.db-title{font-weight:600;overflow-wrap:anywhere}',
      '.db-meta{font-size:12.5px;color:var(--muted);overflow-wrap:anywhere;line-height:1.45}',
      '.db-empty{color:var(--muted);text-align:center;padding:18px 0;font-size:14px}',
      '.db-tr{border:1px solid var(--line);border-radius:14px;padding:12px;background:var(--surface)}',
      '.db-badge{display:inline-block;font-size:11px;font-weight:600;padding:2px 8px;border-radius:999px;background:var(--brand-soft,var(--bg));color:var(--brand-deep,var(--ink));margin-right:6px}',
      '.db-brief{margin-top:8px;padding:10px;border-radius:12px;background:var(--bg);font-size:13px;line-height:1.5}',
      '.db-brief ul{margin:6px 0 0 18px;padding:0}',
      '.db-scroll{overflow-x:auto}',
      '.db-table{border-collapse:collapse;width:100%;font-size:12.5px;min-width:560px}',
      '.db-table th,.db-table td{padding:7px 8px;border-bottom:1px solid var(--line);text-align:right;white-space:nowrap}',
      '.db-table th:first-child,.db-table td:first-child{text-align:left}',
      '.db-table th{color:var(--muted);font-weight:600}',
      '.db-rules{white-space:pre-wrap;font-size:13px;line-height:1.55;background:var(--bg);border-radius:12px;padding:10px;margin-top:8px;overflow-wrap:anywhere}'
    ].join('\n');
    document.head.appendChild(h('style', { id: 'db-style', text: css }));
  }

  /* ---------- Kết nối Backend ---------- */
  function buildConfig() {
    var url = h('input', { class: 'db-in', type: 'url', placeholder: 'http://localhost:8000 hoặc https://api.ten-mien.com', value: cfg.url || 'http://localhost:8000', autocomplete: 'off' });
    var key = h('input', { class: 'db-in', type: 'password', placeholder: 'API_KEY trong file .env của backend', value: cfg.key || '', autocomplete: 'off' });
    var msg = h('div', { class: 'db-msg', role: 'status' });
    el.cfgMsg = msg;

    var save = h('button', { class: 'db-btn pri', type: 'button', text: 'Lưu và kiểm tra kết nối', onclick: function () {
      var u = url.value.trim();
      if (!/^https?:\/\//i.test(u)) return say(msg, 'Địa chỉ phải bắt đầu bằng http:// hoặc https://', 'err');
      if (location.protocol === 'https:' && /^http:\/\//i.test(u) && !/^http:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(u)) {
        return say(msg, 'Web KH chạy HTTPS nên trình duyệt chặn backend http:// ngoài localhost. Hãy đặt backend sau HTTPS (ví dụ Caddy/Nginx).', 'err');
      }
      if (!key.value.trim()) return say(msg, 'Nhập API key.', 'err');
      cfg = { url: u.replace(/\/+$/, ''), key: key.value.trim() };
      saveCfg();
      say(msg, 'Đang kiểm tra...');
      api('/health').then(function (r) {
        var parts = ['Kết nối OK', r.ffmpeg ? 'FFmpeg sẵn sàng' : 'THIẾU FFmpeg'];
        if (!r.font) parts.push('thiếu font cho text overlay');
        parts.push(r.facebook_configured ? 'Facebook đã cấu hình' : 'chưa cấu hình Facebook trong .env');
        parts.push(r.owned_sources ? 'đã khai báo OWNED_SOURCES' : 'chưa khai báo OWNED_SOURCES (chưa dùng được "Lấy tài liệu")');
        parts.push('giờ vàng: ' + r.golden_hours.join(', ') + (r.golden_from_data ? ' (từ phân tích)' : ' (mặc định)'));
        say(msg, parts.join(' · '), r.ffmpeg && r.facebook_configured ? 'ok' : 'warn');
        st.tz = r.timezone; reload(); loadPerf();
      }).catch(function (e) { say(msg, e.message, 'err'); });
    } });
    var forget = h('button', { class: 'db-btn', type: 'button', text: 'Xoá cấu hình', onclick: function () {
      cfg = {}; saveCfg(); key.value = ''; say(msg, 'Đã xoá địa chỉ và API key khỏi trình duyệt này.', 'ok');
    } });

    return h('details', { class: 'card', open: configured() ? null : true },
      h('summary', { class: 'db-title', text: 'Kết nối Backend' }),
      h('label', { class: 'db-lab', text: 'Địa chỉ Backend API' }), url,
      h('label', { class: 'db-lab', text: 'API key' }), key,
      h('div', { class: 'db-meta', text: 'Lưu trong trình duyệt này. Không dùng trên máy dùng chung.' }),
      h('div', { class: 'db-row', style: 'margin-top:10px' }, save, forget), msg);
  }

  /* ---------- Xu hướng (chỉ nghiên cứu) ---------- */
  function loadTrendPrefs() {
    var p = {};
    try { p = JSON.parse(localStorage.getItem(TREND_KEY)) || {}; } catch (_) {}
    return { subs: typeof p.subs === 'string' ? p.subs : DEFAULT_SUBS, kws: typeof p.kws === 'string' ? p.kws : DEFAULT_KWS };
  }
  function saveTrendPrefs(subs, kws) { try { localStorage.setItem(TREND_KEY, JSON.stringify({ subs: subs, kws: kws })); } catch (_) {} }
  function splitList(str) { return str.split(',').map(function (x) { return x.trim().replace(/^r\//i, ''); }).filter(Boolean); }

  function buildTrends() {
    var pref = loadTrendPrefs();
    var subs = h('input', { class: 'db-in', type: 'text', value: pref.subs, placeholder: 'Subreddit, cách nhau dấu phẩy' });
    var kws = h('input', { class: 'db-in', type: 'text', value: pref.kws, placeholder: 'Từ khóa YouTube Shorts, cách nhau dấu phẩy' });
    var hrs = h('select', { class: 'db-in', style: 'max-width:200px' },
      h('option', { value: '24', text: '24 giờ gần nhất' }), h('option', { value: '48', selected: true, text: '48 giờ gần nhất' }));
    var msg = h('div', { class: 'db-msg', role: 'status' });
    var list = h('div', { class: 'db-wrap', style: 'margin-top:10px' });
    el.trendList = list;
    [subs, kws].forEach(function (i) { i.addEventListener('change', function () { saveTrendPrefs(subs.value, kws.value); }); });
    var reset = h('button', { class: 'db-btn', type: 'button', text: 'Khôi phục chủ đề mặc định', onclick: function () {
      subs.value = DEFAULT_SUBS; kws.value = DEFAULT_KWS; saveTrendPrefs(subs.value, kws.value);
      say(msg, 'Đã khôi phục chủ đề chó mèo hài hước kiểu sen – boss.', 'ok');
    } });
    var btn = h('button', { class: 'db-btn pri', type: 'button', text: 'Quét xu hướng', onclick: function () {
      btn.disabled = true; say(msg, 'Đang quét (YouTube có thể mất 1-2 phút)...');
      saveTrendPrefs(subs.value, kws.value);
      var s1 = splitList(subs.value), k1 = splitList(kws.value);
      post('/trends/scan', { subreddits: s1.length ? s1 : null, keywords: k1.length ? k1 : null, hours: +hrs.value })
        .then(function (r) {
          list.replaceChildren.apply(list, r.items.length ? r.items.map(buildTrendRow)
            : [h('div', { class: 'db-empty', text: 'Không có video phù hợp (video ngắn dưới 60 giây, trong ' + r.hours + ' giờ, chưa ẩn/chưa có trong hệ thống).' })]);
          say(msg, r.errors.length ? 'Một số nguồn lỗi: ' + r.errors.join(' | ') : 'Đã quét xong: ' + r.items.length + ' video, xếp theo tốc độ tăng trưởng.', r.errors.length ? 'warn' : 'ok');
        }).catch(function (e) { say(msg, e.message, 'err'); })
        .then(function () { btn.disabled = false; });
    } });
    return h('details', { class: 'card' },
      h('summary', { class: 'db-title', text: 'Xu hướng đang lên (nghiên cứu)' }),
      h('div', { class: 'db-meta', style: 'margin-top:6px', text: 'Chủ đề mặc định: chó mèo hài hước kiểu sen – boss. Xếp hạng video ngắn theo upvotes/giờ (Reddit) hoặc views/giờ (YouTube); bạn có thể sửa các ô bên dưới. Video của người khác chỉ để xem số liệu và nhờ AI gợi ý ý tưởng để bạn tự quay; không có nút tải hay đăng lại video đó.' }),
      h('label', { class: 'db-lab', text: 'Subreddit' }), subs,
      h('label', { class: 'db-lab', text: 'Từ khóa YouTube' }), kws,
      h('div', { class: 'db-row', style: 'margin-top:8px' }, hrs, btn, reset), msg, list);
  }

  function buildTrendRow(it) {
    var brief = h('div', {});
    var msg = h('div', { class: 'db-msg', role: 'status' });
    var actions = [];

    actions.push(h('a', { class: 'db-btn', href: /^https?:\/\//i.test(it.url) ? it.url : '#', target: '_blank', rel: 'noopener noreferrer', text: 'Mở nguồn', style: 'text-decoration:none' }));

    var bBrief = h('button', { class: 'db-btn', type: 'button', text: 'Tạo brief quay', onclick: function () {
      bBrief.disabled = true; say(msg, 'AI đang gợi ý ý tưởng...');
      post('/trends/brief', { title: it.title, platform: it.platform, velocity: it.velocity }).then(function (b) {
        say(msg, '');
        brief.replaceChildren(h('div', { class: 'db-brief' },
          h('b', { text: 'Ý tưởng gốc để bạn tự quay: ' }), b.idea,
          h('ul', {}, b.shots.map(function (s) { return h('li', { text: s }); })),
          h('div', { style: 'margin-top:6px' }, h('b', { text: 'Overlay gợi ý: ' }), b.overlay),
          h('div', {}, h('b', { text: 'Caption gợi ý: ' }), b.caption)));
      }).catch(function (e) { say(msg, e.message, 'err'); })
        .then(function () { bBrief.disabled = false; });
    } });
    actions.push(bBrief);

    if (it.owned) {
      var bGet = h('button', { class: 'db-btn pri', type: 'button', text: 'Lấy tài liệu', onclick: function () {
        bGet.disabled = true; say(msg, 'Đang tải video về hàng chờ...');
        post('/media/fetch', { url: it.url, limit: 1 }).then(function (r) {
          say(msg, r.downloaded ? 'Đã tải vào hàng chờ.' : 'Không tải mới (đã có hoặc không đạt điều kiện).', r.downloaded ? 'ok' : 'warn');
          if (r.downloaded) { st.status = 'new'; reload(); }
        }).catch(function (e) { say(msg, e.message, 'err'); })
          .then(function () { bGet.disabled = false; });
      } });
      actions.push(bGet);
    }

    var row = h('div', { class: 'db-tr' });
    actions.push(h('button', { class: 'db-btn bad', type: 'button', text: 'Ẩn', onclick: function () {
      post('/trends/hide', { key: it.key }).then(function () { row.remove(); })
        .catch(function (e) { say(msg, e.message, 'err'); });
    } }));

    row.appendChild(h('div', { class: 'db-title', text: it.title || '(không có tiêu đề)' }));
    row.appendChild(h('div', { class: 'db-meta' },
      h('span', { class: 'db-badge', text: it.platform }), it.channel + ' · ' + num(it.metric) + ' ' + it.metric_label +
      ' · ' + it.velocity.toLocaleString('vi-VN') + '/giờ · ' + it.age_h + ' giờ trước · ' + Math.round(it.duration) + ' giây' +
      (it.owned ? ' · nguồn của bạn' : '')));
    row.appendChild(h('div', { class: 'db-row', style: 'margin-top:8px' }, actions));
    row.appendChild(msg);
    row.appendChild(brief);
    return row;
  }

  /* ---------- Thêm video ---------- */
  function buildAdd() {
    var file = h('input', { type: 'file', accept: 'video/mp4,video/quicktime,video/x-matroska,video/webm,.mp4,.mov,.mkv,.webm', class: 'db-in' });
    var title = h('input', { class: 'db-in', type: 'text', maxlength: '200', placeholder: 'Tiêu đề / mô tả ngắn để AI viết caption (vd: mèo gạt ly nước rơi)' });
    var own1 = h('input', { type: 'checkbox' });
    var msg1 = h('div', { class: 'db-msg', role: 'status' });
    var up = h('button', { class: 'db-btn pri', type: 'button', text: 'Tải video lên', onclick: function () {
      if (!file.files[0]) return say(msg1, 'Chọn một file video.', 'err');
      if (!own1.checked) return say(msg1, 'Cần xác nhận bạn có quyền sử dụng video này.', 'err');
      var fd = new FormData();
      fd.append('file', file.files[0]); fd.append('title', title.value); fd.append('owned_confirmed', 'true');
      up.disabled = true; say(msg1, 'Đang tải lên...');
      api('/videos/upload', { method: 'POST', body: fd }).then(function () {
        say(msg1, 'Đã thêm vào hàng chờ.', 'ok'); file.value = ''; title.value = ''; st.status = 'new'; reload();
      }).catch(function (e) { say(msg1, e.message, 'err'); })
        .then(function () { up.disabled = false; });
    } });

    var surl = h('input', { class: 'db-in', type: 'url', placeholder: 'https://www.youtube.com/@kenh-cua-ban/shorts' });
    var lim = h('input', { class: 'db-in', type: 'number', min: '1', max: '20', value: '5', style: 'max-width:90px' });
    var msg2 = h('div', { class: 'db-msg', role: 'status' });
    var sync = h('button', { class: 'db-btn', type: 'button', text: 'Lấy tài liệu về máy chủ', onclick: function () {
      if (!surl.value.trim()) return say(msg2, 'Nhập URL kênh hoặc video.', 'err');
      sync.disabled = true; say(msg2, 'Đang tải video (có thể mất vài phút)...');
      post('/media/fetch', { url: surl.value.trim(), limit: +lim.value || 5 })
        .then(function (r) {
          say(msg2, 'Đã tải ' + r.downloaded + ' video mới · bỏ qua ' + r.skipped_known + ' đã có · loại ' + r.rejected + '.', 'ok');
          st.status = 'new'; reload();
        }).catch(function (e) { say(msg2, e.message, 'err'); })
        .then(function () { sync.disabled = false; });
    } });

    return h('div', { class: 'card' },
      h('h3', { text: 'Thêm video vào hàng chờ' }),
      h('label', { class: 'db-lab', text: 'Tải video từ máy lên' }), file,
      h('label', { class: 'db-lab', text: 'Tiêu đề' }), title,
      h('label', { class: 'db-chk' }, own1, h('span', { text: 'Tôi xác nhận video này do tôi quay hoặc được chủ video cho phép đăng.' })),
      h('div', { class: 'db-row' }, up), msg1,
      h('details', { style: 'margin-top:14px' },
        h('summary', { class: 'db-title', text: 'Lấy tài liệu từ kênh của tôi' }),
        h('div', { class: 'db-meta', style: 'margin-top:6px', text: 'Chỉ tải được video của kênh/tài khoản đã khai báo trong OWNED_SOURCES (file .env của backend). Video từ kênh khác sẽ bị từ chối. Video dưới 60 giây, vào thư mục queue/, không tải trùng.' }),
        h('label', { class: 'db-lab', text: 'URL kênh, playlist hoặc video của bạn' }), surl,
        h('div', { class: 'db-row', style: 'margin-top:8px' }, h('label', { class: 'db-meta', text: 'Số video tối đa:' }), lim),
        h('div', { class: 'db-row', style: 'margin-top:8px' }, sync), msg2));
  }

  /* ---------- Hàng chờ ---------- */
  function buildQueue() {
    var seg = h('div', { class: 'db-seg', role: 'group', 'aria-label': 'Lọc theo trạng thái' });
    STATUSES.forEach(function (s) {
      seg.appendChild(h('button', { type: 'button', text: s[1], 'data-s': s[0], 'aria-pressed': String(st.status === s[0]), onclick: function () { st.status = s[0]; reload(); } }));
    });
    el.seg = seg;
    var mode = h('select', { class: 'db-in', style: 'max-width:240px', onchange: function () { st.mode = mode.value; } },
      h('option', { value: 'crop', text: 'Khung 9:16: cắt lấp đầy' }), h('option', { value: 'pad', text: 'Khung 9:16: giữ nguyên + viền đen' }));
    var logo = h('input', { type: 'checkbox', checked: true, onchange: function () { st.logo = logo.checked; } });
    var ov = h('input', { type: 'checkbox', checked: true, onchange: function () { st.overlay = ov.checked; } });
    el.list = h('div', { class: 'db-wrap' });
    el.qMsg = h('div', { class: 'db-msg', role: 'status' });
    return h('div', { class: 'card' },
      h('div', { class: 'db-row', style: 'justify-content:space-between' }, h('h3', { text: 'Hàng chờ' }),
        h('button', { class: 'db-btn', type: 'button', text: 'Làm mới', onclick: function () { reload(); } })),
      seg,
      h('div', { class: 'db-row', style: 'margin-top:10px' }, mode,
        h('label', { class: 'db-chk', style: 'margin:0' }, logo, h('span', { text: 'Chèn logo' })),
        h('label', { class: 'db-chk', style: 'margin:0' }, ov, h('span', { text: 'Chèn text overlay' }))),
      el.qMsg, h('div', { style: 'margin-top:12px' }, el.list));
  }

  function clearUrls() { urls.forEach(function (u) { URL.revokeObjectURL(u); }); urls = []; }

  function reload() {
    if (!el.list) return;
    Array.prototype.forEach.call(el.seg.children, function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-s') === st.status)); });
    if (!configured()) { el.list.replaceChildren(h('div', { class: 'db-empty', text: 'Hãy nhập địa chỉ Backend và API key ở phần "Kết nối Backend".' })); return; }
    el.list.replaceChildren(h('div', { class: 'db-empty', text: 'Đang tải...' }));
    api('/videos?status=' + encodeURIComponent(st.status)).then(function (rows) {
      clearUrls();
      if (!rows.length) { el.list.replaceChildren(h('div', { class: 'db-empty', text: 'Chưa có video nào ở mục này.' })); return; }
      el.list.replaceChildren.apply(el.list, rows.map(buildItem));
    }).catch(function (e) { el.list.replaceChildren(h('div', { class: 'db-empty' })); say(el.qMsg, e.message, 'err'); });
  }

  function buildItem(v) {
    var box = h('div', { class: 'db-vid', text: v.status === 'posted' ? 'Đã đăng; file tạm đã được dọn.' : (v.has_processed ? 'Bấm "Xem trước" để tải video' : 'Chưa xử lý') });
    var ov = h('input', { class: 'db-in', type: 'text', maxlength: '200', value: v.overlay || '', placeholder: 'Text overlay (dưới 10 từ)' });
    var cap = h('textarea', { class: 'db-in', maxlength: '2000', placeholder: 'Caption' });
    cap.value = v.caption || '';
    var warn = h('div', { class: 'db-msg warn', role: 'status' });
    var msg = h('div', { class: 'db-msg', role: 'status' });
    var btns = [];

    function checkLocal() {
      var b = bannedIn(ov.value + ' ' + cap.value);
      say(warn, b.length ? 'Có từ nên tránh (dễ bị Facebook hạn chế): ' + b.join(', ') : '', 'warn');
    }
    ov.addEventListener('input', checkLocal); cap.addEventListener('input', checkLocal); checkLocal();
    if (v.last_error) say(msg, 'Lần đăng trước lỗi: ' + v.last_error, 'err');

    function run(label, fn) {
      btns.forEach(function (b) { b.disabled = true; });
      say(msg, label + '...');
      return Promise.resolve().then(fn)
        .catch(function (e) { say(msg, e.message, 'err'); return 'fail'; })
        .then(function (r) { btns.forEach(function (b) { b.disabled = false; }); return r; });
    }
    function save() { return api('/videos/' + v.id, { method: 'PATCH', body: JSON.stringify({ overlay: ov.value, caption: cap.value }), headers: { 'Content-Type': 'application/json' } }); }
    function button(text, cls, fn) {
      var b = h('button', { class: 'db-btn' + (cls ? ' ' + cls : ''), type: 'button', text: text, onclick: function () { fn(b); } });
      btns.push(b); return b;
    }
    function blobOf() { return api('/videos/' + v.id + '/file?kind=' + (v.has_processed ? 'processed' : 'original'), { blob: true }); }

    var bAi = button('AI viết caption', '', function () {
      run('AI đang viết', function () {
        return api('/videos/' + v.id + '/caption', { method: 'POST' }).then(function (c) {
          ov.value = c.overlay; cap.value = c.caption; checkLocal(); say(msg, 'Đã tạo. Bạn có thể chỉnh sửa trước khi đăng.', 'ok');
        });
      });
    });
    var bProc = button(v.status === 'processed' ? 'Lưu và xử lý lại' : 'Lưu và xử lý 9:16', '', function () {
      run('Đang lưu và xử lý (có thể mất vài chục giây)', function () {
        return save().then(function () {
          return post('/media/process', { video_id: v.id, use_logo: st.logo, mode: st.mode, use_overlay: st.overlay, auto_caption: true });
        }).then(function () { st.status = 'processed'; reload(); });
      });
    });
    var bView = button('Xem trước', '', function () {
      run('Đang tải video', function () {
        return blobOf().then(function (blob) {
          var u = URL.createObjectURL(blob); urls.push(u);
          box.replaceChildren(h('video', { src: u, controls: true, playsinline: true, preload: 'metadata' })); say(msg, '');
        });
      });
    });
    var bDl = button('Tải video về', '', function () {
      run('Đang tải file', function () {
        return blobOf().then(function (blob) {
          var u = URL.createObjectURL(blob);
          var a = h('a', { href: u, download: ((v.title || 'video_' + v.id).replace(/[^\p{L}\p{N}\-. _]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'video_' + v.id) + '.mp4' });
          document.body.appendChild(a); a.click(); a.remove();
          setTimeout(function () { URL.revokeObjectURL(u); }, 4000);
          say(msg, 'Đã tải xuống.', 'ok');
        });
      });
    });
    var bSkip = button('Bỏ qua', 'bad', function () {
      run('Đang cập nhật', function () { return post('/videos/' + v.id + '/skip').then(function () { reload(); }); });
    });

    /* điều khiển đăng: ngay / giờ vàng / hẹn giờ */
    var pm = h('select', { class: 'db-in', style: 'max-width:230px', 'aria-label': 'Cách đăng' },
      h('option', { value: 'now', text: 'Đăng ngay' }),
      h('option', { value: 'golden', text: 'Hẹn giờ vàng tự động' }),
      h('option', { value: 'schedule', text: 'Hẹn giờ cụ thể' }));
    var at = h('input', { class: 'db-in', type: 'datetime-local', style: 'max-width:230px;display:none', 'aria-label': 'Thời điểm đăng' });
    pm.addEventListener('change', function () { at.style.display = pm.value === 'schedule' ? '' : 'none'; bPost.textContent = pm.value === 'now' ? 'Đăng lên Fanpage' : 'Hẹn giờ đăng'; });
    var bPost = button('Đăng lên Fanpage', 'pri', function () {
      var mode = pm.value;
      if (mode === 'now' && !window.confirm('Đăng video này lên Fanpage ngay bây giờ?')) return;
      if (mode === 'schedule' && !at.value) return say(msg, 'Chọn thời điểm đăng.', 'err');
      run(mode === 'now' ? 'Đang đăng lên Facebook' : 'Đang hẹn giờ', function () {
        return save().then(function () { return post('/facebook/publish', { video_id: v.id, mode: mode, at: mode === 'schedule' ? at.value : null }); })
          .then(function (r) {
            if (mode === 'now') { st.status = 'posted'; reload(); say(el.qMsg, 'Đã đăng. Mã video: ' + r.fb_video_id + '. File tạm đã được dọn.', 'ok'); }
            else { st.status = 'scheduled'; reload(); say(el.qMsg, 'Đã hẹn giờ đăng lúc ' + fmtTime(r.scheduled_at) + (r.golden_from_data || mode === 'schedule' ? '' : ' (giờ vàng mặc định, hãy chạy "Phân tích công thức" để có giờ vàng từ dữ liệu của Page)') + '.', 'ok'); }
          });
      });
    });
    var bCancel = button('Hủy hẹn giờ', 'bad', function () {
      run('Đang hủy', function () { return post('/facebook/cancel', { video_id: v.id }).then(function () { st.status = 'processed'; reload(); }); });
    });
    var bNow = button('Đăng ngay', 'pri', function () {
      if (!window.confirm('Hủy lịch và đăng ngay bây giờ?')) return;
      run('Đang đăng lên Facebook', function () {
        return post('/facebook/publish', { video_id: v.id, mode: 'now' }).then(function (r) {
          st.status = 'posted'; reload(); say(el.qMsg, 'Đã đăng. Mã video: ' + r.fb_video_id + '. File tạm đã được dọn.', 'ok');
        });
      });
    });

    var actions = [], publishRow = null;
    if (v.status === 'new') actions = [bAi, bProc, bSkip];
    else if (v.status === 'processed') { actions = [bAi, bProc, bView, bDl, bSkip]; publishRow = h('div', {}, h('div', { class: 'db-row', style: 'margin-top:10px' }, pm, at, bPost), h('div', { class: 'db-meta', style: 'margin-top:4px', text: 'Giờ hẹn tính theo múi giờ của Page (TZ_NAME trong .env của backend).' })); }
    else if (v.status === 'scheduled') actions = [bView, bNow, bCancel];
    if (v.status !== 'new' && v.status !== 'processed') { ov.readOnly = true; cap.readOnly = true; }

    var origin = /^https?:\/\//i.test(v.origin_url || '') ? h('a', { href: v.origin_url, target: '_blank', rel: 'noopener noreferrer', text: 'Nguồn' }) : null;

    return h('div', { class: 'db-item card', style: 'margin-bottom:0' },
      h('div', {}, box),
      h('div', {},
        h('div', { class: 'db-title', text: v.title || '(không có tiêu đề)' }),
        h('div', { class: 'db-meta' }, '#' + v.id + ' · ' + (v.created_at || ''), v.duration ? ' · ' + Math.round(v.duration) + ' giây' : '',
          origin ? ' · ' : '', origin, v.fb_video_id ? ' · Mã FB: ' + v.fb_video_id : '',
          v.scheduled_at ? ' · hẹn giờ: ' + fmtTime(v.scheduled_at) : ''),
        h('label', { class: 'db-lab', text: 'Text overlay' }), ov,
        h('label', { class: 'db-lab', text: 'Caption' }), cap, warn,
        h('div', { class: 'db-row', style: 'margin-top:10px' }, actions), publishRow, msg));
  }

  /* ---------- Hiệu suất ---------- */
  function buildPerf() {
    var msg = h('div', { class: 'db-msg', role: 'status' });
    var tableBox = h('div', { class: 'db-scroll', style: 'margin-top:10px' });
    var rules = h('div', {});
    el.perfTable = tableBox; el.perfRules = rules; el.perfMsg = msg;

    var bRefresh = h('button', { class: 'db-btn', type: 'button', text: 'Cập nhật chỉ số', onclick: function () {
      bRefresh.disabled = true; say(msg, 'Đang lấy chỉ số từ Facebook...');
      post('/insights/refresh').then(function (r) {
        var un = Object.keys(r.unavailable_metrics || {});
        say(msg, 'Đã cập nhật ' + r.updated + ' bài.' + (un.length ? ' Chỉ số không khả dụng: ' + un.join(', ') + '. Hãy đối chiếu tên chỉ số trong tài liệu Meta và sửa METRIC_* trong .env.' : ''), un.length ? 'warn' : 'ok');
        loadPerf();
      }).catch(function (e) { say(msg, e.message, 'err'); })
        .then(function () { bRefresh.disabled = false; });
    } });
    var bAnalyze = h('button', { class: 'db-btn pri', type: 'button', text: 'Phân tích công thức lên xu hướng', onclick: function () {
      bAnalyze.disabled = true; say(msg, 'Đang lấy chỉ số và nhờ AI phân tích...');
      post('/insights/analyze', { refresh: true }).then(function (r) {
        say(msg, 'Đã tạo winning_rules.txt từ ' + r.meta.sample + ' bài. ' + (r.caveat || '') + ' Các caption mới sẽ tự dùng quy tắc này.', 'ok');
        loadPerf();
      }).catch(function (e) { say(msg, e.message, 'err'); })
        .then(function () { bAnalyze.disabled = false; });
    } });
    return h('div', { class: 'card' },
      h('h3', { text: 'Hiệu suất 30 ngày' }),
      h('div', { class: 'db-meta', text: 'Chỉ số lấy từ Facebook Insights cho các Reels đã đăng. Chỉ số có thể trễ vài giờ.' }),
      h('div', { class: 'db-row', style: 'margin-top:10px' }, bRefresh, bAnalyze), msg, tableBox, rules);
  }

  function loadPerf() {
    if (!el.perfTable || !configured()) return;
    api('/insights/metrics?days=30').then(function (rows) {
      if (!rows.length) { el.perfTable.replaceChildren(h('div', { class: 'db-empty', text: 'Chưa có số liệu. Bấm "Cập nhật chỉ số" sau khi đã đăng Reels.' })); }
      else {
        var cols = [['Đăng lúc', 'posted_local'], ['Dài (s)', 'length_sec'], ['Reach', 'reach'], ['Views', 'views'],
          ['Xem TB (s)', 'avg_watch_s'], ['Giữ chân', 'retention_pct'], ['Bình luận', 'comments'], ['Chia sẻ', 'shares']];
        el.perfTable.replaceChildren(h('table', { class: 'db-table' },
          h('thead', {}, h('tr', {}, cols.map(function (c) { return h('th', { text: c[0] }); }))),
          h('tbody', {}, rows.map(function (r) {
            return h('tr', { title: r.caption }, cols.map(function (c) {
              var v = r[c[1]];
              return h('td', { text: c[1] === 'posted_local' ? r.weekday + ' ' + v : c[1] === 'retention_pct' ? (v == null ? '—' : v + '%') : num(v, c[1] === 'avg_watch_s' || c[1] === 'length_sec' ? 1 : 0) });
            }));
          }))));
      }
      return api('/insights/rules');
    }).then(function (r) {
      if (!r) return;
      el.perfRules.replaceChildren(r.rules_text ? h('div', {}, h('div', { class: 'db-lab', text: 'winning_rules.txt (đang áp dụng cho caption mới)' }),
        h('div', { class: 'db-rules', text: r.rules_text }),
        r.meta && r.meta.golden_hours && r.meta.golden_hours.length ? h('div', { class: 'db-meta', style: 'margin-top:6px', text: 'Giờ vàng: ' + r.meta.golden_hours.join(', ') }) : null) : h('div', {}));
    }).catch(function (e) { say(el.perfMsg, e.message, 'err'); });
  }

  /* ---------- Gắn vào KH ---------- */
  function build() {
    injectCss();
    return h('div', { class: 'db-wrap', id: 'dangbai-root' },
      h('div', { class: 'card' },
        h('h2', { text: 'Đăng bài Fanpage' }),
        h('div', { class: 'db-meta', text: 'Nghiên cứu xu hướng, xử lý video của bạn, nhờ AI viết text overlay và caption kiểu sen – boss, rồi đăng hoặc hẹn giờ lên Fanpage.' })),
      buildConfig(), buildTrends(), buildAdd(), buildQueue(), buildPerf());
  }

  window.DangBai = {
    mount: function (container) {
      if (!root) root = build();
      container.replaceChildren(root);
      if (!mounted) {
        mounted = true;
        if (configured()) api('/health').then(function (r) { st.tz = r.timezone; reload(); }).catch(function () {});
        reload(); loadPerf();
      }
    }
  };
})();
