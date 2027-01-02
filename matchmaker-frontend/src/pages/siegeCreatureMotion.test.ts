// The Scuttler's motion (docs/art/nexin-siege.md "Bug Hunt", done means 5 and 6): planted feet stay put at every speed
// and in turns, legs never run through the floor, nothing pops, and no strike starts without its brake and its warning.
import { describe, expect, it } from 'vitest'
import clips from './siegeScuttlerClips.json'
import { BRAKE_S, SCUTTLER, SCUTTLER_CLIPS, SCUTTLER_GAITS } from './siegeCreatureGraph'
import { CH, CreatureMotion, LEGS, cadence, makeRig, type CreatureClips } from './siegeCreatureMotion'
import { route } from './animGraph'

const C = clips as unknown as CreatureClips, RIG = makeRig(C), FRAME = 1 / 60, DT = 1 / 240 // finely, so that a quick step is no pop and a pop still is
type Step = { x: number; z: number; vx: number; vz: number; a: number }
/** plays a path and answers the worst slide of a foot's drawn tip while it stands (m), and the worst pop of any bone: a frame in which it moves that much more (m) than in the frame before and the one after */
function play(m: CreatureMotion, s: number, at: (t: number) => Step, each?: (t: number) => void, DT = 1 / 240) {
  const from = new Float64Array(LEGS * 2), on = new Uint8Array(LEGS), tip = new Float64Array(3), was = new Float64Array(m.P.length), before = new Float64Array(m.P.length / 3).fill(9), moved = new Float64Array(m.P.length / 3)
  let slide = 0, jump = 0, low = 0, stretch = 0, where = ''
  for (let t = 0; t < s; t += DT) {
    const q = at(t); m.update(DT, q.x, q.z, q.vx, q.vz, q.a); each?.(t)
    for (let l = 0; l < LEGS; l++) {
      m.tip(l, tip); low = Math.min(low, tip[1])
      if (!m.planted[l]) { on[l] = 0; continue }
      stretch = Math.max(stretch, m.stretch[l])
      if (!on[l]) { on[l] = 1; from[l * 2] = tip[0]; from[l * 2 + 1] = tip[2]; continue }
      slide = Math.max(slide, Math.hypot(tip[0] - from[l * 2], tip[2] - from[l * 2 + 1]))
    }
    for (let b = 0; b < m.P.length / 3; b++) {
      const d = Math.hypot(m.P[b * 3] - was[b * 3] - q.vx * DT, m.P[b * 3 + 1] - was[b * 3 + 1], m.P[b * 3 + 2] - was[b * 3 + 2] - q.vz * DT)
      const pop = Math.max(moved[b] - Math.max(before[b], d), d - 15 * DT) // and nothing is ever quicker than 15 m/s
      if (t > 0.1 && pop > jump) { jump = pop; where = `${C.rig.bones[b]} at ${t.toFixed(2)} in ${m.state}` }
      before[b] = moved[b]; moved[b] = d
    }
    was.set(m.P)
  }
  return { slide, jump, low, stretch, where }
}
const straight = (v: number, a = 0.4) => (t: number): Step => ({ x: Math.sin(a) * v * t, z: Math.cos(a) * v * t, vx: Math.sin(a) * v, vz: Math.cos(a) * v, a })
const circle = (v: number, r: number) => (t: number): Step => { const a = (v / r) * t; return { x: r - r * Math.cos(a), z: r * Math.sin(a), vx: v * Math.sin(a), vz: v * Math.cos(a), a } }
/** runs, then slows down to a stand at `t0`, 20 m/s2 */
const stop = (v: number, t0: number) => (t: number): Step => { const u = Math.max(0, t - t0), T = v / 20, k = Math.min(u, T), s = Math.max(0, v - 20 * k); return { x: 0, z: v * Math.min(t, t0) + v * k - 10 * k * k, vx: 0, vz: s, a: 0 } }
const still = (a = 0) => (): Step => ({ x: 0, z: 0, vx: 0, vz: 0, a })
const made = (seed = 0.3) => new CreatureMotion(RIG, SCUTTLER, seed)

describe('the Scuttler moves', () => {
  it('has every clip and gait its graph plays, all numbers sound', () => {
    for (const n of SCUTTLER_CLIPS) expect(C.clips[n]?.ch.length % CH, n).toBe(0)
    for (const n of SCUTTLER_GAITS) { expect(C.gaits[n].ch.length, n).toBe((C.gaits[n].n + 1) * CH); expect(C.gaits[n].on.length).toBe(LEGS) }
    expect(C.rig.bones.length).toBeLessThanOrEqual(30)
    expect([C.clips.crouch.dur, C.clips.hop_bite.dur, C.clips.settle.dur, C.clips.climb_out.dur, C.clips.hit_front.dur]).toEqual([0.4, 0.25, 0.3, 1, 0.25])
  })
  it('takes 1.4 m a round at 7 m/s, five rounds a second', () => { expect(cadence(7)).toBeCloseTo(5, 1); expect(7 / cadence(7)).toBeCloseTo(1.4, 1) })
  for (const v of [1, 2, 3.5, 5, 7]) it(`keeps planted feet still at ${v} m/s`, () => {
    const a = play(made(), 3, straight(v)); expect(a.slide, 'straight').toBeLessThan(0.05); expect(a.low).toBeGreaterThan(-0.02); expect(a.jump, a.where).toBeLessThan(0.03)
    const b = play(made(), 3, circle(v, Math.max(0.8, v * 0.35))); expect(b.slide, 'turning').toBeLessThan(0.05); expect(b.jump, b.where).toBeLessThan(0.03)
    expect(play(made(), 3, circle(v, Math.max(0.8, v * 0.35)), undefined, FRAME).slide, 'at 60 frames a second').toBeLessThan(0.05)
  })
  it('stops and turns on the spot on feet that stand still', () => {
    for (const v of [2, 5, 7]) { const a = play(made(), 2.5, stop(v, 1)); expect(a.slide, `stop from ${v}`).toBeLessThan(0.05); expect(a.jump, a.where).toBeLessThan(0.03) }
    const m = made(), b = play(m, 4, (t) => ({ ...still()(), a: t * 2 })); expect(b.slide).toBeLessThan(0.05); expect(Math.abs(Math.sin(m.yaw - 8))).toBeLessThan(0.3)
  })
  it('ends a stand with all feet in their places', () => { const m = made(); play(m, 3, stop(7, 1)); for (let l = 0; l < LEGS; l++) { const f = C.rig.foot[l], c = Math.cos(m.yaw), n = Math.sin(m.yaw), q = stop(7, 1)(3); expect(m.planted[l]).toBe(1); expect(Math.hypot(m.fx[l] - q.x - f[0] * c - f[2] * n, m.fz[l] - q.z + f[0] * n - f[2] * c)).toBeLessThan(0.07) } })
  it('never bites out of a run: it brakes, warns for all of 0.4 s, hops, settles', () => {
    const m = made(), seen: string[] = [], at: Record<string, number> = {}, far = stop(7, 1)
    const r = play(m, 3, far, (t) => { if (Math.abs(t - 1) < DT / 2) m.bite(); if (seen[seen.length - 1] !== m.state) { seen.push(m.state); at[m.state] = t } })
    expect(seen).toEqual(['walk', 'run', 'brake', 'crouch', 'hop_bite', 'settle', 'idle'])
    expect(at.crouch - at.brake).toBeGreaterThanOrEqual(BRAKE_S - 0.001); expect(at.hop_bite - at.crouch).toBeGreaterThan(0.38); expect(at.hop_bite - at.crouch).toBeLessThan(0.45)
    expect(r.jump, r.where).toBeLessThan(0.03)
  })
  it('the warning makes it a third wider, and it holds still at its end', () => {
    const m = made(), q = new Float64Array(3), wide = () => { let a = 0; for (let l = 0; l < LEGS; l++) { m.tip(l, q); a = Math.max(a, Math.abs(q[0])) } return a }
    play(m, 1, still()); const before = wide(), high = m.P[4]; m.bite(); play(m, 0.3, still()); expect(m.state).toBe('crouch'); expect(wide() / before).toBeGreaterThan(1.25); expect(high - m.P[4]).toBeGreaterThan(0.12)
    const y = m.P[4]; play(m, 0.08, still()); expect(Math.abs(m.P[4] - y)).toBeLessThan(0.01)
  })
  it('climbs out of the hole and then stands with all six feet down', () => {
    const m = made(); m.climb(0, 0, 0); expect(m.state).toBe('climb_out'); m.update(DT, 0, 0, 0, 0, 0); expect(m.P[4]).toBeLessThan(-0.6)
    const r = play(m, 1.02, still()); expect(m.state).toBe('idle'); expect([...m.planted]).toEqual([1, 1, 1, 1, 1, 1]); expect(Math.abs(m.P[4] - 0.3)).toBeLessThan(0.05); expect(r.jump, r.where).toBeLessThan(0.03)
  })
  it('dies from any state and never gets up', () => {
    for (const [s, dz] of [['run', 1], ['idle', -1], ['climb', 1], ['bite', 1]] as const) {
      const m = made(), go = s === 'run' ? straight(6, 0) : still()
      if (s === 'climb') m.climb(0, 0, 0)
      play(m, 0.5, go); if (s === 'bite') { m.bite(); play(m, 0.2, still()) }
      m.die(0, dz); const r = play(m, 1.5, still()); expect(m.state).toBe(dz > 0 ? 'die_back' : 'die_front'); expect(m.still).toBe(true); expect(m.P[4]).toBeLessThan(0.22); expect(r.low).toBeGreaterThan(-0.03); m.bite(); play(m, 0.3, still()); expect(m.dead).toBe(true)
    }
  })
  it('slows down only through a brake', () => { expect(route(SCUTTLER, 'run', 'idle')).toContain('brake'); expect(route(SCUTTLER, 'run', 'walk')).toContain('brake'); expect(route(SCUTTLER, 'run', 'crouch')).toContain('brake'); expect(route(SCUTTLER, 'climb_out', 'walk')).toContain('idle') })
  it('its body, feelers and shells answer every step', () => {
    const m = made(); let lo = 9, hi = -9, sl = 0; play(m, 1, straight(7)); play(m, 1, (t) => straight(7)(t + 1), () => { lo = Math.min(lo, m.P[4]); hi = Math.max(hi, m.P[4]); sl = Math.max(sl, Math.abs(m.R[9 * 8 + 5] - m.R[9 + 5])) })
    expect(hi - lo).toBeGreaterThan(0.04); expect(sl).toBeGreaterThan(0.03)
  })
  it('no two step in time', () => { const a = made(0.1), b = made(0.3); expect(Math.abs(a.phase - b.phase)).toBeGreaterThan(0.2); const was = a.phase - b.phase; play(a, 2, straight(7)); play(b, 2, straight(7)); expect(Math.abs(a.phase - b.phase - was)).toBeGreaterThan(0.02) })
})
