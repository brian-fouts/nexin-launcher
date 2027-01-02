// What the landmarks of Nexin Siege's second map are put together from (siegeLand.ts, siegeLandWorks.ts): paints, lattice
// booms, ropes, pulleys, torn plates, lumps of ore. Plain triangles, no three.js.
import { MATS, PAINT, box, cross, hex, mul, newKit, quad, rnd, rod, sub, tri, unit, type Kit, type RGB, type V3 } from './siegeKitGeometry'

export const S = (h: string) => hex(h, 0.61), G = (h: string) => hex(h, hex('#4d4137')) // for the steel, for the ground's stone
export const YELLOW = S('#a07a33'), WORN = S('#bda26c'), FADED = S('#7f673e'), RUST = S('#5f4433'), ROPE = S('#686b69'), GLASS = S('#1d2629')
export const SHELL = S('#918d7c'), RIM = S('#b9b4a0'), INNER = S('#4a453c'), HOOP = S('#684633'), ORE = G('#7c5c33'), ORE2 = G('#9a7a49'), SPOIL = G('#54463a')
/** What lies flat on the floor is this much darker than the same thing standing: bright means it stops a shot. */
export const FLAT = 0.61 // linear light: 20% darker to the eye
export function flat(kit: Kit, draw: (k: Kit) => void, by = FLAT): void {
  const k = newKit(); draw(k)
  for (const m of MATS) { const to = kit[m], t = k[m]; for (const v of t.pos) to.pos.push(v); for (const v of t.nor) to.nor.push(v); for (const v of t.uv) to.uv.push(v); for (const v of t.col) to.col.push(v * by) }
}
export type Rect = readonly [number, number, number, number]
export type V2 = readonly [number, number]
export const lerp = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]

// ---- what both are made of

/** paint on old steel: mostly sound, here and there faded or rusted through */
export const coatOf = (s: number, i: number, main: RGB, old: RGB): RGB => { const r = rnd(s, i, 71); return mul(r < 0.5 ? main : r < 0.78 ? old : RUST, 0.82 + 0.3 * rnd(s, i, 72)) }
export const coat = (s: number, i: number): RGB => coatOf(s, i, YELLOW, FADED)
/** A lattice boom from `a` to `b`: four chords and crossed bars on its top and sides. `w` and `h` at each end, `h` is upward. */
export function lattice(kit: Kit, a: V3, b: V3, w: readonly [number, number], h: readonly [number, number], bays: number, seed: number, t = 0.07, o: { mid?: boolean; paint?: readonly [RGB, RGB, RGB]; open?: boolean } = {}): void {
  const d = unit(sub(b, a)), side = unit(cross(d, [0, 1, 0])), up = unit(cross(side, d)), [main, old, bright] = o.paint ?? [YELLOW, FADED, WORN], coat = (_: number, i: number) => coatOf(seed, i, main, old)
  const P = (q: number, s: number, v: number): V3 => { const c = lerp(a, b, q), W = (w[0] + (w[1] - w[0]) * q) / 2, H = h[0] + (h[1] - h[0]) * q, u = o.mid ? v - 0.5 : v; return [c[0] + side[0] * s * W + up[0] * u * H, c[1] + side[1] * s * W + up[1] * u * H, c[2] + side[2] * s * W + up[2] * u * H] }
  for (const s of [-1, 1]) for (const u of [0, 1]) for (let i = 0; i < bays; i++) rod(kit, P(i / bays, s, u), P((i + 1) / bays, s, u), t, 5, mul(rnd(seed, i, s + u * 3 + 20) < 0.24 ? RUST : u ? main : old, 0.9 + 0.2 * rnd(seed, i, s + 30)), bright)
  let n = 0; const bar = (p: V3, q: V3, r = t * 0.62) => rod(kit, p, q, r, 4, coat(seed, n++), bright)
  for (let i = 0; i <= bays; i++) { bar(P(i / bays, -1, 1), P(i / bays, 1, 1)); for (const s of [-1, 1]) bar(P(i / bays, s, 0), P(i / bays, s, 1)) }
  for (let i = 0; i < bays; i++) {
    const p = i / bays, q = (i + 1) / bays
    bar(P(p, -1, 1), P(q, 1, 1)); if (!o.open) bar(P(p, 1, 1), P(q, -1, 1), t * 0.5)
    for (const s of [-1, 1]) { const k = i % 2; bar(P(p, s, k), P(q, s, 1 - k)) }
  }
}
/** A length of boom pressed flat on the floor: bent out of true, some of its bars gone. */
export function crushed(kit: Kit, a: V3, b: V3, w0: number, w1: number, bays: number, seed: number, t = 0.05): void {
  const d = unit(sub(b, a)), side: V3 = [-d[2], 0, d[0]], bow = (rnd(seed, 1) - 0.5) * 0.5
  const P = (i: number, s: number): V3 => { const q = i / bays, c = lerp(a, b, q), k = s * (w0 + (w1 - w0) * q) * (0.42 + 0.16 * rnd(seed, i, s + 3)) + bow * 4 * q * (1 - q), e = (rnd(seed, i, s + 8) - 0.5) * 0.16; return [c[0] + side[0] * k + d[0] * e, c[1] + 0.03 * rnd(seed, i, s + 5), c[2] + side[2] * k + d[2] * e] }
  let n = 0; const bar = (p: V3, q: V3, r: number) => rod(kit, p, q, r, 4, coat(seed, n++), WORN)
  for (let i = 0; i <= bays; i++) if (rnd(seed, i, 12) > 0.12) bar(P(i, -1), P(i, 1), t * 0.7)
  for (let i = 0; i < bays; i++) { for (const s of [-1, 1]) bar(P(i, s), P(i + 1, s), t); if (rnd(seed, i, 13) > 0.15) bar(P(i, -1), P(i + 1, 1), t * 0.62); if (rnd(seed, i, 14) > 0.35) bar(P(i, 1), P(i + 1, -1), t * 0.55) }
  for (const s of [-1, 1]) { const p = P(bays, s); rod(kit, p, [p[0] + d[0] * (0.15 + 0.3 * rnd(seed, s + 3, 15)), 0.05, p[2] + d[2] * 0.2 + s * 0.1], t * 0.8, 4, RUST, WORN) } // torn ends
}
/** Rust and grime eating into a level sheet, as a ragged patch just over it. */
export function stain(kit: Kit, x: number, y: number, z: number, r: number, seed: number, c: RGB = RUST): void {
  const n = 9, P = (i: number, k: number): V3 => { const a = (i / n) * 6.283, q = r * k * (0.5 + 0.8 * rnd(seed, i % n, 41)); return [x + Math.cos(a) * q * 1.3, y, z + Math.sin(a) * q] }
  for (let i = 0; i < n; i++) tri(kit, 'steel', P(i + 1, 1), P(i, 1), [x, y, z], mul(c, 1.15), mul(c, 1.15), mul(c, 0.7))
}
/** A steel rope through these places, slack between them. */
export function rope(kit: Kit, at: readonly V3[], r = 0.04): void {
  const g = (i: number) => at[Math.max(0, Math.min(at.length - 1, i))], f = (i: number, t: number): V3 => [0, 1, 2].map((k) => { const [a, b, c, d] = [g(i - 1)[k], g(i)[k], g(i + 1)[k], g(i + 2)[k]]; return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a))) }) as unknown as V3
  for (let i = 0; i + 1 < at.length; i++) { const m = Math.max(2, Math.ceil(Math.hypot(g(i + 1)[0] - g(i)[0], g(i + 1)[2] - g(i)[2]) / 0.45)); for (let k = 0; k < m; k++) rod(kit, f(i, k / m), f(i, (k + 1) / m), r, 5, mul(ROPE, k % 2 ? 0.8 : 0.95)) }
}
/** A grooved pulley wheel, `n` its axis. */
export function sheave(kit: Kit, c: V3, n: V3, r: number, w: number, paint: RGB = PAINT.metal, hub: RGB = WORN): void {
  const q = (k: number): V3 => [c[0] + n[0] * k, c[1] + n[1] * k, c[2] + n[2] * k]
  rod(kit, q(-w / 2), q(-w / 5), r, 16, paint, mul(paint, 1.2)); rod(kit, q(-w / 5), q(w / 5), r * 0.84, 16, PAINT.dark); rod(kit, q(w / 5), q(w / 2), r, 16, paint, mul(paint, 1.2))
  rod(kit, q(-w / 2 - 0.015), q(w / 2 + 0.015), r * 0.66, 12, PAINT.dark, mul(PAINT.dark, 1.5)); rod(kit, q(-w / 2 - 0.05), q(w / 2 + 0.05), r * 0.26, 8, paint, hub)
}
/** Floor plates torn up by what fell on them, ankle high: where a landmark begins to stop you. */
export function wreckage(kit: Kit, [x, z, w, d]: Rect, seed: number): void {
  box(kit, x + w / 2, 0, z + d / 2, w - 0.04, 0.16, d - 0.04, PAINT.dark, { foot: 0.7 })
  for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) { const k = rnd(seed, i, j); box(kit, x + i + 0.5 + (i ? (i === w - 1 ? -0.02 : 0) : 0.02), 0.1, z + j + 0.5, 0.94, 0.12 + 0.1 * k, 0.94, mul(PAINT.plinth, 0.75 + 0.4 * k), { bevel: 0.03, yaw: (rnd(seed, i, j + 9) - 0.5) * 0.1, top: mul(PAINT.plinthTop, 0.7 + 0.35 * rnd(seed, j, i + 5)) }) }
}
/** A block whose eight corners are given: bottom then top, each anticlockwise from the south-west. */
export function slab(kit: Kit, p: readonly V3[], c: RGB, top: RGB = c): void {
  for (let i = 0; i < 4; i++) { const k = (i + 1) % 4; quad(kit, 'steel', p[i], p[k], p[k + 4], p[i + 4], mul(c, 0.6), mul(c, 0.6), c, c) }
  quad(kit, 'steel', p[4], p[5], p[6], p[7], top)
  for (let i = 0; i < 4; i++) rod(kit, p[i + 4], p[((i + 1) % 4) + 4], 0.025, 4, mul(top, 1.35)) // its worn edges
}
/** lumps of ore or rubble lying about, thickest in the middle */
export function lumps(kit: Kit, x: number, z: number, rx: number, rz: number, n: number, seed: number, y = 0, size = 0.09, a: RGB = ORE, b: RGB = ORE2): void {
  for (let i = 0; i < n; i++) {
    const q = rnd(seed, i, 61) * 6.283, d = rnd(seed, i, 62) ** 0.8, s = size * (0.5 + rnd(seed, i, 63)), px = x + Math.cos(q) * d * rx, pz = z + Math.sin(q) * d * rz, c = rnd(seed, i, 64) < 0.5 ? a : b, k = 4, t = rnd(seed, i, 65) * 3
    const P = (j: number): V3 => { const e = t + (j / k) * 6.283, w = s * (0.75 + 0.5 * rnd(seed, i, 66 + (j % k))); return [px + Math.cos(e) * w, y - 0.01, pz + Math.sin(e) * w] }, top: V3 = [px + s * 0.2, y + s * 0.95, pz - s * 0.15]
    for (let j = 0; j < k; j++) tri(kit, 'ground', P(j + 1), P(j), top, mul(c, 0.55), mul(c, 0.55), mul(c, 1.1))
  }
}
