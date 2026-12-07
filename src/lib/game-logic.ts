// White Elephant game engine. Pure state machine, no UI, no I/O.
// Each action takes a gift id; apply() decides open, steal, or final swap
// from the current state. Returns a new state, or null if the move is not allowed.
// Players are turn positions 0..n-1 (shuffle the order before calling fresh()).

export type Phase = 'play' | 'final' | 'done';

export interface GiftState {
  id: number;
  title: string;
  opened: boolean;
  owner: number | null;
  steals: number;
  /** Database id of the gift row. */
  ref?: number;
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
}

export interface GiftInput { title: string; ref?: number }

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));

export function nameOf(s: Pick<GameState, 'names'>, i: number): string {
  return s.names?.[i] || 'Player ' + (i + 1);
}

export class WhiteElephant {
  constructor(private giftsIn: GiftInput[] = [], private names: string[] = [], private order: number[] = []) {}

  fresh(): GameState {
    const n = this.giftsIn.length;
    return {
      n, active: 0, next: 1, blocked: null, phase: n > 0 ? 'play' : 'done', log: [],
      names: this.names.slice(), order: this.order.slice(),
      gifts: this.giftsIn.map((g, i) => ({ id: i, title: g.title, ref: g.ref, opened: false, owner: null, steals: 0 })),
    };
  }

  canSteal(s: GameState, g: GiftState): boolean {
    return g.opened && g.owner !== s.active && g.steals < 3 && g.id !== s.blocked;
  }

  apply(s0: GameState, gid: number): GameState | null {
    const s = clone(s0);
    const g = s.gifts[gid];
    if (!g) return null;
    const P = (i: number) => nameOf(s, i);
    if (s.phase === 'play') {
      if (!g.opened) {
        g.opened = true; g.owner = s.active; s.blocked = null;
        s.log.unshift(P(s.active) + ' opened ' + g.title);
        if (s.next >= s.n) { s.phase = 'final'; s.active = 0; } else { s.active = s.next; s.next += 1; }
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
      if (g.opened && g.owner !== 0 && g.steals < 3) {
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

  /** Is skipping the active player allowed (a fresh turn with someone left to swap with)? */
  canSkip(s: GameState): boolean {
    return s.phase === 'play' && s.blocked === null && s.active === s.next - 1 && s.active < s.n - 1;
  }

  /**
   * Skip a no-show: move the active player to the end of the remaining order.
   * Only on a fresh turn (not after a steal), and only while someone is left behind them.
   */
  skip(s0: GameState): GameState | null {
    if (!this.canSkip(s0)) return null;
    const s = clone(s0);
    const name = nameOf(s, s.active);
    const rot = <T>(arr: T[]) => { if (arr.length === s.n) { const [x] = arr.splice(s.active, 1); arr.push(x); } };
    rot(s.names); rot(s.order);
    s.log.unshift(name + ' was skipped and moves to the end of the order');
    return s;
  }
}
