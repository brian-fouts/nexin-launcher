// Nexin Siege's second map, The Diggings: the landmarks its five places are known by, and their small relatives, so that
// any screen of a place tells which one it is (docs/art/nexin-siege.md "Bug Hunt", "Landmarks"). Plain triangles in the
// kit of siegeKitGeometry.ts. Relatives are flat on the floor, lie on walls or lean on them: nobody is stopped by one.
// A landmark fills its solid cells; a part `d` metres south of their north edge is at most `roof(d)` high, which hides
// nobody behind it more than a wall does.
import { PAINT, WALL_H, box, cross, hex, mul, quad, rnd, rod, sub, tri, unit, type Kit, type RGB, type V3 } from './siegeKitGeometry'

export type LandKind = 'crane' | 'silo'
/** x, z, width, depth in cells */
type Rect = readonly [number, number, number, number]
export const roof = (d: number): number => 1.45 + 1.7 * d

const S = (h: string) => hex(h, 0.61), G = (h: string) => hex(h, hex('#4d4137')) // for the steel, for the ground's stone
const YELLOW = S('#a07a33'), WORN = S('#bda26c'), FADED = S('#7f673e'), RUST = S('#5f4433'), ROPE = S('#686b69'), GLASS = S('#1d2629')
const SHELL = S('#918d7c'), RIM = S('#b9b4a0'), INNER = S('#4a453c'), HOOP = S('#684633'), ORE = G('#7c5c33'), ORE2 = G('#9a7a49'), SPOIL = G('#54463a')
const lerp = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]

// ---- what both are made of

/** paint on old steel: mostly sound, here and there faded or rusted through */
const coat = (s: number, i: number): RGB => { const r = rnd(s, i, 71); return mul(r < 0.5 ? YELLOW : r < 0.78 ? FADED : RUST, 0.82 + 0.3 * rnd(s, i, 72)) }
/** A lattice boom from `a` to `b`: four chords and crossed bars on its top and sides. `w` and `h` at each end, `h` is upward. */
function lattice(kit: Kit, a: V3, b: V3, w: readonly [number, number], h: readonly [number, number], bays: number, seed: number, t = 0.07): void {
  const d = unit(sub(b, a)), side = unit(cross(d, [0, 1, 0])), up = unit(cross(side, d))
  const P = (q: number, s: number, u: number): V3 => { const c = lerp(a, b, q), W = (w[0] + (w[1] - w[0]) * q) / 2, H = h[0] + (h[1] - h[0]) * q; return [c[0] + side[0] * s * W + up[0] * u * H, c[1] + side[1] * s * W + up[1] * u * H, c[2] + side[2] * s * W + up[2] * u * H] }
  for (const s of [-1, 1]) for (const u of [0, 1]) for (let i = 0; i < bays; i++) rod(kit, P(i / bays, s, u), P((i + 1) / bays, s, u), t, 5, mul(rnd(seed, i, s + u * 3 + 20) < 0.24 ? RUST : u ? YELLOW : FADED, 0.9 + 0.2 * rnd(seed, i, s + 30)), WORN)
  let n = 0; const bar = (p: V3, q: V3, r = t * 0.62) => rod(kit, p, q, r, 4, coat(seed, n++), WORN)
  for (let i = 0; i <= bays; i++) { bar(P(i / bays, -1, 1), P(i / bays, 1, 1)); for (const s of [-1, 1]) bar(P(i / bays, s, 0), P(i / bays, s, 1)) }
  for (let i = 0; i < bays; i++) {
    const p = i / bays, q = (i + 1) / bays
    bar(P(p, -1, 1), P(q, 1, 1)); bar(P(p, 1, 1), P(q, -1, 1), t * 0.5)
    for (const s of [-1, 1]) { const k = i % 2; bar(P(p, s, k), P(q, s, 1 - k)) }
  }
}
/** A length of boom pressed flat on the floor: bent out of true, some of its bars gone. */
function crushed(kit: Kit, a: V3, b: V3, w0: number, w1: number, bays: number, seed: number, t = 0.05): void {
  const d = unit(sub(b, a)), side: V3 = [-d[2], 0, d[0]], bow = (rnd(seed, 1) - 0.5) * 0.5
  const P = (i: number, s: number): V3 => { const q = i / bays, c = lerp(a, b, q), k = s * (w0 + (w1 - w0) * q) * (0.42 + 0.16 * rnd(seed, i, s + 3)) + bow * 4 * q * (1 - q), e = (rnd(seed, i, s + 8) - 0.5) * 0.16; return [c[0] + side[0] * k + d[0] * e, c[1] + 0.03 * rnd(seed, i, s + 5), c[2] + side[2] * k + d[2] * e] }
  let n = 0; const bar = (p: V3, q: V3, r: number) => rod(kit, p, q, r, 4, coat(seed, n++), WORN)
  for (let i = 0; i <= bays; i++) if (rnd(seed, i, 12) > 0.12) bar(P(i, -1), P(i, 1), t * 0.7)
  for (let i = 0; i < bays; i++) { for (const s of [-1, 1]) bar(P(i, s), P(i + 1, s), t); if (rnd(seed, i, 13) > 0.15) bar(P(i, -1), P(i + 1, 1), t * 0.62); if (rnd(seed, i, 14) > 0.35) bar(P(i, 1), P(i + 1, -1), t * 0.55) }
  for (const s of [-1, 1]) { const p = P(bays, s); rod(kit, p, [p[0] + d[0] * (0.15 + 0.3 * rnd(seed, s + 3, 15)), 0.05, p[2] + d[2] * 0.2 + s * 0.1], t * 0.8, 4, RUST, WORN) } // torn ends
}
/** Rust and grime eating into a level sheet, as a ragged patch just over it. */
function stain(kit: Kit, x: number, y: number, z: number, r: number, seed: number, c: RGB = RUST): void {
  const n = 9, P = (i: number, k: number): V3 => { const a = (i / n) * 6.283, q = r * k * (0.5 + 0.8 * rnd(seed, i % n, 41)); return [x + Math.cos(a) * q * 1.3, y, z + Math.sin(a) * q] }
  for (let i = 0; i < n; i++) tri(kit, 'steel', P(i + 1, 1), P(i, 1), [x, y, z], mul(c, 1.15), mul(c, 1.15), mul(c, 0.7))
}
/** A steel rope through these places, slack between them. */
function rope(kit: Kit, at: readonly V3[], r = 0.04): void {
  const g = (i: number) => at[Math.max(0, Math.min(at.length - 1, i))], f = (i: number, t: number): V3 => [0, 1, 2].map((k) => { const [a, b, c, d] = [g(i - 1)[k], g(i)[k], g(i + 1)[k], g(i + 2)[k]]; return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a))) }) as unknown as V3
  for (let i = 0; i + 1 < at.length; i++) { const n = Math.max(2, Math.ceil(Math.hypot(g(i + 1)[0] - g(i)[0], g(i + 1)[2] - g(i)[2]) / 0.45)); for (let k = 0; k < n; k++) rod(kit, f(i, k / n), f(i, (k + 1) / n), r, 5, mul(ROPE, k % 2 ? 0.8 : 0.95)) }
}
/** A grooved pulley wheel, `n` its axis. */
function sheave(kit: Kit, c: V3, n: V3, r: number, w: number, paint: RGB = PAINT.metal): void {
  const q = (k: number): V3 => [c[0] + n[0] * k, c[1] + n[1] * k, c[2] + n[2] * k]
  rod(kit, q(-w / 2), q(-w / 5), r, 16, paint, mul(paint, 1.2)); rod(kit, q(-w / 5), q(w / 5), r * 0.84, 16, PAINT.dark); rod(kit, q(w / 5), q(w / 2), r, 16, paint, mul(paint, 1.2))
  rod(kit, q(-w / 2 - 0.015), q(w / 2 + 0.015), r * 0.66, 12, PAINT.dark, mul(PAINT.dark, 1.5)); rod(kit, q(-w / 2 - 0.05), q(w / 2 + 0.05), r * 0.26, 8, paint, WORN)
}
/** Floor plates torn up by what fell on them, ankle high: where a landmark begins to stop you. */
function wreckage(kit: Kit, [x, z, w, d]: Rect, seed: number): void {
  box(kit, x + w / 2, 0, z + d / 2, w - 0.04, 0.16, d - 0.04, PAINT.dark, { foot: 0.7 })
  for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) { const k = rnd(seed, i, j); box(kit, x + i + 0.5 + (i ? (i === w - 1 ? -0.02 : 0) : 0.02), 0.1, z + j + 0.5, 0.94, 0.12 + 0.1 * k, 0.94, mul(PAINT.plinth, 0.75 + 0.4 * k), { bevel: 0.03, yaw: (rnd(seed, i, j + 9) - 0.5) * 0.1, top: mul(PAINT.plinthTop, 0.7 + 0.35 * rnd(seed, j, i + 5)) }) }
}
/** A block whose eight corners are given: bottom then top, each anticlockwise from the south-west. */
function slab(kit: Kit, p: readonly V3[], c: RGB, top: RGB = c): void {
  for (let i = 0; i < 4; i++) { const k = (i + 1) % 4; quad(kit, 'steel', p[i], p[k], p[k + 4], p[i + 4], mul(c, 0.6), mul(c, 0.6), c, c) }
  quad(kit, 'steel', p[4], p[5], p[6], p[7], top)
  for (let i = 0; i < 4; i++) rod(kit, p[i + 4], p[((i + 1) % 4) + 4], 0.025, 4, mul(top, 1.35)) // its worn edges
}
/** lumps of ore or rubble lying about, thickest in the middle */
function lumps(kit: Kit, x: number, z: number, rx: number, rz: number, n: number, seed: number, y = 0, size = 0.09, a: RGB = ORE, b: RGB = ORE2): void {
  for (let i = 0; i < n; i++) {
    const q = rnd(seed, i, 61) * 6.283, d = rnd(seed, i, 62) ** 0.8, s = size * (0.5 + rnd(seed, i, 63)), px = x + Math.cos(q) * d * rx, pz = z + Math.sin(q) * d * rz, c = rnd(seed, i, 64) < 0.5 ? a : b, k = 4, t = rnd(seed, i, 65) * 3
    const P = (j: number): V3 => { const e = t + (j / k) * 6.283, w = s * (0.75 + 0.5 * rnd(seed, i, 66 + (j % k))); return [px + Math.cos(e) * w, y - 0.01, pz + Math.sin(e) * w] }, top: V3 = [px + s * 0.2, y + s * 0.95, pz - s * 0.15]
    for (let j = 0; j < k; j++) tri(kit, 'ground', P(j + 1), P(j), top, mul(c, 0.55), mul(c, 0.55), mul(c, 1.1))
  }
}

// ---- the Fallen Crane

/** The boom lies along its block, the crushed house at the west end, and goes on past it flattened on the floor. */
function crane(kit: Kit, at: Rect): void {
  const [x, z, w] = at, n = z + 0.62, s = z + at[3] - 0.07, m = (n + s) / 2
  wreckage(kit, at, 3)
  // the house, thrown on its side: slats, a caved-in corner, its counterweight, the rope drum
  slab(kit, [[x + 0.55, 0.15, s], [x + 2.15, 0.15, s], [x + 2.2, 0.15, n], [x + 0.5, 0.15, n], [x + 0.6, 1.72, s - 0.12], [x + 2.1, 2.02, s - 0.05], [x + 2.2, 2.28, n + 0.05], [x + 0.55, 2.12, n + 0.04]], YELLOW, mul(YELLOW, 1.1))
  for (let i = 0; i < 6; i++) { const q = x + 0.78 + i * 0.2; box(kit, q, 0.62, s + 0.005, 0.11, 0.75, 0.05, PAINT.dark) }
  box(kit, x + 1.35, 0.35, s + 0.005, 1.45, 0.16, 0.04, RUST)
  for (let i = 0; i < 3; i++) box(kit, x + 0.18 + i * 0.15, 0.2, m + 0.02 * i, 0.13, 1.72 + 0.1 * i, s - n - 0.06 * i, S('#4b5052'), { bevel: 0.03, top: S('#7c8284'), foot: 0.6 })
  const dz = m + 0.06, dy = 2.18
  for (const q of [n + 0.16, s - 0.16]) rod(kit, [x + 1.25, dy, q - 0.05], [x + 1.25, dy, q + 0.05], 0.47, 16, FADED, YELLOW)
  rod(kit, [x + 1.25, dy, n + 0.2], [x + 1.25, dy, s - 0.2], 0.3, 14, mul(ROPE, 0.5)); for (let i = 0; i < 9; i++) rod(kit, [x + 1.25, dy, n + 0.25 + i * 0.1], [x + 1.25, dy, n + 0.32 + i * 0.1], 0.36, 14, mul(ROPE, i % 2 ? 0.85 : 1.05))
  // the cab, squashed under the foot of the boom: frames, black windows, one pane starred
  const c0 = x + 2.2, c1 = x + 3.15
  slab(kit, [[c0, 0.15, s], [c1, 0.15, s + 0.02], [c1 + 0.05, 0.15, m], [c0, 0.15, m], [c0 + 0.05, 1.62, s - 0.03], [c1 - 0.08, 1.3, s - 0.02], [c1 - 0.05, 1.62, m], [c0 + 0.05, 1.86, m]], YELLOW, mul(YELLOW, 1.1))
  quad(kit, 'steel', [c0 + 0.14, 0.75, s + 0.012], [c1 - 0.1, 0.72, s + 0.03], [c1 - 0.16, 1.2, s + 0.02], [c0 + 0.16, 1.44, s + 0.0], GLASS)
  quad(kit, 'steel', [c0 + 0.17, 1.64, s - 0.13], [c1 - 0.18, 1.37, s - 0.12], [c1 - 0.16, 1.62, m + 0.1], [c0 + 0.17, 1.84, m + 0.1], mul(GLASS, 1.2))
  for (let i = 0; i < 5; i++) { const a = i * 1.3 + 0.4; rod(kit, [c0 + 0.42, 1.67, s - 0.38], [c0 + 0.42 + Math.cos(a) * 0.24, 1.67 - Math.cos(a) * 0.05, s - 0.38 + Math.sin(a) * 0.17], 0.008, 3, S('#b9c0bf')) }
  // the frame that carried the ropes, bent over
  const top: V3 = [x + 2.75, 3.05, m + 0.2]
  for (const q of [n + 0.12, s - 0.1]) { rod(kit, [x + 2.0, 2.0, q], [top[0], top[1], m + 0.2 + (q - m) * 0.45], 0.075, 6, YELLOW, WORN); rod(kit, [x + 3.1, 1.7, q], [top[0], top[1], m + 0.2 + (q - m) * 0.45], 0.06, 6, FADED, WORN) }
  sheave(kit, top, [0, 0, 1], 0.26, 0.34)
  // the boom: what stops a shot is the dark wreck inside it
  const b0 = x + 2.9, b1 = x + w - 0.12
  box(kit, (b0 + b1) / 2 + 0.1, 0.15, m, b1 - b0 - 0.3, 1.0, s - n - 0.34, mul(PAINT.dark, 0.9), { bevel: 0.1, foot: 0.7, top: mul(PAINT.dark, 1.2) })
  lattice(kit, [b0, 0.32, m], [b1, 0.26, m + 0.04], [s - n, s - n - 0.18], [1.72, 1.66], 4, 11, 0.085)
  for (const k of [-0.22, 0.24]) rope(kit, [[x + 1.5, dy + 0.3, dz + k], [top[0], top[1] + 0.27, top[2] + k * 0.3], [b0 + 1.1, 2.2, m + k], [b1 - 0.1, 2.05, m + k * 1.4]], 0.032)
  // torn off and pressed flat: on through the yard, to the pulleys at its tip
  crushed(kit, [x + w + 0.1, 0.05, m + 0.05], [x + w + 2.0, 0.05, m + 0.4], 1.25, 1.05, 2, 12, 0.06)
  crushed(kit, [x + w + 2.2, 0.05, m + 0.35], [x + w + 4.5, 0.05, m + 0.1], 1.0, 0.6, 3, 13, 0.06)
  for (const k of [-0.24, 0.24]) sheave(kit, [x + w + 4.8, 0.07, m + 0.08 + k], [0, 1, 0], 0.26, 0.09)
  hook(kit, x + w - 0.9, z + at[3] + 1.0, 0.9)
  stain(kit, x + 0.95, 2.21, n + 0.3, 0.3, 4); stain(kit, x + 1.85, 2.13, s - 0.4, 0.3, 5); stain(kit, x + w + 2.6, 0.012, m + 1.0, 0.9, 6, PAINT.dark); stain(kit, x + 2.6, 0.012, z + at[3] + 0.7, 0.8, 7, PAINT.dark)
}
/** The crane's block and hook, lying flat: a yellow cheek with black bars, and the hook as long as an arm. */
function hook(kit: Kit, x: number, z: number, yaw: number, k = 1.25): void {
  const c = Math.cos(yaw), s = Math.sin(yaw), P = (a: number, b: number, y: number): V3 => [x + (a * c + b * s) * k, y, z + (b * c - a * s) * k]
  const cheek = [[-0.36, -0.55], [0.36, -0.55], [0.42, -0.1], [0.2, 0.32], [-0.2, 0.32], [-0.42, -0.1]]
  for (let i = 0; i < 6; i++) { const a = cheek[(i + 1) % 6], b = cheek[i]; tri(kit, 'steel', P(a[0], a[1], 0.11), P(b[0], b[1], 0.11), P(0, -0.1, 0.11), FADED, FADED, YELLOW); quad(kit, 'steel', P(b[0], b[1], 0), P(a[0], a[1], 0), P(a[0], a[1], 0.11), P(b[0], b[1], 0.11), mul(FADED, 0.7)) }
  for (const q of [-0.42, -0.2]) quad(kit, 'steel', P(-0.36, q + 0.1, 0.114), P(0.36, q + 0.1, 0.114), P(0.36, q, 0.114), P(-0.36, q, 0.114), PAINT.dark)
  rod(kit, P(0, 0.06, 0.1), P(0, 0.06, 0.15), 0.13 * k, 10, PAINT.metal, WORN)
  const h: [number, number][] = [[0, 0.3], [0, 0.55], [-0.2, 0.72], [-0.26, 0.98], [-0.08, 1.2], [0.2, 1.18], [0.34, 0.96], [0.3, 0.8]], r = [0.07, 0.08, 0.1, 0.12, 0.12, 0.1, 0.07, 0.03]
  for (let i = 0; i + 1 < h.length; i++) rod(kit, P(h[i][0], h[i][1], 0.06), P(h[i + 1][0], h[i + 1][1], 0.06), r[i] * k * 0.8, 7, S('#5d6366'), S('#8d9395'), 'steel', r[i + 1] * k * 0.8)
}
/** Two flanged wheels on their axle box, tipped against a wall on the west (+1) or east (-1) of them. */
function bogie(kit: Kit, x: number, z: number, side: number): void {
  for (const q of [-0.62, 0.62]) {
    const c: V3 = [x + side * 0.2, 0.55, z + q], n: V3 = unit([side, 0.28, 0])
    const P = (k: number): V3 => [c[0] + n[0] * k, c[1] + n[1] * k, c[2] + n[2] * k]
    rod(kit, P(-0.09), P(0), 0.54, 18, mul(PAINT.metal, 0.8), PAINT.metal); rod(kit, P(0), P(0.07), 0.45, 18, S('#8f9492'), mul(PAINT.metal, 0.9)); rod(kit, P(0.06), P(0.1), 0.3, 12, RUST, RUST); rod(kit, P(0.06), P(0.16), 0.13, 8, FADED, WORN)
  }
  box(kit, x + side * 0.08, 0.86, z, 0.16, 0.24, 2.0, YELLOW, { bevel: 0.03, top: WORN }); box(kit, x + side * 0.12, 1.1, z, 0.1, 0.2, 0.7, FADED, { bevel: 0.02, top: YELLOW })
}

// ---- the Split Silo

/** One half of the tank: a round back with what is left of its roof, two straight sides, and the tear, which faces `open`. */
function silo(kit: Kit, at: Rect, open: 1 | -1, seed: number): void {
  const [x, z, w, d] = at, z0 = z + 0.58, z1 = z + d - 0.08, cz = (z0 + z1) / 2, R = (z1 - z0) / 2, back = open > 0 ? x + 0.08 : x + w - 0.08, cx = back + open * R, edge = open > 0 ? x + w - 0.1 : x + 0.1, L = Math.abs(edge - cx)
  // heaped earth and ore at its foot: where it begins to stop you
  for (let i = 0; i < 40; i++) { const t = (i / 40) * 2 * (w + d), side = t < w ? 0 : t < w + d ? 1 : t < 2 * w + d ? 2 : 3, k = side === 0 ? t : side === 1 ? t - w : side === 2 ? t - w - d : t - 2 * w - d, [px, pz] = [[x + k, z + 0.22], [x + w - 0.22, z + k], [x + w - k, z + d - 0.2], [x + 0.22, z + d - k]][side]; lumps(kit, px, pz, 0.3, 0.3, 4, seed * 100 + i, 0, 0.2, SPOIL, mul(SPOIL, 0.8)) }
  quad(kit, 'ground', [x, 0.05, z + d], [x + w, 0.05, z + d], [x + w, 0.05, z], [x, 0.05, z], mul(SPOIL, 0.8))
  // the wall's way: in along the north side, round the back, out along the south side; `u` in metres
  const arc = Math.PI * R, all = 2 * L + arc
  const way = (u: number, r = R): [number, number] => u < L ? [edge - open * u, cz - r] : u < L + arc ? [cx - open * Math.sin((u - L) / R) * r, cz - Math.cos((u - L) / R) * r] : [cx + open * (u - L - arc), cz + r]
  const H = (u: number) => { const e = Math.min(u, all - u), north = u < all / 2, jag = 0.28 * rnd(seed, Math.round(u * 3), 5); return 2.36 - (e < 1.1 ? (1.1 - e) * (north ? 0.17 : 0.42) + jag * (1 - e / 1.1) : 0) }
  const N = 46, us = Array.from({ length: N + 1 }, (_, i) => (i / N) * all), T = 0.06
  for (let i = 0; i < N; i++) {
    const a = us[i], b = us[i + 1], P = (u: number, y: number, r = R): V3 => { const q = way(u, r); return [q[0], y, q[1]] }, k = 0.9 + 0.18 * rnd(seed, i >> 2, 3), f = (c: V3, e: V3, g: V3, h: V3, c0: RGB, c1: RGB) => open > 0 ? quad(kit, 'steel', c, e, g, h, c0, c0, c1, c1) : quad(kit, 'steel', e, c, h, g, c0, c0, c1, c1)
    // outside: sound plate above, rust creeping up from the ground
    f(P(a, 0), P(b, 0), P(b, 0.75), P(a, 0.75), mul(HOOP, 0.6), mul(SHELL, 0.72 * k)); f(P(a, 0.75), P(b, 0.75), P(b, H(b)), P(a, H(a)), mul(SHELL, 0.72 * k), mul(SHELL, k))
    f(P(b, 0.6, R - T), P(a, 0.6, R - T), P(a, H(a), R - T), P(b, H(b), R - T), mul(INNER, 0.6), INNER)
    f(P(a, H(a)), P(b, H(b)), P(b, H(b), R - T - 0.04), P(a, H(a), R - T - 0.04), RIM, RIM)
    for (const y of [0.62, 1.3, 1.95]) if (Math.min(H(a), H(b)) > y + 0.12) { f(P(a, y, R + 0.035), P(b, y, R + 0.035), P(b, y + 0.11, R + 0.035), P(a, y + 0.11, R + 0.035), HOOP, mul(HOOP, 1.2)); f(P(a, y + 0.11, R + 0.035), P(b, y + 0.11, R + 0.035), P(b, y + 0.11, R), P(a, y + 0.11, R), mul(HOOP, 1.7), mul(HOOP, 1.7)) }
    if (i % 2) for (const y of [0.52, 0.8, 1.2, 1.48, 1.85, 2.13]) if (H(a) > y + 0.1) { const [q, r] = way(a, R + 0.015); box(kit, q, y, r, 0.055, 0.055, 0.055, mul(SHELL, 0.7), { top: RIM }) }
  }
  // what is left of the roof: a shallow cone over the round back, its ribs, the hatch, torn off across the middle
  const M = 14, peak: V3 = [cx, 2.92, cz]
  for (let i = 0; i < M; i++) {
    const A = L + (i / M) * arc, B = L + ((i + 1) / M) * arc, p = way(A, R + 0.05), q = way(B, R + 0.05), a: V3 = [p[0], 2.38, p[1]], b: V3 = [q[0], 2.38, q[1]], c = mul(SHELL, 0.98 + 0.16 * rnd(seed, i, 8)), lost = i === (open > 0 ? 9 : 3)
    const a2 = lerp(a, peak, 0.66), b2 = lerp(b, peak, 0.66); if (lost) { quad(kit, 'steel', ...(open > 0 ? [a, b, b2, a2] as const : [b, a, a2, b2] as const), mul(PAINT.dark, 0.7)); continue }
    quad(kit, 'steel', ...(open > 0 ? [a, b, b2, a2] as const : [b, a, a2, b2] as const), c, c, mul(c, 1.1), mul(c, 1.1)); rod(kit, [a[0], a[1] + 0.02, a[2]], [a2[0], a2[1] + 0.02, a2[2]], 0.035, 4, mul(SHELL, 0.7), RIM)
    tri(kit, 'steel', ...(open > 0 ? [a2, b2, peak] as const : [b2, a2, peak] as const), mul(SHELL, 0.8))
  }
  for (let i = 0; i < 6; i++) { // the roof's torn edge hangs over the ore
    const v0 = z0 + 0.06 + (i / 6) * (z1 - z0 - 0.12), v1 = z0 + 0.06 + ((i + 1) / 6) * (z1 - z0 - 0.12), y = (v: number) => 2.38 + 0.54 * Math.max(0, 1 - Math.abs(v - cz) / R), out = 0.15 + 0.6 * rnd(seed, i, 17), t: V3 = [cx + open * out, y((v0 + v1) / 2) - out * 0.45, v0 + (v1 - v0) * rnd(seed, i, 18)], a: V3 = [cx, y(v0), v0], b: V3 = [cx, y(v1), v1]
    if (open > 0) tri(kit, 'steel', a, b, t, SHELL, SHELL, HOOP); else tri(kit, 'steel', b, a, t, SHELL, SHELL, HOOP)
  }
  for (let i = 0; i < 4; i++) { const q = 0.5 + i * 0.7 + 0.3 * rnd(seed, i, 19), k = R * 0.62; stain(kit, cx - open * Math.sin(q) * k, 2.38 + 0.54 * 0.42 + 0.03, cz - Math.cos(q) * k, 0.16, seed * 20 + i, HOOP) }
  rod(kit, [cx - open * 0.5, 2.7, cz], [cx - open * 0.5, 3.02, cz], 0.36, 14, mul(PAINT.metal, 0.6), mul(PAINT.metal, 0.8)); rod(kit, [cx - open * 0.5, 3.02, cz], [cx - open * 0.5, 3.07, cz], 0.13, 8, PAINT.metal, RIM)
  // the ore inside, higher than a man, run out through the tear
  const gx = 9, gz = 8, yAt = (i: number, j: number) => { const u = i / gx, e = Math.min(j, gz - j) / gz; return u > 0.985 ? 0.06 : u > 0.86 ? 1.25 + 0.3 * rnd(seed, j, 33) : 1.72 + 0.3 * Math.min(1, e * 3) + 0.14 * (rnd(seed, i, j) - 0.5) }
  const V = (i: number, j: number): V3 => [cx + (edge + open * 0.06 - cx) * (i / gx) + (i === gx ? 0 : (rnd(seed, i, j + 40) - 0.5) * 0.1), yAt(i, j), z0 + 0.09 + (z1 - z0 - 0.18) * (j / gz)]
  const C = (i: number, j: number): RGB => { const k = (0.75 + 0.45 * rnd(seed, i + 3, j)) * (i === gx ? 0.5 : 1), t = rnd(seed, i, j + 7) ** 2; return [0, 1, 2].map((q) => (ORE[q] + (ORE2[q] - ORE[q]) * t) * k) as unknown as RGB }
  for (let i = 0; i < gx; i++) for (let j = 0; j < gz; j++) { const [a, b, e, f] = [V(i, j + 1), V(i + 1, j + 1), V(i + 1, j), V(i, j)], [ca, cb, ce, cf] = [C(i, j + 1), C(i + 1, j + 1), C(i + 1, j), C(i, j)]; if (open > 0) quad(kit, 'ground', a, b, e, f, ca, cb, ce, cf); else quad(kit, 'ground', b, a, f, e, cb, ca, cf, ce) }
  lumps(kit, cx + open * L * 0.5, cz, L * 0.42, R * 0.8, 46, seed * 7, 1.86, 0.17); lumps(kit, edge - open * 0.1, cz, 0.12, R * 0.85, 26, seed * 9, 0.25, 0.24)
  // the tear: plates curled out at both ends
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const y0 = 0.35 + i * 0.55, y1 = y0 + 0.5, zz = cz + s * R, a: V3 = [edge, y0, zz], b: V3 = [edge, y1, zz], t: V3 = [edge + open * (0.05 + 0.1 * rnd(seed, i, s + 2)), (y0 + y1) / 2 + 0.16, zz - s * (0.25 + 0.2 * rnd(seed, i, s + 5))]; tri(kit, 'steel', a, b, t, mul(SHELL, 0.8), SHELL, RIM); tri(kit, 'steel', b, a, t, INNER, INNER, RIM) }
  // its legs, in the corners the round back leaves: a shot stops there too
  for (const q of [z0 + 0.22, z1 - 0.2]) {
    const lx = open > 0 ? x + 0.3 : x + w - 0.3, i = mul(PAINT.metal, 0.8)
    box(kit, lx, 0, q, 0.5, 0.26, 0.5, PAINT.plinth, { bevel: 0.05, top: PAINT.plinthTop }); box(kit, lx, 0.26, q, 0.3, 1.86, 0.3, i, { bevel: 0.03, foot: 0.6, top: PAINT.edge }); box(kit, lx + open * 0.16, 1.98, q, 0.62, 0.16, 0.42, i, { bevel: 0.03, top: PAINT.edge })
    rod(kit, [lx, 0.4, q], [lx + open * 0.75, 1.7, q + (q < cz ? -0.02 : 0.05)], 0.05, 5, HOOP)
  }
  // a ladder up the south side
  const lx = cx + open * L * 0.25; for (const q of [-0.2, 0.2]) rod(kit, [lx + q, 0.1, z1 + 0.05], [lx + q, 2.34, z1 + 0.05], 0.025, 4, PAINT.metal); for (let i = 0; i < 7; i++) rod(kit, [lx - 0.2, 0.3 + i * 0.3, z1 + 0.06], [lx + 0.2, 0.3 + i * 0.3, z1 + 0.06], 0.018, 4, PAINT.edge)
}
/** ore run out on the floor: a ragged stain with lumps on it, nothing higher than a boot sole at its edge */
function ore(kit: Kit, x: number, z: number, r: number, seed: number, yaw = 0): void {
  const n = 18, c = Math.cos(yaw), s = Math.sin(yaw), P = (i: number, k: number): V3 => { const a = (i / n) * 6.283, q = r * k * (0.72 + 0.45 * rnd(seed, i % n, 21)), u = Math.cos(a) * q * 1.35, v = Math.sin(a) * q * 0.8; return [x + u * c + v * s, 0.012 + 0.02 * (1 - k), z + v * c - u * s] }
  for (let i = 0; i < n; i++) { tri(kit, 'ground', P(i + 1, 0.6), P(i, 0.6), [x, 0.07, z], mul(ORE, 0.8), mul(ORE, 0.8), ORE); quad(kit, 'ground', P(i + 1, 1), P(i, 1), P(i, 0.6), P(i + 1, 0.6), mul(ORE, 0.42), mul(ORE, 0.42), mul(ORE, 0.8), mul(ORE, 0.8)) }
  lumps(kit, x, z, r * 1.05, r * 0.72, Math.round(26 * r), seed + 5, 0.01, 0.1); lumps(kit, x, z, r * 1.6, r * 1.2, Math.round(10 * r), seed + 6, 0, 0.06)
}
/** A curved, riveted plate of the tank. It spans `a`..`b` (floor places), leans from there to `c`..`d`, bulging toward `out`. */
function plate(kit: Kit, a: V3, b: V3, d: V3, c: V3, out: V3, seed: number, bulge = 0.16): void {
  const n = 8, low = d[1] < 0.5, at = (u: number, v0: number, k = 0): V3 => { const j = Math.round(u * n), v = low ? (v0 === 0 ? 0.14 * rnd(seed, j, 6) : v0 === 1 ? 1 - 0.3 * rnd(seed, j, 7) * rnd(seed, 3, 9) : v0) : v0, p = lerp(lerp(a, b, u), lerp(d, c, u), v), e = bulge * Math.sin(Math.PI * u) + k; return [p[0] + out[0] * e, p[1] + out[1] * e - (v === 1 ? 0.22 * rnd(seed, Math.round(u * n), 4) * (d[1] > 0.5 ? 1 : 0) : 0), p[2] + out[2] * e] }
  for (let i = 0; i < n; i++) {
    const u = i / n, w = (i + 1) / n, k = 0.92 + 0.14 * rnd(seed, i, 2)
    quad(kit, 'steel', at(u, 0), at(w, 0), at(w, 0.35), at(u, 0.35), mul(HOOP, 0.75), mul(HOOP, 0.75), mul(SHELL, 0.85 * k), mul(SHELL, 0.85 * k)); quad(kit, 'steel', at(u, 0.35), at(w, 0.35), at(w, 1), at(u, 1), mul(SHELL, 0.85 * k), mul(SHELL, 0.85 * k), mul(SHELL, k), mul(SHELL, k))
    quad(kit, 'steel', at(w, 0, -0.05), at(u, 0, -0.05), at(u, 1, -0.05), at(w, 1, -0.05), INNER); quad(kit, 'steel', at(u, 1), at(w, 1), at(w, 1, -0.05), at(u, 1, -0.05), RIM)
    for (const v of [0.3, 0.72]) { quad(kit, 'steel', at(u, v, 0.02), at(w, v, 0.02), at(w, v + 0.08, 0.02), at(u, v + 0.08, 0.02), mul(HOOP, 1.15)); for (const e of [v - 0.05, v + 0.13]) { const p = at(u + 0.5 / n, e, 0.012); box(kit, p[0], p[1], p[2], 0.04, 0.03, 0.04, mul(SHELL, 0.72)) } }
  }
  for (const u of [0, 1]) rod(kit, at(u, 0), at(u, 1), 0.02, 4, RIM)
}

// ---- where the relatives lie: metres from the place's own corner

type V2 = readonly [number, number]
type Bit =
  | { k: 'lattice'; a: V2; b: V2; w?: number } // flat on the floor
  | { k: 'top'; a: V2; b: V2 } // on a wall
  | { k: 'lean'; a: V2; l: number } // along a wall's south face
  | { k: 'rope'; p: readonly V2[] } | { k: 'pulley' | 'hook'; a: V2; yaw?: number } | { k: 'bogie'; a: V2; side: 1 | -1 }
  | { k: 'ore'; a: V2; r: number; yaw?: number } | { k: 'plate'; a: V2; l: number } | { k: 'sheet'; a: V2; yaw: number; l?: number } | { k: 'plateside'; a: V2; l: number; side: 1 | -1 } | { k: 'drape'; a: V2; l: number } | { k: 'chute'; a: V2; l: number }
export const STREW: Record<LandKind, readonly Bit[]> = {
  crane: [
    { k: 'top', a: [3.6, 0.8], b: [9.4, 0.8] }, { k: 'top', a: [24.5, 15.6], b: [24.5, 21.4] }, { k: 'top', a: [8.2, 23.8], b: [14.2, 23.8] }, { k: 'top', a: [10.5, 9.3], b: [10.5, 14.6] }, { k: 'top', a: [0.5, 11.4], b: [0.5, 6.2] },
    { k: 'lean', a: [20.8, 1], l: 3.0 }, { k: 'lean', a: [5.2, 1], l: 3.4 }, { k: 'lean', a: [1.2, 14], l: 2.4 },
    { k: 'lattice', a: [11.9, 6.2], b: [15.4, 8.1] }, { k: 'lattice', a: [19.9, 15.2], b: [23.4, 14.2] }, { k: 'lattice', a: [6.0, 12.4], b: [9.3, 11.5] }, { k: 'lattice', a: [12.0, 22.1], b: [15.2, 20.9] }, { k: 'lattice', a: [1.9, 3.9], b: [1.7, 6.9], w: 0.8 },
    { k: 'rope', p: [[19.2, 12.3], [18.0, 14.8], [14.2, 14.2], [12.6, 17.0], [10.5, 17.6], [7.4, 16.6], [3.6, 17.6], [2.2, 19.6]] },
    { k: 'rope', p: [[24.6, 12.3], [26.4, 13.0], [28.6, 11.6], [31, 12.2]] }, { k: 'rope', p: [[14.4, 9.3], [13.0, 7.4], [13.8, 4.2], [17.4, 3.0], [16.7, 0.5], [16.2, -2.6]] }, { k: 'rope', p: [[9.2, 2.0], [6.9, 5.4], [8.6, 7.6], [7.4, 9.6]] }, { k: 'rope', p: [[19.6, 21.6], [17.6, 20.6], [16.8, 22.4], [17.0, 25.6]] },
    { k: 'pulley', a: [22.3, 7.3] }, { k: 'pulley', a: [13.0, 18.9] }, { k: 'pulley', a: [2.5, 21.7] }, { k: 'pulley', a: [9.1, 3.0] }, { k: 'hook', a: [3.1, 15.9], yaw: 1.1 },
    { k: 'bogie', a: [0.84, 17.6], side: 1 }, { k: 'bogie', a: [24.16, 4.4], side: -1 },
  ],
  silo: [
    { k: 'ore', a: [13.9, 17.2], r: 1.9, yaw: 1.4 }, { k: 'ore', a: [13.6, 13.4], r: 0.9 }, { k: 'ore', a: [14.6, 21.0], r: 1.1, yaw: 0.7 }, { k: 'ore', a: [4.4, 14.9], r: 1.0, yaw: 0.3 }, { k: 'ore', a: [-1.8, 16.4], r: 0.8 }, { k: 'ore', a: [20.9, 17.8], r: 0.8, yaw: 1.2 },
    { k: 'ore', a: [19.9, 2.2], r: 0.9, yaw: 0.2 }, { k: 'ore', a: [5.4, 5.4], r: 1.0, yaw: 0.5 }, { k: 'ore', a: [12.3, 2.8], r: 0.8 }, { k: 'ore', a: [18.7, 8.7], r: 0.9, yaw: 1.0 }, { k: 'ore', a: [2.3, 9.0], r: 0.6 },
    { k: 'chute', a: [19.3, 1], l: 3.3 }, { k: 'chute', a: [2.2, 1], l: 3.0 },
    { k: 'plate', a: [7.4, 1], l: 2.2 }, { k: 'plate', a: [10.9, 11], l: 2.6 }, { k: 'plateside', a: [24.18, 15.2], l: 2.3, side: -1 }, { k: 'plateside', a: [0.82, 20.4], l: 2.0, side: 1 }, { k: 'plateside', a: [24.18, 8.9], l: 1.5, side: -1 },
    { k: 'drape', a: [8.6, 10.8], l: 1.8 }, { k: 'drape', a: [4.3, 23.8], l: 2.2 }, { k: 'drape', a: [19.4, 23.8], l: 1.8 }, { k: 'drape', a: [9.0, 0.8], l: 1.6 },
    { k: 'sheet', a: [5.9, 19.2], yaw: 0.5 }, { k: 'sheet', a: [18.5, 13.2], yaw: -0.4 }, { k: 'sheet', a: [4.3, 8.3], yaw: 0.9 }, { k: 'sheet', a: [17.6, 5.3], yaw: -0.7, l: 1.5 },
  ],
}

function bit(kit: Kit, o: Bit, X: number, Z: number, i: number): void {
  const at = (p: V2, y = 0): V3 => [X + p[0], y, Z + p[1]], seed = Math.round(X * 7 + Z * 3) + i * 13
  switch (o.k) {
    case 'lattice': crushed(kit, at(o.a, 0.05), at(o.b, 0.05), o.w ?? 1, (o.w ?? 1) * 0.9, Math.max(2, Math.round(Math.hypot(o.b[0] - o.a[0], o.b[1] - o.a[1]) / 0.95)), seed); break
    case 'top': lattice(kit, at(o.a, WALL_H + 0.04), at(o.b, WALL_H + 0.04), [0.42, 0.36], [0.24, 0.22], Math.round(Math.hypot(o.b[0] - o.a[0], o.b[1] - o.a[1]) / 0.7), seed, 0.045); break
    case 'lean': { // a length of boom stood on its edge against the plates
      const x0 = X + o.a[0], x1 = x0 + o.l, z = Z + o.a[1], n = Math.round(o.l / 0.75), q = (t: number, v: number): V3 => [x0 + (x1 - x0) * t, 0.06 + v * 1.25 + (v ? 0.25 * t : 0), z + 0.24 - v * 0.15]
      let k = 0; for (const v of [0, 1]) rod(kit, q(0, v), q(1, v), 0.06, 5, YELLOW, WORN)
      for (let j = 0; j <= n; j++) rod(kit, q(j / n, 0), q(j / n, 1), 0.04, 4, coat(seed, k++), WORN)
      for (let j = 0; j < n; j++) { rod(kit, q(j / n, 0), q((j + 1) / n, 1), 0.036, 4, coat(seed, k++), WORN); rod(kit, q(j / n, 1), q((j + 1) / n, 0), 0.03, 4, coat(seed, k++), WORN) }
      break
    }
    case 'rope': rope(kit, o.p.map((p) => at(p, 0.045))); break
    case 'pulley': { // a pulley wheel off the boom: rusty rim, open spokes
      const c = at(o.a, 0.06), n = 16, P = (k: number, q: number, y = 0.1): V3 => [c[0] + Math.cos((k / n) * 6.283) * q, y, c[2] + Math.sin((k / n) * 6.283) * q]
      for (let k = 0; k < n; k++) { const e = mul(k % 5 ? RUST : PAINT.metal, 0.9 + 0.3 * rnd(seed, k)); quad(kit, 'steel', P(k + 1, 0.5), P(k, 0.5), P(k, 0.4, 0.07), P(k + 1, 0.4, 0.07), e); quad(kit, 'steel', P(k + 1, 0.4, 0.07), P(k, 0.4, 0.07), P(k, 0.34), P(k + 1, 0.34), mul(e, 1.3)); quad(kit, 'steel', P(k + 1, 0.5, 0), P(k + 1, 0.5), P(k, 0.5), P(k, 0.5, 0), mul(e, 0.6)) }
      for (let k = 0; k < 5; k++) rod(kit, P(k * 3.2 + 1, 0.36, 0.05), P(k * 3.2 + 1, 0.1, 0.06), 0.04, 4, RUST); rod(kit, [c[0], 0, c[2]], [c[0], 0.13, c[2]], 0.12, 9, PAINT.metal, PAINT.edge); break
    }
    case 'hook': hook(kit, X + o.a[0], Z + o.a[1], o.yaw ?? 0, 1.1); break
    case 'bogie': bogie(kit, X + o.a[0], Z + o.a[1], o.side); break
    case 'ore': ore(kit, X + o.a[0], Z + o.a[1], o.r, seed, o.yaw); break
    case 'plate': { const [x, z] = [X + o.a[0], Z + o.a[1]]; plate(kit, [x, 0, z + 0.14], [x + o.l, 0, z + 0.14], [x + 0.1, 1.75, z + 0.06], [x + o.l - 0.15, 1.6, z + 0.06], [0, 0, 1], seed, 0.13); break }
    case 'plateside': { const x = X + o.a[0], z = Z + o.a[1], s = o.side, p: V3[] = [[x + s * 0.3, 0, z], [x + s * 0.3, 0, z + o.l], [x + s * 0.02, 1.7, z + 0.1], [x + s * 0.02, 1.55, z + o.l - 0.12]]; if (s > 0) plate(kit, p[1], p[0], p[3], p[2], [1, 0, 0], seed, 0.1); else plate(kit, p[0], p[1], p[2], p[3], [-1, 0, 0], seed, 0.1); break }
    case 'sheet': { const l = (o.l ?? 2) / 2, c = Math.cos(o.yaw), s = Math.sin(o.yaw), q = (a: number, b: number, y: number): V3 => [X + o.a[0] + a * c + b * s, y, Z + o.a[1] + b * c - a * s]; plate(kit, q(-l, 0.7, 0.03), q(l, 0.7, 0.02), q(-l * 0.9, -0.7, 0.05), q(l * 0.96, -0.6, 0.03), [0, 1, 0], seed, 0.07); break }
    case 'drape': { // thrown over the wall, bent where it lies on it
      const x = X + o.a[0], z = Z + o.a[1]
      plate(kit, [x, WALL_H + 0.05, z + 0.24], [x + o.l, WALL_H + 0.04, z + 0.24], [x + 0.1, WALL_H + 0.1, z - 0.24], [x + o.l - 0.1, WALL_H + 0.06, z - 0.22], [0, 1, 0], seed, 0.13)
      plate(kit, [x + 0.15, 1.35, z + 0.26], [x + o.l - 0.3, 1.5, z + 0.26], [x, WALL_H + 0.05, z + 0.24], [x + o.l, WALL_H + 0.04, z + 0.24], [0, 0, 1], seed + 1, 0.06); break
    }
    case 'chute': { // an open trough that came down over the wall, buckled half way
      const x = X + o.a[0], z = Z + o.a[1] + 0.03, p: [number, number][] = [[o.l, 2.12], [o.l * 0.52, 1.5], [o.l * 0.4, 1.02], [0.1, 0.24]]
      for (let j = 0; j < 3; j++) {
        const [a, b] = [p[j], p[j + 1]], W = 0.3, d = unit([b[0] - a[0], b[1] - a[1], 0]), up: V3 = [-d[1], d[0], 0], u = up[1] < 0 ? [-up[0], -up[1]] : [up[0], up[1]], q = (e: number[], h: number, zz: number): V3 => [x + e[0] + u[0] * h, e[1] + u[1] * h, z + zz]
        quad(kit, 'steel', q(b, 0, W - 0.03), q(a, 0, W - 0.03), q(a, 0, 0), q(b, 0, 0), HOOP, mul(SHELL, 0.7), mul(SHELL, 0.7), HOOP) // its floor
        quad(kit, 'steel', q(b, -0.05, W - 0.02), q(a, -0.05, W - 0.02), q(a, 0.24, W - 0.02), q(b, 0.24, W - 0.02), mul(SHELL, 0.75), mul(SHELL, 0.75), SHELL, SHELL)
        rod(kit, q(a, 0.24, W - 0.02), q(b, 0.24, W - 0.02), 0.03, 5, RIM); rod(kit, q(a, 0.28, 0.03), q(b, 0.28, 0.03), 0.03, 5, RIM)
        for (const e of [0.25, 0.75]) { const m = [a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e]; rod(kit, q(m, -0.07, W - 0.005), q(m, 0.27, W - 0.005), 0.03, 4, HOOP) }
      }
      lumps(kit, x + 0.35, z + 0.2, 0.5, 0.14, 22, seed, 0, 0.16); break
    }
  }
}

/** A landmark on its solid cells. Two silo halves stand in one place: the western one is torn open to the east. */
export function landmark(kit: Kit, kind: LandKind, at: Rect, first = true): void { if (kind === 'crane') crane(kit, at); else silo(kit, at, first ? 1 : -1, first ? 1 : 2) }
/** The small relatives of a place whose north-west corner is at (x, z). */
export function relatives(kit: Kit, kind: LandKind, x: number, z: number): void { STREW[kind].forEach((o, i) => bit(kit, o, x, z, i)) }
