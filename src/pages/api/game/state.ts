// Board state for polling. ?year=2026 picks a game; otherwise the newest.
import type { APIRoute } from 'astro';
import { withDb } from '../../../lib/db';
import { boardPayload, currentGame, gameByYear, demoGame } from '../../../lib/games';
import { getUser, isAdmin } from '../../../lib/auth';

export const GET: APIRoute = async (ctx) => {
  const { url } = ctx;
  const year = Number(url.searchParams.get('year'));
  const demo = url.searchParams.has('demo');
  // The demo board is admin only.
  if (demo && !isAdmin(await getUser(ctx))) return Response.json({ error: 'No game found.' }, { status: 404 });
  try {
    const body = await withDb(async (sql) => {
      const game = demo ? await demoGame(sql) : year ? await gameByYear(sql, year) : await currentGame(sql);
      return game ? boardPayload(sql, game) : null;
    });
    if (!body) return Response.json({ error: 'No game found.' }, { status: 404 });
    return Response.json(body, { headers: { 'cache-control': 'no-store' } });
  } catch (e) {
    console.error('state', e);
    return Response.json({ error: 'Could not load the game.' }, { status: 503 });
  }
};
