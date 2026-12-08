// Break-glass: clears the PIN for one email so its next sign-in sets a new one.
// Use it if no admin can sign in. Admins can also reset PINs from /admin.
// Usage: DATABASE_URL=postgres://... node scripts/issue-code.mjs someone@webflow.com
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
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

const sql = postgres(url, { max: 1, onnotice: () => {} });
try {
  const r = await sql`delete from access_codes where email = ${email} returning email`;
  console.log(r.length ? `PIN cleared for ${email}. They set a new one on next sign-in.` : `${email} had no PIN.`);
} catch (err) {
  console.error('Could not reset PIN:', err.message);
  process.exitCode = 1;
} finally {
  await sql.end({ timeout: 5 });
}
