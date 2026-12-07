// Board state for polling. ?year=2026 picks a game; otherwise the newest.
import type { APIRoute } from 'astro';
import { withDb } from '../../../lib/db';
import { boardPayload, currentGame, gameByYear } from '../../../lib/games';

export const GET: APIRoute = async ({ url }) => {
  const year = Number(url.searchParams.get('year'));
  try {
    const body = await withDb(async (sql) => {
      const game = year ? await gameByYear(sql, year) : await currentGame(sql);
      return game ? boardPayload(sql, game) : null;
    });
    if (!body) return Response.json({ error: 'No game found.' }, { status: 404 });
    return Response.json(body, { headers: { 'cache-control': 'no-store' } });
  } catch (e) {
    console.error('state', e);
    return Response.json({ error: 'Could not load the game.' }, { status: 503 });
  }
};
