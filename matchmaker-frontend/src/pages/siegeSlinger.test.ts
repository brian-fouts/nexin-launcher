// The Slinger (docs/art/nexin-siege.md "Bug Hunt", step A5): budget, planted feet at every speed and both ways, the warning
// that can't be missed, the lump it must have before it throws, and the lump's own flight.
// @ts-ignore: a Node builtin (vitest runs in Node)
import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import clips from './siegeSlingerClips.json'
import { route } from './animGraph'
import { BRAKE_S, SLINGER, SLINGER_CLIPS, SLINGER_GAITS } from './siegeCreatureGraph'
import { makeRig, type CreatureClips } from './siegeCreatureMotion'
import { LUMP, SPLATS, SiegeLumps, lumpHeight } from './siegeLumps'
import { ACTION_S, SLINGER_SHOW } from './siegeNestScript'
import { SCOOP_S, SLINGER_KIND, SlingerMotion } from './siegeSlinger'

const C = clips as unknown as CreatureClips, RIG = makeRig(C, SLINGER_KIND), K = SLINGER_KIND, DT = 1 / 240, B = (n: string) => C.rig.bones.indexOf(n) * 3
type Step = { x: number; z: number; vx: number; vz: number; a: number }
const made = (seed = 0.3) => new SlingerMotion(RIG, seed)
/** plays a path: the worst slide of a standing foot (m), the lowest foot, the worst sudden pop of a bone (m) */
function play(m: SlingerMotion, s: number, at: (t: number) => Step, each?: (t: number) => void, dt = DT) {
  const n = m.P.length / 3, from = new Float64Array(8), on = new Uint8Array(4), tip = new Float64Array(3), was = new Float64Array(m.P.length), before = new Float64Array(n).fill(9), moved = new Float64Array(n)
  let slide = 0, low = 0, pop = 0, where = ''
  for (let t = 0; t < s; t += dt) {
    const q = at(t); m.update(dt, q.x, q.z, q.vx, q.vz, q.a); each?.(t)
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

describe('the Slinger', () => {
  it('keeps its budget: 2,000 triangles near, 600 far, 300 for the shadow, 30 bones, 300 KB with its skin', () => {
    const PUB = new URL('../../public/', import.meta.url), b = readFileSync(new URL('models/siege/slinger.glb', PUB)), g = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString()) as { meshes: { name: string; primitives: { indices: number }[] }[]; accessors: { count: number }[] }
    for (const [n, max] of [['near', 2000], ['far', 600], ['shadow', 300]] as const) expect(g.accessors[g.meshes.find((m) => m.name.startsWith(n))!.primitives[0].indices].count / 3, n).toBeLessThanOrEqual(max)
    expect(C.rig.bones.length).toBeLessThanOrEqual(30)
    expect(b.length + ['slinger', 'slinger-n'].reduce((a, f) => a + readFileSync(new URL(`art-textures/siege/${f}.webp`, PUB)).length, 0)).toBeLessThan(300_000)
  })
  it('has every clip and gait its graph plays, as long as the brief says', () => {
    for (const n of SLINGER_CLIPS) expect(C.clips[n]?.ch.length % K.channels, n).toBe(0)
    for (const n of SLINGER_GAITS) expect(C.gaits[n].ch.length, n).toBe((C.gaits[n].n + 1) * K.channels)
    expect(['draw', 'throw', 'reload', 'climb_out', 'hit_front', 'die_front'].map((n) => C.clips[n].dur)).toEqual([0.7, 0.2, 1, 1, 0.25, 0.8])
  })
  it('every button has a name and a length', () => { for (const k of [...SLINGER_SHOW.gaits, ...SLINGER_SHOW.actions]) expect(SLINGER_SHOW.labels[k], k).toBeTruthy(); for (const a of SLINGER_SHOW.actions) expect(ACTION_S[a]).toBeGreaterThan(1) })
  it('takes 1.1 m a round at 3.4 m/s', () => expect(3.4 / K.cadence(3.4)).toBeCloseTo(1.12, 1))
  for (const v of [1, 2, 3.4, 4.5, 5.6, -2, -3, -4]) it(`keeps planted feet still at ${v} m/s`, () => {
    const a = play(made(), 3, straight(v)); expect(a.slide, 'straight').toBeLessThan(0.05); expect(a.low).toBeGreaterThan(-0.03); expect(a.pop, a.where).toBeLessThan(0.03)
    if (v > 0) { const b = play(made(), 3, circle(v, Math.max(0.9, v * 0.4))); expect(b.slide, 'turning').toBeLessThan(0.05); expect(b.pop, b.where).toBeLessThan(0.03) }
  })
  it('walks backwards when it gives way, and turns on the spot on feet that stand still', () => {
    const m = made(); play(m, 1, straight(-3)); expect(m.state).toBe('back_off')
    const n = made(), r = play(n, 4, (t) => ({ ...still()(), a: t * 1.6 })); expect(r.slide).toBeLessThan(0.05); expect(Math.abs(Math.sin(n.yaw - 6.4))).toBeLessThan(0.3)
  })
  it('never throws out of a trot: it brakes, draws back for all of 0.7 s, throws, and rakes up a new lump', () => {
    const m = made(), seen: string[] = [], at: Record<string, number> = {}; let hit = -1, back = -1
    const r = play(m, 3.6, stop(3.4, 1), (t) => { if (Math.abs(t - 1) < DT / 2) m.strike(); if (seen[seen.length - 1] !== m.state) { seen.push(m.state); at[m.state] = t } if (m.struck && hit < 0) hit = t; if (hit > 0 && back < 0 && m.loaded && t > hit + 0.1) back = t })
    expect(seen).toEqual(['walk', 'run', 'brake', 'draw', 'throw', 'reload', 'idle'])
    expect(at.draw - at.brake).toBeGreaterThanOrEqual(BRAKE_S - 0.001); expect(at.throw - at.draw).toBeCloseTo(0.7, 1); expect(hit - at.throw).toBeCloseTo(0.12, 1); expect(back - at.reload).toBeCloseTo(SCOOP_S, 1); expect(r.slide).toBeLessThan(0.05)
    expect(route(SLINGER, 'run', 'draw')).toContain('brake'); for (const s of ['idle', 'brake', 'walk']) expect(route(SLINGER, s, 'reload'), 'no throw on the way to a new lump').not.toContain('draw')
  })
  it('an empty cup can’t throw: run off before the new lump is in it, and it has to stand and rake first', () => {
    const m = made(); m.strike(); play(m, 1.05, still()); expect(m.loaded, `empty, ${m.state}`).toBe(false); expect(m.held).toBe(0)
    let seq = ''; play(m, 1, straight(4), () => { if (!seq.endsWith(m.state)) seq += ' ' + m.state }); expect(m.loaded, seq).toBe(false); expect(m.state).toBe('run'); m.strike()
    let drew = false; play(m, 0.6, still(), () => { drew ||= m.state === 'draw' }); expect(drew).toBe(false); play(m, 1.2, still()); expect(m.loaded).toBe(true); expect(m.held).toBeCloseTo(1); m.strike(); play(m, 0.3, still()); expect(m.state).toBe('draw')
  })
  it('picks up its new lump well ahead of its head, not at its face', () => {
    const m = made(); m.strike(); let low = 9, ahead = 0; play(m, 1.9, still(), () => { if (m.state === 'reload' && m.t > 0.3 && m.spot.y < low) { low = m.spot.y; ahead = m.spot.z } })
    expect(low).toBeLessThan(0.36); expect(low).toBeGreaterThan(0.05); expect(ahead).toBeGreaterThan(0.62); expect(ahead).toBeLessThan(0.8)
  })
  it('the lump leaves from above its back, about 2 m up at most', () => { const m = made(); m.strike(); play(m, 1.2, still(), () => { if (m.struck) { expect(m.spot.y).toBeGreaterThan(0.9); expect(m.spot.y).toBeLessThan(2.2) } }); expect(m.state).toBe('reload') })
  // the longer side of its outline as the camera sees it, lump and legs included; standing, at its longest
  const longest = (m: SlingerMotion) => {
    const p: [number, number][] = [], q = new Float64Array(3), see = (x: number, y: number, z: number) => p.push([x, z * Math.sin(Math.PI / 3) - y * 0.5])
    for (let l = 0; l < 4; l++) { m.tip(l, q); see(q[0], q[1], q[2]); const k = B('tibia_' + C.rig.legs[l]); see(m.P[k], m.P[k + 1], m.P[k + 2]) }
    for (const [n, r] of [['lump', 0.19], ['head', 0.17], ['t2', 0.07], ['t3', 0.07], ['t4', 0.06], ['t5', 0.05]] as const) { const k = B(n); for (const s of [-r, r]) { p.push([m.P[k] + s, m.P[k + 2] * 0.866 - m.P[k + 1] * 0.5], [m.P[k], m.P[k + 2] * 0.866 - m.P[k + 1] * 0.5 + s]) } }
    return Math.max(...[0, 1].map((k) => Math.max(...p.map((v) => v[k])) - Math.min(...p.map((v) => v[k]))))
  }
  it('the warning makes its outline a quarter longer from all 8 headings, and it holds still for its last 0.15 s', () => {
    const got: string[] = []
    for (let h = 0; h < 8; h++) {
      const a = (h * Math.PI) / 4, m = made(); m.reset(0, 0, a); let before = 0; play(m, 3.6, still(a), () => { before = Math.max(before, longest(m)) })
      m.strike(); play(m, 0.56, still(a)); expect(m.state).toBe('draw'); got.push((longest(m) / before).toFixed(2)); const k = B('lump'), was = [m.P[k], m.P[k + 1], m.P[k + 2]]
      play(m, 0.12, still(a)); expect(Math.hypot(m.P[k] - was[0], m.P[k + 1] - was[1], m.P[k + 2] - was[2])).toBeLessThan(0.10)
    }
    expect(Math.min(...got.map(Number)), got.join(' ')).toBeGreaterThanOrEqual(1.25)
  })
  it('its tail comes after every turn, about a tenth of a second late', () => {
    const m = made(); play(m, 1, circle(4, 2.4)); const t = B('t3'), y = Math.atan2(m.P[B('t1')] - m.P[t], m.P[B('t1') + 2] - m.P[t + 2]), off = Math.atan2(Math.sin(y - m.yaw), Math.cos(y - m.yaw)); expect(Math.abs(off)).toBeGreaterThan(0.06); expect(Math.abs(off)).toBeLessThan(0.7)
  })
  it('climbs out, and dies from any state for good, with its lump', () => {
    const c = made(); c.climb(0, 0, 0); const r = play(c, 1.05, still()); expect(c.state).toBe('idle'); expect([...c.planted]).toEqual([1, 1, 1, 1]); expect(r.pop, r.where).toBeLessThan(0.04)
    for (const go of ['run', 'draw', 'reload', 'climb'] as const) {
      const m = made(); if (go === 'climb') m.climb(0, 0, 0); if (go === 'draw' || go === 'reload') m.strike(); play(m, go === 'reload' ? 1.2 : 0.5, go === 'run' ? straight(4.5, 0) : still())
      m.die(0, 1); const e = play(m, 1.5, still()); expect(m.still).toBe(true); expect(m.P[4]).toBeLessThan(0.3); expect(e.low).toBeGreaterThan(-0.05); m.strike(); play(m, 0.3, still()); expect(m.dead).toBe(true)
    }
  })
})
describe('the lump', () => {
  it('flies 10 m/s on a flat arc, comes down where it was sent, and its splat is gone after 5 s', () => {
    const l = new SiegeLumps(), fell: number[] = []; l.onLand = (_i, x, z) => fell.push(x, z); let t = 0, high = 0
    l.fly('a', 0, 1.5, 0, 12, 5); while (l.count && t < 3) { l.update(1 / 60); t += 1 / 60; if (l.count) { const e = new THREE.Matrix4(); (l.root.children[0] as THREE.InstancedMesh).getMatrixAt(0, e); high = Math.max(high, e.elements[13]) } }
    expect(t).toBeCloseTo(LUMP.reach / LUMP.speed, 1); expect(fell[0]).toBeCloseTo(12, 0); expect(fell[1]).toBeCloseTo(5, 0); expect(high).toBeLessThan(2)
    const splat = (l.root.children[1] as THREE.Mesh).geometry as THREE.InstancedBufferGeometry; expect(splat.instanceCount).toBe(1); for (let i = 0; i < 60 * 5.1; i++) l.update(1 / 60); expect(splat.instanceCount).toBe(0)
    for (let i = 0; i < 60; i++) { l.fly(`x${i}`, 0, 1, 0, 1, 0); l.land(`x${i}`, 1, 0) } l.update(0.02); expect(splat.instanceCount).toBeLessThanOrEqual(SPLATS); expect(lumpHeight(0, 13, 1.5)).toBe(1.5); l.dispose()
  })
})
