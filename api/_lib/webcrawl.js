// Quét một website chính thức (cùng tên miền, vài chục trang) lấy chữ để đưa vào kho kiến thức cho AI.
// An toàn: chỉ http(s), chặn địa chỉ nội bộ/localhost (kể cả khi chuyển hướng), giới hạn số trang, dung lượng, thời gian.
const dns = require("dns").promises;
const net = require("net");
const kb = require("./kai-kb");

const UA = "Mozilla/5.0 (compatible; KAI-bot/1.0)";
const SKIP_EXT = /\.(jpe?g|png|gif|svg|webp|ico|pdf|zip|rar|docx?|xlsx?|pptx?|mp4|mp3|css|js|json|xml|woff2?|ttf)(\?|$)/i;
const SKIP_PATH = /(login|dang-nhap|dang-ky|register|cart|gio-hang|checkout|thanh-toan|account|tai-khoan|wp-admin|wp-login|feed|tag\/|search|tim-kiem|\/page\/\d)/i;
const PRIORITY = /(san-pham|product|may-loc|loc-nuoc|bep-tu|binh-nuoc|gia-dung|bao-hanh|chinh-sach|cong-nghe|tinh-nang|thong-so|so-sanh|huong-dan|ve-chung-toi|gioi-thieu|chung-nhan|khuyen-mai)/i;

function privateIp(ip) {
  if (net.isIPv4(ip)) {
    const p = ip.split(".").map(Number);
    return p[0] === 10 || p[0] === 127 || p[0] === 0 || (p[0] === 169 && p[1] === 254) || (p[0] === 172 && p[1] >= 16 && p[1] <= 31) || (p[0] === 192 && p[1] === 168) || (p[0] === 100 && p[1] >= 64 && p[1] <= 127);
  }
  const x = String(ip).toLowerCase();
  if (x.startsWith("::ffff:")) return privateIp(x.slice(7));
  return x === "::1" || x === "::" || x.startsWith("fc") || x.startsWith("fd") || x.startsWith("fe8") || x.startsWith("fe9") || x.startsWith("fea") || x.startsWith("feb");
}
async function assertSafe(u) {
  if (!/^https?:$/.test(u.protocol)) throw new Error("Chỉ hỗ trợ địa chỉ http hoặc https.");
  const h = u.hostname;
  if (!h || h === "localhost" || h.endsWith(".local") || h.endsWith(".internal")) throw new Error("Địa chỉ không được phép.");
  if (net.isIP(h)) { if (privateIp(h)) throw new Error("Địa chỉ không được phép."); return; }
  const addrs = await dns.lookup(h, { all: true });
  if (!addrs.length || addrs.some((a) => privateIp(a.address))) throw new Error("Địa chỉ không được phép.");
}
async function getHtml(url, ms) {
  let cur = new URL(url);
  for (let hop = 0; hop < 4; hop++) {
    await assertSafe(cur);
    const ac = new AbortController(), t = setTimeout(() => ac.abort(), ms || 10000);
    let r;
    try { r = await fetch(cur.href, { signal: ac.signal, redirect: "manual", headers: { "User-Agent": UA, "Accept": "text/html,application/xhtml+xml", "Accept-Language": "vi,en;q=0.5" } }); }
    finally { clearTimeout(t); }
    if (r.status >= 300 && r.status < 400 && r.headers.get("location")) { cur = new URL(r.headers.get("location"), cur); continue; }
    if (!r.ok) throw new Error("HTTP " + r.status);
    const ct = String(r.headers.get("content-type") || "");
    if (ct && !/html|xml/i.test(ct)) throw new Error("Không phải trang chữ.");
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > 1500000) throw new Error("Trang quá lớn.");
    return { html: buf.toString("utf8"), url: cur.href };
  }
  throw new Error("Chuyển hướng quá nhiều.");
}
const hostKey = (h) => String(h || "").toLowerCase().replace(/^www\./, "");
function links(html, base) {
  const out = new Set(), re = /<a\s[^>]*href\s*=\s*["']([^"'#]+)(?:#[^"']*)?["']/gi; let m;
  while ((m = re.exec(html))) {
    try {
      const u = new URL(m[1].replace(/&amp;/g, "&"), base);
      if (!/^https?:$/.test(u.protocol) || hostKey(u.hostname) !== hostKey(base.hostname)) continue;
      u.hash = ""; if (SKIP_EXT.test(u.pathname) || SKIP_PATH.test(u.pathname)) continue;
      out.add(u.href.replace(/\/$/, ""));
    } catch (e) { /* bỏ link hỏng */ }
  }
  return Array.from(out);
}
// Trả { pages:[{url,title,text}], tried, errors:[] }
async function crawl(startUrl, opt) {
  const max = Math.max(1, Math.min(30, Number(opt && opt.max) || 15)), depthMax = 2;
  const start = new URL(startUrl); await assertSafe(start);
  const seen = new Set([start.href.replace(/\/$/, "")]), pages = [], errors = [];
  let level = [start.href], tried = 0;
  for (let d = 0; d <= depthMax && level.length && pages.length < max; d++) {
    const next = [];
    const batch = level.slice(0, max * 3);
    for (let i = 0; i < batch.length && pages.length < max; i += 4) {
      const part = batch.slice(i, i + 4).slice(0, max - pages.length + 2);
      const res = await Promise.all(part.map(async (u) => { tried++; try { return await getHtml(u); } catch (e) { errors.push(u + ": " + String((e && e.message) || e).slice(0, 80)); return null; } }));
      res.forEach((r) => {
        if (!r || pages.length >= max) return;
        const text = kb.extractTextFromHtml(r.html).slice(0, 12000);
        if (text.length >= 200) pages.push({ url: r.url, title: kb.extractTitleFromHtml(r.html) || r.url, text });
        if (d < depthMax) links(r.html, new URL(r.url)).forEach((l) => { if (!seen.has(l)) { seen.add(l); next.push(l); } });
      });
    }
    next.sort((a, b) => (PRIORITY.test(b) ? 1 : 0) - (PRIORITY.test(a) ? 1 : 0));
    level = next;
  }
  return { pages, tried, errors: errors.slice(0, 8) };
}
module.exports = { crawl, privateIp, assertSafe };
