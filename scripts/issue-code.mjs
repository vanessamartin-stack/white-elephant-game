// Break-glass: prints a one-time sign-in code for one email when email delivery is down.
// Same format and rules as emailed codes: 6 digits, 10-minute expiry, single use.
// Needs db/migrations/004_email_codes.sql applied.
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
const TTL_MINUTES = 10;
const buf = new Uint32Array(1);
const limit = Math.floor(0x100000000 / 1_000_000) * 1_000_000;
do crypto.getRandomValues(buf); while (buf[0] >= limit);
const code = String(buf[0] % 1_000_000).padStart(6, '0');
const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${email}:${code}`));
const hash = Buffer.from(digest).toString('hex');

const sql = postgres(url, { max: 1, onnotice: () => {} });
try {
  await sql`insert into access_codes (email, code_hash, expires_at)
    values (${email}, ${hash}, now() + make_interval(mins => ${TTL_MINUTES}))
    on conflict (email) do update set code_hash = excluded.code_hash, issued_at = now(),
      expires_at = excluded.expires_at, failed_attempts = 0, locked_until = null`;
  console.log(`Code for ${email}: ${code}`);
  console.log(`Works once, expires in ${TTL_MINUTES} minutes. Send it privately.`);
} catch (err) {
  console.error('Could not issue code:', err.message, '(did you apply 004_email_codes.sql?)');
  process.exitCode = 1;
} finally {
  await sql.end({ timeout: 5 });
}
