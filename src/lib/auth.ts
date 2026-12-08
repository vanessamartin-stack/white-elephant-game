// Authentication, isolated here so it can be swapped for Okta SSO later.
//
// Sign-in needs an email plus the private access code an admin issued for that
// email (see src/lib/codes.ts). Only call signIn() after verifyCode() returns 'ok'.
// This proves the person holds the code that was sent to them, so codes must be
// delivered privately (e.g. Slack DM). Admins are emails in ADMIN_EMAILS and sign in
// the same way with their own code; the first admin code comes from scripts/issue-code.mjs.
import type { APIContext } from 'astro';
import { getEnv } from './env';

export const ALLOWED_DOMAIN = 'webflow.com';

export interface SessionUser { email: string; oktaId?: string }

type Ctx = Pick<APIContext, 'session'>;

export function normalizeEmail(raw: unknown): string {
  return String(raw ?? '').trim().toLowerCase();
}

export function isAllowedEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+$/.test(email) && email.endsWith('@' + ALLOWED_DOMAIN);
}

export async function getUser(ctx: Ctx): Promise<SessionUser | null> {
  const u = (await ctx.session?.get('user')) as SessionUser | undefined;
  return u && u.email ? u : null;
}

export async function signIn(ctx: Ctx, email: string, extra: Partial<SessionUser> = {}): Promise<SessionUser> {
  const e = normalizeEmail(email);
  if (!isAllowedEmail(e)) throw new Error('Use your @' + ALLOWED_DOMAIN + ' email address.');
  const user: SessionUser = { email: e, ...extra };
  await ctx.session?.regenerate();
  ctx.session?.set('user', user);
  return user;
}

export function signOut(ctx: Ctx): void {
  ctx.session?.destroy();
}

export function adminEmails(): string[] {
  return (getEnv('ADMIN_EMAILS') || '').split(',').map(normalizeEmail).filter(Boolean);
}

export function isAdmin(user: SessionUser | null): boolean {
  return !!user && adminEmails().includes(user.email);
}

/** Returns the admin user, or a Response (401/403) the route should return. */
export async function requireAdmin(ctx: Ctx): Promise<SessionUser | Response> {
  const user = await getUser(ctx);
  if (!user) return json({ error: 'Sign in first.' }, 401);
  if (!isAdmin(user)) return json({ error: 'Admins only.' }, 403);
  return user;
}

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}
