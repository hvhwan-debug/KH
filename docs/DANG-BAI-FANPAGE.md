# Đăng bài Fanpage (trang quản trị → Đăng bài)

Chạy hoàn toàn trên Azure Functions của KH (`api/fb-post`), không cần máy chủ riêng. Chỉ quản trị viên (ADMIN_EMAILS) dùng được.

## Cần cấu hình (Azure Portal → Static Web App của KH → Environment variables)

| Biến | Giá trị |
|---|---|
| `FB_PAGE_ID` | ID của Fanpage (Trang → Giới thiệu → Minh bạch trang, hoặc trong Meta Business Suite) |
| `FB_PAGE_ACCESS_TOKEN` | Token **Trang** dài hạn (không phải token cá nhân) |
| `FB_GRAPH_VERSION` | Không bắt buộc, mặc định `v26.0` |

AI dùng lại cấu hình sẵn có của KH (Azure OpenAI / OpenAI / Groq), không cần thêm khóa.

## Lấy token Trang dài hạn

1. Vào developers.facebook.com → My Apps → tạo app loại **Business**, thêm sản phẩm Facebook Login for Business.
2. Mở Graph API Explorer, chọn app vừa tạo, thêm quyền `pages_show_list`, `pages_read_engagement`, `pages_manage_posts` (và `read_insights` nếu muốn có cột Tiếp cận), bấm Generate Access Token, đăng nhập bằng tài khoản quản trị Trang.
3. Đổi sang token dài hạn ở Access Token Debugger (nút Extend Access Token).
4. Gọi `GET /me/accounts` bằng token dài hạn đó trong Graph API Explorer; dòng của Trang có `access_token` (token Trang, không hết hạn khi lấy từ token người dùng dài hạn) và `id` (chính là FB_PAGE_ID).
5. Dán hai giá trị vào Azure, bấm Apply, tải lại trang quản trị.

Kiểm tra token ở Access Token Debugger: phải là loại **Page**, có đủ quyền ở bước 2.

## Cách hoạt động

- **AI viết bài**: theo Hồ sơ trang (chủ đề, giọng văn, người đọc, hashtag, từ cần tránh) và quy tắc phân phối của Meta: không xin like/share/tag/bình luận theo kiểu bỏ phiếu, không giật tít, không link trong bài, kết bằng một câu hỏi mở. Bản AI viết bị máy chủ kiểm tra lại; vi phạm thì AI tự viết lại (tối đa 3 lần). Bài vi phạm không đăng được.
- **Đăng**: bài chữ, bài ảnh, Reels (MP4 dọc 9:16, 3–90 giây). Ảnh/video lưu tạm ở Blob container `livotec-fbpost`, Facebook tự tải về qua đường link chỉ đọc có hạn, đăng xong thì xoá.
- **Hẹn giờ / Giờ vàng**: Facebook giữ lịch và tự đăng (không cần cron). Giờ vàng tính từ chỉ số 30 ngày, chưa đủ dữ liệu thì dùng 20h và 11h.
- **Hiệu suất**: "Cập nhật chỉ số" lấy cảm xúc, bình luận, chia sẻ 30 ngày (tiếp cận nếu Meta còn cấp chỉ số). "Phân tích công thức" so 5 bài tốt nhất với 5 bài kém nhất, lưu công thức; AI tự dùng công thức này cho các bài sau.
- Giới hạn của Meta: tối đa 30 Reels đăng qua API trong 24 giờ.
