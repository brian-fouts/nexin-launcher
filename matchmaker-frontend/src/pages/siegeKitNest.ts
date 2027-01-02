// The nests of The Diggings, part of the map's own kit (docs/art/nexin-siege.md "What the map lacks"): the mouth, a real
// pit in a pale ring of spoil. Pure geometry like siegeKitGeometry.ts, drawn with its ground material. Metres.
import { cross, hex, mul, quad, rnd, sub, tri, unit, type Kit, type RGB, type V3 } from './siegeKitGeometry'

/** the ground texture's own mean, so a colour named here is the colour seen */
const GROUND_AVG = hex('#4d4137')
/** m: the opening, the top of the ring, and where the ring ends */
export const MOUTH = { hole: 0.6, crest: 0.75, high: 0.33, out: 1.06, deep: 1.25 } as const
const PALE = hex('#9a8d7b', GROUND_AVG), EARTH = hex('#4a3a2e', GROUND_AVG), BLACK: RGB = [0.004, 0.004, 0.004]
const mix = (a: RGB, b: RGB, k: number): RGB => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]

/** A flat broken stone: a crooked plate `w` x `l`, `t` thick, its middle at (x, y, z), lying along `yaw` and tipped up `tip` at its far end. */
export function slate(kit: Kit, x: number, y: number, z: number, w: number, l: number, t: number, yaw: number, tip: number, roll: number, seed: number, c: RGB = PALE): void {
  const n = 5 + Math.floor(rnd(seed, 1) * 3), cy = Math.cos(yaw), sy = Math.sin(yaw), ct = Math.cos(tip), st = Math.sin(tip), cr = Math.cos(roll), sr = Math.sin(roll)
  const at = (px: number, py: number, pz: number): V3 => { const a = px * cr - py * sr, b = px * sr + py * cr, d = b * ct + pz * st, e = -b * st + pz * ct; return [x + a * cy + e * sy, y + d, z - a * sy + e * cy] }
  const up: V3[] = [], dn: V3[] = []
  for (let i = 0; i < n; i++) { const a = ((i + (rnd(seed, i, 2) - 0.5) * 0.7) / n) * 2 * Math.PI, k = 0.78 + rnd(seed, i, 3) * 0.34, px = Math.cos(a) * w * 0.5 * k, pz = Math.sin(a) * l * 0.5 * k; up.push(at(px, t / 2 + (rnd(seed, i, 4) - 0.5) * t * 0.5, pz)); dn.push(at(px * 1.06, -t / 2, pz * 1.06)) }
  const top = mul(c, 0.95 + rnd(seed, 5) * 0.2), side = mul(c, 0.72), mid = at(0, t * 0.55, 0)
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; face(kit, mid, up[i], up[j], mul(top, 0.94 + rnd(seed, i, 6) * 0.12), at(0, 9, 0)); face(kit, up[i], dn[i], dn[j], side, at(0, 0, 0), true); face(kit, up[i], dn[j], up[j], side, at(0, 0, 0), true) }
}
/** a triangle that looks toward `to` (or away from it) */
function face(kit: Kit, a: V3, b: V3, c: V3, k: RGB, to: V3, away = false): void {
  const n = unit(cross(sub(b, a), sub(c, a))), d = sub(to, a), s = n[0] * d[0] + n[1] * d[1] + n[2] * d[2]
  if (s > 0 === !away) tri(kit, 'ground', a, b, c, k); else tri(kit, 'ground', a, c, b, k)
}

/** the ring's height at `r` metres from the middle */
export const spoil = (r: number): number => MOUTH.high * Math.max(0, 1 - Math.abs(r - MOUTH.crest) / 0.27) ** 0.8
/** A mouth in the ground, open. The sheet of ground over it has to be left out within MOUTH.hole. */
export function mouth(kit: Kit, x: number, z: number, seed = 1): void {
  const N = 40, prof: readonly (readonly [number, number, number])[] = [[0, -MOUTH.deep, 0], [0.34, -MOUTH.deep, 0], [0.50, -0.80, 0], [0.57, -0.34, 0.03], [0.60, -0.08, 0.22], [0.64, 0.16, 0.6], [0.69, 0.27, 0.95], [0.75, 0.31, 1.12], [0.83, 0.23, 1], [0.94, 0.09, 0.85], [MOUTH.out, -0.045, 0.62]]
  const wob = (i: number, k: number) => { const a = (i % N) / N * 2 * Math.PI; return Math.sin(a * 3 + seed) * 0.35 + Math.sin(a * 7 + seed * 2.1 + k) * 0.3 + (rnd(seed, i % N, k) - 0.5) * 0.9 }
  const at = (i: number, k: number): V3 => { const [r, y] = prof[k], a = (i / N) * 2 * Math.PI, q = r + (k > 2 && k < 10 ? wob(i, k) * 0.022 : 0); return [x + Math.sin(a) * q, y + (k > 4 && k < 10 ? wob(i, k + 20) * 0.045 : 0), z + Math.cos(a) * q] }
  const col = (i: number, k: number): RGB => { const v = prof[k][2]; return v < 0.01 ? BLACK : mul(mix(EARTH, PALE, Math.min(1, v)), (v < 0.5 ? v * 1.3 : 0.85) * (0.9 + 0.2 * rnd(seed, i % N, k + 40))) }
  for (let k = 0; k + 1 < prof.length; k++) for (let i = 0; i < N; i++) { const a = at(i, k), b = at(i + 1, k), c = at(i + 1, k + 1), d = at(i, k + 1); quad(kit, 'ground', d, c, b, a, col(i, k + 1), col(i + 1, k + 1), col(i + 1, k), col(i, k)) }
  // the slabs that were under here, thrown up round the edge
  for (let i = 0; i < 22; i++) {
    const a = ((i + (rnd(seed, i, 60) - 0.5) * 0.8) / 22) * 2 * Math.PI, far = rnd(seed, i, 61), r = 0.72 + far * 0.24, big = 0.15 + rnd(seed, i, 62) * 0.17, c = mul(PALE, 0.9 + rnd(seed, i, 63) * 0.3)
    slate(kit, x + Math.sin(a) * r, spoil(r) + 0.015, z + Math.cos(a) * r, big, big * (0.9 + rnd(seed, i, 64) * 0.6), 0.045 + rnd(seed, i, 65) * 0.03, a + (rnd(seed, i, 66) - 0.5), (far < 0.25 ? 0.35 : -0.55) * (0.5 + rnd(seed, i, 67)), (rnd(seed, i, 68) - 0.5) * 0.5, seed * 31 + i, c)
  }
}
