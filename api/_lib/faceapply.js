// Đơn đăng ký chương trình bằng khuôn mặt của nhân viên CHƯA có trong hệ thống (xem api/program-facejoin,
// op "applyNew"): chỉ tạo hồ sơ + lưu khuôn mặt sau khi quản trị viên duyệt (xem api/kt-admin, op
// "faceApplications"/"approveFaceApp"/"rejectFaceApp"). Lưu một danh sách duy nhất, cùng khuôn mẫu với
// _lib/changereq.js. Ảnh chụp + đặc trưng khuôn mặt (photo/desc) CHỈ giữ khi đơn còn "pending": một khi đã
// duyệt (khuôn mặt đã chuyển hẳn vào kho nhận diện chung) hoặc bị từ chối, saveAll() xoá cả hai khỏi bản ghi.
const crypto = require("crypto");
const store = require("./store");
const KEY = "kt/faceApplications.json";
const KEEP_DONE = 200;

async function getAll() { return (await store.get(KEY)) || []; }
async function saveAll(list) {
  const pending = list.filter((r) => r.status === "pending");
  const done = list.filter((r) => r.status !== "pending")
    .map((r) => { const o = Object.assign({}, r); delete o.photo; delete o.desc; return o; })
    .sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0)).slice(0, KEEP_DONE);
  await store.put(KEY, pending.concat(done));
}
const newId = () => "fa" + Date.now().toString(36) + crypto.randomBytes(3).toString("hex");

module.exports = { getAll, saveAll, newId };
