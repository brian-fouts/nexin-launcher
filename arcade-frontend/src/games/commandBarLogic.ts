// The WebGL/DOM-free part of commandBar.ts: how many tile columns fit and how tall the bar is (every tile visible).
export const TILE_W = 84, TILE_H = 84, GAP = 6, LEFT_W = 260, PAD = 10;
/** The left column in games with the bottom-panel message log (docs/art/arcade-hud.md "Bottom-panel message log"):
 *  LOG_LEFT_W below LOG_WIDE_AT px of window width, LOG_LEFT_W_WIDE from it up. Other games keep LEFT_W. */
export const LOG_LEFT_W = 340, LOG_LEFT_W_WIDE = 400, LOG_WIDE_AT = 1500;
/** The left column's width for a game (with or without the log) at this window width (hud.css --hud-left-w). */
export const leftWidth = (log: boolean, width: number) => (!log ? LEFT_W : width >= LOG_WIDE_AT ? LOG_LEFT_W_WIDE : LOG_LEFT_W);

/** The bar's height in px: the same in every game, at every window size, whatever the tiles (owner 2026-12-11: "the
 *  size of the hud ... cannot change. ever. in any game for any reason"). Room for two rows of full-size tiles. */
export const BAR_H = 2 * TILE_H + GAP + 2 * PAD;
/** The hint row (tips, afford tips, build hints) spans the panel's whole free width along its bottom (art ruling
 *  2026-12-14: a tip must be readable without hovering); the status column, tiles and board share the row above it. */
export const HINT_H = 22;
export const ROW_H = BAR_H - 2 * PAD - HINT_H - GAP;
const MIN_W = 60; // narrowest a tile gets before the tiles go to more (shorter) rows instead

/** How `n` tiles sit in the fixed-height bar at this window width: as few rows as keep tiles at least MIN_W wide
 *  (narrower tiles before more rows; extra rows share BAR_H). `height` is always BAR_H. */
export function barLayout(n: number, width: number, leftW = LEFT_W): { cols: number; rows: number; height: number; tileW: number; tileH: number } {
  const room = Math.max(0, width - leftW - 3 * PAD);
  const inner = ROW_H;
  const fit = (rows: number) => {
    const cols = Math.max(1, Math.ceil(Math.max(1, n) / rows));
    const tileW = Math.min(TILE_W, Math.floor((room + GAP) / cols - GAP));
    const tileH = Math.min(TILE_H, Math.floor((inner - (rows - 1) * GAP) / rows));
    return { cols, rows, height: BAR_H, tileW, tileH };
  };
  for (const rows of [1, 2]) { // full-size tiles in the two rows the bar has room for
    const l = fit(rows);
    if (l.tileW >= TILE_W) return l;
  }
  for (let rows = 1; rows <= 6; rows++) { // else narrower tiles, then more (shorter) rows
    const l = fit(rows);
    if (l.tileW >= MIN_W || rows === 6) return l;
  }
  return fit(6);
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
export const nameFits = (label: string, charW = 6.8, width = NAME_W) =>
  nameLines(label, charW, width).length <= 2 && nameLines(label, charW, width).every((l) => l.length * charW <= width);
/** A tile's name room at a tile width (2 px borders, 4 px side padding): 58 at the 70 px grids (Chonk, CTF). */
export const nameW = (tile: number) => tile - 2 * 2 - 2 * 4;

/** The bottom panel's width left over right of the tiles at this window width (px): where the board goes (hud.ts). */
export function freeWidth(n: number, width: number, leftW = LEFT_W): number {
  const room = Math.max(0, width - leftW - 3 * PAD);
  if (n <= 0) return room;
  const { cols, tileW } = barLayout(n, width, leftW);
  return Math.max(0, room - cols * (tileW + GAP) - PAD);
}

/** A fixed tile grid (Chonk, CTF: `cols` x `rows` of `tile` px at every width, docs/art/arcade-hud.md): the bar's
 *  layout, as barLayout returns it. */
export function gridLayout(g: TileGrid, width = Infinity): { cols: number; rows: number; height: number; tileW: number; tileH: number } {
  const n = narrowGrid(g, width), t = n?.tile ?? g.tile;
  return n ? { cols: n.cols, rows: n.rows, height: BAR_H, tileW: t, tileH: n.tileH } : { cols: g.cols, rows: g.rows, height: BAR_H, tileW: t, tileH: t };
}
/** `narrow` (opt-in, Een): below `below` px of width the tiles shrink so the whole grid fits beside a status column of
 *  at least `minLeft` px (phones, art review 2026-12-19); the bar's height never changes (BAR_H). `cols` / `rows`: the same
 *  tiles in another shape there (Fang: 4 x 3), each as high as the bar has room for. */
export interface TileGrid { cols: number; rows: number; tile: number; narrow?: { below: number; minLeft: number; cols?: number; rows?: number } }
/** The narrow grid's tile size and status-column width at this width, or null when the grid is not narrow here. */
export function narrowGrid(g: TileGrid, width: number): { tile: number; left: number; cols: number; rows: number; tileH: number } | null {
  if (!g.narrow || width >= g.narrow.below) return null;
  const cols = g.narrow.cols ?? g.cols, rows = g.narrow.rows ?? g.rows;
  const tile = Math.min(g.tile, Math.floor((width - 3 * PAD - g.narrow.minLeft - (cols - 1) * GAP) / cols));
  const tileH = g.narrow.rows ? Math.min(g.tile, Math.floor((BAR_H - 2 * PAD - (rows - 1) * GAP) / rows)) : tile;
  return { tile, left: width - 3 * PAD - cols * tile - (cols - 1) * GAP, cols, rows, tileH };
}

/** A split panel (CTF): `lead` is the grid of the first tiles at the left edge (actions); the rest go in the bar's
 *  `grid` right beside it (inventory; owner 3e65ed4f: both are actions, near each other); then the log column and the board. */
export interface SplitBar { lead: TileGrid }

/** The board's width in a split panel (docs/art/arcade-hud.md CTF table): 390 px at 1280, 606 px at 1920, straight in
 *  between, held at the ends; the log column takes the rest (472 / 896 px). */
export const SPLIT_BOARD = { at: 1280, w: 390, wideAt: 1920, wideW: 606 } as const;
export function splitBoardW(width: number): number {
  const B = SPLIT_BOARD, k = Math.max(0, Math.min(1, (width - B.at) / (B.wideAt - B.at)));
  return Math.round(B.w + k * (B.wideW - B.w));
}
/** Where a split panel's boxes sit at this width (panel x, px): the CTF table, for tests and review. */
export function splitBoxes(width: number, lead: TileGrid, grid: TileGrid) {
  const span = (g: TileGrid) => g.cols * g.tile + (g.cols - 1) * GAP;
  const a = [PAD, PAD + span(lead)];
  const inv = [a[1] + PAD, a[1] + PAD + span(grid)];
  const board = [width - PAD - splitBoardW(width), width - PAD];
  const log = [inv[1] + PAD, board[0] - PAD];
  return { actions: a, inventory: inv, log, board };
}

/** The free width right of a fixed tile grid (px): where the board goes. */
export function freeWidthGrid(width: number, leftW: number, g: TileGrid): number {
  return Math.max(0, width - leftW - 3 * PAD - g.cols * (g.tile + GAP) - PAD);
}

/** A cooldown or charge (0..1) rounded up to 5 % steps (CTO D3): a 10 s cooldown is 20 writes, not 600. */
export const coolStep = (v: number) => (v > 0 ? Math.min(1, Math.ceil(Math.min(1, v) * 20 - 1e-9) / 20) : 0);

/** Fang's message column (HudOptions.news, art 2026-12-20): it keeps at least NEWS_MIN_W px, the board (the Ready
 *  tiles) gets the rest up to NEWS_BOARD_COLS board columns, and always one column when one fits at all. */
export const NEWS_MIN_W = 240, NEWS_BOARD_COLS = 3;
export function newsBoardFree(free: number, boardW = 168, boardGap = 4): number {
  const max = NEWS_BOARD_COLS * (boardW + boardGap) - boardGap;
  const room = free - NEWS_MIN_W - PAD;
  return Math.max(0, Math.min(max, free, Math.max(boardW, room)));
}
