// The Moundjaw (docs/art/nexin-siege.md "Bug Hunt", step A6): budget, planted feet at every speed, its way under the earth
// and up again, the warning nobody can miss or skip, and the earth that lifts over it.
// @ts-ignore: a Node builtin (vitest runs in Node)
import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import clips from './siegeMoundjawClips.json'
import { route } from './animGraph'
import { BRAKE_S, MOUNDJAW, MOUNDJAW_CLIPS, MOUNDJAW_GAITS } from './siegeCreatureGraph'
import { makeRig, type CreatureClips, type CreatureOrders } from './siegeCreatureMotion'
import { UP_S, MOUNDJAW_KIND, MoundjawMotion } from './siegeMoundjaw'
import { EARTH } from './siegeKitEarth'
import { DOME_H, DOME_R, LIE_S, MOUNDS, MOUND_V, OPEN_S, RISEN_S, SINK_S, SiegeMounds, WARN_S, WHOLE, domeAt, pose, rise } from './siegeMounds'
import { ACTION_S, HUNT, MOUNDJAW_SHOW, shimmerAt } from './siegeNestScript'

const C = clips as unknown as CreatureClips, RIG = makeRig(C, MOUNDJAW_KIND), K = MOUNDJAW_KIND, DT = 1 / 240, B = (n: string) => C.rig.bones.indexOf(n) * 3
type Step = { x: number; z: number; vx: number; vz: number; a: number }
const made = (seed = 0.3) => new MoundjawMotion(RIG, seed), UNDER = { under: true }
/** plays a path: the worst slide of a standing foot (m), the lowest foot, the worst sudden pop of a bone (m) */
function play(m: MoundjawMotion, s: number, at: (t: number) => Step, o: CreatureOrders = {}, each?: (t: number) => void, dt = DT) {
  const n = m.P.length / 3, from = new Float64Array(12), on = new Uint8Array(6), tip = new Float64Array(3), was = new Float64Array(m.P.length), before = new Float64Array(n).fill(9), moved = new Float64Array(n)
  let slide = 0, low = 0, pop = 0, where = ''
  for (let t = 0; t < s; t += dt) {
    const q = at(t); m.update(dt, q.x, q.z, q.vx, q.vz, q.a, o); each?.(t)
    for (let l = 0; l < 6; l++) {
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


describe('the Moundjaw', () => {
  it('keeps its budget: 2,000 triangles near, 600 far, 300 for the shadow, 30 bones, 300 KB with its skin', () => {
    const PUB = new URL('../../public/', import.meta.url), b = readFileSync(new URL('models/siege/moundjaw.glb', PUB)), g = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString()) as { meshes: { name: string; primitives: { indices: number }[] }[]; accessors: { count: number }[] }
    for (const [n, max] of [['near', 2000], ['far', 600], ['shadow', 300]] as const) expect(g.accessors[g.meshes.find((m) => m.name.startsWith(n))!.primitives[0].indices].count / 3, n).toBeLessThanOrEqual(max)
    expect(C.rig.bones.length).toBeLessThanOrEqual(30)
    expect(b.length + ['moundjaw', 'moundjaw-n'].reduce((a, f) => a + readFileSync(new URL(`art-textures/siege/${f}.webp`, PUB)).length, 0)).toBeLessThan(300_000)
  })
  it('has every clip and gait its graph plays, as long as the brief says', () => {
    for (const n of MOUNDJAW_CLIPS) expect(C.clips[n]?.ch.length % K.channels, n).toBe(0)
    for (const n of MOUNDJAW_GAITS) expect(C.gaits[n].ch.length, n).toBe((C.gaits[n].n + 1) * K.channels)
    expect(['bulge', 'burst_snap', 'lie_open', 'dig_in', 'climb_out', 'hit_front', 'die_front'].map((n) => C.clips[n].dur)).toEqual([1, 0.25, 4, 1, 1, 0.25, 0.8]); expect(WARN_S).toBe(1)
  })
  it('every button has a name and a length', () => { for (const k of [...MOUNDJAW_SHOW.gaits, ...MOUNDJAW_SHOW.actions]) expect(MOUNDJAW_SHOW.labels[k], k).toBeTruthy(); for (const a of MOUNDJAW_SHOW.actions) expect(ACTION_S[a]).toBeGreaterThan(1); expect(HUNT.flee - HUNT.strike).toBeGreaterThan(WARN_S + 0.25 + 4) })
  it('takes 1.1 m a round at 3.75 m/s', () => expect(3.75 / K.cadence(3.75)).toBeCloseTo(1.07, 1))
  for (const v of [1, 2, 3.75, 5, 6]) it(`keeps planted feet still at ${v} m/s`, () => {
    const a = play(made(), 3, straight(v)); expect(a.slide, 'straight').toBeLessThan(0.05); expect(a.low).toBeGreaterThan(-0.03); expect(a.pop, a.where).toBeLessThan(0.03)
    const b = play(made(), 3, circle(v, Math.max(0.9, v * 0.4))); expect(b.slide, 'turning').toBeLessThan(0.05); expect(b.pop, b.where).toBeLessThan(0.03)
  })
  it('turns on the spot on feet that stand still', () => { const n = made(), r = play(n, 4, (t) => ({ ...still()(), a: t * 1.6 })); expect(r.slide).toBeLessThan(0.05); expect(Math.abs(Math.sin(n.yaw - 6.4))).toBeLessThan(0.3) })
  const seenBy = (m: MoundjawMotion) => { const seen: string[] = [], at: Record<string, number> = {}; let t0 = 0; return { seen, at, see: (t: number) => { if (seen[seen.length - 1] !== m.state) { seen.push(m.state); at[m.state] = t0 + t } }, on: (s: number) => { t0 += s } } }
  it('goes under only from standing feet: it brakes, digs for 1 s, and then nothing of it is to be seen', () => {
    const m = made(), s = seenBy(m); play(m, 1, straight(5, 0)); s.see(0); play(m, 1.8, stop(5, 0), UNDER, s.see)
    expect(s.seen).toEqual(['run', 'brake', 'dig_in', 'under']); expect(s.at.dig_in - s.at.brake).toBeGreaterThanOrEqual(BRAKE_S - 0.001); expect(s.at.under - s.at.dig_in).toBeCloseTo(1, 1); expect(m.below).toBe(true)
    for (const [b] of C.rig.bones.entries()) if (b) expect(m.P[b * 3 + 1], C.rig.bones[b]).toBeLessThan(0)
  })
  it('strikes from below only: 1 s of lifted earth, the snap at 0.14 s, 4 s in the open', () => {
    const m = made(); m.sunk(); play(m, 0.2, still(), UNDER); m.strike(); const s = seenBy(m); let hit = -1
    play(m, 5.5, still(), {}, (t) => { s.see(t); if (m.struck && hit < 0) hit = t })
    expect(s.seen).toEqual(['under', 'bulge', 'burst_snap', 'lie_open', 'idle'].slice(s.seen[0] === 'under' ? 0 : 1)); expect(s.at.burst_snap - s.at.bulge).toBeCloseTo(WARN_S, 1); expect(hit - s.at.burst_snap).toBeCloseTo(0.14, 1); expect(s.at.idle - s.at.lie_open).toBeCloseTo(4, 1)
    const r = route(MOUNDJAW, 'run', 'bulge'); expect(r).toContain('dig_in'); expect(r).toContain('brake'); expect(route(MOUNDJAW, 'under', 'burst_snap')).toContain('bulge'); expect(route(MOUNDJAW, 'under', 'idle'), 'up without a strike never passes through one').not.toContain('bulge')
  })
  it('once the earth lifts it can’t change its mind, and it lies all of its 4 s whatever it is told', () => {
    const m = made(); m.sunk(); m.strike(); play(m, 0.5, still(), UNDER); expect(m.state).toBe('bulge'); play(m, 0.55, straight(3.75), {}); play(m, 3.5, still(), UNDER); expect(m.state).toBe('lie_open'); play(m, 1.2, still(), UNDER); expect(m.state).toBe('dig_in')
  })
  it('comes up without a strike when it must: standing in 0.7 s', () => { const m = made(); m.sunk(); play(m, 0.5, straight(2.6, 0), UNDER); const r = play(m, 0.85, still()); expect(m.state).toBe('idle'); expect([...m.planted]).toEqual([1, 1, 1, 1, 1, 1]); expect(r.low).toBeGreaterThan(-2) })
  it('stays up at least 2 s after that, whatever it is told', () => {
    const m = made(); m.sunk(); play(m, 0.5, still(), UNDER); play(m, 0.1, still()); const s = seenBy(m); play(m, 4, still(), UNDER, s.see); expect(s.seen).toContain('dig_in'); expect(s.at.dig_in - s.at.idle).toBeGreaterThan(UP_S - 0.15); expect(s.at.dig_in - s.at.idle).toBeLessThan(UP_S + 0.3)
  })
  it('the clamp opens wide on its way up and shuts at the snap', () => {
    const m = made(); m.sunk(); m.strike(); let wide = 0, shut = 9; const k = B('jaw_l') * 3, h = B('head') * 3, gape = () => { let c = 0; for (let i = 0; i < 9; i++) c += m.R[k + i] * m.R[h + i]; return Math.acos(Math.min(1, Math.max(-1, (c - 1) / 2))) }
    play(m, 1.4, still(), {}, () => { if (m.state !== 'burst_snap') return; if (m.t < 0.13) wide = Math.max(wide, gape()); else if (m.t > 0.14 && m.t < 0.16) shut = Math.min(shut, gape()) }); expect(wide).toBeGreaterThan(0.6); expect(shut).toBeLessThan(0.08)
  })
  it('climbs out, and dies from any state for good, on its side', () => {
    const c = made(); c.climb(0, 0, 0); const r = play(c, 1.05, still()); expect(c.state).toBe('idle'); expect([...c.planted]).toEqual([1, 1, 1, 1, 1, 1]); expect(r.pop, r.where).toBeLessThan(0.04)
    for (const go of ['run', 'dig', 'under', 'lie', 'climb'] as const) for (const from of [1, -1]) {
      const m = made(); if (go === 'climb') m.climb(0, 0, 0); if (go === 'under' || go === 'lie') m.sunk(); if (go === 'lie') m.strike(); play(m, go === 'lie' ? 2.5 : 0.5, go === 'run' ? straight(5, 0) : still(), go === 'dig' || go === 'under' ? UNDER : {})
      m.die(0, from); const e = play(m, 1.5, still()); expect(m.still).toBe(true); expect(e.low, go).toBeGreaterThan(go === 'run' ? -0.05 : -3); expect(m.R[9 + 4], `${go}: its back points sideways`).toBeLessThan(0.55); expect(m.below).toBe(false); m.strike(); play(m, 0.3, still()); expect(m.dead).toBe(true)
    }
  })
  it('a hidden one bends the ground for a soldier within 6 m, as a hidden soldier does, and not beyond', () => expect([0.7, 1.9, 2.5, 5, 5.9, 6.1, 12].map(shimmerAt)).toEqual([3, 3, 2, 1, 1, 0, 0]))
})

describe('the earth over it', () => {
  const draw = (q: Parameters<typeof pose>[0]) => { const P = new Float32Array(MOUND_V * 3), N = new Float32Array(MOUND_V * 3), Q = new Float32Array(MOUND_V * 3); pose(q, P, N, Q, 0); return { P, N, Q } }
  const top = (P: Float32Array) => { let h = -9; for (let i = 1; i < P.length; i += 3) h = Math.max(h, P[i]); return h }
  it('lifts in three heaves to a dome 1 m round and 0.25 m high, and is still for the last 0.15 s of the warning', () => {
    let was = 0; for (let t = 0; t <= WARN_S; t += 0.01) { const r = rise(t); expect(r).toBeGreaterThanOrEqual(was - 1e-9); was = r } expect(rise(RISEN_S)).toBe(1); expect(WARN_S - RISEN_S).toBeCloseTo(0.15); expect(rise(0.15)).toBeGreaterThan(0.25)
    expect(domeAt(0, 1)).toBeCloseTo(DOME_H); expect(DOME_H).toBe(0.25); expect(DOME_R * 2).toBe(1)
    for (let seed = 1; seed < 24; seed++) { const { P } = draw({ up: 1, open: -1, spread: 0, gone: 0, seed }); let wide = 0; for (let i = 0; i < P.length; i += 3) wide = Math.max(wide, Math.hypot(P[i], P[i + 2])); expect(wide, `seed ${seed}`).toBeLessThan(0.72); expect(wide).toBeGreaterThan(0.48); expect(top(P)).toBeLessThan(0.36) }
  })
  it('its cracks are pale and its plates dark', () => {
    const { Q } = draw({ up: 1, open: -1, spread: 0, gone: 0, seed: 3 }), l = (i: number) => Q[i * 3] * 0.21 + Q[i * 3 + 1] * 0.72 + Q[i * 3 + 2] * 0.07; expect(l(MOUND_V - 1) / l(0)).toBeGreaterThan(3)
  })
  it('opens from the middle out: nothing pale in its first frame, all of it after 0.15 s', () => {
    const pale = (age: number) => { const { P, Q } = draw({ up: rise(age), open: -1, spread: 0, gone: 0, seed: 3, age }); let most = 0, out = 0; for (let i = 0; i < MOUND_V; i++) { const l = Q[i * 3] * 0.21 + Q[i * 3 + 1] * 0.72 + Q[i * 3 + 2] * 0.07; most = Math.max(most, l); if (Math.hypot(P[i * 3], P[i * 3 + 2]) > 0.35) out = Math.max(out, l) } return [most, out] }
    const soil = (EARTH[0] * 0.21 + EARTH[1] * 0.72 + EARTH[2] * 0.07) * WHOLE, full = pale(OPEN_S)[0]; expect(pale(0)[0]).toBeCloseTo(soil, 5); expect(pale(1 / 60)[0]).toBeCloseTo(soil, 5); expect(full).toBeGreaterThan(soil * 2); expect(full).toBeCloseTo(pale(1)[0], 5)
    expect(pale(0.06)[0]).toBeGreaterThan(pale(0.06)[1] * 1.15)
  })
  it('thrown open it lies low, and sunk in nothing of it is left above the ground', () => {
    const o = draw({ up: 1, open: 1.4, spread: 0, gone: 0, seed: 3 }); expect(top(o.P)).toBeLessThan(0.36); expect(top(draw({ up: 1, open: 1.4, spread: 0, gone: 1, seed: 3 }).P)).toBeLessThan(0.02)
    for (const A of [o.P, o.N, o.Q]) expect(A.every(Number.isFinite)).toBe(true)
  })
  it('is one mesh for all of them: they come, break, lie and are gone, and the oldest makes room', () => {
    const q = new SiegeMounds(new THREE.MeshBasicMaterial()), heard: string[] = []; q.onEvent = (w) => heard.push(w); q.bulge('a', 3, 4); q.update(0.5); expect(q.count).toBe(1); expect(q.mesh.visible).toBe(true)
    q.burst('a', 3, 4); q.leave('a'); for (let t = 0; t < LIE_S + SINK_S + 0.2; t += 0.05) q.update(0.05); expect(q.count).toBe(0); expect(q.mesh.visible).toBe(false); expect(heard).toEqual(['rumble', 'burst'])
    for (let i = 0; i < MOUNDS * 2; i++) q.dig(`m${i}`, i, 0); q.update(0.1); expect(q.count).toBe(MOUNDS); q.clear(); expect(q.count).toBe(0); q.dispose()
  })
})
