/* Hồ sơ nhân viên › Tổng quan năng lực › "Nhận định đa chiều". Bản "nhìn một lượt là hiểu".
   Nguyên tắc: con số và hình nhỏ trước, câu chữ chỉ hiện khi người xem bấm vào.
   Bố cục: kết luận 1 dòng → 8 ô tín hiệu (7 góc nhìn + độ đủ dữ liệu; bấm ô để đọc chi tiết) → biểu đồ từng mảng kiến thức
   → 3 việc nên làm → (gập) nguyên nhân, buổi 1-1.
   Dữ liệu và cách chẩn đoán giữ nguyên (api/_lib/person360.js, gồm r.facts); file này chỉ lo HIỂN THỊ.
   Dùng hàm có sẵn của trang: esc(), vn(), p3Industry(), p3AiHtml(). Lỗi ở đây thì trang tự quay về giao diện cũ. */
(function () {
  'use strict';
  var LV = {
    good: { c: '#16794A', bg: '#DDF3E8', bar: '#22A35E', t: 'Điểm sáng' }, ok: { c: '#0B3F94', bg: '#E8F0FB', bar: '#7FA7DD', t: 'Ổn' },
    watch: { c: '#9A5B00', bg: '#FFF1D6', bar: '#E0A030', t: 'Cần chú ý' }, risk: { c: '#C0332B', bg: '#FDE8E7', bar: '#E2574C', t: 'Rủi ro' },
    na: { c: '#5B6B86', bg: '#EEF2F7', bar: '#CBD5E4', t: 'Thiếu dữ liệu' }
  };
  var OVERALL = { risk: 'Cần hành động', watch: 'Cần theo dõi', ok: 'Ổn định', good: 'Điểm sáng', na: 'Chưa đủ dữ liệu' };
  var KIND = { personal: ['Lỗ hổng riêng', '#C0332B', '#FDE8E7', '#E2574C'], shared: ['Yếu cả nhóm', '#9A5B00', '#FFF1D6', '#E0A030'], edge: ['Nổi trội', '#16794A', '#DDF3E8', '#22A35E'], par: ['Ngang ĐN', '#0B3F94', '#E8F0FB', '#7FA7DD'], unknown: ['Chưa có mốc', '#5B6B86', '#EEF2F7', '#B8C4D6'] };
  var SHORT = { position: 'Tương quan năng lực', areas: 'Bản đồ năng lực', trend: 'Biến động điểm', behavior: 'Toàn vẹn bài kiểm tra', sales: 'Kinh doanh', team: 'Tương quan đội nhóm', engage: 'Chủ động học' };
  var CAP_OK = 80, SALE_OK = 100, DROP = 5;   // ngưỡng ĐỀ XUẤT của ma trận năng lực – kinh doanh, và mức giảm điểm cần chú ý
  var ORDER = ['position', 'areas', 'trend', 'behavior', 'sales', 'team', 'engage'];
  var ICON = {
    position: '<path d="M3 21h18M7 21V10M12 21V4M17 21v-7"/>', areas: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>', trend: '<path d="M3 17l6-6 4 4 7-8"/><path d="M14 7h6v6"/>',
    behavior: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', sales: '<path d="M6 6h15l-1.5 9h-12z"/><circle cx="9" cy="20" r="1"/><circle cx="18" cy="20" r="1"/><path d="M6 6L5 3H2"/>',
    team: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M21.5 20c0-2.6-1.6-4.6-4-5.5"/>',
    engage: '<path d="M12 3c0 3-4 5-4 9a4 4 0 0 0 8 0c0-2-1-3-1-5 2 1 4 3 4 6a7 7 0 0 1-14 0c0-6 7-7 7-10z"/>', cover: '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.7 2.7L16 9.5"/>'
  };
  var WEAK = 65;   // mốc "yếu" của máy chủ (api/_lib/person360.js)

  function e(s) { return typeof esc === 'function' ? esc(s) : String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function ea(s) { return e(s).replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }   // giá trị THUỘC TÍNH (esc của trang không escape dấu nháy)
  function n1(x) { return typeof vn === 'function' ? vn(x) : String(Math.round(x * 10) / 10).replace('.', ','); }
  function lv(k) { return LV[k] || LV.na; }
  function ico(name, size) { return '<svg viewBox="0 0 24 24" width="' + (size || 18) + '" height="' + (size || 18) + '" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICON[name] || ICON.position) + '</svg>'; }
  function lens(r, id) { return (r.lenses || []).filter(function (l) { return l.id === id; })[0] || null; }
  function pct(x) { return Math.max(0, Math.min(100, x)); }
  function num(x) { return x != null && isFinite(x); }
  function short(t, n) {
    t = String(t || '').replace(/\s+/g, ' ').trim(); if (t.length <= n) return t;
    var cut = t.slice(0, n), k = cut.lastIndexOf('. '); if (k > n * 0.5) return cut.slice(0, k + 1);
    return cut.replace(/\s+\S*$/, '').replace(/[\s,;:(\-–]+$/, '') + '…';
  }
  function overall(ls) {
    var rank = { good: 0, ok: 1, watch: 2, risk: 3 }, n = { good: 0, ok: 0, watch: 0, risk: 0, na: 0 }, w = null;
    ls.forEach(function (l) { if (l.level === 'na' || rank[l.level] == null) { n.na++; return; } n[l.level]++; if (!w || rank[l.level] > rank[w]) w = l.level; });
    return { level: w || 'na', n: n };
  }

  function cssOnce() {
    if (document.getElementById('p5css')) return;
    var st = document.createElement('style'); st.id = 'p5css';
    st.textContent =
      '.p5-h{display:flex;align-items:baseline;gap:8px;margin:20px 0 8px}.p5-h b{font-size:14px;color:#0B2A5B}.p5-h small{font-size:12px;color:#5B6B86}' +
      '.p5-vd{display:flex;align-items:center;gap:10px 14px;flex-wrap:wrap;border:1px solid #D6E4FA;border-left:6px solid var(--c,#7FA7DD);border-radius:14px;padding:12px 16px;background:linear-gradient(135deg,#F7FAFF,#fff)}' +
      '.p5-pill{display:inline-flex;align-items:center;gap:6px;padding:4px 12px;border-radius:99px;font-size:12.5px;font-weight:800;background:var(--b,#EEF2F7);color:var(--t,#5B6B86);white-space:nowrap}.p5-pill i{width:8px;height:8px;border-radius:50%;background:var(--c,#7FA7DD)}' +
      '.p5-cnt{display:inline-flex;gap:4px}.p5-cnt span{min-width:22px;height:22px;padding:0 6px;border-radius:99px;display:inline-grid;place-items:center;font-size:12px;font-weight:800;color:#fff;background:var(--c)}' +
      '.p5-ti{flex:1 1 260px;font-size:16px;line-height:1.35;color:#0B2A5B;font-weight:800}' +
      '.p5-cf{display:inline-flex;align-items:center;gap:6px;font-size:12px;color:#5B6B86;white-space:nowrap}.p5-cm{display:inline-flex;gap:3px}.p5-cm i{width:16px;height:6px;border-radius:3px;background:#D5DEEB}.p5-cm i.on{background:#0A63C4}' +
      '.p5-lp{margin-top:6px;font-size:13px;color:#5B6B86}.p5-lp summary{cursor:pointer;font-weight:700;color:#0A63C4;display:inline}.p5-lp p{margin:6px 0 0;line-height:1.55;color:#22324F}' +
      '.p5-g{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}' +
      '.p5-t{display:flex;flex-direction:column;gap:6px;text-align:left;border:1px solid #E1E8F2;border-top:4px solid var(--c,#CBD5E4);border-radius:14px;padding:11px 12px;background:#fff;font:inherit;color:#22324F;cursor:pointer;min-height:132px}' +
      '.p5-t:hover{background:#F8FBFF}.p5-t[aria-pressed="true"]{box-shadow:0 0 0 2px var(--c,#0A63C4);background:#F8FBFF}.p5-t.na{background:#FAFBFD;border-top-color:#DDE4EF}.p5-t.na .v,.p5-t.na .nm{color:#8A97AE}' +
      '.p5-t .hd{display:flex;align-items:center;gap:8px}.p5-t .ic{flex:none;width:26px;height:26px;border-radius:8px;display:grid;place-items:center;background:var(--bg,#EEF2F7);color:var(--t,#5B6B86)}.p5-t .nm{flex:1;font-size:12.5px;font-weight:800;color:#0B2A5B;line-height:1.25}' +
      '.p5-t .st{width:10px;height:10px;border-radius:50%;background:var(--c,#CBD5E4)}' +
      '.p5-t .v{font-size:24px;font-weight:800;color:#0B2A5B;line-height:1.1;letter-spacing:-.01em}.p5-t .v small{font-size:12px;font-weight:700;color:#5B6B86;margin-left:3px;letter-spacing:0}' +
      '.p5-t .cap{margin-top:auto;font-size:11.5px;color:#5B6B86;line-height:1.35}.p5-t .cap b{color:#0B2A5B}' +
      '.p5-m{position:relative;height:8px;border-radius:4px;background:#EEF2F8;margin:2px 0}.p5-m .f{position:absolute;left:0;top:0;bottom:0;border-radius:4px}.p5-m .k{position:absolute;top:-4px;bottom:-4px;border-left:2px solid #0B2A5B}' +
      '.p5-mb{display:flex;flex-direction:column;gap:5px}.p5-mb div{display:grid;grid-template-columns:minmax(0,1fr) 54px 30px;gap:6px;align-items:center;font-size:11px;color:#33425E}.p5-mb span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.p5-mb b{text-align:right;color:#0B2A5B}.p5-mb .p5-m{height:6px;margin:0}' +
      '.p5-fl{display:flex;gap:4px;flex-wrap:wrap}.p5-fl span{padding:2px 8px;border-radius:99px;font-size:11px;font-weight:700;background:var(--bg);color:var(--t)}' +
      '.p5-dots{display:flex;gap:5px;flex-wrap:wrap}.p5-dots i{width:14px;height:14px;border-radius:50%;background:var(--c)}' +
      '.p5-pc{display:inline-block;padding:1px 8px;border-radius:99px;background:#EEF2F7;color:#33425E;font-size:11px;font-weight:700}' +
      '.p5-dp{margin-top:10px;border:1px solid #D6E4FA;border-radius:14px;padding:12px 16px;background:#F7FAFF}.p5-dp .th{display:flex;align-items:center;gap:8px;font-size:14px;font-weight:800;color:#0B2A5B}.p5-dp p{margin:6px 0 0;font-size:13.5px;line-height:1.6;color:#22324F}.p5-dp ul{margin:6px 0 0;padding-left:18px;font-size:12.5px;color:#33425E;line-height:1.55}' +
      '.p3-lv.p5l{font-size:11px}' +
      '.p5-ar{border:1px solid #E1E8F2;border-radius:14px;padding:8px 14px;background:#fff}.p5-ar .r{display:grid;grid-template-columns:minmax(120px,220px) 1fr 120px;gap:10px;align-items:center;padding:8px 0;border-top:1px dashed #E1E8F2}.p5-ar .r:first-child{border-top:0}' +
      '.p5-ar .nm{font-size:13px;font-weight:700;color:#0B2A5B;line-height:1.3}.p5-ar .kd{display:inline-block;margin-left:6px;padding:0 8px;border-radius:99px;font-size:10.5px;font-weight:800;background:var(--bg);color:var(--t);vertical-align:middle}' +
      '.p5-tr{position:relative;height:14px;border-radius:7px;background:#EEF2F8}.p5-tr .zone{position:absolute;left:0;top:0;bottom:0;width:' + WEAK + '%;border-radius:7px 0 0 7px;background:repeating-linear-gradient(135deg,#FBEAE8,#FBEAE8 4px,#FDF3F2 4px,#FDF3F2 8px)}.p5-tr .me{position:absolute;left:0;top:2px;bottom:2px;border-radius:5px;background:var(--c)}.p5-tr .pe{position:absolute;top:-4px;bottom:-4px;border-left:3px solid #0B2A5B}' +
      '.p5-ar .nv{text-align:right;font-size:12px;color:#5B6B86}.p5-ar .nv b{font-size:16px;color:#0B2A5B;margin-right:4px}.p5-lg{display:flex;gap:14px;flex-wrap:wrap;font-size:11.5px;color:#5B6B86;margin:0 0 4px}.p5-lg span{display:inline-flex;align-items:center;gap:6px}.p5-lg i{display:inline-block;width:14px;height:8px;border-radius:3px}.p5-lg i.pk{width:0;height:12px;border-left:3px solid #0B2A5B;border-radius:0}' +
      '.p5-a{position:relative;display:grid;grid-template-columns:28px 1fr;gap:4px 10px;border:1px solid #E1E8F2;border-radius:14px;padding:10px 14px;background:#fff;margin-bottom:8px}.p5-a .no{grid-row:1 / span 2;width:28px;height:28px;border-radius:50%;background:#0A63C4;color:#fff;display:grid;place-items:center;font-size:13px;font-weight:800}' +
      '.p5-a .tt{font-size:13.5px;line-height:1.45;color:#0F2549;font-weight:600}.p5-a .tg{display:flex;gap:6px;flex-wrap:wrap;align-items:center}.p5-tag{display:inline-flex;align-items:center;gap:5px;padding:1px 9px;border-radius:99px;font-size:11.5px;font-weight:700;background:#EEF2F7;color:#33425E}' +
      '.p5-gl{display:inline-flex;align-items:center;gap:8px;font-size:11.5px;color:#33425E}.p5-gl b{color:#0B2A5B}.p5-gt{position:relative;width:90px;height:8px;border-radius:4px;background:#EEF2F8}.p5-gt .cur{position:absolute;left:0;top:0;bottom:0;border-radius:4px;background:#E2574C}.p5-gt .tg{position:absolute;top:-3px;bottom:-3px;border-left:3px solid #16794A}' +
      '.p5-ok{display:flex;align-items:center;gap:8px;padding:10px 14px;border-radius:12px;background:#E3F5EA;color:#16794A;font-weight:700;font-size:13.5px}' +
      '.p5-fold{margin-top:10px;border:1px solid #E1E8F2;border-radius:12px;background:#fff}.p5-fold>summary{cursor:pointer;padding:10px 14px;font-size:13.5px;font-weight:800;color:#0B2A5B;display:flex;align-items:center;gap:8px}.p5-fold .in{padding:0 14px 12px}' +
      '.p5-ct{display:inline-grid;place-items:center;min-width:22px;height:22px;padding:0 6px;border-radius:99px;background:#E8F0FB;color:#0B3F94;font-size:12px;font-weight:800}' +
      '.p5-hy{border-top:1px dashed #E1E8F2;padding:8px 0}.p5-hy:first-child{border-top:0}.p5-hy .top{display:flex;gap:8px;align-items:flex-start;font-size:13px;font-weight:700;color:#0B2A5B;line-height:1.4}.p5-mt{display:flex;height:7px;border-radius:4px;overflow:hidden;background:#EEF2F8;margin:6px 0 2px}.p5-mt .f{background:#22A35E}.p5-mt .a{background:#E2574C}.p5-hy small{font-size:11.5px;color:#5B6B86}' +
      '.p5-q{display:flex;gap:8px;align-items:flex-start;margin:6px 0;font-size:13px;color:#1B2F52;line-height:1.5}.p5-q i{flex:none;width:20px;height:20px;border-radius:50%;background:#0A63C4;color:#fff;display:grid;place-items:center;font-style:normal;font-size:11px;font-weight:800;margin-top:2px}.p5-ct2{border-left:3px solid #E0A030;background:#FFF9EE;border-radius:0 10px 10px 0;padding:6px 10px;font-size:12.5px;color:#5A3E00;margin:6px 0}' +
      '.p5-cv{margin-top:6px;font-size:12px;color:#7C8AA5}' +
      '.p5-ks{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}.p5-k{border:1px solid #E3EBF2;border-radius:12px;padding:14px;background:#fff;box-shadow:0 2px 7px #143a6510;display:flex;flex-direction:column;gap:4px}.p5-k small{font-size:11.5px;font-weight:800;color:#566F82}.p5-k b{font-size:28px;line-height:1.25}.p5-k span{font-size:11.5px;color:#6E8191}' +
      '.p5-sm{border:1px solid #E3EBF2;border-left:4px solid var(--c);border-radius:12px;padding:14px 18px;margin:12px 0}.p5-sm h3{margin:8px 0 2px;font-size:17px;color:#102B45}.p5-sm p{margin:0;font-size:13.5px;color:#536C7E}' +
      '.p5-2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-bottom:12px}.p5-c{border:1px solid #E3EBF2;border-radius:12px;padding:16px;background:#fff;box-shadow:0 2px 7px #143a6510;min-width:0}.p5-c h3{margin:0;font-size:16px;color:#102B45}.p5-c>small{display:block;font-size:12px;color:#687D90;margin-bottom:12px}.p5-c>p{font-size:13px;color:#395976;margin:12px 0 0}' +
      '.p5-kn{margin:12px 0}.p5-kn>div:first-child{display:flex;justify-content:space-between;gap:8px;font-size:13px;margin-bottom:6px}.p5-kn em{font-style:normal;font-size:11.5px;color:#8A97AE}.p5-bar{height:8px;border-radius:8px;background:#EFF3F7;position:relative}.p5-bar i{display:block;height:100%;border-radius:8px}.p5-bar u{position:absolute;top:-3px;bottom:-3px;border-left:2px solid #294C68}' +
      '.p5-mx{position:relative;display:grid;grid-template-columns:1fr 1fr;grid-template-rows:100px 100px;border-radius:8px;overflow:hidden;border:1px solid #D8E3EB}.p5-mx>div{padding:10px 12px;font-size:12px}.p5-mx>div:nth-child(n+3){display:flex;flex-direction:column;justify-content:flex-end}.p5-mx>div span{display:block;font-size:11px;opacity:.85}.p5-mx>i{position:absolute;width:16px;height:16px;margin:0 0 -8px -8px;background:#096BC6;border:3px solid #fff;border-radius:50%;box-shadow:0 0 0 5px #096bc633}' +
      '.p5-dg{display:grid;grid-template-columns:26px 1fr;gap:10px;padding:10px 0;border-top:1px solid #E3EBF2}.p5-dg>i{width:24px;height:24px;display:grid;place-items:center;border-radius:6px;background:#E7F1FA;color:#1B67A9;font-style:normal;font-size:12px;font-weight:800}.p5-dg b{font-size:13.5px}.p5-dg p{margin:2px 0 0;font-size:13px;color:#637987}' +
      '@media(max-width:900px){.p5-ks{grid-template-columns:repeat(2,minmax(0,1fr))}.p5-2{grid-template-columns:1fr}}@media(max-width:420px){.p5-k b{font-size:23px}}' +
      '.p5-note{margin-top:12px;font-size:12px;color:#7C8AA5}' +
      '@media(max-width:900px){.p5-g{grid-template-columns:repeat(2,minmax(0,1fr))}.p5-ar .r{grid-template-columns:1fr}.p5-ar .nv{text-align:left}}@media(max-width:420px){.p5-g{grid-template-columns:1fr}}';
    document.head.appendChild(st);
  }

  // ---------- hình nhỏ ----------
  function meter(me, peer, color, max, aria) {
    max = max || 100; var w = pct(me / max * 100);
    return '<div class="p5-m" role="img" aria-label="' + ea(aria || '') + '"><i class="f" style="width:' + w + '%;background:' + color + '"></i>' + (num(peer) ? '<i class="k" style="left:' + pct(peer / max * 100) + '%"></i>' : '') + '</div>';
  }
  function spark(vals, color) {
    var W = 120, H = 34;
    if (!vals || vals.length < 2) return '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" height="34" aria-hidden="true"><line x1="4" y1="17" x2="' + (W - 4) + '" y2="17" stroke="#CBD5E4" stroke-width="2" stroke-dasharray="3 4"/><circle cx="' + (W - 8) + '" cy="17" r="4" fill="#CBD5E4"/></svg>';
    var mn = Math.min.apply(null, vals), mx = Math.max.apply(null, vals), rg = Math.max(1, mx - mn);
    var pts = vals.map(function (y, i) { return [4 + i * (W - 8) / (vals.length - 1), H - 5 - (y - mn) / rg * (H - 10)]; });
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" height="34" role="img" aria-label="Điểm qua ' + vals.length + ' kỳ"><polyline points="' + pts.map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' ') + '" fill="none" stroke="' + color + '" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/><circle cx="' + pts[pts.length - 1][0].toFixed(1) + '" cy="' + pts[pts.length - 1][1].toFixed(1) + '" r="4" fill="' + color + '"/></svg>';
  }
  function delta(d) { return (d > 0 ? '▲ +' : d < 0 ? '▼ −' : '') + n1(Math.abs(d)); }

  // ---------- 8 ô tín hiệu ----------
  function tile(r, id, l, F) {
    var x = lv(l ? l.level : 'na'), na = !l || l.level === 'na', v = '—', viz = '', cap = '';
    if (id === 'position') {
      var pf = F.position || {}, me = num(pf.index) ? pf.index : (l && l.bar ? l.bar.me : null), pe = num(pf.refMean) ? pf.refMean : (l && l.bar ? l.bar.peer : null);
      if (num(me)) { v = n1(me) + '<small>%</small>'; viz = meter(me, pe, x.bar, 100, 'Người này ' + n1(me) + ' phần trăm' + (num(pe) ? ', đồng nghiệp ' + n1(pe) + ' phần trăm' : ''));
        cap = (num(pe) ? 'ĐN <b>' + n1(pe) + '%</b>' + (pf.refN ? ' · ' + pf.refN + ' người' : '') : 'Chưa có mốc') + (num(pf.pctile) ? '<br><span class="p5-pc">Hơn ' + pf.pctile + '% ĐN</span>' : ''); }
    } else if (id === 'areas') {
      var A = (l && l.areas) || F.areas || [];
      if (A.length) { var wk = A.filter(function (a) { return a.pct < WEAK; }).length;
        v = wk + '<small>/ ' + A.length + ' mảng yếu</small>';
        viz = '<div class="p5-mb">' + A.slice().sort(function (a, b) { return a.pct - b.pct; }).slice(0, 5).map(function (a) { var k = KIND[a.kind] || KIND.unknown; return '<div><span title="' + ea(a.name) + '">' + e(a.name) + '</span>' + meter(a.pct, null, k[3], 100, a.name + ' ' + n1(a.pct) + ' phần trăm') + '<b>' + n1(a.pct) + '</b></div>'; }).join('') + '</div>'; }
    } else if (id === 'trend') {
      var T = F.trend || {}, ser = (T.series || []).map(function (s) { return s.best; }).filter(num);
      if (!ser.length && l && l.spark) ser = l.spark;
      if (ser.length >= 2) { var d = ser[ser.length - 1] - ser[ser.length - 2]; v = delta(d) + '<small>điểm</small>'; viz = spark(ser, x.bar); var all = ser[ser.length - 1] - ser[0]; cap = 'so với kỳ trước<br>Cả ' + ser.length + ' kỳ: <b>' + (delta(all) || '0') + ' điểm</b>'; }
      else { viz = spark(null); cap = 'Mới có ' + (T.periods || ser.length || 0) + ' kỳ, cần ≥ 2'; }
    } else if (id === 'behavior') {
      var fl = F.behavior || [];
      if (l && l.level !== 'na') { v = fl.length ? fl.length + '<small>cảnh báo</small>' : '0<small>cảnh báo</small>';
        viz = fl.length ? '<div class="p5-fl">' + fl.slice(0, 3).map(function (f) { var c = f.level === 'bad' ? LV.risk : LV.watch; return '<span style="--bg:' + c.bg + ';--t:' + c.c + '" title="' + ea(f.title) + '">' + e(short(f.title, 22)) + '</span>'; }).join('') + '</div>' : '<div class="p5-fl"><span style="--bg:#DDF3E8;--t:#16794A">Chưa phát hiện bất thường</span></div>'; cap = 'Không đồng nghĩa chắc chắn trung thực'; }
    } else if (id === 'sales') {
      var S = F.sales;
      if (S && num(S.avg3)) { v = n1(S.avg3) + '<small>% chỉ tiêu</small>'; viz = meter(S.avg3, 100, S.avg3 >= 100 ? '#22A35E' : S.avg3 >= 85 ? '#E0A030' : '#E2574C', 130, 'Bán ' + n1(S.avg3) + ' phần trăm chỉ tiêu'); cap = (num(S.latest) ? 'Tháng gần nhất <b>' + n1(S.latest) + '%</b>' : '') + (S.months ? ' · TB ' + S.months + ' tháng' : ''); }
      else cap = 'Chưa có số bán';
    } else if (id === 'team') {
      var Tm = F.team, pi = F.position && F.position.index;
      if (Tm && num(Tm.teamMean) && l && l.level !== 'na') { var dd = num(pi) ? pi - Tm.teamMean : null; v = (dd == null ? n1(Tm.teamMean) + '<small>% đội</small>' : delta(dd) + '<small>điểm so với đội</small>');
        viz = '<div class="p5-m" role="img" aria-label="Đội ' + n1(Tm.teamMean) + ', toàn hệ thống ' + n1(Tm.overallMean) + '"><i class="f" style="width:' + pct(Tm.teamMean) + '%;background:' + x.bar + '"></i><i class="k" style="left:' + pct(Tm.overallMean) + '%"></i></div>'; cap = 'Đội <b>' + n1(Tm.teamMean) + '%</b> · chung ' + n1(Tm.overallMean) + '% · ' + Tm.n + ' người'; }
      else cap = 'Đội dưới 3 người';
    } else if (id === 'engage') {
      var E = F.engagement;
      if (E && num(E.kai90)) { v = E.kai90 + '<small>lượt hỏi KAI / 90 ngày</small>'; var mxk = Math.max(E.kai90, E.kaiPeerMedian || 0, 10) * 1.15; viz = meter(E.kai90, E.kaiPeerMedian, x.bar, mxk, 'Hỏi KAI ' + E.kai90 + ' lần, đồng nghiệp trung vị ' + (E.kaiPeerMedian || 0));
        cap = 'ĐN trung vị <b>' + (E.kaiPeerMedian || 0) + '</b> · ' + (E.programs || 0) + ' chương trình' + (E.kai90 ? '' : '<br>Chưa đủ căn cứ đánh giá'); }
    } else { cap = l ? e(short(l.insight, 50)) : ''; }
    return '<button type="button" class="p5-t' + (na ? ' na' : '') + '" data-p5="' + ea(id) + '" aria-pressed="false" style="--c:' + x.bar + ';--bg:' + x.bg + ';--t:' + x.c + '" title="Bấm để xem chi tiết: ' + ea(SHORT[id] || id) + '">' +
      '<span class="hd"><span class="ic">' + ico(id, 15) + '</span><span class="nm">' + e(SHORT[id] || (l && l.name) || id) + '</span><span class="st" title="' + ea(x.t) + '"></span></span><span class="v">' + v + '</span>' + viz + '<span class="cap">' + cap + '</span></button>';
  }
  function coverLine(ls) {
    var used = ls.filter(function (l) { return l.level !== 'na'; }).length, miss = ls.filter(function (l) { return l.level === 'na'; }).map(function (l) { return (SHORT[l.id] || l.name).toLowerCase(); });
    return '<div class="p5-cv">Độ đủ dữ liệu: ' + used + '/' + ls.length + ' góc nhìn' + (miss.length ? ' · Thiếu: ' + e(miss.join(', ')) : '') + '</div>';
  }
  function detail(l) {
    var x = lv(l.level);
    return '<div class="p5-d" id="p5d-' + ea(l.id) + '" hidden><div class="th"><span style="color:' + x.c + '">' + ico(l.id, 17) + '</span>' + e(l.name) + ' <span class="p3-lv p5l ' + ea(l.level) + '">' + x.t + '</span></div><p>' + e(l.insight || '') + '</p>' +
      ((l.evidence || []).length ? '<ul>' + l.evidence.map(function (t) { return '<li>' + e(t) + '</li>'; }).join('') + '</ul>' : '') + '</div>';
  }
  function board(r) {
    var ls = ORDER.map(function (id) { return lens(r, id); }).filter(Boolean).concat((r.lenses || []).filter(function (l) { return ORDER.indexOf(l.id) < 0; })), F = r.facts || {};
    var rank = { risk: 3, watch: 2, ok: 1, good: 0, na: -1 }, def = ls.slice().sort(function (a, b) { return (rank[b.level] == null ? -1 : rank[b.level]) - (rank[a.level] == null ? -1 : rank[a.level]); })[0];
    return '<div class="p5-g" data-def="' + ea(def ? def.id : '') + '">' + ls.map(function (l) { return tile(r, l.id, l, F); }).join('') + '</div>' + coverLine(ls) + '<div class="p5-dp" id="p5dp">' + ls.map(detail).join('') + '</div>';
  }

  // ---------- việc nên làm (3 việc) ----------
  function owner(w) {
    w = String(w || ''); var c = /Đào tạo/i.test(w) ? ['#EFE9F8', '#6B4BA6'] : /Quản lí/i.test(w) ? ['#E4EEFC', '#0B3F94'] : ['#EEF2F7', '#33425E'];
    return '<span class="p5-tag" style="background:' + c[0] + ';color:' + c[1] + '">' + ico('team', 12) + e(w) + '</span>';
  }
  function actionCard(x, i) {
    var m = /từ\s*([\d.,]+)\s*%\s*lên\s*[≥>=]*\s*([\d.,]+)\s*%/i.exec(String(x.kpi || '')), cur = m ? parseFloat(m[1].replace(',', '.')) : NaN, tg = m ? parseFloat(m[2].replace(',', '.')) : NaN;
    var goal = isFinite(cur) && isFinite(tg) ? '<span class="p5-gl"><span class="p5-gt" role="img" aria-label="Hiện tại ' + n1(cur) + ' phần trăm, mục tiêu ' + n1(tg) + ' phần trăm"><i class="cur" style="width:' + pct(cur) + '%"></i><i class="tg" style="left:' + pct(tg) + '%"></i></span><b>' + n1(cur) + '%</b> → <b style="color:#16794A">≥ ' + n1(tg) + '%</b></span>' : '';
    return '<div class="p5-a"><span class="no">' + (i + 1) + '</span><div class="tt" title="' + ea(x.t) + '">' + e(short(x.t, 100)) + '</div><div class="tg">' + owner(x.who) + '<span class="p5-tag">' + ico('behavior', 12) + e(x.when) + '</span>' + goal + '</div></div>';
  }
  function actions(r) {
    var P = r.plan || [];
    if (!P.length) return '<div class="p5-h"><b>Việc nên làm</b></div><div class="p5-ok">' + ico('cover', 18) + 'Chưa cần hành động ngay</div>';
    return '<div class="p5-h"><b>Việc nên làm</b><small>theo thứ tự ưu tiên</small></div>' + P.slice(0, 3).map(actionCard).join('') +
      (P.length > 3 ? '<details class="p5-fold"><summary>Xem thêm <span class="p5-ct">' + (P.length - 3) + '</span></summary><div class="in">' + P.slice(3).map(function (x, i) { return actionCard(x, i + 3); }).join('') + '</div></details>' : '');
  }

  // ---------- gập: nguyên nhân, buổi 1-1 ----------
  function causes(r) {
    var H = r.hypotheses || []; if (!H.length) return '';
    return '<details class="p5-fold"><summary>Nguyên nhân có thể <span class="p5-ct">' + H.length + '</span></summary><div class="in">' + H.map(function (x, i) {
      var f = (x['for'] || []).length, a = (x.against || []).length, tot = Math.max(1, f + a);
      return '<div class="p5-hy"><div class="top"><span>' + (i + 1) + '.</span><span>' + e(short(x.title, 110)) + '</span></div><div class="p5-mt" role="img" aria-label="Ủng hộ ' + f + ', phản bác ' + a + '"><i class="f" style="flex:' + (f || 0.0001) + '"></i><i class="a" style="flex:' + (a || 0.0001) + '"></i></div><small>Ủng hộ ' + f + ' · Phản bác ' + a + ' (' + Math.round(f / tot * 100) + '%)' + (x.verify ? ' · Kiểm chứng: ' + e(short(x.verify, 80)) : '') + '</small></div>';
    }).join('') + '</div></details>';
  }
  function talk(r) {
    var c = r.contradictions || [], q = r.questions || []; if (!c.length && !q.length) return '';
    return '<details class="p5-fold"><summary>Buổi 1-1: câu hỏi gợi ý <span class="p5-ct">' + (c.length + q.length) + '</span></summary><div class="in">' + c.map(function (t) { return '<div class="p5-ct2">' + e(t) + '</div>'; }).join('') +
      q.map(function (t, i) { return '<div class="p5-q"><i>' + (i + 1) + '</i><span>“' + e(t) + '”</span></div>'; }).join('') + '</div></details>';
  }

  // ---------- chỉnh mức hiển thị (không đổi cách máy chủ chẩn đoán) ----------
  function series(r) {
    var T = (r.facts || {}).trend || {}, s = (T.series || []).map(function (x) { return x.best; }).filter(num), l = lens(r, 'trend');
    return s.length ? s : ((l && l.spark) || []);
  }
  function fixLevels(r) {
    var s = series(r), d = s.length >= 2 ? s[s.length - 1] - s[s.length - 2] : null, E = (r.facts || {}).engagement;
    return Object.assign({}, r, { lenses: (r.lenses || []).map(function (l) {
      if (l.id === 'trend' && d != null && d <= -DROP && (l.level === 'good' || l.level === 'ok')) return Object.assign({}, l, { level: 'watch' });
      if (l.id === 'engage' && E && E.kai90 === 0 && l.level === 'good') return Object.assign({}, l, { level: 'ok' });
      return l;
    }) });
  }

  // ---------- bố cục theo bản mẫu "Hồ sơ năng lực": 4 số → ưu tiên → bản đồ + ma trận → diễn biến + chẩn đoán → kế hoạch ----------
  function facts(r) {
    var F = r.facts || {}, P = F.position || {}, S = F.sales || {}, s = series(r);
    var A = ((lens(r, 'areas') || {}).areas || F.areas || []).slice().sort(function (a, b) { return a.pct - b.pct; });
    return { P: P, s: s, A: A, cap: num(P.index) ? P.index : null, sale: num(S.latest) ? S.latest : num(S.avg3) ? S.avg3 : null, d: s.length >= 2 ? s[s.length - 1] - s[s.length - 2] : null };
  }
  function kpi(label, value, note, color) { return '<div class="p5-k"><small>' + label + '</small><b style="color:' + (color || '#102B45') + '">' + value + '</b><span>' + note + '</span></div>'; }
  function kpis(d) {
    var P = d.P, gap = d.cap != null && num(P.refMean) ? d.cap - P.refMean : null;
    return '<div class="p5-ks">' +
      kpi('NĂNG LỰC QUA KIỂM TRA', d.cap == null ? '—' : n1(d.cap) + '%', gap == null ? 'Chưa có mốc so sánh' : (delta(gap) || '0') + ' điểm so với đồng nghiệp (' + n1(P.refMean) + '%)', '#096BC6') +
      kpi('HOÀN THÀNH KINH DOANH', d.sale == null ? '—' : n1(d.sale) + '%', d.sale == null ? 'Chưa có số bán' : (d.sale >= SALE_OK ? 'Đạt' : 'Chưa đạt') + ' chỉ tiêu · tháng gần nhất', d.sale == null ? '' : d.sale >= SALE_OK ? '#168660' : '#B77615') +
      kpi('BIẾN ĐỘNG NĂNG LỰC', d.d == null ? '—' : (delta(d.d) || '0') + ' điểm', d.d == null ? 'Cần ≥ 2 kỳ' : 'So với kỳ trước · ' + d.s.length + ' kỳ', d.d == null || d.d === 0 ? '' : d.d < 0 ? '#CD5553' : '#168660') +
      kpi('TƯƠNG QUAN ĐỒNG NGHIỆP', num(P.pctile) ? n1(P.pctile) + '%' : '—', num(P.pctile) ? 'Cao hơn ' + n1(P.pctile) + '% trong ' + (P.refN || '') + ' người cùng nhóm' : 'Chưa có mốc') + '</div>';
  }
  function evidence(d) {
    var t = [], w = d.A[0];
    if (w) t.push('Mảng thấp nhất: ' + w.name + ' ' + n1(w.pct) + '%.');
    if (d.cap != null && num(d.P.refMean)) t.push('Chỉ số năng lực ' + (d.cap < d.P.refMean ? 'thấp hơn' : 'cao hơn hoặc bằng') + ' đồng nghiệp ' + n1(Math.abs(d.cap - d.P.refMean)) + ' điểm.');
    if (d.d) t.push((d.d < 0 ? 'Giảm ' : 'Tăng ') + n1(Math.abs(d.d)) + ' điểm so với kỳ trước.');
    return t.join(' ') || 'Chưa đủ dữ liệu.';
  }
  function summary(r, d) {
    var h = r.headline || {}, w = d.A[0], o = overall(r.lenses || []), L = lv(o.level);
    return '<div class="p5-sm" style="--c:' + L.bar + '"><div><span class="p5-pill" style="--b:' + L.bg + ';--t:' + L.c + ';--c:' + L.bar + '"><i></i>' + OVERALL[o.level] + '</span>' + (w && w.pct < CAP_OK ? ' <span class="p5-pc">Ưu tiên: ' + e(w.name) + '</span>' : '') +
      '<h3>' + e(h.title || 'Chưa có kết luận nổi bật') + '</h3><p>' + e(evidence(d)) + ' <span class="p5-pc">Tin cậy: ' + e(h.confidence || 'thấp') + '</span></p>' +
      (h.text ? '<details class="p5-lp"><summary>Xem lập luận</summary><p>' + e(h.text) + '</p></details>' : '') + '</div></div>';
  }
  function card(title, sub, body) { return '<div class="p5-c"><h3>' + title + '</h3><small>' + sub + '</small>' + body + '</div>'; }
  function areaColor(v) { return v < WEAK ? '#DF655D' : v < CAP_OK ? '#E0A542' : '#20976E'; }
  function knowledge(d) {
    var body = d.A.length ? d.A.map(function (a) {
      return '<div class="p5-kn"><div><span>' + e(a.name) + (num(a.peer) ? ' <em>ĐN ' + n1(a.peer) + '</em>' : '') + '</span><b>' + n1(a.pct) + '</b></div><div class="p5-bar" role="img" aria-label="' + ea(a.name) + ' ' + n1(a.pct) + ' phần trăm"><i style="width:' + pct(a.pct) + '%;background:' + areaColor(a.pct) + '"></i><u style="left:' + CAP_OK + '%"></u></div></div>';
    }).join('') + '<div class="p5-lg"><span><i style="background:#DF655D"></i>Dưới ' + WEAK + '</span><span><i style="background:#E0A542"></i>Dưới ' + CAP_OK + '</span><span><i style="background:#20976E"></i>Đạt chuẩn</span></div>' : '<p>Chưa có dữ liệu theo mảng.</p>';
    return card('Bản đồ năng lực', 'Điểm từng mảng · vạch chuẩn đề xuất ' + CAP_OK, body);
  }
  function matrix(d) {
    if (d.cap == null || d.sale == null) return card('Ma trận năng lực – kinh doanh', 'Cần cả điểm kiểm tra và số bán', '<p>Chưa đủ dữ liệu.</p>');
    var hi = d.cap >= CAP_OK, ok = d.sale >= SALE_OK;
    var x = pct(hi ? 50 + (d.cap - CAP_OK) / (100 - CAP_OK) * 50 : d.cap / CAP_OK * 50), y = pct(ok ? 50 + (d.sale - SALE_OK) / 50 * 50 : d.sale / SALE_OK * 50);
    var Q = [[false, true, 'Củng cố kiến thức', 'Kinh doanh đạt · năng lực dưới chuẩn', '#E7F1FB', '#376C9D'], [true, true, 'Phát triển nòng cốt', 'Đạt cả hai tiêu chí', '#E4F5ED', '#22724F'],
      [false, false, 'Ưu tiên kèm cặp', 'Cả hai dưới chuẩn', '#FCEBEC', '#A74A4E'], [true, false, 'Hỗ trợ vận dụng', 'Năng lực đạt · kinh doanh chưa đạt', '#FFF3DB', '#916316']];
    var here = Q.filter(function (q) { return q[0] === hi && q[1] === ok; })[0];
    return card('Ma trận năng lực – kinh doanh', 'Ngưỡng đề xuất: năng lực ' + CAP_OK + ', kinh doanh ' + SALE_OK + '%',
      '<div class="p5-mx">' + Q.map(function (q) { return '<div style="background:' + q[4] + ';color:' + q[5] + '"><b>' + q[2] + '</b><span>' + q[3] + '</span></div>'; }).join('') +
      '<i style="left:' + Math.max(3, Math.min(97, x)) + '%;bottom:' + Math.max(4, Math.min(96, y)) + '%" role="img" aria-label="Năng lực ' + n1(d.cap) + ', kinh doanh ' + n1(d.sale) + ' phần trăm"></i></div>' +
      '<p><b>Nhóm hiện tại: ' + here[2] + '</b> · năng lực ' + n1(d.cap) + ', kinh doanh ' + n1(d.sale) + '%</p>');
  }
  function trendChart(r, d) {
    var T = (r.facts || {}).trend || {}, S = (T.series || []).filter(function (x) { return num(x.best); });
    if (S.length < 2) return card('Diễn biến năng lực', 'Theo kỳ kiểm tra', '<p>Cần ít nhất 2 kỳ.</p>');
    var W = 400, H = 210, L = 28, R = 16, mn = Math.min(40, Math.floor(Math.min.apply(null, d.s) / 10) * 10);
    var X = function (i) { return L + i * (W - L - R) / (S.length - 1); }, Y = function (v) { return 14 + (100 - v) / (100 - mn) * (H - 44); };
    var g = [mn, Math.round((mn + 100) / 2), 100].map(function (v) { return '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(v) + '" y2="' + Y(v) + '" stroke="#E6EDF3"/><text x="2" y="' + (Y(v) + 4) + '" font-size="10" fill="#708797">' + v + '</text>'; }).join('');
    var pts = S.map(function (x, i) { var m = /(\d{4})-(\d{2})|(\d{1,2})\/(\d{4})/.exec(String(x.period || '')), lb = m ? 'T' + Number(m[2] || m[3]) : 'Kỳ ' + (i + 1);
      return '<circle cx="' + X(i) + '" cy="' + Y(x.best) + '" r="4" fill="#0873CE"/><text x="' + X(i) + '" y="' + (Y(x.best) - 9) + '" font-size="11" font-weight="700" text-anchor="middle" fill="#244C71">' + n1(x.best) + '</text><text x="' + X(i) + '" y="' + (H - 6) + '" font-size="11" text-anchor="middle" fill="#708797"><title>' + e(x.period || '') + '</title>' + lb + '</text>'; }).join('');
    return card('Diễn biến năng lực', S.length + ' kỳ gần nhất · so với chuẩn đề xuất ' + CAP_OK,
      '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="Điểm qua ' + S.length + ' kỳ">' + g + '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(CAP_OK) + '" y2="' + Y(CAP_OK) + '" stroke="#20A277" stroke-dasharray="5 5"/><polyline fill="none" stroke="#0873CE" stroke-width="3" points="' + S.map(function (x, i) { return X(i) + ',' + Y(x.best); }).join(' ') + '"/>' + pts + '</svg>');
  }
  function diagnosis(r, d) {
    var p = (r.plan || [])[0], rows = [['Vấn đề trọng tâm', (r.headline || {}).title || 'Chưa có kết luận nổi bật'], ['Bằng chứng', evidence(d)], ['Hành động ưu tiên', p ? p.t : 'Chưa cần hành động ngay']];
    return card('Chẩn đoán & hướng can thiệp', 'Theo quy tắc của hệ thống, cần quản lí kiểm chứng', rows.map(function (x, i) { return '<div class="p5-dg"><i>' + (i + 1) + '</i><div><b>' + x[0] + '</b><p>' + e(x[1]) + '</p></div></div>'; }).join(''));
  }

  // Trả về HTML phần thân của thẻ "Nhận định đa chiều".
  window.p360Body = function (r) {
    cssOnce();
    r = fixLevels(r);
    var d = facts(r), ind = typeof p3Industry === 'function' ? p3Industry(r.industry) : '', ai = typeof p3AiHtml === 'function' ? p3AiHtml() : '';
    return kpis(d) + summary(r, d) + '<div class="p5-2">' + knowledge(d) + matrix(d) + '</div><div class="p5-2">' + trendChart(r, d) + diagnosis(r, d) + '</div>' + actions(r) + ai +
      '<details class="p5-fold"><summary>Tín hiệu chi tiết</summary><div class="in">' + board(r) + '</div></details>' + causes(r) + talk(r) + ind +
      '<div class="p5-note">Gợi ý để quản lí kiểm chứng, không dùng để quyết định nhân sự.</div>';
  };
  // bấm ô tín hiệu: hiện chi tiết đúng góc nhìn đó (mặc định: góc nhìn nặng nhất)
  function pick(root, id) {
    var panel = root.querySelector('#p5dp'); if (!panel) return;
    Array.prototype.forEach.call(panel.children, function (d) { d.hidden = d.id !== 'p5d-' + id; });
    Array.prototype.forEach.call(root.querySelectorAll('.p5-t[data-p5]'), function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-p5') === id)); });
  }
  window.p5Init = function (root) { root = root || document; var g = root.querySelector('.p5-g'); if (g) pick(root, g.getAttribute('data-def')); };
  document.addEventListener('click', function (ev) {
    var b = ev.target.closest && ev.target.closest('.p5-t[data-p5]'); if (!b) return;
    pick(b.closest('.card-b') || document, b.getAttribute('data-p5'));
  });
  // dựng xong thì chọn sẵn ô mặc định (quan sát phần tử mới xuất hiện)
  new MutationObserver(function (muts) {
    muts.forEach(function (m) { Array.prototype.forEach.call(m.addedNodes, function (n) { if (n.nodeType === 1) { var g = n.matches && n.matches('.p5-g') ? n : (n.querySelector && n.querySelector('.p5-g')); if (g) pick(g.closest('.card-b') || document, g.getAttribute('data-def')); } }); });
  }).observe(document.documentElement, { childList: true, subtree: true });
})();
