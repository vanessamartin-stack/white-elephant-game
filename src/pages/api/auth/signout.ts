import type { APIRoute } from 'astro';
import { signOut } from '../../../lib/auth';
import { url } from '../../../lib/url';

export const GET: APIRoute = (ctx) => {
  signOut(ctx);
  return ctx.redirect(url('/'), 303);
};
export const POST = GET;
