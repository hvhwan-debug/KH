// Thuyết trình có lồng tiếng và xuất video. window.KHVideo.init({ deck, go, cur, esc, id, canEdit, stageEl, fit, fitCur })
// - Phát: giọng đọc AI từ máy chủ (Gemini / Azure Speech / OpenAI), tự chuyển slide khi đọc xong, nội dung hiện theo lời đọc. Ai cũng dùng được.
// - Quay video (admin): giọng đọc từ máy chủ (Azure Speech / OpenAI), ghi hình trang slide bằng chia sẻ tab, trộn tiếng trực tiếp vào video, tải về .mp4 hoặc .webm.
(function(){
  var C = null, st = { on: false, token: 0, rec: false }, $ = function(i){ return document.getElementById(i); };
  var ROM = ['I','II','III','IV','V','VI','VII','VIII','IX','X'], ONE = ['một','hai','ba','bốn','năm','sáu','bảy','tám'];
  function clean(t){ return String(t == null ? '' : t).replace(/\*\*/g, '').replace(/\s+/g, ' ').trim(); }
  function sayVi(x){ return String(x || '').replace(/\bPC\b/g, 'pi xi').replace(/\bGT\b/g, 'gờ tê').replace(/\bSR\b/g, 'ét rờ').replace(/\bKRF\b/g, 'ca rô phi').replace(/\bLVT\b/g, 'li vô téc').replace(/(\d+)\s*%/g, '$1 phần trăm').replace(/(\d+)\s*[-–]\s*(\d+)/g, '$1 đến $2').replace(/\s*[–—]\s*/g, ', ').replace(/\s*\/\s*/g, ' trên ').replace(/[“”"()\[\]]/g, '').replace(/\s+/g, ' ').trim(); }
  function dot(t){ t = clean(t); return !t ? '' : (/[.!?…:]$/.test(t) ? t : t + '.'); }
  // Lời thuyết minh: ưu tiên lời đã soạn (AI hoặc người sửa), không có thì ghép từ nội dung slide
  function narText(s){
    if (s.nar && s.nar.trim()) return clean(s.nar);
    var b = (s.bullets || []).map(clean).filter(Boolean), o = [];
    if (s.type === 'title') o = ['Xin chào các anh chị. Hôm nay chúng ta cùng học: ' + clean(s.title), clean(s.sub)];
    else if (s.type === 'section') o = ['Chúng ta sang phần mới. ' + clean(s.title), clean(s.sub)];
    else if (s.type === 'arg') { o = [clean(s.title), clean(s.sub)]; (s.args || []).forEach(function(a, q){ o.push((q ? 'Tiếp theo, ' : 'Trước hết, ') + clean(a.t)); if (a.e) o.push('Ví dụ: ' + clean(a.e).replace(/^Ví dụ[^:]*:\s*/i, '')); }); }
    else if (s.type === 'steps') { o = [clean(s.title) + '. Có ' + b.length + ' bước.']; b.forEach(function(t, q){ o.push('Bước ' + (q + 1) + ': ' + t); }); }
    else if (s.type === 'cycle' || s.type === 'timeline' || s.type === 'funnel') { o = [clean(s.title) + (s.type === 'funnel' ? '. Từ trên xuống dưới có ' : s.type === 'timeline' ? '. Có ' + b.length + ' mốc.' : '. Quy trình lặp lại gồm ' + b.length + ' bước.')]; b.forEach(function(t, q){ o.push((s.type === 'timeline' ? 'Mốc ' : s.type === 'funnel' ? 'Tầng ' : 'Bước ') + (q + 1) + ': ' + clean(t)); }); if (s.type === 'funnel') o[0] = clean(s.title) + '. Phễu có ' + b.length + ' tầng.'; }
    else if (s.type === 'highlight' || s.type === 'faq' || s.type === 'spectrum' || s.type === 'iconrow') { o = [clean(s.title)]; b.forEach(function(t, q){ o.push(s.type === 'spectrum' ? 'Mức ' + (q + 1) + ': ' + t : s.type === 'iconrow' ? 'Điều ' + (q + 1) + ': ' + t : t); }); }
    else if (s.type === 'beforeafter') { o = [clean(s.title)]; (s.cols || []).forEach(function(c, q){ o.push((q ? 'Cách làm đúng: ' : 'Cách làm cũ: ') + clean(c.h) + '. ' + (c.items || []).map(clean).join(', ')); }); }
    else if (s.type === 'pyramid' || s.type === 'ladder' || s.type === 'chevron' || s.type === 'checklist' || s.type === 'dialog') { o = [clean(s.title)]; b.forEach(function(t, q){ o.push(s.type === 'checklist' ? 'Việc ' + (q + 1) + ': ' + t : s.type === 'dialog' ? t : (s.type === 'pyramid' ? 'Tầng ' : s.type === 'ladder' ? 'Cấp ' : 'Giai đoạn ') + (q + 1) + ': ' + t); }); }
    else if (s.type === 'cards' || s.type === 'columns' || s.type === 'branch' || s.type === 'matrix') { o = [clean(s.title)]; if (s.type === 'branch' && s.sub) o.push('Trọng tâm: ' + clean(s.sub)); (s.cols || []).forEach(function(c){ if (c.h || (c.items || []).length) o.push(clean(c.h) + (c.items && c.items.length ? ': ' + c.items.map(clean).join(', ') : '')); }); }
    else if (s.type === 'compare') { o = [clean(s.title)]; (s.cols || []).forEach(function(c){ o.push(clean(c.h) + ': ' + c.items.map(clean).join(', ')); }); }
    else if (s.type === 'poll') { o = ['Câu hỏi tình huống. ' + clean(s.title)]; b.forEach(function(t, q){ o.push('Lựa chọn ' + (ONE[q] || q + 1) + ': ' + t); }); o.push('Anh chị hãy suy nghĩ một chút trước khi chọn.'); }
    else if (s.type === 'goal') o = ['Sau bài học này, anh chị sẽ đạt được những mục tiêu sau.'].concat(b);
    else if (s.type === 'agenda') o = ['Nội dung chính gồm ' + b.length + ' phần.'].concat(b.map(function(t, q){ return 'Phần ' + (ROM[q] || q + 1) + ': ' + t; }));
    else if (s.type === 'stat') o = [clean(s.title) + ' ' + clean(s.sub)].concat(b);
    else if (s.type === 'qr') o = [clean(s.title), 'Anh chị hãy quét mã trên màn hình để làm bài kiểm tra sau đào tạo.'];
    else if (s.type === 'thanks') o = ['Xin chân thành cảm ơn các anh chị đã lắng nghe.'];
    else o = [clean(s.title)].concat(b, [clean(s.sub)]);
    return o.map(dot).filter(Boolean).join(' ');
  }
  function holdMs(s, text){ return s.type === 'poll' ? 5000 : (text ? 700 : Math.max(3000, 700)); }

  // ----- hiện nội dung theo lời đọc: mỗi ý của slide chỉ hiện khi câu thuyết minh tương ứng bắt đầu
  var BODY = { section: '.claim', arg: '.claim, .ar', steps: '.s', compare: '.c li', cards: '.kd', columns: '.kc', branch: '.br', matrix: '.mq', cycle: '.cy', pyramid: '.py', highlight: '.hlk, .hls span', beforeafter: '.bp', faq: '.fq', spectrum: '.sp', iconrow: '.ir', ladder: '.ld', chevron: '.cv', checklist: '.ck', dialog: '.dg', timeline: '.tm', funnel: '.fn', poll: '.pb, .phint', goal: '.gl', agenda: '.ag', grid: '.g', content: '.tx li', end: 'ul li', stat: '.cap, ul li', table: 'tbody tr', quote: '.sub', title: '.sub', thanks: '.sub', qr: '.qs > div' };
  function curEl(){ return C.stageEl().querySelector('.sl.on'); }
  function bodyEls(s){ var el = curEl(); return el && BODY[s.type] ? [].slice.call(el.querySelectorAll(BODY[s.type])) : []; }
  function prep(s){ var els = bodyEls(s); els.forEach(function(e){ e.classList.add('rvt', 'rvh'); }); return els; }
  function showAll(){ [].forEach.call(C.stageEl().querySelectorAll('.rvh'), function(e){ e.classList.remove('rvh'); }); }
  function segsOf(t){ var a = String(t || '').split(/(?<=[.!?…])\s+/).map(function(x){ return x.trim(); }).filter(Boolean), o = []; a.forEach(function(x){ if (o.length && o[o.length - 1].length < 28) o[o.length - 1] += ' ' + x; else o.push(x); }); if (o.length > 1 && o[o.length - 1].length < 28) { o[o.length - 2] += ' ' + o.pop(); } return o; }
  // chia các ý cho các câu: có nhiều câu hơn ý thì câu đầu là lời dẫn, ít câu hơn ý thì vài ý cùng hiện trong một câu
  function groups(els, nSeg){ var g = []; for (var i = 0; i < nSeg; i++) g.push([]); if (!nSeg) return g; els.forEach(function(e, j){ var m = els.length, si = Math.min(nSeg - 1, Math.floor(j * nSeg / m) + (nSeg > m ? 1 : 0)); g[si].push(e); }); return g; }
  function revealSeg(grp, estMs, token){ grp.forEach(function(e, q){ var t = q * (estMs * 0.7) / grp.length; if (!t) e.classList.remove('rvh'); else setTimeout(function(){ if (token === st.token) e.classList.remove('rvh'); }, t); }); }

  // ----- giao diện
  function css(){
    var st1 = document.createElement('style');
    st1.textContent = '#vbtn svg{width:14px;height:14px;margin-right:6px;vertical-align:-2px}' +
      '#vp{position:fixed;inset:0;z-index:60;display:none;align-items:center;justify-content:center;background:#04163acc;padding:16px}#vp.on{display:flex}' +
      '#vp .box{width:min(520px,100%);max-height:92vh;overflow:auto;background:#fff;border-radius:18px;padding:22px 22px 18px;box-shadow:0 24px 70px #0008;color:#17306a;font:14px/1.5 inherit;font-family:inherit}' +
      '#vp h3{margin:0 0 4px;font-size:19px;color:#0a2a6b}#vp p{margin:0 0 12px;color:#5b6f8f;font-size:13px}' +
      '#vp label{display:block;font-size:12px;font-weight:700;color:#0a2a6b;margin:12px 0 4px}' +
      '#vp select{width:100%;padding:9px 10px;border:1px solid #cfe1fa;border-radius:10px;font:inherit;background:#f6faff;color:#17306a}' +
      '#vp .row{display:flex;gap:10px;flex-wrap:wrap;margin-top:14px}#vp .row button{flex:1;min-width:150px;padding:11px 14px;border-radius:12px;border:1px solid #cfe1fa;background:#f2f7ff;color:#0a2a6b;font:700 13px inherit;font-family:inherit;cursor:pointer}' +
      '#vp .row button.pri{background:linear-gradient(120deg,#0560d8,#2b9cff);border-color:transparent;color:#fff}#vp .row button:disabled{opacity:.5;cursor:default}' +
      '#vp .sep{height:1px;background:#e3edfb;margin:16px 0 2px}#vp .hd{font-size:11px;font-weight:800;letter-spacing:.1em;text-transform:uppercase;color:#0872e8;margin-top:14px}' +
      '#vs{margin-top:12px;font-size:13px;color:#0a2a6b;min-height:20px;line-height:1.45}#vs.err{color:#c4391a}#vs i{display:block;height:6px;border-radius:6px;background:#e3edfb;margin-top:8px;overflow:hidden}#vs i b{display:block;height:100%;width:0;background:linear-gradient(90deg,#0560d8,#36b4ff);transition:width .3s;position:relative;overflow:hidden}#vs i b:after,#vbp b:after{content:"";position:absolute;top:0;bottom:0;width:40%;left:-40%;background:linear-gradient(90deg,transparent,#ffffffb0,transparent);animation:vsh 1.3s linear infinite}#vbp b{position:relative}#vs i.ind b{width:34%!important;animation:vind 1.2s ease-in-out infinite alternate}#vs i.ind b:after{display:none}@keyframes vsh{to{left:100%}}@keyframes vind{from{margin-left:0}to{margin-left:66%}}#vs u.spin{display:inline-block;width:13px;height:13px;border:2px solid #cfe1fa;border-top-color:#0560d8;border-radius:50%;margin-right:8px;vertical-align:-2px;animation:vsp .8s linear infinite}@keyframes vsp{to{transform:rotate(360deg)}}#vs em{font-style:normal;display:inline-block;margin-left:1px}#vs em b{display:inline-block;animation:vdt 1.2s infinite;opacity:.2}#vs em b:nth-child(2){animation-delay:.2s}#vs em b:nth-child(3){animation-delay:.4s}@keyframes vdt{0%,60%,100%{opacity:.2;transform:none}30%{opacity:1;transform:translateY(-2px)}}' +
      '#vp .x{float:right;border:0;background:none;font-size:22px;line-height:1;cursor:pointer;color:#5b6f8f}' +
      '#vbar{position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:55;display:none;align-items:center;flex-wrap:wrap;gap:8px 10px;background:#0a2a6bee;color:#fff;border-radius:26px;padding:8px 10px 10px 16px;font-size:13px;min-width:min(520px,92vw);box-shadow:0 10px 30px #0006}#vbar.on{display:flex}#vbp{display:block;flex:0 0 100%;order:5;height:5px;border-radius:5px;background:#ffffff30;overflow:hidden;margin-top:2px}#vbp b{display:block;height:100%;width:0;border-radius:5px;background:linear-gradient(90deg,#36b4ff,#8fe6ff);transition:width .5s ease}#vbp.wait b{animation:vbw 1.1s ease-in-out infinite alternate}@keyframes vbw{from{margin-left:0;width:30%}to{margin-left:70%;width:30%}}#vbt{flex:1;min-width:0}#vbar button{border:0;border-radius:999px;background:#ffffff26;color:#fff;font:700 12px inherit;font-family:inherit;padding:7px 14px;cursor:pointer}' +
      '.rvt{transition:opacity .6s ease,transform .6s ease}.rvh{opacity:0!important;transform:translateY(1.6cqw) scale(.985)!important}' +
      'body.vid .bar,body.vid .prog,body.vid .ctl,body.vid .notes,body.vid #vbar,body.vid #edp{display:none!important}body.vid .wrap{padding:0!important;margin:0!important}body.vid{background:#000}';
    document.head.appendChild(st1);
    var ic = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4l14 8-14 8z"/></svg>';
    var b = document.createElement('button'); b.id = 'vbtn'; b.type = 'button'; b.innerHTML = ic + 'Thuyết minh';
    var dl = document.querySelector('.bar .dl'); dl.parentNode.insertBefore(b, dl);
    var d = document.createElement('div'); d.id = 'vp'; d.innerHTML = '<div class="box"><button class="x" id="vx" type="button" aria-label="Đóng">×</button><h3>Thuyết trình có lồng tiếng</h3><p>Tự đọc lời thuyết minh và chuyển từng slide, như một giảng viên đang giảng.</p>' +
      '<label for="vg">Giọng đọc</label><select id="vg"><option value="female">Giọng nữ</option><option value="male">Giọng nam</option></select>' +
      '<label for="vac">Vùng miền</label><select id="vac"><option value="bac" selected>Miền Bắc (chuẩn)</option><option value="nam">Miền Nam</option><option value="trung">Miền Trung</option></select>' +
      '<div id="vhint" style="font-size:12px;color:#5b6f8f;margin-top:6px"></div>' +
      '<label for="vr">Tốc độ đọc</label><select id="vr"><option value="0.88">Chậm, dễ ghi chép</option><option value="0.96" selected>Vừa (chuẩn bài giảng)</option><option value="1.08">Nhanh</option></select>' +
      '<div class="row"><button class="pri" id="vplay" type="button">Phát từ slide đang xem</button></div>' +
      '<div id="vadm" style="display:none"><div class="sep"></div><div class="hd">Dành cho quản trị</div>' +
      '<div class="row"><button id="vnar" type="button">Soạn lời thuyết minh bằng AI</button></div>' +
      '<div class="row"><button class="pri" id="vrec" type="button">Quay video thuyết minh</button></div>' +
      '<p style="margin-top:10px">Khi quay, trình duyệt sẽ hỏi chia sẻ: chọn thẻ <b>Tab này</b> (Chrome hoặc Edge trên máy tính). Giữ nguyên thẻ này đến khi video tải về, lúc quay không chuyển sang thẻ khác. Video có tiếng sẽ tự tải xuống khi hết bài.</p></div>' +
      '<div id="vs"></div></div>';
    document.body.appendChild(d);
    var bar = document.createElement('div'); bar.id = 'vbar'; bar.innerHTML = '<span id="vbt">Đang thuyết trình</span><button id="vpa" type="button">Tạm dừng</button><button id="vst" type="button">Dừng</button><i id="vbp"><b></b></i>'; document.body.appendChild(bar);
  }
  function say(t, err, pct){ var e = $('vs'); e.className = err ? 'err' : ''; var busy = !err && String(t) !== '' && !/^(Xong|Đã |Hoàn|Video đã)/i.test(String(t)); var tx = String(t); if (busy) tx = tx.replace(/\s*(…|\.\.\.)\s*$/, ''); e.innerHTML = (busy ? '<u class="spin"></u>' : '') + tx + (busy && /(…|\.\.\.)\s*$/.test(String(t)) ? '<em><b>.</b><b>.</b><b>.</b></em>' : '') + (pct != null ? '<i><b style="width:' + Math.round(pct * 100) + '%"></b></i>' : (busy ? '<i class="ind"><b></b></i>' : '')); }
  function wait(ms, token){ return new Promise(function(r){ var t0 = Date.now(); (function tick(){ if (token !== st.token || Date.now() - t0 >= ms) return r(); setTimeout(tick, 120); })(); }); }
  // Giọng máy chủ (tự nhiên hơn): tải trước câu kế tiếp trong lúc đang đọc câu hiện tại
  var cache = {};
  function srvAudio(text){
    var key = text + '|' + $('vg').value + '|' + $('vr').value + '|' + $('vac').value;
    if (!cache[key]) cache[key] = api({ op: 'tts', text: text, voice: $('vg').value, rate: parseFloat($('vr').value) || 1, accent: $('vac').value }).then(function(j){ if (!j || !j.ok) throw new Error('tts'); var bin = atob(j.b64), u8 = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); return URL.createObjectURL(new Blob([u8], { type: j.mime || 'audio/mpeg' })); });
    cache[key].catch(function(){ delete cache[key]; });
    return cache[key];
  }
  function playUrl(url, token, onStart){ return new Promise(function(res){ var a = new Audio(url); st.audio = a; a.onloadedmetadata = function(){ onStart && onStart(a.duration * 1000); onStart = null; }; a.onended = a.onerror = function(){ res(); }; var t = setInterval(function(){ if (token !== st.token) { clearInterval(t); try { a.pause(); } catch (e) {} res(); } else if (st.paused && !a.paused) a.pause(); else if (!st.paused && a.paused && !a.ended) a.play().catch(function(){}); }, 150); a.addEventListener('ended', function(){ clearInterval(t); }); a.play().catch(function(){ clearInterval(t); res(); }); }); }
  // Đọc cả slide bằng MỘT lần gọi: giọng liền mạch, không ngắt giữa các câu, không đổi chất giọng; ý hiện theo tỉ lệ độ dài câu
  async function speakSlide(text, segs, grp, token){
    var url = null;
    for (var tr = 0; tr < 3 && !url && token === st.token; tr++) { try { url = await srvAudio(text); } catch (e) { await wait(2000 * (tr + 1), token); } }
    if (token !== st.token) return true;
    if (!url) return false;
    var tot = segs.join(' ').length || 1;
    await playUrl(url, token, function(ms){ setBar(st.k, st.n, false); var acc = 0; segs.forEach(function(sg, si){ var t0 = ms * acc / tot, len = ms * sg.length / tot; acc += sg.length; setTimeout(function(){ if (token === st.token) revealSeg(grp[si] || [], len, token); }, t0); }); });
    return true;
  }
  function fail(msg){ stop(); $('vp').classList.add('on'); if (C.canEdit()) $('vadm').style.display = ''; say(msg, true); }
  function setBar(k, n, wait){ var p = $('vbp'); $('vbt').textContent = 'Slide ' + (k + 1) + ' / ' + n + (wait ? ' · đang tạo giọng đọc…' : ' · ' + Math.round((k + 1) * 100 / n) + '%'); p.classList.toggle('wait', !!wait); p.firstChild.style.width = wait ? '' : Math.round((k + 1) * 100 / n) + '%'; if (wait) p.firstChild.style.width = '30%'; }
  async function playLive(from){
    var token = ++st.token; st.on = true; $('vbar').classList.add('on'); $('vp').classList.remove('on');
    var cf = null; try { cf = await api({ op: 'tts', text: '' }); } catch (e) { cf = null; }
    if (!cf || !cf.ok || !cf.configured) return fail('Hệ thống chưa có giọng đọc AI. Cần thêm khoá giọng đọc (ví dụ GEMINI_API_KEY) vào cấu hình Azure, rồi tải lại trang.');
    var n = C.deck().slides.length;
    for (var k = from; k < n; k++) {
      if (token !== st.token) return;
      C.go(k); setBar(k, n, true); st.n = n; st.k = k;
      var s = C.deck().slides[k], t = narText(s), els = prep(s), segs = segsOf(t), nx = C.deck().slides[k + 1];
      if (nx) { var nt = narText(nx); if (nt) srvAudio(nt).catch(function(){}); } // tải trước slide kế tiếp trong lúc đang đọc
      var okSeg = await speakSlide(t, segs, groups(els, segs.length), token); if (!okSeg && token === st.token) return fail('Giọng đọc AI đang lỗi hoặc bị giới hạn lượt gọi. Đợi một phút rồi bấm Phát lại từ slide ' + (k + 1) + '.'); if (token === st.token) els.forEach(function(e){ e.classList.remove('rvh'); });
      await wait(holdMs(s, t), token);
      while (st.paused && token === st.token) await wait(200, token);
    }
    if (token === st.token) stop();
  }
  function stop(){ showAll(); st.token++; st.on = false; st.paused = false; $('vbar').classList.remove('on'); $('vpa').textContent = 'Tạm dừng'; }

  // ----- AI soạn lời thuyết minh
  function api(body){ return fetch('/api/ai-deck', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'livotec' }, body: JSON.stringify(body) }).then(function(r){ return r.json().catch(function(){ return null; }); }); }
  function narrate(){
    var b = $('vnar'); b.disabled = true; say('AI đang soạn lời thuyết minh cho từng slide, khoảng một đến hai phút…');
    api({ op: 'narrate', id: C.id }).then(function(j){
      b.disabled = false;
      if (!j || !j.ok) { say((j && j.error) || 'Không soạn được, thử lại.', true); return; }
      C.deck().slides.forEach(function(s, k){ if (j.nars[k]) s.nar = j.nars[k]; });
      say('Đã soạn xong ' + j.nars.filter(Boolean).length + ' lời thuyết minh và lưu vào bài. Bạn có thể đọc và sửa từng lời trong "Sửa slide".');
    }).catch(function(){ b.disabled = false; say('Không kết nối được máy chủ.', true); });
  }

  // ----- quay video: giọng máy chủ + ghi tab
  async function fetchAudio(ac, text, voiceName, rate){
    var last = '';
    for (var tr = 0; tr < 2; tr++) {
      var j = await api({ op: 'tts', text: text, voice: voiceName, rate: rate, accent: $('vac').value });
      if (j && j.ok) { var bin = atob(j.b64), u8 = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); return await ac.decodeAudioData(u8.buffer); }
      if (j && j.detail) last = j.detail;
      if (j && j.code === 503) throw new Error('Hệ thống chưa cấu hình giọng đọc (cần khoá Azure Speech hoặc OpenAI).');
    }
    throw new Error('Không tạo được giọng đọc cho một slide, thử lại.' + (last ? ' [' + last + ']' : ''));
  }
  function pickMime(){ var L = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']; for (var i = 0; i < L.length; i++) if (window.MediaRecorder && MediaRecorder.isTypeSupported(L[i])) return L[i]; return ''; }
  async function record(){
    var btn = $('vrec'); btn.disabled = true;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia || !window.MediaRecorder) { say('Trình duyệt này chưa hỗ trợ quay video. Hãy dùng Chrome hoặc Edge trên máy tính.', true); btn.disabled = false; return; }
    var deck = C.deck(), n = deck.slides.length, AC = window.AudioContext || window.webkitAudioContext, ac = new AC(), bufs = [], texts = [], vname = $('vg').value, rate = parseFloat($('vr').value) || 1;
    try {
      var cfg = await api({ op: 'tts', text: '' }); if (!cfg || !cfg.ok) throw new Error('Không kiểm tra được giọng đọc.'); if (!cfg.configured) throw new Error('Hệ thống chưa cấu hình giọng đọc (cần khoá Azure Speech hoặc OpenAI).');
      for (var k = 0; k < n; k++) { texts[k] = narText(deck.slides[k]); say('Đang tạo giọng đọc slide ' + (k + 1) + ' / ' + n + '…', false, k / n); bufs[k] = texts[k] ? await fetchAudio(ac, texts[k], vname, rate) : null; }
    } catch (e) { say(e.message || 'Có lỗi khi tạo giọng đọc.', true); btn.disabled = false; return; }
    say('Chọn <b>Tab này</b> trong hộp thoại chia sẻ của trình duyệt để bắt đầu quay.');
    var disp; try { disp = await navigator.mediaDevices.getDisplayMedia({ video: { displaySurface: 'browser', frameRate: 30 }, audio: false, preferCurrentTab: true, selfBrowserSurface: 'include', surfaceSwitching: 'exclude' }); }
    catch (e) { say('Bạn đã huỷ chia sẻ, chưa quay video.', true); btn.disabled = false; return; }
    var vt = disp.getVideoTracks()[0];
    try { if (window.CropTarget && vt.cropTo) { var ct = await CropTarget.fromElement(C.stageEl()); await vt.cropTo(ct); } } catch (e) { /* không cắt được thì quay cả khung, đã ẩn thanh điều khiển */ }
    var dest = ac.createMediaStreamDestination(), out = new MediaStream([vt].concat(dest.stream.getAudioTracks()));
    var mime = pickMime(), rec = new MediaRecorder(out, mime ? { mimeType: mime, videoBitsPerSecond: 6e6, audioBitsPerSecond: 128e3 } : {}), parts = [];
    rec.ondataavailable = function(e){ if (e.data && e.data.size) parts.push(e.data); };
    var done = new Promise(function(r){ rec.onstop = r; }), token = ++st.token; st.rec = true;
    var aborted = false; vt.onended = function(){ aborted = true; st.token++; };
    $('vp').classList.remove('on'); document.body.classList.add('vid'); C.fit(); await wait(600, token); await ac.resume();
    rec.start(1000);
    for (var q = 0; q < n && !aborted; q++) {
      C.go(q); await wait(500, token);
      var s = deck.slides[q], dur = 0, els = prep(s);
      if (bufs[q]) {
        var src = ac.createBufferSource(); src.buffer = bufs[q]; src.connect(dest); src.connect(ac.destination); src.start(); dur = bufs[q].duration * 1000;
        var segs = segsOf(texts[q]), grp = groups(els, segs.length), tot = segs.join(' ').length || 1, acc = 0;
        segs.forEach(function(sg, si){ var t0 = dur * acc / tot, len = dur * sg.length / tot; acc += sg.length; setTimeout(function(){ if (token === st.token) revealSeg(grp[si] || [], len, token); }, t0); });
      } else showAll();
      await wait(Math.max(dur, 2500) + holdMs(s, texts[q]), token); els.forEach(function(e){ e.classList.remove('rvh'); });
    }
    await wait(500, token); try { rec.stop(); } catch (e) {} await done; try { vt.stop(); } catch (e) {}
    showAll(); document.body.classList.remove('vid'); C.fit(); st.rec = false; btn.disabled = false; try { ac.close(); } catch (e) {}
    if (!parts.length) { say('Không ghi được hình, thử lại.', true); return; }
    var ext = /mp4/.test(rec.mimeType) ? 'mp4' : 'webm', blob = new Blob(parts, { type: rec.mimeType || 'video/webm' }), a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = (String(deck.title || 'Bai giang').replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 80) || 'Bai giang') + '.' + ext; document.body.appendChild(a); a.click(); a.remove();
    $('vp').classList.add('on'); say(aborted ? 'Quay bị dừng giữa chừng, video lưu phần đã quay.' : 'Đã quay xong. Video đã tải về máy (.' + ext + ').');
  }

  window.KHVideo = { init: function(o){
    C = o; css();
    $('vbtn').onclick = function(){ $('vp').classList.add('on'); say(''); $('vhint').textContent = ''; if (C.canEdit()) $('vadm').style.display = ''; api({ op: 'tts', text: '' }).then(function(j){ var N = { gemini: 'Gemini (Google)', 'azure-speech': 'Azure Speech', 'azure-openai': 'Azure OpenAI', openai: 'OpenAI' }; $('vhint').textContent = j && j.ok && j.configured ? 'Giọng đọc AI: ' + (j.providers && j.providers.length ? j.providers.map(function(x, q){ return (q ? 'dự phòng ' : '') + (N[x] || x); }).join(', ') : (N[j.provider] || j.provider)) : 'Chưa có giọng đọc AI. Cần thêm khoá (ví dụ GEMINI_API_KEY) vào cấu hình Azure.'; }).catch(function(){}); };
    $('vx').onclick = function(){ $('vp').classList.remove('on'); };
    $('vp').addEventListener('click', function(e){ if (e.target === $('vp') && !st.rec) $('vp').classList.remove('on'); });
    $('vplay').onclick = function(){ playLive(C.cur()); };
    $('vst').onclick = stop;
    $('vpa').onclick = function(){ st.paused = !st.paused; $('vpa').textContent = st.paused ? 'Tiếp tục' : 'Tạm dừng'; };
    $('vnar').onclick = narrate; $('vrec').onclick = record;
    var m = $('dlm'); if (m && C.canEdit()) { var vb = document.createElement('button'); vb.type = 'button'; vb.id = 'dlVid'; vb.innerHTML = '<span>Video có lồng tiếng<small>Tự tạo giọng đọc AI, quay và tải về (.mp4)</small></span>'; m.appendChild(vb); vb.onclick = function(){ m.classList.remove('on'); if (st.rec) return; $('vp').classList.add('on'); $('vadm').style.display = ''; say('Đang chuẩn bị video…'); record(); }; }
  } };
})();
