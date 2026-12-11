// Bling My Grunt's camera limits and ground tiles, DOM-free (plan docs/arcade/bling-my-grunt.md 2026-12-11 step 5;
// tech B8, B11). The server sends `min_zoom` and `view_short` in static(); the client clamps zoom from those only.
// The ground is baked lazily in 1024 px tiles (at most one a frame, an LRU of MAX_TILES), over a small overview image
// that stands in while a tile bakes; the minimap has its own image of at most MINIMAP_PX.

export const MAX_ZOOM = 1.8;
export const ASPECT_MAX = 2.37; // the widest screen the separation rule covers (21:9); wider screens see no more
export const VIEW_UNITS = 1100; // the short screen side shows 1100 / zoom world units

/** Zoom kept between the map's min_zoom (fully out: your whole yard, no other Garage) and MAX_ZOOM. */
export function clampZoom(z: number, minZoom: number): number {
  return Math.min(MAX_ZOOM, Math.max(minZoom, z));
}

/** The play view on a w x h canvas: px per world unit `s` and the screen rect [x, y, w, h] the world is drawn in. The
 *  short side shows 1100 / zoom units; the view is never more than view_short tall nor 2.37 x view_short wide, so no
 *  view ever holds two Garages (tech B8). A canvas wider than that (the real 1280x720 play canvas is ~1280x435, 2.9:1)
 *  is pillarboxed, a taller one letterboxed: the canvas and HUD never resize, only the drawn world rect narrows, so
 *  your whole yard (view_short tall at min zoom) always fits (verifier, step 5 fix round 1). */
export function viewBox(w: number, h: number, zoom: number, viewShort: number): { s: number; x: number; y: number; w: number; h: number } {
  const s = (Math.min(w, h) / VIEW_UNITS) * Math.max(zoom, VIEW_UNITS / viewShort);
  const bw = Math.min(w, ASPECT_MAX * viewShort * s), bh = Math.min(h, viewShort * s);
  return { s, x: (w - bw) / 2, y: (h - bh) / 2, w: bw, h: bh };
}

/** Screen px per world unit (viewBox's `s`). */
export const viewScale = (w: number, h: number, zoom: number, viewShort: number) => viewBox(w, h, zoom, viewShort).s;

/** The camera centre kept so the view (`span` world units across) never leaves the map; a view wider than the map
 *  centres on it. */
export function clampCam(c: number, span: number, size: number): number {
  return span >= size ? size / 2 : Math.min(size - span / 2, Math.max(span / 2, c));
}

// ------------------------------------------------------------------------------------------------ ground tiles (B11)
export const TILE_PX = 1024; // one tile canvas, px per side (<= 2048)
export const PAD_PX = 2; // each tile overlaps its neighbours by this much (same world content: no seams)
export const LODS = [0.5, 0.707, 1, 1.414, 2]; // px per world unit a tile can be baked at (>= 0.5)
export const MAX_TILES = 15; // the LRU: 15 x 4 MB = 60 MB
export const OVERVIEW_MAX = 512; // the whole-map stand-in while tiles bake (1 MB)
export const MINIMAP_PX = 256; // the minimap's own image
export const GROUND_BYTES_MAX = 64 * 1024 * 1024;

/** World units one tile covers (its padding excluded). */
export const tileWorld = (lod: number) => (TILE_PX - 2 * PAD_PX) / lod;

/** The tiles [tx, ty] covering the world rect [x0, y0, x1, y1] at `lod`, inside a map of `size`. */
export function tilesIn(view: [number, number, number, number], lod: number, size: number): [number, number][] {
  const T = tileWorld(lod), last = Math.ceil(size / T) - 1;
  const i0 = Math.max(0, Math.floor(view[0] / T)), i1 = Math.min(last, Math.floor(view[2] / T));
  const j0 = Math.max(0, Math.floor(view[1] / T)), j1 = Math.min(last, Math.floor(view[3] / T));
  const out: [number, number][] = [];
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) out.push([i, j]);
  return out;
}

/** The bake resolution for a view: the smallest LOD at least the screen's px per unit `s` (sharp at max zoom), stepped
 *  down while the view would need more than MAX_TILES tiles (memory stays within B11 on any screen). */
export function pickLod(view: [number, number, number, number], s: number, size: number): number {
  let k = LODS.findIndex((l) => l >= s * 0.999);
  if (k < 0) k = LODS.length - 1;
  while (k > 0 && tilesIn(view, LODS[k], size).length > MAX_TILES) k--;
  return LODS[k];
}

/** Overview image size in px (whole map). */
export const overviewPx = (size: number) => Math.min(OVERVIEW_MAX, Math.ceil(size * 0.5));

/** Every ground canvas at once, in bytes (RGBA): the full tile cache, the overview and the minimap. */
export const groundBytes = (size: number) => (MAX_TILES * TILE_PX * TILE_PX + overviewPx(size) ** 2 + MINIMAP_PX ** 2) * 4;

/** The tile cache: get() returns a baked tile or null; at most one tile is baked per frame (frame() opens the slot),
 *  the least recently used tile is dropped past MAX_TILES. `make` gives a TILE_PX canvas; `bake` paints it. */
export class TileCache<C> {
  private tiles = new Map<string, C>();
  private spare: C[] = [];
  private slot = true;
  bakes = 0;
  constructor(private make: () => C, private bake: (cv: C, lod: number, tx: number, ty: number) => void) {}
  frame() { this.slot = true; }
  get(lod: number, tx: number, ty: number): C | null {
    const key = `${lod}:${tx}:${ty}`;
    const hit = this.tiles.get(key);
    if (hit) { this.tiles.delete(key); this.tiles.set(key, hit); return hit; } // most recent last
    if (!this.slot) return null;
    this.slot = false;
    let cv = this.spare.pop();
    if (!cv && this.tiles.size >= MAX_TILES) {
      const [old, c] = this.tiles.entries().next().value as [string, C];
      this.tiles.delete(old);
      cv = c;
    }
    cv ??= this.make();
    this.bake(cv, lod, tx, ty);
    this.bakes++;
    this.tiles.set(key, cv);
    return cv;
  }
  get size() { return this.tiles.size; }
  clear() { for (const c of this.tiles.values()) this.spare.push(c); this.tiles.clear(); }
}

/** Where tile (tx, ty) at `lod` sits in the world, padding included: [x, y, side]. */
export function tileRect(lod: number, tx: number, ty: number): [number, number, number] {
  const T = tileWorld(lod), pad = PAD_PX / lod;
  return [tx * T - pad, ty * T - pad, TILE_PX / lod];
}

/** A worn path along a nav hop: points every ~40 units, each pushed sideways by a wobble that depends only on its world
 *  position (so every tile draws the same path and the seams match). */
export function roadLine(x1: number, y1: number, x2: number, y2: number): [number, number][] {
  const len = Math.hypot(x2 - x1, y2 - y1), n = Math.max(1, Math.round(len / 40));
  const nx = -(y2 - y1) / (len || 1), ny = (x2 - x1) / (len || 1);
  const pts: [number, number][] = [];
  for (let k = 0; k <= n; k++) {
    const x = x1 + ((x2 - x1) * k) / n, y = y1 + ((y2 - y1) * k) / n;
    const w = k === 0 || k === n ? 0 : 9 * Math.sin(x * 0.013 + y * 0.007) + 5 * Math.cos(y * 0.019 - x * 0.005);
    pts.push([x + nx * w, y + ny * w]);
  }
  return pts;
}

/** True when the rect [x, y, w, h] grown by `pad` touches the world rect [x0, y0, x1, y1]. */
export const touches = (r: number[], b: [number, number, number, number], pad = 0) =>
  r[0] - pad < b[2] && r[0] + r[2] + pad > b[0] && r[1] - pad < b[3] && r[1] + r[3] + pad > b[1];

/** The game-over line for you (as the server's summary.fell): who took your Garage and how far your army was. */
export function fellText(by: string, army: number | null | undefined): string {
  return `Your Garage fell to ${by}; ${army == null ? "you had no grunts left" : `your army was ${army} away`}`;
}
