/* Dòng chữ "Hành trình tri thức bắt đầu từ đây." dưới ô nhập mã đề: tự viết ra từ trái sang phải khi người dùng bấm vào ô nhập.
   Dùng đúng hình thiết kế (hanhtrinh.png): bóng mờ nằm sẵn, nét mực hiện dần theo mép quét nghiêng, cuối cùng là máy bay giấy. */
(function(){
  'use strict';
  var host = document.getElementById('hwr'), input = document.getElementById('inExam');
  if (!host) return;
  var SRC = '/kiemtra/hanhtrinh.png?v=1';
  host.innerHTML = '';
  var ghost = new Image(), ink = new Image();
  ghost.src = SRC; ghost.alt = ''; ghost.setAttribute('aria-hidden', 'true'); ink.src = SRC; ink.alt = 'Hành trình tri thức bắt đầu từ đây.';
  var base = 'display:block;width:100%;height:auto;';
  ghost.style.cssText = base + 'opacity:.12';
  ink.style.cssText = base + 'position:absolute;left:0;top:0;-webkit-mask-repeat:no-repeat;mask-repeat:no-repeat';
  host.style.position = 'relative';
  host.appendChild(ghost); host.appendChild(ink);
  var SOFT = 7; // độ mềm của mép quét (% chiều rộng)
  function setP(p) { // p: 0..100 (vị trí mép quét)
    var m = 'linear-gradient(100deg,#000 ' + (p - SOFT) + '%,rgba(0,0,0,0) ' + p + '%)';
    ink.style.webkitMaskImage = m; ink.style.maskImage = m;
  }
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches, raf = 0, played = false;
  setP(-SOFT);
  // tốc độ: chữ viết chậm rãi, đoạn cuối (máy bay) lướt nhanh hơn
  function ease(k) { return k < .86 ? (k / .86) * .8 : .8 + ((k - .86) / .14) * .2; }
  function play() {
    if (raf) cancelAnimationFrame(raf);
    played = true;
    if (reduce) { setP(120); return; }
    var t0 = 0, DUR = 3600;
    function step(now) {
      if (!t0) t0 = now;
      var k = Math.min(1, (now - t0) / DUR), e = ease(k);
      setP(-SOFT + e * (100 + SOFT + 22));
      if (k < 1) raf = requestAnimationFrame(step); else { setP(130); raf = 0; }
    }
    setP(-SOFT); raf = requestAnimationFrame(step);
  }
  window.hwrPlay = play;
  if (input) { input.addEventListener('focus', function(){ if (!played) play(); }); input.addEventListener('pointerdown', function(){ if (!played) play(); }); }
  host.addEventListener('click', function(){ if (input) input.focus(); play(); });
})();
