// Emailed one-time sign-in codes: 6 digits, stored only as a hash, 10-minute expiry, single use.
import type { Sql } from './db';

export const CODE_TTL_MINUTES = 10;
export const MAX_FAILS = 5;
export const LOCK_MINUTES = 15;
export const SEND_GAP_SECONDS = 60;
export const SENDS_PER_HOUR = 5;

export function generateCode(): string {
  const buf = new Uint32Array(1);
  // Rejection sampling avoids modulo bias.
  const limit = Math.floor(0x100000000 / 1_000_000) * 1_000_000;
  do crypto.getRandomValues(buf); while (buf[0] >= limit);
  return String(buf[0] % 1_000_000).padStart(6, '0');
}

export function normalizeCode(raw: unknown): string {
  return String(raw ?? '').replace(/\D/g, '');
}

export async function hashCode(email: string, code: string): Promise<string> {
  const data = new TextEncoder().encode(`${email}:${normalizeCode(code)}`);
  const d = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, '0')).join('');
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

export type IssueResult = { ok: true; code: string } | { ok: false; reason: 'too-soon' | 'hourly' | 'locked' };

/**
 * Creates a fresh code for an email if the send limits allow it, replacing any earlier one.
 * Returns the plain code to email: never store or log it.
 */
export async function issueCode(sql: Sql, email: string): Promise<IssueResult> {
  const r = await sql`select
      locked_until > now() as locked,
      last_sent_at > now() - make_interval(secs => ${SEND_GAP_SECONDS}) as too_soon,
      (send_window_start > now() - interval '1 hour' and send_count >= ${SENDS_PER_HOUR}) as hourly
    from access_codes where email = ${email}`;
  const row = r[0];
  if (row?.locked) return { ok: false, reason: 'locked' };
  if (row?.too_soon) return { ok: false, reason: 'too-soon' };
  if (row?.hourly) return { ok: false, reason: 'hourly' };
  const code = generateCode();
  const h = await hashCode(email, code);
  await sql`insert into access_codes (email, code_hash, expires_at, last_sent_at, send_window_start, send_count)
    values (${email}, ${h}, now() + make_interval(mins => ${CODE_TTL_MINUTES}), now(), now(), 1)
    on conflict (email) do update set code_hash = excluded.code_hash, issued_at = now(),
      expires_at = excluded.expires_at, last_sent_at = now(),
      send_window_start = case when access_codes.send_window_start > now() - interval '1 hour'
        then access_codes.send_window_start else now() end,
      send_count = case when access_codes.send_window_start > now() - interval '1 hour'
        then access_codes.send_count + 1 else 1 end`;
  return { ok: true, code };
}

export type VerifyResult = 'ok' | 'invalid' | 'locked';

/** Checks a code, counting failures. A correct code is cleared so it works once. After MAX_FAILS the email locks for LOCK_MINUTES. */
export async function verifyCode(sql: Sql, email: string, code: string): Promise<VerifyResult> {
  const r = await sql`select code_hash, failed_attempts, locked_until > now() as locked,
      coalesce(expires_at > now(), false) as live
    from access_codes where email = ${email}`;
  const row = r[0];
  if (!row) return 'invalid';
  if (row.locked) return 'locked';
  const ok = !!row.code_hash && row.live && safeEqual(await hashCode(email, code), row.code_hash);
  if (ok) {
    // Conditional on the same hash so two parallel requests cannot both use one code.
    const used = await sql`update access_codes set code_hash = null, expires_at = null, failed_attempts = 0,
        locked_until = null, last_used_at = now()
      where email = ${email} and code_hash = ${row.code_hash} returning email`;
    if (used.length) return 'ok';
    return 'invalid';
  }
  const fails = Number(row.failed_attempts) + 1;
  if (fails >= MAX_FAILS) {
    await sql`update access_codes set failed_attempts = 0, code_hash = null, expires_at = null,
        locked_until = now() + make_interval(mins => ${LOCK_MINUTES}) where email = ${email}`;
    return 'locked';
  }
  await sql`update access_codes set failed_attempts = ${fails} where email = ${email}`;
  return 'invalid';
}
