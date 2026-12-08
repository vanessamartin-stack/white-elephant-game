// Self-chosen sign-in PINs: 4 to 6 digits, stored as a salted PBKDF2-SHA256 hash.
// The first sign-in for an email sets its PIN. An admin reset deletes the row so the next sign-in sets a new one.
import type { Sql } from './db';

export const MAX_FAILS = 5;
export const LOCK_MINUTES = 15;
// Cloudflare Workers caps PBKDF2 at 100,000 iterations.
const ITERATIONS = 100_000;

export function isValidPin(pin: string): boolean {
  return /^\d{4,6}$/.test(pin);
}

const hex = (b: ArrayBuffer | Uint8Array) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, '0')).join('');
const unhex = (s: string) => new Uint8Array((s.match(/../g) ?? []).map((h) => parseInt(h, 16)));

async function derive(pin: string, salt: Uint8Array, iterations: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256);
  return hex(bits);
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

/** True when the email already has a PIN. */
export async function hasPin(sql: Sql, email: string): Promise<boolean> {
  const r = await sql`select 1 from access_codes where email = ${email} and pin_hash is not null`;
  return r.length > 0;
}

/** Sets the PIN only if none exists yet. Returns false when someone set one first. */
export async function setPin(sql: Sql, email: string, pin: string): Promise<boolean> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const h = `pbkdf2$${ITERATIONS}$${await derive(pin, salt, ITERATIONS)}`;
  const r = await sql`insert into access_codes (email, pin_hash, pin_salt, last_used_at)
    values (${email}, ${h}, ${hex(salt)}, now())
    on conflict (email) do update set pin_hash = excluded.pin_hash, pin_salt = excluded.pin_salt,
      failed_attempts = 0, locked_until = null, last_used_at = now(), issued_at = now()
      where access_codes.pin_hash is null
    returning email`;
  return r.length > 0;
}

/** Clears an email's PIN so the next sign-in sets a new one. */
export async function resetPin(sql: Sql, email: string) {
  await sql`delete from access_codes where email = ${email}`;
}

export type VerifyResult = 'ok' | 'invalid' | 'locked' | 'no-pin';

/** Checks a PIN, counting failures. After MAX_FAILS the email locks for LOCK_MINUTES. */
export async function verifyPin(sql: Sql, email: string, pin: string): Promise<VerifyResult> {
  const r = await sql`select pin_hash, pin_salt, failed_attempts, coalesce(locked_until > now(), false) as locked
    from access_codes where email = ${email}`;
  const row = r[0];
  if (!row || !row.pin_hash) return 'no-pin';
  if (row.locked) return 'locked';
  const [, iter, stored] = String(row.pin_hash).split('$');
  const ok = isValidPin(pin) && safeEqual(await derive(pin, unhex(row.pin_salt), Number(iter)), stored ?? '');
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
