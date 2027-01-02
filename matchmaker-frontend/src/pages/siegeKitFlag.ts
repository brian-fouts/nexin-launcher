// Nexin Siege's flag (docs/art/nexin-siege.md "The flag"): warm white cloth with one dark number, planted in a steel
// socket, carried in a bracket on the back, or stuck slanted in the floor. Plain triangles like siegeKitGeometry.ts; the
// cloth is worked out again each frame. It always billows a little toward the camera, or from 60 degrees above the number
// would be a thin line. No ring, glow or marker.
import { PAINT, box, hex, newKit, rod, type Kit, type RGB } from './siegeKitGeometry'

export type FlagState = 'planted' | 'carried' | 'dropped'
type V3 = [number, number, number]
export const POLE = 2.4, CLOTH_W = 1.45, CLOTH_H = 1.05
const NU = 14, NV = 7
const CLOTH = hex('#e6dfcc'), INK = hex('#26231f'), HEM = hex('#b3aa94')

/** Where the pole starts, which way it points, and the way the cloth flies (unit, level). */
export type FlagPose = { state: FlagState; x: number; y: number; z: number; /** level direction the cloth streams to */ dx: number; dz: number; t: number; /** which way a cloth flying straight up or down the screen tips, -1 to 1 (flagSide) */ side?: number; /** one of several on a back: how far its pole leans to the right of the screen */ lean?: number }

const CAM: V3 = [0, Math.sin(Math.PI / 3), Math.cos(Math.PI / 3)] // toward the camera
/** How far over a carried cloth flies at most, as an angle from straight up the screen: to a side and a little up, never down over his body. */
export const FLY = Math.atan2(1, 0.2)
/** s to swing over the top from one side to the other */
const SWING = 0.12
/** The next angle of a carried cloth that the wind blows along (dx, dz), level and of length 1: to the side the wind has it; blown
 *  straight down the screen, to the side it was on. It turns over the top, never below. */
export function flyStep(fly: number, dx: number, dz: number, dt: number): number {
  const side = Math.abs(dx) > 0.25 ? Math.sign(dx) : Math.sign(fly) || 1, want = dz > -0.2 ? side * FLY : Math.atan2(dx, -dz), step = (dt * 2 * FLY) / SWING
  return fly + Math.max(-step, Math.min(step, want - fly))
}
/** Keeps the cloth's tip steady while he runs north or south, and swings it over in a quarter second when he turns. */
export function flagSide(side: number, dx: number, dt: number): number {
  const want = Math.abs(dx) > 0.25 ? Math.sign(dx) : side < 0 ? -1 : 1
  return Math.max(-1, Math.min(1, side + Math.sign(want - side) * Math.min(Math.abs(want - side), dt * 8)))
}
/** the way the cloth hangs: half by its weight, half blown open toward the camera, or it would be a thin line from above */
export function hangDir(p: FlagPose): V3 {
  const side = p.side ?? (p.dx < 0 ? -1 : 1), v: V3 = [-CAM[1] * p.dz * side, -CAM[2] * p.dx * side * 0.9 - 0.42, CAM[1] * p.dx * side * 0.9], l = Math.hypot(...v)
  return [v[0] / l, v[1] / l, v[2] / l]
}
/** the pole's direction: upright; leaning a little back on a soldier; slanted when dropped */
export function poleDir(p: FlagPose): V3 {
  if (p.state === 'carried' && p.lean) { const q = Math.cos(p.lean); return [Math.sin(p.lean), q * Math.cos(0.12), -q * Math.sin(0.12)] }
  const a = p.state === 'dropped' ? 0.62 : p.state === 'carried' ? 0.12 : 0
  return [-p.dx * Math.sin(a) * (p.state === 'carried' ? -1 : 1), Math.cos(a), -p.dz * Math.sin(a) * (p.state === 'carried' ? -1 : 1)]
}
/** Several flags on one back stand in a fan, up the screen and to both sides, whichever way he turns: the i-th of k, from the left, as an
 *  angle from straight up the screen. None stands straight up, where its pole would cross his helmet when he walks away from the camera. */
export function fanAngle(i: number, k: number): number { return (FAN[Math.min(k, 5)] ?? FAN[1])[i] ?? 0 }
/** how far a pole leans for that: little, so the cloths fly over the walls */
export const FAN_LEAN = 0.42
const FAN: readonly (readonly number[])[] = [[], [0], [-0.7, 0.7], [-1.1, 0.15, 1.1], [-1.25, -0.42, 0.42, 1.25], [-1.4, -0.63, 0.15, 0.8, 1.42]]
/** a place on the cloth: u 0..1 away from the pole, v 0..1 down from the top */
export function clothAt(p: FlagPose, u: number, v: number): V3 {
  const d = poleDir(p), limp = p.state === 'dropped', L = POLE - 0.08, top = [p.x + d[0] * L, p.y + d[1] * L, p.z + d[2] * L], w = CLOTH_W * u, h = CLOTH_H * v
  // along the pole at the hoist, leaning toward the camera further out
  const o = limp ? [0, -Math.cos(0.5), Math.sin(0.5)] : hangDir(p), k = Math.min(1, u * 3), ease = k * k * (3 - 2 * k)
  const hang: V3 = [-d[0] * (1 - ease) + o[0] * ease, -d[1] * (1 - ease) + o[1] * ease, -d[2] * (1 - ease) + o[2] * ease]
  if (limp) { // hangs in folds beside the pole
    const out = CLOTH_W * 0.62 * u, fold = Math.sin(u * 11 + p.t * 0.9) * 0.05 * u, y = top[1] - h * 0.92 - out * 0.34 + hang[1] * 0
    return [top[0] + p.dx * out + hang[0] * h * 0.2 - p.dz * fold, Math.max(0.03 + 0.02 * u, y), top[2] + p.dz * out + o[2] * h * ease + p.dx * fold]
  }
  const gust = p.state === 'carried' ? 1.5 : 1, ph = u * 7.5 - p.t * (p.state === 'carried' ? 11 : 5), wave = Math.sin(ph + v * 0.9) * 0.075 * u * gust, sag = (p.state === 'carried' ? 0.1 : 0.22) * u * u
  return [top[0] + p.dx * w * 0.97 + hang[0] * h - p.dz * wave, top[1] - sag + hang[1] * h + wave * 0.5, top[2] + p.dz * w * 0.97 + hang[2] * h + wave * 0.6 + p.dx * wave * 0.3]
}

/** the numbers as strokes on a 0..1 square (x right, y down): straight stencil cuts */
const DIGITS: Record<number, [number, number, number, number][]> = {
  1: [[0.52, 0, 0.52, 1], [0.24, 0.24, 0.52, 0]],
  2: [[0.1, 0.02, 0.9, 0.02], [0.88, 0, 0.88, 0.5], [0.88, 0.46, 0.12, 0.96], [0.08, 0.98, 0.95, 0.98]],
  3: [[0.08, 0.02, 0.9, 0.02], [0.3, 0.49, 0.9, 0.49], [0.08, 0.98, 0.9, 0.98], [0.89, 0, 0.89, 1]],
  4: [[0.14, 0, 0.14, 0.62], [0.1, 0.62, 0.98, 0.62], [0.74, 0.1, 0.74, 1]],
  5: [[0.9, 0.02, 0.1, 0.02], [0.12, 0, 0.12, 0.47], [0.12, 0.45, 0.88, 0.45], [0.88, 0.45, 0.88, 1], [0.9, 0.98, 0.08, 0.98]],
}

/** The flag's triangles: pole and socket into `steel`, cloth and number into `glow`'s place are kept apart by the caller. */
export function buildFlag(p: FlagPose, n: number): { steel: Kit; cloth: Kit } {
  const steel = newKit(), d = poleDir(p), at = (l: number): V3 => [p.x + d[0] * l, p.y + d[1] * l, p.z + d[2] * l]
  rod(steel, at(p.state === 'dropped' ? -0.1 : 0), at(POLE), 0.035, 7, PAINT.metal, PAINT.edge)
  rod(steel, at(POLE), at(POLE + 0.1), 0.055, 7, PAINT.metal, PAINT.edge, 'steel', 0.02)
  if (p.state === 'carried') box(steel, p.x, p.y - 0.08, p.z, 0.15, 0.22, 0.15, PAINT.dark, { top: PAINT.metal })
  return { steel, cloth: cloth(p, n) }
}
/** the heavy steel socket a flag starts in: it stays when the flag is gone */
export function socket(kit: Kit, x: number, z: number): void {
  box(kit, x, 0, z, 1.0, 0.1, 1.0, PAINT.plinth, { bevel: 0.05, top: PAINT.plinthTop, foot: 0.6 })
  rod(kit, [x, 0.1, z], [x, 0.34, z], 0.2, 10, PAINT.metal, PAINT.dark, 'steel', 0.14)
  for (let i = 0; i < 4; i++) { const a = (i + 0.5) * (Math.PI / 2), c = Math.cos(a), s = Math.sin(a); box(kit, x + c * 0.3, 0.1, z + s * 0.3, 0.32, 0.12, 0.08, PAINT.dado, { yaw: -a, top: PAINT.edge }); box(kit, x + c * 0.55, 0.1, z + s * 0.55, 0.07, 0.05, 0.07, PAINT.metal) }
}

/** Cloth and number, both sides, with its own soft light and dark from the folds. */
export function cloth(p: FlagPose, n: number): Kit {
  const out = newKit(), g = out.glow, E = 1e-3
  const put = (q: V3, m: V3, c: RGB) => { g.pos.push(...q); g.nor.push(...m); g.uv.push(0, 0); g.col.push(...c) }
  // seen from the camera, is the cloth's pole edge on the left (1) or the right (-1)?
  const o = clothAt(p, 0.5, 0.5), ou = clothAt(p, 0.55, 0.5), ov = clothAt(p, 0.5, 0.55), A3 = [ou[0] - o[0], ou[1] - o[1], ou[2] - o[2]], B3 = [ov[0] - o[0], ov[1] - o[1], ov[2] - o[2]]
  const flip = (A3[1] * B3[2] - A3[2] * B3[1]) * CAM[0] + (A3[2] * B3[0] - A3[0] * B3[2]) * CAM[1] + (A3[0] * B3[1] - A3[1] * B3[0]) * CAM[2] < 0 ? 1 : -1
  const normal = (u: number, v: number): V3 => {
    const a = clothAt(p, u - E, v), b = clothAt(p, u + E, v), c = clothAt(p, u, v - E), e = clothAt(p, u, v + E), q = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], r = [e[0] - c[0], e[1] - c[1], e[2] - c[2]]
    const m: V3 = [r[1] * q[2] - r[2] * q[1], r[2] * q[0] - r[0] * q[2], r[0] * q[1] - r[1] * q[0]], l = Math.hypot(...m) || 1, s = m[1] + m[2] < 0 ? -1 / l : 1 / l // the side the camera sees
    return [m[0] * s, m[1] * s, m[2] * s]
  }
  const patch = (c: readonly (readonly [number, number])[], col: (u: number, v: number) => RGB, lift: number) => {
    const P = c.map(([u, v]) => { const q = clothAt(p, u, v), m = normal(u, v); return { q: [q[0] + m[0] * lift, q[1] + m[1] * lift, q[2] + m[2] * lift] as V3, m, c: col(u, v) } })
    for (const i of flip > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) put(P[i].q, P[i].m, P[i].c)
  }
  const shade = (u: number, v: number): RGB => { const k = 0.94 + 0.06 * Math.sin(u * 7.5 + v * 2) - 0.1 * v * v, e = u > 0.93 || v < 0.04 || v > 0.94 ? HEM : CLOTH; return [e[0] * k, e[1] * k, e[2] * k] }
  const us = [...Array.from({ length: NU }, (_, i) => (i / NU) * 0.93), 0.93, 1], vs = [0, 0.05, ...Array.from({ length: NV - 2 }, (_, i) => 0.05 + ((i + 1) / (NV - 1)) * 0.88), 0.93, 1]
  for (let i = 0; i + 1 < us.length; i++) for (let j = 0; j + 1 < vs.length; j++) patch([[us[i], vs[j + 1]], [us[i + 1], vs[j + 1]], [us[i + 1], vs[j]], [us[i], vs[j]]], (u, v) => shade(Math.min(us[i] + 1e-3, 0.999) > 0.92 ? 1 : Math.min(u, 0.92), vs[j] < 0.04 ? 0 : vs[j] >= 0.92 ? 1 : Math.min(0.93, Math.max(0.05, v))), 0)
  // the number reads left to right from the camera, whichever way the cloth flies
  const x0 = 0.5, w = 0.34, y0 = 0.17, hh = 0.66, t = 0.1
  for (const [ax, ay, bx, by] of DIGITS[n] ?? DIGITS[1]) {
    const A = [(ax - 0.5) * w, ay * hh + y0], B = [(bx - 0.5) * w, by * hh + y0], l = Math.hypot((B[0] - A[0]) * CLOTH_W, (B[1] - A[1]) * CLOTH_H), nx = (-(B[1] - A[1]) * CLOTH_H) / l, ny = ((B[0] - A[0]) * CLOTH_W) / l, s = 5
    for (let i = 0; i < s; i++) {
      const at = (k: number, q: number): [number, number] => [x0 + flip * (A[0] + (B[0] - A[0]) * k + ((nx * q * t) / CLOTH_W)), A[1] + (B[1] - A[1]) * k + (ny * q * t) / CLOTH_H]
      patch([at(i / s, -0.85), at((i + 1) / s, -0.85), at((i + 1) / s, 0.85), at(i / s, 0.85)], () => INK, 0.012)
    }
  }
  return out
}
