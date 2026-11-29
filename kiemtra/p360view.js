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
  var SHORT = { position: 'Vị thế', areas: 'Mảng kiến thức', trend: 'Xu hướng', behavior: 'Hành vi làm bài', sales: 'Kinh doanh', team: 'Đội & quản lí', engage: 'Chủ động học' };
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
      '.p5-note{margin-top:12px;font-size:12px;color:#7C8AA5}' +
      '@media(max-width:900px){.p5-g{grid-template-columns:repeat(2,minmax(0,1fr))}.p5-ar .r{grid-template-columns:1fr}.p5-ar .nv{text-align:left}}@media(max-width:420px){.p5-g{grid-template-columns:1fr}}';
    document.head.appendChild(st);
  }

  // ---------- Kết luận (1 dòng) ----------
  function verdict(r) {
    var ls = r.lenses || [], o = overall(ls), L = lv(o.level), h = r.headline || {}, conf = h.confidence === 'cao' ? 3 : h.confidence === 'vừa' ? 2 : 1, cnt = '';
    [['risk', 'Rủi ro'], ['watch', 'Cần chú ý'], ['ok', 'Ổn'], ['good', 'Điểm sáng'], ['na', 'Thiếu dữ liệu']].forEach(function (k) { if (o.n[k[0]]) cnt += '<span style="--c:' + lv(k[0]).bar + '" title="' + ea(k[1]) + '">' + o.n[k[0]] + '</span>'; });
    return '<div class="p5-vd" style="--c:' + L.bar + ';--b:' + L.bg + ';--t:' + L.c + '"><span class="p5-pill"><i></i>' + OVERALL[o.level] + '</span><span class="p5-cnt" role="img" aria-label="Số góc nhìn theo mức">' + cnt + '</span>' +
      '<span class="p5-ti">' + e(short(h.title || 'Chưa có kết luận nổi bật', 90)) + '</span>' +
      '<span class="p5-cf">Tin cậy <span class="p5-cm" role="img" aria-label="Độ tin cậy ' + ea(h.confidence || 'thấp') + '"><i class="' + (conf >= 1 ? 'on' : '') + '"></i><i class="' + (conf >= 2 ? 'on' : '') + '"></i><i class="' + (conf >= 3 ? 'on' : '') + '"></i></span> <b>' + e(h.confidence || 'thấp') + '</b></span></div>' +
      (h.text ? '<details class="p5-lp"><summary>Xem lập luận</summary><p>' + e(h.text) + '</p></details>' : '');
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
        viz = '<div class="p5-mb">' + A.slice().sort(function (a, b) { return a.pct - b.pct; }).slice(0, 3).map(function (a) { var k = KIND[a.kind] || KIND.unknown; return '<div><span title="' + ea(a.name) + '">' + e(a.name) + '</span>' + meter(a.pct, null, k[3], 100, a.name + ' ' + n1(a.pct) + ' phần trăm') + '<b>' + n1(a.pct) + '</b></div>'; }).join('') + '</div>'; }
    } else if (id === 'trend') {
      var T = F.trend || {}, ser = (T.series || []).map(function (s) { return s.best; }).filter(num);
      if (!ser.length && l && l.spark) ser = l.spark;
      if (ser.length >= 2) { var d = ser[ser.length - 1] - ser[ser.length - 2]; v = delta(d) + '<small>điểm</small>'; viz = spark(ser, x.bar); cap = 'so với kỳ trước · <b>' + ser.length + '</b> kỳ'; }
      else { viz = spark(null); cap = 'Mới có ' + (T.periods || ser.length || 0) + ' kỳ, cần ≥ 2'; }
    } else if (id === 'behavior') {
      var fl = F.behavior || [];
      if (l && l.level !== 'na') { v = fl.length ? fl.length + '<small>cảnh báo</small>' : 'Tốt';
        viz = fl.length ? '<div class="p5-fl">' + fl.slice(0, 3).map(function (f) { var c = f.level === 'bad' ? LV.risk : LV.watch; return '<span style="--bg:' + c.bg + ';--t:' + c.c + '" title="' + ea(f.title) + '">' + e(short(f.title, 22)) + '</span>'; }).join('') + '</div>' : '<div class="p5-fl"><span style="--bg:#DDF3E8;--t:#16794A">Không bất thường</span></div>'; }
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
        cap = 'ĐN trung vị <b>' + (E.kaiPeerMedian || 0) + '</b> · ' + (E.programs || 0) + ' chương trình'; }
    } else { cap = l ? e(short(l.insight, 50)) : ''; }
    return '<button type="button" class="p5-t' + (na ? ' na' : '') + '" data-p5="' + ea(id) + '" aria-pressed="false" style="--c:' + x.bar + ';--bg:' + x.bg + ';--t:' + x.c + '" title="Bấm để xem chi tiết: ' + ea(SHORT[id] || id) + '">' +
      '<span class="hd"><span class="ic">' + ico(id, 15) + '</span><span class="nm">' + e(SHORT[id] || (l && l.name) || id) + '</span><span class="st" title="' + ea(x.t) + '"></span></span><span class="v">' + v + '</span>' + viz + '<span class="cap">' + cap + '</span></button>';
  }
  function coverTile(ls) {
    var used = ls.filter(function (l) { return l.level !== 'na'; }).length, miss = ls.filter(function (l) { return l.level === 'na'; }).map(function (l) { return (SHORT[l.id] || l.name).toLowerCase(); });
    return '<div class="p5-t" style="--c:#7FA7DD;--bg:#E8F0FB;--t:#0B3F94;cursor:default"><span class="hd"><span class="ic">' + ico('cover', 15) + '</span><span class="nm">Độ đủ dữ liệu</span></span><span class="v">' + used + '<small>/ ' + ls.length + ' góc nhìn</small></span>' +
      '<div class="p5-dots" role="img" aria-label="' + used + ' trên ' + ls.length + ' góc nhìn có dữ liệu">' + ls.map(function (l) { return '<i style="--c:' + lv(l.level).bar + '" title="' + ea(SHORT[l.id] || l.name) + '"></i>'; }).join('') + '</div>' +
      '<span class="cap">' + (miss.length ? 'Thiếu: ' + e(miss.join(', ')) : 'Đủ dữ liệu') + '</span></div>';
  }
  function detail(l) {
    var x = lv(l.level);
    return '<div class="p5-d" id="p5d-' + ea(l.id) + '" hidden><div class="th"><span style="color:' + x.c + '">' + ico(l.id, 17) + '</span>' + e(l.name) + ' <span class="p3-lv p5l ' + ea(l.level) + '">' + x.t + '</span></div><p>' + e(l.insight || '') + '</p>' +
      ((l.evidence || []).length ? '<ul>' + l.evidence.map(function (t) { return '<li>' + e(t) + '</li>'; }).join('') + '</ul>' : '') + '</div>';
  }
  function board(r) {
    var ls = ORDER.map(function (id) { return lens(r, id); }).filter(Boolean).concat((r.lenses || []).filter(function (l) { return ORDER.indexOf(l.id) < 0; })), F = r.facts || {};
    var rank = { risk: 3, watch: 2, ok: 1, good: 0, na: -1 }, def = ls.slice().sort(function (a, b) { return (rank[b.level] == null ? -1 : rank[b.level]) - (rank[a.level] == null ? -1 : rank[a.level]); })[0];
    return '<div class="p5-g" data-def="' + ea(def ? def.id : '') + '">' + ls.map(function (l) { return tile(r, l.id, l, F); }).join('') + coverTile(ls) + '</div><div class="p5-dp" id="p5dp">' + ls.map(detail).join('') + '</div>';
  }

  // ---------- mảng kiến thức ----------
  function areasChart(l) {
    if (!l || !l.areas || !l.areas.length) return '';
    var A = l.areas.slice().sort(function (a, b) { return (a.gap == null ? 1e3 + a.pct : a.gap) - (b.gap == null ? 1e3 + b.pct : b.gap); });
    return '<div class="p5-h"><b>Điểm từng mảng kiến thức</b><small>so với đồng nghiệp cùng vị trí</small></div><div class="p5-ar"><div class="p5-lg"><span><i style="background:#E2574C"></i>Người này</span><span><i class="pk"></i>Đồng nghiệp</span><span><i style="background:repeating-linear-gradient(135deg,#F3C9C5,#F3C9C5 3px,#FDF3F2 3px,#FDF3F2 6px)"></i>Dưới ' + WEAK + '%</span></div>' +
      A.map(function (a) {
        var k = KIND[a.kind] || KIND.unknown;
        return '<div class="r"><div class="nm">' + e(a.name) + '<span class="kd" style="--bg:' + k[2] + ';--t:' + k[1] + '">' + k[0] + '</span></div>' +
          '<div class="p5-tr" style="--c:' + k[3] + '" role="img" aria-label="' + ea(a.name) + ': ' + n1(a.pct) + ' phần trăm' + (a.peer != null ? ', đồng nghiệp ' + n1(a.peer) + ' phần trăm' : '') + '"><i class="zone"></i><i class="me" style="width:' + pct(a.pct) + '%"></i>' + (a.peer != null ? '<i class="pe" style="left:' + pct(a.peer) + '%"></i>' : '') + '</div>' +
          '<div class="nv"><b>' + n1(a.pct) + '%</b>' + (a.gap != null ? (a.gap > 0 ? '+' : '−') + n1(Math.abs(a.gap)) : '') + '</div></div>';
      }).join('') + '</div>';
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

  // Trả về HTML phần thân của thẻ "Nhận định đa chiều".
  window.p360Body = function (r) {
    cssOnce();
    var A = lens(r, 'areas'), ind = typeof p3Industry === 'function' ? p3Industry(r.industry) : '', ai = typeof p3AiHtml === 'function' ? p3AiHtml() : '';
    return verdict(r) + '<div class="p5-h"><b>Tín hiệu</b><small>bấm một ô để xem chi tiết</small></div>' + board(r) + areasChart(A) + actions(r) + causes(r) + talk(r) + ind + ai +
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
