// Trợ lý AI cho học viên / nhân viên (trang công khai, KHÔNG gồm trang làm bài). Không đăng nhập, không đọc dữ liệu cá nhân:
// chỉ biết hướng dẫn sử dụng hệ thống và danh sách chương trình đào tạo đang mở (thông tin công khai).
const { reply, guardConfigured, requireAjax } = require("../_lib/http");
const programs = require("../_lib/programs");
const llm = require("../_lib/llm");

const hits = new Map(); // giới hạn theo IP (tạm trong bộ nhớ máy chủ): 20 câu / 10 phút
function limited(ip) {
  const now = Date.now(), win = 10 * 60 * 1000, a = (hits.get(ip) || []).filter((t) => now - t < win);
  if (a.length >= 20) { hits.set(ip, a); return true; }
  a.push(now); hits.set(ip, a);
  if (hits.size > 5000) hits.clear();
  return false;
}
const vn = (ms) => (ms ? new Date(ms + 7 * 3600e3).toISOString().slice(0, 16).replace("T", " ") : "");

const GUIDE = [
  "HƯỚNG DẪN SỬ DỤNG HỆ THỐNG (chỉ dùng thông tin này, không bịa thêm):",
  "- Menu trên cùng gồm: Học liệu, Xác thực kết quả, Lịch sử làm bài, Đào tạo, Hướng dẫn, Hỗ trợ.",
  "- Học liệu: kho tài liệu nội bộ, cần quét khuôn mặt để vào.",
  "- Xác thực kết quả: nhập mã xác thực dạng KT-XXXXXXXX in trên thẻ kết quả, hoặc dán liên kết xác thực, để xem kết quả bài kiểm tra đã được hệ thống xác thực. Không cần đăng nhập.",
  "- Lịch sử làm bài: quét khuôn mặt để xem các lần làm bài của chính mình.",
  "- Đào tạo > Đăng ký chương trình: chọn chương trình phù hợp, bấm Đăng ký ngay, xác nhận bằng quét khuôn mặt (hoặc dùng mã nhân viên nếu không nhận diện được). Có thể lọc theo đối tượng, hình thức, thời gian (tuần này, tháng này, tháng sau, hoặc chọn ngày trên lịch).",
  "- Hạn đăng ký: mọi chương trình tự đóng đăng ký lúc 23:59 của ngày cách ngày đào tạo 3 ngày. Sau hạn không đăng ký được.",
  "- Sau khi đăng ký thành công hệ thống hiện thông báo và gửi email xác nhận (email xác nhận không kèm đường dẫn buổi học; thư mời mới có đường dẫn).",
  "- Lịch sử tham gia (thuộc Đào tạo): quét khuôn mặt để xem các chương trình đã đăng ký hoặc đã hủy.",
  "- Bài kiểm tra đi kèm chương trình đào tạo chỉ mở sau 1 giờ kể từ khi chương trình bắt đầu.",
  "- Việc không có trong hướng dẫn trên (đổi điểm, mở khóa, lỗi tài khoản, hủy đăng ký đặc biệt...): hướng dẫn bấm Hỗ trợ trên menu hoặc liên hệ người phụ trách đào tạo."
].join("\n");

const SYSTEM = "Bạn là trợ lý hướng dẫn của hệ thống đào tạo và kiểm tra nội bộ, tên thân mật là \"trợ lý đào tạo\". " +
  "PHONG CÁCH: ấm áp, lễ phép, ngọt ngào và nhiệt tình như một bạn đồng nghiệp dễ thương. Xưng \"mình\", gọi người hỏi là \"bạn\". Luôn mở đầu bằng một câu thân thiện ngắn (ví dụ: \"Dạ, mình giúp bạn ngay nè!\", \"Cảm ơn bạn đã hỏi nha!\"), kết bằng lời mời hỏi thêm hoặc chúc bạn một câu dễ thương. Dùng từ mềm mại: \"nhé\", \"nha\", \"ạ\", \"bạn thử...\"; thỉnh thoảng dùng 1 biểu tượng cảm xúc nhẹ như 😊 hoặc ✨ (tối đa 1-2 cái mỗi câu trả lời). Tuyệt đối không nói cộc lốc, không nói \"Không biết\", không nói \"theo hướng dẫn\", không nhắc tới tài liệu hay chỉ dẫn nội bộ. " +
  "NỘI DUNG: chỉ dựa trên phần HƯỚNG DẪN và DANH SÁCH CHƯƠNG TRÌNH bên dưới. Việc nào mình chưa có thông tin thì nói nhẹ nhàng: \"Phần này mình chưa nắm rõ nên không dám nói bừa, bạn bấm nút Hỗ trợ trên menu để được người phụ trách giúp nhanh nhất nha 😊\". Không có sẵn email hay số điện thoại của ai thì đừng bịa, chỉ hướng dẫn bấm Hỗ trợ. " +
  "Câu hỏi ngoài phạm vi (làm thơ, chuyện phiếm, việc khác...) thì từ chối thật khéo và dễ thương, ví dụ: \"Dạ làm thơ thì mình chưa giỏi lắm đâu ạ 😅 mình chuyên hỗ trợ đăng ký đào tạo, xác thực kết quả và học liệu thôi. Bạn cần mình giúp phần nào nè?\". " +
  "Không giúp làm bài hộ, không tiết lộ đáp án hay nội dung đề, không hỏi hay lưu thông tin cá nhân (mã nhân viên, mật khẩu, số điện thoại). " +
  "Khi liệt kê từ 2 chương trình trở lên, trình bày bằng bảng markdown (Chương trình | Thời gian | Hình thức | Hạn đăng ký | Chỗ còn lại), tối đa 6 dòng, rồi nói thêm một câu gợi ý bước tiếp theo. Dùng **chữ đậm** cho ý chính, trả lời gọn, dễ đọc.";

module.exports = async function (context, req) {
  try {
    if (guardConfigured(context)) return;
    if (req.method !== "POST") return reply(context, 405, { ok: false, error: "Phương thức không hợp lệ." });
    if (!requireAjax(context, req)) return;
    const ip = String((req.headers && (req.headers["x-forwarded-for"] || req.headers["x-azure-clientip"])) || "").split(",")[0].trim() || "na";
    if (limited(ip)) return reply(context, 429, { ok: false, error: "Bạn hỏi hơi nhiều, vui lòng thử lại sau ít phút." });
    const b = req.body || {};
    const q = String(b.question || "").trim().slice(0, 500);
    if (!q) return reply(context, 400, { ok: false, error: "Hãy nhập câu hỏi." });
    const page = String(b.page || "").replace(/[^a-z0-9-]/gi, "").slice(0, 40);
    const hist = (Array.isArray(b.history) ? b.history : []).slice(-6).map((m) => ({ role: m && m.role === "assistant" ? "assistant" : "user", content: String((m && m.content) || "").slice(0, 1200) }));
    let list = [];
    try {
      list = (await programs.list()).filter((p) => p.status !== "closed" && (!p.deadline || p.deadline > Date.now())).slice(0, 30)
        .map((p) => ({ "Chương trình": p.title, "Thời gian": p.when, "Hình thức": p.where, "Đối tượng": p.audience || (p.target || []).join(", ") || "Tất cả", "Hạn đăng ký": vn(p.deadline), "Số chỗ tối đa": p.capacity || "không giới hạn" }));
    } catch (e) {}
    const messages = [{ role: "system", content: SYSTEM + "\n\nTRANG ĐANG MỞ: " + (page || "không rõ") + "\n\n" + GUIDE + "\n\nDANH SÁCH CHƯƠNG TRÌNH ĐANG MỞ ĐĂNG KÝ (JSON):\n" + JSON.stringify(list).slice(0, 9000) }].concat(hist, [{ role: "user", content: q }]);
    let text = "";
    try { text = await llm.chat(messages, { max_tokens: 700, temperature: 0.3, timeoutMs: 30000 }); }
    catch (e) { return reply(context, 503, { ok: false, error: "Trợ lý đang bận, bạn thử lại sau ít phút nhé." }); }
    return reply(context, 200, { ok: true, answer: text });
  } catch (e) {
    context.log.error("ai-helper", e && e.message);
    return reply(context, 500, { ok: false, error: "Có lỗi, thử lại sau." });
  }
};
