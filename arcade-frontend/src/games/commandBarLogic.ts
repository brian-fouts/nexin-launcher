// The WebGL/DOM-free part of commandBar.ts: how many tile columns fit and how tall the bar is (every tile visible).
export const TILE_W = 84, TILE_H = 84, GAP = 6, LEFT_W = 260, PAD = 10;

/** Columns that fit beside the status area at this width (at least 4), and the bar's height for `n` tiles. */
export function barLayout(n: number, width: number): { cols: number; rows: number; height: number } {
  const room = Math.max(0, width - LEFT_W - 3 * PAD);
  const cols = Math.max(4, Math.min(n || 1, Math.floor((room + GAP) / (TILE_W + GAP))));
  const rows = Math.max(1, Math.ceil(n / cols));
  return { cols, rows, height: rows * TILE_H + (rows - 1) * GAP + 2 * PAD };
}
