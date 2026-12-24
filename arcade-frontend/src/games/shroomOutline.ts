// Shroom World's natural path edge (feedback 116b1cba: "the edges of the maze are too box"): the outline of the
// walkable tiles as smooth closed loops, corners rounded and the line gently wobbling, instead of 32-unit squares. Only the
// picture: the server still tests the player's centre against the square tile (escape.py `tile`), so the outline stays
// within MAX_OVER / MAX_SHAVE of the squares. Both are small on purpose, and the first is the smaller one: ground drawn over the
// void kills whoever trusts it, while void drawn over ground only wastes a sliver (and is under the player's body
// radius, 9, so someone standing in the very corner still stands on the path). Pure and deterministic; built once a level.

/** Most units the drawn path reaches over the deadly void (at inner corners). */
export const MAX_OVER = 3;
/** Most units of walkable ground left undrawn (at the tip of an outer corner). */
export const MAX_SHAVE = 8;

/** Corner radius (outer corners of the path and inner ones alike; less where the next corner is one tile away), varied
 *  by up to VARY so no two are quite alike. */
const RADIUS = 18, VARY = 3;
/** How far inside the squares the line runs, and its wobble either way: along straight edges, and at the middle of
 *  outer and inner corners (rounding an inner corner would pave the void, so the line keeps further in there). */
const EDGE = [2, 3], OUTER = [0.2, 0.3], INNER = [4.9, 0.2];
/** Units between points along the line. */
const STEP = 4;

/** A closed loop of points [x0, y0, x1, y1, ...]; ground is on its right (fill with "evenodd" or "nonzero"). */
export type Loop = number[];
type Rect = readonly [number, number, number, number];
type PathLike = { moveTo(x: number, y: number): void; lineTo(x: number, y: number): void; closePath(): void };

/** 0..1, the same for the same integers. */
function hash(a: number, b: number): number {
  let h = Math.imul(a, 0x27d4eb2d) ^ Math.imul(b, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h ^= h >>> 12;
  return (h >>> 0) / 4294967296;
}
/** Smooth value noise, -1..1, on a lattice of `size` units. */
function noise(x: number, y: number, size: number): number {
  const gx = Math.floor(x / size), gy = Math.floor(y / size), s = (t: number) => t * t * (3 - 2 * t);
  const u = s(x / size - gx), v = s(y / size - gy);
  const top = hash(gx, gy) * (1 - u) + hash(gx + 1, gy) * u, low = hash(gx, gy + 1) * (1 - u) + hash(gx + 1, gy + 1) * u;
  return (top * (1 - v) + low * v) * 2 - 1;
}
const wobble = (x: number, y: number) => 0.75 * noise(x, y, 38) + 0.25 * noise(x + 500, y + 900, 15);

const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1]; // east, south, west, north: +1 turns right (towards the ground)

/** The smooth outline of every open (not '#') region of `rows`, `T` units a tile, holes included. Tiles that only
 *  touch at a corner stay apart (you cannot stand between them); a tile at the map's edge ends just inside it. */
export function pathOutline(rows: string[], T: number): Loop[] {
  const H = rows.length, W = rows[0]?.length ?? 0, V = W + 1;
  const open = (c: number, r: number) => (rows[r]?.[c] ?? "#") !== "#";
  const out = new Uint8Array(V * (H + 1)); // per grid point: the directions an edge leaves it (bit d)
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
    if (!open(c, r)) continue;
    if (!open(c, r - 1)) out[r * V + c] |= 1;
    if (!open(c + 1, r)) out[r * V + c + 1] |= 2;
    if (!open(c, r + 1)) out[(r + 1) * V + c + 1] |= 4;
    if (!open(c - 1, r)) out[(r + 1) * V + c] |= 8;
  }
  const loops: Loop[] = [];
  for (let start = 0; start < out.length; start++) while (out[start]) {
    // walk one loop along the squares, keeping its corners: [x, y (grid), direction in, direction out]
    const corners: [number, number, number, number][] = [];
    const first = 31 - Math.clz32(out[start]);
    let p = start, d = first;
    do {
      out[p] &= ~(1 << d);
      p += DX[d] + DY[d] * V;
      const here = out[p] | (p === start ? 1 << first : 0), right = (d + 1) % 4;
      const n = here & (1 << right) ? right : here & (1 << d) ? d : (d + 3) % 4; // hug the ground: right, on, left
      if (n !== d) corners.push([p % V, Math.floor(p / V), d, n]);
      d = n;
    } while (p !== start || d !== first);
    loops.push(smooth(corners, T, W * T, H * T));
  }
  return loops;
}

function smooth(corners: [number, number, number, number][], T: number, W: number, H: number): Loop {
  const pts: Loop = [], n = corners.length, border = 2;
  const put = (x: number, y: number, nx: number, ny: number, inset: number, amp: number) => { // (nx, ny): towards the ground
    const o = inset + amp * wobble(x, y);
    pts.push(Math.min(W - border, Math.max(border, x + nx * o)), Math.min(H - border, Math.max(border, y + ny * o)));
  };
  const lens = corners.map(([x, y], k) => { const q = corners[(k + 1) % n]; return Math.abs(q[0] - x + q[1] - y) * T; }); // to the next corner
  const radii = corners.map(([x, y], k) => Math.min(RADIUS - VARY * hash(x, y), lens[k] / 2, lens[(k + n - 1) % n] / 2));
  for (let k = 0; k < n; k++) {
    const [gx, gy, di, dn] = corners[k], x = gx * T, y = gy * T, R = radii[k], outer = dn === (di + 1) % 4;
    const ix = DX[di], iy = DY[di], ax = -iy, ay = ix, ox = DX[dn], oy = DY[dn], bx = -oy, by = ox; // ground-side normals before (a), after (b)
    const s = outer ? 1 : -1, cx = x - ix * R + ax * R * s, cy = y - iy * R + ay * R * s, mid = outer ? OUTER : INNER;
    const arc = Math.ceil((R * Math.PI) / 2 / STEP);
    for (let i = 0; i <= arc; i++) {
      const a = (i / arc) * Math.PI / 2, nx = ax * Math.cos(a) + bx * Math.sin(a), ny = ay * Math.cos(a) + by * Math.sin(a);
      const m = Math.sin(2 * a); // 0 where the arc meets the straight edge, 1 at the corner
      put(cx - nx * R * s, cy - ny * R * s, nx, ny, EDGE[0] + (mid[0] - EDGE[0]) * m, EDGE[1] + (mid[1] - EDGE[1]) * m);
    }
    const len = lens[k] - R - radii[(k + 1) % n], m = Math.round(len / STEP);
    for (let i = 1; i < m; i++) put(x + ox * (R + (len * i) / m), y + oy * (R + (len * i) / m), bx, by, EDGE[0], EDGE[1]);
  }
  return pts;
}

/** Adds the loops to a path (a Path2D or a canvas context). */
export function addLoops<P extends PathLike>(path: P, loops: readonly Loop[]): P {
  for (const l of loops) {
    path.moveTo(l[0], l[1]);
    for (let i = 2; i < l.length; i += 2) path.lineTo(l[i], l[i + 1]);
    path.closePath();
  }
  return path;
}

/** The part of the loops inside `rect`, for filling or clipping there (it runs along the rect's sides where it is cut):
 *  a frame that shows a corner of a big map doesn't pay for the rest of it. */
export function cutLoops(loops: readonly Loop[], rect: Rect): Loop[] {
  const res: Loop[] = [];
  for (const loop of loops) {
    let pts = loop;
    for (let side = 0; side < 4 && pts.length; side++) { // Sutherland-Hodgman, one side of the rect at a time
      const axis = side % 2, sign = side < 2 ? 1 : -1, at = rect[side], next: number[] = [];
      let px = pts[pts.length - 2], py = pts[pts.length - 1], pd = ((axis ? py : px) - at) * sign;
      for (let i = 0; i < pts.length; i += 2) {
        const x = pts[i], y = pts[i + 1], d = ((axis ? y : x) - at) * sign;
        if (d >= 0 !== pd >= 0) { const t = pd / (pd - d); next.push(px + (x - px) * t, py + (y - py) * t); }
        if (d >= 0) next.push(x, y);
        px = x; py = y; pd = d;
      }
      pts = next;
    }
    if (pts.length >= 6) res.push(pts);
  }
  return res;
}
