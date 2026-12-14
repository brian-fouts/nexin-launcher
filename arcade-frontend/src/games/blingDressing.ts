// Bling My Grunt's ground dressing, DOM-free (art brief docs/art/bling-my-grunt.md, plan 2026-12-11 step 6; tech
// B11/B13). Stones, tufts, weeds, flowers, scars, straw, scuffs, ruts and debris are frames of one atlas
// (public/art-textures/bling/ground-dressing.webp + .json: top-down renders of Poly Haven CC0 models lit by the
// building bake sun, and ambientCG CC0 decals). Placement comes from a world-space hash on DRESS_CELL cells, never per
// tile: every tile and every LOD draw the same stamps, and a stamp that crosses a tile edge is drawn in each tile it
// touches (no cut stamps). A coarse mask keeps stamps off roads, gate aprons, walls, the Garage and the map rim.
import { noise2, roadCentre, ROAD_HW, type RoadPoly } from "./blingMap";

export const DRESS_CELL = 128; // world units: one hash cell (a few candidate stamps each)
export const MASK_CELL = 16; // world units per mask cell
export const TILE_STAMPS_MAX = 250; // B11: stamps one tile bake may draw (tested on the biggest map)
export const DRESS_MIN_LOD = 0.5; // px per unit: below (the overview, the minimap) no dressing
export const MIN_STAMP_PX = 3; // a stamp smaller than this at the tile's LOD is skipped
export const GATE_W = 170, APRON_SIDE = 40, APRON_OUT = 220, APRON_IN = 120;
export const ROAD_PAD = 24, WALL_PAD = 20, EDGE_RIM = 40, GARAGE_W = 450, GARAGE_H = 500, GARAGE_PAD = 30;
export const LANE_W = GATE_W + 2 * APRON_SIDE; // the yard's lanes, gate to Garage, kept clear
export const ROAD_MAX_HW = ROAD_HW + 7 + 4.5 + 2.5; // blingMap.roadHalfWidth's largest value
export const FORK_GAP = 60; // grass returns between two routes out of one gate only where the gap is this wide
export const FORK_REACH = 600; // world units out of the gate a fork apron may run

// mask values, ordered: rect()/disc() keep the larger
export const GRASS = 0, YARD = 1, CLEAR = 2, BLOCK = 3;

export interface DressStatic { size: number; plots: number[][]; walls: number[][]; roads?: number[][] }
/** An atlas frame: [x, y, w, h (atlas px), units per px, left, top (units from the stamp's centre at scale 1)]. */
export type Frame = [number, number, number, number, number, number, number];
export interface Atlas { w: number; h: number; frames: Record<string, Frame> }
/** One stamp: frame `f` centred at (x, y), scaled `s`, turned `rot` radians (decals only: lit renders never turn). */
export interface Stamp { f: string; x: number; y: number; s: number; rot: number }

/** A uint hash of integers -> [0, 1). Same on every tile, LOD and machine. */
export function hashCell(i: number, j: number, k: number): number {
  let h = Math.imul(i | 0, 0x27d4eb2d) ^ Math.imul(j | 0, 0x165667b1) ^ Math.imul(k | 0, 0x9e3779b1);
  h ^= h >>> 15; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Macro variation in [-1, 1] at 800-3000 units: > 0 drier (yellow-ochre grass, more bare earth), < 0 lusher. */
export const macro = (x: number, y: number) => 0.7 * noise2(x / 1500 + 3.1, y / 1500 - 7.7) + 0.3 * noise2(x / 650 - 11, y / 650 + 5);

/** Gates of a plot [x, y, w, h]: centre and outward normal, one mid-side each. */
export function plotGates([x, y, w, h]: number[]): [number, number, number, number][] {
  return [[x + w / 2, y, 0, -1], [x + w, y + h / 2, 1, 0], [x + w / 2, y + h, 0, 1], [x, y + h / 2, -1, 0]];
}

/** Where dressing may go, MASK_CELL units a cell: GRASS, YARD (sparser), CLEAR (Garage, lanes) or BLOCK. */
export class DressMask {
  readonly n: number;
  readonly data: Uint8Array;
  plots: number[][] = []; // the base plots (yard decals turn with their yard's sides)
  constructor(readonly size: number) {
    this.n = Math.ceil(size / MASK_CELL);
    this.data = new Uint8Array(this.n * this.n);
  }
  at(x: number, y: number): number {
    const i = Math.floor(x / MASK_CELL), j = Math.floor(y / MASK_CELL);
    return i < 0 || j < 0 || i >= this.n || j >= this.n ? BLOCK : this.data[j * this.n + i];
  }
  /** Every cell the world rect [x0, x1) x [y0, y1) touches becomes at least `v`. */
  rect(x0: number, y0: number, x1: number, y1: number, v: number) {
    const n = this.n, i0 = Math.max(0, Math.floor(x0 / MASK_CELL)), i1 = Math.min(n - 1, Math.floor(x1 / MASK_CELL));
    const j0 = Math.max(0, Math.floor(y0 / MASK_CELL)), j1 = Math.min(n - 1, Math.floor(y1 / MASK_CELL));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (this.data[j * n + i] < v) this.data[j * n + i] = v;
  }
  /** Every cell within `r` of (x, y) (cell centres, plus half a cell) becomes BLOCK. */
  block(x: number, y: number, r: number) {
    const n = this.n, C = MASK_CELL, rr = r + C * 0.71;
    const j0 = Math.max(0, Math.floor((y - rr) / C)), j1 = Math.min(n - 1, Math.floor((y + rr) / C));
    for (let j = j0; j <= j1; j++) {
      const dy = (j + 0.5) * C - y, half = rr * rr - dy * dy;
      if (half < 0) continue;
      const dx = Math.sqrt(half), i0 = Math.max(0, Math.floor((x - dx) / C)), i1 = Math.min(n - 1, Math.floor((x + dx) / C));
      if (i1 >= i0) this.data.fill(BLOCK, j * n + i0, j * n + i1 + 1);
    }
  }
}

/** The mask for a map (built once per static: a few ms on the biggest map). */
export function buildMask(st: DressStatic): DressMask {
  const m = new DressMask(st.size), S = st.size;
  m.plots = st.plots;
  for (const p of st.plots) {
    const [x, y, w, h] = p, cx = x + w / 2, cy = y + h / 2;
    m.rect(x, y, x + w, y + h, YARD);
    m.rect(cx - GARAGE_W / 2 - GARAGE_PAD, cy - GARAGE_H / 2 - GARAGE_PAD, cx + GARAGE_W / 2 + GARAGE_PAD, cy + GARAGE_H / 2 + GARAGE_PAD, CLEAR);
    m.rect(cx - LANE_W / 2, y, cx + LANE_W / 2, y + h, CLEAR); // between the gates: where grunts crowd
    m.rect(x, cy - LANE_W / 2, x + w, cy + LANE_W / 2, CLEAR);
    m.rect(cx - GARAGE_W / 2, cy - GARAGE_H / 2, cx + GARAGE_W / 2, cy + GARAGE_H / 2, BLOCK); // under the Garage
    for (const [gx, gy, nx, ny] of plotGates(p)) { // each gate's apron, 220 out and 120 in
      const a0 = -LANE_W / 2, a1 = LANE_W / 2, d0 = -APRON_IN, d1 = APRON_OUT;
      const xs = [gx + nx * d0 + ny * a0, gx + nx * d1 + ny * a1], ys = [gy + ny * d0 + nx * a0, gy + ny * d1 + nx * a1];
      m.rect(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), BLOCK);
    }
  }
  for (const [x, y, w, h] of st.walls) m.rect(x - WALL_PAD, y - WALL_PAD, x + w + WALL_PAD, y + h + WALL_PAD, BLOCK);
  m.rect(0, 0, S, EDGE_RIM, BLOCK); m.rect(0, S - EDGE_RIM, S, S, BLOCK);
  m.rect(0, 0, EDGE_RIM, S, BLOCK); m.rect(S - EDGE_RIM, 0, S, S, BLOCK);
  for (const r of st.roads ?? []) { // the worn paths + 24 (their widest edge), every 8 units
    const c = roadCentre(r);
    for (let k = 0; k < c.length; k += 2) m.block(c[k][0], c[k][1], ROAD_MAX_HW + ROAD_PAD);
    if (c.length) m.block(c[c.length - 1][0], c[c.length - 1][1], ROAD_MAX_HW + ROAD_PAD);
  }
  return m;
}

/** Drawn half-diagonal of a stamp in world units (its query radius, rotation included). */
export function stampRadius(a: Atlas, st: Stamp): number {
  const f = a.frames[st.f];
  return f ? 0.5 * Math.hypot(f[2], f[3]) * f[4] * st.s : 0;
}

/** Flat yard decals (scuffs, straw, ruts) may also lie on the trodden CLEAR ground round the Garage and in the
 *  lanes, where grunts crowd: they are texture, never obstacles (art review 2026-12-14, fix 3). */
export const YARD_FLAT = 4;
const inReg = (v: number, reg: number) => v === reg || (reg === YARD_FLAT && (v === YARD || v === CLEAR));

/** True if the disc (x, y, r) lies in region `reg` everywhere the mask is sampled (centre, 8 round it). */
function fits(m: DressMask, x: number, y: number, r: number, reg: number): boolean {
  if (!inReg(m.at(x, y), reg)) return false;
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4;
    if (!inReg(m.at(x + Math.cos(a) * r, y + Math.sin(a) * r), reg)) return false;
  }
  if (r > MASK_CELL * 2) for (let k = 0; k < 8; k++) { // and a ring halfway in, for the bigger decals
    const a = ((k + 0.5) * Math.PI) / 4;
    if (!inReg(m.at(x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.55), reg)) return false;
  }
  return true;
}

// what may lie where: frames by kind (atlas names), how often per cell, scale or world size
const G_CLUSTERS = ["cl0", "cl1", "cl2", "cs0", "cs1"], Y_CLUSTERS = ["cl3", "cl4", "cl5", "cs0", "cs1"];
const TUFTS = ["tu0", "tu1", "tu2", "tu3", "tu4", "tu5", "we0", "we1", "we2"], FLOWERS = ["fl0", "fl1", "fl2", "fl3"];
const SCARS = ["sc0", "sc1", "sc2"], STRAW = ["st2", "st3"], SCUFFS = ["sf2", "sf3", "sf4"];
const RUTS = ["ra0", "ra1"];
const DEBRIS = ["pl0", "pl1", "pl2", "pl3", "pl0", "de0", "de1", "de2"]; // weathered planks, a few dry sticks
const pick = (list: string[], u: number) => list[Math.min(list.length - 1, Math.floor(u * list.length))];

/** The stamps of hash cell (i, j), in a fixed order (pure: the same for every tile and LOD). */
export function cellStamps(m: DressMask, a: Atlas, i: number, j: number): Stamp[] {
  const C = DRESS_CELL, r = (k: number) => hashCell(i, j, k), out: Stamp[] = [];
  const add = (f: string, x: number, y: number, s: number, rot: number, reg: number) => {
    if (!a.frames[f]) return;
    const st = { f, x, y, s, rot };
    if (fits(m, x, y, stampRadius(a, st) * 0.8, reg)) out.push(st);
  };
  const at = (k: number): [number, number] => [(i + r(k)) * C, (j + r(k + 1)) * C];
  const width = (f: string, units: number) => { const fr = a.frames[f]; return fr ? units / (fr[2] * fr[4]) : 1; };
  const [px, py] = at(1), reg = m.at(px, py);
  if (reg === GRASS) {
    const dry = macro(px, py);
    if (r(3) < 0.07) add(pick(G_CLUSTERS, r(4)), px, py, 0.85 + 0.3 * r(5), 0, GRASS); // a stone cluster
    if (r(6) < 0.05 + 0.1 * Math.max(0, dry)) { // bare-earth scars, more on the dry patches
      const [x, y] = at(7), f = pick(SCARS, r(9));
      add(f, x, y, width(f, 60 + 100 * r(10)), r(11) * 6.283, GRASS);
    }
    for (let q = 0; q < 2; q++) { // tufts and weeds, more in the lush hollows
      const b = 32 + 6 * q;
      if (r(b) < (q ? 0.3 : 0.55) - 0.2 * dry) { const [x, y] = at(b + 1); add(pick(TUFTS, r(b + 3)), x, y, 0.9 + 0.4 * r(b + 4), 0, GRASS); }
    }
    if (r(17) < 0.022) { // flowers: rare, in small uneven groups
      const [x, y] = at(18), n = 1 + Math.floor(r(20) * 3);
      for (let q = 0; q < n; q++) add(pick(FLOWERS, r(21 + q)), x + (r(24 + q) - 0.5) * 40, y + (r(27 + q) - 0.5) * 40, 0.85 + 0.3 * r(30 + q), 0, GRASS);
    }
  }
  // trampled yard earth: each piece tests its own spot (yard corners are smaller than a cell). Stones and debris only
  // in the corners (YARD); boot scuffs, straw and cart ruts also on the trodden ground round the Garage and in the
  // lanes (YARD_FLAT), never under the Garage, on a gate apron or a wall
  for (let q = 0; q < 2; q++) {
    const b = 40 + 8 * q;
    if (r(b) < 0.3) { const [x, y] = at(b + 1); add(pick(Y_CLUSTERS, r(b + 3)), x, y, 0.85 + 0.3 * r(b + 4), 0, YARD); }
  }
  for (let q = 0; q < 2; q++) { // boot scuffs, 60-120 across
    const b = 60 + 6 * q;
    if (r(b) < 0.8) { const [x, y] = at(b + 1), f = pick(SCUFFS, r(b + 3)); add(f, x, y, width(f, 60 + 60 * r(b + 4)), r(b + 5) * 6.283, YARD_FLAT); }
  }
  if (r(12) < 0.4) { const [x, y] = at(13), f = pick(STRAW, r(15)); add(f, x, y, width(f, 45 + 45 * r(16)), r(17) * 6.283, YARD_FLAT); }
  if (r(18) < 0.3) { const [x, y] = at(19); add(pick(DEBRIS, r(21)), x, y, 0.85 + 0.3 * r(22), 0, YARD); }
  // curving cart ruts (art review fix round 2): one or two per yard, each a quarter turn round a Garage corner, owned
  // by the hash cell its centre falls in (so every tile and LOD draws the same ones)
  for (const st of yardRuts(m.plots, a)) if (Math.floor(st.x / C) === i && Math.floor(st.y / C) === j) out.push(st);
  return out;
}

/** Rut frames: the turn's pivot from the frame's top-left, its radius and the track gauge (make_arcs.py), units. */
export const RUT_PIVOT = 196, RUT_R = 165, RUT_GAUGE = 44, RUT_LEAD = 28;

/** A yard's curving rut pairs: 1 or 2 of its 4 corners (from a hash of the plot), each a quarter turn on the middle line
 *  of the bands between walls and Garage, pivot inside the Garage's corner. `s` keeps the radius >= 155 units. */
export function yardRuts(plots: number[][], a: Atlas): Stamp[] {
  const out: Stamp[] = [];
  for (const [px, py, w, h] of plots) {
    const bx = (w - GARAGE_W) / 4, by = (h - GARAGE_H) / 4; // half band widths
    const u = (k: number) => hashCell(Math.round(px), Math.round(py), 900 + k);
    const n = u(0) < 0.5 ? 1 : 2, first = Math.floor(u(1) * 4);
    for (let q = 0; q < n; q++) {
      const corner = (first + 2 * q) % 4; // two ruts take opposite corners: never a frame round the Garage
      const sx = corner === 1 || corner === 2 ? 1 : -1, sy = corner >= 2 ? 1 : -1; // 0 NW, 1 NE, 2 SE, 3 SW
      const f = RUTS[Math.floor(u(2 + q) * RUTS.length)], fr = a.frames[f];
      if (!fr) continue;
      const s = 0.94 + 0.06 * u(4 + q);
      const xm = sx < 0 ? px + bx : px + w - bx, ym = sy < 0 ? py + by : py + h - by; // the band middle lines
      const pivX = xm - sx * RUT_R * s, pivY = ym - sy * RUT_R * s;
      const off = (RUT_PIVOT - fr[2] / 2) * fr[4] * s; // the frame centre from the pivot, toward the corner
      out.push({ f, x: pivX + sx * off, y: pivY + sy * off, s, rot: [0, 0.5, 1, 1.5][corner] * Math.PI });
    }
  }
  return out;
}

export const MAX_STAMP_R = 160; // no stamp reaches farther than this from its cell (ruts are the longest)

/** Every stamp that touches the world box [x0, y0, x1, y1] at `lod` px/unit, in a fixed order; none below
 *  DRESS_MIN_LOD (overview) and none under MIN_STAMP_PX. */
export function stampsIn(m: DressMask, a: Atlas, box: [number, number, number, number], lod: number): Stamp[] {
  if (lod < DRESS_MIN_LOD) return [];
  const C = DRESS_CELL, out: Stamp[] = [];
  const i0 = Math.floor((box[0] - MAX_STAMP_R) / C), i1 = Math.floor((box[2] + MAX_STAMP_R) / C);
  const j0 = Math.floor((box[1] - MAX_STAMP_R) / C), j1 = Math.floor((box[3] + MAX_STAMP_R) / C);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    for (const st of cellStamps(m, a, i, j)) {
      const r = stampRadius(a, st);
      if (2 * r * lod < MIN_STAMP_PX * 1.41) continue;
      if (st.x + r < box[0] || st.x - r > box[2] || st.y + r < box[1] || st.y - r > box[3]) continue;
      out.push(st);
    }
  }
  return out;
}

/** Resample a centre line (roadCentre) every `step` units up to `reach`: [[x, y], ...]. */
function along(c: number[][], step: number, reach: number): [number, number][] {
  const out: [number, number][] = [[c[0][0], c[0][1]]];
  let acc = 0, want = step;
  for (let k = 1; k < c.length && want <= reach; k++) {
    const [ax, ay] = c[k - 1], [bx, by] = c[k], l = Math.hypot(bx - ax, by - ay);
    while (acc + l >= want && want <= reach) {
      const t = (want - acc) / (l || 1);
      out.push([ax + (bx - ax) * t, ay + (by - ay) * t]);
      want += step;
    }
    acc += l;
  }
  return out;
}

/** Fork aprons (art brief "grass-wedge notch"): where two routes leave the same gate and split, the ground between
 *  them is packed earth until their edges are FORK_GAP apart; the grass comes back in a V. Closed polygons with
 *  the sign `sign` (that of the road polygons, so a nonzero fill unions them). */
export function forkAprons(roads: number[][], sign: number): RoadPoly[] {
  const STEP = 8, ends = new Map<string, [number, number][][]>();
  for (const r of roads) {
    const c = roadCentre(r);
    if (c.length < 2) continue;
    for (const line of [c, [...c].reverse()]) {
      const key = `${Math.round(line[0][0])},${Math.round(line[0][1])}`, s = along(line, STEP, FORK_REACH);
      const list = ends.get(key);
      if (list) list.push(s); else ends.set(key, [s]);
    }
  }
  const gapAt = ROAD_HW * 2 + FORK_GAP, out: RoadPoly[] = [];
  for (const list of ends.values()) {
    if (list.length < 2) continue;
    const [gx, gy] = list[0][0];
    const ang = (s: [number, number][]) => { const p = s[Math.min(s.length - 1, 40)]; return Math.atan2(p[1] - gy, p[0] - gx); };
    const sorted = list.map((s) => ({ s, a: ang(s) })).sort((p, q) => p.a - q.a);
    for (let k = 0; k + 1 < sorted.length; k++) {
      const A = sorted[k].s, B = sorted[k + 1].s;
      if (Math.abs(sorted[k + 1].a - sorted[k].a) > Math.PI * 0.75) continue; // not neighbours across the gate
      const n = Math.min(A.length, B.length);
      let e = 1;
      while (e < n - 1 && Math.hypot(A[e][0] - B[e][0], A[e][1] - B[e][1]) < gapAt) e++;
      if (e < 3) continue;
      const mx = (A[e][0] + B[e][0]) / 2, my = (A[e][1] + B[e][1]) / 2, dl = Math.hypot(mx - gx, my - gy) || 1;
      const back = Math.min(50, dl * 0.3), tip: [number, number] = [mx - ((mx - gx) / dl) * back, my - ((my - gy) / dl) * back];
      const ring: [number, number][] = [...A.slice(0, e + 1), tip, ...B.slice(0, e + 1).reverse()];
      let area = 0;
      for (let q = 0; q < ring.length; q++) { const [x1, y1] = ring[q], [x2, y2] = ring[(q + 1) % ring.length]; area += x1 * y2 - x2 * y1; }
      if (Math.sign(area) !== Math.sign(sign)) ring.reverse();
      const pts = new Float32Array(ring.length * 2);
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      ring.forEach(([x, y], q) => { pts[2 * q] = x; pts[2 * q + 1] = y; x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); });
      out.push({ box: [x0, y0, x1 - x0, y1 - y0], pts });
    }
  }
  return out;
}
