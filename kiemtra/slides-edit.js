/* Sửa slide ngay trên trang trình chiếu (chỉ quản trị viên): ngăn bên phải, xem trước tức thì, thêm/xoá/nhân bản/đổi chỗ slide, lưu lên máy chủ. */
(function(){
  'use strict';
  var H = null, panel = null, idx = -1, dirty = false, timer = null, orig = null;
  var $ = function(x){ return document.getElementById(x); };
  var esc = function(s){ return String(s == null ? '' : s).replace(/[&<>"]/g, function(c){ return { '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;' }[c]; }); };
  var LABEL = { title:'Tên bài', goal:'Mục tiêu bài học', agenda:'Nội dung chính', section:'Tiêu đề phần', arg:'Bằng chứng (luận điểm - luận cứ)', content:'Nội dung', steps:'Quy trình từng bước', compare:'So sánh hai cột', grid:'Các khái niệm', table:'Bảng', stat:'Số liệu', poll:'Câu hỏi tương tác', quote:'Tình huống / câu nói', end:'Tổng kết', qr:'Mã QR làm bài', thanks:'Lời cảm ơn', cards:'Các ô (thẻ)', columns:'Các cột', branch:'Sơ đồ nhánh', matrix:'Ma trận 2x2', cycle:'Vòng tròn quy trình', timeline:'Mốc thời gian', funnel:'Phễu', pyramid:'Kim tự tháp', ladder:'Bậc thang', chevron:'Quy trình mũi tên', checklist:'Danh sách kiểm tra', dialog:'Hội thoại khách - nhân viên', highlight:'Thông điệp nhấn mạnh', beforeafter:'Trước - sau', faq:'Hỏi - đáp', spectrum:'Thang đo', iconrow:'Hàng biểu tượng' };
  var SWITCH = ['content', 'steps', 'grid', 'poll', 'quote', 'stat', 'compare', 'table', 'arg', 'cards', 'columns', 'branch', 'matrix', 'cycle', 'timeline', 'funnel', 'pyramid', 'ladder', 'chevron', 'checklist', 'dialog', 'highlight', 'beforeafter', 'faq', 'spectrum', 'iconrow'];
  var COLMAX = { beforeafter:2, compare:2, cards:6, columns:4, branch:5, matrix:4 }, COLMIN = { beforeafter:2, compare:2, cards:3, columns:3, branch:3, matrix:4 }, COLNAME = { beforeafter:'Cột', cards:'Ô', columns:'Cột', branch:'Nhánh', matrix:'Ô', compare:'Cột' };
  var BULLETS = { cycle:1, timeline:1, funnel:1, pyramid:1, ladder:1, chevron:1, checklist:1, dialog:1, highlight:1, faq:1, spectrum:1, iconrow:1 };
  var ARTS = { '':'Không có hình', target:'Mục tiêu', chat:'Giao tiếp', rules:'Quy định', data:'Số liệu', promo:'Sản phẩm', idea:'Ý tưởng', focus:'Tập trung', care:'Chăm sóc khách', puzzle:'Kết nối', team:'Làm việc nhóm', consult:'Tư vấn tại quầy', study:'Tự học', growth:'Bứt phá', steps:'Lộ trình' };
  var FIELDS = { title:['title','sub'], goal:['title','bullets'], agenda:['title','bullets'], section:['title','sub'], arg:['title','sub','args'], content:['title','bullets','art','pic'], steps:['title','bullets'], grid:['title','bullets'], poll:['title','sub','bullets'], quote:['title','sub'], stat:['title','sub'], compare:['title','cols'], table:['title','table'], cards:['title','cols'], columns:['title','cols'], branch:['title','sub','cols'], matrix:['title','sub','cols'], cycle:['title','sub','bullets'], timeline:['title','bullets'], funnel:['title','bullets'], pyramid:['title','bullets'], ladder:['title','bullets'], chevron:['title','bullets'], checklist:['title','bullets'], dialog:['title','bullets'], highlight:['title','bullets'], beforeafter:['title','cols'], faq:['title','bullets'], spectrum:['title','sub','bullets'], iconrow:['title','bullets'], end:['title','sub','bullets'], qr:['title','sub'], thanks:['title','sub'] };
  var HINT = { title:'Tiêu đề (bọc **từ khoá** để nhấn mạnh)', sub:'Dòng phụ / luận điểm', bullets:'Các ý (mỗi ý một dòng)' };
  function blank(type){ return { type:type || 'content', title:'', sub:'', bullets:[], cols:[], table:null, args:[], icon:'', art:'', notes:'', off:0 }; }
  function ensure(s){
    if (s.type === 'compare' && (!s.cols || s.cols.length < 2)) s.cols = [{ h:'Nên làm', items:[''] }, { h:'Không nên', items:[''] }];
    var cm = COLMIN[s.type];
    if (cm && s.type !== 'compare') {
      if (!s.cols) s.cols = [];
      if (!s.cols.length && s.bullets && s.bullets.length) s.cols = s.bullets.slice(0, COLMAX[s.type]).map(function(b){ var k = String(b).indexOf(':'); return k > 0 && k < 48 ? { h:b.slice(0, k).trim(), items:[b.slice(k + 1).trim()] } : { h:b, items:[] }; });
      while (s.cols.length < cm) s.cols.push({ h:'', items:[''] });
    }
    if (BULLETS[s.type] && (!s.bullets || !s.bullets.length) && s.cols && s.cols.length) s.bullets = s.cols.filter(function(c){ return c.h; }).map(function(c){ return c.h + (c.items && c.items.length ? ': ' + c.items.join('; ') : ''); }).slice(0, 6);
    if (s.type === 'table' && !s.table) s.table = { head:['Tiêu chí', 'Nội dung'], rows:[['', '']] };
    if (s.type === 'arg' && (!s.args || !s.args.length)) s.args = [{ t:'', e:'' }];
    if (!s.bullets) s.bullets = []; if (!s.args) s.args = []; if (!s.cols) s.cols = [];
    return s;
  }
  var imgQ = '', imgRes = [];
  function imgHtml(){ return imgRes.map(function(it, i){ return '<button type="button" class="igi" data-a="imgpick" data-i="' + i + '" title="' + esc(it.credit) + '"><img src="' + esc(it.thumb) + '" alt="" loading="lazy" referrerpolicy="no-referrer"></button>'; }).join(''); }
  function css(){
    var st = document.createElement('style');
    st.textContent = '#edp{position:fixed;top:0;right:0;bottom:0;width:min(410px,100vw);z-index:60;background:#fff;color:#17306a;box-shadow:-10px 0 40px #0006;display:none;flex-direction:column;font:14px/1.45 inherit;font-family:inherit}' +
      'body.ed #edp{display:flex}body.ed .wrap{padding-right:424px}body.ed .notes,body.ed .ctl{margin-right:412px}' +
      '@media(max-width:900px){body.ed .wrap{padding-right:12px}body.ed .notes,body.ed .ctl{margin-right:0}#edp{width:100vw}}' +
      '#edp .eh{flex:none;display:flex;align-items:center;gap:8px;padding:12px 14px;border-bottom:1px solid #e3ecf8}#edp .eh b{flex:1;font-size:14px}' +
      '#edp .eb{flex:1;overflow:auto;padding:12px 14px 20px}#edp label{display:block;font-size:12px;font-weight:700;color:#4b5d7c;margin:12px 0 4px}' +
      '#edp textarea,#edp input[type=text],#edp select{width:100%;box-sizing:border-box;border:1px solid #cbd9ee;border-radius:10px;padding:8px 10px;font:inherit;font-family:inherit;color:#0a2a6b;background:#fff;resize:vertical}' +
      '#edp textarea:focus,#edp input:focus,#edp select:focus{outline:2px solid #6ea8f5;border-color:#6ea8f5}' +
      '#edp .ef{flex:none;padding:10px 14px;border-top:1px solid #e3ecf8;display:flex;flex-direction:column;gap:8px}#edp .row{display:flex;gap:6px;flex-wrap:wrap}' +
      '#edp button{border:1px solid #cbd9ee;background:#f3f8ff;color:#0a4fb0;border-radius:999px;padding:6px 12px;font:700 12px inherit;font-family:inherit;cursor:pointer}#edp button:hover{background:#e6f0ff}' +
      '#edp button.pri{background:#0a64d8;color:#fff;border-color:#0a64d8}#edp button.pri:disabled{opacity:.55;cursor:default}#edp button.dn{color:#b3261e;border-color:#f0c9c6;background:#fff6f5}' +
      '#edp .arg{border:1px solid #e0eaf8;border-radius:12px;padding:8px;margin-top:8px;background:#f8fbff;position:relative}#edp .arg .x{position:absolute;right:6px;top:6px;padding:2px 8px}#edp .arg b{font-size:12px;color:#0a64d8}' +
      '#edp .igr{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-top:8px}#edp .igi{padding:0;border-radius:8px;overflow:hidden;border:2px solid transparent;background:#eef4fc;aspect-ratio:4/3;cursor:pointer}#edp .igi:hover{border-color:#0a64d8}#edp .igi img{width:100%;height:100%;object-fit:cover;display:block}#edp .imc{display:flex;gap:8px;align-items:center}#edp .imc img{width:96px;height:64px;object-fit:cover;border-radius:8px}' +
      '#edp .st{font-size:12.5px;min-height:18px}#edp .tp{font-size:11.5px;color:#6b7a96;margin-top:3px}';
    document.head.appendChild(st);
  }
  function mount(){
    if (panel) return; css();
    panel = document.createElement('aside'); panel.id = 'edp'; document.body.appendChild(panel);
    panel.addEventListener('input', onInput); panel.addEventListener('change', onInput); panel.addEventListener('click', onClick);
    addEventListener('beforeunload', function(e){ if (dirty && document.body.classList.contains('ed')) { e.preventDefault(); e.returnValue = ''; } });
  }
  function cur(){ return H.deck().slides[idx]; }
  function render(){
    var D = H.deck(), s = D.slides[idx]; if (!s) return; ensure(s);
    if (!orig || orig.k !== idx) orig = { k:idx, v:JSON.stringify(s) };
    var f = FIELDS[s.type] || ['title'], h = '<div class="eh"><b>Slide ' + (idx + 1) + ' / ' + D.slides.length + ' · ' + esc(LABEL[s.type] || s.type) + '</b><button type="button" data-a="close">Đóng</button></div><div class="eb">';
    if (SWITCH.indexOf(s.type) >= 0) h += '<label>Kiểu slide</label><select data-f="type">' + SWITCH.map(function(t){ return '<option value="' + t + '"' + (t === s.type ? ' selected' : '') + '>' + esc(LABEL[t]) + '</option>'; }).join('') + '</select>';
    if (f.indexOf('title') >= 0) h += '<label>' + HINT.title + '</label><textarea data-f="title" rows="2">' + esc(s.title) + '</textarea>';
    if (f.indexOf('sub') >= 0) h += '<label>' + HINT.sub + '</label><textarea data-f="sub" rows="2">' + esc(s.sub) + '</textarea>';
    if (f.indexOf('bullets') >= 0) h += '<label>' + HINT.bullets + '</label><textarea data-f="bullets" rows="6">' + esc(s.bullets.join('\n')) + '</textarea>' + ((s.type === 'dialog') ? '<div class="tp">Mỗi dòng một lượt thoại, dạng: Khách: ... hoặc Nhân viên: ...</div>' : (s.type === 'highlight') ? '<div class="tp">Dòng đầu là thông điệp lớn, các dòng sau là ý hỗ trợ</div>' : (s.type === 'faq') ? '<div class="tp">Mỗi cặp hai dòng: Hỏi: ... rồi Đáp: ...</div>' : (s.type === 'checklist') ? '<div class="tp">Mỗi dòng một việc cần làm</div>' : (s.type === 'grid' || BULLETS[s.type]) ? '<div class="tp">Mỗi dòng dạng: Tiêu đề: mô tả ngắn</div>' : '') + (s.type === 'poll' ? '<div class="tp">Mỗi dòng là một phương án trả lời; đáp án đúng ghi trong ghi chú</div>' : '');
    if (f.indexOf('art') >= 0) h += '<label>Hình minh hoạ</label><select data-f="art">' + Object.keys(ARTS).map(function(k){ return '<option value="' + k + '"' + (k === (s.art || '') ? ' selected' : '') + '>' + esc(ARTS[k]) + '</option>'; }).join('') + '</select>';
    if (f.indexOf('pic') >= 0) {
      var il = window.KHIllusNames || [], ILN = { customer:'Khách hàng', counter:'Quầy hàng', purifier:'Máy lọc nước', cooker:'Bếp từ', chart:'Biểu đồ', talk:'Hội thoại', team:'Nhóm', goal:'Mục tiêu', cart:'Mua hàng', deal:'Chốt đơn', clock:'Thời gian', quality:'Chất lượng', water:'Nước', phone:'Điện thoại, Zalo' };
      h += '<label>Hình vẽ minh hoạ (thư viện có sẵn)</label><select data-f="illus"><option value="">Không dùng</option>' + il.map(function(k){ return '<option value="' + k + '"' + (k === (s.illus || '') ? ' selected' : '') + '>' + esc(ILN[k] || k) + '</option>'; }).join('') + '</select><div class="tp">Ảnh bên dưới (nếu chọn) sẽ được ưu tiên hơn hình vẽ và hình minh hoạ.</div>';
      h += '<label>Ảnh minh hoạ (kho ảnh miễn phí Pexels, Unsplash)</label>' + (s.img ? '<div class="imc"><img src="' + esc(s.img) + '" alt=""><button type="button" class="dn" data-a="imgdel">Bỏ ảnh</button></div><div class="tp">' + esc(s.imgc || '') + '</div>' : '') + '<div class="row" style="flex-wrap:nowrap"><input type="text" id="edImgQ" placeholder="Từ khoá, ví dụ: khách mua máy lọc nước" value="' + esc(imgQ || s.imgq || '') + '"><button type="button" data-a="imgfind">Tìm ảnh</button></div><div id="edImgR" class="igr">' + imgHtml() + '</div>';
    }
    if (f.indexOf('args') >= 0) {
      h += '<label>Luận cứ và dẫn chứng (hiện thành a, b, c trên slide)</label>' + s.args.map(function(a, q){ return '<div class="arg"><button type="button" class="x dn" data-a="argdel" data-q="' + q + '">Xoá</button><b>Luận cứ ' + 'abcdefgh'.charAt(q + (s.off || 0)) + '</b><textarea data-f="argt" data-q="' + q + '" rows="2">' + esc(a.t) + '</textarea><label style="margin-top:6px">Dẫn chứng</label><textarea data-f="arge" data-q="' + q + '" rows="2">' + esc(a.e) + '</textarea></div>'; }).join('') + '<div style="margin-top:8px"><button type="button" data-a="argadd">+ Thêm luận cứ</button></div>';
    }
    if (f.indexOf('cols') >= 0) { var nm = COLNAME[s.type] || 'Cột', nc = Math.min(COLMAX[s.type] || 2, Math.max(s.cols.length, COLMIN[s.type] || 2)); h += (s.type === 'matrix' ? '<div class="tp">Thứ tự 4 ô: trên-trái, trên-phải, dưới-trái, dưới-phải</div>' : '') + Array.apply(null, Array(nc)).map(function(_, c){ var col = s.cols[c] || { h:'', items:[] }; return '<label>' + nm + ' ' + (c + 1) + ': tiêu đề</label><input type="text" data-f="colh" data-c="' + c + '" value="' + esc(col.h) + '"><label>' + nm + ' ' + (c + 1) + ': các ý (mỗi ý một dòng)</label><textarea data-f="coli" data-c="' + c + '" rows="3">' + esc((col.items || []).join('\n')) + '</textarea>'; }).join('') + (nc < (COLMAX[s.type] || 2) ? '<div class="row" style="margin-top:8px"><button type="button" data-a="coladd">+ Thêm ' + nm.toLowerCase() + '</button></div>' : ''); }
    if (f.indexOf('table') >= 0) h += '<label>Tiêu đề các cột (cách nhau bằng dấu |)</label><input type="text" data-f="thead" value="' + esc(s.table.head.join(' | ')) + '"><label>Các dòng (mỗi dòng một hàng, các ô cách nhau bằng dấu |)</label><textarea data-f="trows" rows="8">' + esc(s.table.rows.map(function(r){ return r.join(' | '); }).join('\n')) + '</textarea>';
    h += '<label>Lời thuyết minh (đọc thành tiếng khi phát và khi quay video; để trống sẽ tự đọc nội dung slide)</label><textarea data-f="nar" rows="5">' + esc(s.nar || '') + '</textarea>';
    h += '<label>Ghi chú cho giảng viên (học viên không thấy)</label><textarea data-f="notes" rows="6">' + esc(s.notes) + '</textarea></div>';
    h += '<div class="ef"><div class="st" id="edSt"></div><div class="row"><button type="button" class="pri" id="edSave" data-a="save">Lưu bộ slide</button><button type="button" data-a="restore">Khôi phục slide này</button></div><div class="row"><button type="button" data-a="add">+ Thêm slide sau</button><button type="button" data-a="dup">Nhân bản</button><button type="button" data-a="up">Lên</button><button type="button" data-a="down">Xuống</button><button type="button" class="dn" data-a="del">Xoá slide</button></div></div>';
    panel.innerHTML = h; status();
  }
  function status(t, err){ var e = $('edSt'); if (!e) return; e.style.color = err ? '#b3261e' : dirty ? '#a35a00' : '#128a4a'; e.textContent = t || (dirty ? 'Có thay đổi chưa lưu.' : 'Đã lưu, không có thay đổi mới.'); }
  function lines(v){ return String(v || '').split(/\r?\n/).map(function(x){ return x.trim(); }).filter(Boolean); }
  function refresh(){ clearTimeout(timer); timer = setTimeout(function(){ H.rebuild(idx); }, 220); }
  function onInput(e){
    var t = e.target, f = t.getAttribute && t.getAttribute('data-f'); if (!f) return;
    var s = cur(); ensure(s);
    if (f === 'type') { s.type = t.value; ensure(s); dirty = true; H.rebuild(idx); render(); return; }
    var q = +t.getAttribute('data-q'), c = +t.getAttribute('data-c');
    if (f === 'title' || f === 'sub' || f === 'notes' || f === 'nar') s[f] = t.value;
    else if (f === 'art') s.art = t.value;
    else if (f === 'illus') { s.illus = t.value; dirty = true; status(); H.rebuild(idx); return; }
    else if (f === 'bullets') s.bullets = lines(t.value);
    else if (f === 'argt') s.args[q].t = t.value;
    else if (f === 'arge') s.args[q].e = t.value;
    else if (f === 'colh') { while (s.cols.length <= c) s.cols.push({ h:'', items:[] }); s.cols[c].h = t.value; }
    else if (f === 'coli') { while (s.cols.length <= c) s.cols.push({ h:'', items:[] }); s.cols[c].items = lines(t.value); }
    else if (f === 'thead') { var hd = String(t.value).split('|').map(function(x){ return x.trim(); }).filter(Boolean); if (hd.length >= 2) { s.table.head = hd.slice(0, 5); s.table.rows = s.table.rows.map(function(r){ var o = []; for (var j = 0; j < s.table.head.length; j++) o.push(r[j] || ''); return o; }); } }
    else if (f === 'trows') { var w = s.table.head.length; s.table.rows = lines(t.value).slice(0, 8).map(function(l){ var cells = l.split('|').map(function(x){ return x.trim(); }), o = []; for (var j = 0; j < w; j++) o.push(cells[j] || ''); return o; }); }
    dirty = true; status(); refresh();
  }
  function move(to){ var D = H.deck(), a = D.slides, s = a.splice(idx, 1)[0]; a.splice(to, 0, s); idx = to; dirty = true; H.rebuild(idx); render(); }
  function onClick(e){
    var b = e.target.closest && e.target.closest('button[data-a]'); if (!b) return;
    var a = b.getAttribute('data-a'), D = H.deck(), s = cur();
    if (a === 'close') { document.body.classList.remove('ed'); H.fit(); return; }
    if (a === 'imgdel') { s.img = ''; s.imgc = ''; s.imgl = ''; dirty = true; H.rebuild(idx); render(); return; }
    if (a === 'imgfind') {
      var qi = $('edImgQ'), q = qi ? qi.value.trim() : ''; if (!q) { status('Nhập từ khoá tìm ảnh.', true); return; } imgQ = q; b.disabled = true; status('Đang tìm ảnh…');
      fetch('/api/ai-deck', { method:'POST', credentials:'same-origin', headers:{ 'Content-Type':'application/json', 'X-Requested-With':'livotec' }, body: JSON.stringify({ op:'imgSearch', q:q }) }).then(function(r){ return r.json().catch(function(){ return null; }); }).then(function(j){
        b.disabled = false; if (!j || !j.ok) { status((j && j.error) || 'Không tìm được ảnh.', true); return; }
        imgRes = j.items || []; var g = $('edImgR'); if (g) g.innerHTML = imgHtml(); status(imgRes.length ? 'Chọn một ảnh bên dưới.' : 'Không có ảnh phù hợp, thử từ khoá khác.', !imgRes.length);
      }).catch(function(){ b.disabled = false; status('Không kết nối được máy chủ.', true); });
      return;
    }
    if (a === 'imgpick') {
      var it = imgRes[+b.getAttribute('data-i')]; if (!it) return; s.img = it.url; s.imgc = it.credit; s.imgl = it.link || ''; dirty = true;
      if (it.dl) fetch('/api/ai-deck', { method:'POST', credentials:'same-origin', headers:{ 'Content-Type':'application/json', 'X-Requested-With':'livotec' }, body: JSON.stringify({ op:'imgUse', dl:it.dl }) }).catch(function(){});
      H.rebuild(idx); render(); return;
    }
    if (a === 'coladd') { s.cols.push({ h:'', items:[''] }); dirty = true; render(); return; }
    if (a === 'argadd') { s.args.push({ t:'', e:'' }); dirty = true; render(); refresh(); return; }
    if (a === 'argdel') { s.args.splice(+b.getAttribute('data-q'), 1); if (!s.args.length) s.args.push({ t:'', e:'' }); dirty = true; render(); refresh(); return; }
    if (a === 'add') { var n = ensure(blank('content')); n.title = 'Tiêu đề slide mới'; n.bullets = ['Ý thứ nhất']; D.slides.splice(idx + 1, 0, n); idx++; dirty = true; H.rebuild(idx); render(); return; }
    if (a === 'dup') { D.slides.splice(idx + 1, 0, JSON.parse(JSON.stringify(s))); idx++; dirty = true; H.rebuild(idx); render(); return; }
    if (a === 'up' && idx > 0) { move(idx - 1); return; }
    if (a === 'down' && idx < D.slides.length - 1) { move(idx + 1); return; }
    if (a === 'del') {
      if (D.slides.length <= 2) { status('Bộ slide cần ít nhất 2 slide.', true); return; }
      if (!confirm('Xoá slide này khỏi bộ slide? (Chỉ mất khi bạn bấm Lưu bộ slide)')) return;
      D.slides.splice(idx, 1); idx = Math.min(idx, D.slides.length - 1); dirty = true; H.rebuild(idx); render(); return;
    }
    if (a === 'restore') { if (orig && orig.k === idx) { D.slides[idx] = ensure(JSON.parse(orig.v)); dirty = true; H.rebuild(idx); render(); } return; }
    if (a === 'save') save(b);
  }
  async function save(b){
    b.disabled = true; status('Đang lưu…');
    try {
      var r = await fetch('/api/ai-deck', { method:'POST', credentials:'same-origin', headers:{ 'Content-Type':'application/json', 'X-Requested-With':'livotec' }, body: JSON.stringify({ op:'save', id:H.id, deck:H.deck() }) });
      var j = await r.json().catch(function(){ return null; });
      if (j && j.ok) { dirty = false; orig = null; status('Đã lưu ' + j.slides + ' slide.'); } else status((j && j.error) || 'Không lưu được, thử lại.', true);
    } catch (e) { status('Không kết nối được máy chủ.', true); }
    b.disabled = false;
  }
  window.KHSlideEd = {
    init: function(h){ H = h; },
    open: function(){ mount(); document.body.classList.add('ed'); idx = H.cur(); orig = null; render(); H.fit(); H.rebuild(idx); },
    onGo: function(k){ if (!panel || !document.body.classList.contains('ed') || k === idx) return; idx = k; render(); }
  };
})();
