// The WebGL/DOM-free part of commandBar.ts: how many tile columns fit and how tall the bar is (every tile visible).
export const TILE_W = 84, TILE_H = 84, GAP = 6, LEFT_W = 260, PAD = 10;

/** Columns that fit beside the status area at this width (at least 4), and the bar's height for `n` tiles. */
export function barLayout(n: number, width: number): { cols: number; rows: number; height: number } {
  const room = Math.max(0, width - LEFT_W - 3 * PAD);
  const cols = Math.max(4, Math.min(n || 1, Math.floor((room + GAP) / (TILE_W + GAP))));
  const rows = Math.max(1, Math.ceil(n / cols));
  return { cols, rows, height: rows * TILE_H + (rows - 1) * GAP + 2 * PAD };
}

/** A tile name's room: the tile less its 2 px borders and 4 px side padding (hud.css .cmdtile). */
export const NAME_W = TILE_W - 2 * 2 - 2 * 4;

/** How a tile name wraps (hud.css .nm: 11 px, two lines, no ellipsis), measured with a generous per-character width
 *  (`charW`, px) so wider real-browser fonts still fit. A word never breaks. */
export function nameLines(label: string, charW = 6.8, width = NAME_W): string[] {
  const lines: string[] = [];
  for (const w of label.split(/\s+/).filter(Boolean)) {
    const last = lines.length ? lines[lines.length - 1] : null;
    if (last !== null && (last.length + 1 + w.length) * charW <= width) lines[lines.length - 1] = `${last} ${w}`;
    else lines.push(w);
  }
  return lines;
}

/** Does the name fit its tile: at most two lines, no word wider than the tile? */
export const nameFits = (label: string, charW = 6.8) =>
  nameLines(label, charW).length <= 2 && nameLines(label, charW).every((l) => l.length * charW <= NAME_W);
