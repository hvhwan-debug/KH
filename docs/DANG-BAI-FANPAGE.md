# Đăng bài Fanpage (trang quản trị → Đăng bài)

Chạy hoàn toàn trên Azure Functions của KH (`api/fb-post`), không cần máy chủ riêng. Chỉ quản trị viên (ADMIN_EMAILS) dùng được.

## Cần cấu hình (Azure Portal → Static Web App của KH → Environment variables)

| Biến | Giá trị |
|---|---|
| `FB_PAGE_ID` | ID của Fanpage (Trang → Giới thiệu → Minh bạch trang, hoặc trong Meta Business Suite) |
| `FB_PAGE_ACCESS_TOKEN` | Token **Trang** dài hạn (không phải token cá nhân) |
| `FB_GRAPH_VERSION` | Không bắt buộc, mặc định `v26.0` |
| `YT_API_KEY` | Khóa YouTube Data API v3 cho phần Xu hướng hôm nay (Google Cloud Console → APIs & Services → bật YouTube Data API v3 → Credentials → Create API key) |
| `YT_TREND_KEYWORDS` | Không bắt buộc; từ khóa quét, cách nhau dấu phẩy (mặc định: mèo hài hước, chó hài hước, funny cat, funny dog) |
| `CLOUDINARY_CLOUD_NAME` | Cloudinary → Dashboard → Product Environment → Cloud name |
| `CLOUDINARY_API_KEY` | Cloudinary → Settings → API Keys |
| `CLOUDINARY_API_SECRET` | Cùng chỗ với API Key (bấm hiện để copy) |
| `CLOUDINARY_GRAVITY` | Không bắt buộc, mặc định `auto` (tự bám chủ thể khi cắt 9:16); đổi `center` nếu gói Cloudinary báo lỗi |
| `FB_VIEWS_METRIC`, `FB_REACH_METRIC` | Không bắt buộc; tên chỉ số lượt xem / tiếp cận nếu Meta đổi tên (mặc định `post_video_views`, `post_impressions_unique`) |

AI dùng lại cấu hình sẵn có của KH (`AZURE_OPENAI_ENDPOINT`, `AZURE_OPENAI_KEY`, `AZURE_OPENAI_DEPLOYMENT`, dự phòng OpenAI / Groq), không cần thêm khóa.

## Lấy token Trang dài hạn

1. Vào developers.facebook.com → My Apps → tạo app loại **Business**, thêm sản phẩm Facebook Login for Business.
2. Mở Graph API Explorer, chọn app vừa tạo, thêm quyền `pages_show_list`, `pages_read_engagement`, `pages_manage_posts` (và `read_insights` nếu muốn có cột Tiếp cận), bấm Generate Access Token, đăng nhập bằng tài khoản quản trị Trang.
3. Đổi sang token dài hạn ở Access Token Debugger (nút Extend Access Token).
4. Gọi `GET /me/accounts` bằng token dài hạn đó trong Graph API Explorer; dòng của Trang có `access_token` (token Trang, không hết hạn khi lấy từ token người dùng dài hạn) và `id` (chính là FB_PAGE_ID).
5. Dán hai giá trị vào Azure, bấm Apply, tải lại trang quản trị.

Kiểm tra token ở Access Token Debugger: phải là loại **Page**, có đủ quyền ở bước 2.

## Cách hoạt động

- **Xu hướng hôm nay**: quét r/cats, r/FunnyAnimals, r/WhatsWrongWithYourDog (JSON công khai), lấy clip dưới 60 giây trong 24 giờ, xếp theo upvote/giờ. Clip của người khác chỉ dùng làm ý tưởng: "Chọn làm ý tưởng" chuyển tình huống sang ô soạn để bạn quay lại với boss nhà mình. Reddit có thể chặn IP máy chủ (403); khi đó phần này báo lỗi, các phần khác vẫn chạy.
- **Dựng video (Cloudinary)**: video bạn tải lên được Cloudinary cắt 9:16 (1080×1920), chèn chữ 3 giây đầu ở trên và logo Fanpage góc dưới phải, xuất MP4 H.264/AAC. Đường link kết quả gửi thẳng cho Facebook Reels (`file_url`). Logo đặt ở Hồ sơ trang (PNG nền trong suốt).

- **AI viết bài**: theo Hồ sơ trang (chủ đề, giọng văn, người đọc, hashtag, từ cần tránh) và quy tắc phân phối của Meta: không xin like/share/tag/bình luận theo kiểu bỏ phiếu, không giật tít, không link trong bài, kết bằng một câu hỏi mở. Bản AI viết bị máy chủ kiểm tra lại; vi phạm thì AI tự viết lại (tối đa 3 lần). Bài vi phạm không đăng được.
- **Đăng**: bài chữ, bài ảnh, Reels (MP4 dọc 9:16, 3–90 giây). Ảnh/video lưu tạm ở Blob container `livotec-fbpost`, Facebook tự tải về qua đường link chỉ đọc có hạn, đăng xong thì xoá.
- **Hẹn giờ / Giờ vàng**: Facebook giữ lịch và tự đăng (không cần cron). Giờ vàng tính từ chỉ số 30 ngày, chưa đủ dữ liệu thì dùng 20h và 11h.
- **Hiệu suất**: "Cập nhật chỉ số" lấy cảm xúc, bình luận, chia sẻ 30 ngày (tiếp cận nếu Meta còn cấp chỉ số). "Phân tích công thức" so 5 bài tốt nhất với 5 bài kém nhất, lưu công thức; AI tự dùng công thức này cho các bài sau.
- Giới hạn của Meta: tối đa 30 Reels đăng qua API trong 24 giờ.
