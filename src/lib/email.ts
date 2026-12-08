// Sends sign-in codes through Resend's HTTP API (plain fetch, works on Cloudflare Workers).
import { getEnv } from './env';
import { CODE_TTL_MINUTES } from './codes';

/** Names of missing email settings, empty when email is ready. */
export function missingEmailConfig(): string[] {
  return ['RESEND_API_KEY', 'EMAIL_FROM'].filter((n) => !getEnv(n));
}

export async function sendCodeEmail(to: string, code: string): Promise<void> {
  const key = getEnv('RESEND_API_KEY');
  const from = getEnv('EMAIL_FROM');
  if (!key || !from) throw new Error('Email is not configured');
  const text = `Your White Elephant sign-in code is ${code}\n\nIt expires in ${CODE_TTL_MINUTES} minutes. If you did not ask for it, you can ignore this email.\n\nSee you at the gift swap.`;
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:420px;margin:0 auto;padding:24px;color:#080808">
  <p style="font-size:16px;margin:0 0 16px">🎁 Here is your White Elephant sign-in code:</p>
  <p style="font-size:32px;font-weight:700;letter-spacing:6px;margin:0 0 16px;font-family:'Courier New',monospace">${code}</p>
  <p style="font-size:14px;color:#5a5a5a;margin:0">It expires in ${CODE_TTL_MINUTES} minutes. Didn't ask for it? Ignore this email.</p>
</div>`;
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from, to: [to], subject: `🎁 Your code: ${code}`, text, html }),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}: ${(await res.text()).slice(0, 300)}`);
}
