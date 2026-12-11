// The Bling My Grunt scoreboard's DOM-free part (plan docs/arcade/bling-my-grunt.md 2026-12-11 step 3; tech B7):
// rows built from the snapshot's `bases` exactly like the server's game-over table (bling.py score_rows / SCORE_COLS),
// sorted by the win rule, one key per row so only changed rows are rewritten, at most 4 updates a second, and a fixed
// size that holds 8 players at 1280x720 without scrolling.
import { cellClass } from "../summaryLogic";

export type ScoreCol = [string, string];

/** bling.py SCORE_COLS (the server sends them in `static().score_cols`; this is the fallback). */
export const SCORE_COLS: ScoreCol[] = [["st", "Status"], ["hp", "Garage %"], ["n_units", "Grunts"], ["k", "Kills"], ["lost", "Lost"],
  ["gk", "Garages"], ["bling", "Bling lv"]];

export interface ScoreRow {
  id: string; n: string; sw: number; out: boolean; me: boolean;
  st: string; hp: number; n_units: number; k: number; lost: number; gk: number; bling: number;
  [k: string]: unknown;
}

/** The rows from the snapshot's `bases`: Garages standing first, then kills (the time-limit winner). Stable. */
export function scoreRows(bases: any[], meId?: string): ScoreRow[] {
  const rows: ScoreRow[] = (bases ?? []).map((b) => ({
    id: b.id, n: b.n, sw: b.c, out: !!b.out, me: b.id === meId,
    st: b.out ? "Out" : "Alive", hp: Math.round((Number(b.hp) || 0) * 100), n_units: b.n_units ?? 0, k: b.k ?? 0,
    lost: b.lost ?? 0, gk: b.gk ?? 0, bling: Object.values(b.lv ?? {}).reduce((s: number, v: any) => s + (Number(v) || 0), 0),
  }));
  return rows.map((r, i) => [r, i] as const).sort(([a, i], [b, j]) => Number(a.out) - Number(b.out) || b.k - a.k || i - j).map(([r]) => r);
}

/** Each column's best value over all rows (the summary table's rule: highlighted, never for "lost"). */
export function bestValues(rows: ScoreRow[], cols: ScoreCol[]): Record<string, number> {
  return Object.fromEntries(cols.map(([k]) => [k, Math.max(0, ...rows.map((r) => Number(r[k]) || 0))]));
}

/** The cells of one row: text and class per column (same marks as the game-over table). */
export function rowCells(r: ScoreRow, cols: ScoreCol[], best: Record<string, number>): { text: string; cls: string }[] {
  return cols.map(([k]) => ({ text: String(r[k] ?? 0), cls: cellClass(k, r, best) }));
}

/** Everything a row shows; a row is rewritten only when its key changes. */
export function rowKey(r: ScoreRow, cols: ScoreCol[], best: Record<string, number>): string {
  return [r.id, r.n, r.sw, r.out ? 1 : 0, r.me ? 1 : 0, ...rowCells(r, cols, best).map((c) => `${c.text}/${c.cls}`)].join("|");
}

/** The indexes of rows whose key changed since `prev` (rows added count as changed). */
export function changedRows(prev: string[], next: string[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < next.length; i++) if (prev[i] !== next[i]) out.push(i);
  return out;
}

/** At most one update every `ms` (4 a second by default); `force` (the board just opened) always passes. */
export class Throttle {
  private last = -Infinity;
  constructor(readonly ms = 250) {}
  due(now: number, force = false): boolean {
    if (!force && now - this.last < this.ms) return false;
    this.last = now;
    return true;
  }
}

// layout in px (hud.css .sb-* reads these through CSS variables set by scoreboard.ts; nothing else sizes the board)
export const SB = { frame: 14, title: 30, head: 26, row: 26, name: 210, col: 76, maxRows: 8 };

/** The board's fixed outer size: the same for any player count (sized for 8), so it never resizes or scrolls. */
export function boardSize(cols: ScoreCol[]): { w: number; h: number } {
  return { w: 2 * SB.frame + SB.name + cols.length * SB.col, h: 2 * SB.frame + SB.title + SB.head + SB.maxRows * SB.row };
}

/** Does the board fit the play area between the 40 px top bar and the screen bottom? */
export function boardFits(cols: ScoreCol[], screenW: number, screenH: number, topH = 40): boolean {
  const { w, h } = boardSize(cols);
  return w <= screenW - 16 && h <= screenH - topH - 16;
}
