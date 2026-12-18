// Of Fire and Fang shade on the client (step 6a, cto SH7): "it looks shaded" == "it is shaded". The mirror of the
// server's exact query (arcade-backend/arcade/games/fang_shade.py `depth`): a ray from the ground toward the sun against
// the same casters the renderer draws shadows from: the crown proxies (fangCrowns), the occluder and building boxes, and
// the roofed nest covers (always deep shade). fangShade.test.ts runs it on the server's samples (fangShadeSamples.json)
// and checks the CL1 light level. Brute force over the casters: a test and debug tool, never per frame.
import { BOULDER, rayHits, rockProxy, type Crown } from "./fangCrowns";
import { groundAt, type HeightField } from "./fangLogic";

export const LIFT = 0.05; // fang_shade.LIFT: the ground point sits this far up (no self-hit on the terrain)
export const COVER_R = 2.0; // fang_shade.COVER_R
export const ROOFED = ["cave", "crypt", "cellar", "hollow-tree"]; // fang_shade.ROOFED
/** The Hollow's roofed doorway (owner 2026-12-18; fang_shade.DOOR_*): lane-wide (fang_maps.LANE_W), from the lip
 *  DOOR_LIP m south of the spot DOOR_DEPTH m in, shade at every sun. In the Hollow model's own frame (fangLand: the
 *  sleeper at local z -5.4, the mouth toward +z) that is local z 0 back to -3.4, |x| <= 2.1: paint that floor dark. */
export const DOOR_KINDS = ["cave"]; // spot kinds drawn as the Hollow (fang_maps.NEST_MODEL -> "hollow")
export const DOOR_LIP = 5.4, DOOR_DEPTH = 3.4, DOOR_W = 4.2;
/** The roofed doorways of a map: [x0, y0, x1, y1] map metres (fang_shade.doors). */
export function doorRects(m: Pick<ShadeMap, "nest_areas">): [number, number, number, number][] {
  const out: [number, number, number, number][] = [];
  for (const a of m.nest_areas ?? []) for (const s of a.spots) if (DOOR_KINDS.includes(s.kind)) {
    const y0 = s.y - DOOR_LIP;
    out.push([s.x - DOOR_W / 2, y0, s.x + DOOR_W / 2, y0 + DOOR_DEPTH]);
  }
  return out;
}

export interface ShadeMap {
  world: number[]; height: HeightField; trees: number[][]; crowns: Crown[];
  occluders: { x0: number; y0: number; x1: number; y1: number; h: number; kind?: string; z0?: number; at?: number[] }[];
  nest_areas?: { spots: { x: number; y: number; kind: string }[] }[];
}
/** A box caster: [x0, y0, x1, y1, h] standing on the ground at its centre (a building's or occluder's shade box). */
export type Box = [number, number, number, number, number];

type Caster = { kind: "crown"; shape: number; c: [number, number, number]; rh: number; rv: number; ry: number } | { kind: "box"; lo: [number, number, number]; hi: [number, number, number] };

/** The shared point PRNG (scripts/fang-map-export.py `mulberry32`): the samples' points are drawn, not stored. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1) >>> 0;
    t = (t ^ ((t + (Math.imul(t ^ (t >>> 7), t | 61) >>> 0)) >>> 0)) >>> 0;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function boxHits(lo: number[], hi: number[], p: number[], d: number[]): boolean {
  let t0 = 0, t1 = Infinity;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-12) { if (p[i] < lo[i] || p[i] > hi[i]) return false; continue; }
    let a = (lo[i] - p[i]) / d[i], b = (hi[i] - p[i]) / d[i];
    if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a); t1 = Math.min(t1, b);
    if (t0 > t1) return false;
  }
  return true;
}

export class ClientShade {
  private casters: Caster[] = [];
  private covers: [number, number][] = [];
  private doors: [number, number, number, number][] = [];
  constructor(private readonly m: ShadeMap, boxes: Box[] = []) {
    const g = (x: number, y: number) => groundAt(m.height, m.world[0], x, y);
    m.trees.forEach(([tx, ty], i) => {
      const [, shape, ox, oy, z, rh, rv] = m.crowns[i];
      this.casters.push({ kind: "crown", shape, c: [tx + ox, ty + oy, g(tx, ty) + z], rh, rv, ry: rh });
    });
    const box = (x0: number, y0: number, x1: number, y1: number, h: number) => {
      const z = g((x0 + x1) / 2, (y0 + y1) / 2);
      this.casters.push({ kind: "box", lo: [x0, y0, z], hi: [x1, y1, z + h] });
    };
    m.occluders.forEach((o, i) => {
      if (o.kind === "root") { // a root hollow's fitted ellipsoid (step 6b, fang_maps.root_ellipsoid), z from its spot's ground
        const z = g(o.at![0], o.at![1]) + (o.z0! + o.h) / 2;
        this.casters.push({ kind: "crown", shape: BOULDER, c: [(o.x0 + o.x1) / 2, (o.y0 + o.y1) / 2, z], rh: (o.x1 - o.x0) / 2, rv: (o.h - o.z0!) / 2, ry: (o.y1 - o.y0) / 2 });
        return;
      }
      if (o.kind !== "rock") { box(o.x0, o.y0, o.x1, o.y1, o.h); return; }
      const [cx, cy, cz, rx, ry, rz] = rockProxy(i, o, g((o.x0 + o.x1) / 2, (o.y0 + o.y1) / 2));
      this.casters.push({ kind: "crown", shape: BOULDER, c: [cx, cy, cz], rh: rx, rv: rz, ry });
    });
    for (const b of boxes) box(...b);
    for (const a of m.nest_areas ?? []) for (const s of a.spots) if (ROOFED.includes(s.kind)) this.covers.push([s.x, s.y]);
    this.doors = doorRects(m);
  }

  /** Casters between the ground at x, y (map axes) and the sun [az, el], counted up to `need`: 0 sun, 1 shade, 2 deep. */
  depth(x: number, y: number, sun: [number, number], need = 2): number {
    const [az, el] = sun;
    if (el <= 0) return need;
    if (this.covers.some(([cx, cy]) => (x - cx) ** 2 + (y - cy) ** 2 <= COVER_R * COVER_R)) return need;
    if (this.doors.some(([x0, y0, x1, y1]) => x0 <= x && x <= x1 && y0 <= y && y <= y1)) return need;
    const a = (az * Math.PI) / 180, e = (el * Math.PI) / 180;
    const d = [Math.cos(e) * Math.sin(a), Math.cos(e) * Math.cos(a), Math.sin(e)];
    const p = [x, y, groundAt(this.m.height, this.m.world[0], x, y) + LIFT];
    let n = 0;
    for (const k of this.casters) {
      const hit = k.kind === "crown" ? rayHits(k.shape, k.c[0], k.c[1], k.c[2], k.rh, k.rv, p[0], p[1], p[2], d[0], d[1], d[2], k.ry) : boxHits(k.lo, k.hi, p, d);
      if (hit && ++n >= need) return n;
    }
    return n;
  }
}

/** A layer packed by scripts/fang-map-export.py (`pack_bits`: cell k in byte k >> 3, bit k & 7, base64). */
export function unpackBits(b64: string, n: number): Uint8Array {
  const bin = atob(b64), out = new Uint8Array(n);
  for (let k = 0; k < n; k++) out[k] = (bin.charCodeAt(k >> 3) >> (k & 7)) & 1;
  return out;
}

/** SH7 harness verdict: the drawn mask against the server's layer on the same w x h cells. A mismatch counts as "at an
 *  edge" when a cell within 1 cell of it (8 neighbours) has the other server value; `skip` cells (roofed covers: the
 *  server's, no drawn roof yet) are left out. Pass by the sun's elevation `sunEl` (cto SH7 rulings, `MASK_BANDS`):
 *  >= 20 degrees, >= 95% agree and no mismatch away from an edge; lower, far mismatches only as isolated specks
 *  (8-connected groups up to `group` cells), at most `far` of them, with >= 98.5% agreement. */
export const MASK_BANDS = [
  { below: 12, group: 3, far: 40, share: 0.985 }, // ruling 2 (b19fd269): the first/last dawn and dusk buckets
  { below: 20, group: 2, far: 20, share: 0.985 }, // ruling 1 (c8d1092f)
];
export const maskBand = (sunEl: number) => MASK_BANDS.find((b) => sunEl < b.below) ?? null;
export function maskCompare(server: Uint8Array, client: Uint8Array, w: number, h: number, skip?: Uint8Array, sunEl = 90) {
  let cells = 0, agree = 0, far = 0;
  const farAt: number[] = [];
  const depth = [0, 0, 0, 0, 0, 0, 0]; // far mismatches by Chebyshev distance (cells) to the other server value
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const k = j * w + i;
    if (skip?.[k]) continue;
    cells++;
    if (server[k] === client[k]) { agree++; continue; }
    let edge = false;
    for (let dj = -1; dj <= 1 && !edge; dj++) for (let di = -1; di <= 1; di++) {
      const a = i + di, b = j + dj;
      if (a >= 0 && a < w && b >= 0 && b < h && server[b * w + a] !== server[k]) { edge = true; break; }
    }
    if (!edge) {
      far++;
      if (farAt.length < 20) farAt.push(k);
      // how deep inside its server region: rings out to the first cell of the other server value
      let d = 2;
      for (; d < 6; d++) {
        let hit = false;
        for (let dj = -d; dj <= d && !hit; dj++) for (let di = -d; di <= d; di++) {
          if (Math.max(Math.abs(di), Math.abs(dj)) !== d) continue;
          const a = i + di, b = j + dj;
          if (a >= 0 && a < w && b >= 0 && b < h && server[b * w + a] !== server[k]) { hit = true; break; }
        }
        if (hit) break;
      }
      depth[Math.min(d, 6)]++;
    }
  }
  const share = cells ? agree / cells : 1;
  // the far cells' 8-connected groups (the low-sun ruling allows specks of <= 2 cells)
  const isFar = new Uint8Array(w * h), seen = new Uint8Array(w * h);
  if (far) for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const k = j * w + i;
    if (skip?.[k] || server[k] === client[k]) continue;
    let edge = false;
    for (let dj = -1; dj <= 1 && !edge; dj++) for (let di = -1; di <= 1; di++) {
      const a = i + di, b = j + dj;
      if (a >= 0 && a < w && b >= 0 && b < h && server[b * w + a] !== server[k]) { edge = true; break; }
    }
    if (!edge) isFar[k] = 1;
  }
  let biggest = 0;
  for (let k = 0; k < w * h; k++) {
    if (!isFar[k] || seen[k]) continue;
    let size = 0;
    const stack = [k]; seen[k] = 1;
    while (stack.length) {
      const q = stack.pop()!, qi = q % w, qj = (q - qi) / w; size++;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const a = qi + di, b = qj + dj, n = b * w + a;
        if (a >= 0 && a < w && b >= 0 && b < h && isFar[n] && !seen[n]) { seen[n] = 1; stack.push(n); }
      }
    }
    biggest = Math.max(biggest, size);
  }
  const band = maskBand(sunEl), lowSun = band !== null;
  const pass = band ? share >= band.share && far <= band.far && biggest <= band.group : share >= 0.95 && far === 0;
  return { cells, agree, share, far, farAt, depth, biggest, lowSun, pass };
}
