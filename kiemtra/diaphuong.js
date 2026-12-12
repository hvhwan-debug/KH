/* PHÂN TÍCH ĐẶC ĐIỂM ĐỊA PHƯƠNG: dữ liệu nền cho trang Tra cứu sản phẩm.
   Nguyên tắc: mỗi dòng có nhãn (xm = đã xác minh từ văn bản chính thức hoặc công trình khoa học; tk = tham khảo từ báo chí, báo cáo doanh nghiệp;
   nd = nhận định phân tích; gap = chưa đủ dữ liệu), có phạm vi và nguồn. Không có nguồn thì ghi "Chưa có đủ dữ liệu để kết luận", không tự điền số.
   Thêm tỉnh mới: thêm một mục vào AREA với cùng cấu trúc. */
(function(){
  var UPDATED = '12/12/2026';
  var SRC = {
    qcvn:['Bộ Y tế: Thông tư 52/2024/TT-BYT, QCVN 01-1:2024/BYT (hiệu lực 01/7/2025)','https://thuvienphapluat.vn/banan/tin-tuc/qcvn-01-12024byt-danh-muc-cac-thong-so-chat-luong-nuoc-sach-dung-cho-sinh-hoat-tu-0172025-15731.html'],
    qcdp:['UBND TP Hà Nội: Kế hoạch 299/KH-UBND (2025) xây dựng quy chuẩn địa phương về nước sạch','https://luatvietnam.vn/tai-nguyen/ke-hoach-299-kh-ubnd-ha-noi-2025-xay-dung-quy-chuan-ky-thuat-dia-phuong-chat-luong-nuoc-sach-sinh-hoat-417790-d2.html'],
    huce:['Tạp chí KHCN Xây dựng (ĐH Xây dựng), 9/2017: xử lý sắt, mangan, amoni trong nước ngầm khu vực Hà Nội','https://stce.huce.edu.vn/index.php/vn/article/download/818/731'],
    haui:['Tạp chí KH&CN, ĐH Công nghiệp Hà Nội: hàm lượng mangan trong nước máy và nước giếng khoan (mẫu 2014-2017)','https://www.haui.edu.vn/media/27/ufpdf27379.pdf'],
    vnu:['Tạp chí Khoa học ĐHQGHN, Các Khoa học Trái đất và Môi trường (2021)','https://js.vnu.edu.vn/EES/article/view/4781/4090'],
    agris:['Tran Le Luu (2019), Remarks on the current quality of groundwater in Vietnam (AGRIS/FAO)','https://agris.fao.org/search/en/records/65df5b344c5aef494fe21435'],
    bdt:['Báo Đầu tư: Lời giải bền vững trong cung cấp nước sinh hoạt (không ghi năm)','https://baodautu.vn/loi-giai-ben-vung-trong-cung-cap-nuoc-sinh-hoat-d97316.html'],
    vtc:['VTC News, 24/10/2023: mẫu nước khu đô thị Thanh Hà','https://vtcnews.vn/khung-hoang-nuoc-sach-nhin-tu-vu-o-nhiem-nuoc-tai-khu-do-thi-thanh-ha-ar829215.html'],
    xa139:['Báo Đầu tư: còn 139/413 xã chưa hoàn thành cấp nước sạch tập trung (không ghi năm)','https://baodautu.vn/ha-noi-nhieu-chu-dau-tu-thieu-quyet-liet-trong-trien-khai-thuc-hien-du-an-nuoc-sach-d199172.html'],
    ksms:['Cục Thống kê: Thông cáo báo chí Khảo sát mức sống dân cư 2025 (03/7/2026)','https://www.nso.gov.vn/wp-content/uploads/2026/07/Thong-cao-bao-chi-ksms2025.pdf'],
    ksmsbc:['Znews dẫn Cục Thống kê: thu nhập bình quân theo địa phương năm 2025','https://znews.vn/nguoi-viet-kiem-nhieu-tien-hon-nhung-khoang-cach-giau-ngheo-van-lon-post1668320.html'],
    scoli:['Cục Thống kê: Báo cáo Chỉ số giá sinh hoạt theo không gian (SCOLI) 2025','https://www.nso.gov.vn/wp-content/uploads/2026/04/Bao-cao-SCOLI-nam-2025.pdf'],
    ksms23:['Cục Thống kê: Kết quả Khảo sát mức sống dân cư 2023','https://www.nso.gov.vn/wp-content/uploads/2024/04/Thong-cao-bao-chi-KSMS2023.pdf'],
    ngtk:['Stockbiz dẫn Niên giám thống kê 2025 (Cục Thống kê công bố 30/6/2026)','https://stockbiz.vn/tin-tuc/dia-phuong-co-mat-do-dan-so-cao-nhat-viet-nam-sau-sap-nhap-trung-binh-1km-co-hon-2600-nguoi-sinh-song/41668650'],
    cc:['Cốc Cốc: Toàn cảnh thị trường thiết bị điện gia dụng và điện tử Việt Nam (báo cáo doanh nghiệp)','https://www.brandsvietnam.com/congdong/topic/344985-coc-coc-toan-canh-thi-truong-thiet-bi-dien-gia-dung-va-dien-tu-viet-nam'],
    vneco:['VnEconomy: Thị trường điều hòa vào mùa','https://vneconomy.vn/thi-truong-dieu-hoa-vao-mua-muon.htm'],
    dmx:['Điện Máy Xanh: trang sản phẩm Karofi KAE-S688 (ghi chú nguồn nước đầu vào)','https://www.dienmayxanh.com/may-loc-nuoc/may-loc-nuoc-ro-nong-nguoi-lanh-hydrogen-ion-kiem-karofi-kae-s688-12-loi'],
    tt:['Tuổi Trẻ, 01/02/2026, dẫn Cục Quản lý và Xây dựng công trình thủy lợi: dự báo xâm nhập mặn','https://tuoitre.vn/xam-nhap-man-gia-tang-o-mien-tay-dau-thang-2-va-tet-nguyen-dan-20260201093932215.htm'],
    nd:['Nhân Dân, 2/2026, dẫn Viện Khoa học Thủy lợi miền Nam: diễn biến mặn mùa khô 2025-2026','https://nhandan.vn/dieu-hanh-linh-hoat-nguon-nuoc-chu-dong-kiem-soat-xam-nhap-man-o-dong-bang-song-cuu-long-post944498.html']
  };
  var GAP = 'Chưa có đủ dữ liệu để kết luận';

  /* Dùng chung cho mọi địa phương */
  var QC = { g:1, tag:'xm', t:'Quy chuẩn hiện hành cho nước sạch sinh hoạt là QCVN 01-1:2024/BYT (Thông tư 52/2024/TT-BYT), hiệu lực từ 01/7/2025, thay QCVN 01-1:2018/BYT. Ngưỡng: asen 0,01 mg/L; amoni 1 mg/L (tính theo N); pH 6,0 đến 8,5.', y:'Đây là mốc để đối chiếu khi khách đưa phiếu kiểm nghiệm nước. Quy chuẩn áp cho nước đã qua xử lý của đơn vị cấp nước, không áp cho nước giếng tự khai thác.', scope:'Cả nước', s:['qcvn'] };
  var NATION = [
    { g:2, tag:'xm', t:'Thu nhập bình quân đầu người năm 2025: cả nước khoảng 6 triệu đồng/tháng, tăng 10,9% so với 2024; thành thị gần 7,4 triệu, nông thôn gần 5,2 triệu.', y:'Chênh lệch thành thị và nông thôn 1,42 lần: cùng một tỉnh, phân khúc giá phù hợp ở trung tâm và ở xã có thể khác nhau.', scope:'Cả nước, 2025', s:['ksms'] },
    { g:2, tag:'xm', t:'Quy mô hộ bình quân 3,6 người/hộ.', y:'Cơ sở để hỏi số người dùng khi chọn công suất lọc, dung tích bình.', scope:'Cả nước, 2023', s:['ksms23'] }
  ];
  var G3_GAP = { g:3, tag:'gap', t:GAP + ' về tỷ lệ hộ đã có máy lọc nước, bình nước nóng tại địa phương. Khảo sát mức sống dân cư có thu thập nhóm đồ dùng lâu bền nhưng chưa trích được số theo tỉnh.', y:'Cần số bán ra theo địa bàn của công ty để lấp khoảng trống này.' };

  var AREA = {
    'ha noi': { name:'Hà Nội', scope:'Toàn thành phố; dữ liệu nguồn nước ghi theo từng khu vực, không suy rộng', inc:[['Hà Nội', 8.374], ['TP.HCM', 8.064], ['Cả nước', 6.0]], items:[
      { g:1, tag:'xm', t:'Nước ngầm cấp cho nhà máy nước Tương Mai có sắt, mangan, amoni và asen phải xử lý trước khi cấp.', y:'Nước máy khu vực phía Nam nội thành có nguồn gốc nước ngầm; chất lượng tại vòi phụ thuộc công nghệ xử lý của từng nhà máy.', scope:'Một nhà máy nước, nghiên cứu công bố 2017', s:['huce'] },
      { g:1, tag:'xm', t:'Mangan trong nước giếng khoan hộ dân dao động 0,002 đến 1,103 mg/l. Nam Từ Liêm và Đông Anh vượt 1,27 và 1,04 lần giới hạn 0,3 mg/l của QCVN 01:2009/BYT (quy chuẩn này đã hết hiệu lực).', y:'Giếng khoan ở hai khu vực này cần xử lý trước khi lọc uống. Số liệu đã cũ, cần kiểm nghiệm lại tại hộ.', scope:'Mẫu giếng khoan tại 7 quận, huyện, giai đoạn 2014 đến 2017', s:['haui'] },
      { g:1, tag:'xm', t:'Nước dưới đất tầng Holocen khu vực phía nam sông Hồng: asen 235,42 µg/L và amoni 21,74 mgN/L, vượt QCVN 09-MT:2015/BTNMT khoảng 4,7 và 21,74 lần (Phạm Quý Nhân và cộng sự, dẫn lại năm 2021).', y:'Đây là nước ngầm chưa xử lý, không phải nước máy. Có ý nghĩa với hộ tự khoan giếng.', scope:'Vùng phía nam sông Hồng, nước dưới đất', s:['vnu'] },
      { g:1, tag:'tk', t:'Báo chí ghi nhận các giếng khai thác ở phía Nam và Đông Nam thành phố (Pháp Vân, Hạ Đình, Tương Mai) có amoni rất cao.', y:'Phù hợp với hai nghiên cứu ở trên, nhưng bài không ghi năm nên chỉ dùng để định hướng.', scope:'Phía Nam, Đông Nam nội thành', s:['bdt'] },
      { g:1, tag:'tk', t:'Tháng 10/2023, mẫu nước tại hai tòa nhà khu đô thị Thanh Hà có amoni cao gấp 5 đến 6 lần tiêu chuẩn Bộ Y tế.', y:'Sự cố cục bộ của một hệ thống cấp nước, không đại diện cho cả thành phố.', scope:'Một khu đô thị, 10/2023', s:['vtc'] },
      QC,
      { g:1, tag:'xm', t:'Hà Nội đang xây dựng quy chuẩn kỹ thuật địa phương về nước sạch; hạn ban hành chậm nhất 31/12/2027.', y:'Khi quy chuẩn địa phương có hiệu lực, cần cập nhật lại ngưỡng đối chiếu.', scope:'Hà Nội', s:['qcdp'] },
      { g:1, tag:'gap', t:GAP + ' về pH, TDS và độ cứng theo từng phường, xã.', y:'Cần số quan trắc của CDC Hà Nội hoặc đơn vị cấp nước. Tại điểm bán: đo TDS trực tiếp nếu có bút đo.' },
      { g:2, tag:'tk', t:'Dân số hơn 8,85 triệu người, đứng thứ hai cả nước sau TP.HCM.', y:'Thị trường lớn, tập trung.', scope:'Hà Nội, Niên giám thống kê 2025', s:['ngtk'] },
      { g:2, tag:'tk', chart:1, t:'Thu nhập bình quân đầu người 8,374 triệu đồng/tháng, cao nhất cả nước.', y:'Có cơ sở cho phân khúc trung và cao cấp ở khu vực đô thị.', scope:'Hà Nội, 2025', s:['ksmsbc','ksms'] },
      { g:2, tag:'xm', t:'Giá sinh hoạt năm 2025 cao nhất cả nước theo chỉ số SCOLI.', y:'Thu nhập cao đi cùng chi phí cao: khách vẫn so sánh giá kỹ, không mặc định sẵn sàng chi nhiều.', scope:'Hà Nội, 2025', s:['scoli'] },
      { g:2, tag:'tk', t:'Từng có 139/413 xã (183.133 hộ) chưa hoàn thành cấp nước sạch từ hệ thống tập trung. Thành phố đặt mục tiêu 100% vào năm 2025.', y:GAP + ' về tỷ lệ hiện tại. Ở xã ngoại thành, hỏi nguồn nước trước khi tư vấn.', scope:'Khu vực nông thôn Hà Nội, thời điểm trước 2025', s:['xa139'] },
      { g:2, tag:'gap', t:GAP + ' về tỷ lệ đô thị hóa, mật độ dân cư và điều kiện nhà ở theo số chính thức mới nhất.', y:'Niên giám thống kê 2025 có các chỉ tiêu này nhưng chưa trích được.' },
      { g:3, tag:'tk', t:'Bình nước nóng được mua chủ yếu ở miền Bắc và miền Trung do khí hậu.', y:'Ngành gia dụng: bình nước nóng là nhóm có cơ sở nhu cầu theo mùa rét.', scope:'Theo vùng, báo cáo doanh nghiệp', s:['cc'] },
      { g:3, tag:'tk', t:'Quảng cáo tại điểm bán và truyền miệng giữ vai trò quyết định trong hành vi mua thiết bị gia dụng.', y:'Trưng bày và tư vấn tại điểm bán là điểm chạm chính của kênh GT.', scope:'Cả nước, báo cáo doanh nghiệp', s:['cc'] },
      { g:3, tag:'tk', t:'Nhu cầu điều hòa tăng mạnh từ cuối tháng 4, đầu tháng 5.', y:'Lên kế hoạch hàng và trưng bày trước mùa.', scope:'Miền Bắc, bài báo cũ', s:['vneco'] },
      G3_GAP
    ] },
    'bac': { name:'Miền Bắc', scope:'Cấp vùng; chưa có phân tích riêng cho tỉnh này', items:[
      { g:1, tag:'xm', t:'Nước dưới đất tầng Holocen khu vực phía nam sông Hồng: asen 235,42 µg/L và amoni 21,74 mgN/L, vượt QCVN 09-MT:2015/BTNMT khoảng 4,7 và 21,74 lần.', y:'Có ý nghĩa với hộ tự khoan giếng ở đồng bằng sông Hồng. Không áp cho nước máy.', scope:'Đồng bằng sông Hồng, nước dưới đất', s:['vnu'] },
      { g:1, tag:'xm', t:'Tổng quan 2019: asen trong các mẫu nước ngầm đã thử ở Việt Nam từ 0,1 đến 3.050 µg/L; vùng ảnh hưởng trải từ đồng bằng sông Hồng đến đồng bằng sông Cửu Long.', y:'Asen không màu, không mùi: chỉ xác định được bằng kiểm nghiệm.', scope:'Cả nước, nước ngầm', s:['agris'] },
      QC,
      { g:1, tag:'gap', t:GAP + ' về chất lượng nước theo từng huyện, xã của tỉnh.', y:'Cần số quan trắc của CDC tỉnh hoặc đơn vị cấp nước.' },
      { g:2, tag:'gap', t:GAP + ' về dân số, thu nhập riêng của tỉnh.', y:'Dùng số cả nước bên dưới để tham chiếu.' },
      { g:3, tag:'tk', t:'Bình nước nóng được mua chủ yếu ở miền Bắc và miền Trung do khí hậu.', y:'Ngành gia dụng: bình nước nóng là nhóm có cơ sở nhu cầu theo mùa rét.', scope:'Theo vùng, báo cáo doanh nghiệp', s:['cc'] },
      G3_GAP
    ] },
    'nam': { name:'Miền Nam', scope:'Cấp vùng; chưa có phân tích riêng cho tỉnh này', items:[
      { g:1, tag:'tk', dbscl:1, t:'Mùa khô 2025-2026: ranh mặn 4 g/l trên các cửa sông Cửu Long được dự báo vào sâu 42 đến 55 km trong tháng 2/2026; cao điểm vào cuối tháng 3 đến tháng 4.', y:'Vùng ven biển miền Tây: nguồn nước sinh hoạt có thể nhiễm mặn theo mùa. Hỏi nguồn nước và thời điểm trước khi tư vấn.', scope:'Đồng bằng sông Cửu Long, mùa khô 2025-2026', s:['tt','nd'] },
      { g:1, tag:'gap', dbscl:1, t:GAP + ' về diễn biến mặn mùa khô 2026-2027.', y:'Theo dõi bản tin của Viện Khoa học Thủy lợi miền Nam từ tháng 12.' },
      { g:1, tag:'xm', t:'Tổng quan 2019: asen trong các mẫu nước ngầm đã thử ở Việt Nam từ 0,1 đến 3.050 µg/L; vùng ảnh hưởng trải từ đồng bằng sông Hồng đến đồng bằng sông Cửu Long.', y:'Asen không màu, không mùi: chỉ xác định được bằng kiểm nghiệm.', scope:'Cả nước, nước ngầm', s:['agris'] },
      QC,
      { g:1, tag:'gap', t:GAP + ' về chất lượng nước theo từng huyện, xã của tỉnh.', y:'Cần số quan trắc của CDC tỉnh hoặc đơn vị cấp nước.' },
      { g:2, tag:'gap', t:GAP + ' về dân số, thu nhập riêng của tỉnh.', y:'Dùng số cả nước bên dưới để tham chiếu.' },
      { g:3, tag:'tk', t:'Gần 50% người tiêu dùng miền Nam có nhu cầu mua máy lọc nước; điều hòa là sản phẩm nổi bật với người tiêu dùng miền Nam.', y:'Có cơ sở nhu cầu cho ngành máy lọc nước; cần số bán để xác nhận theo tỉnh.', scope:'Miền Nam, báo cáo doanh nghiệp', s:['cc'] },
      G3_GAP
    ] }
  };
  var DBSCL = /long an|tien giang|ben tre|tra vinh|vinh long|soc trang|bac lieu|ca mau|kien giang|hau giang|can tho|an giang|dong thap/;
  function fold(t){ return String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/^(tp\.?|thanh pho|tinh)\s*/, '').trim(); }

  /* prov: tỉnh trong hồ sơ (có thể trống); rg: 'bac' | 'nam' | '' */
  function get(prov, rg){
    var k = fold(prov), a = AREA[k], own = !!a;
    if (!a) a = AREA[rg] || null;
    if (!a) return null;
    var items = a.items.filter(function(x){ return !x.dbscl || !k || DBSCL.test(k); }).concat(NATION);
    return { name: own ? a.name : (prov && fold(prov) !== 'khac' ? prov + ' (' + a.name + ')' : a.name), own: own, scope: a.scope, inc: a.inc || null, items: items, updated: UPDATED };
  }
  window.DiaPhuong = { get:get, SRC:SRC, GAP:GAP, UPDATED:UPDATED };
})();
