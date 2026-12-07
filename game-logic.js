// White Elephant game engine. Pure state machine, no UI.
// Extracted from the Game board artboard. Each action takes a gift id;
// apply() decides open, steal, or final swap from the current state.
// Returns a new state, or null if the move is not allowed.

export class WhiteElephant {
  constructor(giftTitles) { this.titles = giftTitles; }
  gifts() {
    return this.titles || ['Mini waffle maker', 'Pour-over coffee kit', 'Fleece throw blanket', 'Desk plant trio', 'Hot cocoa sampler', 'Bluetooth speaker', 'Scented candle set', '1,000-piece puzzle', 'Heated desk mat', 'Insulated tumbler', 'Card game for six', 'Snack box'];
  }
  // players are turn positions 0..n-1 (shuffle order before calling fresh)
  fresh() {
    return { n: this.gifts().length, active: 0, next: 1, blocked: null, phase: 'play', log: [], gifts: this.gifts().map((t, i) => ({ id: i, title: t, opened: false, owner: null, steals: 0 })) };
  }
  canSteal(s, g) {
    return g.opened && g.owner !== s.active && g.steals < 3 && g.id !== s.blocked;
  }
  apply(s0, gid) {
    const s = JSON.parse(JSON.stringify(s0));
    const g = s.gifts[gid];
    const P = (i) => 'Player ' + (i + 1);
    if (s.phase === 'play') {
      if (!g.opened) {
        g.opened = true; g.owner = s.active; s.blocked = null;
        s.log.unshift(P(s.active) + ' opened ' + g.title);
        if (s.next >= s.n) { s.phase = 'final'; s.active = 0; } else { s.active = s.next; s.next += 1; }
        return s;
      }
      if (this.canSteal(s, g)) {
        const v = g.owner;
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
        const v = g.owner;
        mine.owner = v; g.owner = 0; g.steals += 1;
        s.log.unshift('Player 1 swapped ' + mine.title + ' for ' + g.title + ' with ' + P(v));
        s.phase = 'done';
        return s;
      }
    }
    return null;
  }
  init(sc) {
    const mid = [4, 9, 4, 1, 9, 4, 9, 4, 7, 0];
    const fin = [2, 9, 3, 5, 7, 6, 8, 1, 10, 11];
    const acts = sc === 'Start of game' ? [] : sc === 'Final turn' ? mid.concat(fin) : mid;
    let s = this.fresh();
    acts.forEach((a) => { const ns = this.apply(s, a); if (ns) s = ns; });
    return s;
  }
  keep(s0) {
    const s = JSON.parse(JSON.stringify(s0));
    if (s.phase !== 'final') return null;
    const mine = s.gifts.find((x) => x.owner === 0);
    s.log.unshift('Player 1 kept ' + (mine ? mine.title : 'their gift'));
    s.phase = 'done';
    return s;
  }
}
