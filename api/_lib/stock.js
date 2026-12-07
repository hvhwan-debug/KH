// Tìm ảnh minh hoạ miễn phí (Pexels, Unsplash) cho slide. Cần PEXELS_API_KEY và/hoặc UNSPLASH_ACCESS_KEY ở Function App.
// Ảnh nhúng trực tiếp từ máy chủ của nguồn (không tải về), kèm ghi công tác giả theo điều khoản của từng nguồn.
const env = process.env;
const HOSTS = /^https:\/\/(images\.pexels\.com|images\.unsplash\.com)\//;
const okUrl = (u) => HOSTS.test(String(u || ""));
const configured = () => !!(env.PEXELS_API_KEY || env.UNSPLASH_ACCESS_KEY);
async function get(url, headers) {
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), 9000);
  try { const r = await fetch(url, { headers, signal: ac.signal }); if (!r.ok) throw new Error("HTTP " + r.status); return await r.json(); } finally { clearTimeout(t); }
}
async function search(q, n) {
  q = String(q || "").replace(/\s+/g, " ").trim().slice(0, 80); n = Math.max(1, Math.min(24, n || 12));
  if (!q) return { items: [], sources: [] };
  const out = [], used = [], errs = [];
  if (env.PEXELS_API_KEY) {
    try {
      const j = await get("https://api.pexels.com/v1/search?orientation=landscape&per_page=" + n + "&query=" + encodeURIComponent(q), { Authorization: env.PEXELS_API_KEY });
      (j.photos || []).forEach((p) => { const u = p.src && (p.src.large || p.src.medium); if (okUrl(u)) out.push({ id: "px" + p.id, thumb: (p.src.medium || u), url: u, credit: "Ảnh của " + String(p.photographer || "").slice(0, 60) + " trên Pexels", link: p.url, source: "pexels" }); });
      used.push("pexels");
    } catch (e) { errs.push("Pexels: " + e.message); }
  }
  if (env.UNSPLASH_ACCESS_KEY) {
    try {
      const j = await get("https://api.unsplash.com/search/photos?orientation=landscape&per_page=" + n + "&query=" + encodeURIComponent(q), { Authorization: "Client-ID " + env.UNSPLASH_ACCESS_KEY });
      (j.results || []).forEach((p) => { const u = p.urls && p.urls.regular; if (okUrl(u)) out.push({ id: "us" + p.id, thumb: (p.urls.small || u), url: u, credit: "Ảnh của " + String((p.user && p.user.name) || "").slice(0, 60) + " trên Unsplash", link: (p.links && p.links.html) || "", dl: (p.links && p.links.download_location) || "", source: "unsplash" }); });
      used.push("unsplash");
    } catch (e) { errs.push("Unsplash: " + e.message); }
  }
  // xen kẽ hai nguồn để admin thấy đa dạng
  const a = out.filter((x) => x.source === "pexels"), b = out.filter((x) => x.source === "unsplash"), mix = [];
  for (let i = 0; i < Math.max(a.length, b.length); i++) { if (a[i]) mix.push(a[i]); if (b[i]) mix.push(b[i]); }
  return { items: mix.slice(0, n), sources: used, errors: errs };
}
// Unsplash yêu cầu báo một lượt "tải" khi ảnh được dùng
async function ping(dl) { if (env.UNSPLASH_ACCESS_KEY && /^https:\/\/api\.unsplash\.com\//.test(String(dl || ""))) { try { await get(dl, { Authorization: "Client-ID " + env.UNSPLASH_ACCESS_KEY }); } catch (e) {} } }
module.exports = { search, ping, okUrl, configured };
