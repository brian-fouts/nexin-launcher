// The Plateback (docs/art/nexin-siege.md "Bug Hunt", step A7): budget, planted feet at every speed, the warning nobody can skip
// or miss, and its charge: into a wall or into nothing, stuck for as long as the server counts.
// @ts-ignore: a Node builtin (vitest runs in Node)
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import clips from './siegePlatebackClips.json'
import { route } from './animGraph'
import { BRAKE_S } from './siegeCreatureGraph'
import { makeRig, type CreatureClips, type CreatureOrders } from './siegeCreatureMotion'
import { PLATEBACK, PLATEBACK_CLIPS, PLATEBACK_GAITS, PLATEBACK_KIND, PlatebackMotion, SCRAPE_S, STUCK_S } from './siegePlateback'
import { CHARGE_M, PLATEBACK_ACTION_S, PLATEBACK_SHOW, PLATEBACK_SPEED, PLATEBACK_TURN, RUSH, WALL, charge, rush, turnTo } from './siegePlatebackScript'

const C = clips as unknown as CreatureClips, RIG = makeRig(C, PLATEBACK_KIND), K = PLATEBACK_KIND, DT = 1 / 240, B = (n: string) => C.rig.bones.indexOf(n) * 3
type Step = { x: number; z: number; vx: number; vz: number; a: number }
const made = (seed = 0.3) => new PlatebackMotion(RIG, seed)
/** plays a path: the worst slide of a standing foot (m), the lowest foot, the worst sudden pop of a bone (m) */
function play(m: PlatebackMotion, s: number, at: (t: number) => Step, o: CreatureOrders = {}, each?: (t: number) => void, dt = DT) {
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
const still = (a = 0) => (): Step => ({ x: 0, z: 0, vx: 0, vz: 0, a })


describe('the Plateback', () => {
  it('keeps its budget: 2,000 triangles near, 600 far, 300 for the shadow, 30 bones, 300 KB with its skin', () => {
    const PUB = new URL('../../public/', import.meta.url), b = readFileSync(new URL('models/siege/plateback.glb', PUB)), g = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString()) as { meshes: { name: string; primitives: { indices: number }[] }[]; accessors: { count: number }[] }
    for (const [n, max] of [['near', 2000], ['far', 600], ['shadow', 300]] as const) expect(g.accessors[g.meshes.find((m) => m.name.startsWith(n))!.primitives[0].indices].count / 3, n).toBeLessThanOrEqual(max)
    expect(C.rig.bones.length).toBeLessThanOrEqual(30)
    expect(b.length + ['plateback', 'plateback-n'].reduce((a, f) => a + readFileSync(new URL(`art-textures/siege/${f}.webp`, PUB)).length, 0)).toBeLessThan(300_000)
  })
  it('has every clip and gait its graph plays, as long as the server counts', () => {
    for (const n of PLATEBACK_CLIPS) expect(C.clips[n]?.ch.length % K.channels, n).toBe(0)
    for (const n of PLATEBACK_GAITS) expect(C.gaits[n].ch.length, n).toBe((C.gaits[n].n + 1) * K.channels)
    expect(['scrape', 'hit_wall', 'stuck', 'free', 'ram', 'climb_out', 'hit_front', 'die_front'].map((n) => C.clips[n].dur)).toEqual([SCRAPE_S, 0.3, STUCK_S, 0.5, 1.2, 1, 0.25, 0.8]); expect([SCRAPE_S, STUCK_S]).toEqual([1.1, 2.5])
    for (const a of PLATEBACK_SHOW.actions) { expect(PLATEBACK_SHOW.labels[a]).toBeTruthy(); expect(PLATEBACK_ACTION_S[a]).toBeGreaterThan(1) }
  })
  it('takes 1.1 m a round walking and 2.4 m charging', () => { expect(2.4 / K.cadence(2.4)).toBeCloseTo(1.1, 1); expect(6.75 / K.cadence(6.75)).toBeCloseTo(2.4, 1) })
  for (const v of [0.8, 1.6, 2.4, 3.2]) it(`keeps planted feet still at ${v} m/s`, () => {
    const a = play(made(), 4, straight(v)); expect(a.slide, 'straight').toBeLessThan(0.05); expect(a.low).toBeGreaterThan(-0.03); expect(a.pop, a.where).toBeLessThan(0.03)
    const b = play(made(), 4, circle(v, v / PLATEBACK_TURN)); expect(b.slide, 'turning').toBeLessThan(0.05); expect(b.pop, b.where).toBeLessThan(0.03)
  })
  it('turns on the spot at the speed the game lets it, on feet that stand still', () => {
    const m = made(), r = play(m, 4, (t) => ({ ...still()(), a: t * PLATEBACK_TURN })); expect(r.slide).toBeLessThan(0.05); expect(Math.abs(Math.atan2(Math.sin(m.yaw - 4 * PLATEBACK_TURN), Math.cos(m.yaw - 4 * PLATEBACK_TURN)))).toBeLessThan(0.25)
    expect(turnTo(0, 3, 1)).toBeCloseTo((65 * Math.PI) / 180)
  })
  /** it strikes at 0.2 s, and runs as the page runs it, at a wall or at nothing */
  const run = (wall: boolean, o: CreatureOrders = {}) => {
    const m = made(); m.reset(0, WALL.z, Math.PI / 2); const p = { x: 0, z: WALL.z, vx: 0, vz: 0, face: Math.PI / 2 }, seen: string[] = [], at: Record<string, number> = {}; let struck = false, far = 0
    const r = play(m, 7.4, (t) => { if (t >= 0.2 && !struck) { struck = true; m.strike() } const s = t - 0.22 - SCRAPE_S; if (s > 0 && s < 3 && charge(p as never, DT, s, { x: 0, z: WALL.z }, wall)) m.wall(); far = p.x; return { x: p.x, z: p.z, vx: p.vx, vz: p.vz, a: p.face } }, o, (t) => { if (seen[seen.length - 1] !== m.state) { seen.push(m.state); at[m.state] = t } })
    return { m, seen, at, far, r }
  }
  it('warns for 1.1 s from standing feet, charges, hits the wall, is stuck for 2.5 s and frees itself', () => {
    const { seen, at, r } = run(true); expect(seen).toEqual(['idle', 'scrape', 'charge', 'hit_wall', 'stuck', 'free', 'idle']); expect(at.charge - at.scrape).toBeCloseTo(SCRAPE_S, 1); expect(at.stuck - at.hit_wall).toBeCloseTo(0.3, 1); expect(at.free - at.stuck).toBeCloseTo(STUCK_S, 1)
    expect(r.slide).toBeLessThan(0.05); expect(r.low).toBeGreaterThan(-0.04)
  })
  it('hits nothing: 8 m, a skid, and stuck all the same', () => { const { seen, at, far, r } = run(false); expect(seen).toEqual(['idle', 'scrape', 'charge', 'skid', 'stuck', 'free', 'idle']); expect(at.stuck - at.skid).toBeGreaterThanOrEqual(BRAKE_S - 0.001); expect(far).toBeGreaterThan(CHARGE_M - 0.4); expect(far).toBeLessThan(CHARGE_M + 0.4); expect(r.slide).toBeLessThan(0.05) })
  it('nothing but death breaks it off, and running it brakes before it warns', () => {
    const { seen } = run(true, { look: true, gnaw: true }); expect(seen.slice(seen.indexOf('scrape'), seen.indexOf('free') + 1)).toEqual(['scrape', 'charge', 'hit_wall', 'stuck', 'free'])
    for (const s of ['walk', 'run', 'idle', 'ram', 'look']) expect(route(PLATEBACK, s, 'charge'), s).toContain('scrape'); expect(route(PLATEBACK, 'run', 'scrape')).toContain('brake')
    for (const s of ['charge', 'hit_wall', 'skid']) expect(route(PLATEBACK, s, 'idle'), s).toContain('stuck')
  })
  it('the warning is another picture: a quarter longer, the plate on the floor, still for the last 0.15 s', () => {
    const m = made(), tip = new Float64Array(3), h = B('head'), span = () => { let z = 9; for (let l = 0; l < 6; l++) { m.tip(l, tip); z = Math.min(z, tip[2]) } return m.P[h + 2] - z }
    play(m, 0.2, still()); const was = span(), high = m.P[h + 1]; m.strike(); play(m, 1.02, still()); expect(m.state).toBe('scrape'); expect(span() / was).toBeGreaterThan(1.25); expect(m.P[h + 1]).toBeLessThan(high - 0.2)
    const p = m.P.slice(); play(m, 0.06, still()); expect(Math.max(...p.map((q, i) => Math.abs(q - m.P[i])))).toBeLessThan(0.03)
  })
  it('the plate nods after the step, not with it', () => {
    const m = made(), y: number[] = [], n: number[] = []; play(m, 2, straight(2.4, 0)); play(m, 2, (t) => straight(2.4, 0)(t + 2), {}, () => { y.push(m.P[B('body') + 1]); const h = B('head') * 3, b = B('body') * 3; let d = 0; for (let i = 0; i < 3; i++) d += m.R[h + i * 3 + 1] * m.R[b + i * 3 + 2]; n.push(d) })
    expect(Math.max(...y) - Math.min(...y)).toBeGreaterThan(0.045); expect(Math.max(...n) - Math.min(...n)).toBeGreaterThan(0.08)
  })
  it('climbs out, rams, and dies from any state for good, its plate on the floor', () => {
    const c = made(); c.climb(0, 0, 0); play(c, 1.05, still()); expect(c.state).toBe('idle'); expect([...c.planted]).toEqual([1, 1, 1, 1, 1, 1])
    const g = made(), q = play(g, 3, still(), { gnaw: true }); expect(g.state).toBe('ram'); expect(q.slide).toBeLessThan(0.05)
    for (const go of ['walk', 'scrape', 'climb'] as const) for (const from of [1, -1]) {
      const m = made(); if (go === 'climb') m.climb(0, 0, 0); if (go === 'scrape') m.strike(); play(m, 0.5, go === 'walk' ? straight(2.4, 0) : still())
      m.die(0, from); const e = play(m, 1.5, still()); expect(m.still).toBe(true); if (go !== 'climb') expect(e.low, go).toBeGreaterThan(-0.06); expect(m.P[B('head') + 1]).toBeLessThan(0.45); m.strike(); play(m, 0.3, still()); expect(m.dead).toBe(true)
    }
  })
  it('the page hunts: it comes, turns, warns where it stands, and meets the wall every round', () => {
    const p = { x: 0, z: 0, vx: 0, vz: 0, face: 0 }, from = { x: 0, z: 0 }, did: string[] = []; for (let t = 1 / 60; t < RUSH.round * 2; t += 1 / 60) { const w = rush(p as never, 1 / 60, t, from); if (w) did.push(w); if (w === 'strike') expect(Math.sin(p.face)).toBeGreaterThan(0.999) } expect(did).toEqual(['strike', 'wall', 'strike', 'wall']); expect(PLATEBACK_SPEED).toEqual({ walk: 2.4, charge: 6.75 })
  })
})
