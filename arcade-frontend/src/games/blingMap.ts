// Bling My Grunt's camera limits and ground tiles, DOM-free (plan docs/arcade/bling-my-grunt.md 2026-12-11 step 5;
// tech B8, B11). The server sends `min_zoom` and `view_short` in static(); the client clamps zoom from those only.
// The ground is baked lazily in 1024 px tiles (at most one a frame, an LRU of MAX_TILES), over a small overview image
// that stands in while a tile bakes; the minimap has its own image of at most MINIMAP_PX.

export const MAX_ZOOM = 1.8;
export const ASPECT_MAX = 2.37; // the widest screen the separation rule covers (21:9); wider screens see no more
export const VIEW_UNITS = 1100; // the short screen side shows 1100 / zoom world units

/** The minimap's view rectangle: bone (art brief docs/art/bling-my-grunt.md, check 10), never pure white. */
export const MINIMAP_VIEW = "#e4dac4";
/** Strokes the minimap's view rectangle: a dark hairline under a 1.5 px bone line (readable over grass, dirt, fog). */
export function strokeViewRect(g: { strokeStyle: unknown; lineWidth: number; strokeRect(x: number, y: number, w: number, h: number): void },
  x: number, y: number, w: number, h: number): void {
  g.strokeStyle = "rgba(12,12,12,.7)"; g.lineWidth = 3; g.strokeRect(x, y, w, h);
  g.strokeStyle = MINIMAP_VIEW; g.lineWidth = 1.5; g.strokeRect(x, y, w, h);
}

/** Zoom kept between the map's min_zoom (fully out: your whole yard, no other Garage) and MAX_ZOOM. */
export function clampZoom(z: number, minZoom: number): number {
  return Math.min(MAX_ZOOM, Math.max(minZoom, z));
}

export const YARD_VIEW = 1050; // a yard's height with a margin (PLOT 950 + 100): min zoom always shows it top to bottom
export const ASPECT_CLAMP = 3.0; // the widest canvas that still shows the whole yard height (1280x720's is 2.94:1)
/** The widest view in world units: 2.37 x view_short (tech B8), widened so a canvas up to 3.0:1 still shows the whole
 *  yard height (art review fix round 2, 2026-12-14). The yard rule wins over "no two Garages in view": on canvases
 *  wider than 2.37:1 a neighbour's Garage can show at the side edge on the tighter layouts (zoom 0.9 / 1.0 maps). */
export const viewLong = (viewShort: number) => Math.max(ASPECT_MAX * viewShort, ASPECT_CLAMP * YARD_VIEW);

/** The lowest zoom that keeps the full w x h canvas inside view_short x viewLong world units, never below the
 *  server's min_zoom. Up to 3.0:1 the whole yard height fits (the extra width just shows more meadow); a wider canvas
 *  zooms in until its width shows viewLong; a taller one until its height shows view_short. The map fills the canvas
 *  at every zoom and aspect (owner: no unused screen space; the canvas and HUD never resize; no side bands). */
export function fillZoom(w: number, h: number, minZoom: number, viewShort: number): number {
  const k = Math.min(w, h) / VIEW_UNITS; // px per world unit at zoom 1
  if (!(k > 0) || !(viewShort > 0)) return minZoom;
  return Math.max(minZoom, VIEW_UNITS / viewShort, w / viewLong(viewShort) / k, h / viewShort / k);
}

/** The play view on a w x h canvas: px per world unit `s` and the screen rect [x, y, w, h] the world is drawn in,
 *  always the whole canvas (no pillarbox or letterbox bands). The short side shows 1100 / zoom units, the zoom raised
 *  to fillZoom so the view is never more than view_short tall nor viewLong wide. */
export function viewBox(w: number, h: number, zoom: number, viewShort: number): { s: number; x: number; y: number; w: number; h: number } {
  const s = (Math.min(w, h) / VIEW_UNITS) * Math.max(zoom, fillZoom(w, h, 0, viewShort));
  return { s, x: 0, y: 0, w, h };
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
  /** The last 200 bake times, ms (the verifier's B11 check: <= 8 ms at 4x throttle). */
  readonly ms: number[] = [];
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
    const t0 = performance.now();
    this.bake(cv, lod, tx, ty);
    this.ms.push(performance.now() - t0);
    if (this.ms.length > 200) this.ms.shift();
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

// Worn paths (art-director, step 5 fix 2). static.roads holds one polyline per route over the open ground, gate to
// gate ([x0, y0, x1, y1, ...]); the first and last legs run straight out of the gate, perpendicular to the wall.
// The client rounds every bend (keeping the first ROAD_STRAIGHT units of each end straight), samples the centre line
// every ROAD_STEP units and offsets both edges by a half width taken from world-anchored noise at the edge point, so
// the edges are rough and broken by the grass, and two routes along the same ground make the same edge. Every route
// is cut into closed polygons of one winding; a tile adds all of them that touch it to ONE path and fills it once
// (nonzero), so overlapping routes merge into one mask with no stacked alpha and no seams.
export const ROAD_STRAIGHT = 100, ROAD_TURN = 120, ROAD_STEP = 4, ROAD_HW = 34, RUT_HW = 4;
export const ROAD_TILE_VERTS = 12000; // B11: road vertices one tile bake may fill (tested on the biggest map)
const ROAD_CHUNK = 64; // samples per polygon (~256 units): a tile only fills the polygons that touch it

const hash2 = (i: number, j: number) => {
  const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
  return (s - Math.floor(s)) * 2 - 1;
};
/** Smooth value noise in [-1, 1] on a unit lattice: depends only on (x, y). */
export function noise2(x: number, y: number): number {
  const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = hash2(i, j), b = hash2(i + 1, j), c = hash2(i, j + 1), d = hash2(i + 1, j + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
/** A path's half width at the world point (x, y) on its edge: wide swells, then grass bites at a few units. */
export const roadHalfWidth = (x: number, y: number) =>
  ROAD_HW + 7 * noise2(x / 90, y / 90) + 4.5 * noise2(x / 14 + 31, y / 14) + 2.5 * noise2(x / 5 + 77, y / 5);

/** The centre line of a route with rounded bends: [x, y, tangent x, tangent y] every ~ROAD_STEP units. */
export function roadCentre(flat: number[]): number[][] {
  const P: [number, number][] = [];
  for (let k = 0; k + 1 < flat.length; k += 2) P.push([flat[k], flat[k + 1]]);
  const m = P.length - 1, out: number[][] = [];
  if (m < 1) return out;
  const leg = (k: number) => Math.hypot(P[k + 1][0] - P[k][0], P[k + 1][1] - P[k][1]);
  const dir = (k: number): [number, number] => { const l = leg(k) || 1; return [(P[k + 1][0] - P[k][0]) / l, (P[k + 1][1] - P[k][1]) / l]; };
  const line = (ax: number, ay: number, bx: number, by: number) => {
    const l = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.ceil(l / ROAD_STEP)), tx = (bx - ax) / (l || 1), ty = (by - ay) / (l || 1);
    for (let k = out.length ? 1 : 0; k <= n; k++) out.push([ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n, tx, ty]);
  };
  let [cx, cy] = P[0];
  for (let k = 1; k < m; k++) {
    const [ix, iy] = dir(k - 1), [ox, oy] = dir(k), turn = Math.acos(Math.max(-1, Math.min(1, ix * ox + iy * oy)));
    const availIn = k === 1 ? leg(0) - ROAD_STRAIGHT : leg(k - 1) / 2, availOut = k === m - 1 ? leg(k) - ROAD_STRAIGHT : leg(k) / 2;
    const t = Math.max(0, Math.min(ROAD_TURN * Math.tan(turn / 2), availIn, availOut));
    if (turn < 1e-3 || t < 1e-3) continue;
    const ax = P[k][0] - ix * t, ay = P[k][1] - iy * t, r = t / Math.tan(turn / 2), side = ix * oy - iy * ox > 0 ? 1 : -1;
    line(cx, cy, ax, ay);
    const ccx = ax - iy * r * side, ccy = ay + ix * r * side, a0 = Math.atan2(ay - ccy, ax - ccx);
    const n = Math.max(1, Math.ceil((r * turn) / ROAD_STEP));
    for (let q = 1; q <= n; q++) {
      const a = a0 + side * (turn * q) / n;
      out.push([ccx + r * Math.cos(a), ccy + r * Math.sin(a), -Math.sin(a) * side, Math.cos(a) * side]);
    }
    [cx, cy] = [P[k][0] + ox * t, P[k][1] + oy * t];
  }
  line(cx, cy, P[m][0], P[m][1]);
  return out;
}

export interface RoadPoly { box: [number, number, number, number]; pts: Float32Array }
/** One route as closed polygons (all the same winding): the dirt (edges from roadHalfWidth) and its centre rut. */
export function roadPolys(flat: number[]): { dirt: RoadPoly[]; rut: RoadPoly[] } {
  const c = roadCentre(flat), dirt: RoadPoly[] = [], ruts: RoadPoly[] = [];
  const poly = (lo: number, hi: number, left: (k: number) => [number, number], right: (k: number) => [number, number]) => {
    const pts = new Float32Array(4 * (hi - lo + 1));
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, o = 0;
    const put = ([x, y]: [number, number]) => { pts[o++] = x; pts[o++] = y; x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
    for (let k = lo; k <= hi; k++) put(left(k));
    for (let k = hi; k >= lo; k--) put(right(k));
    return { box: [x0, y0, x1 - x0, y1 - y0] as [number, number, number, number], pts };
  };
  const edge = (p: number[], s: number): [number, number] => {
    const nx = -p[3] * s, ny = p[2] * s, w = roadHalfWidth(p[0] + nx * ROAD_HW, p[1] + ny * ROAD_HW);
    return [p[0] + nx * w, p[1] + ny * w];
  };
  const rut = c.map((p) => [3 * noise2(p[0] / 40 + 5, p[1] / 40), RUT_HW + 1.5 * noise2(p[0] / 9, p[1] / 9 + 13)]);
  const rutAt = (k: number, s: number): [number, number] => {
    const p = c[k], d = rut[k][0] + s * rut[k][1];
    return [p[0] - p[3] * d, p[1] + p[2] * d];
  };
  for (let lo = 0; lo < c.length - 1; lo += ROAD_CHUNK) {
    const hi = Math.min(c.length - 1, lo + ROAD_CHUNK + 1); // one sample of overlap: neighbours share an edge
    dirt.push(poly(lo, hi, (k) => edge(c[k], 1), (k) => edge(c[k], -1)));
    ruts.push(poly(lo, hi, (k) => rutAt(k, 1), (k) => rutAt(k, -1)));
  }
  return { dirt, rut: ruts };
}

/** Every how many road samples a bake at `lod` px/unit draws a vertex: about one each 6 px or less (the overview: far fewer). */
export const roadStride = (lod: number) => Math.max(1, Math.floor(6 / (lod * ROAD_STEP)));
/** Add the road polygons that touch `box` ([x0, y0, x1, y1]) to the current path, every `stride`-th vertex (both
 *  ends of each edge always kept). Returns the number of vertices added. */
export function traceRoads(g: { moveTo(x: number, y: number): void; lineTo(x: number, y: number): void; closePath(): void },
  list: RoadPoly[], box: [number, number, number, number], stride: number): number {
  let n = 0;
  for (const { box: b, pts } of list) {
    if (!touches(b, box, 2)) continue;
    const m = pts.length / 2, half = m / 2;
    g.moveTo(pts[0], pts[1]); n++;
    for (let k = 1; k < m; k++) {
      if (k % stride && k !== half - 1 && k !== half && k !== m - 1) continue;
      g.lineTo(pts[2 * k], pts[2 * k + 1]); n++;
    }
    g.closePath();
  }
  return n;
}

/** Signed area of a closed polygon (x, y pairs): every road polygon has the same sign, so nonzero fill is a union. */
export function polyArea(pts: Float32Array): number {
  let a = 0;
  for (let k = 0, n = pts.length; k < n; k += 2) {
    const j = (k + 2) % n;
    a += pts[k] * pts[j + 1] - pts[j] * pts[k + 1];
  }
  return a / 2;
}

/** True when the rect [x, y, w, h] grown by `pad` touches the world rect [x0, y0, x1, y1]. */
export const touches = (r: number[], b: [number, number, number, number], pad = 0) =>
  r[0] - pad < b[2] && r[0] + r[2] + pad > b[0] && r[1] - pad < b[3] && r[1] + r[3] + pad > b[1];

/** The game-over line for you (as the server's summary.fell): who took your Garage and how far your army was. */
export function fellText(by: string, army: number | null | undefined): string {
  return `Your Garage fell to ${by}; ${army == null ? "you had no grunts left" : `your army was ${army} away`}`;
}
