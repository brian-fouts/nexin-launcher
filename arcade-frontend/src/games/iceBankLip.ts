// Ice Shenanigans bank lip (art-director, feedback 2026-12-17 step 8 fix round 1): the 3D board's natural-edged
// snow is a 10-15 px blur, but a touch kills, so the deadly edge must be exact. Over the board, on the collision edge
// (the tile edge between a snow tile and anything else, as escape.py `touching` tests it): a narrow bright line on
// the snow side and a thin cold blue-grey shade on the ice side, each within 2-3 px of the edge.

/** Which way the snow lies from an edge: the unit normal from the path into the snow. */
export type Side = "n" | "s" | "w" | "e";
export const NORMAL: Record<Side, [number, number]> = { n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0] };
/** Map chunk (tiles) a segment is filed under, so a frame strokes only the chunks in view. */
export const LIP_CHUNK = 16;
/** Screen pixels: the bright snow-side line and the shade on the ice side (art-director: 2-3 px, within +-2 px). */
export const LIP_PX = 2.5, SHADE_PX = 2;
export const LIP_COLOR = "rgba(250,253,255,0.95)", SHADE_COLOR = "rgba(64,92,128,0.5)";

export interface Seg { x0: number; y0: number; x1: number; y1: number; side: Side }

/** Every collision edge of the map's snow (`#`) against walkable tiles, merged into straight runs (world units). */
export function bankEdges(map: string[], T: number): Seg[] {
  const out: Seg[] = [];
  const rows = map.length, cols = map[0]?.length ?? 0;
  const snow = (c: number, r: number) => r < 0 || r >= rows || c < 0 || c >= cols || map[r][c] === "#";
  // horizontal edges: between row r-1 and row r
  for (let r = 0; r <= rows; r++) {
    for (const side of ["s", "n"] as const) { // s: snow below the edge (row r), path above; n: the other way
      let c = 0;
      while (c < cols) {
        const hit = (cc: number) => side === "s" ? r < rows && snow(cc, r) && r - 1 >= 0 && !snow(cc, r - 1) : r - 1 >= 0 && snow(cc, r - 1) && r < rows && !snow(cc, r);
        if (!hit(c)) { c++; continue; }
        const c0 = c;
        while (c < cols && hit(c)) c++;
        out.push({ x0: c0 * T, y0: r * T, x1: c * T, y1: r * T, side });
      }
    }
  }
  // vertical edges: between column c-1 and column c
  for (let c = 0; c <= cols; c++) {
    for (const side of ["e", "w"] as const) { // e: snow right of the edge (column c), path left
      let r = 0;
      while (r < rows) {
        const hit = (rr: number) => side === "e" ? c < cols && snow(c, rr) && c - 1 >= 0 && !snow(c - 1, rr) : c - 1 >= 0 && snow(c - 1, rr) && c < cols && !snow(c, rr);
        if (!hit(r)) { r++; continue; }
        const r0 = r;
        while (r < rows && hit(r)) r++;
        out.push({ x0: c * T, y0: r0 * T, x1: c * T, y1: r * T, side });
      }
    }
  }
  return out;
}

/** A level's lip: its edges as one Path2D per (chunk, side), built once. */
export class BankLip {
  readonly chunks = new Map<string, { cx: number; cy: number; side: Side; path: Path2D }>();
  constructor(map: string[], readonly T: number, mkPath: () => Path2D = () => new Path2D()) {
    const span = LIP_CHUNK * T;
    for (const s of bankEdges(map, T)) {
      const cx = Math.floor(Math.min(s.x0, s.x1) / span), cy = Math.floor(Math.min(s.y0, s.y1) / span);
      const key = `${cx},${cy},${s.side}`;
      let ch = this.chunks.get(key);
      if (!ch) this.chunks.set(key, (ch = { cx, cy, side: s.side, path: mkPath() }));
      ch.path.moveTo(s.x0, s.y0); ch.path.lineTo(s.x1, s.y1);
    }
  }

  /** Strokes the chunks overlapping `view` (world units) on `g` (in the world matrix), `px` screen pixels a unit. */
  draw(g: CanvasRenderingContext2D, view: readonly [number, number, number, number], px: number) {
    const span = LIP_CHUNK * this.T, u = 1 / Math.max(px, 1e-6);
    const [vx0, vy0, vx1, vy1] = view;
    g.save();
    g.lineCap = "butt";
    for (const pass of [0, 1] as const) { // the shade under, then the bright lip
      g.strokeStyle = pass ? LIP_COLOR : SHADE_COLOR;
      g.lineWidth = (pass ? LIP_PX : SHADE_PX) * u;
      for (const ch of this.chunks.values()) {
        const x0 = ch.cx * span, y0 = ch.cy * span;
        if (x0 > vx1 + 1 || y0 > vy1 + 1 || x0 + span < vx0 - 1 || y0 + span < vy0 - 1) continue;
        const [nx, ny] = NORMAL[ch.side];
        // the lip lies just inside the snow (0..LIP_PX), the shade just outside it on the path (-SHADE_PX..0)
        const off = pass ? (LIP_PX / 2) * u : -(SHADE_PX / 2) * u;
        g.translate(nx * off, ny * off);
        g.stroke(ch.path);
        g.translate(-nx * off, -ny * off);
      }
    }
    g.restore();
  }
}
