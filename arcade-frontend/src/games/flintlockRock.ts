// Flintlock Flags Quarry rock pieces (level art plan 2026-12-11 step 5; brief docs/art/flintlock-flags.md "Arena look"
// Quarry and "Level art pass"; tech L1/L2/L6, C1/C2). Built here as plain mesh data in the arena's `quarry_wall` set,
// with no download (the Quarry's L4 budget stays for the textures):
// - rock blocks on wall tiles: WALL_DRAW tall with a broken top (lower by 2..16, a shoulder on open edges), sides pulled
//   in 0..BLOCK_INSET (never out over a walkable tile). Heights and pulls come from world positions, so neighbouring
//   blocks meet with no gap and their shared sides are never drawn. Merged into one mesh (one draw call).
// - rock steps on ramp tiles: STEP_N rough treads climbing toward the upper level (stairY's line: within half a step).
// - rock lips on cliff edges of level 1+ tops: ≤ LIP_H tall, LIP_DEPTH thick, flush with the edge inside its tile (C2).
// - scatter: small broken rocks on the tops of wall tiles that border a walkable tile (never on a walkable tile), one
//   InstancedMesh, ≤ SCATTER_MAX instances.
// DOM-free and three-free: tested in flintlockRock.test.ts.
import { ARENA_TEXTURES, type TexSet } from "./flintlockArenaTextures";
import { WALL_DRAW, faceEdge, faceFrame, faceUv, floorUv, hash3, type Face, type Layout, type MeshData, type Stair } from "./flintlockArena";

export const BLOCK_SEG = 4; // top lattice cells (and side columns) per tile edge
export const BLOCK_DROP: [number, number] = [2, 16]; // broken top: this far below WALL_DRAW
export const BLOCK_SHOULDER = 6; // extra drop where the top meets an open edge (a worn shoulder)
export const BLOCK_INSET = 5; // side vertices pulled in by 0..5
export const BLOCK_ROW_H = 40; // world units per side row
export const STEP_N = 4;
export const STEP_COLS = 3;
export const STEP_JITTER = 1.5; // tread vertices ± this
export const LIP_H = 12;
export const LIP_MIN = 6;
export const LIP_DEPTH = 5;
export const LIP_SEG = 4;
export const SCATTER_MAX = 300;
export const SCATTER_SIZE: [number, number] = [3, 7]; // rock radius (world units)
export const SCATTER_INSET = 10; // rock centres this far inside their wall tile (≥ the largest radius)
/** Per-piece triangle caps (tech L2). */
export const ROCK_CAPS = { block: 200, steps: 200, lip: 100, scatter: 60 } as const;

type P3 = [number, number, number];
const mesh = (): MeshData => ({ pos: [], uv: [], nrm: [], idx: [] });
const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: P3, b: P3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a: P3): P3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Up-facing facets (normal.y > UP_Y) all take the one top-down projection, so the texture runs across a whole top
 *  (step 5 review: per-facet projections read as voxels). */
export const UP_Y = 0.5;

/** Appends a flat-shaded quad facing the side of `hint` (its real normal from the corners). An up-facing quad's
 *  UVs are replaced by the top-down projection at `repeat`. */
function quad(m: MeshData, c: P3[], uv: [number, number][], hint: P3, repeat: number) {
  let n = norm(cross(sub(c[1], c[0]), sub(c[2], c[0])));
  const flip = dot(n, hint) < 0;
  if (flip) n = [-n[0], -n[1], -n[2]];
  const i0 = m.pos.length / 3;
  if (n[1] > UP_Y) uv = c.map(([x, , z]) => floorUv(x, z, 0, repeat));
  for (let k = 0; k < 4; k++) { m.pos.push(...c[k]); m.uv.push(...uv[k]); m.nrm.push(...n); }
  if (!flip) m.idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
  else m.idx.push(i0, i0 + 2, i0 + 1, i0, i0 + 3, i0 + 2);
}

const sideUv = (n: P3, set: TexSet) => (p: P3) => faceUv(p, faceFrame(n[0], n[2]).right, 0, set);

// ------------------------------------------------------------------ blocks
export function isWallTile(L: Layout, cx: number, cy: number): boolean {
  const hs = L.heights;
  return cx >= 0 && cy >= 0 && cx < hs.cols && cy < hs.rows && hs.levelAt(cx, cy) === null;
}

/** Height of the block top at lattice point (i, j) (world x = i T / BLOCK_SEG): from the world position only. */
export function blockTopAt(L: Layout, i: number, j: number): number {
  const T = L.heights.tile, x = (i * T) / BLOCK_SEG, z = (j * T) / BLOCK_SEG;
  const cxs = i % BLOCK_SEG ? [Math.floor(i / BLOCK_SEG)] : [i / BLOCK_SEG - 1, i / BLOCK_SEG];
  const cys = j % BLOCK_SEG ? [Math.floor(j / BLOCK_SEG)] : [j / BLOCK_SEG - 1, j / BLOCK_SEG];
  const open = cxs.some((cx) => cys.some((cy) => !isWallTile(L, cx, cy)));
  return WALL_DRAW - (BLOCK_DROP[0] + (BLOCK_DROP[1] - BLOCK_DROP[0]) * hash3(x, 7.7, z)) - (open ? BLOCK_SHOULDER : 0);
}

/** The floor height next to a block side: the open neighbour's level (a ramp: its foot), outside the map 0. */
function footOf(L: Layout, cx: number, cy: number): number {
  const lv = isIn(L, cx, cy) ? L.heights.levelAt(cx, cy) : null;
  return lv === null ? 0 : Math.floor(lv) * L.heights.lh;
}
const isIn = (L: Layout, cx: number, cy: number) => cx >= 0 && cy >= 0 && cx < L.heights.cols && cy < L.heights.rows;

const DIRS: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/** One wall tile's rock block (top + the sides that face an open tile), appended to m. */
export function blockMesh(m: MeshData, L: Layout, cx: number, cy: number, set: TexSet) {
  const T = L.heights.tile, S = BLOCK_SEG, d = T / S, i0 = cx * S, j0 = cy * S;
  // the broken top: one shared vertex grid with smooth normals from the world heightfield (central differences, so
  // neighbouring blocks match at their seam); hard edges only where the top meets a side (the sides' own vertices)
  const v0 = m.pos.length / 3;
  for (let b = 0; b <= S; b++) for (let a = 0; a <= S; a++) {
    const i = i0 + a, j = j0 + b, x = i * d, z = j * d;
    const gx = (blockTopAt(L, i + 1, j) - blockTopAt(L, i - 1, j)) / (2 * d), gz = (blockTopAt(L, i, j + 1) - blockTopAt(L, i, j - 1)) / (2 * d);
    m.pos.push(x, blockTopAt(L, i, j), z);
    m.nrm.push(...norm([-gx, 1, -gz]));
    m.uv.push(...floorUv(x, z, 0, set.repeat));
  }
  const vi = (a: number, b: number) => v0 + b * (S + 1) + a;
  for (let b = 0; b < S; b++) for (let a = 0; a < S; a++) {
    m.idx.push(vi(a, b), vi(a, b + 1), vi(a + 1, b + 1), vi(a, b), vi(a + 1, b + 1), vi(a + 1, b));
  }
  for (const [dx, dy] of DIRS) {
    if (isWallTile(L, cx + dx, cy + dy)) continue; // shared with the next block: never seen
    const n: P3 = [dx, 0, dy], foot = footOf(L, cx + dx, cy + dy);
    const [[ax, az], [bx, bz]] = faceEdge({ cx, cy, dx, dy } as Face, T);
    const li = (k: number): [number, number] => { // lattice index of edge point k
      const x = ax + ((bx - ax) * k) / S, z = az + ((bz - az) * k) / S;
      return [Math.round(x / d), Math.round(z / d)];
    };
    const tops = Array.from({ length: S + 1 }, (_, k) => blockTopAt(L, ...li(k)));
    const rows = Math.max(1, Math.round((Math.min(...tops) - foot) / BLOCK_ROW_H));
    const flat = (k: number, r: number): P3 => {
      const [i, j] = li(k);
      return [i * d, foot + ((tops[k] - foot) * r) / rows, j * d];
    };
    const at = (k: number, r: number): P3 => {
      const p = flat(k, r);
      const inner = k > 0 && k < S && r > 0 && r < rows;
      const pull = inner ? BLOCK_INSET * hash3(p[0], p[1], p[2]) : 0;
      return [p[0] - n[0] * pull, p[1], p[2] - n[2] * pull];
    };
    for (let k = 0; k < S; k++) for (let r = 0; r < rows; r++) {
      const kr: [number, number][] = [[k, r], [k + 1, r], [k + 1, r + 1], [k, r + 1]];
      quad(m, kr.map(([a, b]) => at(a, b)), kr.map(([a, b]) => sideUv(n, set)(flat(a, b))), n, set.repeat);
    }
  }
}

// ------------------------------------------------------------------ steps
/** A point on a stair tile: u from the downhill edge (0) to the uphill edge (1), w across (0..1). */
export function stairPoint(s: Stair, T: number, u: number, w: number): [number, number] {
  const ax = -s.dy, az = s.dx; // across
  return [(s.cx + 0.5 + (u - 0.5) * s.dx + (w - 0.5) * ax) * T, (s.cy + 0.5 + (u - 0.5) * s.dy + (w - 0.5) * az) * T];
}

/** Tread k's height (before jitter): the middle of its run on stairY's line, so a Gunner is within half a step. */
export function treadY(s: Stair, lh: number, k: number): number {
  return (s.foot + ((k + 0.5) / STEP_N) * (s.top - s.foot)) * lh;
}

export function stepsMesh(m: MeshData, L: Layout, s: Stair, set: TexSet) {
  const T = L.heights.tile, lh = L.heights.lh, foot = s.foot * lh;
  const up: P3 = [s.dx, 0, s.dy], across: P3 = [-s.dy, 0, s.dx];
  const tv = (k: number, u: number, w: number): P3 => {
    const [x, z] = stairPoint(s, T, u, w);
    if (k < 0) return [x, foot, z];
    return [x, treadY(s, lh, k) + STEP_JITTER * (2 * hash3(x, k + 3.1, z) - 1), z];
  };
  const fl = (u: number, w: number): P3 => { const [x, z] = stairPoint(s, T, u, w); return [x, foot, z]; };
  for (let k = 0; k < STEP_N; k++) {
    const u0 = k / STEP_N, u1 = (k + 1) / STEP_N;
    for (let c = 0; c < STEP_COLS; c++) {
      const w0 = c / STEP_COLS, w1 = (c + 1) / STEP_COLS;
      const tread = [tv(k, u0, w0), tv(k, u1, w0), tv(k, u1, w1), tv(k, u0, w1)];
      quad(m, tread, tread.map(([x, , z]) => floorUv(x, z, 0, set.repeat)), [0, 1, 0], set.repeat);
      const riser = [tv(k - 1, u0, w0), tv(k - 1, u0, w1), tv(k, u0, w1), tv(k, u0, w0)];
      const back: P3 = [-up[0], 0, -up[2]];
      quad(m, riser, riser.map(sideUv(back, set)), back, set.repeat);
    }
    for (const w of [0, 1]) { // the flight's two sides, down to the foot
      const out: P3 = w ? across : [-across[0], 0, -across[2]];
      const side = [fl(u0, w), fl(u1, w), tv(k, u1, w), tv(k, u0, w)];
      quad(m, side, side.map(sideUv(out, set)), out, set.repeat);
    }
  }
}

// ------------------------------------------------------------------ lips
export function lipMesh(m: MeshData, L: Layout, f: Face, set: TexSet) {
  const T = L.heights.tile, n: P3 = [f.dx, 0, f.dy];
  const [[ax, az], [bx, bz]] = faceEdge(f, T);
  const h = (x: number, z: number) => f.top + LIP_MIN + (LIP_H - LIP_MIN) * hash3(x, f.top + 1.3, z);
  const pt = (k: number, inward: number, y: (x: number, z: number) => number): P3 => {
    const x = ax + ((bx - ax) * k) / LIP_SEG - n[0] * inward, z = az + ((bz - az) * k) / LIP_SEG - n[2] * inward;
    return [x, y(x, z), z];
  };
  const base = () => f.top;
  const outerTop = (k: number) => { const p = pt(k, 0, base); return pt(k, 0, () => h(p[0], p[2])); };
  const innerTop = (k: number) => { const p = pt(k, 0, base); return pt(k, LIP_DEPTH, () => h(p[0], p[2]) - 1.5); };
  const along: P3 = norm([bx - ax, 0, bz - az]), inn: P3 = [-n[0], 0, -n[2]];
  for (let k = 0; k < LIP_SEG; k++) {
    const outer = [pt(k, 0, base), pt(k + 1, 0, base), outerTop(k + 1), outerTop(k)];
    quad(m, outer, outer.map(sideUv(n, set)), n, set.repeat);
    const inner = [pt(k, LIP_DEPTH, base), pt(k + 1, LIP_DEPTH, base), innerTop(k + 1), innerTop(k)];
    quad(m, inner, inner.map(sideUv(inn, set)), inn, set.repeat);
    const top = [outerTop(k), outerTop(k + 1), innerTop(k + 1), innerTop(k)];
    quad(m, top, top.map(([x, , z]) => floorUv(x, z, 0, set.repeat)), [0, 1, 0], set.repeat);
  }
  for (const [k, dir] of [[0, -1], [LIP_SEG, 1]] as const) {
    const o: P3 = [along[0] * dir, 0, along[2] * dir];
    const cap = [pt(k, 0, base), pt(k, LIP_DEPTH, base), innerTop(k), outerTop(k)];
    quad(m, cap, cap.map(sideUv(o, set)), o, set.repeat);
  }
}

// ------------------------------------------------------------------ scatter
/** One small broken rock (radius 1, a jittered, flattened octahedron split once: 32 flat triangles), local UVs. */
export function scatterRock(): MeshData {
  const m = mesh();
  const v: P3[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  const faces: [number, number, number][] = [[0, 2, 4], [4, 2, 1], [1, 2, 5], [5, 2, 0], [4, 3, 0], [1, 3, 4], [5, 3, 1], [0, 3, 5]];
  const mid = new Map<string, number>();
  const midOf = (a: number, b: number) => {
    const key = a < b ? `${a},${b}` : `${b},${a}`;
    let i = mid.get(key);
    if (i === undefined) { i = v.length; v.push(norm([(v[a][0] + v[b][0]) / 2, (v[a][1] + v[b][1]) / 2, (v[a][2] + v[b][2]) / 2])); mid.set(key, i); }
    return i;
  };
  const tri: [number, number, number][] = [];
  for (const [a, b, c] of faces) {
    const ab = midOf(a, b), bc = midOf(b, c), ca = midOf(c, a);
    tri.push([a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]);
  }
  // break it: each vertex in or out by up to 30%, the bottom flattened so it sits
  const P = v.map((p, i): P3 => { const r = 0.75 + 0.55 * hash3(i * 3.1, 1.7, i * 0.37); return [p[0] * r, Math.max(-0.35, p[1] * r * 0.8), p[2] * r]; });
  for (const [a, b, c] of tri) {
    const pa = P[a], pb = P[b], pc = P[c], n = norm(cross(sub(pb, pa), sub(pc, pa)));
    const i0 = m.pos.length / 3;
    // up-facing facets: the one top-down projection (local x, z); the flanks lean theirs with height
    const up = n[1] > UP_Y;
    for (const p of [pa, pb, pc]) { m.pos.push(...p); m.nrm.push(...n); m.uv.push(p[0] * 0.08 + (up ? 0 : p[1] * 0.05), p[2] * 0.08 - (up ? 0 : p[1] * 0.05)); }
    m.idx.push(i0, i0 + 1, i0 + 2);
  }
  return m;
}

/** A scatter rock: position (its base sunk into the block top), turn, and size per axis. */
export type ScatterAt = { x: number; y: number; z: number; rotY: number; sx: number; sy: number; sz: number };

/** The block top's height under (x, z), bilinear in its lattice cell (x, z on a wall tile). */
export function blockTopUnder(L: Layout, x: number, z: number): number {
  const d = L.heights.tile / BLOCK_SEG, fi = x / d, fj = z / d, i = Math.floor(fi), j = Math.floor(fj), a = fi - i, b = fj - j;
  return (1 - a) * (1 - b) * blockTopAt(L, i, j) + a * (1 - b) * blockTopAt(L, i + 1, j) + (1 - a) * b * blockTopAt(L, i, j + 1) + a * b * blockTopAt(L, i + 1, j + 1);
}

/** Wall tiles with a walkable tile beside them (the "unwalkable edges"): 1-2 rocks each on the block top, ≤ SCATTER_MAX. */
export function scatterPlacements(L: Layout): ScatterAt[] {
  const T = L.heights.tile, out: ScatterAt[] = [];
  for (const [cx, cy] of L.walls) {
    if (!DIRS.some(([dx, dy]) => isIn(L, cx + dx, cy + dy) && !isWallTile(L, cx + dx, cy + dy))) continue;
    const n = hash3(cx, 2.2, cy) > 0.45 ? 2 : 1;
    for (let k = 0; k < n && out.length < SCATTER_MAX; k++) {
      const h = (s: number) => hash3(cx * 1.3 + k * 5.1, s, cy * 0.7 + k);
      const x = cx * T + SCATTER_INSET + h(1) * (T - 2 * SCATTER_INSET), z = cy * T + SCATTER_INSET + h(2) * (T - 2 * SCATTER_INSET);
      const r = SCATTER_SIZE[0] + (SCATTER_SIZE[1] - SCATTER_SIZE[0]) * h(3);
      const sx = r * (0.8 + 0.4 * h(4)), sz = r * (0.8 + 0.4 * h(5)), sy = r * (0.6 + 0.3 * h(6));
      out.push({ x, y: blockTopUnder(L, x, z) - 0.15 * sy, z, rotY: h(7) * Math.PI * 2, sx, sy, sz });
    }
  }
  return out;
}

// ------------------------------------------------------------------ all of it
export type RockDraw = { blocks: MeshData; steps: MeshData; lips: MeshData; scatter: { mesh: MeshData; at: ScatterAt[] } };

/** The Quarry's rock pieces (empty for kit arenas), in the arena's rock set (sets[1], quarry_wall). */
export function rockMeshes(L: Layout): RockDraw {
  const R: RockDraw = { blocks: mesh(), steps: mesh(), lips: mesh(), scatter: { mesh: mesh(), at: [] } };
  if (L.kit) return R;
  const set = ARENA_TEXTURES[L.arena].sets[1];
  for (const [cx, cy] of L.walls) blockMesh(R.blocks, L, cx, cy, set);
  for (const s of L.stairs) stepsMesh(R.steps, L, s, set);
  for (const f of L.rails) lipMesh(R.lips, L, f, set);
  R.scatter = { mesh: scatterRock(), at: scatterPlacements(L) };
  return R;
}
