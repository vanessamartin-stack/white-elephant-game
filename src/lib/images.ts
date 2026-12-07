// Gift image resolving and caching.
// resolveImageUrl: a direct image URL is used as is; otherwise fetch the page and read og:image.
// fetchCachedImage: serve from MEDIA R2, fetching and storing on a miss.
import { getMedia } from './env';

const UA = 'Mozilla/5.0 (compatible; WhiteElephantBot/1.0)';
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

/** Returns a direct image URL for the link, or null when none can be found. */
export async function resolveImageUrl(source: string): Promise<string | null> {
  if (!isHttpUrl(source)) return null;
  if (IMG_EXT.test(new URL(source).pathname)) return source;
  try {
    const res = await fetch(source, { headers: { 'user-agent': UA, accept: 'text/html,image/*;q=0.9,*/*;q=0.5' }, redirect: 'follow', signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    const type = res.headers.get('content-type') || '';
    if (type.startsWith('image/')) { res.body?.cancel(); return res.url || source; }
    if (!type.includes('html')) { res.body?.cancel(); return null; }
    const html = (await res.text()).slice(0, 500_000);
    return findOgImage(html, res.url || source);
  } catch {
    return null;
  }
}

async function hashKey(s: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Image bytes for a resolved URL, from R2 when cached. Null on failure. */
export async function fetchCachedImage(imageUrl: string): Promise<{ body: ArrayBuffer | ReadableStream; type: string } | null> {
  const bucket = getMedia();
  const key = 'gift-images/' + (await hashKey(imageUrl));
  if (bucket) {
    const hit = await bucket.get(key).catch(() => null);
    if (hit) return { body: hit.body as unknown as ReadableStream, type: hit.httpMetadata?.contentType || 'image/jpeg' };
  }
  try {
    const res = await fetch(imageUrl, { headers: { 'user-agent': UA, accept: 'image/*' }, redirect: 'follow', signal: AbortSignal.timeout(10000) });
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
