// Private access codes: one per email, issued by an admin, stored only as a hash.
// This proves "the person holds the code the admin sent", nothing stronger.
import type { Sql } from './db';

// No 0/O/1/I/L to avoid misreading codes sent in chat.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LEN = 12; // ~59 bits
export const MAX_FAILS = 5;
export const LOCK_MINUTES = 15;

export function generateCode(): string {
  const buf = new Uint32Array(CODE_LEN);
  crypto.getRandomValues(buf);
  let s = '';
  for (let i = 0; i < CODE_LEN; i++) s += ALPHABET[buf[i] % ALPHABET.length];
  return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8)}`;
}

export function normalizeCode(raw: unknown): string {
  return String(raw ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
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

export interface CodeRow { email: string; issued_at: string; last_used_at: string | null; locked_until: string | null }

export async function listCodes(sql: Sql): Promise<CodeRow[]> {
  return sql<CodeRow[]>`select email, issued_at, last_used_at, locked_until from access_codes order by email`;
}

/** Creates or replaces the code for an email. Returns the plain code: show it once, never store it. */
export async function issueCode(sql: Sql, email: string): Promise<string> {
  const code = generateCode();
  const h = await hashCode(email, code);
  await sql`insert into access_codes (email, code_hash) values (${email}, ${h})
    on conflict (email) do update set code_hash = excluded.code_hash, issued_at = now(),
      last_used_at = null, failed_attempts = 0, locked_until = null`;
  return code;
}

export async function revokeCode(sql: Sql, email: string) {
  await sql`delete from access_codes where email = ${email}`;
}

export type VerifyResult = 'ok' | 'invalid' | 'locked';

/** Checks a code, counting failures. After MAX_FAILS the email locks for LOCK_MINUTES. */
export async function verifyCode(sql: Sql, email: string, code: string): Promise<VerifyResult> {
  const r = await sql`select code_hash, failed_attempts, locked_until > now() as locked from access_codes where email = ${email}`;
  const row = r[0];
  if (!row) return 'invalid';
  if (row.locked) return 'locked';
  const ok = safeEqual(await hashCode(email, code), row.code_hash);
  if (ok) {
    await sql`update access_codes set failed_attempts = 0, locked_until = null, last_used_at = now() where email = ${email}`;
    return 'ok';
  }
  const fails = Number(row.failed_attempts) + 1;
  if (fails >= MAX_FAILS) {
    await sql`update access_codes set failed_attempts = 0, locked_until = now() + make_interval(mins => ${LOCK_MINUTES}) where email = ${email}`;
    return 'locked';
  }
  await sql`update access_codes set failed_attempts = ${fails} where email = ${email}`;
  return 'invalid';
}
