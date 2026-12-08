// Client + server helpers for the end-of-game "who mails what to whom" table.
export interface ResultRow { num: number; gift: string; giver: string; receiver: string }

const HEAD = ['Gift', 'Brought by', 'Goes to'];
const cells = (r: ResultRow) => [r.gift, r.giver, r.receiver];

export function toTSV(rows: ResultRow[]): string {
  const clean = (s: string) => s.replace(/[\t\r\n]+/g, ' ');
  return [HEAD, ...rows.map(cells)].map((r) => r.map(clean).join('\t')).join('\n');
}

export function toCSV(rows: ResultRow[]): string {
  const q = (s: string) => (/[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s);
  return [HEAD, ...rows.map(cells)].map((r) => r.map(q).join(',')).join('\r\n');
}

export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall through */ }
  try {
    const t = document.createElement('textarea');
    t.value = text; t.style.position = 'fixed'; t.style.opacity = '0';
    document.body.appendChild(t); t.select();
    const ok = document.execCommand('copy'); t.remove(); return ok;
  } catch { return false; }
}

export function downloadCSV(rows: ResultRow[], filename: string) {
  const blob = new Blob(['\ufeff' + toCSV(rows)], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** Wires Copy / Download buttons inside a container holding data-rows JSON. */
export function bindResults(root: HTMLElement) {
  const rows: ResultRow[] = JSON.parse(root.dataset.rows || '[]');
  const name = root.dataset.file || 'white-elephant-results.csv';
  const status = root.querySelector<HTMLElement>('[data-res-status]');
  root.querySelector('[data-res-copy]')?.addEventListener('click', async () => {
    const ok = await copyText(toTSV(rows));
    if (status) status.textContent = ok ? 'Copied. Paste it into a doc or sheet.' : 'Copy failed. Select the table instead.';
  });
  root.querySelector('[data-res-csv]')?.addEventListener('click', () => downloadCSV(rows, name));
}
