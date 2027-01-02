// The earth over a Moundjaw (docs/art/nexin-siege.md "Coming up, warning, dying"): the ground lifts to a cracked dome, breaks
// open in a ring of clods, and lies as loose earth until it sinks back. Dark plates of the soil itself on pale dry earth, so
// the cracks are what is seen: no ring, arrow or glow. Every mound of the match is in one mesh: one draw call, one for its
// shadow. Only those that move are worked out. `pose` is pure: the same numbers give the same mound.
import * as THREE from 'three'
import { mul, rnd, type RGB } from './siegeKitGeometry'
import { EARTH, PALE } from './siegeKitEarth'
import type { SiegeGrit } from './siegeGrit'

export const MOUNDS = 10
/** m: the dome's radius and height, as the rules have it: 1 m round, 0.25 high. s: it has risen by then, and then lies still */
export const DOME_R = 0.5, DOME_H = 0.25, RISEN_S = 0.85, WARN_S = 1.0
/** s: loose earth lies this long after the animal has left it, and sinks in this time */
export const LIE_S = 1.2, SINK_S = 2.2
/** the plates: rings of them, how many in each, and where each ring ends */
const RINGS = [1, 6, 11] as const, EDGE = [0.15, 0.335, DOME_R] as const
const PLATES = 18, BED_N = 20, BED_R = [0, 0.2, 0.4, 0.58, 0.74, 0.86] as const
const clamp = (v: number) => Math.min(1, Math.max(0, v)), smooth = (v: number, a: number, b: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t) }
/** corners of plate tops and sides, and of the bed under them, a mound */
const PLATE_V = 36, BED_V = (BED_R.length - 1) * BED_N * 6
export const MOUND_V = PLATES * PLATE_V + BED_V

/** s into a mound: the dome's height 0..1. It heaves three times, each higher, and lies still from RISEN_S on */
export const rise = (t: number): number => 0.30 * smooth(t, 0, 0.17) + 0.30 * smooth(t, 0.27, 0.47) + 0.40 * smooth(t, 0.57, RISEN_S)
/** how high the dome stands `r` metres from its middle */
export const domeAt = (r: number, up: number): number => DOME_H * up * Math.max(0, 1 - (r / (DOME_R * 1.06)) ** 2) ** 0.72

export type MoundPose = { /** dome 0..1 */ up: number; /** s since it broke, below 0: not yet */ open: number; /** s between the first and the last plate thrown aside */ spread: number; /** 0..1 sunk in */ gone: number; seed: number; /** s since it began: the cracks open over the first OPEN_S */ age?: number }
/** s: by then the pattern of cracks is there; it comes from the middle out, hair-thin first */
export const OPEN_S = 0.15
/** the soil's own brightness, as the ground round it is drawn */
export const WHOLE = 0.83
type V = [number, number, number]
const blend = (a: RGB, b: RGB, k: number): RGB => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]
/** the loose heap `r` metres from its middle: a low wall round a shallow middle */
const pile = (r: number): number => r > 0.84 ? 0 : 0.06 * (1 - (r / 0.84) ** 2) + 0.10 * Math.exp(-(((r - 0.52) / 0.16) ** 2))
/** Writes one mound round (0, 0, 0): places, normals, colours, each `at` corners in. */
export function pose(q: MoundPose, P: Float32Array, N: Float32Array, C: Float32Array, at: number, x0 = 0, z0 = 0): void {
  let v = at * 3
  const put = (a: V, b: V, c: V, ca: RGB, cb = ca, cc = ca) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2], nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, l = Math.hypot(nx, ny, nz) || 1
    for (const [p, k] of [[a, ca], [b, cb], [c, cc]] as const) { P[v] = p[0] + x0; P[v + 1] = p[1]; P[v + 2] = p[2] + z0; N[v] = nx / l; N[v + 1] = ny / l; N[v + 2] = nz / l; C[v] = k[0]; C[v + 1] = k[1]; C[v + 2] = k[2]; v += 3 }
  }
  const { up, seed } = q, sunk = -0.34 * q.gone, crack = smooth(up, 0, 0.85), broke = q.open >= 0, age = broke ? 9 : q.age ?? 9
  /** 0 where the ground is still whole, 1 where its cracks are as clear as they get, `r` metres out */
  const shows = (r: number): number => { const t = 0.02 + 0.055 * Math.min(1, r / DOME_R); return smooth(age, t, t + OPEN_S / 2) }
  const dry: RGB = [PALE[0] * 2.1, PALE[1] * 2.1, PALE[2] * 2.0], loose = mul(EARTH, 1.9), dark = mul(EARTH, 1.15)
  let n = 0
  for (let ring = 0; ring < 3; ring++) for (let i = 0; i < RINGS[ring]; i++, n++) {
    const k = RINGS[ring], r0 = ring ? EDGE[ring - 1] : 0, r1 = EDGE[ring], side0 = (e: number) => ((e + ring * 0.37 + (ring ? 0.62 * (rnd(seed, e % k, 30 + ring) - 0.5) : 0)) / k) * 6.2832, a0 = side0(i), a1 = side0(i + 1), h = (s: number) => rnd(seed, n, s)
    // its four sides' corners, jittered the same way for both plates that share one
    const jig = (a: number, r: number, s: number): [number, number] => { const j = rnd(seed, Math.round(((a / 6.2832) % 1) * 97), s) - 0.5; return [a + (r < DOME_R && r > 0 ? j * 0.34 : 0), r * (1 + (r > 0 ? j * (r < DOME_R ? 0.42 : 0.26) : 0))] }
    const turns: [number, number][] = ring ? [jig(a0, r0, ring), jig(a0, r1, ring + 1), jig(a1, r1, ring + 1), jig(a1, r0, ring)] : [0, 1, 2, 3].map((e) => jig((e / 4 + 0.1) * 6.2832, r1, 1))
    // and the whole pattern is pulled askew, most in its middle, so no two domes crack alike and none looks laid
    const out = turns.map(([a, r]): [number, number] => { const x = Math.sin(a) * r, z = Math.cos(a) * r, w = 0.085 * Math.max(0, 1 - (r / DOME_R) ** 2); return [x + w * (Math.sin(z * 8 + seed * 1.7) + 0.8 * Math.sin(seed * 2.9)), z + w * (Math.sin(x * 7 + seed * 2.3) + 0.8 * Math.cos(seed * 4.1))] })
    const mx = (out[0][0] + out[1][0] + out[2][0] + out[3][0]) / 4, mz = (out[0][1] + out[1][1] + out[2][1] + out[3][1]) / 4, rm = Math.hypot(mx, mz), am = Math.atan2(mx, mz)
    const seen = shows(rm)
    // thrown aside one after another; `f`: s this one has been on its way
    const f = broke ? q.open - q.spread * (0.15 * h(1) + 0.85 * (i / k)) : -1, fly = f > 0, far = fly ? 1 - Math.exp(-f * 7) : 0
    const shrink = 1 - seen * (0.03 + (0.05 + 0.20 * h(14) ** 1.6) * crack) - (fly ? 0.10 * far : 0), go = ring ? (0.20 + 0.30 * h(2)) * (ring === 1 ? 1.15 : 0.62) : 0.55, am2 = ring ? am + (h(3) - 0.5) * 0.5 * far : am + (h(3) * 6.28 - am) * far, cr = rm * (1 + 0.07 * crack) + go * far
    const cx = Math.sin(am2) * cr, cz = Math.cos(am2) * cr, rest = 0.05 + 0.03 * h(4) + pile(cr)
    let cy = broke && f <= 0 && q.spread > 0 ? 0.012 + domeAt(rm, up) : domeAt(rm, up) + 0.012
    if (fly) cy = Math.max(rest, cy + (1.7 + 1.5 * h(5)) * f - 9.8 * 0.5 * f * f)
    // it leans with the dome, a little its own way; thrown, it turns over once or comes to lie askew
    const lean = ring && !fly ? Math.atan((domeAt(rm - 0.05, up) - domeAt(rm + 0.05, up)) / 0.1) : 0, own = (h(6) - 0.5) * 0.5 * crack, tip = fly ? lean + (0.25 + 0.55 * h(7)) * far * (h(8) > 0.4 ? 1 : -1) + Math.sin(Math.min(1, f * 3) * Math.PI) * 0.9 : lean + own, side = (fly ? (h(9) - 0.5) * 0.9 * far : 0) + (h(10) - 0.5) * 0.24 * crack
    const ct = Math.cos(tip), st = Math.sin(tip), cs = Math.cos(side), ss = Math.sin(side), sn = Math.sin(am2), cn = Math.cos(am2), thick = 0.045 + 0.055 * crack * (0.5 + h(11)) + (fly ? 0.03 : 0)
    // (along: out from the middle, across, height) in the plate's own measure, to the world
    const world = (e: number, c: number, y: number): V => { const c1 = c * cs - y * ss, y1 = c * ss + y * cs, e1 = e * ct + y1 * st, y2 = -e * st + y1 * ct; return [cx + sn * e1 + cn * c1, cy + y2 + sunk, cz + cn * e1 - sn * c1] }
    const flat = out.map(([x, z]): [number, number] => { const X = (x - mx) * shrink, Z = (z - mz) * shrink; return [X * Math.sin(am) + Z * Math.cos(am), X * Math.cos(am) - Z * Math.sin(am)] })
    const tone = WHOLE + (1.38 - WHOLE + 0.6 * (h(12) - 0.5) + 0.2 * crack) * seen, top = mul(EARTH, tone), rim = mul(EARTH, tone * (1 + 0.25 * seen)), skirt: RGB = broke ? mul(EARTH, tone * 0.8) : blend(top, [(dry[0] + EARTH[0] * 2) / 3, (dry[1] + EARTH[1] * 2) / 3, (dry[2] + EARTH[2] * 2) / 3], seen)
    // the top has a low middle line, so it isn't a tile
    const mid = world(0, 0, 0.012 + 0.018 * crack * h(13)), ts = flat.map(([e, c], j) => world(e, c, -0.010 * crack * rnd(seed, n, 20 + j))), lows = flat.map(([e, c]) => world(e * 0.78, c * 0.78, -thick))
    for (let e = 0; e < 4; e++) { const b = (e + 1) % 4; put(mid, ts[e], ts[b], top, rim, rim) }
    for (let e = 0; e < 4; e++) { const b = (e + 1) % 4; put(ts[e], lows[e], ts[b], skirt); put(ts[b], lows[e], lows[b], skirt) }
  }
  // what is under the plates: pale and dry inside the dome, then the loose heap the animal lies on
  const heap = broke ? smooth(q.open, 0, 0.22 + q.spread * 0.8) : 0
  const bed = (k: number, i: number): V => {
    const a = ((i + (k % 2) * 0.5) / BED_N) * 6.2832, j = i % BED_N, w = k ? rnd(seed, j, 40 + k) - 0.5 : 0, last = k === BED_R.length - 1, full = broke ? 0.50 / 0.86 + (1 - 0.50 / 0.86) * heap : 0.50 / 0.86
    const r = BED_R[k] * full * (1 + (k > 2 ? 0.5 : 0.25) * w * (0.4 + 0.6 * heap)), dome = domeAt(r * 1.02, up) * (1 - heap) - 0.030, earth = (pile(r) + 0.10 * w * (k > 1 && k < 4 ? 1 : 0.3)) * heap
    return [Math.sin(a) * r, last ? -0.03 + sunk : Math.max(last ? -0.03 : 0.004, dome * (1 - heap) + earth) + sunk, Math.cos(a) * r]
  }
  // broken, the pale dry crust is gone at once; what the hands dig up was never dry
  const t = broke ? (q.spread ? 1 : smooth(q.open, 0, 0.07)) : 0
  const shade = (k: number, i: number): RGB => { const w = rnd(seed, i % BED_N, 60 + k), l = mul(k > 3 ? dark : loose, 0.75 + 0.5 * w); return broke ? blend(dry, l, t) : blend(mul(EARTH, WHOLE), dry, shows(BED_R[k] * 0.58)) }
  for (let k = 0; k + 1 < BED_R.length; k++) for (let i = 0; i < BED_N; i++) {
    const o = k % 2, A = bed(k, i), B = bed(k, i + 1), D = bed(k + 1, i + o), E = bed(k + 1, i + 1 + o), D0 = o ? bed(k + 1, i + 1) : D, c = shade(k, i)
    if (o) { put(A, D0, B, c); put(B, D0, E, shade(k + 1, i + 1)) } else { put(A, D, B, c); put(B, D, E, shade(k + 1, i)) }
  }
}

type Mound = { on: boolean; id: string; x: number; z: number; yaw: number; t: number; broke: number; spread: number; left: number; told: number; still: string; seed: number }
export type MoundEvent = 'rumble' | 'burst' | 'dig'
export class SiegeMounds {
  readonly mesh: THREE.Mesh
  /** what the sounds want to know */
  onEvent: ((what: MoundEvent, x: number, z: number, id: string) => void) | null = null
  private all: Mound[] = Array.from({ length: MOUNDS }, (_, i) => ({ on: false, id: '', x: 0, z: 0, yaw: 0, t: 0, broke: -1, spread: 0, left: -1, told: 0, still: '', seed: i + 1 })); private n = 0
  private P = new Float32Array(MOUNDS * MOUND_V * 3); private N = new Float32Array(MOUNDS * MOUND_V * 3); private C = new Float32Array(MOUNDS * MOUND_V * 3); private UV = new Float32Array(MOUNDS * MOUND_V * 2)
  /** `mat`: the land's own ground, so a plate is a piece of it; `grit`: its stones */
  constructor(mat: THREE.Material, private grit: SiegeGrit | null = null) {
    const g = new THREE.BufferGeometry()
    for (const [k, a, n] of [['position', this.P, 3], ['normal', this.N, 3], ['color', this.C, 3], ['uv', this.UV, 2]] as const) { const q = new THREE.BufferAttribute(a, n); q.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, q) }
    this.mesh = new THREE.Mesh(g, mat); this.mesh.frustumCulled = false; this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.visible = false
  }
  /** how many are there to see */
  get count(): number { let n = 0; for (const m of this.all) if (m.on) n++; return n }
  private start(id: string, x: number, z: number, yaw: number): Mound {
    const old = this.all.find((m) => m.on && m.id === id); if (old) old.id = '' // its last one sinks by itself
    if (old && old.left < 0) old.left = 0
    let m = this.all.find((q) => !q.on)
    if (!m) { m = this.all[0]; for (const q of this.all) if (q.left > m.left) m = q }
    m.on = true; m.id = id; m.x = x; m.z = z; m.yaw = yaw; m.t = 0; m.broke = -1; m.spread = 0; m.left = -1; m.told = 0; m.still = ''; m.seed = 1 + (this.n++ % 23); return m
  }
  /** the warning starts: the earth lifts here for WARN_S, and then must break */
  bulge(id: string, x: number, z: number, yaw = 0): void { this.start(id, x, z, yaw); this.onEvent?.('rumble', x, z, id) }
  /** it breaks open now: the dome that is there, or the flat ground */
  burst(id: string, x: number, z: number, yaw = 0): void {
    let m = this.all.find((q) => q.on && q.id === id && q.broke < 0); const risen = !!m; if (!m) m = this.start(id, x, z, yaw)
    m.broke = m.t; m.spread = 0; if (!risen) { m.t = 0.3; m.broke = 0.3 }
    for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.283 + 0.4 * rnd(m.seed, i, 70), v = 1.4 + 1.6 * rnd(m.seed, i, 71); this.grit?.stone(x + Math.sin(a) * 0.35, 0.25, z + Math.cos(a) * 0.35, Math.sin(a) * v, 2 + 1.8 * rnd(m.seed, i, 72), Math.cos(a) * v, 0.05 + 0.07 * rnd(m.seed, i, 73)) }
    for (let i = 0; i < 5; i++) { const a = i * 1.257; this.grit?.puff(x + Math.sin(a) * 0.45, z + Math.cos(a) * 0.45, 0.55, 0.42, 0.7, 0.1, Math.sin(a) * 1.3, Math.cos(a) * 1.3) }
    this.onEvent?.('burst', x, z, id)
  }
  /** it digs itself in here: the hands throw the plates aside one after another */
  dig(id: string, x: number, z: number, yaw = 0): void { const m = this.start(id, x, z, yaw); m.broke = 0; m.spread = 0.42; this.onEvent?.('dig', x, z, id) }
  /** the animal is off it, or under it: it lies a little and sinks back */
  leave(id: string): void { const m = this.all.find((q) => q.on && q.id === id); if (m) { m.id = ''; m.left = 0 } }
  clear(): void { for (const m of this.all) m.on = false; this.update(0) }

  update(dt: number): void {
    let any = false, moved = false; const g = this.mesh.geometry
    this.all.forEach((m, slot) => {
      const at = slot * MOUND_V
      if (m.on) {
        m.t += dt; if (m.left >= 0) m.left += dt
        if (m.left > LIE_S + SINK_S) m.on = false
      }
      if (!m.on) { if (m.still !== 'off') { m.still = 'off'; this.P.fill(0, at * 3, (at + MOUND_V) * 3); moved = true } return }
      any = true
      const up = m.broke === 0 ? 0 : rise(Math.min(m.t, m.broke > 0 ? m.broke : 9)), open = m.broke >= 0 ? m.t - m.broke : -1, gone = m.left >= 0 ? smooth(m.left, LIE_S, LIE_S + SINK_S) : 0
      if (m.broke < 0) { // clods roll off it while it lifts
        const k = Math.floor(Math.min(m.t, RISEN_S) / 0.06); for (; m.told < k; m.told++) { const a = rnd(m.seed, m.told, 80) * 6.283, v = 0.5 + 0.5 * rnd(m.seed, m.told, 81); this.grit?.stone(m.x + Math.sin(a) * 0.3, domeAt(0.3, up) + 0.05, m.z + Math.cos(a) * 0.3, Math.sin(a) * v, 0.35, Math.cos(a) * v, 0.045 + 0.05 * rnd(m.seed, m.told, 82), 1.1); if (m.told % 4 === 0) this.grit?.puff(m.x + Math.sin(a) * 0.45, m.z + Math.cos(a) * 0.45, 0.35, 0.28, 0.6, 0, Math.sin(a) * 0.4, Math.cos(a) * 0.4) }
      } else if (m.spread) { // the hands throw earth out to both sides
        const k = Math.floor(Math.min(open, 0.62) / 0.03); for (; m.told < k; m.told++) { const s = Math.floor(m.told / 3.7) % 2 ? -1 : 1, a = m.yaw + s * (1.5 + 0.7 * rnd(m.seed, m.told, 80)), v = 1.6 + 1.4 * rnd(m.seed, m.told, 81); this.grit?.stone(m.x + Math.sin(a) * 0.2, 0.1, m.z + Math.cos(a) * 0.2, Math.sin(a) * v, 1.3 + rnd(m.seed, m.told, 83), Math.cos(a) * v, 0.04 + 0.06 * rnd(m.seed, m.told, 82), 1.2); if (m.told % 3 === 0) this.grit?.puff(m.x + Math.sin(a) * 0.4, m.z + Math.cos(a) * 0.4, 0.45, 0.34, 0.6, 0.05, Math.sin(a) * 0.9, Math.cos(a) * 0.9) }
      }
      const key = `${m.broke < 0 && m.t < OPEN_S + 0.05 ? m.t.toFixed(3) : ''} ${up.toFixed(3)} ${Math.min(open, 1.4).toFixed(2)} ${gone.toFixed(3)}`
      if (key === m.still) return
      m.still = key; moved = true; pose({ up, open, spread: m.spread, gone, seed: m.seed, age: m.t }, this.P, this.N, this.C, at, m.x, m.z)
      for (let i = at; i < at + MOUND_V; i++) { this.UV[i * 2] = this.P[i * 3] / 10; this.UV[i * 2 + 1] = this.P[i * 3 + 2] / 10 }
    })
    this.mesh.visible = any
    if (moved) for (const k of ['position', 'normal', 'color', 'uv']) g.getAttribute(k).needsUpdate = true
  }
  dispose(): void { this.mesh.geometry.dispose(); this.mesh.removeFromParent() }
}
