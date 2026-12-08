// Admin-only board moves: { gameId, type: 'pick'|'keep'|'undo'|'sitout'|'remove', gift?, player? }
import type { APIRoute } from 'astro';
import { requireAdmin } from '../../../lib/auth';
import { withDb } from '../../../lib/db';
import { applyMove, boardPayload, gameById, type Move } from '../../../lib/games';

const TYPES = ['pick', 'keep', 'undo', 'sitout', 'remove'];

export const POST: APIRoute = async (ctx) => {
  const admin = await requireAdmin(ctx);
  if (admin instanceof Response) return admin;
  let body: any;
  try { body = await ctx.request.json(); } catch { return Response.json({ error: 'Bad request.' }, { status: 400 }); }
  const gameId = Number(body?.gameId);
  if (!Number.isInteger(gameId) || !TYPES.includes(body?.type)) return Response.json({ error: 'Bad request.' }, { status: 400 });
  const move = (body.type === 'pick' ? { type: 'pick', gift: Number(body.gift) }
    : body.type === 'sitout' || body.type === 'remove' ? { type: body.type, player: Number(body.player) }
    : { type: body.type }) as Move;
  try {
    const payload = await withDb(async (sql) => {
      await applyMove(sql, gameId, move);
      const g = await gameById(sql, gameId);
      return boardPayload(sql, g!);
    });
    return Response.json(payload);
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : 'Move failed.' }, { status: 409 });
  }
};
