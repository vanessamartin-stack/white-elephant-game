// Issues (or rotates) a private sign-in code for one email and prints it once.
// Use it to give the first admin a code; after that, admins can issue codes from /admin.
// Usage: DATABASE_URL=postgres://... node scripts/issue-code.mjs someone@webflow.com
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { webcrypto as crypto } from 'node:crypto';
import postgres from 'postgres';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
for (const f of ['.env', '.dev.vars']) {
  const p = join(root, f);
  if (existsSync(p) && typeof process.loadEnvFile === 'function') {
    try { process.loadEnvFile(p); } catch { /* ignore malformed file */ }
  }
}

const email = String(process.argv[2] ?? '').trim().toLowerCase();
if (!/^[^\s@]+@webflow\.com$/.test(email)) {
  console.error('Usage: node scripts/issue-code.mjs someone@webflow.com');
  process.exit(1);
}
const url = process.env.DATABASE_URL;
if (!url) { console.error('DATABASE_URL is not set.'); process.exit(1); }

// Keep in sync with src/lib/codes.ts
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const buf = new Uint32Array(12);
crypto.getRandomValues(buf);
const raw = Array.from(buf, (n) => ALPHABET[n % ALPHABET.length]).join('');
const code = `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8)}`;
const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${email}:${raw}`));
const hash = Buffer.from(digest).toString('hex');

const sql = postgres(url, { max: 1, onnotice: () => {} });
try {
  await sql`insert into access_codes (email, code_hash) values (${email}, ${hash})
    on conflict (email) do update set code_hash = excluded.code_hash, issued_at = now(),
      last_used_at = null, failed_attempts = 0, locked_until = null`;
  console.log(`Code for ${email}: ${code}`);
  console.log('Send it privately. It replaces any earlier code for this email.');
} catch (err) {
  console.error('Could not issue code:', err.message, '(did you run npm run db:setup?)');
  process.exitCode = 1;
} finally {
  await sql.end({ timeout: 5 });
}
