// White Elephant game engine. Pure state machine, no UI, no I/O.
// Each action takes a gift id; apply() decides open, steal, or final swap
// from the current state. Returns a new state, or null if the move is not allowed.
// Players are turn positions 0..n-1 (shuffle the order before calling fresh()).
//
// No-shows: a position can be "sitting out" (their gift stays in play, their turns are
// skipped, and at the end of play they get one of the gifts still wrapped) or "removed"
// (they and their wrapped gift leave the game). Positions never renumber, so gift owners
// and the names/order arrays stay valid; removed gifts stay in `gifts` with removed: true.
// Invariant during play: wrapped live gifts = players still due a turn + sitting-out players.

export type Phase = 'play' | 'final' | 'done';

export interface GiftState {
  id: number;
  title: string;
  opened: boolean;
  owner: number | null;
  steals: number;
  /** Database id of the gift row. */
  ref?: number;
  /** Taken out of the game with the player who brought it. */
  removed?: boolean;
  /** Handed to a sitting-out player at the end of play. Can't be stolen or swapped. */
  auto?: boolean;
}

export interface GameState {
  n: number;
  active: number;
  next: number;
  blocked: number | null;
  phase: Phase;
  log: string[];
  gifts: GiftState[];
  /** Display names by turn position. */
  names: string[];
  /** Player database ids by turn position. */
  order: number[];
  /** Positions sitting out: no turns, a leftover gift at the end. */
  sittingOut?: number[];
  /** Positions removed from the game along with their gift. */
  removed?: number[];
}

export interface GiftInput { title: string; ref?: number }

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const two = (n: number) => (n < 10 ? '0' : '') + n;

export function nameOf(s: Pick<GameState, 'names'>, i: number): string {
  return s.names?.[i] || 'Player ' + (i + 1);
}
export const isOut = (s: GameState, i: number) => (s.sittingOut || []).includes(i);
export const isRemoved = (s: GameState, i: number) => (s.removed || []).includes(i);
/** Does this position take turns? */
export const plays = (s: GameState, i: number) => i >= 0 && i < s.n && !isOut(s, i) && !isRemoved(s, i);
export const liveGifts = (s: GameState) => s.gifts.filter((g) => !g.removed);

/** Is the active player on a fresh turn (not picking again after a steal)? */
export function freshTurn(s: GameState): boolean {
  return s.phase === 'play' && s.blocked === null && s.active === s.next - 1 && !s.gifts.some((g) => g.owner === s.active);
}

/** Can this player still be marked sitting out or removed? Only before they've had their turn. */
export function canMarkAbsent(s: GameState, i: number): boolean {
  if (s.phase !== 'play' || !plays(s, i)) return false;
  return i >= s.next || (i === s.active && freshTurn(s));
}

export class WhiteElephant {
  constructor(private giftsIn: GiftInput[] = [], private names: string[] = [], private order: number[] = []) {}

  fresh(sittingOut: number[] = []): GameState {
    const n = this.giftsIn.length;
    const s: GameState = {
      n, active: 0, next: 1, blocked: null, phase: n > 0 ? 'play' : 'done', log: [],
      names: this.names.slice(), order: this.order.slice(), sittingOut: sittingOut.slice(), removed: [],
      gifts: this.giftsIn.map((g, i) => ({ id: i, title: g.title, ref: g.ref, opened: false, owner: null, steals: 0 })),
    };
    for (const i of s.sittingOut!) s.log.unshift(nameOf(s, i) + ' is sitting out today. Their gift stays in play');
    if (s.phase === 'play' && !plays(s, 0)) { s.next = 0; this.advance(s); }
    return s;
  }

  canSteal(s: GameState, g: GiftState): boolean {
    return g.opened && !g.removed && !g.auto && g.owner !== s.active && g.steals < 3 && g.id !== s.blocked;
  }

  /** Move to the next player due a turn, or end play when none is left. Mutates s. */
  private advance(s: GameState) {
    s.blocked = null;
    for (let p = s.next; p < s.n; p++) {
      if (plays(s, p)) { s.active = p; s.next = p + 1; return; }
    }
    s.next = s.n;
    this.endPlay(s);
  }

  /** Hand the wrapped gifts to sitting-out players, then go to Player 1's final turn. Mutates s. */
  private endPlay(s: GameState) {
    const wrapped = s.gifts.filter((g) => !g.opened && !g.removed);
    const sitters = (s.sittingOut || []).filter((i) => !isRemoved(s, i)).sort((a, b) => a - b);
    for (const i of sitters) {
      const g = wrapped.shift();
      if (!g) break;
      g.opened = true; g.owner = i; g.auto = true;
      s.log.unshift(nameOf(s, i) + ' was sitting out and gets gift No. ' + two(g.id + 1) + ', ' + g.title);
    }
    if (plays(s, 0) && s.gifts.some((g) => g.owner === 0)) {
      s.phase = 'final'; s.active = 0;
    } else {
      if (s.n > 0 && !plays(s, 0)) s.log.unshift(nameOf(s, 0) + ' is not here, so there is no final swap');
      s.phase = 'done';
    }
  }

  apply(s0: GameState, gid: number): GameState | null {
    const s = clone(s0);
    const g = s.gifts[gid];
    if (!g || g.removed) return null;
    const P = (i: number) => nameOf(s, i);
    if (s.phase === 'play') {
      if (!g.opened) {
        g.opened = true; g.owner = s.active; s.blocked = null;
        s.log.unshift(P(s.active) + ' opened ' + g.title);
        this.advance(s);
        return s;
      }
      if (this.canSteal(s, g)) {
        const v = g.owner as number;
        g.owner = s.active; g.steals += 1;
        s.log.unshift(P(s.active) + ' stole ' + g.title + ' from ' + P(v));
        if (g.steals >= 3) s.log.unshift(g.title + ' is frozen with ' + P(s.active));
        s.active = v; s.blocked = g.id;
        return s;
      }
      return null;
    }
    if (s.phase === 'final') {
      if (g.opened && !g.auto && g.owner !== 0 && g.steals < 3) {
        const mine = s.gifts.find((x) => x.owner === 0);
        if (!mine) return null;
        const v = g.owner as number;
        mine.owner = v; g.owner = 0; g.steals += 1;
        s.log.unshift(P(0) + ' swapped ' + mine.title + ' for ' + g.title + ' with ' + P(v));
        s.phase = 'done';
        return s;
      }
    }
    return null;
  }

  keep(s0: GameState): GameState | null {
    const s = clone(s0);
    if (s.phase !== 'final') return null;
    const mine = s.gifts.find((x) => x.owner === 0);
    s.log.unshift(nameOf(s, 0) + ' kept ' + (mine ? mine.title : 'their gift'));
    s.phase = 'done';
    return s;
  }

  /** Option 1: the player sits out. Their gift stays in the pile; they get a leftover gift at the end. */
  sitOut(s0: GameState, i: number): GameState | null {
    if (!canMarkAbsent(s0, i)) return null;
    const s = clone(s0);
    s.sittingOut = (s.sittingOut || []).concat([i]);
    s.log.unshift(nameOf(s, i) + ' is sitting out today. Their gift stays in play');
    if (i === s.active) this.advance(s);
    return s;
  }

  /** Option 2: the player and their (still wrapped) gift leave the game. gid is their gift's board id. */
  remove(s0: GameState, i: number, gid: number): GameState | null {
    if (!canMarkAbsent(s0, i)) return null;
    const g0 = s0.gifts[gid];
    if (!g0 || g0.opened || g0.removed) return null;
    const s = clone(s0);
    s.gifts[gid].removed = true;
    s.removed = (s.removed || []).concat([i]);
    s.log.unshift(nameOf(s, i) + ' and their gift (No. ' + two(gid + 1) + ') are out of the game');
    if (i === s.active) this.advance(s);
    return s;
  }
}
