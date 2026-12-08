// Data access and game actions for games, players and gifts.
import type { Sql } from './db';
import { WhiteElephant, nameOf, type GameState } from './game-logic';
import { normalizeWrap, wrapColors } from './wraps';
import { deleteUpload, isUpload } from './images';

export type Status = 'registration' | 'live' | 'done';

export interface Game {
  id: number; year: number; name: string; date: string | null; spend_limit: number;
  status: Status; turn_order: number[] | null; state: GameState | null; history: GameState[]; is_demo: boolean;
}
export interface Player { id: number; game_id: number; email: string; display_name: string; sitting_out?: boolean; country: Country }

// Countries players can ship from. Anything else is rejected.
export const COUNTRIES = [
  { id: 'US', label: 'United States', flag: '🇺🇸' },
  { id: 'CA', label: 'Canada', flag: '🇨🇦' },
  { id: 'GB', label: 'United Kingdom', flag: '🇬🇧' },
] as const;
export type Country = (typeof COUNTRIES)[number]['id'];
export const DEFAULT_COUNTRY: Country = 'US';
export const isCountry = (v: unknown): v is Country => COUNTRIES.some((c) => c.id === v);
export const toCountry = (v: unknown): Country => (isCountry(v) ? v : DEFAULT_COUNTRY);
export const flagOf = (v: unknown) => COUNTRIES.find((c) => c.id === toCountry(v))!.flag;
const toPlayer = (p: any): Player => ({ id: p.id, game_id: p.game_id, email: p.email, display_name: p.display_name, sitting_out: !!p.sitting_out, country: toCountry(p.country) });
export interface Gift {
  id: number; game_id: number; player_id: number; title: string; source_url: string;
  image_url: string | null; price_confirmed: boolean; wrap_paper: string; wrap_ribbon: string;
}
export interface RosterRow extends Player { gift: Gift | null }

const HISTORY_MAX = 200;

const toDate = (d: unknown): string | null => {
  if (!d) return null;
  // postgres.js parses a `date` column with new Date('YYYY-MM-DD'), which is UTC midnight,
  // so the UTC ISO date is the stored date in any server timezone.
  if (d instanceof Date) return d.toISOString().slice(0, 10);
  return String(d).slice(0, 10);
};
const fixGame = (g: any): Game => ({ ...g, date: toDate(g.date), history: g.history || [], is_demo: !!g.is_demo });

/** The game shown on the public pages: the newest real (non-demo) year. */
export async function currentGame(sql: Sql): Promise<Game | null> {
  const r = await sql`select * from games where not is_demo order by year desc limit 1`;
  return r[0] ? fixGame(r[0]) : null;
}
export async function gameByYear(sql: Sql, year: number): Promise<Game | null> {
  const r = await sql`select * from games where year = ${year} and not is_demo`;
  return r[0] ? fixGame(r[0]) : null;
}

// ---- Demo game: a throwaway game for testing, never public. ----
// It uses a sentinel year outside the 2000–2100 range admins can create, so the unique year never collides.
export const DEMO_YEAR = 1;

export async function demoGame(sql: Sql): Promise<Game | null> {
  const r = await sql`select * from games where is_demo order by id limit 1`;
  return r[0] ? fixGame(r[0]) : null;
}

const DEMO_PLAYERS: { name: string; gift: string; paper: string; ribbon: string }[] = [
  { name: 'Demo Elf Jingle', gift: 'Cozy knit socks', paper: 'blue', ribbon: 'white' },
  { name: 'Demo Elf Tinsel', gift: 'Pour-over coffee kit', paper: 'white', ribbon: 'orange' },
  { name: 'Demo Elf Sprinkles', gift: 'Desk succulent', paper: 'charcoal', ribbon: 'gold' },
  { name: 'Demo Elf Pudding', gift: 'Mini Bluetooth speaker', paper: 'sky', ribbon: 'navy' },
  { name: 'Demo Elf Snowflake', gift: 'Hot cocoa sampler', paper: 'navy', ribbon: 'gold' },
  { name: 'Demo Elf Gumdrop', gift: '1000-piece puzzle', paper: 'orange', ribbon: 'white' },
  { name: 'Demo Elf Cocoa', gift: 'Scented candle', paper: 'white', ribbon: 'blue' },
  { name: 'Demo Elf Mistletoe', gift: 'Card game for groups', paper: 'charcoal', ribbon: 'white' },
];

/** Deletes any demo game (players, gifts, uploads) and seeds a fresh one in registration. */
export async function resetDemoGame(sql: Sql): Promise<Game> {
  const old = await sql`select id from games where is_demo`;
  for (const r of old as any[]) await deleteGame(sql, r.id);
  return sql.begin(async (tx) => {
    const g = await tx`insert into games (year, name, date, spend_limit, is_demo)
      values (${DEMO_YEAR}, 'Demo game', null, 25, true) returning *`;
    const gid = g[0].id as number;
    let i = 0;
    for (const p of DEMO_PLAYERS) {
      i++;
      const w = normalizeWrap(p.paper, p.ribbon);
      const pr = await tx`insert into players (game_id, email, display_name) values (${gid}, ${'demo' + i + '@demo.invalid'}, ${p.name}) returning id`;
      // No image: the board shows its placeholder icon. example.com is a reserved, always-up domain.
      await tx`insert into gifts (game_id, player_id, title, source_url, image_url, price_confirmed, wrap_paper, wrap_ribbon)
        values (${gid}, ${pr[0].id}, ${p.gift}, 'https://example.com/', null, true, ${w.paper}, ${w.ribbon})`;
    }
    return fixGame(g[0]);
  });
}
export async function gameById(sql: Sql, id: number): Promise<Game | null> {
  const r = await sql`select * from games where id = ${id}`;
  return r[0] ? fixGame(r[0]) : null;
}
export async function listGames(sql: Sql): Promise<Game[]> {
  return (await sql`select * from games where not is_demo order by year desc`).map(fixGame);
}

export async function createGame(sql: Sql, year: number, name: string, date: string | null, spendLimit: number): Promise<Game> {
  const r = await sql`insert into games (year, name, date, spend_limit) values (${year}, ${name}, ${date}, ${spendLimit}) returning *`;
  return fixGame(r[0]);
}
export async function updateSettings(sql: Sql, id: number, name: string, date: string | null, spendLimit: number) {
  await sql`update games set name = ${name}, date = ${date}, spend_limit = ${spendLimit}, updated_at = now() where id = ${id}`;
}

export async function roster(sql: Sql, gameId: number): Promise<RosterRow[]> {
  // select * so the page still loads if migration 006 (sitting_out) hasn't run yet.
  const players = (await sql`select * from players where game_id = ${gameId} order by created_at, id`).map(toPlayer);
  const gifts = await sql<Gift[]>`select * from gifts where game_id = ${gameId}`;
  const byPlayer = new Map(gifts.map((g) => [g.player_id, g]));
  return players.map((p) => ({ ...p, gift: byPlayer.get(p.id) || null }));
}

export async function playerByEmail(sql: Sql, gameId: number, email: string): Promise<RosterRow | null> {
  const r = (await sql`select * from players where game_id = ${gameId} and email = ${email}`).map(toPlayer);
  if (!r[0]) return null;
  const g = await sql<Gift[]>`select * from gifts where player_id = ${r[0].id}`;
  return { ...r[0], gift: g[0] || null };
}

export async function saveRegistration(sql: Sql, game: Game, email: string, displayName: string, country: Country,
  gift: { title: string; source_url: string; image_url: string | null; price_confirmed: boolean; wrap_paper: string; wrap_ribbon: string }) {
  const wrap = normalizeWrap(gift.wrap_paper, gift.wrap_ribbon);
  if (game.status !== 'registration') throw new Error('Gifts are locked. The game has started.');
  if (!isCountry(country)) throw new Error('Pick the United States, Canada or the United Kingdom.');
  return sql.begin(async (tx) => {
    const p = await tx`insert into players (game_id, email, display_name, country) values (${game.id}, ${email}, ${displayName}, ${country})
      on conflict (game_id, email) do update set display_name = excluded.display_name, country = excluded.country returning id`;
    const pid = p[0].id as number;
    await tx`insert into gifts (game_id, player_id, title, source_url, image_url, price_confirmed, wrap_paper, wrap_ribbon)
      values (${game.id}, ${pid}, ${gift.title}, ${gift.source_url}, ${gift.image_url}, ${gift.price_confirmed}, ${wrap.paper}, ${wrap.ribbon})
      on conflict (game_id, player_id) do update set title = excluded.title, source_url = excluded.source_url,
        image_url = excluded.image_url, price_confirmed = excluded.price_confirmed,
        wrap_paper = excluded.wrap_paper, wrap_ribbon = excluded.wrap_ribbon, updated_at = now()`;
    return pid;
  });
}

export async function removePlayer(sql: Sql, game: Game, playerId: number) {
  if (game.status !== 'registration') throw new Error('Players can only be removed before the game starts.');
  await sql`delete from players where id = ${playerId} and game_id = ${game.id}`;
}

/** Pre-mark a player as sitting out (before the game starts). Needs migration 006. */
export async function setSittingOut(sql: Sql, game: Game, playerId: number, on: boolean) {
  if (game.status !== 'registration') throw new Error('Once the game starts, use Not here on the board.');
  await sql`update players set sitting_out = ${on} where id = ${playerId} and game_id = ${game.id}`;
}

function shuffle<T>(arr: T[]): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const buf = new Uint32Array(1); crypto.getRandomValues(buf);
    const j = buf[0] % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export async function startGame(sql: Sql, game: Game) {
  if (game.status !== 'registration') throw new Error('This game has already started.');
  const rows = await roster(sql, game.id);
  if (rows.length < 2) throw new Error('At least 2 players need to register.');
  const missing = rows.filter((r) => !r.gift || !r.gift.price_confirmed).length;
  if (missing) throw new Error(missing + ' player(s) still need to add a gift.');
  const order = shuffle(rows);
  // Gift numbers on the board are shuffled separately so No. 01 isn't Player 1's gift.
  const gifts = shuffle(rows.map((r) => r.gift!));
  const engine = new WhiteElephant(gifts.map((g) => ({ title: g.title, ref: g.id })), order.map((r) => r.display_name), order.map((r) => r.id));
  const state = engine.fresh(order.map((r, i) => (r.sitting_out ? i : -1)).filter((i) => i >= 0));
  const res = await sql`update games set status = 'live', turn_order = ${sql.json(order.map((r) => r.id))},
    state = ${sql.json(state as any)}, history = '[]'::jsonb, updated_at = now()
    where id = ${game.id} and status = 'registration' returning id`;
  if (!res.length) throw new Error('This game has already started.');
}

export type Move = { type: 'pick'; gift: number } | { type: 'keep' } | { type: 'undo' }
  | { type: 'sitout'; player: number } | { type: 'remove'; player: number } | { type: 'reset' };

export async function applyMove(sql: Sql, gameId: number, move: Move): Promise<GameState> {
  return sql.begin(async (tx) => {
    const r = await tx`select * from games where id = ${gameId} for update`;
    const game = r[0] ? fixGame(r[0]) : null;
    if (!game || !game.state) throw new Error('This game is not live.');
    if (game.status === 'registration') throw new Error('This game is not live.');
    const engine = new WhiteElephant();
    const s = game.state;
    let history = game.history;
    let next: GameState | null = null;
    if (move.type === 'undo') {
      if (!history.length) throw new Error('Nothing to undo.');
      next = history[history.length - 1];
      history = history.slice(0, -1);
    } else {
      if (move.type === 'pick') next = engine.apply(s, Number(move.gift));
      else if (move.type === 'keep') next = engine.keep(s);
      else if (move.type === 'sitout') {
        next = engine.sitOut(s, Number(move.player));
        if (!next) throw new Error('That player has already had a turn, so they can’t sit out now.');
      } else if (move.type === 'remove') {
        const pos = Number(move.player);
        const pid = s.order?.[pos];
        const rows = pid == null ? [] : await tx`select id from gifts where player_id = ${pid} and game_id = ${gameId}`;
        const gift = rows[0] ? s.gifts.find((x) => x.ref === rows[0].id) : undefined;
        if (!gift) throw new Error('Could not find their gift. Use Sit out instead.');
        if (gift.opened) throw new Error(nameOf(s, pos) + '’s gift is already open, so it has to stay in the game. Use Sit out instead.');
        next = engine.remove(s, pos, gift.id);
        if (!next) throw new Error('That player has already had a turn, so they can’t be removed now.');
      }
      if (!next) throw new Error('That move is not allowed right now.');
      history = history.concat([s]).slice(-HISTORY_MAX);
    }
    const status: Status = next.phase === 'done' ? 'done' : 'live';
    await tx`update games set state = ${tx.json(next as any)}, history = ${tx.json(history as any)},
      status = ${status}, updated_at = now() where id = ${gameId}`;
    return next;
  });
}

import type { ResultRow } from './results';

/** Final table: who brought each gift and who takes it home. Only for finished games. */
export async function gameResults(sql: Sql, game: Game): Promise<ResultRow[]> {
  const s = game.state;
  if (game.status !== 'done' || !s) return [];
  const refs = s.gifts.filter((g) => g.ref != null).map((g) => g.ref as number);
  const givers = new Map<number, string>();
  if (refs.length) {
    // p.* so this still works before migration 007 adds country (missing country reads as US).
    const rows = await sql`select g.id as gift_id, p.* from gifts g join players p on p.id = g.player_id where g.id in ${sql(refs)}`;
    for (const r of rows as any[]) givers.set(r.gift_id, r.display_name + ' ' + flagOf(r.country));
  }
  const countryById = new Map<number, Country>();
  const pids = (s.order || []).filter((x) => x != null);
  if (pids.length) {
    const rows = await sql`select * from players where id in ${sql(pids)}`;
    for (const r of rows as any[]) countryById.set(r.id, toCountry(r.country));
  }
  const recv = (i: number) => {
    const pid = s.order?.[i];
    return nameOf(s, i) + ' ' + flagOf(pid != null ? countryById.get(pid) : undefined);
  };
  return s.gifts.filter((g) => !g.removed).map((g) => ({
    num: g.id + 1,
    gift: g.title,
    giver: (g.ref != null && givers.get(g.ref)) || 'Unknown',
    receiver: g.owner == null ? 'Nobody' : recv(g.owner),
  })).sort((a, b) => a.receiver.localeCompare(b.receiver));
}

/** Deletes a game (players and gifts cascade) and, best effort, its uploaded photos. */
export async function deleteGame(sql: Sql, gameId: number) {
  const imgs = await sql`select image_url from gifts where game_id = ${gameId}`;
  await sql`delete from games where id = ${gameId}`;
  await Promise.all((imgs as any[]).map((r) => r.image_url).filter(isUpload).map((v: string) => deleteUpload(v).catch(() => {})));
}

/** Board payload: state plus gift images by board id (image only for opened gifts) and wrap colors (wrapped gifts only). */
export async function boardPayload(sql: Sql, game: Game) {
  const s = game.state;
  let images: Record<number, string | null> = {};
  const wraps: Record<number, { box: string; lid: string; rib: string; label: string }> = {};
  if (s) {
    const wrappedRefs = s.gifts.filter((g) => !g.opened && g.ref != null).map((g) => g.ref as number);
    if (wrappedRefs.length) {
      // Only colors are sent: no title, link or image for unopened gifts.
      const rows = await sql`select id, wrap_paper, wrap_ribbon from gifts where id in ${sql(wrappedRefs)}`;
      const byRef = new Map(rows.map((r: any) => [r.id, r]));
      for (const g of s.gifts) {
        if (g.opened || g.ref == null) continue;
        const r: any = byRef.get(g.ref);
        const c = wrapColors(r?.wrap_paper, r?.wrap_ribbon);
        wraps[g.id] = { box: c.box, lid: c.lid, rib: c.rib, label: c.label };
      }
    }
    const refs = s.gifts.filter((g) => g.opened && g.ref != null).map((g) => g.ref as number);
    if (refs.length) {
      const rows = await sql`select id, image_url from gifts where id in ${sql(refs)}`;
      const byRef = new Map(rows.map((r: any) => [r.id, r.image_url]));
      for (const g of s.gifts) if (g.opened && g.ref != null) images[g.id] = byRef.get(g.ref) ? String(g.ref) : null;
    }
  }
  return {
    game: { id: game.id, year: game.year, name: game.name, status: game.status, spend_limit: game.spend_limit, is_demo: game.is_demo },
    state: s, images, wraps, canUndo: game.history.length > 0,
    results: game.status === 'done' ? await gameResults(sql, game) : undefined,
  };
}
