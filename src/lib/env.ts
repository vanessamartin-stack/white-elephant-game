// Runtime environment access. Reads Cloudflare bindings/vars first, then process.env.
import { env as cfEnv } from 'cloudflare:workers';

export function getEnv(name: string): string | undefined {
  const fromCf = (cfEnv as unknown as Record<string, unknown> | undefined)?.[name];
  if (typeof fromCf === 'string' && fromCf) return fromCf;
  const proc = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process;
  return proc?.env?.[name] || undefined;
}

/** R2 bucket for cached gift images, or null when the binding is missing. */
export function getMedia(): R2Bucket | null {
  return ((cfEnv as unknown as { MEDIA?: R2Bucket })?.MEDIA) ?? null;
}
