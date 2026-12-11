/* Đăng ký khuôn mặt cho người CHƯA có dữ liệu (Tra cứu sản phẩm / Học liệu): nhập thông tin -> quét mặt -> gửi đơn chờ quản trị viên duyệt (/api/sanpham-apply). */
(function(){
  var go = document.getElementById('gGo'); if (!go) return;
  var E = function(s){ return String(s == null ? '' : s).replace(/[&<>"]/g, function(c){ return { '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;' }[c]; }); };
  var st = document.createElement('style');
  st.textContent = '.fa-link{display:block;margin:14px auto 0;background:none;border:0;color:#1d5fe0;font:inherit;font-size:14px;font-weight:600;text-decoration:underline;cursor:pointer;padding:6px}' +
    '.fa-bg{position:fixed;inset:0;z-index:99990;background:rgba(10,20,45,.55);display:flex;align-items:center;justify-content:center;padding:16px}' +
    '.fa-box{background:#fff;color:#14233f;border-radius:18px;max-width:420px;width:100%;max-height:92vh;overflow:auto;padding:22px 20px;box-shadow:0 20px 60px rgba(0,0,0,.35);text-align:left}' +
    '.fa-box h2{margin:0 0 6px;font-size:20px}.fa-box p{margin:0 0 12px;font-size:14px;line-height:1.55;color:#48587a}' +
    '.fa-box label{display:block;font-size:13px;font-weight:600;margin:10px 0 4px}.fa-box input{width:100%;box-sizing:border-box;font:inherit;font-size:15px;padding:10px 12px;border:1px solid #cdd7ea;border-radius:10px}' +
    '.fa-err{margin-top:10px;padding:9px 12px;border-radius:10px;background:rgba(255,76,76,.12);color:#b42020;font-size:13.5px}' +
    '.fa-row{display:flex;gap:10px;margin-top:16px}.fa-row button{flex:1;font:inherit;font-size:15px;font-weight:700;padding:12px;border-radius:12px;border:1px solid #cdd7ea;background:#fff;color:#14233f;cursor:pointer}.fa-row .p{background:#1d5fe0;border-color:#1d5fe0;color:#fff}';
  document.head.appendChild(st);
  var b = document.createElement('button'); b.type = 'button'; b.className = 'fa-link'; b.textContent = 'Chưa có khuôn mặt trong hệ thống? Đăng ký';
  go.parentNode.insertBefore(b, go.nextSibling);
  var bg;
  function close(){ if (bg && bg.parentNode) bg.parentNode.removeChild(bg); bg = null; }
  function form(err, v){
    v = v || {}; close();
    bg = document.createElement('div'); bg.className = 'fa-bg';
    bg.innerHTML = '<div class="fa-box"><h2>Đăng ký nhận diện khuôn mặt</h2><p>Vui lòng cung cấp đầy đủ thông tin và thực hiện quét khuôn mặt để hoàn tất đăng ký.</p><p>Yêu cầu đăng ký sẽ được gửi đến Quản trị viên để kiểm tra và phê duyệt. Sau khi được phê duyệt, bạn có thể sử dụng tính năng nhận diện khuôn mặt để vào hệ thống như bình thường.</p>' +
      '<form id="faF" autocomplete="off"><label>Họ và tên</label><input id="faN" required maxlength="100" value="' + E(v.name) + '">' +
      '<label>Số điện thoại</label><input id="faP" required maxlength="20" inputmode="tel" value="' + E(v.phone) + '">' +
      '<label>Email</label><input id="faE" type="email" required maxlength="120" inputmode="email" value="' + E(v.email) + '">' +
      '<label>Chức danh / bộ phận</label><input id="faT" required maxlength="100" value="' + E(v.title) + '">' +
      '<label>Mã nhân viên (nếu đã có, không bắt buộc)</label><input id="faC" maxlength="30" autocapitalize="characters" value="' + E(v.code) + '">' +
      (err ? '<div class="fa-err">' + E(err) + '</div>' : '') +
      '<div class="fa-row"><button type="button" id="faX">Huỷ</button><button type="submit" class="p">Tiếp tục, quét mặt</button></div></form></div>';
    document.body.appendChild(bg);
    document.getElementById('faX').onclick = close;
    document.getElementById('faF').onsubmit = function(e){
      e.preventDefault();
      var vals = { name: faN.value.trim(), phone: faP.value.trim(), email: faE.value.trim(), title: faT.value.trim(), code: faC.value.trim() };
      if (!vals.name || !vals.phone || !vals.email || !vals.title) { form('Vui lòng điền đủ họ tên, số điện thoại, email và chức danh / bộ phận.', vals); return; }
      close();
      FaceHUD.open({ kicker:'AI FACE REGISTER', title:'Đăng ký nhận diện khuôn mặt', target:'Chờ quản trị viên duyệt',
        verify: function(photo, live){
          return fetch('/api/sanpham-apply', { method:'POST', credentials:'same-origin', headers:{ 'Content-Type':'application/json', 'X-Requested-With':'livotec' },
            body: JSON.stringify(Object.assign({ photo: photo, live: live || undefined }, vals)) }).then(function(r){ return r.json().catch(function(){ return { ok:false, error:'Lỗi máy chủ.' }; }); });
        },
        done: function(){ FaceHUD.close(); bg = document.createElement('div'); bg.className = 'fa-bg';
          bg.innerHTML = '<div class="fa-box"><h2>Đã gửi đăng ký</h2><p>Cảm ơn ' + E(vals.name) + '. Khuôn mặt và thông tin của bạn đã được gửi tới quản trị viên để duyệt. Sau khi được duyệt, bạn quay lại trang này và quét khuôn mặt để vào.</p><div class="fa-row"><button type="button" class="p" id="faOk">Đóng</button></div></div>';
          document.body.appendChild(bg); document.getElementById('faOk').onclick = close; },
        fail: function(j){ FaceHUD.close(); form((j && j.error) || 'Chưa gửi được, vui lòng thử lại.', vals); return false; }
      });
    };
  }
  b.onclick = function(){ form('', {}); };
})();
