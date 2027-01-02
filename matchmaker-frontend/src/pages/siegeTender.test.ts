// The Tender (docs/art/nexin-siege.md "Bug Hunt", step A8): budget, planted feet at every speed, arms that never stop, whom it
// mends, and how a hit breaks it off.
// @ts-ignore: a Node builtin (vitest runs in Node)
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import clips from './siegeTenderClips.json'
import { TENDER_CLIPS, TENDER_GAITS } from './siegeCreatureGraph'
import { makeRig, type CreatureClips, type CreatureOrders } from './siegeCreatureMotion'
import { ACTION_S, TENDER_SHOW } from './siegeNestScript'
import { CROWD, HURT, TEND_S, WALK_S, besideHurt, placeOf, tending } from './siegeTendShow'
import { MEND_AT, STROKES, TENDER_KIND, TenderMotion, touches } from './siegeTender'

const C = clips as unknown as CreatureClips, RIG = makeRig(C, TENDER_KIND), K = TENDER_KIND, DT = 1 / 240, B = (n: string) => C.rig.bones.indexOf(n) * 3
const TIPS = ['a3_lf', 'a3_rf', 'a3_lr', 'a3_rr'].map(B)
type Step = { x: number; z: number; vx: number; vz: number; a: number }
const made = (seed = 0.3) => new TenderMotion(RIG, seed)
/** plays a path: the worst slide of a standing foot (m), the lowest foot, the worst sudden pop of a bone (m) */
function play(m: TenderMotion, s: number, at: (t: number) => Step, o: CreatureOrders = {}, each?: (t: number) => void, dt = DT) {
  const n = m.P.length / 3, from = new Float64Array(8), on = new Uint8Array(4), tip = new Float64Array(3), was = new Float64Array(m.P.length), before = new Float64Array(n).fill(9), moved = new Float64Array(n)
  let slide = 0, low = 0, pop = 0, where = ''
  for (let t = 0; t < s; t += dt) {
    const q = at(t); m.update(dt, q.x, q.z, q.vx, q.vz, q.a, o); each?.(t)
    for (let l = 0; l < 4; l++) {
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
const circle = (v: number, r: number) => (t: number): Step => { const a = (v / r) * t; return { x: r - r * Math.cos(a), z: r * Math.sin(a), vx: v * Math.sin(a), vz: v * Math.cos(a), a } }
const stop = (v: number, t0: number) => (t: number): Step => { const T = v / 20, k = Math.min(Math.max(0, t - t0), T); return { x: 0, z: v * Math.min(t, t0) + v * k - 10 * k * k, vx: 0, vz: Math.max(0, v - 20 * k), a: 0 } }
const still = (a = 0) => (): Step => ({ x: 0, z: 0, vx: 0, vz: 0, a })

describe('the Tender', () => {
  it('keeps its budget: 2,000 triangles near, 600 far, 300 for the shadow, 30 bones, 300 KB with its skin', () => {
    const PUB = new URL('../../public/', import.meta.url), b = readFileSync(new URL('models/siege/tender.glb', PUB)), g = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString()) as { meshes: { name: string; primitives: { indices: number; attributes: { POSITION: number } }[] }[]; accessors: { count: number; min: number[]; max: number[] }[] }
    for (const [n, max] of [['near', 2000], ['far', 600], ['shadow', 300]] as const) expect(g.accessors[g.meshes.find((m) => m.name.startsWith(n))!.primitives[0].indices].count / 3, n).toBeLessThanOrEqual(max)
    const p = g.accessors[g.meshes.find((m) => m.name.startsWith('near'))!.primitives[0].attributes.POSITION], wide = p.max[0] - p.min[0]; expect(wide, '1.1 to 1.3 m across with its arms').toBeGreaterThan(1.05); expect(wide).toBeLessThan(1.3)
    expect(C.rig.bones.length).toBeLessThanOrEqual(30)
    expect(b.length + ['tender', 'tender-n'].reduce((a, f) => a + readFileSync(new URL(`art-textures/siege/${f}.webp`, PUB)).length, 0)).toBeLessThan(300_000)
  })
  it('has every clip and gait its graph plays, as long as the brief says', () => {
    for (const n of TENDER_CLIPS) expect(C.clips[n]?.ch.length % K.channels, n).toBe(0)
    for (const n of TENDER_GAITS) expect(C.gaits[n].ch.length, n).toBe((C.gaits[n].n + 1) * K.channels)
    expect(['reach', 'mend', 'flinch', 'climb_out', 'hit_front', 'die_front'].map((n) => C.clips[n].dur)).toEqual([0.4, 1.2, 0.5, 1, 0.25, 0.8]); expect(Math.max(...STROKES)).toBeLessThan(1.2)
  })
  it('every button has a name and a length', () => { for (const k of [...TENDER_SHOW.gaits, ...TENDER_SHOW.actions]) expect(TENDER_SHOW.labels[k], k).toBeTruthy(); for (const a of TENDER_SHOW.actions) expect(ACTION_S[a]).toBeGreaterThan(1) })
  it('takes 1 m a round at 3.75 m/s', () => expect(3.75 / K.cadence(3.75)).toBeCloseTo(1, 1))
  for (const v of [1, 2, 3.75, 5]) it(`keeps planted feet still at ${v} m/s`, () => {
    const a = play(made(), 3, straight(v)); expect(a.slide, 'straight').toBeLessThan(0.05); expect(a.low).toBeGreaterThan(-0.03); expect(a.pop, a.where).toBeLessThan(0.03)
    const b = play(made(), 3, circle(v, Math.max(0.9, v * 0.4))); expect(b.slide, 'turning').toBeLessThan(0.05); expect(b.pop, b.where).toBeLessThan(0.03)
    const f = play(made(), 3, straight(v), { flee: true }); expect(f.slide, 'fleeing').toBeLessThan(0.05); expect(f.pop, f.where).toBeLessThan(0.03)
  })
  it('brakes, turns on the spot and sets off again without a jump', () => {
    const m = made(), s = play(m, 2.5, stop(3.75, 1)); expect(s.slide).toBeLessThan(0.05); expect(s.pop, s.where).toBeLessThan(0.03); expect(m.state).toBe('idle')
    const n = made(), r = play(n, 4, (t) => ({ ...still()(), a: t * 1.6 })); expect(r.slide).toBeLessThan(0.05); expect(Math.abs(Math.sin(n.yaw - 6.4))).toBeLessThan(0.3)
  })
  it('its arms never stop: in any half second each tip moves, standing, running, looking round or mending', () => {
    for (const [o, at] of [[{}, still()], [{ look: true }, still()], [{}, straight(3.75)], [{ mend: true }, still()]] as const) {
      const m = made(); play(m, 1, at, o); const lo = TIPS.map(() => [9, 9, 9]), hi = TIPS.map(() => [-9, -9, -9]); let t0 = 1, gone = 0
      for (let w = 0; w < 4; w++) { lo.forEach((l) => l.fill(9)); hi.forEach((l) => l.fill(-9)); play(m, 0.5, (t) => at(t0 + t), o, () => TIPS.forEach((b, i) => { for (let k = 0; k < 3; k++) { const q = m.P[b + k] - m.P[k]; lo[i][k] = Math.min(lo[i][k], q); hi[i][k] = Math.max(hi[i][k], q) } })); t0 += 0.5; gone = Math.min(...lo.map((l, i) => Math.hypot(...l.map((v, k) => hi[i][k] - v)))); expect(gone, `${m.state} ${w}`).toBeGreaterThan(0.015) }
    }
  })
  it('mends only standing, its face and all four arms toward the other one, and goes on until told to stop', () => {
    const o = { mend: true }, m = made(); play(m, 1, straight(3.75, 0), o); expect(m.state).toBe('run')
    const z0 = 3.75, n = made(); play(n, 0.3, still(0), {}); play(n, 0.5, still(0), o); expect(n.state).toBe('mend'); play(n, 3, still(0), o); expect(n.state).toBe('mend'); void z0
    for (const [i, b] of TIPS.entries()) expect(n.P[b + 2] - n.P[2], `arm ${i} points forward`).toBeGreaterThan(i < 2 ? 0.35 : 0.05)
    play(n, 0.6, still(0), {}); expect(n.state).toBe('idle')
  })
  it('a hit breaks its mending off: its arms shut, then open again; any other time it goes on', () => {
    const o = { mend: true }, n = made(), wide = () => Math.max(...TIPS.map((b) => Math.hypot(n.P[b] - n.P[0], n.P[b + 2] - n.P[2]))); play(n, 1, still(0), o); const open = wide(); n.hit(0, -1); let shut = 9, seen = ''
    play(n, 0.45, still(0), o, () => { seen = n.state; shut = Math.min(shut, wide()) }); expect(seen).toBe('flinch'); expect(shut).toBeLessThan(open * 0.62); play(n, 0.8, still(0), o); expect(n.state).toBe('mend')
    const r = made(); play(r, 1, straight(3.75, 0)); r.hit(0, -1); play(r, 0.1, (t) => straight(3.75, 0)(1 + t)); expect(r.state).toBe('run')
  })
  it('shuts over about 0.1 s, not in one frame', () => {
    const o = { mend: true }, n = made(); play(n, 1, still(0), o); n.hit(0, -1); const was = Float64Array.from(n.P); let most = 0
    for (let i = 0; i < 24; i++) { n.update(1 / 60, 0, 0, 0, 0, 0, o); for (const b of TIPS) most = Math.max(most, Math.hypot(n.P[b] - was[b], n.P[b + 1] - was[b + 1], n.P[b + 2] - was[b + 2])); was.set(n.P) }
    expect(most).toBeLessThan(0.15)
  })
  it('dust falls only from one it touches and faces', () => { expect(touches(0, 1.1, 0, MEND_AT.slinger)).toBe(true); expect(touches(0, 1.29, 0.3, MEND_AT.slinger)).toBe(true); expect(touches(0, 1.4, 0, MEND_AT.slinger)).toBe(false); expect(touches(0, 1, 0.6, MEND_AT.slinger)).toBe(false) })
  it('dulls only once its arms are shut', () => expect(K.dull).toEqual([0.6, 1]))
  it('has no weapon: told to strike, it does nothing', () => { const m = made(); m.strike(); play(m, 1, still()); expect(m.state).toBe('idle'); expect(m.struck).toBe(false) })
  it('climbs out, and dies from any state for good, its arms shut and still', () => {
    const c = made(); c.climb(0, 0, 0); const r = play(c, 1.05, still()); expect(c.state).toBe('idle'); expect([...c.planted]).toEqual([1, 1, 1, 1]); expect(r.pop, r.where).toBeLessThan(0.04)
    for (const go of ['run', 'mend', 'flee', 'climb'] as const) for (const from of [1, -1]) {
      const m = made(), o = go === 'mend' ? { mend: true } : go === 'flee' ? { flee: true } : {}; if (go === 'climb') m.climb(0, 0, 0); play(m, 0.8, go === 'run' || go === 'flee' ? straight(3.75, 0) : still(), o)
      m.die(0, from); const e = play(m, 2, still()); expect(m.still, go).toBe(true); expect(e.low, go).toBeGreaterThan(go === 'climb' ? -3 : -0.05); const was = Float64Array.from(m.P); play(m, 0.5, still()); expect(Math.max(...was.map((v, i) => Math.abs(v - m.P[i])))).toBeLessThan(0.002)
      for (const b of TIPS) expect(Math.hypot(m.P[b] - m.P[B('body')], m.P[b + 2] - m.P[B('body') + 2]), go).toBeLessThan(0.42)
    }
  })
  it('its page: one Tender among 15, and it goes round to four others from every side', () => {
    expect(CROWD.length).toBe(15); expect(CROWD.filter((k) => k === 'tender').length).toBe(1); expect(new Set(CROWD.map((_, i) => placeOf(i))).size).toBe(15); expect(TEND_S).toBeGreaterThan(WALK_S + 2)
    for (let n = 0; n < 8; n++) { const q = besideHurt(n), h = HURT[n % HURT.length]; expect(Math.hypot(q.x - h.x, q.z - h.z)).toBeCloseTo(h.near); expect(Math.sin(q.a) * (h.x - q.x) + Math.cos(q.a) * (h.z - q.z)).toBeCloseTo(h.near); expect(tending(n * TEND_S + 1).n).toBe(n) }
  })
})
