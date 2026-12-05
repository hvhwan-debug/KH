// Thuyết trình có lồng tiếng và xuất video. window.KHVideo.init({ deck, go, cur, esc, id, canEdit, stageEl, fit, fitCur })
// - Phát: giọng trình duyệt (speechSynthesis), tự chuyển slide khi đọc xong. Ai cũng dùng được.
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
  var BODY = { section: '.claim', arg: '.claim, .ar', steps: '.s', compare: '.c li', poll: '.pb, .phint', goal: '.gl', agenda: '.ag', grid: '.g', content: '.tx li', end: 'ul li', stat: '.cap, ul li', table: 'tbody tr', quote: '.sub', title: '.sub', thanks: '.sub', qr: '.qs > div' };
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
      '#vs{margin-top:12px;font-size:13px;color:#0a2a6b;min-height:20px;line-height:1.45}#vs.err{color:#c4391a}#vs i{display:block;height:6px;border-radius:6px;background:#e3edfb;margin-top:8px;overflow:hidden}#vs i b{display:block;height:100%;width:0;background:linear-gradient(90deg,#0560d8,#36b4ff);transition:width .3s}' +
      '#vp .x{float:right;border:0;background:none;font-size:22px;line-height:1;cursor:pointer;color:#5b6f8f}' +
      '#vbar{position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:55;display:none;align-items:center;gap:10px;background:#0a2a6bee;color:#fff;border-radius:999px;padding:8px 10px 8px 16px;font-size:13px;box-shadow:0 10px 30px #0006}#vbar.on{display:flex}#vbar button{border:0;border-radius:999px;background:#ffffff26;color:#fff;font:700 12px inherit;font-family:inherit;padding:7px 14px;cursor:pointer}' +
      '.rvt{transition:opacity .6s ease,transform .6s ease}.rvh{opacity:0!important;transform:translateY(1.6cqw) scale(.985)!important}' +
      'body.vid .bar,body.vid .prog,body.vid .ctl,body.vid .notes,body.vid #vbar,body.vid #edp{display:none!important}body.vid .wrap{padding:0!important;margin:0!important}body.vid{background:#000}';
    document.head.appendChild(st1);
    var ic = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4l14 8-14 8z"/></svg>';
    var b = document.createElement('button'); b.id = 'vbtn'; b.type = 'button'; b.innerHTML = ic + 'Thuyết minh';
    var dl = document.querySelector('.bar .dl'); dl.parentNode.insertBefore(b, dl);
    var d = document.createElement('div'); d.id = 'vp'; d.innerHTML = '<div class="box"><button class="x" id="vx" type="button" aria-label="Đóng">×</button><h3>Thuyết trình có lồng tiếng</h3><p>Tự đọc lời thuyết minh và chuyển từng slide, như một giảng viên đang giảng.</p>' +
      '<label for="vg">Giọng đọc (khi hệ thống có giọng máy chủ)</label><select id="vg"><option value="female">Giọng nữ</option><option value="male">Giọng nam</option></select>' +
      '<label for="vv">Giọng trình duyệt (dự phòng)</label><select id="vv"></select><div id="vhint" style="font-size:12px;color:#5b6f8f;margin-top:4px"></div>' +
      '<label for="vr">Tốc độ đọc</label><select id="vr"><option value="0.9">Chậm</option><option value="1" selected>Vừa</option><option value="1.12">Nhanh</option></select>' +
      '<div class="row"><button class="pri" id="vplay" type="button">Phát từ slide đang xem</button></div>' +
      '<div id="vadm" style="display:none"><div class="sep"></div><div class="hd">Dành cho quản trị</div>' +
      '<div class="row"><button id="vnar" type="button">Soạn lời thuyết minh bằng AI</button></div>' +
      '<div class="row"><button class="pri" id="vrec" type="button">Quay video thuyết minh</button></div>' +
      '<p style="margin-top:10px">Khi quay, trình duyệt sẽ hỏi chia sẻ: chọn thẻ <b>Tab này</b> (Chrome hoặc Edge trên máy tính). Giữ nguyên thẻ này đến khi video tải về, lúc quay không chuyển sang thẻ khác. Video có tiếng sẽ tự tải xuống khi hết bài.</p></div>' +
      '<div id="vs"></div></div>';
    document.body.appendChild(d);
    var bar = document.createElement('div'); bar.id = 'vbar'; bar.innerHTML = '<span id="vbt">Đang thuyết trình</span><button id="vpa" type="button">Tạm dừng</button><button id="vst" type="button">Dừng</button>'; document.body.appendChild(bar);
  }
  function say(t, err, pct){ var e = $('vs'); e.className = err ? 'err' : ''; e.innerHTML = t + (pct != null ? '<i><b style="width:' + Math.round(pct * 100) + '%"></b></i>' : ''); }
  function voices(){
    var sel = $('vv'), vs = (window.speechSynthesis && speechSynthesis.getVoices()) || [], vi = vs.filter(function(v){ return /^vi/i.test(v.lang); }).sort(function(a, b){ var q = function(v){ return /natural|neural/i.test(v.name) ? 0 : /online|google/i.test(v.name) ? 1 : 2; }; return q(a) - q(b); });
    sel.innerHTML = vi.length ? vi.map(function(v){ return '<option value="' + C.esc(v.name) + '">' + C.esc(v.name.replace(/Microsoft |Google /, '')) + '</option>'; }).join('') : '<option value="">Không có giọng tiếng Việt trên thiết bị này</option>';
  }
  function voice(){ var n = $('vv').value, vs = (window.speechSynthesis && speechSynthesis.getVoices()) || []; return vs.filter(function(v){ return v.name === n; })[0] || vs.filter(function(v){ return /^vi/i.test(v.lang); })[0] || null; }
  function natural(){ var v = voice(); return !!v && /natural|neural/i.test(v.name); }

  // ----- phát bằng giọng trình duyệt
  function chunks(t){ var out = [], cur = ''; String(t).split(/(?<=[.!?:;])\s+/).forEach(function(p){ if ((cur + ' ' + p).length > 170 && cur) { out.push(cur); cur = p; } else cur = cur ? cur + ' ' + p : p; }); if (cur) out.push(cur); return out; }
  function speak(text, token){
    return new Promise(function(res){
      var v = voice(), rate = parseFloat($('vr').value) || 1;
      if (!window.speechSynthesis || !v) { var ms = Math.max(2500, text.split(/\s+/).length * 380 / rate); setTimeout(res, ms); return; } // không có giọng: chạy theo thời gian đọc ước tính
      var q = chunks(text), k = 0;
      (function next(){
        if (token !== st.token) return res();
        if (k >= q.length) return res();
        var u = new SpeechSynthesisUtterance(sayVi(q[k++])); u.voice = v; u.lang = v.lang || 'vi-VN'; u.rate = rate;
        u.onend = next; u.onerror = function(){ next(); };
        speechSynthesis.speak(u);
      })();
    });
  }
  function wait(ms, token){ return new Promise(function(r){ var t0 = Date.now(); (function tick(){ if (token !== st.token || Date.now() - t0 >= ms) return r(); setTimeout(tick, 120); })(); }); }
  // Giọng máy chủ (tự nhiên hơn): tải trước câu kế tiếp trong lúc đang đọc câu hiện tại
  var cache = {};
  function srvAudio(text){
    var key = text + '|' + $('vg').value + '|' + $('vr').value;
    if (!cache[key]) cache[key] = api({ op: 'tts', text: text, voice: $('vg').value, rate: parseFloat($('vr').value) || 1 }).then(function(j){ if (!j || !j.ok) throw new Error('tts'); var bin = atob(j.b64), u8 = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); return URL.createObjectURL(new Blob([u8], { type: j.mime || 'audio/mpeg' })); });
    cache[key].catch(function(){ delete cache[key]; });
    return cache[key];
  }
  function playUrl(url, token, onStart){ return new Promise(function(res){ var a = new Audio(url); st.audio = a; a.onloadedmetadata = function(){ onStart && onStart(a.duration * 1000); onStart = null; }; a.onended = a.onerror = function(){ res(); }; var t = setInterval(function(){ if (token !== st.token) { clearInterval(t); try { a.pause(); } catch (e) {} res(); } else if (st.paused && !a.paused) a.pause(); else if (!st.paused && a.paused && !a.ended) a.play().catch(function(){}); }, 150); a.addEventListener('ended', function(){ clearInterval(t); }); a.play().catch(function(){ clearInterval(t); res(); }); }); }
  async function speakSegs(segs, grp, token){
    if (st.srv) {
      var ok = true;
      try { srvAudio(segs[0]); } catch (e) {}
      for (var n = 0; n < segs.length && ok; n++) {
        if (token !== st.token) return;
        try { var url = await srvAudio(segs[n]); if (segs[n + 1]) srvAudio(segs[n + 1]); await playUrl(url, token, function(ms){ revealSeg(grp[n] || [], ms, token); }); }
        catch (e) { ok = false; st.srv = false; var rest = segs.slice(n), rg = grp.slice(n); await speakBrowser(rest, rg, token); }
      }
      return;
    }
    return speakBrowser(segs, grp, token);
  }
  async function speakBrowser(segs, grp, token){
    var rate = parseFloat($('vr').value) || 1;
    for (var i = 0; i < segs.length; i++) {
      if (token !== st.token) return;
      revealSeg(grp[i] || [], segs[i].length * 70 / rate, token);
      await speak(segs[i], token);
    }
  }
  async function playLive(from){
    var token = ++st.token; st.on = true; $('vbar').classList.add('on'); $('vp').classList.remove('on');
    if (st.srvFor !== 1) { try { var cf = await api({ op: 'tts', text: '' }); st.srv = !!(cf && cf.ok && cf.configured); } catch (e) { st.srv = false; } st.srvFor = 1; }
    try { speechSynthesis.cancel(); } catch (e) {}
    var n = C.deck().slides.length;
    for (var k = from; k < n; k++) {
      if (token !== st.token) return;
      C.go(k); $('vbt').textContent = 'Slide ' + (k + 1) + ' / ' + n;
      var s = C.deck().slides[k], t = narText(s), els = prep(s), segs = segsOf(t);
      await speakSegs(segs, groups(els, segs.length), token); if (token === st.token) els.forEach(function(e){ e.classList.remove('rvh'); });
      await wait(holdMs(s, t), token);
      while (st.paused && token === st.token) await wait(200, token);
    }
    if (token === st.token) stop();
  }
  function stop(){ showAll(); st.token++; st.on = false; st.paused = false; try { speechSynthesis.cancel(); } catch (e) {} $('vbar').classList.remove('on'); $('vpa').textContent = 'Tạm dừng'; }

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
    for (var tr = 0; tr < 2; tr++) {
      var j = await api({ op: 'tts', text: text, voice: voiceName, rate: rate });
      if (j && j.ok) { var bin = atob(j.b64), u8 = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); return await ac.decodeAudioData(u8.buffer); }
      if (j && j.code === 503) throw new Error('Hệ thống chưa cấu hình giọng đọc (cần khoá Azure Speech hoặc OpenAI). Bạn vẫn có thể dùng nút "Phát" với giọng trình duyệt.');
    }
    throw new Error('Không tạo được giọng đọc cho một slide, thử lại.');
  }
  function pickMime(){ var L = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']; for (var i = 0; i < L.length; i++) if (window.MediaRecorder && MediaRecorder.isTypeSupported(L[i])) return L[i]; return ''; }
  async function record(){
    var btn = $('vrec'); btn.disabled = true;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia || !window.MediaRecorder) { say('Trình duyệt này chưa hỗ trợ quay video. Hãy dùng Chrome hoặc Edge trên máy tính.', true); btn.disabled = false; return; }
    var deck = C.deck(), n = deck.slides.length, AC = window.AudioContext || window.webkitAudioContext, ac = new AC(), bufs = [], texts = [], vname = $('vg').value, rate = parseFloat($('vr').value) || 1;
    try {
      var cfg = await api({ op: 'tts', text: '' }); if (!cfg || !cfg.ok) throw new Error('Không kiểm tra được giọng đọc.'); if (!cfg.configured) throw new Error('Hệ thống chưa cấu hình giọng đọc (cần khoá Azure Speech hoặc OpenAI). Bạn vẫn có thể dùng nút "Phát" với giọng trình duyệt.');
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
    C = o; css(); if (window.speechSynthesis) { voices(); speechSynthesis.onvoiceschanged = voices; } else voices();
    $('vbtn').onclick = function(){ $('vp').classList.add('on'); say(''); $('vhint').textContent = natural() ? 'Đang dùng giọng tự nhiên của trình duyệt.' : 'Giọng này của thiết bị nghe còn máy móc. Dùng Microsoft Edge để có giọng tiếng Việt tự nhiên (HoaiMy, NamMinh) miễn phí.'; if (C.canEdit()) $('vadm').style.display = ''; };
    $('vx').onclick = function(){ $('vp').classList.remove('on'); };
    $('vp').addEventListener('click', function(e){ if (e.target === $('vp') && !st.rec) $('vp').classList.remove('on'); });
    $('vplay').onclick = function(){ playLive(C.cur()); };
    $('vst').onclick = stop;
    $('vpa').onclick = function(){ st.paused = !st.paused; try { if (st.paused) speechSynthesis.pause(); else speechSynthesis.resume(); } catch (e) {} $('vpa').textContent = st.paused ? 'Tiếp tục' : 'Tạm dừng'; };
    $('vnar').onclick = narrate; $('vrec').onclick = record;
  } };
})();
