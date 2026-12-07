// Wrapping paper and ribbon choices for gifts. Colors match the board's handoff palette.
export interface Paper { id: string; label: string; box: string; lid: string; ribbons: string[] }
export interface Ribbon { id: string; label: string; color: string }

export const RIBBONS: Ribbon[] = [
  { id: 'white', label: 'Snow white', color: '#ffffff' },
  { id: 'blue', label: 'Webflow blue', color: '#146ef5' },
  { id: 'navy', label: 'Deep navy', color: '#0055d4' },
  { id: 'orange', label: 'Orange', color: '#ff6b00' },
  { id: 'gold', label: 'Gold', color: '#ffae13' },
];

// Each paper lists only ribbons that stand out clearly against it.
export const PAPERS: Paper[] = [
  { id: 'blue', label: 'Blue', box: '#146ef5', lid: '#0055d4', ribbons: ['white', 'gold', 'orange'] },
  { id: 'white', label: 'White', box: '#ffffff', lid: '#eeeeee', ribbons: ['blue', 'navy', 'orange'] },
  { id: 'charcoal', label: 'Charcoal', box: '#222222', lid: '#363636', ribbons: ['orange', 'white', 'gold', 'blue'] },
  { id: 'sky', label: 'Sky', box: '#cee2ff', lid: '#6ca7ff', ribbons: ['navy', 'orange', 'white'] },
  { id: 'navy', label: 'Navy', box: '#0055d4', lid: '#146ef5', ribbons: ['white', 'gold', 'orange'] },
  { id: 'orange', label: 'Orange', box: '#ff6b00', lid: '#cc5600', ribbons: ['white', 'navy'] },
];

export const DEFAULT_PAPER = 'blue';
export const DEFAULT_RIBBON = 'white';

export const paperById = (id: unknown) => PAPERS.find((p) => p.id === id) ?? PAPERS[0];
export const ribbonById = (id: unknown) => RIBBONS.find((r) => r.id === id) ?? RIBBONS[0];

/** Returns a valid pair. An unknown paper falls back to the default; a ribbon that clashes falls back to the paper's first ribbon. */
export function normalizeWrap(paper: unknown, ribbon: unknown): { paper: string; ribbon: string } {
  const p = paperById(paper);
  const r = typeof ribbon === 'string' && p.ribbons.includes(ribbon) ? ribbon : p.ribbons[0];
  return { paper: p.id, ribbon: r };
}

export function isValidWrap(paper: unknown, ribbon: unknown): boolean {
  const p = PAPERS.find((x) => x.id === paper);
  return !!p && typeof ribbon === 'string' && p.ribbons.includes(ribbon);
}

/** Colors for drawing a wrapped gift. Contains no gift details. */
export function wrapColors(paper: unknown, ribbon: unknown) {
  const w = normalizeWrap(paper, ribbon);
  const p = paperById(w.paper);
  const r = ribbonById(w.ribbon);
  return { paper: p.id, ribbon: r.id, label: `${p.label} paper, ${r.label.toLowerCase()} ribbon`, box: p.box, lid: p.lid, rib: r.color };
}
