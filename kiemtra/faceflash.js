/* Chớp sáng màu để kiểm tra người thật: màn hình nháy lần lượt các màu theo thứ tự ngẫu nhiên do máy chủ cấp, camera ghi lại ánh sáng
   phản chiếu trên mặt. Người dùng chỉ cần nhìn thẳng khoảng 2 giây. Gửi 4 ảnh rất nhỏ (vùng giữa khung hình) để máy chủ tự đo lại. */
(function(){
  var COL = { r:'#ff0000', g:'#00ff00', b:'#0000ff' };
  function sleep(ms){ return new Promise(function(r){ setTimeout(r, ms); }); }
  function grab(v){
    var vw = v.videoWidth || 320, vh = v.videoHeight || 320, w = Math.round(vw * .5), h = Math.round(vh * .5);
    var c = document.createElement('canvas'); c.width = 40; c.height = 40;
    c.getContext('2d').drawImage(v, Math.round((vw - w) / 2), Math.round((vh - h) / 2), w, h, 0, 0, 40, 40);
    return c.toDataURL('image/jpeg', .85);
  }
  // seq: ví dụ ['g','r','b'] (máy chủ cấp). Trả về { frames:[ảnh nền tối, ảnh theo từng màu] } hoặc null nếu không chạy được.
  async function run(v, seq){
    if (!v || !seq || seq.length !== 3 || !v.videoWidth) return null;
    var o = document.createElement('div');
    o.setAttribute('aria-live', 'polite');
    o.style.cssText = 'position:fixed;inset:0;z-index:2147483000;background:#000;display:flex;align-items:flex-end;justify-content:center;padding:0 20px calc(28px + env(safe-area-inset-bottom));pointer-events:none';
    o.innerHTML = '<div style="color:#fff;font:700 16px/1.4 system-ui,sans-serif;text-align:center;text-shadow:0 1px 5px #000,0 0 2px #000">Giữ yên, nhìn thẳng vào máy ảnh</div>';
    document.body.appendChild(o);
    var frames = [];
    try {
      await sleep(450); frames.push(grab(v));
      for (var i = 0; i < 3; i++){ o.style.background = COL[seq[i]]; await sleep(420); frames.push(grab(v)); await sleep(60); }
    } catch (e) { frames = []; }
    o.remove();
    return frames.length === 4 ? { frames: frames } : null;
  }
  window.FaceFlash = { run: run };
})();
