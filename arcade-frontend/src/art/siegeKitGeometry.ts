// Nexin Siege's base kit as plain triangles (docs/art/nexin-siege.md "Bases", "Walls never hide a soldier unfairly").
// No three.js: siegeKit.ts turns the lists into meshes, the tests read them. Everything is built from the map's own 1 m
// cells, so straight walls, corners, ends, T-pieces and doorways join by themselves and look exactly where they stop you:
// - a wall fills its whole cell: a body 2.2 m high (0.4 m thick along its south edge where the wall runs east-west,
//   0.6 m in the middle where it runs north-south) on a 0.3 m plinth. North of every wall that plinth is the 0.6 m kerb.
// - a sill cell is a raised doorstep; the wall ends beside it get ochre posts. Nothing crosses overhead. Where a
//   north-south wall goes on south of a doorway, its first metre is kerb only: a tall end there would hide whoever
//   stands in the doorway.
// - low cover is furniture 1.1 m high.
// +x east, +z south (toward the camera), y up, metres. Colours are linear and multiply a texture that averages 1 (STEEL),
// the floor's own colour (FLOOR) or the ground's (GROUND).

export type Mat = 'steel' | 'floor' | 'ground' | 'glow'
export const MATS: readonly Mat[] = ['steel', 'floor', 'ground', 'glow']
export class Mesh { pos: number[] = []; nor: number[] = []; uv: number[] = []; col: number[] = []; get tris(): number { return this.pos.length / 9 } }
export type Kit = Record<Mat, Mesh>
export const newKit = (): Kit => ({ steel: new Mesh(), floor: new Mesh(), ground: new Mesh(), glow: new Mesh() })

export type V3 = readonly [number, number, number]
export type RGB = readonly [number, number, number]
const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
/** a screen colour as linear numbers, divided by what its texture averages */
export const hex = (h: string, avg: number | RGB = 1): RGB => [1, 3, 5].map((i, k) => lin(parseInt(h.slice(i, i + 2), 16) / 255) / (typeof avg === 'number' ? avg : avg[k])) as unknown as RGB
const STEEL_AVG = 0.61
const FLOOR_AVG = hex('#34373b'), GROUND_AVG = hex('#4d4137')
const S = (h: string) => hex(h, STEEL_AVG)
export const PAINT = {
  face: S('#6f7475'), dado: S('#565b5b'), top: S('#8b8f90'), edge: S('#a9aca8'), plinth: S('#4d5253'), plinthTop: S('#5b6061'),
  trim: S('#9a7430'), dark: S('#24272a'), metal: S('#6d6f70'), crate: S('#565844'), crateLid: S('#666852'), crate2: S('#55504a'), crate2Lid: S('#655f57'),
  desk: S('#50575a'), deskTop: S('#686f71'), engine: S('#5a5148'), tank: S('#6a6f68'), rust: S('#5d4534'), chip: S('#54504a'),
} as const
export const mul = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k]

/** hash in 0..1 from whole numbers, the same everywhere */
export const rnd = (a: number, b = 0, c = 0): number => { let h = (a * 374761393 + b * 668265263 + c * 1274126177) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296 }

export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export function unit(a: V3): V3 { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l] }
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]

/** texture place: true size, seen along the face's main axis */
function uvOf(m: Mat, p: V3, n: V3): [number, number] {
  const k = m === 'floor' ? 1 / 8 : m === 'ground' ? 1 / 10 : 1 / 2, ax = Math.abs(n[0]), ay = Math.abs(n[1]), az = Math.abs(n[2])
  return ay >= ax && ay >= az ? [p[0] * k, -p[2] * k] : ax > az ? [p[2] * k, p[1] * k] : [p[0] * k, p[1] * k]
}
export function tri(kit: Kit, m: Mat, a: V3, b: V3, c: V3, ca: RGB, cb: RGB = ca, cc: RGB = ca, na?: V3, nb?: V3, nc?: V3): void {
  const n = unit(cross(sub(b, a), sub(c, a))), g = kit[m]
  for (const [p, q, k] of [[a, na, ca], [b, nb, cb], [c, nc, cc]] as const) { g.pos.push(p[0], p[1], p[2]); const w = q ?? n; g.nor.push(w[0], w[1], w[2]); const t = uvOf(m, p, n); g.uv.push(t[0], t[1]); g.col.push(k[0], k[1], k[2]) }
}
/** a quad, corners anticlockwise seen from outside */
export function quad(kit: Kit, m: Mat, a: V3, b: V3, c: V3, d: V3, ca: RGB, cb: RGB = ca, cc: RGB = ca, cd: RGB = ca): void { tri(kit, m, a, b, c, ca, cb, cc); tri(kit, m, a, c, d, ca, cc, cd) }

type BoxOpt = { top?: RGB; bevel?: number; edge?: RGB; yaw?: number; foot?: number; m?: Mat; lean?: number }
/** A box standing on `y`, centre (x, z): worn chamfered edges when `bevel`, darker toward its foot (`foot`, 0..1). */
export function box(kit: Kit, x: number, y: number, z: number, sx: number, sy: number, sz: number, c: RGB, o: BoxOpt = {}): void {
  const m = o.m ?? 'steel', b = o.bevel ?? 0, top = o.top ?? c, edge = o.edge ?? mul(top, 1.25), cy = Math.cos(o.yaw ?? 0), sn = Math.sin(o.yaw ?? 0), hx = sx / 2, hz = sz / 2, f = o.foot ?? 1, lean = o.lean ?? 0
  const P = (px: number, py: number, pz: number): V3 => { const q = pz - lean * py; return [x + px * cy + q * sn, y + py, z - px * sn + q * cy] }
  const lo = mul(c, f), i = hx - b, k = hz - b, h = sy - b
  // four sides, the chamfer round the top and down the corners, the top
  const side = (a: [number, number], d: [number, number]) => quad(kit, m, P(a[0], 0, a[1]), P(d[0], 0, d[1]), P(d[0], h, d[1]), P(a[0], h, a[1]), lo, lo, c, c)
  side([-i, hz], [i, hz]); side([hx, k], [hx, -k]); side([i, -hz], [-i, -hz]); side([-hx, -k], [-hx, k])
  if (b) {
    for (const [a, d] of [[[i, hz], [hx, k]], [[hx, -k], [i, -hz]], [[-i, -hz], [-hx, -k]], [[-hx, k], [-i, hz]]] as [number, number][][]) { quad(kit, m, P(a[0], 0, a[1]), P(d[0], 0, d[1]), P(d[0], h, d[1]), P(a[0], h, a[1]), mul(edge, f * 0.8), mul(edge, f * 0.8), edge, edge) }
    const r: [number, number][] = [[-i, hz], [i, hz], [hx, k], [hx, -k], [i, -hz], [-i, -hz], [-hx, -k], [-hx, k]], t: [number, number][] = [[-i, k], [i, k], [i, k], [i, -k], [i, -k], [-i, -k], [-i, -k], [-i, k]]
    for (let j = 0; j < 8; j++) { const n = (j + 1) % 8, A = P(r[j][0], h, r[j][1]), B = P(r[n][0], h, r[n][1]), C = P(t[n][0], sy, t[n][1]), D = P(t[j][0], sy, t[j][1]); if (j % 2) tri(kit, m, A, B, C, edge); else quad(kit, m, A, B, C, D, edge) }
  }
  quad(kit, m, P(-i, sy, k), P(i, sy, k), P(i, sy, -k), P(-i, sy, -k), top)
}
/** A round bar from `a` to `b`, closed at both ends. */
export function rod(kit: Kit, a: V3, b: V3, r: number, n: number, c: RGB, cap: RGB = c, m: Mat = 'steel', r2 = r): void {
  const d = unit(sub(b, a)), u = unit(cross(Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], d)), v = cross(d, u)
  const ring = (p: V3, q: number, rr: number): [V3, V3] => { const s = Math.sin(q), t = Math.cos(q), w: V3 = [u[0] * t + v[0] * s, u[1] * t + v[1] * s, u[2] * t + v[2] * s]; return [[p[0] + w[0] * rr, p[1] + w[1] * rr, p[2] + w[2] * rr], w] }
  for (let i = 0; i < n; i++) {
    const q = (i / n) * Math.PI * 2, e = ((i + 1) / n) * Math.PI * 2, [A, na] = ring(a, q, r), [B, nb] = ring(a, e, r), [C, nc] = ring(b, e, r2), [D, nd] = ring(b, q, r2)
    tri(kit, m, A, B, C, c, c, c, na, nb, nc); tri(kit, m, A, C, D, c, c, c, na, nc, nd)
    tri(kit, m, b, D, C, cap); tri(kit, m, a, B, A, cap)
  }
}

// ---- walls, floors and doorsteps from cells

/** '#' wall, 'k' wall of which only the kerb stands, '=' doorstep (sill), 'o' low cover, '.' ',' ';' grey, olive and rust
 *  floor, 'L' under a landmark, ' ' open ground */
export type Plan = readonly string[]
export const WALL_H = 2.2, KERB_H = 0.3, KERB_D = 0.6, COVER_H = 1.1, SILL_H = 0.07
const R = 5 // the wall grid's steps a metre: 0.2 m
const at = (p: Plan, x: number, z: number) => p[z]?.[x] ?? ' '
const wall = (p: Plan, x: number, z: number) => { const c = at(p, x, z); return c === '#' || c === 'k' }

/** The first metre of a north-south wall south of a doorway: kerb only. The maps mark it themselves ('k'). */
export const kerbOnly = (p: Plan, x: number, z: number): boolean => at(p, x, z) === 'k' || wall(p, x, z) && at(p, x, z - 1) === '=' && wall(p, x, z + 1) && !wall(p, x - 1, z) && !wall(p, x + 1, z)

/** The tall part of a wall cell on a 5 x 5 grid (row by row from the north): an arm to each side it joins. */
export function bodyOf(p: Plan, x: number, z: number): boolean[] {
  const j = (dx: number, dz: number) => wall(p, x + dx, z + dz), door = (dx: number, dz: number) => at(p, x + dx, z + dz) === '='
  const out = new Array<boolean>(R * R).fill(false)
  if (kerbOnly(p, x, z)) return out
  for (let b = 0; b < R; b++) for (let a = 0; a < R; a++) {
    const mid = a >= 1 && a <= 3, low = b >= 3
    let on = mid && low // the post every wall cell has, along its south edge
    if (low && ((a < 1 && (j(-1, 0) || door(-1, 0))) || (a > 3 && (j(1, 0) || door(1, 0))))) on = true
    if (mid && b < 3 && j(0, -1)) on = true
    if (b < 3 && ((a < 1 && j(-1, 0) && j(0, -1) && j(-1, -1)) || (a > 3 && j(1, 0) && j(0, -1) && j(1, -1)))) on = true // thick walls are solid
    out[b * R + a] = on
  }
  return out
}

/** All walls of a plan as height steps (0, KERB_H, WALL_H) on the 0.2 m grid. */
export function heights(p: Plan): { w: number; d: number; h: Float64Array } {
  const W = Math.max(...p.map((r) => r.length)), D = p.length, w = W * R, d = D * R, h = new Float64Array(w * d)
  for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) if (wall(p, x, z)) bodyOf(p, x, z).forEach((on, i) => { h[(z * R + Math.floor(i / R)) * w + x * R + (i % R)] = on ? WALL_H : KERB_H })
  return { w, d, h }
}

function walls(kit: Kit, p: Plan, ox: number, oz: number): void {
  const { w, d, h } = heights(p), g = 1 / R, H = (x: number, z: number) => (x < 0 || z < 0 || x >= w || z >= d ? 0 : h[z * w + x])
  // tops, merged into the largest rectangles
  const done = new Uint8Array(w * d)
  for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) {
    const y = H(x, z)
    if (!y || done[z * w + x]) continue
    let e = x; while (e + 1 < w && H(e + 1, z) === y && !done[z * w + e + 1]) e++
    let f = z
    grow: while (f + 1 < d) { for (let i = x; i <= e; i++) if (H(i, f + 1) !== y || done[(f + 1) * w + i]) break grow; f++ }
    for (let k = z; k <= f; k++) for (let i = x; i <= e; i++) done[k * w + i] = 1
    const a = ox + x * g, b = ox + (e + 1) * g, c = oz + z * g, q = oz + (f + 1) * g
    quad(kit, 'steel', [a, y, q], [b, y, q], [b, y, c], [a, y, c], y > 1 ? PAINT.top : PAINT.plinthTop)
  }
  // sides: one face per straight run, darker toward the floor, a worn bright line along the top edge
  const run = (n: number, m: number, lo: (i: number, j: number) => number, hi: (i: number, j: number) => number, put: (j: number, i0: number, i1: number, y0: number, y1: number) => void) => {
    for (let j = 0; j < m; j++) for (let i = 0; i < n;) { const y0 = lo(i, j), y1 = hi(i, j); if (y1 <= y0) { i++; continue } let e = i; while (e < n && lo(e, j) === y0 && hi(e, j) === y1) e++; put(j, i, e, y0, y1); i = e }
  }
  const L = 0.035, Y = 0.004
  const face = (P: (i: number, y: number) => V3, i0: number, i1: number, y0: number, y1: number, inside: (i: number) => V3) => {
    const tall = y1 > 1, mid = tall ? [y0, Math.max(y0, 0.55), y1] : [y0, y1]
    for (let k = 0; k + 1 < mid.length; k++) { if (mid[k + 1] <= mid[k]) continue; const c = tall ? (k ? PAINT.face : PAINT.dado) : PAINT.plinth, a = mul(c, mid[k] < 0.4 ? 0.6 : 0.95); quad(kit, 'steel', P(i0, mid[k]), P(i1, mid[k]), P(i1, mid[k + 1]), P(i0, mid[k + 1]), a, a, c, c) }
    const a = P(i0, y1 + Y), b = P(i1, y1 + Y), n = inside(0), e = tall ? PAINT.edge : mul(PAINT.plinthTop, 1.35)
    // the paint is worn off the edge unevenly, with a small sharp chip here and there
    const len = Math.hypot(b[0] - a[0], b[2] - a[2]), m = Math.max(1, Math.round(len / 0.3)), q = (t: number, w: number, y = 0): V3 => [a[0] + (b[0] - a[0]) * t + n[0] * w, a[1] + y, a[2] + (b[2] - a[2]) * t + n[2] * w]
    const r = (i: number, k: number) => rnd(Math.round((a[0] + b[0]) * 10) + i * 7, Math.round((a[2] + b[2]) * 10) + i * 3, k)
    for (let i = 0; i < m; i++) {
      const w0 = L * (0.35 + 1.1 * r(i, 1)), w1 = L * (0.35 + 1.1 * r(i + 1, 1))
      quad(kit, 'steel', q(i / m, 0), q((i + 1) / m, 0), q((i + 1) / m, w1), q(i / m, w0), mul(e, 0.8 + 0.3 * r(i, 2)))
      if (r(i, 3) < 0.28) { const t = (i + r(i, 4) * 0.5) / m, s = (0.07 + 0.12 * r(i, 5)) / len, h = 0.014 + 0.02 * r(i, 7); quad(kit, 'steel', q(t, 0, Y), q(t + s, 0, Y), q(t + s * 0.8, h, Y), q(t + s * (0.15 + 0.3 * r(i, 6)), h * 0.7, Y), PAINT.chip) }
    }
  }
  run(w, d, (i, j) => H(i, j + 1), (i, j) => H(i, j), (j, a, b, y0, y1) => face((i, y) => [ox + i * g, y, oz + (j + 1) * g], a, b, y0, y1, () => [0, 0, -1])) // south
  run(w, d, (i, j) => H(i, j - 1), (i, j) => H(i, j), (j, a, b, y0, y1) => face((i, y) => [ox + i * g, y, oz + j * g], b, a, y0, y1, () => [0, 0, 1])) // north
  run(d, w, (i, j) => H(j + 1, i), (i, j) => H(j, i), (j, a, b, y0, y1) => face((i, y) => [ox + (j + 1) * g, y, oz + i * g], b, a, y0, y1, () => [-1, 0, 0])) // east
  run(d, w, (i, j) => H(j - 1, i), (i, j) => H(j, i), (j, a, b, y0, y1) => face((i, y) => [ox + j * g, y, oz + i * g], a, b, y0, y1, () => [1, 0, 0])) // west
}

/** What a wall shows the camera: its south strip, a different fitting every few metres. */
export const FITTINGS = ['panel', 'vent', 'pipes', 'box', 'plate'] as const
function fittings(kit: Kit, p: Plan, ox: number, oz: number): void {
  for (let z = 0; z < p.length; z++) for (let x = 0; x < p[z].length;) {
    const face = (i: number) => wall(p, i, z) && !wall(p, i, z + 1) && at(p, i, z + 1) !== '=' && (wall(p, i - 1, z) || wall(p, i + 1, z))
    if (!face(x)) { x++; continue }
    let e = x; while (face(e)) e++
    const fz = oz + z + 1
    for (let i = x; i < e;) {
      const left = e - i, n = Math.min(left, left === 4 ? 2 : 2 + Math.floor(rnd(i, z, 5) * 2)), kind = FITTINGS[Math.floor(rnd(i, z, 9) * FITTINGS.length)], x0 = ox + i, x1 = x0 + n, c = (x0 + x1) / 2
      if (i > x) box(kit, x0, 0, fz + 0.025, 0.16, WALL_H - 0.02, 0.09, PAINT.dado, { foot: 0.55, top: PAINT.top }) // a rib between fittings
      if (n >= 2) fitting(kit, kind, x0 + 0.16, x1 - 0.16, c, fz)
      i += n
    }
    x = e
  }
}
function fitting(kit: Kit, kind: (typeof FITTINGS)[number], a: number, b: number, c: number, z: number): void {
  const w = b - a, f = PAINT.face
  if (kind === 'panel') { // two raised plates with bolts
    for (const s of [-1, 1]) { const px = c + (s * w) / 4; box(kit, px, 0.72, z + 0.02, w / 2 - 0.1, 1.24, 0.04, mul(f, 1.08), { bevel: 0.015, edge: mul(f, 1.5) }); for (const k of [-1, 1]) box(kit, px + k * (w / 4 - 0.12), 1.78, z + 0.05, 0.05, 0.05, 0.03, PAINT.metal) }
  } else if (kind === 'vent') {
    box(kit, c, 0.95, z + 0.015, w * 0.72, 0.95, 0.03, PAINT.dark)
    for (let i = 0; i < 5; i++) box(kit, c, 1.0 + i * 0.18, z + 0.05, w * 0.72, 0.1, 0.05, PAINT.metal, { lean: 0.5, top: mul(PAINT.metal, 1.4) })
    for (const s of [-1, 1]) box(kit, c + s * w * 0.37, 0.9, z + 0.04, 0.07, 1.05, 0.08, f, { top: PAINT.edge })
  } else if (kind === 'pipes') {
    for (const [y, r, k] of [[1.72, 0.07, PAINT.metal], [1.5, 0.05, PAINT.rust]] as const) rod(kit, [a - 0.1, y, z + 0.06], [b + 0.1, y, z + 0.06], r, 7, k)
    for (const q of [a + 0.1, b - 0.1]) box(kit, q, 1.38, z + 0.05, 0.07, 0.5, 0.16, PAINT.dark, { top: PAINT.metal })
    box(kit, c, 0.72, z + 0.02, w * 0.8, 0.5, 0.04, mul(f, 1.05), { bevel: 0.012 })
  } else if (kind === 'box') { // a switch cabinet and its conduit
    box(kit, c - 0.2, 0.75, z + 0.07, 0.62, 0.95, 0.14, PAINT.desk, { bevel: 0.02, top: PAINT.deskTop })
    box(kit, c - 0.2, 1.02, z + 0.15, 0.4, 0.05, 0.02, PAINT.dark); box(kit, c - 0.02, 1.25, z + 0.15, 0.06, 0.16, 0.03, PAINT.trim)
    rod(kit, [c - 0.2, 1.7, z + 0.05], [c - 0.2, WALL_H - 0.02, z + 0.05], 0.035, 6, PAINT.metal); rod(kit, [c + 0.35, 0.3, z + 0.05], [c + 0.35, WALL_H - 0.02, z + 0.05], 0.045, 6, PAINT.metal)
  } else { // a worn ochre marker plate: slanted bars, no words
    box(kit, c, 1.1, z + 0.02, 1.0, 0.72, 0.03, PAINT.dark, { bevel: 0.01, edge: PAINT.metal })
    for (let i = 0; i < 4; i++) { const x = c - 0.36 + i * 0.2, y0 = 1.17, y1 = 1.74, q = z + 0.037, s = 0.14; if (i === 2) continue; quad(kit, 'steel', [x, y0, q], [x + 0.1, y0, q], [x + 0.1 + s, y1, q], [x + s, y1, q], PAINT.trim) }
  }
}

function doorways(kit: Kit, p: Plan, ox: number, oz: number): void {
  for (let z = 0; z < p.length; z++) for (let x = 0; x < p[z].length; x++) {
    if (at(p, x, z) !== '=') continue
    const ew = wall(p, x - 1, z) || at(p, x - 1, z) === '=' || wall(p, x + 1, z), X = ox + x, Z = oz + z
    // the step: sloped lips on both open sides, worn ochre bars on the lip
    const y = SILL_H, s = 0.2, t = PAINT.metal, e = PAINT.trim
    const Q = (a: number, b: number, yy: number): V3 => (ew ? [X + a, yy, Z + b] : [X + b, yy, Z + 1 - a])
    quad(kit, 'steel', Q(0, 1 - s, y), Q(1, 1 - s, y), Q(1, s, y), Q(0, s, y), mul(t, 0.72))
    for (const [b0, b1, flip] of [[1, 1 - s, 0], [0, s, 1]] as const) {
      const worn = rnd(x, z, flip) < 0.3 ? 0.55 : 1
      for (let i = 0; i < 4; i++) { const a = i / 4, b = a + 0.25, c = i % 2 ? mul(t, 0.6) : mul(e, worn); if (flip) quad(kit, 'steel', Q(b, b0, 0), Q(a, b0, 0), Q(a, b1, y), Q(b, b1, y), c); else quad(kit, 'steel', Q(a, b0, 0), Q(b, b0, 0), Q(b, b1, y), Q(a, b1, y), c) }
    }
    for (let i = 1; i < 4; i++) { const a = i / 4; const q = 0.02; quad(kit, 'steel', Q(a - q, 1 - s, y + 0.004), Q(a + q, 1 - s, y + 0.004), Q(a + q, s, y + 0.004), Q(a - q, s, y + 0.004), mul(t, 1.1)) }
    // posts on the wall ends
    for (const [dx, dz] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) {
      if (!wall(p, x + dx, z + dz)) continue
      const north = dz === -1, px = X + 0.5 + dx * 0.68, pz = dx ? Z + 0.78 : north ? Z - 0.18 : kerbOnly(p, x, z + 1) ? Z + 2.18 : Z + 1.8, sx = dx ? 0.36 : 0.7, sz = dx ? 0.52 : 0.36
      box(kit, px, 0, pz, sx, WALL_H + 0.14, sz, PAINT.dado, { bevel: 0.04, foot: 0.6, top: PAINT.trim, edge: PAINT.trim })
      if (dz === 1) box(kit, X + 0.5, KERB_H, Z + 1.09, 0.8, 0.012, 0.1, mul(PAINT.trim, 0.9)) // the kerb's own worn ochre lip
      if (dx || north) { const zf = pz + sz / 2; for (let i = 0; i < 3; i++) box(kit, px, 0.5 + i * 0.55, zf + 0.012, sx - 0.1, 0.24, 0.024, i === 1 ? mul(PAINT.trim, 0.8) : PAINT.trim) }
    }
  }
}

const FLOOR_TINT: Record<string, RGB> = { '.': [1, 1, 1], ',': hex('#3a3b2e', FLOOR_AVG), ';': hex('#3d322c', FLOOR_AVG) }
/** The floor kind under any cell of the base (walls, steps and furniture stand on their neighbours' floor). */
function floorAt(p: Plan, x: number, z: number): string {
  const c = at(p, x, z)
  if (c in FLOOR_TINT) return c
  if (c === ' ') return ''
  for (const [dx, dz] of [[0, 1], [1, 0], [-1, 0], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1], [2, 0], [-2, 0], [0, 2], [0, -2]]) { const n = at(p, x + dx, z + dz); if (n in FLOOR_TINT) return n }
  return '.'
}
/** The floor sheet (8 m square, 1 m steps): where each loose plate lies on it, [x, y, width, height], y from the top.
 *  The last few are open grating. siege textures are baked to this list. */
export const PLATES: readonly (readonly [number, number, number, number])[] = [
  ...[0, 2].flatMap((y) => [0, 2, 4, 6].map((x) => [x, y, 2, 2] as const)),
  ...[4, 5].flatMap((y) => [0, 2, 4, 6].map((x) => [x, y, 2, 1] as const)), [0, 6, 2, 1],
  ...[4, 5, 6, 7].map((x) => [x, 6, 1, 1] as const), ...[0, 1, 2, 3, 4, 5].map((x) => [x, 7, 1, 1] as const),
  [2, 6, 2, 1], [6, 7, 1, 1], [7, 7, 1, 1],
]
const GRATING = 27 // the first of them
const PICK = { big: PLATES.flatMap((q, i) => (q[2] === 2 && q[3] === 2 ? [i] : [])), long: PLATES.flatMap((q, i) => (q[2] === 2 && q[3] === 1 && i < GRATING ? [i] : [])), one: PLATES.flatMap((q, i) => (q[2] === 1 && i < GRATING ? [i] : [])) }
export type Plate = { x: number; z: number; w: number; d: number; slot: number; turn: number }
/** Covers a plan's floor in loose plates, never crossing from one floor colour to the next. Which plate and which way
 *  round comes from its place, so no two rooms and no two parts of a room repeat. */
export function layPlates(p: Plan): Plate[] {
  const W = Math.max(...p.map((r) => r.length)), on = new Int16Array(W * p.length).fill(-1), out: Plate[] = []
  const kind = p.map((_, z) => Array.from({ length: W }, (_, x) => floorAt(p, x, z)))
  const near = (x: number, z: number) => { const i = x < 0 || z < 0 || x >= W || z >= p.length ? -1 : on[z * W + x]; return i < 0 ? -1 : out[i].slot }
  for (let z = 0; z < p.length; z++) for (let x = 0; x < W; x++) {
    const k = kind[z][x]
    if (!k || on[z * W + x] >= 0) continue
    const fits = (w: number, d: number) => { for (let b = z; b < z + d; b++) for (let a = x; a < x + w; a++) if (kind[b]?.[a] !== k || on[b * W + a] >= 0) return false; return true }
    const r = rnd(x, z, 11), want: [number, number][] = r < 0.72 ? [[2, 2], [2, 1], [1, 2]] : r < 0.84 ? [[2, 1], [1, 2]] : r < 0.95 ? [[1, 2], [2, 1]] : []
    const [w, d] = want.find(([a, b]) => fits(a, b)) ?? [1, 1], open = w * d < 4 && rnd(x, z, 12) < 0.11
    const from = open ? (w * d === 2 ? [GRATING] : [GRATING + 1, GRATING + 2]) : w * d === 4 ? PICK.big : w * d === 2 ? PICK.long : PICK.one
    let slot = from[0]
    for (let t = 0; t < 5; t++) { slot = from[Math.floor(rnd(x, z, 13 + t) * from.length)]; if (near(x - 1, z) !== slot && near(x, z - 1) !== slot && near(x + w, z - 1) !== slot) break }
    const q = Math.floor(rnd(x, z, 20) * 4)
    out.push({ x, z, w, d, slot, turn: w === d ? q : w > d ? (q & 1) * 2 : (q & 1) * 2 + 1 })
    for (let b = z; b < z + d; b++) for (let a = x; a < x + w; a++) on[b * W + a] = out.length - 1
  }
  return out
}
/** slow light and dark over the whole base, so wear runs on from plate to plate */
function wear(x: number, z: number): number {
  const c = 3.5, i = Math.floor(x / c), j = Math.floor(z / c), f = (v: number) => v * v * (3 - 2 * v), u = f(x / c - i), v = f(z / c - j)
  return (rnd(i, j, 31) * (1 - u) + rnd(i + 1, j, 31) * u) * (1 - v) + (rnd(i, j + 1, 31) * (1 - u) + rnd(i + 1, j + 1, 31) * u) * v
}
function floors(kit: Kit, p: Plan, ox: number, oz: number): void {
  const g = kit.floor
  for (const o of layPlates(p)) {
    const [sx, sy] = PLATES[o.slot], tone = 0.95 + 0.1 * rnd(o.x, o.z, 40), tint = FLOOR_TINT[floorAt(p, o.x, o.z)]
    const uv = (a: number, b: number): [number, number] => { const [s, t] = [[a, b], [b, o.w - a], [o.w - a, o.d - b], [o.d - b, a]][o.turn]; return [(sx + s) / 8, 1 - (sy + t) / 8] }
    for (let z = o.z; z < o.z + o.d; z++) for (let x = o.x; x < o.x + o.w; x++) {
      // a little darker where it meets a wall: never enough to hide anyone
      const sh = (cx: number, cz: number) => { let n = 0; for (const [a, b] of [[0, 0], [-1, 0], [0, -1], [-1, -1]]) { const c = at(p, cx + a, cz + b); n += c === '#' || c === 'L' ? 1 : c === 'o' ? 0.6 : 0 } return mul(tint, tone * (0.93 + 0.14 * wear(cx + ox, cz + oz)) * (1 - Math.min(0.2, n * 0.1))) }
      for (const [cx, cz] of [[x, z + 1], [x + 1, z + 1], [x + 1, z], [x, z + 1], [x + 1, z], [x, z]]) { g.pos.push(ox + cx, 0, oz + cz); g.nor.push(0, 1, 0); const t = uv(cx - o.x, cz - o.z); g.uv.push(t[0], t[1]); const c = sh(cx, cz); g.col.push(c[0], c[1], c[2]) }
    }
  }
}

// ---- furniture: everything 1.1 m high, on whole cells

export type PropKind = 'crate' | 'crates' | 'console' | 'generator' | 'tanks' | 'rack' | 'barricrate'
export type Prop = { kind: PropKind; x: number; z: number }
/** cells each piece fills, west to east and north to south */
export const PROP_SIZE: Record<PropKind, readonly [number, number]> = { crate: [1, 1], crates: [2, 1], barricrate: [1, 2], console: [3, 1], generator: [3, 2], tanks: [2, 2], rack: [3, 1] }

function crate(kit: Kit, x: number, z: number, w: number, d: number, h: number, body: RGB, lid: RGB, yaw = 0, y = 0): void {
  box(kit, x, y, z, w, h * 0.78, d, body, { bevel: 0.03, yaw, foot: y ? 0.85 : 0.5 })
  box(kit, x, y + h * 0.78, z, w + 0.04, h * 0.22, d + 0.04, lid, { bevel: 0.045, yaw, foot: 0.7 })
  const c = Math.cos(yaw), s = Math.sin(yaw), P = (a: number, b: number): [number, number] => [x + a * c + b * s, z - a * s + b * c]
  for (const k of [-0.3, 0.3]) { const q = P(k * w, 0); box(kit, q[0], y + 0.02, q[1], 0.07, h + 0.005, d + 0.07, PAINT.metal, { yaw, top: mul(PAINT.metal, 1.15), foot: 0.6 }) } // straps
  const q = P(0, d / 2 + 0.03); box(kit, q[0], y + h * 0.66, q[1], 0.16, 0.16, 0.04, PAINT.trim, { yaw }) // latch
}
export function prop(kit: Kit, o: Prop, ox: number, oz: number): void {
  const [w, d] = PROP_SIZE[o.kind], X = ox + o.x + w / 2, Z = oz + o.z + d / 2, H = COVER_H
  if (o.kind === 'crate') crate(kit, X, Z, 0.9, 0.9, H, ...(rnd(o.x, o.z) < 0.5 ? [PAINT.crate, PAINT.crateLid] as const : [PAINT.crate2, PAINT.crate2Lid] as const))
  else if (o.kind === 'crates') { crate(kit, X - 0.5, Z, 0.92, 0.88, H, PAINT.crate, PAINT.crateLid); crate(kit, X + 0.5, Z + 0.04, 0.84, 0.8, H * 0.55, PAINT.crate2, PAINT.crate2Lid); crate(kit, X + 0.5, Z, 0.78, 0.6, H * 0.45, PAINT.crate, PAINT.crateLid, 0.1, H * 0.55) }
  else if (o.kind === 'barricrate') crate(kit, X, Z, 0.88, 1.86, H, PAINT.crate2, PAINT.crate2Lid)
  else if (o.kind === 'console') { // operator stands south of it, screens toward him
    box(kit, X, 0, Z - 0.06, 2.9, 0.72, 0.74, PAINT.desk, { bevel: 0.03, foot: 0.5, top: PAINT.deskTop })
    box(kit, X, 0.72, Z - 0.3, 2.9, 0.38, 0.3, PAINT.desk, { bevel: 0.03, lean: 0.25, top: PAINT.deskTop })
    for (let i = 0; i < 3; i++) {
      const c = X - 0.95 + i * 0.95, y0 = 0.76, y1 = 1.03, lz = (y: number) => Z - 0.15 - 0.25 * (y - 0.72)
      quad(kit, 'steel', [c - 0.38, y0 - 0.02, lz(y0) + 0.008], [c + 0.38, y0 - 0.02, lz(y0) + 0.008], [c + 0.38, y1 + 0.02, lz(y1) + 0.008], [c - 0.38, y1 + 0.02, lz(y1) + 0.008], PAINT.dark)
      const g = hex(i === 1 ? '#5c7264' : '#4c6258'), g2 = mul(g, 0.6)
      quad(kit, 'glow', [c - 0.33, y0 + 0.01, lz(y0) + 0.014], [c + 0.33, y0 + 0.01, lz(y0) + 0.014], [c + 0.33, y1 - 0.01, lz(y1) + 0.014], [c - 0.33, y1 - 0.01, lz(y1) + 0.014], g2, g2, g, g)
      for (let k = 0; k < 2; k++) box(kit, c, 0.72, Z + 0.02 + k * 0.13, 0.6 - k * 0.1, 0.035, 0.09, PAINT.dark, { top: mul(PAINT.dark, 2.4) }) // key rows
      box(kit, c + 0.4, 0.72, Z + 0.08, 0.06, 0.07, 0.16, i === 2 ? PAINT.trim : PAINT.metal)
      box(kit, c, 0.12, Z + 0.32, 0.78, 0.44, 0.03, mul(PAINT.desk, 0.85), { bevel: 0.012 })
    }
    for (const s of [-1, 1]) box(kit, X + s * 1.44, 0, Z - 0.05, 0.08, 0.86, 0.82, mul(PAINT.desk, 1.15), { top: PAINT.edge, foot: 0.55 })
  } else if (o.kind === 'generator') {
    box(kit, X, 0, Z, 2.9, 0.2, 1.84, PAINT.dark, { bevel: 0.04, top: PAINT.metal }) // skid
    box(kit, X - 0.45, 0.2, Z, 1.7, 0.72, 1.3, PAINT.engine, { bevel: 0.07, foot: 0.6, top: mul(PAINT.engine, 1.2) })
    for (let i = 0; i < 6; i++) box(kit, X - 1.1 + i * 0.26, 0.92, Z, 0.1, 0.16, 1.0, PAINT.metal, { top: mul(PAINT.metal, 1.25) }) // cooling fins
    rod(kit, [X + 0.5, 0.64, Z], [X + 1.3, 0.64, Z], 0.44, 14, PAINT.metal, PAINT.dark)
    for (const q of [0.62, 0.9, 1.18]) rod(kit, [X + q - 0.03, 0.64, Z], [X + q + 0.03, 0.64, Z], 0.47, 14, mul(PAINT.metal, 1.3))
    box(kit, X - 0.45, 0.42, Z + 0.67, 1.3, 0.3, 0.05, PAINT.dark); for (let i = 0; i < 5; i++) box(kit, X - 1.0 + i * 0.27, 0.44, Z + 0.7, 0.06, 0.26, 0.04, PAINT.metal)
    rod(kit, [X - 1.05, 0.5, Z - 0.76], [X + 0.9, 0.5, Z - 0.76], 0.1, 8, PAINT.rust); rod(kit, [X + 0.9, 0.5, Z - 0.76], [X + 0.9, 1.1, Z - 0.76], 0.1, 8, PAINT.rust, PAINT.dark)
    for (const s of [-1, 1]) box(kit, X + s * 1.38, 0.2, Z, 0.1, 0.07, 1.7, PAINT.trim)
  } else if (o.kind === 'tanks') {
    for (const s of [-0.48, 0.48]) {
      const z = Z + s; rod(kit, [X - 0.78, 0.62, z], [X + 0.78, 0.62, z], 0.43, 14, PAINT.tank, PAINT.metal); rod(kit, [X - 0.9, 0.62, z], [X - 0.78, 0.62, z], 0.27, 14, PAINT.metal, PAINT.metal, 'steel', 0.43); rod(kit, [X + 0.78, 0.62, z], [X + 0.9, 0.62, z], 0.43, 14, PAINT.metal, PAINT.metal, 'steel', 0.27)
      for (const q of [-0.5, 0.5]) { rod(kit, [X + q - 0.04, 0.62, z], [X + q + 0.04, 0.62, z], 0.455, 14, PAINT.trim); box(kit, X + q, 0, z, 0.14, 0.4, 0.86, PAINT.dark) }
      rod(kit, [X, 1.0, z], [X, 1.12, z], 0.08, 8, PAINT.metal)
    }
    rod(kit, [X, 1.08, Z - 0.48], [X, 1.08, Z + 0.48], 0.04, 6, PAINT.rust)
  } else { // rack: shelves of cases
    for (const s of [-1, 1]) for (const q of [-1, 1]) box(kit, X + s * 1.42, 0, Z + q * 0.36, 0.08, H, 0.08, PAINT.metal)
    for (const y of [0.12, 0.62]) box(kit, X, y, Z, 2.88, 0.05, 0.8, PAINT.metal, { top: mul(PAINT.metal, 0.8) })
    for (let r = 0; r < 2; r++) for (let i = 0; i < 4; i++) { const k = rnd(o.x + i, o.z, r); if (k < 0.15) continue; const t = k < 0.5 ? PAINT.crate : k < 0.8 ? PAINT.crate2 : PAINT.desk; box(kit, X - 1.05 + i * 0.7, r ? 0.67 : 0.17, Z + 0.02, 0.54 + k * 0.08, r ? 0.3 + k * 0.08 : 0.34, 0.62, t, { bevel: 0.03, top: mul(t, 1.3) }); box(kit, X - 1.05 + i * 0.7, r ? 0.78 : 0.28, Z + 0.34, 0.18, 0.05, 0.03, PAINT.dark) }
  }
}

// ---- ground and rocks

/** a ball of triangles, each cut in four `steps` times */
export function ball(steps: number): [V3[], number[][]] {
  const t = (1 + Math.sqrt(5)) / 2
  let v: V3[] = ([[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]] as V3[]).map(unit)
  let f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]]
  for (let s = 0; s < steps; s++) { const mid = new Map<string, number>(), m = (a: number, b: number) => { const k = a < b ? `${a},${b}` : `${b},${a}`; let i = mid.get(k); if (i === undefined) { i = v.length; v.push(unit([v[a][0] + v[b][0], v[a][1] + v[b][1], v[a][2] + v[b][2]])); mid.set(k, i) } return i }; f = f.flatMap(([a, b, c]) => { const p = m(a, b), q = m(b, c), w = m(c, a); return [[a, p, w], [b, q, p], [c, w, q], [p, q, w]] }) }
  return [v, f]
}
/** A cracked boulder that fills the cells it stops you in: `reach` is how far it goes each way. */
export function boulder(kit: Kit, x: number, z: number, reach: (a: number) => number, high: number, seed: number, steps = 2, flat = 0): void {
  const [dir, f] = ball(steps), col = hex('#786c60', GROUND_AVG)
  const cuts = Array.from({ length: 8 }, (_, i) => { const a = rnd(seed, i, 1) * 6.283, y = 0.25 + rnd(seed, i, 2) * 0.9; return { n: unit([Math.cos(a), y, Math.sin(a)]), d: 0.78 + rnd(seed, i, 3) * 0.14 }; })
  const cut = dir.map((p, i) => { let k = 1; for (const q of cuts) { const o = p[0] * q.n[0] + p[1] * q.n[1] + p[2] * q.n[2]; if (o * k > q.d) k = q.d / o; } k *= 0.975 + rnd(seed, i, 7) * 0.05; return [p[0] * k, p[1] * k, p[2] * k] as V3; })
  const top = Math.max(...cut.map((p) => p[1]))
  const v = cut.map((p): V3 => {
    const h = Math.min(1, Math.hypot(p[0], p[2])), y = p[1] / top, k = (reach(Math.atan2(p[2], p[0])) * h ** 0.6) / (h || 1)
    return [x + p[0] * k, y < 0 ? y * 0.3 : y ** 0.6 * high, z + p[2] * k]
  })
  const shade = (p: V3, ny: number, k: number) => mul(col, (0.55 + 0.45 * Math.min(1, Math.max(0, p[1] / 0.8))) * (0.9 + 0.18 * Math.max(0, ny)) * k)
  if (flat) { // cover you can shoot over: its top broken off level, the break pale with dust
    const rim: [V3, V3][] = [], pale = hex('#948775', GROUND_AVG)
    for (const [a, b, c] of f) {
      const p = [v[a], v[b], v[c]], n = unit(cross(sub(p[1], p[0]), sub(p[2], p[0]))), k = 0.94 + rnd(seed, a, b) * 0.1, keep: V3[] = [], on: V3[] = []
      for (let i = 0; i < 3; i++) {
        const s = p[i], e = p[(i + 1) % 3]
        if (s[1] <= flat) keep.push(s)
        if (s[1] <= flat !== e[1] <= flat) { const t = (flat - s[1]) / (e[1] - s[1]), q: V3 = [s[0] + (e[0] - s[0]) * t, flat, s[2] + (e[2] - s[2]) * t]; keep.push(q); on.push(q); }
      }
      if (keep.every((q) => q[1] < -0.04)) continue
      for (let i = 1; i + 1 < keep.length; i++) tri(kit, 'ground', keep[0], keep[i], keep[i + 1], shade(keep[0], n[1], k), shade(keep[i], n[1], k), shade(keep[i + 1], n[1], k))
      if (on.length === 2) rim.push(on as [V3, V3])
    }
    const at = (i: number) => rim.reduce((t, q) => t + q[0][i] + q[1][i], 0) / (2 * rim.length), mid: V3 = [at(0), flat, at(2)]
    for (const [p, q] of rim) { const up = (p[2] - mid[2]) * (q[0] - mid[0]) - (p[0] - mid[0]) * (q[2] - mid[2]) > 0, [s, e] = up ? [p, q] : [q, p], k = 0.95 + 0.08 * rnd(seed, Math.round(p[0] * 50), Math.round(p[2] * 50)); tri(kit, 'ground', mid, s, e, pale, mul(pale, k), mul(pale, k)); }
    return
  }
  for (const [a, b, c] of f) {
    if (v[a][1] < -0.04 && v[b][1] < -0.04 && v[c][1] < -0.04) continue
    const n = unit(cross(sub(v[b], v[a]), sub(v[c], v[a]))), k = 0.94 + rnd(seed, a, b) * 0.1, sh = (p: V3) => shade(p, n[1], k)
    tri(kit, 'ground', v[a], v[b], v[c], sh(v[a]), sh(v[b]), sh(v[c]))
  }
}

/** A cracked boulder: a ball cut flat by a few planes, sunk in the ground, lighter than the dirt. */
export function rock(kit: Kit, x: number, z: number, r: number, seed: number, steps = 2): void {
  let [v, f] = ball(steps)
  const cuts = Array.from({ length: 9 }, (_, i) => { const a = rnd(seed, i, 1) * 6.283, y = rnd(seed, i, 2) * 1.3 - 0.25; return { n: unit([Math.cos(a), y, Math.sin(a)]), d: 0.62 + rnd(seed, i, 3) * 0.3 } })
  const sx = 0.85 + rnd(seed, 1) * 0.5, sz = 0.8 + rnd(seed, 2) * 0.45, sy = 0.62 + rnd(seed, 3) * 0.3, yaw = rnd(seed, 4) * 6.283, c = Math.cos(yaw), s = Math.sin(yaw)
  v = v.map((p, i) => { let k = 1; for (const q of cuts) { const o = p[0] * q.n[0] + p[1] * q.n[1] + p[2] * q.n[2]; if (o * k > q.d) k = q.d / o } k *= r * (0.97 + rnd(seed, i, 7) * 0.06); const a = p[0] * k * sx, b = p[2] * k * sz; return [x + a * c + b * s, p[1] * k * sy + r * 0.12, z - a * s + b * c] })
  const col = hex('#786c60', GROUND_AVG)
  for (const [a, b, d] of f) {
    if (v[a][1] < -0.05 && v[b][1] < -0.05 && v[d][1] < -0.05) continue
    const n = unit(cross(sub(v[b], v[a]), sub(v[d], v[a]))), sh = (p: V3) => mul(col, (0.55 + 0.45 * Math.min(1, Math.max(0, p[1] / (r * 0.5)))) * (0.9 + 0.16 * Math.max(0, n[1])) * (0.94 + rnd(seed, a, b) * 0.1))
    tri(kit, 'ground', v[a], v[b], v[d], sh(v[a]), sh(v[b]), sh(v[d]))
  }
}
/** open ground round the base, past everything the camera can reach */
export function ground(kit: Kit, x0: number, z0: number, x1: number, z1: number): void {
  const st = 5
  for (let z = z0; z < z1; z += st) for (let x = x0; x < x1; x += st) { const c = (a: number, b: number) => mul([1, 1, 1], 0.9 + rnd(a, b, 3) * 0.22); quad(kit, 'ground', [x, -0.03, z + st], [x + st, -0.03, z + st], [x + st, -0.03, z], [x, -0.03, z], c(x, z + st), c(x + st, z + st), c(x + st, z), c(x, z)) }
}

/** A base piece of any plan, its north-west corner at (ox, oz). */
export function buildBase(kit: Kit, p: Plan, props: readonly Prop[], ox = 0, oz = 0): Kit {
  floors(kit, p, ox, oz); walls(kit, p, ox, oz); fittings(kit, p, ox, oz); doorways(kit, p, ox, oz)
  for (const o of props) prop(kit, o, ox, oz)
  return kit
}

// ---- the first finished room (the Menagerie's, and the pattern for the maps)
export const ROOM: Plan = [
  '######====##################',
  '#................#,,,,,,,,,#',
  '#...ooo..........#,,,,,ooo,#',
  '#................#,,,,,ooo,#',
  '#................#,,,,,,,,,#',
  '#..............o.#,,,,,,,,,#',
  '#................=,,,,,,,,,#',
  '#................=,,,,,,,,,#',
  '#oo..............=,,,,,,,,,#',
  '#oo..........o...=,,,,,,,,,#',
  '#............o...#,,,,,,,,,#',
  '######...........#ooo,,,,,,#',
  '#................#####====##',
  '#......oo........#          ',
  '#................#          ',
  '#ooo.............#          ',
  '########====######          ',
]
export const ROOM_PROPS: readonly Prop[] = [
  { kind: 'console', x: 4, z: 2 }, { kind: 'generator', x: 23, z: 2 }, { kind: 'tanks', x: 1, z: 8 }, { kind: 'crate', x: 15, z: 5 },
  { kind: 'barricrate', x: 13, z: 9 }, { kind: 'crates', x: 7, z: 13 }, { kind: 'rack', x: 18, z: 11 }, { kind: 'rack', x: 1, z: 15 },
]
export const ROOM_AT = { x: -11, z: -8 } as const
/** where the flag's socket stands in the room, world metres */
export const FLAG_AT = { x: 0, z: -1.5 } as const
export const ROCKS: readonly (readonly [number, number, number])[] = [
  [-15.5, -5, 1.5], [-17.5, 2, 2.3], [-15, 6.5, 1.1], [-20, -10, 2.6], [-14, -12, 1.4], [-3, -14, 1.9], [6, -12.5, 1.1], [12, -15, 2.4], [21, -11, 1.7], [20.5, -2, 1.3], [23, 4, 2.5], [16, 9.5, 1.6], [11, 12, 1.1], [9.5, 7.6, 0.9], [20, 13, 2.2], [3, 14, 1.8], [-6, 13, 1.3], [-13, 13.5, 2.1], [-23, 8, 1.8], [-24, -3, 1.4], [25, -8, 1.2],
]
export function buildRoom(): Kit {
  const k = newKit()
  ground(k, -70, -55, 70, 55)
  ROCKS.forEach(([x, z, r], i) => { boulder(k, x, z, (a) => r * (0.94 + 0.08 * Math.cos(2 * a + i)), i % 2 ? 2.3 : COVER_H * 1.8, i * 7 + 3, 2, i % 2 ? 0 : COVER_H); rock(k, x + r * 1.15, z + r * 0.5, r * 0.4, i * 7 + 4); rock(k, x - r * 0.5, z + r * 1.1, r * 0.28, i * 7 + 5) })
  for (let i = 0; i < 90; i++) { const a = rnd(i, 1) * 6.283, d = 30 + rnd(i, 2) * 24; rock(k, Math.cos(a) * d * 1.25, Math.sin(a) * d, 1.2 + rnd(i, 3) * 2.4, 500 + i) } // the land beyond: never an empty edge
  return buildBase(k, ROOM, ROOM_PROPS, ROOM_AT.x, ROOM_AT.z)
}
