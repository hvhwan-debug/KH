// Chỉ quản trị viên: tab "Đăng bài" trong kiemtra/admin. AI viết bài cho Fanpage, tải ảnh/video, đăng ngay hoặc hẹn giờ
// (hẹn giờ do chính Facebook giữ, không cần máy chủ riêng hay cron), lấy chỉ số 30 ngày và rút công thức cho AI.
const { reply, guardConfigured, requireAjax, requireUserActive } = require("../_lib/http");
const { isAdmin } = require("../_lib/config");
const F = require("../_lib/fbpost");

const KINDS = ["text", "photo", "reel"];
const EXT = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm" };
const MIN_AHEAD = 15 * 60000, MAX_AHEAD = 29 * 86400000;

function pub(s) {
  return {
    profile: s.profile, rules: s.rules, ytKey: s.ytKey ? F.keyHint(s.ytKey) : "", logo: s.logo ? { at: s.logo.at, onCld: !!s.logo.id } : null, trends: s.trends || null,
    items: s.items.slice(0, 60).map((x) => ({ id: x.id, kind: x.kind, caption: x.caption, overlay: x.overlay || "", status: x.status, when: x.when || null, createdAt: x.createdAt, postId: x.postId || "", link: x.link || "", error: x.error || "", by: x.by || "" })),
    metrics: s.metrics ? { at: s.metrics.at, reachOk: !!s.metrics.reachOk, viewsOk: !!s.metrics.viewsOk, posts: s.metrics.posts.slice(0, 100) } : null,
    golden: F.goldenHours(s.metrics)
  };
}
function bad(context, status, error, extra) { return reply(context, status, Object.assign({ ok: false, error }, extra || {})); }

const handler = async function (context, req) {
  try {
    if (guardConfigured(context)) return;
    if (!requireAjax(context, req)) return;
    const u = await requireUserActive(context, req);
    if (!u) return;
    if (!isAdmin(u.email)) return bad(context, 403, "Bạn không có quyền quản trị.");

    if (req.method === "GET") {
      const s = await F.load();
      let page = null, fbError = "";
      if (F.fbConfigured() && req.query && req.query.page === "1") {
        try { page = await F.pageInfo(); } catch (e) { fbError = e.message; }
      }
      let fbPerms = null, fbPermsError = "";
      if (req.query && req.query.perms === "1") {
        try { fbPerms = await F.checkFbPermissions(); } catch (e) { fbPermsError = e.message; }
      }
      const ai = !!(process.env.AZURE_OPENAI_KEY || process.env.OPENAI_API_KEY || process.env.GROQ_API_KEY || process.env.AI_MODE === "mock");
      return reply(context, 200, Object.assign({ ok: true, fb: F.fbConfigured(), page, fbError, fbPerms, fbPermsError, ai, cld: F.cldConfigured(), cldMissing: F.cldMissing() }, pub(s)));
    }

    const b = req.body || {}, op = String(b.op || "");

    if (op === "lint") { const s = await F.load(); return reply(context, 200, Object.assign({ ok: true }, F.lint(b.text, s.profile))); }

    if (op === "profile") {
      const s = await F.load();
      s.profile = b.reset ? Object.assign({}, F.DEFAULT_PROFILE) : Object.assign({}, F.DEFAULT_PROFILE, F.cleanProfile(b.profile));
      await F.save(s);
      return reply(context, 200, Object.assign({ ok: true }, pub(s)));
    }

    if (op === "ideas" || op === "write") {
      const s = await F.load();
      try {
        if (op === "ideas") return reply(context, 200, { ok: true, ideas: await F.aiIdeas(s, { focus: b.focus }) });
        return reply(context, 200, Object.assign({ ok: true }, await F.aiWrite(s, { kind: b.kind, idea: b.idea, note: b.note, frames: b.frames, fileName: b.fileName })));
      } catch (e) {
        if (e.status === 422) return bad(context, 422, e.message);
        if (e.status === 503) return bad(context, 503, "Máy chủ chưa cấu hình AI (Azure OpenAI / OpenAI / Groq).");
        context.log.warn("fb-post ai", e && e.message);
        return bad(context, 502, "AI đang bận hoặc trả về sai định dạng, thử lại sau ít giây.");
      }
    }

    if (op === "upload") {
      const kind = String(b.kind || ""); if (!F.MIME[kind]) return bad(context, 400, "Loại tệp không hợp lệ.");
      const idx = Number(b.idx); if (!Number.isInteger(idx) || idx < 0 || idx > 120) return bad(context, 400, "Phần tệp không hợp lệ.");
      const data = Buffer.from(String(b.data || ""), "base64");
      if (!data.length || data.length > 4 * 1024 * 1024) return bad(context, 400, "Phần tệp quá lớn hoặc rỗng.");
      const mime = String(b.mime || "").toLowerCase();
      if (F.MIME[kind].indexOf(mime) < 0) return bad(context, 400, kind === "video" ? "Chỉ nhận video MP4, MOV hoặc WebM." : "Ảnh chỉ nhận JPG, PNG hoặc WebP.");
      let name = String(b.uploadId || "");
      if (idx === 0) {
        if (!(Number(b.size) > 0) || Number(b.size) > F.LIM[kind]) return bad(context, 400, "Tệp quá lớn (tối đa " + Math.round(F.LIM[kind] / 1048576) + " MB).");
        if (!F.magicOk(kind, data)) return bad(context, 400, "Nội dung tệp không đúng định dạng.");
        name = "m/" + F.rid(8) + "." + EXT[mime];
      } else if (!/^m\/[a-f0-9]{16}\.(jpg|png|webp|mp4|mov|webm)$/.test(name)) return bad(context, 400, "Phiên tải lên không hợp lệ.");
      await F.stage(name, idx, data);
      if (b.last === true) {
        const size = await F.commit(name, idx + 1, mime);
        if (size > F.LIM[kind]) { await F.dropFile(name); return bad(context, 400, "Tệp quá lớn."); }
        return reply(context, 200, { ok: true, done: true, uploadId: name, size });
      }
      return reply(context, 200, { ok: true, uploadId: name });
    }


    if (op === "ytKey") {
      const s = await F.load();
      if (!String(b.key || "").trim()) { s.ytKey = ""; await F.save(s); return reply(context, 200, Object.assign({ ok: true, msg: "Đã xoá khóa YouTube." }, pub(s))); }
      const t = await F.testYtKey(b.key);
      if (!t.ok) return bad(context, 400, "Khóa chưa dùng được: " + t.text + ".");
      s.ytKey = t.key; await F.save(s);
      return reply(context, 200, Object.assign({ ok: true, msg: "Khóa hợp lệ, đã lưu. Bấm Quét xu hướng hôm nay." }, pub(s)));
    }

    if (op === "trendsSave") {
      const clean = (Array.isArray(b.items) ? b.items : []).slice(0, 20).map((x) => ({
        id: F.clip(x.id, 40), sub: F.clip(x.sub, 40).replace(/[^A-Za-z0-9_]/g, ""), title: F.clip(x.title, 200),
        link: /^https:\/\/www\.reddit\.com\/r\//.test(String(x.link || "")) ? F.clip(x.link, 300) : "",
        ups: Math.max(0, Number(x.ups) || 0), comments: Math.max(0, Number(x.comments) || 0), hours: Math.max(0, Number(x.hours) || 0),
        perHour: Math.max(0, Number(x.perHour) || 0), duration: Math.max(0, Number(x.duration) || 0),
        thumb: /^https:\/\/[a-z0-9.-]*(redd\.it|redditmedia\.com)\//i.test(String(x.thumb || "")) ? F.clip(x.thumb, 500) : "", vertical: !!x.vertical
      })).filter((x) => x.title);
      const s = await F.load(); s.trends = { at: Date.now(), items: clean, errors: (Array.isArray(b.errors) ? b.errors : []).slice(0, 6).map((e) => F.clip(e, 160)), via: "browser" }; await F.save(s);
      return reply(context, 200, Object.assign({ ok: true }, pub(s)));
    }

    if (op === "trends") {
      const s = await F.load();
      const t = await F.scanAll(b.reddit, s.ytKey || "");
      // Lưới an toàn: không nguồn nào ra clip thì AI gợi ý tình huống chó mèo đang hợp trend để viết luôn
      s.trends = t; await F.save(s);
      return reply(context, 200, Object.assign({ ok: true }, pub(s)));
    }

    // Logo Fanpage: ảnh PNG đã tải lên (op upload) -> đưa sang Cloudinary làm lớp chèn
    if (op === "logo") {
      const media = String(b.uploadId || "");
      if (!/^m\/[a-f0-9]{16}\.(png|webp|jpg)$/.test(media)) return bad(context, 400, "Chưa có ảnh logo.");
      const s = await F.load();
      if (s.logo && s.logo.blob && s.logo.blob !== media) await F.dropFile(s.logo.blob);
      s.logo = { blob: media, id: "", at: Date.now() };
      // Có Cloudinary thì đưa sang luôn; chưa có thì giữ trong kho KH, đến lúc dựng video sẽ tự đưa sang
      if (F.cldConfigured()) {
        try { await F.cldUpload("image", await F.publicUrl(media, 3600000), { public_id: "domlogo", overwrite: "true", invalidate: "true" }); s.logo.id = "domlogo"; }
        catch (e) { context.log.warn("fb-post logo", e && e.message); }
      }
      await F.save(s);
      return reply(context, 200, Object.assign({ ok: true }, pub(s)));
    }
    // Logo dạng data URL để trình duyệt tự vẽ lên video (dựng trên máy, không cần Cloudinary)
    if (op === "logoData") {
      const s = await F.load();
      if (!s.logo || !s.logo.blob) return reply(context, 200, { ok: true, dataUrl: "" });
      const buf = await F.readFile(s.logo.blob);
      const mime = /\.png$/.test(s.logo.blob) ? "image/png" : /\.webp$/.test(s.logo.blob) ? "image/webp" : "image/jpeg";
      return reply(context, 200, { ok: true, dataUrl: buf ? "data:" + mime + ";base64," + buf.toString("base64") : "" });
    }
    if (op === "logoRemove") { const s = await F.load(); if (s.logo && s.logo.blob) await F.dropFile(s.logo.blob); s.logo = null; await F.save(s); return reply(context, 200, Object.assign({ ok: true }, pub(s))); }

    // Dựng video của bạn: Cloudinary cắt 9:16, chèn chữ 3 giây đầu và logo; trả đường link MP4 để xem trước và đăng
    if (op === "render") {
      const media = String(b.uploadId || "");
      if (!/^m\/[a-f0-9]{16}\.(mp4|mov|webm)$/.test(media)) return bad(context, 400, "Chưa có video.");
      const s = await F.load();
      if (b.logo !== false && s.logo && s.logo.id !== "domlogo" && s.logo.blob) {
        await F.cldUpload("image", await F.publicUrl(s.logo.blob, 3600000), { public_id: "domlogo", overwrite: "true", invalidate: "true" });
        s.logo.id = "domlogo"; await F.save(s);
      }
      const gravity = String(b.gravity || process.env.CLOUDINARY_GRAVITY || "auto").replace(/[^a-z_]/g, "") || "auto";
      const opts = { overlay: b.overlay ? F.clip(b.overlay, 120) : "", logo: b.logo !== false && s.logo && s.logo.id ? s.logo.id : "", gravity };
      // Tải lên kèm lệnh dựng nền (eager async): gói miễn phí không dựng video lớn ngay lập tức
      const url = await F.publicUrl(media, 3600000);
      const extra = { folder: "kh_fbpost", public_id: F.rid(8), eager: F.cldTransform(opts), eager_async: "true" };
      if (/\.mov$/.test(media)) extra.format = "mp4";
      const up = await F.cldUpload("video", url, extra);
      const out = F.cldVideoUrl(up.public_id, opts);
      const st = await F.cldWarm(out, 20000);
      if (!st.ready && !st.processing) {
        // Lỗi thật: thử lại cắt giữa khung (g_auto có thể không có trong gói)
        if (gravity !== "center") {
          const opts2 = Object.assign({}, opts, { gravity: "center" });
          await F.cldUpload("video", url, Object.assign({}, extra, { public_id: up.public_id.split("/").pop(), overwrite: "true", eager: F.cldTransform(opts2) }));
          const out2 = F.cldVideoUrl(up.public_id, opts2), st2 = await F.cldWarm(out2, 20000);
          if (st2.ready || st2.processing) return reply(context, 200, { ok: true, renderUrl: out2, ready: !!st2.ready });
          return bad(context, 502, "Cloudinary không dựng được video: " + (st2.why || st.why || ("mã " + (st2.status || st.status))) + ". Thử bỏ tick Chèn logo hoặc rút ngắn chữ.");
        }
        return bad(context, 502, "Cloudinary không dựng được video: " + (st.why || ("mã " + st.status)) + ".");
      }
      return reply(context, 200, { ok: true, renderUrl: out, ready: !!st.ready });
    }

    if (op === "renderCheck") {
      if (!F.isCldUrl(b.url)) return bad(context, 400, "Đường dẫn không hợp lệ.");
      const st = await F.cldCheck(String(b.url));
      return reply(context, 200, { ok: true, ready: !!st.ready, processing: !!st.processing, why: st.why || "", status: st.status || 0 });
    }

    if (op === "publish") {
      if (!F.fbConfigured()) return bad(context, 503, "Chưa cấu hình FB_PAGE_ID và FB_PAGE_ACCESS_TOKEN trên Azure.");
      const kind = KINDS.indexOf(b.kind) >= 0 ? b.kind : "text";
      let caption = F.clip(b.caption, 5000);
      if (caption.length < 5) return bad(context, 400, "Bài viết đang trống.");
      const s = await F.load();
      caption = F.clip(F.ensureHashtags(caption, s.profile), 5000);
      const L = F.lint(caption, s.profile);
      if (L.block.length) return bad(context, 400, "Bài vi phạm quy tắc: " + L.block.join("; ") + ". Sửa rồi đăng lại.", { block: L.block });
      const media = String(b.uploadId || "");
      const renderUrl = kind === "reel" && F.isCldUrl(b.renderUrl) ? String(b.renderUrl) : "";
      if (kind !== "text" && !renderUrl && !/^m\/[a-f0-9]{16}\.(jpg|png|webp|mp4|mov|webm)$/.test(media)) return bad(context, 400, kind === "reel" ? "Chưa có video." : "Chưa có ảnh.");
      if (kind === "reel" && !renderUrl && !/\.(mp4|mov|webm)$/.test(media)) return bad(context, 400, "Reels cần tệp video.");
      if (kind === "photo" && !/\.(jpg|png|webp)$/.test(media)) return bad(context, 400, "Bài ảnh cần tệp ảnh.");
      let when = null;
      if (b.when === "golden") when = F.nextGolden(s.metrics, s.items.filter((x) => x.status === "scheduled" && x.when).map((x) => x.when));
      else if (Number(b.when) > 0) when = Number(b.when);
      if (when && (when < Date.now() + MIN_AHEAD || when > Date.now() + MAX_AHEAD)) return bad(context, 400, "Giờ hẹn phải cách hiện tại từ 15 phút đến 29 ngày.");

      const it = { id: F.rid(6), kind, caption, overlay: F.clip(b.overlay, 120), media: kind === "text" ? "" : (/^m\//.test(media) ? media : ""), when, status: "sending", createdAt: Date.now(), by: u.email };
      s.items.unshift(it); await F.save(s);
      const done = async (patch) => { const s2 = await F.load(); const x = s2.items.find((y) => y.id === it.id); if (x) Object.assign(x, patch); await F.save(s2); return s2; };
      try {
        if (kind === "text") {
          const r = await F.publishText(caption, when);
          const link = when ? "" : await F.postLink(r.postId);
          const s2 = await done({ status: when ? "scheduled" : "posted", postId: r.postId, link, error: "" });
          return reply(context, 200, Object.assign({ ok: true, item: it.id, when }, pub(s2)));
        }
        const url = renderUrl || await F.publicUrl(media, 48 * 3600000);
        if (kind === "photo") {
          const r = await F.publishPhoto(caption, url, when);
          const link = when ? "" : await F.postLink(r.postId);
          const s2 = await done({ status: when ? "scheduled" : "posted", postId: r.postId, link, error: "" });
          await F.dropFile(media);   // Facebook đã tải ảnh về ngay lúc nhận yêu cầu
          return reply(context, 200, Object.assign({ ok: true, item: it.id, when }, pub(s2)));
        }
        const st = await F.reelStart();
        await done({ videoId: st.videoId, status: "uploading" });
        try { await F.reelUpload(st.videoId, url, st.uploadUrl); } catch (e) {
          if (e.timeout) { const s2 = await done({ status: "uploading", error: "" }); return reply(context, 202, Object.assign({ ok: true, pending: true, item: it.id, msg: e.message }, pub(s2))); }
          throw e;
        }
        return await finishReel(context, it.id);
      } catch (e) {
        const s2 = await done({ status: "failed", error: F.clip(e.message, 400) });
        context.log.warn("fb-post publish", e && e.message);
        return reply(context, e.status === 400 ? 400 : 502, Object.assign({ ok: false, error: e.message }, pub(s2)));
      }
    }

    if (op === "continue") return await finishReel(context, String(b.id || ""));

    if (op === "remove") {
      const s = await F.load(); const i = s.items.findIndex((x) => x.id === String(b.id || ""));
      if (i < 0) return bad(context, 404, "Không tìm thấy bài.");
      const x = s.items[i];
      if (x.status === "sending") return bad(context, 409, "Bài đang gửi, chờ xong rồi xoá.");
      if (x.media) await F.dropFile(x.media);
      s.items.splice(i, 1); await F.save(s);
      return reply(context, 200, Object.assign({ ok: true }, pub(s)));
    }

    if (op === "clearFailed") {
      const s = await F.load(); const keep = [];
      for (const x of s.items) { if (x.status === "failed") { if (x.media) await F.dropFile(x.media); } else keep.push(x); }
      s.items = keep; await F.save(s);
      return reply(context, 200, Object.assign({ ok: true }, pub(s)));
    }

    if (op === "metrics") {
      if (!F.fbConfigured()) return bad(context, 503, "Chưa cấu hình FB_PAGE_ID và FB_PAGE_ACCESS_TOKEN trên Azure.");
      const m = await F.fetchMetrics();
      const s = await F.load(); s.metrics = m;
      // Bài đã hẹn giờ mà nay đã lên trang: chuyển sang "đã đăng", dọn tệp
      for (const x of s.items) {
        if (x.status === "scheduled" && x.when && x.when < Date.now() - 10 * 60000) { x.status = "posted"; if (x.media) { await F.dropFile(x.media); x.media = ""; } }
      }
      await F.save(s);
      return reply(context, 200, Object.assign({ ok: true }, pub(s)));
    }

    if (op === "analyze") {
      const s = await F.load();
      try { s.rules = await F.aiAnalyze(s); } catch (e) {
        if (e.status === 400) return bad(context, 400, e.message);
        context.log.warn("fb-post analyze", e && e.message);
        return bad(context, 502, "AI chưa phân tích được, thử lại sau ít giây.");
      }
      await F.save(s);
      return reply(context, 200, Object.assign({ ok: true }, pub(s)));
    }

    if (op === "clearRules") { const s = await F.load(); s.rules = null; await F.save(s); return reply(context, 200, Object.assign({ ok: true }, pub(s))); }

    return bad(context, 400, "Yêu cầu không hợp lệ.");
  } catch (e) {
    context.log.error("fb-post", e && e.message);
    return bad(context, e.status && e.status < 600 ? e.status : 500, e.status ? e.message : "Lỗi máy chủ, thử lại sau.");
  }
};

// Reels: kiểm tra Facebook đã nhận xong video chưa rồi mới "finish" (đăng ngay hoặc hẹn giờ)
async function finishReel(context, id) {
  const s = await F.load(); const it = s.items.find((x) => x.id === id);
  if (!it || it.kind !== "reel" || !it.videoId) return bad(context, 404, "Không tìm thấy video đang tải.");
  if (it.status !== "uploading") return reply(context, 200, Object.assign({ ok: true }, pub(s)));
  const save = async (patch) => { const s2 = await F.load(); const x = s2.items.find((y) => y.id === id); if (x) Object.assign(x, patch); await F.save(s2); return s2; };
  try {
    const st = await F.reelStatus(it.videoId);
    const up = (st.status.uploading_phase && st.status.uploading_phase.status) || "";
    if (up === "error") { const s2 = await save({ status: "failed", error: "Facebook không tải được video (kiểm tra MP4 H.264, dọc 9:16, tối thiểu 540×960, 3–90 giây)." }); return reply(context, 502, Object.assign({ ok: false, error: s2.items.find((x) => x.id === id).error }, pub(s2))); }
    if (up && up !== "complete") { const s2 = await save({ error: "" }); return reply(context, 202, Object.assign({ ok: true, pending: true, item: id, msg: "Facebook vẫn đang nhận video, bấm Tiếp tục sau ít phút." }, pub(s2))); }
    const when = it.when && it.when > Date.now() + 10 * 60000 ? it.when : null;
    const r = await F.reelFinish(it.videoId, it.caption, when);
    if (it.media) await F.dropFile(it.media);   // Facebook đã nhận xong video
    const link = when ? "" : await F.postLink(r.postId || it.videoId);
    const s2 = await save({ status: when ? "scheduled" : "posted", postId: r.postId || it.videoId, link, error: "", media: "" });
    return reply(context, 200, Object.assign({ ok: true, item: id, when }, pub(s2)));
  } catch (e) {
    const s2 = await save({ error: F.clip(e.message, 400) });
    return reply(context, 502, Object.assign({ ok: false, error: e.message }, pub(s2)));
  }
}

module.exports = handler;
