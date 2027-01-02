// The Diggings' other three landmarks and what lies round them: the Leaning Drill, the Wheelhouse's wheel and the Camp's
// stack (siegeLand.ts has the crane, the silo and the rules all five keep). Plain triangles, no three.js.
import { PAINT, WALL_H, box, cross, hex, mul, newKit, quad, rnd, rod, sub, tri, unit, type Kit, type RGB, type V3 } from './siegeKitGeometry'
import { G, RUST, S, flat, lerp, lumps, slab, stain, type Rect, type V2 } from './siegeLandParts'

/** something that draws itself; `p`: where it is, metres from the place's corner */
export type Own = { k: 'own'; p: readonly V2[]; draw: (kit: Kit, X: number, Z: number, seed: number) => void }
const own = (p: readonly V2[], draw: Own['draw']): Own => ({ k: 'own', p, draw })

// ---- the Leaning Drill

const GREEN = S('#566b5e'), PALE = S('#8c9c90'), MOSS = S('#47574d'), FLIGHT = S('#8f938e'), FLIGHT2 = S('#b3b6af'), PIPE = S('#5c615f'), MUD = G('#77705f'), MUD2 = G('#625b4d')
/** A spiral auger from `a` to `b`: a shaft and the steel ribbon wound round it. */
function auger(kit: Kit, a: V3, b: V3, r: number, pitch: number, r2 = r, pale = false): void {
  const m = pale ? 14 : 8, d = unit(sub(b, a)), u = unit(cross(Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], d)), v = cross(d, u), l = Math.hypot(...sub(b, a)), n = Math.round((l / pitch) * m), lip = pitch * 0.13
  rod(kit, a, b, r * 0.24, 6, PIPE, PALE)
  const P = (i: number, q: number, o = 0): V3 => { const t = i / n + o / l, w = (i / m) * 6.283, c = lerp(a, b, t), e = q * (r + (r2 - r) * t); return [0, 1, 2].map((j) => c[j] + (u[j] * Math.cos(w) + v[j] * Math.sin(w)) * e) as unknown as V3 }
  for (let i = 0; i < n; i++) { const c = pale ? FLIGHT2 : rnd(i, 5, 3) < 0.12 ? RUST : FLIGHT, e = pale ? mul(FLIGHT2, 1.25) : FLIGHT2, A = P(i, 0.2), B = P(i + 1, 0.2), C = P(i + 1, 1, -lip), D = P(i, 1, -lip), E = P(i + 1, 1, lip), F = P(i, 1, lip), k = mul(c, pale ? 0.3 : 0.5); quad(kit, 'steel', A, B, C, D, k, k, c, c); quad(kit, 'steel', B, A, F, E, k, k, c, c); quad(kit, 'steel', D, C, E, F, e) }
}
/** Dried drill mud: a low grey spill, uneven, no lines in it (cracks read as a mine or a blast mark). */
function mud(kit: Kit, x: number, z: number, r: number, seed: number): void {
  const n = 11, turn = rnd(seed, 3, 24) * 6, P = (i: number, q: number): V3 => { const a = turn + (i / n) * 6.283, e = r * q * (0.6 + 0.6 * rnd(seed, i % n, 21)); return [x + Math.cos(a) * e * 1.35, 0.02, z + Math.sin(a) * e * 0.95] }, C = (i: number, k: number) => mul(MUD, k * (0.85 + 0.3 * rnd(seed, i % n, 23))), mid = mul(MUD, 0.46)
  for (let i = 0; i < n; i++) { quad(kit, 'ground', P(i + 1, 1), P(i, 1), P(i, 0.6), P(i + 1, 0.6), C(i + 1, 0.3), C(i, 0.3), C(i, 0.44), C(i + 1, 0.44)); tri(kit, 'ground', P(i + 1, 0.6), P(i, 0.6), [x, 0.02, z], C(i + 1, 0.44), C(i, 0.44), mid) }
}
/** The tower has gone over to the east on its sunken floor; the auger still hangs down its middle, its side to the sky. */
export function drill(kit: Kit, [x, z, w, d]: Rect): void {
  quad(kit, 'ground', [x, 0.05, z + d], [x + w, 0.05, z + d], [x + w, 0.05, z], [x, 0.05, z], MUD2)
  for (let i = 0; i < 24; i++) { const t = (i / 24) * 4, k = (t % 1) * 4, [px, pz] = [[x + k, z + 0.24], [x + w - 0.2, z + k], [x + w - k, z + d - 0.16], [x + 0.2, z + d - k]][Math.floor(t)]; lumps(kit, px, pz, 0.3, 0.26, 2, 300 + i, 0, 0.22, MUD, MUD2) }
  // the drill floor: a steel table, down at its south-west corner, braced underneath
  const n = z + 0.62, s = z + d - 0.1, top = [1.9, 2.02, 2.3, 2.12]
  slab(kit, [[x + 0.14, 0, s], [x + w - 0.14, 0, s], [x + w - 0.14, 0, n], [x + 0.14, 0, n], [x + 0.1, top[0], s], [x + w - 0.1, top[1], s], [x + w - 0.1, top[2], n], [x + 0.1, top[3], n]], S('#343937'), S('#2b2f2e'))
  for (let i = 0; i < 3; i++) { // dark bays between the legs, crossed
    const a = x + 0.34 + i * 1.14, b = a + 1.02, y = 1.58; quad(kit, 'steel', [a, 0.2, s + 0.012], [b, 0.2, s + 0.012], [b, y, s + 0.012], [a, y, s + 0.012], mul(PAINT.dark, 0.8))
    rod(kit, [a, 0.2, s + 0.03], [b, y, s + 0.03], 0.04, 4, GREEN); rod(kit, [b, 0.2, s + 0.03], [a, y, s + 0.03], 0.04, 4, i === 1 ? RUST : GREEN)
  }
  const Y = (px: number, pz: number) => { const u = (px - x) / w, v = (pz - n) / (s - n); return (top[3] + (top[2] - top[3]) * u) * (1 - v) + (top[0] + (top[1] - top[0]) * u) * v }
  for (let i = 1; i < 4; i++) { const q = x + i; quad(kit, 'steel', [q - 0.02, Y(q, s) + 0.006, s], [q + 0.02, Y(q, s) + 0.006, s], [q + 0.02, Y(q, n) + 0.006, n], [q - 0.02, Y(q, n) + 0.006, n], PAINT.dark) }
  box(kit, x + 3.6, 2.2, z + 1.0, 0.5, 0.26, 0.38, MOSS, { bevel: 0.03, top: GREEN }) // the winch house
  // the auger, as thick as a man is tall, leaning to the right between two long legs; its bit in a heap of its own mud
  const a: V3 = [x + 0.9, 2.3, z + 3.02], b: V3 = [x + 3.3, 3.85, z + 2.36], ax = unit(sub(b, a)), eye: V3 = [0, -Math.sin(Math.PI / 3), -Math.cos(Math.PI / 3)], across = unit(cross(ax, eye))
  const P = (q: number, s: number, back = 0): V3 => [0, 1, 2].map((k) => a[k] + (b[k] - a[k]) * q + across[k] * s * (1.0 - 0.14 * q) + eye[k] * back) as unknown as V3
  auger(kit, lerp(a, b, 0.24), lerp(a, b, 1), 0.85, 1.05, 0.7, true)
  rod(kit, lerp(a, b, 0.27), lerp(a, b, -0.14), 0.5, 8, mul(FLIGHT2, 0.8), FLIGHT2, 'steel', 0.03)
  for (const s of [-1, 1]) { const q0 = s < 0 ? 0.03 : 0.16; rod(kit, P(q0, s), P(1, s), 0.16, 8, s < 0 ? GREEN : mul(GREEN, 0.9), PALE) }
  for (const q of [0.34, 0.62, 0.9]) rod(kit, P(q, -1, 0.75), P(q, 1, 0.75), 0.075, 5, MOSS)
  rod(kit, P(1, -1.1), P(1, 1.1), 0.17, 8, PALE, GREEN)
  const fx = a[0] + 0.02, fz = a[2], fy = Y(fx, fz) // the heap
  for (let i = 0; i < 12; i++) { const E = (k: number): V3 => { const q = (k / 12) * 6.283, r = 0.66 + 0.2 * rnd(k % 12, 7, 33); return [fx - 0.05 + Math.cos(q) * r, fy - 0.03, fz + Math.sin(q) * r * 0.95] }; tri(kit, 'ground', E(i + 1), E(i), [fx - 0.05, fy + 0.22, fz], mul(MUD2, 0.7), mul(MUD2, 0.7), mul(MUD, 0.9 + 0.2 * rnd(i, 8, 33))) }
  lumps(kit, fx - 0.05, fz, 0.72, 0.68, 9, 77, fy, 0.16, MUD, MUD2)
}
/** drill pipes side by side, `n` of them, `l` long, from (x, z) along `yaw`; a second layer on top when `up` */
function pipes(kit: Kit, x: number, y: number, z: number, l: number, yaw: number, n: number, seed: number, up = false, r = 0.075): void {
  const c = Math.cos(yaw), s = Math.sin(yaw)
  for (let k = 0; k < (up ? 2 : 1); k++) for (let i = 0; i < n - k; i++) {
    const o = (i - (n - k - 1) / 2) * r * 2.05, e = (rnd(seed, i, k) - 0.5) * 0.35, h = y + r + k * r * 1.75, P = (t: number): V3 => [x + c * t - s * o, h, z + s * t + c * o], q = mul(rnd(seed, i, k + 5) < 0.3 ? RUST : PIPE, 0.85 + 0.35 * rnd(seed, i, k + 8))
    rod(kit, P(e), P(l + e), r, 5, q, mul(PAINT.dark, 1.2)); rod(kit, P(e + 0.02), P(e + 0.16), r * 1.25, 5, mul(q, 1.3))
  }
}
const pipeTop = (a: V2, l: number, yaw = 0): Own => own([a, [a[0] + Math.cos(yaw) * l, a[1] + Math.sin(yaw) * l]], (k, X, Z, s) => pipes(k, X + a[0], WALL_H, Z + a[1], l, yaw, 3, s, true, 0.07))
const pipeFloor = (a: V2, l: number, yaw: number): Own => own([a], (k, X, Z, s) => flat(k, (q) => pipes(q, X + a[0], 0, Z + a[1], l, yaw, 5, s)))
/** pipes stood up against a wall, shoulder to shoulder */
const pipeLean = (a: V2, n: number): Own => own([a], (k, X, Z, s) => { for (let i = 0; i < n; i++) { const x = X + a[0] + i * 0.17, h = 1.7 + 0.5 * rnd(s, i), e = (rnd(s, i, 2) - 0.5) * 0.1, q = mul(rnd(s, i, 3) < 0.3 ? RUST : PIPE, 0.9 + 0.35 * rnd(s, i, 4)); rod(k, [x, 0, Z + a[1] + 0.24], [x + e, h, Z + a[1] + 0.08], 0.075, 5, q, PAINT.dark); rod(k, [x, 0.02, Z + a[1] + 0.24], [x + e * 0.1, 0.18, Z + a[1] + 0.225], 0.095, 5, mul(q, 1.3)) } })
const augerTop = (a: V2, b: V2): Own => own([a, b], (k, X, Z) => auger(k, [X + a[0], WALL_H + 0.2, Z + a[1]], [X + b[0], WALL_H + 0.2, Z + b[1]], 0.3, 0.52))
const augerLean = (a: V2, l: number): Own => own([a], (k, X, Z) => auger(k, [X + a[0], 0.2, Z + a[1] + 0.2], [X + a[0] + l, 1.9, Z + a[1] + 0.18], 0.19, 0.42))
const crust = (x: number, z: number, r: number): Own => own([[x, z]], (k, X, Z, s) => mud(k, X + x, Z + z, r, s))
export const DRILL: readonly Own[] = [
  pipeTop([2.2, 0.8], 4.2), pipeTop([18.6, 23.8], 4.4), pipeTop([0.5, 2.6], 4.4, Math.PI / 2), pipeTop([15.3, 12.8], 3.9),
  augerTop([9.6, 0.8], [13.2, 0.8]), augerTop([3.0, 23.8], [6.8, 23.8]), augerTop([26.5, 19.7], [26.5, 22.7]), augerTop([26.5, 3.4], [26.5, 7.0]), augerTop([7.5, 8.4], [7.5, 11.6]),
  pipeLean([14.2, 1], 9), pipeLean([7.7, 13], 8), pipeLean([1.5, 1], 8), pipeLean([23.2, 1], 9), augerLean([16.2, 13], 1.9), augerLean([11.2, 1], 1.8),
  pipeFloor([3.0, 17.7], 2.8, 0.25), pipeFloor([9.7, 21.9], 3.0, -0.2), pipeFloor([22.4, 14.5], 2.4, -0.25), pipeFloor([9.0, 4.1], 2.2, -0.35),
  pipeFloor([12.4, 16.6], 3.0, 0.5), pipeFloor([2.0, 14.2], 2.8, 0.15), pipeFloor([21.1, 9.3], 2.4, 1.2), pipeFloor([13.0, 10.9], 2.6, -0.3),
  crust(15.2, 19.3, 1.2), crust(19.2, 21.7, 1.3), crust(22.9, 17.5, 1.1), crust(14.0, 14.5, 1.0), crust(8.6, 16.2, 0.9), crust(1.4, 16.1, 0.8), crust(-1.7, 15.6, 0.8), crust(12.7, 24.7, 0.9), crust(11.4, 7.3, 0.8), crust(3.0, 9.2, 0.8), crust(24.2, 8.4, 0.7),
]

// ---- the Wheelhouse

const WHEEL_C = S('#66757a'), WHEEL_L = S('#98a4a6'), RUBBER = S('#474844'), RUBBER2 = S('#63635c')
/** A run of conveyor belt through these places (`at`: its middle), `w` wide: worn pale down the middle, cleats across it. */
function belt(kit: Kit, at: readonly V3[], w: number, seed: number, out: V3 = [0, 1, 0]): void {
  const n = at.length - 1, side = (i: number): V3 => { const d = unit(sub(at[Math.min(n, i + 1)], at[Math.max(0, i - 1)])); return unit(cross(d, out)) }
  const P = (i: number, k: number, e = 0): V3 => { const s = side(i), p = at[i]; return [p[0] + s[0] * k * w / 2 + out[0] * e, p[1] + s[1] * k * w / 2 + out[1] * e, p[2] + s[2] * k * w / 2 + out[2] * e] }
  for (let i = 0; i < n; i++) {
    const c = mul(RUBBER, 0.85 + 0.25 * rnd(seed, i)), m = mul(c, 1.12)
    quad(kit, 'steel', P(i, 0), P(i, 1), P(i + 1, 1), P(i + 1, 0), m, c, c, m); quad(kit, 'steel', P(i, -1), P(i, 0), P(i + 1, 0), P(i + 1, -1), c, m, m, c)
    const q = (k: number, t: number): V3 => lerp(P(i, k, 0.012), P(i + 1, k, 0.012), t); quad(kit, 'steel', q(-1, 0.45), q(1, 0.45), q(1, 0.53), q(-1, 0.53), mul(RUBBER2, 0.62)); for (const s of [-1, 1]) quad(kit, 'steel', q(s < 0 ? -1 : 0.86, 0), q(s < 0 ? -0.86 : 1, 0), q(s < 0 ? -0.86 : 1, 1), q(s < 0 ? -1 : 0.86, 1), mul(RUBBER2, 1.25))
  }
  for (const e of [0, n]) for (let k = 0; k < 3; k++) { const d = unit(sub(at[e], at[e ? e - 1 : 1])), t = 0.15 + 0.35 * rnd(seed, k, e + 3), A = P(e, -1 + k * 0.667), B = P(e, -1 + (k + 0.9) * 0.667), T: V3 = [(A[0] + B[0]) / 2 + d[0] * t, (A[1] + B[1]) / 2 + d[1] * t, (A[2] + B[2]) / 2 + d[2] * t]; if (e) tri(kit, 'steel', A, B, T, RUBBER); else tri(kit, 'steel', B, A, T, RUBBER) } // frayed
}
/** places along a smooth way, one every 0.55 m */
function along(p: readonly V3[], step = 0.55): V3[] {
  const g = (i: number) => p[Math.max(0, Math.min(p.length - 1, i))], out: V3[] = []
  for (let i = 0; i + 1 < p.length; i++) { const m = Math.max(1, Math.round(Math.hypot(...sub(p[i + 1], p[i])) / step)); for (let k = 0; k < m; k++) { const t = k / m; out.push([0, 1, 2].map((q) => { const [a, b, c, d] = [g(i - 1)[q], g(i)[q], g(i + 1)[q], g(i + 2)[q]]; return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a))) }) as unknown as V3) } }
  out.push(p[p.length - 1]); return out
}
/** One great wheel, flat on its hub: a broad rim, six spokes as thick as a man with dark between them, the belt torn off it. */
export function wheel(kit: Kit, [x, z]: Rect): void {
  const cx = x + 3, cz = z + 3.3, R = 2.62, N = 32, at = (a: number, r: number, y: number): V3 => [cx + Math.cos(a) * r, y, cz + Math.sin(a) * r], A = (i: number) => (i / N) * 6.28319
  for (const [a, b, w, d] of [[1, 0, 4, 1], [0, 1, 6, 4], [1, 5, 4, 1]]) { box(kit, x + a + w / 2, 0, z + b + d / 2, w - 0.04, 0.17, d - 0.04, PAINT.dark); for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) { const g = a + i, h = b + j; if (Math.hypot(g + 0.5 - 3, h + 0.5 - 3.3) > 2) box(kit, x + g + 0.5, 0.08, z + h + 0.5, 0.95, 0.13 + 0.09 * rnd(g, h, 5), 0.95, mul(PAINT.plinth, 0.8 + 0.3 * rnd(g, h, 6)), { top: mul(PAINT.plinthTop, 0.7 + 0.3 * rnd(g, h, 7)) }) } }
  // the cradle it came down on: four broad feet, and the drum under it that no shot goes through
  for (const a of [0.72, 2.42, 3.86, 5.56]) { const c = Math.abs(Math.sin(a)) > 0.7 ? 1 : 0, p = at(a, 2.52 + 0.1 * c, 0); box(kit, p[0], 0.15, p[2], 0.95, 1.72, 0.5, S('#50585a'), { yaw: -a + Math.PI / 2, bevel: 0.05, foot: 0.6, top: WHEEL_C }) }
  const drum = S('#3b4245'), gap = S('#2c3133')
  for (let i = 0; i < N; i++) {
    const a = A(i), b = A(i + 1), k = 0.9 + 0.2 * rnd(i, 3, 9)
    quad(kit, 'steel', at(b, 2.3, 0.2), at(a, 2.3, 0.2), at(a, 2.3, 1.6), at(b, 2.3, 1.6), mul(drum, 0.6), mul(drum, 0.6), drum, drum)
    tri(kit, 'steel', at(b, 2.25, 1.83), at(a, 2.25, 1.83), [cx, 1.83, cz], gap)
    quad(kit, 'steel', at(b, R, 1.45), at(a, R, 1.45), at(a, R, 2.2), at(b, R, 2.2), mul(WHEEL_C, 0.6), mul(WHEEL_C, 0.6), mul(WHEEL_C, k), mul(WHEEL_C, k)) // rim: side, top, the worn groove in it
    quad(kit, 'steel', at(b, R, 2.2), at(a, R, 2.2), at(a, R - 0.13, 2.2), at(b, R - 0.13, 2.2), WHEEL_L); quad(kit, 'steel', at(b, R - 0.13, 2.13), at(a, R - 0.13, 2.13), at(a, R - 0.36, 2.13), at(b, R - 0.36, 2.13), mul(WHEEL_C, 0.8 * k))
    quad(kit, 'steel', at(b, R - 0.36, 2.2), at(a, R - 0.36, 2.2), at(a, R - 0.5, 2.2), at(b, R - 0.5, 2.2), WHEEL_L); quad(kit, 'steel', at(a, R - 0.5, 1.83), at(b, R - 0.5, 1.83), at(b, R - 0.5, 2.2), at(a, R - 0.5, 2.2), mul(WHEEL_C, 0.5), mul(WHEEL_C, 0.5), WHEEL_C, WHEEL_C)
  }
  for (let i = 0; i < 6; i++) { // the spokes: broad at the hub, a rib along each
    const a = (i / 6) * 6.28319 + 0.3, c = Math.cos(a), s = Math.sin(a), P = (r: number, v: number, y: number): V3 => [cx + c * r - s * v, y, cz + s * r + c * v], k = i === 2 ? RUST : WHEEL_C, r1 = R - 0.42
    for (const [y0, y1, w0, w1, p] of [[1.8, 2.14, 0.4, 0.27, k], [2.14, 2.24, 0.1, 0.07, WHEEL_L]] as const) { quad(kit, 'steel', P(0.4, w0, y1), P(r1, w1, y1), P(r1, -w1, y1), P(0.4, -w0, y1), mul(p, 1.05)); quad(kit, 'steel', P(0.4, w0, y0), P(r1, w1, y0), P(r1, w1, y1), P(0.4, w0, y1), mul(p, 0.65)); quad(kit, 'steel', P(r1, -w1, y0), P(0.4, -w0, y0), P(0.4, -w0, y1), P(r1, -w1, y1), mul(p, 0.65)) }
  }
  rod(kit, [cx, 1.8, cz], [cx, 2.3, cz], 0.74, 16, WHEEL_C, mul(WHEEL_L, 0.95)); rod(kit, [cx, 2.3, cz], [cx, 2.42, cz], 0.4, 12, WHEEL_C, WHEEL_L)
  for (let i = 0; i < 6; i++) { const p = at((i / 6) * 6.283 + 0.82, 0.57, 2.3); rod(kit, p, [p[0], 2.37, p[2]], 0.07, 5, WHEEL_C, S('#4f5a5d')) }
  // the belt: still round its west and north, off it in the east, over the edge and down
  const on = Array.from({ length: 16 }, (_, i): V3 => { const a = 2.1 + (i / 15) * 4.18, p = at(a, R + 0.05, 1.86); return p })
  for (let i = 0; i < 15; i++) { const a = on[i], b = on[i + 1], m = mul(RUBBER, 0.8 + 0.3 * rnd(i, 4, 4)); quad(kit, 'steel', [b[0], 1.42, b[2]], [a[0], 1.42, a[2]], [a[0], 2.28, a[2]], [b[0], 2.28, b[2]], mul(m, 0.7), mul(m, 0.7), m, m); const q = (p: V3): V3 => [cx + (p[0] - cx) * 0.965, 2.28, cz + (p[2] - cz) * 0.965]; quad(kit, 'steel', [b[0], 2.28, b[2]], [a[0], 2.28, a[2]], q(a), q(b), mul(RUBBER2, 1.1)); quad(kit, 'steel', q(a), [q(a)[0], 2.13, q(a)[2]], [q(b)[0], 2.13, q(b)[2]], q(b), RUBBER) }
  const e = (t: number): [V3, V3] => { const zz = cz + t * 1.75, y = 1.86 * (1 - t) ** 1.3 + 0.06, h = 0.42 * (1 - t) ** 0.8, lie = 0.42 * t; return [[cx + R + 0.05 + lie * 0.35, y + h, zz], [cx + R + 0.05 - lie * 1.6, Math.max(0.04, y - h), zz]] }
  for (let i = 0; i < 6; i++) { const [a, b] = e(i / 6), [c, d] = e((i + 1) / 6), m = mul(RUBBER2, 0.8 + 0.1 * (i % 2)); quad(kit, 'steel', d, b, a, c, mul(m, 0.8), mul(m, 0.8), m, m); quad(kit, 'steel', b, d, c, a, mul(m, 0.8), mul(m, 0.8), m, m) }
}
const belts = (...p: V2[]): Own => own(p, (k, X, Z, s) => flat(k, (q) => belt(q, along(p.map(([a, b]): V3 => [X + a, 0.035, Z + b])), 0.85, s)))
/** a strip of belt hung over a wall, down its south face */
const hung = (x: number, z: number, l = 1.5): Own => own([[x, z]], (k, X, Z, s) => { const a = X + x, b = Z + z; belt(k, [[a, WALL_H + 0.03, b - 0.22], [a + 0.02, WALL_H + 0.05, b + 0.22]], 0.85, s); belt(k, [[a + 0.02, WALL_H + 0.05, b + 0.24], [a + 0.05, WALL_H - l * 0.5, b + 0.27], [a + 0.1, WALL_H - l, b + 0.33]], 0.85, s + 1, [0, 0, 1]) })
/** a length of the frame a belt ran on: two rails, a pale roller every half metre. `p`, `u`: along it and across it */
function frame(kit: Kit, o: V3, p: V3, u: V3, l: number, w: number, r: number, seed: number): void {
  const P = (a: number, b: number): V3 => [o[0] + p[0] * a + u[0] * b, o[1] + p[1] * a + u[1] * b, o[2] + p[2] * a + u[2] * b], n = Math.round(l / 0.23)
  for (const b of [0, w]) rod(kit, P(0, b), P(l, b), r * 0.7, 4, WHEEL_C, WHEEL_L)
  for (let i = 0; i < n; i++) if (rnd(seed, i) > 0.1) { const a = (i + 0.5) * (l / n); rod(kit, P(a, w * 0.06), P(a + (rnd(seed, i, 2) - 0.5) * 0.06, w * 0.94), r, 5, mul(rnd(seed, i, 3) < 0.2 ? RUST : S('#80837d'), 0.9 + 0.2 * rnd(seed, i, 4)), PAINT.dark) }
}
const frameLean = (a: V2, l: number): Own => own([a], (k, X, Z, s) => frame(k, [X + a[0], 0.12, Z + a[1] + 0.22], [1, 0, 0], unit([0, 1, -0.1]), l, 1.15, 0.085, s))
const frameTop = (a: V2, l: number, ns = false): Own => own([a], (k, X, Z, s) => frame(k, [X + a[0], WALL_H + 0.09, Z + a[1]], ns ? [0, 0, 1] : [1, 0, 0], ns ? [1, 0, 0] : [0, 0, 1], l, ns ? 0.5 : 0.36, 0.08, s))
const frameFloor = (a: V2, l: number, yaw: number): Own => own([a], (k, X, Z, s) => flat(k, (q) => frame(q, [X + a[0], 0.07, Z + a[1]], [Math.cos(yaw), 0, Math.sin(yaw)], [-Math.sin(yaw), 0, Math.cos(yaw)], l, 0.95, 0.07, s)))
export const WHEEL: readonly Own[] = [
  belts([13.6, 10.15], [14.3, 11.6], [16.3, 12.8], [15.7, 15.5], [15.4, 18.0]), belts([5.4, -2.2], [5.9, 0.5], [6.7, 2.8], [7.3, 4.6]), belts([-2.2, 5.3], [0.5, 5.9], [3.2, 7.5], [7.4, 8.0]), belts([23.8, 6.3], [21.5, 5.7], [19.4, 4.3], [14.9, 5.3]),
  hung(9.3, 0.8), hung(20.0, 0.8, 1.3), hung(3.6, 15.8), hung(11.9, 15.8, 1.3),
  frameLean([10.3, 1], 2.5), frameLean([13.4, 1], 2.4), frameLean([1.2, 1], 2.0),
  frameTop([0.25, 10.2], 4.2, true), frameTop([21.25, 10.2], 4.2, true), frameTop([5.4, 15.62], 4.6), frameTop([13.0, 0.62], 4.2),
  frameFloor([2.2, 13.4], 3.4, -0.25), frameFloor([18.9, 11.6], 2.8, 1.25), frameFloor([2.0, 2.9], 2.1, 0.5), frameFloor([6.6, 12.1], 2.4, 0.2),
]

// ---- the Camp

const SOOT = S('#2b2a29'), BRICK = S('#5d5851'), BLACK = S('#25282a'), BAG = S('#6b634f'), CANVAS = S('#4f5343'), TIN = S('#6a6b66')
/** where its fan turns: the middle of it, from the block's north-west corner */
export const FAN_AT: V3 = [3.24, 2.06, 1.76]
/** The fan alone, round its own middle: siegeScene.ts turns it. */
export function fan(): Kit {
  const k = newKit(), n = 5, c = S('#a2a69f')
  for (let i = 0; i < n; i++) { const a = (i / n) * 6.28319, P = (r: number, v: number, y: number): V3 => [Math.cos(a) * r - Math.sin(a) * v, y, Math.sin(a) * r + Math.cos(a) * v]; quad(k, 'steel', P(0.1, 0.07, -0.03), P(0.5, 0.17, -0.06), P(0.5, -0.14, 0.05), P(0.1, -0.07, 0.03), c, mul(c, 0.8), mul(c, 1.15), c) }
  rod(k, [0, -0.06, 0], [0, 0.09, 0], 0.13, 8, PAINT.metal, mul(PAINT.metal, 1.2)); return k
}
/** Two soot-black chimneys on the boiler house, the cooler with the only fan that runs, the only lamp that burns. */
export function stack(kit: Kit, [x, z, w, d]: Rect): void {
  box(kit, x + w / 2, 0, z + d / 2, w, 0.3, d, PAINT.plinth, { bevel: 0.05, foot: 0.6, top: PAINT.plinthTop })
  const s = z + d - 0.08
  box(kit, x + 1.32, 0.3, z + 1.77, 2.46, 1.62, 2.28, BRICK, { bevel: 0.1, foot: 0.6, top: mul(BRICK, 1.25) })
  for (const q of [0.35, 1.32, 2.3]) box(kit, x + q, 0.3, z + 1.77, 0.14, 1.66, 2.34, PAINT.metal, { foot: 0.6, top: mul(PAINT.metal, 1.2) })
  for (const q of [0.84, 1.81]) { box(kit, x + q, 0.5, s + 0.005, 0.62, 0.7, 0.05, BLACK); for (let i = 0; i < 3; i++) box(kit, x + q, 0.6 + i * 0.2, s + 0.03, 0.56, 0.06, 0.04, PAINT.metal) } // fire doors
  box(kit, x + 1.32, 1.9, z + 1.05, 1.7, 0.34, 0.5, mul(PAINT.metal, 0.85), { bevel: 0.05, top: PAINT.edge }) // the flue between them
  for (const [q, h] of [[0.72, 4.15], [1.86, 3.75]]) { // the chimneys: grey at the foot, black at the mouth, two worn bands
    const cx = x + q, cz = z + 2.3, r = 0.4, n = 14, P = (i: number, y: number, e = r): V3 => [cx + Math.cos((i / n) * 6.28319) * e, y, cz + Math.sin((i / n) * 6.28319) * e], G1 = S('#77746d'), hs = [1.9, 2.4, (1.9 + h) / 2, h], cs = [[mul(G1, 0.7), G1], [G1, mul(G1, 0.7)], [SOOT, SOOT]]
    for (let i = 0; i < n; i++) { for (let j = 0; j < 3; j++) tri2(kit, P(i + 1, hs[j]), P(i, hs[j]), P(i, hs[j + 1]), P(i + 1, hs[j + 1]), cs[j][0], cs[j][1]); quad(kit, 'steel', P(i + 1, h), P(i, h), P(i, h, 0.29), P(i + 1, h, 0.29), S('#504d49')); quad(kit, 'steel', P(i, h - 0.3, 0.29), P(i + 1, h - 0.3, 0.29), P(i + 1, h, 0.29), P(i, h, 0.29), mul(SOOT, 0.5)); tri(kit, 'steel', P(i + 1, h - 0.3, 0.29), P(i, h - 0.3, 0.29), [cx, h - 0.3, cz], mul(SOOT, 0.35)) }
    for (const y of [2.15, (1.9 + h) / 2 - 0.1]) rod(kit, [cx, y, cz], [cx, y + 0.13, cz], r + 0.05, n, PAINT.metal, PAINT.edge)
    rod(kit, [cx, 3.0, cz], [x + (q < 1 ? 0.15 : 2.45), 1.95, z + 2.85], 0.02, 3, PAINT.edge)
  }
  // the cooler: fins to the south, the fan's square mouth on top, its guard
  const gx = x + FAN_AT[0], gz = z + FAN_AT[2]
  box(kit, gx, 0.3, z + 1.77, 1.3, 1.55, 2.28, S('#5f6866'), { bevel: 0.06, foot: 0.6, top: S('#7d8785') })
  for (let i = 0; i < 9; i++) box(kit, gx - 0.52 + i * 0.13, 0.55, s + 0.01, 0.05, 1.05, 0.07, PAINT.edge, { foot: 0.6 })
  box(kit, gx, 1.85, gz, 1.24, 0.06, 1.24, mul(BLACK, 1.5)); for (const e of [-1, 1]) { box(kit, gx + e * 0.6, 1.85, gz, 0.1, 0.26, 1.3, S('#7d8785'), { top: PAINT.edge }); box(kit, gx, 1.85, gz + e * 0.6, 1.1, 0.26, 0.1, S('#7d8785'), { top: PAINT.edge }) }
  // the lamp: a lit square on a post at the corner
  const lx = x + 2.58, lz = z + 2.82; rod(kit, [lx, 0.3, lz], [lx, 2.95, lz], 0.05, 6, PAINT.metal); box(kit, lx, 2.9, lz, 0.62, 0.2, 0.34, BLACK, { bevel: 0.03 })
  const L = hex('#f0c98d'), D = hex('#c58f4c'); quad(kit, 'glow', [lx - 0.26, 2.93, lz + 0.175], [lx + 0.26, 2.93, lz + 0.175], [lx + 0.26, 3.08, lz + 0.175], [lx - 0.26, 3.08, lz + 0.175], D, D, L, L); quad(kit, 'glow', [lx - 0.25, 3.105, lz + 0.12], [lx + 0.25, 3.105, lz + 0.12], [lx + 0.25, 3.105, lz - 0.12], [lx - 0.25, 3.105, lz - 0.12], L)
  for (const e of [-0.09, 0.09]) box(kit, lx + e, 3.09, lz, 0.025, 0.03, 0.34, BLACK)
}
const tri2 = (kit: Kit, a: V3, b: V3, c: V3, d: V3, lo: RGB, hi: RGB) => quad(kit, 'steel', a, b, c, d, lo, lo, hi, hi)
/** a cable on the floor: its two upper sides, all there is to see of it */
function cable(kit: Kit, at: readonly V3[], r: number, c: RGB): void {
  const side = at.map((_, i): V2 => { const a = at[Math.max(0, i - 1)], b = at[Math.min(at.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1; return [-(b[2] - a[2]) / l, (b[0] - a[0]) / l] })
  const P = (i: number, s: number): V3 => [at[i][0] + side[i][0] * s * r, s ? 0.01 : at[i][1], at[i][2] + side[i][1] * s * r], top = mul(c, 1.7), low = mul(c, 0.7)
  for (let i = 0; i + 1 < at.length; i++) { quad(kit, 'steel', P(i, 1), P(i + 1, 1), P(i + 1, 0), P(i, 0), low, low, top, top); quad(kit, 'steel', P(i + 1, -1), P(i, -1), P(i, 0), P(i + 1, 0), low, low, top, top) }
}
/** two thick black cables side by side */
const cables = (...p: V2[]): Own => own(p, (k, X, Z, s) => { for (const e of [-0.1, 0.1]) cable(k, along(p.map(([a, b], i): V3 => [X + a + e * (1 + rnd(s, i, 3)), 0.14, Z + b + e * (1 + rnd(s, i, 4))]), 0.9), 0.085, e > 0 ? BLACK : S('#34383a')) })
function bag(kit: Kit, x: number, y: number, z: number, ns: boolean, seed: number, full: boolean): void { const c = mul(BAG, 0.6 + 0.65 * rnd(seed, 1)); box(kit, x, y, z, ns ? 0.24 : 0.52, 0.17, ns ? 0.52 : 0.24, mul(c, 0.8), { top: c, yaw: (rnd(seed, 2) - 0.5) * 0.14, foot: 0.7, bevel: full ? 0.045 : 0, edge: mul(c, 0.95) }) }
/** sandbags laid like bricks along a wall, three or four high, stepped at their ends */
const bags = (a: V2, n: number, high: number, side: 0 | 1 | -1 = 0): Own => own([a], (k, X, Z, s) => { for (let j = 0; j < high; j++) for (let i = 0; i < n - j; i++) { const t = (i + j * 0.5 + 0.5) * 0.5, e = 0.13 - j * 0.012, q = s * 31 + j * 17 + i, f = j === high - 1; if (side) bag(k, X + a[0] + side * e, j * 0.15, Z + a[1] + t, true, q, f); else bag(k, X + a[0] + t, j * 0.15, Z + a[1] + e, false, q, f) } })
/** a low field cot: canvas between two poles, a rolled blanket, the head end to the north */
const cot = (x: number, z: number, yaw = 0): Own => own([[x, z]], (k, X, Z, s) => flat(k, (kit) => {
  const c = Math.cos(yaw), n = Math.sin(yaw), P = (a: number, b: number, y: number): V3 => [X + x + a * c + b * n, y, Z + z + b * c - a * n]
  for (const e of [-0.36, 0.36]) rod(kit, P(e, -0.95, 0.13), P(e, 0.95, 0.13), 0.035, 4, PAINT.metal, PAINT.edge)
  quad(kit, 'steel', P(-0.35, 0.9, 0.13), P(0.35, 0.9, 0.13), P(0.35, 0, 0.1), P(-0.35, 0, 0.1), CANVAS); quad(kit, 'steel', P(-0.35, 0, 0.1), P(0.35, 0, 0.1), P(0.35, -0.9, 0.13), P(-0.35, -0.9, 0.13), mul(CANVAS, 1.1))
  quad(kit, 'steel', P(-0.37, 0.75, 0.15), P(0.37, 0.7, 0.15), P(0.37, -0.1 + 0.3 * rnd(s, 1), 0.15), P(-0.37, -0.2 + 0.3 * rnd(s, 2), 0.15), S('#5b4f42')); rod(kit, P(-0.27, -0.72, 0.13), P(0.27, -0.72, 0.13), 0.085, 6, S('#77705f'))
}))
/** emptied tins thrown on a heap, some standing, most not */
const tins = (x: number, z: number): Own => own([[x, z]], (k, X, Z, s) => flat(k, (q) => { stain(q, X + x, 0.01, Z + z, 0.55, s, S('#3a332c')); for (let i = 0; i < 11; i++) { const a = rnd(s, i) * 6.283, d = rnd(s, i, 2) * 0.55, px = X + x + Math.cos(a) * d * 1.3, pz = Z + z + Math.sin(a) * d, e = rnd(s, i, 3) * 6.283, up = i % 4 === 0; rod(q, [px, 0.07, pz], up ? [px, 0.19, pz] : [px + Math.cos(e) * 0.17, 0.07, pz + Math.sin(e) * 0.17], 0.07, 5, mul(i % 3 ? TIN : RUST, 0.8 + 0.4 * rnd(s, i, 4)), up ? mul(TIN, 0.5) : mul(TIN, 1.2)) } }))
export const CAMP: readonly Own[] = [
  cables([8.95, 12.9], [7.0, 11.7], [3.4, 11.3], [0.4, 10.6], [-2.6, 11.2]), cables([13.1, 12.2], [14.5, 10.2], [13.9, 5.2], [11.4, 0.6], [11.0, -2.8]), cables([13.1, 13.2], [15.1, 11.4], [18.4, 8.2], [21.6, 7.2], [23.3, 8.2], [23.5, 10.6], [26.0, 11.2], [29.4, 11.1], [30.6, 10.3]),
  cables([10.0, 14.05], [8.4, 15.2], [5.6, 15.3], [4.6, 17.6], [5.2, 19.4]), cables([12.4, 14.05], [13.6, 15.4], [16.2, 15.7], [16.9, 17.6], [16.3, 19.4]), cables([7.0, 11.7], [8.5, 8.6], [8.7, 4.4], [8.0, 1.6]),
  bags([1.2, 1], 11, 4), bags([15.2, 1], 10, 4), bags([3.95, 6], 4, 3), bags([15.95, 14], 4, 3), bags([1, 14.2], 5, 3, 1), bags([21, 9.6], 7, 4, -1), bags([30.3, 1], 5, 4), bags([22, 2.2], 7, 4, 1), bags([33, 7.2], 9, 4, -1),
  cot(1.9, 15.6, 0.06), cot(18.7, 14.9, -0.1), cot(19.8, 15.3, 0.08), cot(3.3, 8.7, 1.5), cot(31.4, 5.0, -0.05), tins(3.3, 14.6), tins(17.9, 16.2), tins(2.9, 3.1), tins(18.9, 3.4), tins(24.2, 11.6),
]
