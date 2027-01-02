// The Delver (docs/art/nexin-siege.md "Bug Hunt", step A9), its look and its walk: budget, planted feet, one pair after the
// other, three rings that swing in turn; and the round it makes on its page, and what a shot on a plate throws up.
// @ts-ignore: a Node builtin (vitest runs in Node)
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import clips from './siegeDelverClips.json'
import { makeRig, type CreatureClips, type CreatureOrders } from './siegeCreatureMotion'
import { DELVER, DELVER_KIND, DELVER_SPEED, DELVER_TURN, DelverMotion } from './siegeDelver'
import { PAIR, ROUND, paceAt, round } from './siegeDelverScript'
import { BITS, CHIP_S, SiegePlateHits } from './siegePlateHits'

const C = clips as unknown as CreatureClips, RIG = makeRig(C, DELVER_KIND), K = DELVER_KIND, DT = 1 / 120
type Step = { x: number; z: number; vx: number; vz: number; a: number }
const made = (seed = 0.3) => new DelverMotion(RIG, seed)
/** plays a path: the worst slide of a standing foot (m), the lowest foot, the worst sudden pop of a bone (m) */
function play(m: DelverMotion, s: number, at: (t: number) => Step, o: CreatureOrders = {}, each?: (t: number) => void, dt = DT) {
  const n = m.P.length / 3, from = new Float64Array(16), on = new Uint8Array(8), tip = new Float64Array(3), was = new Float64Array(m.P.length), before = new Float64Array(n).fill(9), moved = new Float64Array(n)
  let slide = 0, low = 0, pop = 0, where = ''
  for (let t = 0; t < s; t += dt) {
    const q = at(t); m.update(dt, q.x, q.z, q.vx, q.vz, q.a, o); each?.(t)
    for (let l = 0; l < 8; l++) {
      m.tip(l, tip); low = Math.min(low, tip[1])
      if (!m.planted[l]) { on[l] = 0; continue }
      if (!on[l]) { on[l] = 1; from[l * 2] = tip[0]; from[l * 2 + 1] = tip[2] } else slide = Math.max(slide, Math.hypot(tip[0] - from[l * 2], tip[2] - from[l * 2 + 1]))
    }
    for (let b = 0; b < n; b++) {
      const d = Math.hypot(m.P[b * 3] - was[b * 3] - q.vx * dt, m.P[b * 3 + 1] - was[b * 3 + 1], m.P[b * 3 + 2] - was[b * 3 + 2] - q.vz * dt), p = moved[b] - Math.max(before[b], d)
      if (t > 0.1 && p > pop) { pop = p; where = `${C.rig.bones[b]} at ${t.toFixed(2)} in ${m.state}` }
      before[b] = moved[b]; moved[b] = d
    }
    was.set(m.P)
  }
  return { slide, low, pop, where }
}
const straight = (v: number, a = 0.4) => (t: number): Step => ({ x: Math.sin(a) * v * t, z: Math.cos(a) * v * t, vx: Math.sin(a) * v, vz: Math.cos(a) * v, a })
/** tons get going in 0.7 s, as on the page */
const sets = (v: number, a = 0.4) => (t: number): Step => { const q = Math.min(v, t * 3.2), s = t * 3.2 < v ? (q * t) / 2 : v * t - (v * v) / 6.4; return { x: Math.sin(a) * s, z: Math.cos(a) * s, vx: Math.sin(a) * q, vz: Math.cos(a) * q, a } }
const circle = (top: number, r: number) => (t: number): Step => { const v = Math.min(top, t * 3.2), a = (t * 3.2 < top ? (v * t) / 2 : top * t - (top * top) / 6.4) / r; return { x: r - r * Math.cos(a), z: r * Math.sin(a), vx: v * Math.sin(a), vz: v * Math.cos(a), a } }
const still = (): Step => ({ x: 0, z: 0, vx: 0, vz: 0, a: 0 })

describe('the Delver', () => {
  it('keeps its budget: 8,000 triangles near, 2,000 for the shadow, 30 bones, 700 KB with its skin', () => {
    const PUB = new URL('../../public/', import.meta.url), b = readFileSync(new URL('models/siege/delver.glb', PUB)), g = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString()) as { meshes: { name: string; primitives: { indices: number }[] }[]; accessors: { count: number }[] }
    for (const [n, max] of [['near', 8000], ['far', 2000], ['shadow', 2000]] as const) expect(g.accessors[g.meshes.find((m) => m.name.startsWith(n))!.primitives[0].indices].count / 3, n).toBeLessThanOrEqual(max)
    expect(C.rig.bones.length).toBe(30)
    expect(b.length + ['delver', 'delver-n'].reduce((a, f) => a + readFileSync(new URL(`art-textures/siege/${f}.webp`, PUB)).length, 0)).toBeLessThan(700_000)
  })
  it('has every clip and gait its graph plays', () => { for (const n of DELVER.names) { const c = C.clips[n] ?? C.gaits[n]; expect(c?.ch.length % K.channels, n).toBe(0) } })
  it('plants its feet: no slide standing, walking, in its bends and turning on the spot', () => {
    for (const [n, at] of [['stands', still], ['sets off and walks', sets(DELVER_SPEED.walk)], ['slowly', straight(1)], ['in a bend', circle(DELVER_SPEED.walk, ROUND.r)], ['on the spot', (t: number) => ({ ...still(), a: t * DELVER_TURN * 0.6 })]] as const) { const m = made(), q = at(0); m.reset(q.x, q.z, q.a); const r = play(m, 6, at); expect(r.slide, n).toBeLessThan(0.05); expect(r.low, n).toBeGreaterThan(-0.04); expect(r.pop, `${n}: ${r.where}`).toBeLessThan(0.06) }
  })
  it('walks 2.4 m a round, one pair after the other from the front, and keeps its feet apart', () => {
    expect(DELVER_SPEED.walk / K.cadence(DELVER_SPEED.walk)).toBeCloseTo(2.4, 1); expect(DELVER_SPEED.plough / K.cadence(DELVER_SPEED.plough)).toBeCloseTo(4, 1)
    const m = made(), down: number[] = [], a = new Float64Array(3), b = new Float64Array(3); let close = 9
    play(m, 6, straight(DELVER_SPEED.walk), {}, (t) => { if (t < 2) return; for (let l = 0; l < 8; l++) if ((m.landed >> l) & 1) down.push(l); for (let l = 0; l < 6; l++) { m.tip(l, a); m.tip(l + 2, b); close = Math.min(close, (a[0] - b[0]) * Math.sin(0.4) + (a[2] - b[2]) * Math.cos(0.4)) /* the one ahead stays ahead */ } })
    const left = down.filter((l) => l % 2 === 0).map((l) => l / 2); for (let i = 1; i < left.length; i++) expect((left[i - 1] + 1) % 4).toBe(left[i])
    expect(close).toBeGreaterThan(0.25)
  })
  it('never lifts both feet of a pair, stands on each for two thirds of a round, and lifts them 0.35 m at most', () => {
    const m = made(), down = new Float64Array(8); let n = 0, both = 0, high = 0
    play(m, 12, straight(DELVER_SPEED.walk), {}, (t) => { if (t < 3) return; n++; for (let l = 0; l < 8; l++) { down[l] += m.planted[l]; high = Math.max(high, m.fy[l]) } for (let l = 0; l < 8; l += 2) if (!m.planted[l] && !m.planted[l + 1]) both++ })
    expect(both).toBe(0); expect(high).toBeLessThan(0.35); for (const d of down) { expect(d / n).toBeGreaterThan(0.6); expect(d / n).toBeLessThan(0.7) }
  })
  it('steps once a round with every foot in a bend too, to either side', () => {
    for (const r of [ROUND.r, -ROUND.r]) { const m = made(), n = new Float64Array(8); let rounds = 0, was = 0; play(m, 12, circle(DELVER_SPEED.walk, r), {}, (t) => { if (t > 2) { rounds += (m.phase - was + 1) % 1; for (let l = 0; l < 8; l++) n[l] += (m.landed >> l) & 1 } was = m.phase }); for (const k of n) expect(Math.abs(k - rounds)).toBeLessThan(1.5) }
  })
  it('carries its weight: each ring goes about 10 cm up and down, 0.1 s after the one before it', () => {
    const m = made(), AT = [[1, 0], [2, -0.45], [5, -0.45]] as const, y: number[][] = [[], [], []], ph: number[] = [] // a place in the middle of each ring
    play(m, 12, straight(DELVER_SPEED.walk), {}, (t) => { if (t < 4) return; ph.push(m.phase); AT.forEach(([b, z], i) => y[i].push(m.P[b * 3 + 1] + m.R[b * 9 + 5] * z)) })
    const low = y.map((v) => { const mid = (Math.max(...v) + Math.min(...v)) / 2; let c = 0, s = 0; v.forEach((w, i) => { const q = w - mid; c -= q * Math.cos(4 * Math.PI * ph[i]); s -= q * Math.sin(4 * Math.PI * ph[i]) }); return Math.atan2(s, c) / (4 * Math.PI) / K.cadence(DELVER_SPEED.walk) }), round = 0.5 / K.cadence(DELVER_SPEED.walk)
    for (const v of y) { const d = Math.max(...v) - Math.min(...v); expect(d).toBeGreaterThan(0.08); expect(d).toBeLessThan(0.13) }
    for (const i of [1, 2]) expect((((low[i] - low[i - 1]) % round) + round) % round).toBeCloseTo(0.1, 1)
  })
  it('its rings swing one after the other', () => {
    const m = made(), top = [0, 0, 0], when = [0, 0, 0], yaw = (b: number) => Math.atan2(m.R[b * 9 + 2], m.R[b * 9 + 8]), turn = (t: number): Step => ({ ...still(), a: Math.min(2.4, t) })
    play(m, 3, turn, {}, (t) => { for (const [i, b] of [1, 2, 5].entries()) if (!when[i] && yaw(b) > 0.3) { when[i] = t; top[i] = 1 } })
    expect(top).toEqual([1, 1, 1]); expect(when[1]).toBeGreaterThan(when[0]); expect(when[2]).toBeGreaterThan(when[1])
  })
  it('goes round the soldier and the Scuttler without touching them, no sharper than it can turn', () => {
    let near = 9; for (let s = 0; s < 60; s += 0.1) { const q = round(s), n = round(s + 0.01); for (const p of [PAIR.man, PAIR.scuttler]) near = Math.min(near, Math.hypot(q.x - p.x, q.z - p.z)); expect(Math.hypot(n.x - q.x, n.z - q.z)).toBeCloseTo(0.01, 3); expect(Math.abs(Math.sin(Math.atan2(n.x - q.x, n.z - q.z) - q.a))).toBeLessThan(0.02) }
    expect(near).toBeGreaterThan(2.4); expect(DELVER_SPEED.walk / ROUND.r).toBeLessThan(DELVER_TURN); expect(paceAt(4.5, true)).toBe(0); expect(paceAt(4.5, false)).toBe(DELVER_SPEED.walk)
  })
})
describe('a shot on a big creature', () => {
  it('throws pale chips back off plate, and dark drops on through hide; both gone within half a second', () => {
    const h = new SiegePlateHits(); h.plate(0, 0.7, 0, 1, 0); h.update(0.05); expect(h.mesh.count).toBe(10); h.clear(); h.hide(0, 0.7, 0, 1, 0); h.update(0.05); expect(h.mesh.count).toBe(7)
    for (let i = 0; i < 40; i++) h.update(CHIP_S / 30); expect(h.mesh.count).toBe(0); expect(h.mesh.visible).toBe(false); for (let i = 0; i < 40; i++) h.plate(0, 1, 0, 0, 1); h.update(0.01); expect(h.mesh.count).toBeLessThanOrEqual(BITS); h.dispose()
  })
})
