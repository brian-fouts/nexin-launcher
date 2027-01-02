// The nests of The Diggings (docs/art/nexin-siege.md "What the map lacks"): the mouth, a real pit in a pale ring of spoil,
// the core, a fist of stone ribs round a heart of ore, the surge's hole and the rock pillar that stops the Delver. Every
// step of damage is its own shape. Pure geometry like siegeKitGeometry.ts, in its ground and steel materials. Metres.
import { PAINT, cross, hex, mul, newKit, quad, rnd, sub, tri, unit, type Kit, type RGB, type V3 } from './siegeKitGeometry'
import { BLACK, EARTH, PALE } from './siegeKitEarth'

const GROUND_AVG = hex('#4d4137')
/** m: the opening, the top of the ring, and where the ring ends */
export const MOUTH = { hole: 0.6, crest: 0.75, high: 0.33, out: 1.06, deep: 1.25 } as const
/** whole, hurt (66%), badly hurt (33%), shut or destroyed */
export type Step = 0 | 1 | 2 | 3
/** the step of a thing with this part of its health left */
export const stepOf = (health: number): Step => (health <= 0 ? 3 : health <= 0.33 ? 2 : health <= 0.66 ? 1 : 0)
const ORE = hex('#96692b', GROUND_AVG), ORE2 = hex('#b18238', GROUND_AVG), RIB = hex('#857c6f', GROUND_AVG), ROCK = hex('#8a7d6c', GROUND_AVG)
const mix = (a: RGB, b: RGB, k: number): RGB => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]
const TAU = Math.PI * 2, lerp = (a: number, b: number, k: number) => a + (b - a) * k
/** 0..1: a part of a change that begins at `a` and ends at `b` of it */
const late = (u: number, a: number, b: number) => { const t = Math.min(1, Math.max(0, (u - a) / (b - a))); return t * t * (3 - 2 * t) }
/** s a side takes to fall in, and the whole thing to shut or burst */
export const FALL_S = 0.25, SHUT_S = 0.5

/** A broken slab of 13 triangles: five crooked corners, `w` x `l`, `t` thick, along `yaw`, tipped up `tip` at its far end. */
export function slab(kit: Kit, x: number, y: number, z: number, w: number, l: number, t: number, yaw: number, tip: number, seed: number, c: RGB = PALE, m: 'ground' | 'steel' = 'ground'): void {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), ct = Math.cos(tip), st = Math.sin(tip), N = 5
  const at = (px: number, py: number, pz: number): V3 => { const d = py * ct + pz * st, e = -py * st + pz * ct; return [x + px * cy + e * sy, y + d, z - px * sy + e * cy] }
  const up: V3[] = [], dn: V3[] = []
  for (let i = 0; i < N; i++) { const a = ((i + (rnd(seed, i, 2) - 0.5) * 0.7) / N) * TAU, k = 0.85 + rnd(seed, i, 3) * 0.3, px = Math.sin(a) * w * 0.5 * k, pz = Math.cos(a) * l * 0.5 * k; up.push(at(px, t / 2 + (rnd(seed, i, 4) - 0.5) * t * 0.5, pz)); dn.push(at(px * 1.05, -t / 2, pz * 1.05)) }
  const top = mul(c, 0.95 + rnd(seed, 5) * 0.2), side = mul(c, 0.55)
  for (let i = 1; i + 1 < N; i++) tri(kit, m, up[0], up[i], up[i + 1], mul(top, 0.94 + rnd(seed, i, 6) * 0.12))
  for (let i = 0; i < N; i++) { const j = (i + 1) % N; tri(kit, m, dn[i], dn[j], up[j], side); tri(kit, m, dn[i], up[j], up[i], side) }
}
/** Rings of points round (x, z), from the middle outward: each says how far out, how high and what colour at a turn `a`. Bands between them. */
function lathe(kit: Kit, x: number, z: number, N: number, rings: readonly ((a: number, i: number) => readonly [number, number, RGB])[]): void {
  const p = rings.map((f, k) => Array.from({ length: N }, (_, i): [V3, RGB] => { const a = ((i + (k % 2) * 0.5) / N) * TAU, [r, y, c] = f(a, i); return [[x + Math.sin(a) * r, y, z + Math.cos(a) * r], c] }))
  const t = (u: [V3, RGB], v: [V3, RGB], w: [V3, RGB]) => { if (Math.hypot(...cross(sub(v[0], u[0]), sub(w[0], u[0]))) > 1e-7) tri(kit, 'ground', u[0], v[0], w[0], u[1], v[1], w[1]) }
  for (let k = 0; k + 1 < p.length; k++) for (let i = 0; i < N; i++) { const j = (i + 1) % N, A = p[k][i], B = p[k][j], C = p[k + 1][i], D = p[k + 1][j]; if (k % 2) { t(C, D, B); t(C, B, A) } else { t(C, B, A); t(C, D, B) } }
}
/** Steel torn open from below: the floor's plates bent up round (x, z), two-sided. */
function torn(kit: Kit, x: number, z: number, r: number, n: number, high: number, seed: number): void {
  for (let i = 0; i < n; i++) {
    const a = ((i + (rnd(seed, i, 80) - 0.5) * 0.5) / n) * TAU, w = (Math.PI / n) * (0.75 + rnd(seed, i, 81) * 0.3), h = high * (0.6 + rnd(seed, i, 82) * 0.6), q = r - 0.02 + rnd(seed, i, 83) * 0.06
    const P = (b: number, s: number, y: number): V3 => [x + Math.sin(b) * s, y, z + Math.cos(b) * s], A = P(a - w, q + 0.1, 0.004), B = P(a + w, q + 0.1, 0.004), C = P(a + w * 0.45, q - 0.05, h * 0.75), D = P(a - w * 0.5, q - 0.02, h), top = mul(PAINT.top, 0.8), dark = mul(PAINT.chip, 0.7)
    quad(kit, 'steel', A, B, C, D, mul(PAINT.chip, 0.9), mul(PAINT.chip, 0.9), top, top); quad(kit, 'steel', B, A, D, C, mul(dark, 0.4), mul(dark, 0.4), dark, dark)
  }
}

/** the ring's height at `r` metres from the middle */
export const spoil = (r: number): number => MOUTH.high * Math.max(0, 1 - Math.abs(r - MOUTH.crest) / 0.27) ** 0.8
/** rad: where a mouth's ring falls in first, always on the far side, whose slope the camera looks at */
export const fallsAt = (seed: number): number => Math.PI + (rnd(seed, 90) - 0.5) * 1.5
const apart = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)))
/** rad from there: where a hurt ring is cracked right through */
const CLEFTS = [0.55, 2.0, 3.3, -0.75, -2.0]
/** A mouth; the ground must be cut away within MOUTH.out - 0.06. `step` 3: shut. `metal`: it broke up through a floor. `u` 0..1: how far it has come from step `from` to this one. */
export function mouth(kit: Kit, x: number, z: number, seed = 1, step: Step = 0, metal = false, from: Step = step, u = 1): void {
  const wob = (a: number, k: number) => Math.sin(a * 3 + seed) * 0.4 + Math.sin(a * 7 + seed * 2.1 + k) * 0.35, sh = (k: number, i: number) => 0.9 + 0.2 * rnd(seed, i, k + 40), gone = fallsAt(seed)
  // the ring: cracked through in three places when hurt, one side of it slid into the pit when badly hurt
  const wholeAt = (a: number, s: Step) => (s ? CLEFTS.reduce((m, q, i) => Math.min(m, Math.max(0, apart(a, gone + q + (rnd(seed, i, 91) - 0.5) * 0.3) - 0.1) / 0.3), 1) : 1)
  const fellAt = (a: number, s: Step) => (s >= 2 ? Math.min(1, Math.max(0, 1.35 - apart(a, gone)) * 1.6) : 0)
  // where slab i of the ring lies at a step
  const lies = (i: number, s: Step) => { const a = ((i + (rnd(seed, i, 60) - 0.5) * 0.8) / 12) * TAU, far = rnd(seed, i, 61), f = fellAt(a, s) > 0.5, r = f ? 0.24 + far * 0.3 : 0.74 + far * 0.2; return { a, far, f, r, y: f ? -0.30 + (r - 0.24) * 0.75 : spoil(r) + 0.02 } }
  if (metal) torn(kit, x, z, MOUTH.out - 0.04, 9, 0.42, seed)
  if (step === 3) { // a pale heap with no black left: it wells up out of the pit while the ring slides in over it
    const up = late(u, 0, 0.9), side = late(u, 0.25, 1), old = from === 3 ? 2 : from, rim = (a: number) => 0.30 * (1 - 0.95 * fellAt(a, old)) * (0.1 + 0.9 * wholeAt(a, old)), dim = (c: RGB, k: number): RGB => mix(BLACK, c, k)
    lathe(kit, x, z, 14, [() => [0, lerp(-1.2, 0.40, up), dim(mul(PALE, 1.05), late(up, 0.15, 0.75))], (a, i) => [lerp(0.5, 0.42, up) + wob(a, 1) * 0.05, lerp(-0.72 + 0.38 * fellAt(a, old), 0.33 + wob(a, 2) * 0.03, up), dim(mul(PALE, 0.95 * sh(1, i)), late(up, 0.1, 0.7))], (a, i) => [0.8 + wob(a, 3) * 0.05, lerp(rim(a), 0.16, side), mul(PALE, 0.8 * sh(2, i))], () => [MOUTH.out + 0.02, -0.045, mul(mix(EARTH, PALE, 0.55), 0.9)]])
    for (let i = 0; i < 15; i++) { const a = i * 2.4 + rnd(seed, i, 60), r = 0.16 + 0.72 * Math.sqrt((i + 0.5) / 15), big = 0.30 + rnd(seed, i, 62) * 0.24, y = 0.43 - 0.36 * r * r + rnd(seed, i, 65) * 0.03, q = lies(i % 12, old), k = i < 12 ? late(u, 0.06 * (i % 5), 0.65 + 0.07 * (i % 5)) : up, sx = i < 12 ? Math.sin(q.a) * q.r : Math.sin(a) * r, sz = i < 12 ? Math.cos(q.a) * q.r : Math.cos(a) * r
      slab(kit, x + lerp(sx, Math.sin(a) * r, k), lerp(i < 12 ? q.y : -0.9, y, k) + 0.12 * Math.sin(k * Math.PI) * (i < 12 ? 1 : 0), z + lerp(sz, Math.cos(a) * r, k), big, big * (0.8 + rnd(seed, i, 64) * 0.6), 0.07, a + rnd(seed, i, 66), lerp(-0.5, -0.15 - r * 0.45 * (0.6 + rnd(seed, i, 67) * 0.7), k), seed * 31 + i, mul(PALE, 0.92 + rnd(seed, i, 63) * 0.3)) }
    return
  }
  const go = u * u, whole = (a: number) => lerp(wholeAt(a, from), wholeAt(a, step), go), fell = (a: number) => lerp(fellAt(a, from), fellAt(a, step), go) // it falls: slow at first
  const wall = (a: number, y: number, c: RGB): RGB => mix(c, mul(PALE, 0.62), Math.min(1, fell(a) * 1.3) * Math.min(1, 1.15 + y))
  lathe(kit, x, z, 18, [
    () => [0, -MOUTH.deep, BLACK],
    (a) => [0.52 - fell(a) * (0.44 + wob(a, 8) * 0.06), -0.72 + fell(a) * 0.38, wall(a, -0.3, BLACK)],
    (a, i) => [MOUTH.hole + wob(a, 3) * 0.02 - fell(a) * 0.02, -0.07 - fell(a) * 0.04, wall(a, 0, mul(mix(EARTH, PALE, 0.25), 0.28 * sh(3, i)))],
    (a, i) => { const k = whole(a), f = fell(a); return [0.70 + wob(a, 4) * 0.02 + f * 0.05, (0.28 + wob(a, 5) * 0.03) * k * (1 - f * 0.95), mul(mix(mul(EARTH, 0.3), PALE, k * 0.95), 0.95 * sh(4, i))] },
    (a, i) => { const k = whole(a), f = fell(a); return [0.80 + wob(a, 6) * 0.025, (0.30 + wob(a, 7) * 0.03) * (0.08 + 0.92 * k) * (1 - f * 0.9), mul(mix(mul(EARTH, 0.35), PALE, k), 1.05 * sh(5, i))] },
    (a, i) => [MOUTH.out + 0.02, -0.045, mul(mix(EARTH, PALE, 0.5 * whole(a)), 0.85 * sh(6, i))],
  ])
  for (let i = 0; i < 12; i++) { // the slabs that were under here, thrown up round the edge; cracked, every other one lies in two; fallen, they lie in the pit
    const p = lies(i, from), { a, far, f, r: r1, y: y1 } = lies(i, step), r = lerp(p.r, r1, go), big = 0.26 + rnd(seed, i, 62) * 0.18, c = mul(PALE, 0.92 + rnd(seed, i, 63) * 0.3), yaw = a + (rnd(seed, i, 66) - 0.5), tip = (far < 0.3 ? 0.35 : -0.5) * (0.5 + rnd(seed, i, 67)), drop = step && !f && wholeAt(a, step) < 0.5, two = step > 0 && i % 2 === 0, part = from > 0 ? 1 : go, y = lerp(p.y, y1, go) - (drop ? 0.5 * go : 0)
    if (drop && (u >= 1 || (from && !p.f && wholeAt(a, from) < 0.5))) continue // it fell out of the cleft
    for (const s of two ? [-1, 1] : [0]) slab(kit, x + Math.sin(a) * r + Math.cos(yaw) * s * big * (0.22 + 0.08 * part), y + (s > 0 ? 0.03 * part : 0), z + Math.cos(a) * r - Math.sin(yaw) * s * big * (0.22 + 0.08 * part), two ? big * 0.45 : big, big * (0.9 + rnd(seed, i, 64) * 0.5), 0.06, yaw + s * 0.22 * part, tip + s * 0.12 * part, seed * 31 + i + s * 400, c)
  }
}

// ---- the core
/** a part that turns about its own hinge: where that is, and the way out, so that it can swing outward */
export type Part = { kit: Kit; at: V3; out: V3 }
/** rad the ribs swing out, s they take, and the beats of the heart a second */
export const CORE_OPEN = 0.84, CORE_S = 1.5, HEART_HZ = 0.55
const RIBS = 7
/** which ribs are still whole at each step */
const WHOLE: readonly (readonly number[])[] = [[0, 1, 2, 3, 4, 5, 6], [0, 2, 3, 5, 6], [3, 6], []]
/** One rib `a` rad round, from its foot up and over, about a hinge at (0, 0, 0). `cut`: snapped off at this part of its length */
function rib(a: number, seed: number, cut: number): Kit {
  const kit = newKit(), big = 1 - 0.22 * Math.max(0, -Math.cos(a)), out = [Math.sin(a), Math.cos(a)], side = [Math.cos(a), -Math.sin(a)], line = [[0.12, -0.12], [0.26, 0.42], [0.10, 0.84], [-0.28, 1.10], [-0.74, 1.14]], wide = [0.30, 0.36, 0.33, 0.25, 0.07], thick = [0.20, 0.19, 0.17, 0.13, 0.05]
  const P = (k: number, s: number, t: number): V3 => { // k: 0 at the foot, 4 at the tip; s across, t 1 on its back, -1 inside
    const e = Math.min(k, 4 * cut), i = Math.min(3, Math.floor(e)), f = e - i, o = (line[i][0] + (line[i + 1][0] - line[i][0]) * f) * big, y = (line[i][1] + (line[i + 1][1] - line[i][1]) * f) * big, w = (wide[i] + (wide[i + 1] - wide[i]) * f) * (0.94 + rnd(seed, i, 1) * 0.12), h = thick[i] + (thick[i + 1] - thick[i]) * f, n = unit([line[i + 1][1] - line[i][1], line[i][0] - line[i + 1][0], 0]), q = o + n[0] * h * t
    return [out[0] * q + side[0] * w * s, y + n[1] * h * t, out[1] * q + side[1] * w * s]
  }
  const n = Math.ceil(4 * cut - 1e-6), c = (k: number, v: number): RGB => mul(RIB, v * (0.72 + 0.36 * (k / 4)) * (0.92 + 0.16 * rnd(seed, k, 2)))
  for (let k = 0; k < n; k++) for (const [s0, t0, s1, t1, v] of [[-0.75, 1, 0.75, 1, 1.12], [0.75, 1, 1, -1, 0.72], [1, -1, -1, -1, 0.42], [-1, -1, -0.75, 1, 0.72]] as const) quad(kit, 'ground', P(k, s0, t0), P(k, s1, t1), P(k + 1, s1, t1), P(k + 1, s0, t0), c(k, v), c(k, v), c(k + 1, v), c(k + 1, v))
  if (cut < 1) quad(kit, 'ground', P(n, -0.75, 1), P(n, 0.75, 1), P(n, 1, -1), P(n, -1, -1), mul(PALE, 1.15)) // the break is pale
  return kit
}
/** a lump of ore, 8 triangles */
function lump(kit: Kit, x: number, y: number, z: number, r: number, seed: number, c: RGB): void {
  const w = rnd(seed, 9) * TAU, q = [0, 1, 2, 3].map((i): V3 => { const a = w + (i / 4) * TAU, k = r * (0.75 + rnd(seed, i) * 0.5); return [x + Math.sin(a) * k, y + (rnd(seed, i, 2) - 0.5) * r * 0.5, z + Math.cos(a) * k] })
  for (let i = 0; i < 4; i++) { const a = q[i], b = q[(i + 1) % 4]; tri(kit, 'ground', a, b, [x, y + r * 0.8, z], mul(c, 0.85 + rnd(seed, i, 3) * 0.3)); tri(kit, 'ground', b, a, [x, y - r * 0.7, z], mul(c, 0.5)) }
}
/** where piece `s` (0 near the foot, 1 above it) of rib `i` is while the core is open: what it falls from */
function ofRib(i: number, s: number, whole: boolean): { a: number; r: number; y: number; tip: number } {
  const a = ((i + 0.5) / RIBS) * TAU, big = 1 - 0.22 * Math.max(0, -Math.cos(a)), d = (s ? 0.95 : 0.42) * big, o = (s ? -0.08 : 0.24) * big, t = CORE_OPEN // as rib() and Ribs.pose() have it
  return whole ? { a, r: 0.9 + o * Math.cos(t) + d * Math.sin(t), y: 0.12 + d * Math.cos(t) - o * Math.sin(t), tip: s ? 1.05 : 0.7 } : s ? { a: a + 0.25, r: 1.32, y: 0.16, tip: 0.1 } : { a, r: 1.1, y: 0.28, tip: 0.7 }
}
/** The core at a step, its middle at (0, 0): what stands still, the ribs on their hinges, and the heart. `u` 0..1: how far it has come from step `from` to this one. */
export function core(seed: number, step: Step, from: Step = step, u = 1): { still: Kit; ribs: Part[]; heart: Kit } {
  const still = newKit(), heart = newKit(), ribs: Part[] = [], sh = (i: number, k: number) => 0.9 + 0.2 * rnd(seed, i, k)
  if (step === 3) { // burst: rubble and ore
    const up = late(u, 0.1, 1), old = from === 3 ? 0 : from // the heap comes up where the heart goes down, the ribs fall outward in pieces
    lathe(still, 0, 0, 14, [() => [0, lerp(0.06, 0.42, up), mix(mul(EARTH, 0.35), mul(ORE, 0.8), up)], (a, i) => [0.55 + Math.sin(a * 3) * 0.06, lerp(0.12, 0.34 + Math.sin(a * 5) * 0.05, up), mix(mul(EARTH, 0.5), mix(ORE, PALE, rnd(seed, i, 1)), up)], (a, i) => [1.05 + Math.sin(a * 4 + 1) * 0.1, lerp(0.22, 0.12, up), mul(mix(mix(ORE, RIB, rnd(seed, i, 2)), PALE, 0.5 * (1 - up)), 0.9)], () => [1.5, -0.045, mul(EARTH, 1.1)]])
    for (let i = 0; i < 14; i++) {
      const n = i % RIBS, s = i < RIBS ? 0 : 1, p = ofRib(n, s, WHOLE[old].includes(n)), w = 0.34 + rnd(seed, i, 3) * 0.24, a = p.a + (rnd(seed, i, 4) - 0.5) * 0.5, r = (s ? 1.15 : 0.62) + rnd(seed, i, 6) * 0.4, t0 = s ? 0 : 0.12, k = late(u, t0, 0.8 + t0), f = Math.min(1, Math.max(0, (u - t0) / 0.8))
      slab(still, Math.sin(lerp(p.a, a, k)) * lerp(p.r, r, k), lerp(p.y, r > 1.3 ? 0.1 : 0.44 - 0.26 * r, f * f), Math.cos(lerp(p.a, a, k)) * lerp(p.r, r, k), w, w * 1.6, 0.14, p.a + (rnd(seed, i, 4) - 0.5) * 1.6 * k, lerp(p.tip, (rnd(seed, i, 5) - 0.5) * 0.7, k), seed * 7 + i, i % 4 ? RIB : PALE)
    }
    for (let i = 0; i < 14; i++) { const a = i * 2.4 + 1, r1 = 0.2 + 1.25 * Math.sqrt((i + 0.5) / 14), k = late(u, 0.02 * i, 0.72 + 0.02 * i), r = lerp(0.3, r1, k); lump(still, Math.sin(a) * r, lerp(0.35, 0.42 - 0.27 * r1, k) + 0.5 * k * (1 - k), Math.cos(a) * r, 0.09 + rnd(seed, i, 7) * 0.08, seed * 11 + i, i % 2 ? ORE : ORE2) }
    return { still, ribs, heart }
  }
  lathe(still, 0, 0, 14, [() => [0, 0.06, mul(EARTH, 0.35)], (_a, i) => [0.74, 0.16, mul(EARTH, 0.5 * sh(i, 8))], (a, i) => [1.16 + Math.sin(a * 5 + seed) * 0.05, 0.24, mul(mix(EARTH, PALE, 0.7), 0.85 * sh(i, 9))], () => [1.5, -0.045, mul(mix(EARTH, PALE, 0.3), 0.9)]])
  for (let i = 0; i < 9; i++) { // metal it chewed and packed in between: plates on edge
    const a = ((i + 0.5) / 9) * TAU + rnd(seed, i, 10) * 0.3, r = 1.06 + rnd(seed, i, 11) * 0.16
    slab(still, Math.sin(a) * r, 0.30 - Math.max(0, -Math.cos(a)) * 0.05, Math.cos(a) * r, 0.34 + rnd(seed, i, 12) * 0.3, 0.5 + rnd(seed, i, 13) * 0.3, 0.05, a, -1.0 - rnd(seed, i, 14) * 0.35, seed * 13 + i, [mul(PAINT.metal, 0.62), mul(PAINT.chip, 0.75), mul(PAINT.rust, 1.05)][i % 3], 'steel')
  }
  for (let i = 0; i < RIBS; i++) {
    const a = ((i + 0.5) / RIBS) * TAU, whole = WHOLE[step].includes(i)
    ribs.push({ kit: rib(a, seed * 5 + i, whole ? 1 : 0.3 + 0.12 * rnd(seed, i, 20)), at: [Math.sin(a) * 0.9, 0.12, Math.cos(a) * 0.9], out: [Math.sin(a), 0, Math.cos(a)] })
    if (whole) continue
    const k = WHOLE[from].includes(i) ? u * u : 1, p = ofRib(i, 1, true), b = lerp(a, a + 0.25, k); slab(still, Math.sin(b) * lerp(p.r, 1.32, k), lerp(p.y, 0.16, k), Math.cos(b) * lerp(p.r, 1.3, k), 0.3, 0.72, 0.16, b + 1.2 * k, lerp(p.tip, 0.1, k), seed * 3 + i, RIB) // the piece lies at its foot, and ore has run out
    for (let j = 0; j < 3; j++) { const c = a - 0.25 + j * 0.2, r = lerp(0.6, 1.12 + rnd(seed, i, 30 + j) * 0.3, k); lump(still, Math.sin(c) * r, 0.14 + 0.8 * k * (1 - k), Math.cos(c) * r, 0.1 + 0.05 * rnd(seed, i, 40 + j), seed + i * 9 + j, j % 2 ? ORE : ORE2) }
  }
  for (let i = 0; i < 17; i++) { const a = i * 2.4, y = 1 - ((i + 0.5) / 17) * 1.05, r = Math.sqrt(Math.max(0, 1 - y * y)) * 0.48; lump(heart, Math.sin(a) * r, 0.42 + y * 0.40, Math.cos(a) * r, 0.25 - 0.04 * rnd(seed, i, 50), seed * 17 + i, mul(i % 3 ? ORE : ORE2, 0.62 + 0.45 * Math.max(0, y))) }
  return { still, ribs, heart }
}

// ---- the surge's hole: one sheet of cracked plates, moved by siegeNestWorks.ts
/** m from the middle of each ring, and its height: an old dish, heaved up, open. The ground is cut away within DISH_CUT. */
export const DISH = { n: 15, r: [0, 0.38, 0.72, 1.02, 1.3, 1.56], dish: [-0.17, -0.155, -0.12, -0.07, -0.01, -0.045], heave: [0.60, 0.52, 0.34, 0.16, 0.04, -0.045], open: [-1.35, -1.3, -0.35, 0.24, 0.16, -0.045] } as const
export const DISH_CUT = 1.5

// ---- the rock pillar
/** slabs that can fall off its face, in the order they do */
export const PILLAR_SKIN = 4
// its north half stays low: seen from the south, somebody close north of it still shows head and shoulders
const COLUMNS = [[-0.72, -0.94, 0.05, -0.1, 1.45], [0.05, -0.9, 0.74, 0.0, 1.6], [-0.74, -0.1, -0.02, 0.72, 2.95], [-0.02, 0.0, 0.74, 0.74, 2.7]], SKIN = [[-0.34, 0.72, 0.52, 0.99, 2.45], [0.74, -0.5, 0.99, 0.55, 1.43], [-0.99, -0.62, -0.74, 0.42, 1.43], [0.5, 0.6, 0.97, 0.98, 1.75]]
/** A square-shouldered column of upright slabs, 2 x 2 m, with a dark ring of old scrapes at plough height. `part` -1: what always stands; 0..3: one slab of its face */
export function pillar(kit: Kit, x: number, z: number, seed: number, part = -1): void {
  (part < 0 ? COLUMNS : [SKIN[part]]).forEach(([x0, z0, x1, z1, h], q) => {
    const k = part < 0 ? q : part + 4, c = [[x0, z1], [x1, z1], [x1, z0], [x0, z0]], tone = 0.9 + rnd(seed, k, 4) * 0.22, lean = (rnd(seed, k, 3) - 0.5) * 0.05, j = (i: number, m: number) => (rnd(seed, k * 10 + i, m) - 0.5) * 0.12
    const P = (i: number, y: number): V3 => { const n = i % 4; return [x + c[n][0] * (1 - y * 0.015) + j(n, 1) + lean * y, y, z + c[n][1] * (1 - y * 0.015) + j(n, 2)] }, top = (i: number) => h + (rnd(seed, k * 10 + (i % 4), 5) - 0.5) * 0.34
    for (let i = 0; i < 4; i++) { const a = [0, 0.42, 1.0, top(i)], b = [0, 0.42, 1.0, top(i + 1)]; [[0.62, 0.85], [0.36, 0.44], [0.86, 1.04]].forEach(([l, u], r) => quad(kit, 'ground', P(i, a[r]), P(i + 1, b[r]), P(i + 1, b[r + 1]), P(i, a[r + 1]), mul(ROCK, tone * l), mul(ROCK, tone * l), mul(ROCK, tone * u), mul(ROCK, tone * u))) }
    quad(kit, 'ground', P(0, top(0)), P(1, top(1)), P(2, top(2)), P(3, top(3)), mul(ROCK, tone * 1.16))
  })
}
