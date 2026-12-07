// Serves a gift's resolved image from the MEDIA R2 cache.
// The image is shown to the gift's owner, to admins, and to everyone once the gift is opened on the board.
import type { APIRoute } from 'astro';
import { withDb } from '../../../lib/db';
import { fetchCachedImage } from '../../../lib/images';
import { getUser, isAdmin } from '../../../lib/auth';

const notFound = () => new Response('Not found', { status: 404 });

export const GET: APIRoute = async (ctx) => {
  const id = Number(ctx.params.id);
  if (!Number.isInteger(id) || id <= 0) return notFound();
  let row: any;
  try {
    row = await withDb(async (sql) => {
      const r = await sql`select gi.image_url, gi.player_id, p.email, g.state from gifts gi
        join players p on p.id = gi.player_id join games g on g.id = gi.game_id where gi.id = ${id}`;
      return r[0];
    });
  } catch { return new Response('Unavailable', { status: 503 }); }
  if (!row || !row.image_url) return notFound();

  const user = await getUser(ctx);
  const opened = !!row.state?.gifts?.some((g: any) => g.ref === id && g.opened);
  const allowed = opened || isAdmin(user) || user?.email === row.email;
  if (!allowed) return notFound();

  const img = await fetchCachedImage(row.image_url);
  if (!img) return notFound();
  return new Response(img.body as BodyInit, {
    headers: { 'content-type': img.type, 'cache-control': 'private, max-age=3600', 'x-content-type-options': 'nosniff' },
  });
};
