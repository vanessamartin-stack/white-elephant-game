// Gift image resolving and caching.
// resolveImageUrl: a direct image URL is used as is; otherwise fetch the page and read og:image,
// then Amazon-specific markup and generic fallbacks.
// fetchCachedImage: serve from MEDIA R2, fetching and storing on a miss.
import { getMedia } from './env';

const CHROME_VERSION = ['124', '0', '0', '0'].join('.');
const UA = `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${CHROME_VERSION} Safari/537.36`;
const PAGE_HEADERS = {
  'user-agent': UA,
  accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
  'accept-language': 'en-US,en;q=0.9',
};
const MAX_BYTES = 8 * 1024 * 1024;
const IMG_EXT = /\.(png|jpe?g|gif|webp|avif|svg)(\?|#|$)/i;

export function isHttpUrl(raw: string): boolean {
  try { const u = new URL(raw); return u.protocol === 'https:' || u.protocol === 'http:'; } catch { return false; }
}

function attr(tag: string, name: string): string | null {
  const m = tag.match(new RegExp(name + '\\s*=\\s*("([^"]*)"|\'([^\']*)\')', 'i'));
  return m ? (m[2] ?? m[3] ?? null) : null;
}

function decode(s: string): string {
  return s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
}

export function findOgImage(html: string, base: string): string | null {
  const metas = html.match(/<meta\b[^>]*>/gi) || [];
  const wanted = ['og:image:secure_url', 'og:image', 'og:image:url', 'twitter:image', 'twitter:image:src'];
  for (const key of wanted) {
    for (const tag of metas) {
      const k = (attr(tag, 'property') || attr(tag, 'name') || '').toLowerCase();
      if (k === key) {
        const c = attr(tag, 'content');
        if (c) { try { return new URL(decode(c), base).toString(); } catch { /* skip */ } }
      }
    }
  }
  return null;
}

/** Amazon product links become https://www.amazon.com/dp/ASIN, without tracking. Others are unchanged. */
export function normalizeProductUrl(raw: string): string {
  try {
    const u = new URL(raw);
    if (!/(^|\.)amazon\.[a-z.]+$/i.test(u.hostname)) return raw;
    const m = u.pathname.match(/\/(?:dp|gp\/product|gp\/aw\/d)\/([A-Z0-9]{10})(?:[/?]|$)/i);
    return m ? `https://www.amazon.com/dp/${m[1].toUpperCase()}` : raw;
  } catch { return raw; }
}

function abs(u: string | null | undefined, base: string): string | null {
  if (!u) return null;
  const s = decode(u.trim());
  if (!s || s.startsWith('data:')) return null;
  try { const r = new URL(s, base); return r.protocol === 'https:' || r.protocol === 'http:' ? r.toString() : null; } catch { return null; }
}

/** Amazon-specific markup, then generic fallbacks, for pages with no og:image. */
export function findFallbackImage(html: string, base: string): string | null {
  const imgs = html.match(/<img\b[^>]*>/gi) || [];
  const landing = imgs.find((t) => /\bid\s*=\s*["']landingImage["']/i.test(t)) || imgs.find((t) => /\bid\s*=\s*["']imgBlkFront["']/i.test(t));
  if (landing) {
    const hi = abs(attr(landing, 'data-old-hires'), base);
    if (hi) return hi;
    const dyn = attr(landing, 'data-a-dynamic-image');
    if (dyn) {
      try {
        const map = JSON.parse(decode(dyn)) as Record<string, [number, number]>;
        let best: string | null = null; let area = -1;
        for (const [k, v] of Object.entries(map)) { const a = (v?.[0] || 0) * (v?.[1] || 0); if (a > area) { area = a; best = k; } }
        const b = abs(best, base); if (b) return b;
      } catch { /* skip */ }
    }
    const src = abs(attr(landing, 'src'), base);
    if (src) return src;
  }
  const hiRes = html.match(/"hiRes"\s*:\s*"(https:[^"]+)"/);
  if (hiRes) { const h = abs(hiRes[1].replace(/\\\//g, '/'), base); if (h) return h; }
  const links = html.match(/<link\b[^>]*>/gi) || [];
  for (const t of links) {
    if ((attr(t, 'rel') || '').toLowerCase() === 'image_src') { const h = abs(attr(t, 'href'), base); if (h) return h; }
  }
  // First large <img> with stated dimensions of at least 200px.
  for (const t of imgs.slice(0, 200)) {
    const w = parseInt(attr(t, 'width') || '0', 10); const h = parseInt(attr(t, 'height') || '0', 10);
    if (w >= 200 && h >= 200) { const s = abs(attr(t, 'src'), base); if (s && !/\.svg(\?|$)/i.test(s)) return s; }
  }
  return null;
}

/** Returns a direct image URL for the link, or null when none can be found. */
export async function resolveImageUrl(raw: string): Promise<string | null> {
  if (!isHttpUrl(raw)) return null;
  if (IMG_EXT.test(new URL(raw).pathname)) return raw;
  const source = normalizeProductUrl(raw);
  try {
    const res = await fetch(source, { headers: PAGE_HEADERS, redirect: 'follow', signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    const type = res.headers.get('content-type') || '';
    if (type.startsWith('image/')) { res.body?.cancel(); return res.url || source; }
    if (!type.includes('html')) { res.body?.cancel(); return null; }
    const html = (await res.text()).slice(0, 500_000);
    const base = res.url || source;
    return findOgImage(html, base) || findFallbackImage(html, base);
  } catch {
    return null;
  }
}

async function hashKey(s: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('');
}

// Uploaded photos are stored in image_url as `r2:gift-uploads/<random>`.
export const UPLOAD_PREFIX = 'r2:';
export const UPLOAD_MAX = 5 * 1024 * 1024;
export const isUpload = (v: string | null | undefined): v is string => !!v && v.startsWith(UPLOAD_PREFIX);

/** Image type from magic bytes: JPEG, PNG, WebP or GIF. Null for anything else. */
export function sniffImage(b: Uint8Array): string | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return 'image/png';
  if (b.length >= 6 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38 && (b[4] === 0x37 || b[4] === 0x39) && b[5] === 0x61) return 'image/gif';
  if (b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp';
  return null;
}

/** Validates and stores an uploaded photo. Returns the image_url value, or an error message. */
export async function storeUpload(file: File): Promise<{ value: string } | { error: string }> {
  if (file.size > UPLOAD_MAX) return { error: 'That photo is over 5 MB. Try a smaller one.' };
  const buf = await file.arrayBuffer();
  const type = sniffImage(new Uint8Array(buf.slice(0, 16)));
  if (!type) return { error: 'Upload a JPEG, PNG, WebP or GIF.' };
  const bucket = getMedia();
  if (!bucket) return { error: 'Photo uploads are not set up yet. Use a link instead.' };
  const rand = [...crypto.getRandomValues(new Uint8Array(16))].map((x) => x.toString(16).padStart(2, '0')).join('');
  const key = 'gift-uploads/' + rand;
  await bucket.put(key, buf, { httpMetadata: { contentType: type } });
  return { value: UPLOAD_PREFIX + key };
}

export async function deleteUpload(value: string | null | undefined): Promise<void> {
  if (!isUpload(value)) return;
  await getMedia()?.delete(value.slice(UPLOAD_PREFIX.length)).catch(() => {});
}

/** Image bytes for a resolved URL or an upload key, from R2 when cached. Null on failure. */
export async function fetchCachedImage(imageUrl: string): Promise<{ body: ArrayBuffer | ReadableStream; type: string } | null> {
  const bucket = getMedia();
  if (isUpload(imageUrl)) {
    const obj = bucket ? await bucket.get(imageUrl.slice(UPLOAD_PREFIX.length)).catch(() => null) : null;
    return obj ? { body: obj.body as unknown as ReadableStream, type: obj.httpMetadata?.contentType || 'image/jpeg' } : null;
  }
  const key = 'gift-images/' + (await hashKey(imageUrl));
  if (bucket) {
    const hit = await bucket.get(key).catch(() => null);
    if (hit) return { body: hit.body as unknown as ReadableStream, type: hit.httpMetadata?.contentType || 'image/jpeg' };
  }
  try {
    const res = await fetch(imageUrl, { headers: { 'user-agent': UA, accept: 'image/avif,image/webp,image/*,*/*;q=0.8', 'accept-language': 'en-US,en;q=0.9' }, redirect: 'follow', signal: AbortSignal.timeout(10000) });
    const type = res.headers.get('content-type') || '';
    if (!res.ok || !type.startsWith('image/')) return null;
    const buf = await res.arrayBuffer();
    if (buf.byteLength > MAX_BYTES) return null;
    if (bucket) await bucket.put(key, buf, { httpMetadata: { contentType: type } }).catch(() => {});
    return { body: buf, type };
  } catch {
    return null;
  }
}
