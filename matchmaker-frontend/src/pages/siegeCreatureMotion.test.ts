// The Scuttler's motion (docs/art/nexin-siege.md "Bug Hunt", done means 5 and 6): planted feet stay put at every speed
// and in turns, legs never run through the floor, nothing pops, and no strike starts without its brake and its warning.
import { describe, expect, it } from 'vitest'
import clips from './siegeScuttlerClips.json'
import { BRAKE_S, SCUTTLER, SCUTTLER_CLIPS, SCUTTLER_GAITS } from './siegeCreatureGraph'
import { makeRig, type CreatureClips, type CreatureMotion } from './siegeCreatureMotion'
import { SCUTTLER_KIND, ScuttlerMotion } from './siegeScuttler'
import { route } from './animGraph'

const C = clips as unknown as CreatureClips, RIG = makeRig(C, SCUTTLER_KIND), { legs: LEGS, channels: CH, footV: FOOT_V, cadence } = SCUTTLER_KIND, FRAME = 1 / 60, DT = 1 / 240 // finely, so that a quick step is no pop and a pop still is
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
const made = (seed = 0.3) => new ScuttlerMotion(RIG, seed)

describe('the Scuttler moves', () => {
  it('has every clip and gait its graph plays, all numbers sound', () => {
    for (const n of SCUTTLER_CLIPS) expect(C.clips[n]?.ch.length % CH, n).toBe(0)
    for (const n of SCUTTLER_GAITS) { expect(C.gaits[n].ch.length, n).toBe((C.gaits[n].n + 1) * CH); expect(C.gaits[n].on.length).toBe(LEGS) }
    expect(C.rig.bones.length).toBeLessThanOrEqual(30)
    expect([C.clips.crouch.dur, C.clips.hop_bite.dur, C.clips.settle.dur, C.clips.climb_out.dur, C.clips.hit_front.dur]).toEqual([0.4, 0.25, 0.3, 1, 0.25])
  })
  it('takes 1.2 m a round at 5.25 m/s, four rounds a second', () => { expect(cadence(5.25)).toBeCloseTo(4.27, 1); expect(5.25 / cadence(5.25)).toBeCloseTo(1.23, 1) })
  for (const v of [1, 2, 3.5, 4, 5.25, 7]) it(`keeps planted feet still at ${v} m/s`, () => {
    const a = play(made(), 3, straight(v)); expect(a.slide, 'straight').toBeLessThan(0.05); expect(a.low).toBeGreaterThan(-0.02); expect(a.jump, a.where).toBeLessThan(0.03)
    const b = play(made(), 3, circle(v, Math.max(0.8, v * 0.35))); expect(b.slide, 'turning').toBeLessThan(0.05); expect(b.jump, b.where).toBeLessThan(0.03)
    expect(play(made(), 3, circle(v, Math.max(0.8, v * 0.35)), undefined, FRAME).slide, 'at 60 frames a second').toBeLessThan(0.05)
  })
  it('stops and turns on the spot on feet that stand still', () => {
    for (const v of [2, 4, 5.25, 7]) { const a = play(made(), 2.5, stop(v, 1)); expect(a.slide, `stop from ${v}`).toBeLessThan(0.05); expect(a.jump, a.where).toBeLessThan(0.03) }
    const m = made(), b = play(m, 4, (t) => ({ ...still()(), a: t * 2 })); expect(b.slide).toBeLessThan(0.05); expect(Math.abs(Math.sin(m.yaw - 8))).toBeLessThan(0.3)
  })
  it('ends a stand with all feet in their places', () => { const m = made(); play(m, 3, stop(7, 1)); for (let l = 0; l < LEGS; l++) { const f = C.rig.foot[l], c = Math.cos(m.yaw), n = Math.sin(m.yaw), q = stop(7, 1)(3); expect(m.planted[l]).toBe(1); expect(Math.hypot(m.fx[l] - q.x - f[0] * c - f[2] * n, m.fz[l] - q.z + f[0] * n - f[2] * c)).toBeLessThan(0.07) } })
  it('never bites out of a run: it brakes, warns for all of 0.4 s, hops, settles', () => {
    const m = made(), seen: string[] = [], at: Record<string, number> = {}, far = stop(7, 1)
    const r = play(m, 3, far, (t) => { if (Math.abs(t - 1) < DT / 2) m.strike(); if (seen[seen.length - 1] !== m.state) { seen.push(m.state); at[m.state] = t } })
    expect(seen).toEqual(['walk', 'run', 'brake', 'crouch', 'hop_bite', 'settle', 'idle'])
    expect(at.crouch - at.brake).toBeGreaterThanOrEqual(BRAKE_S - 0.001); expect(at.hop_bite - at.crouch).toBeGreaterThan(0.38); expect(at.hop_bite - at.crouch).toBeLessThan(0.45)
    expect(r.jump, r.where).toBeLessThan(0.03)
  })
  it('leaps where it looks: the warning is time to turn there', () => {
    // the server lets it begin only within 0.5 rad of its aim; more is left when its prey runs round it, and then its feet, which don't step in the crouch, slip
    for (const [off, slip] of [[0.5, 0.055], [-0.5, 0.055], [0.8, 0.1], [1.2, 0.15], [-1.2, 0.15]]) {
      const m = made(); let at = 9, later = 0; play(m, 1, still(0)); m.strike()
      const r = play(m, 1.2, still(off), () => { if (m.state === 'hop_bite') { if (at === 9) at = Math.abs(off - m.yaw); later = Math.max(later, Math.abs(off - m.yaw)) } })
      expect(at, `from ${off}`).toBeLessThan(0.05); expect(later).toBeLessThan(0.05); expect(r.slide, `from ${off}`).toBeLessThan(slip); expect(r.jump, r.where).toBeLessThan(0.035)
    }
  })
  // what the camera sees of it: the longer side of its outline, as a picture at 28 px a metre would measure it, feelers
  // included. Standing it waves them about, so the warning must beat the longest it ever is while it stands.
  const PX = Math.sin(Math.PI / 3), TIPS = [['jaw_l', 0.052, -0.012, 0.125], ['jaw_l', -0.03, -0.02, 0.235], ['jaw_r', -0.052, -0.012, 0.125], ['jaw_r', 0.03, -0.02, 0.235], ['feel_l', 0.215, 0.03, 0.3], ['feel_l', 0.105, 0.08, 0.15], ['feel_r', -0.215, 0.03, 0.3], ['feel_r', -0.105, 0.08, 0.15], ['head', 0, 0.05, 0.16], ['slab_b', 0, 0, -0.30], ['slab_b', 0.2, -0.1, -0.05], ['slab_b', -0.2, -0.1, -0.05]] as const
  const longest = (m: CreatureMotion) => {
    const p: [number, number][] = [], q = new Float64Array(3), see = (x: number, y: number, z: number) => p.push([x, z * PX - y * 0.5])
    for (let l = 0; l < LEGS; l++) { m.tip(l, q); see(q[0], q[1], q[2]) }
    for (const [n, x, y, z] of TIPS) { const b = C.rig.bones.indexOf(n), o = b * 9; see(m.P[b * 3] + m.R[o] * x + m.R[o + 1] * y + m.R[o + 2] * z, m.P[b * 3 + 1] + m.R[o + 3] * x + m.R[o + 4] * y + m.R[o + 5] * z, m.P[b * 3 + 2] + m.R[o + 6] * x + m.R[o + 7] * y + m.R[o + 8] * z) }
    return Math.max(...[0, 1].map((k) => Math.max(...p.map((v) => v[k])) - Math.min(...p.map((v) => v[k]))))
  }
  it('the warning makes its outline a quarter longer from all 8 headings, and it holds still at its end', () => {
    const got: string[] = []
    for (let h = 0; h < 8; h++) {
      const a = (h * Math.PI) / 4, m = made(); m.reset(0, 0, a); play(m, 0.3, still(a)); let before = 0; play(m, 3.2, still(a), () => { before = Math.max(before, longest(m)) }); const high = m.P[4]
      m.strike(); play(m, 0.3, still(a)); expect(m.state).toBe('crouch'); got.push((longest(m) / before).toFixed(2)); expect(high - m.P[4]).toBeGreaterThan(0.12)
      const y = m.P[4]; play(m, 0.08, still(a)); expect(Math.abs(m.P[4] - y)).toBeLessThan(0.01)
    }
    expect(Math.min(...got.map(Number)), got.join(' ')).toBeGreaterThanOrEqual(1.25)
  })
  it('the warning waits until it stands', () => { const m = made(); let v = 0, was = ''; play(m, 2.5, stop(7, 1), (t) => { if (Math.abs(t - 1) < DT / 2) m.strike(); if (m.state === 'crouch' && was !== 'crouch') v = m.speed; was = m.state }); expect(v).toBeLessThan(0.3); const r = made(); play(r, 1, straight(7)); r.strike(); play(r, 1, (t) => straight(3)(t)); expect(r.state).toBe('brake') })
  it('no leg crosses head or shell on a sharp turn, and no foot jumps', () => {
    for (const [name, turn] of [['about', Math.PI], ['square', Math.PI / 2], ['square right', -Math.PI / 2], ['sharp', 2.4]] as const) for (const v of [2, 4, 5.25, 7]) for (const seed of [0.1, 0.3, 0.62, 0.9]) {
      // it runs, and in a fifth of a second it runs the other way, as the game's creatures do
      const m = made(seed), q = new Float64Array(3); let x = 0, z = 0, vx = 0, vz = v, t0 = 0, deep = 0, fast = 0, at = ''; const was = new Float64Array(LEGS * 2)
      for (let t = 0; t < 2.4; t += FRAME) {
        const a = Math.floor(t / 0.8) * turn, k = Math.min(1, FRAME / 0.07); vx += (Math.sin(a) * v - vx) * k; vz += (Math.cos(a) * v - vz) * k; x += vx * FRAME; z += vz * FRAME; m.update(FRAME, x, z, vx, vz, Math.atan2(vx, vz)); t0 = t
        const c = Math.cos(m.yaw), n = Math.sin(m.yaw)
        for (let l = 0; l < LEGS; l++) {
          const s = Math.hypot(m.fx[l] - was[l * 2], m.fz[l] - was[l * 2 + 1]) / FRAME; if (t > 0.1) fast = Math.max(fast, s); was[l * 2] = m.fx[l]; was[l * 2 + 1] = m.fz[l]
          const b = (C.rig.bones.indexOf('tibia_' + C.rig.legs[l])) * 3; m.tip(l, q)
          for (let i = 0; i <= 6; i++) { const e = i / 6, px = m.P[b] + (q[0] - m.P[b]) * e - x, pz = m.P[b + 2] + (q[2] - m.P[b + 2]) * e - z, bx = px * c - pz * n, bz = px * n + pz * c, o = 1 - Math.hypot(bx / 0.205, bz / 0.37); if (o > deep) { deep = o; at = `${C.rig.legs[l]} at ${t0.toFixed(2)}` } }
        }
      }
      expect(deep, `${name} at ${v}, ${seed}: ${at} under the body`).toBeLessThan(0.14); expect(fast, `${name} at ${v}`).toBeLessThan(FOOT_V(v) * 1.05)
    }
  })
  it('a front hit shows while it stands', () => { const dip = (v: number) => { const m = made(); play(m, 1, v ? straight(v, 0) : still()); m.hit(0, -1); let lo = 9; play(m, 0.25, v ? (t) => straight(v, 0)(t + 1) : still(), () => { lo = Math.min(lo, m.P[5] - m.P[2]) }); return lo }; expect(dip(0)).toBeLessThan(-0.1) })
  it('climbs out of the hole and then stands with all six feet down', () => {
    const m = made(); m.climb(0, 0, 0); expect(m.state).toBe('climb_out'); m.update(DT, 0, 0, 0, 0, 0); expect(m.P[4]).toBeLessThan(-0.6)
    const r = play(m, 1.02, still()); expect(m.state).toBe('idle'); expect([...m.planted]).toEqual([1, 1, 1, 1, 1, 1]); expect(Math.abs(m.P[4] - 0.3)).toBeLessThan(0.05); expect(r.jump, r.where).toBeLessThan(0.03)
  })
  it('dies from any state and never gets up', () => {
    for (const [s, dz] of [['run', 1], ['idle', -1], ['climb', 1], ['bite', 1]] as const) {
      const m = made(), go = s === 'run' ? straight(6, 0) : still()
      if (s === 'climb') m.climb(0, 0, 0)
      play(m, 0.5, go); if (s === 'bite') { m.strike(); play(m, 0.2, still()) }
      m.die(0, dz); const r = play(m, 1.5, still()); expect(m.state).toBe(dz > 0 ? 'die_back' : 'die_front'); expect(m.still).toBe(true); expect(m.P[4]).toBeLessThan(0.22); expect(r.low).toBeGreaterThan(-0.03); m.strike(); play(m, 0.3, still()); expect(m.dead).toBe(true)
    }
  })
  it('slows down only through a brake', () => { expect(route(SCUTTLER, 'run', 'idle')).toContain('brake'); expect(route(SCUTTLER, 'run', 'walk')).toContain('brake'); expect(route(SCUTTLER, 'run', 'crouch')).toContain('brake'); expect(route(SCUTTLER, 'climb_out', 'walk')).toContain('idle') })
  it('its body, feelers and shells answer every step', () => {
    const m = made(); let lo = 9, hi = -9, sl = 0; play(m, 1, straight(7)); play(m, 1, (t) => straight(7)(t + 1), () => { lo = Math.min(lo, m.P[4]); hi = Math.max(hi, m.P[4]); sl = Math.max(sl, Math.abs(m.R[9 * 8 + 5] - m.R[9 + 5])) })
    expect(hi - lo).toBeGreaterThan(0.04); expect(sl).toBeGreaterThan(0.03)
  })
  it('no two step in time', () => { const a = made(0.1), b = made(0.3); expect(Math.abs(a.phase - b.phase)).toBeGreaterThan(0.2); const was = a.phase - b.phase; play(a, 2, straight(7)); play(b, 2, straight(7)); expect(Math.abs(a.phase - b.phase - was)).toBeGreaterThan(0.02) })
})
