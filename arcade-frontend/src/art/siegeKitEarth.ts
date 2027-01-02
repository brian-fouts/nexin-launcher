// The ground of The Diggings as numbers and plain triangles (docs/art/nexin-siege.md "What the map lacks"): where the earth
// is soft and where a crust lies on it, where it is cut away under mouths and along causeways, and the causeways' edges.
// The ground itself costs no triangle more than before: siegeEarth.ts paints it from the picture made here. Metres, +x east, +z south.
import { PAINT, hex, mul, quad, rnd, tri, type Kit, type RGB, type V3 } from './siegeKitGeometry'

const GROUND_AVG = hex('#4d4137')
export const SOFT = '#3a2b22', FIRM = '#5f5244'
export const EARTH = hex(SOFT, GROUND_AVG), PALE = hex('#9a8d7b', GROUND_AVG), BLACK: RGB = [0.004, 0.004, 0.004]
/** the soil cut away beside a causeway, m */
export const TRENCH = 0.28
/** points a metre of the picture, and how far its distances reach, m */
export const MASK = 4, REACH = { crust: 2, cut: 1 } as const

/** What the map says about a 1 m cell. `metal`: floor of any kind; `way`: that floor is a causeway, laid over the earth */
export interface Land { size: number; soft(x: number, z: number): boolean; metal(x: number, z: number): boolean; way(x: number, z: number): boolean; solid(x: number, z: number): boolean }

const gap = (v: number, a: number) => Math.max(a - v, 0, v - a - 1)
const byte = (d: number, reach: number) => Math.max(0, Math.min(255, Math.round((0.5 + d / reach / 2) * 255)))
/** The ground's picture, MASK points a metre, row 0 at the north. Red: metres into the crust (above half) or the soft earth
 *  (below). Green: metres out of the nearest pit, all out of it here (setPit). Blue: metres away from the nearest causeway. */
export function groundMask(l: Land): Uint8Array {
  const n = l.size * MASK, out = new Uint8Array(n * n * 4)
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = (i + 0.5) / MASK, z = (j + 0.5) / MASK, cx = Math.floor(x), cz = Math.floor(z), here = l.soft(cx, cz)
    let other: number = REACH.crust, way: number = l.way(cx, cz) ? -1 : REACH.cut
    for (let b = cz - 2; b <= cz + 2; b++) for (let a = cx - 2; a <= cx + 2; a++) {
      if (a < 0 || b < 0 || a >= l.size || b >= l.size) continue
      const d = Math.hypot(gap(x, a), gap(z, b))
      if (l.soft(a, b) !== here && !l.metal(a, b)) other = Math.min(other, d)
      if (way > 0 && l.way(a, b)) way = Math.min(way, d)
    }
    const o = (j * n + i) * 4
    out[o] = byte(here ? -other : other, REACH.crust); out[o + 1] = 255; out[o + 2] = byte(way, REACH.cut); out[o + 3] = 255
  }
  return out
}
/** Opens (or, r = 0, closes) a round pit in the picture. Floor and ground both stop there. */
export function setPit(mask: Uint8Array, size: number, x: number, z: number, r: number): void {
  const n = size * MASK, k = Math.ceil(3.5 * MASK), ci = Math.round(x * MASK), cj = Math.round(z * MASK)
  for (let j = Math.max(0, cj - k); j < Math.min(n, cj + k); j++) for (let i = Math.max(0, ci - k); i < Math.min(n, ci + k); i++) mask[(j * n + i) * 4 + 1] = r ? byte(Math.hypot((i + 0.5) / MASK - x, (j + 0.5) / MASK - z) - r, REACH.cut) : 255
}

// ---- causeways
/** A straight piece of edge: it starts at (x, z), runs `len` metres along (dx, dz), and the earth lies to (nx, nz). */
export type Edge = { x: number; z: number; len: number; dx: number; dz: number; nx: number; nz: number }
/** every causeway's edges in the longest straight runs */
export function wayEdges(l: Land): Edge[] {
  const out: Edge[] = [], on = (x: number, z: number, nx: number, nz: number) => l.way(x, z) && !l.metal(x + nx, z + nz) && !l.solid(x + nx, z + nz)
  for (const [nx, nz] of [[0, 1], [0, -1], [1, 0], [-1, 0]] as const) for (let a = 0; a < l.size; a++) for (let b = 0, from = -1; b <= l.size; b++) {
    const [x, z] = nz ? [b, a] : [a, b], is = b < l.size && on(x, z, nx, nz)
    if (is && from < 0) from = b
    if (!is && from >= 0) { out.push(nz ? { x: from, z: a + (nz > 0 ? 1 : 0), len: b - from, dx: 1, dz: 0, nx, nz } : { x: a + (nx > 0 ? 1 : 0), z: from, len: b - from, dx: 0, dz: 1, nx, nz }); from = -1 }
  }
  return out
}
type Corner = { x: number; z: number; nx: number; nz: number }
/** the outer corners, where two edges meet: the earth lies to (nx, nz), both set */
export function wayCorners(l: Land): Corner[] {
  const out: Corner[] = [], free = (x: number, z: number) => !l.metal(x, z) && !l.solid(x, z)
  for (let z = 0; z < l.size; z++) for (let x = 0; x < l.size; x++) if (l.way(x, z)) for (const nx of [1, -1]) for (const nz of [1, -1]) if (free(x + nx, z) && free(x, z + nz) && free(x + nx, z + nz)) out.push({ x: x + (nx > 0 ? 1 : 0), z: z + (nz > 0 ? 1 : 0), nx, nz })
  return out
}
const LIP = mul(PAINT.edge, 0.78), SIDE = mul(PAINT.chip, 0.55), BEAM = mul(PAINT.rust, 0.9), HEAP = mul(EARTH, 1.12), DEEP = mul(EARTH, 0.16)
const DROP = -0.17, TOP = 0.012, EDGE = -0.03
/** Plates on cross-beams over the earth: a lit edge, a dark gap below it, soil sloping up and here and there over it. */
export function causewayEdge(kit: Kit, e: Edge): void {
  // a along, o outward
  const P = (a: number, o: number, y: number): V3 => [e.x + e.dx * a + e.nx * o, y, e.z + e.dz * a + e.nz * o], flip = e.dx * e.nz - e.dz * e.nx < 0
  const q = (m: 'steel' | 'ground', a: V3, b: V3, c: V3, d: V3, k: RGB, far: RGB = k) => (flip ? quad(kit, m, b, a, d, c, k, k, far, far) : quad(kit, m, a, b, c, d, k, k, far, far))
  const t = (m: 'steel' | 'ground', a: V3, b: V3, c: V3, ka: RGB, kb: RGB = ka, kc: RGB = ka) => (flip ? tri(kit, m, b, a, c, kb, ka, kc) : tri(kit, m, a, b, c, ka, kb, kc))
  const L = e.len, seed = Math.round(e.x * 131 + e.z * 17 + e.nx * 5 + e.nz * 3)
  q('steel', P(0, 0.008, TOP), P(L, 0.008, TOP), P(L, -0.07, TOP), P(0, -0.07, TOP), LIP)
  q('steel', P(0, 0, DROP), P(L, 0, DROP), P(L, 0.008, TOP), P(0, 0.008, TOP), mul(SIDE, 0.35), SIDE)
  q('ground', P(0, 0.12, DROP), P(L, 0.12, DROP), P(L, 0, DROP), P(0, 0, DROP), DEEP)
  q('ground', P(0, TRENCH + 0.05, EDGE), P(L, TRENCH + 0.05, EDGE), P(L, 0.12, DROP), P(0, 0.12, DROP), mul(EARTH, 0.95), DEEP)
  for (let i = 0; i + 0.5 < L; i += 2) { // beam ends
    const a = Math.min(L - 0.3, i + 0.9 + rnd(seed, i) * 0.3), y = -0.045
    q('steel', P(a - 0.09, 0.15, y), P(a + 0.09, 0.15, y), P(a + 0.09, 0, y), P(a - 0.09, 0, y), BEAM); q('steel', P(a - 0.09, 0.15, DROP), P(a + 0.09, 0.15, DROP), P(a + 0.09, 0.15, y), P(a - 0.09, 0.15, y), mul(BEAM, 0.4), BEAM)
  }
  for (let a = 0.7 + rnd(seed, 1) * 2, i = 0; a < L - 0.7; i++, a += 1.7 + rnd(seed, i, 2) * 2.6) { // soil heaped against it, a little over the plate
    const w = 0.35 + rnd(seed, i, 3) * 0.5, h = P(a + (rnd(seed, i, 4) - 0.5) * w, 0.06, 0.055), l = P(a - w, 0.10, EDGE - 0.02), r = P(a + w, 0.12, EDGE - 0.02), f = P(a, 0.40, EDGE), b = P(a + 0.1, -0.17 - rnd(seed, i, 5) * 0.14, TOP)
    t('ground', l, f, h, EARTH, EARTH, HEAP); t('ground', f, r, h, EARTH, EARTH, HEAP); t('ground', r, b, h, EARTH, HEAP, HEAP); t('ground', b, l, h, HEAP, EARTH, HEAP)
  }
  for (let a = 3 + rnd(seed, 6) * 5, i = 0; a < L - 1.5; i++, a += 8 + rnd(seed, i, 7) * 4) { // one plate bent up at its corner
    const h = 0.13 + rnd(seed, i, 8) * 0.05, A = P(a, 0.02, TOP), B = P(a + 1, 0.05, h), C = P(a + 1, -0.75, TOP + 0.005), D = P(a, -0.75, TOP + 0.005), c = mul(PAINT.top, 0.085), up = mul(PAINT.edge, 0.4), low = P(a + 1, 0.05, 0), dark: RGB = [0.02, 0.02, 0.02]
    t('steel', A, B, D, c, up, c); t('steel', B, C, D, up, mul(c, 0.8), c); t('steel', P(a, 0.02, 0), low, B, dark); t('steel', low, C, B, dark)
  }
}
/** the quarter round of trench at an outer corner */
export function causewayCorner(kit: Kit, c: Corner): void {
  const P = (o: number, a: number, y: number): V3 => [c.x + c.nx * o * Math.cos(a), y, c.z + c.nz * o * Math.sin(a)], flip = c.nx * c.nz > 0, t = (a: V3, b: V3, d: V3, ka: RGB, kb: RGB, kd: RGB) => (flip ? tri(kit, 'ground', b, a, d, kb, ka, kd) : tri(kit, 'ground', a, b, d, ka, kb, kd))
  for (let i = 0; i < 2; i++) { const a = (i * Math.PI) / 4, b = a + Math.PI / 4, o = TRENCH + 0.07; t([c.x, DROP, c.z], P(0.12, a, DROP), P(0.12, b, DROP), DEEP, DEEP, DEEP); t(P(0.12, a, DROP), P(o, a, EDGE), P(o, b, EDGE), DEEP, EARTH, EARTH); t(P(0.12, a, DROP), P(o, b, EDGE), P(0.12, b, DROP), DEEP, EARTH, DEEP) }
}
export function causeways(kit: Kit, l: Land): Kit { for (const e of wayEdges(l)) causewayEdge(kit, e); for (const c of wayCorners(l)) causewayCorner(kit, c); return kit }

/** Leaves out what the game's camera can never see (it never turns): faces that look north or down. For things that don't move. */
export function seenOnly(kit: Kit): Kit {
  for (const m of ['steel', 'floor', 'ground', 'glow'] as const) {
    const t = kit[m], p = t.pos, keep: number[] = []
    for (let i = 0; i < p.length; i += 9) {
      const ax = p[i + 3] - p[i], ay = p[i + 4] - p[i + 1], az = p[i + 5] - p[i + 2], bx = p[i + 6] - p[i], by = p[i + 7] - p[i + 1], bz = p[i + 8] - p[i + 2]
      if ((az * bx - ax * bz) * 0.866 + (ax * by - ay * bx) * 0.5 > 1e-7) keep.push(i / 9)
    }
    for (const [k, n] of [['pos', 9], ['nor', 9], ['uv', 6], ['col', 9]] as const) { const from = t[k], to = new Array<number>(keep.length * n); let o = 0; for (const i of keep) for (let j = 0; j < n; j++) to[o++] = from[i * n + j]; t[k] = to }
  }
  return kit
}
