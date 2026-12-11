/* Báo thao tác của người dùng về nhật ký (api/track). Dùng: KTrack.send('sanpham','search','', 'bình nước nóng'). Không bao giờ làm lỗi trang. */
(function(){
  var last = {};
  function send(page, action, target, detail){
    try {
      var k = page + '|' + action + '|' + target + '|' + detail, now = Date.now();
      if (last[k] && now - last[k] < 1500) return; last[k] = now;
      var body = JSON.stringify({ page: page, action: action, target: String(target || '').slice(0, 120), detail: String(detail || '').slice(0, 200) });
      fetch('/api/track', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'livotec' }, body: body, keepalive: true, credentials: 'same-origin' }).catch(function(){});
    } catch (e) {}
  }
  window.KTrack = { send: send };
})();
