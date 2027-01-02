// Nexin Siege's soldier: the state graphs allow only natural changes, and the legs follow his real velocity
// (docs/art/nexin-siege.md "Movement", checks 4 and 5). No model needed: the feet come from the clips' own contact table.
import { describe, expect, it } from 'vitest'
import { AnimFsm, route } from './animGraph'
import { STAB_HIT, STAB_S } from './siegeArtGuns'
import { KNIFE_IN, KNIFE_OUT, blowChest, blowGrip, blowHand } from './siegeSoldier'
import { ARMS, ARMS_DEF, BODY, BODY_DEF, CLIPS, POINTS } from './siegeSoldierGraph'
import { CLIP_INFO, GAITS, MOVE, OVERSTRETCH, SoldierMotion, TURN_AT, cadence, walkStep, wrap, type Foot } from './siegeSoldierMotion'

const DT = 1 / 60

/** Where the blended clips put a foot: back with the ground while it stands, forward again through the air. */
function clipFoot(m: SoldierMotion, f: 0 | 1): [number, number, number] {
  let x = 0, z = 0, h = 0, sum = 0
  GAITS.forEach((g, i) => {
    const w = m.w[i]
    if (!w) return
    const c = CLIP_INFO[g], F = c.feet![f ? 'R' : 'L'], vx = -c.vel[1], vz = c.vel[0]
    let p = m.phase - F.on
    p -= Math.floor(p)
    const t = p < F.len ? 0.5 - p / F.len : -0.5 + (p - F.len) / (1 - F.len), L = F.len * c.dur
    x += w * (F.x + vx * L * t); z += w * (F.z + vz * L * t); sum += w
    if (p >= F.len) h += w * 0.14 * Math.sin((Math.PI * (p - F.len)) / (1 - F.len))
  })
  const s = m.still
  return [(x + (f ? -0.12 : 0.12) * s) / (sum + s), (z + (f ? -0.12 : 0.14) * s) / (sum + s), h]
}

type Key = { x?: number; z?: number; aim?: number }
type Row = { t: number; state: string; speed: number; x: number; z: number; feet: { x: number; z: number; h: number; planted: boolean }[]; body: number; k: number; leanX: number }
/** Plays a key script through the game's own movement and returns every frame. */
function play(seconds: number, keys: (t: number) => Key): Row[] {
  const m = new SoldierMotion(), p = { x: 0, z: 0, vx: 0, vz: 0 }, out: Row[] = []
  m.reset(0, 0, keys(0).aim ?? 0)
  for (let i = 0; i < seconds * 60; i++) {
    const t = i * DT, k = keys(t), aim = k.aim ?? 0
    walkStep(p, DT, k.x ?? 0, k.z ?? 0, aim)
    m.update(DT, p.x, p.z, p.vx, p.vz, aim)
    const feet = ([0, 1] as const).map((f) => { const F: Foot = m.plant(f, DT, ...clipFoot(m, f)); return { x: F.x, z: F.z, h: F.h, planted: F.planted } })
    out.push({ t, state: m.state, speed: m.speed, x: p.x, z: p.z, feet, body: m.body, k: m.k, leanX: m.leanX })
  }
  return out
}
/** checks every run must pass: nothing jumps, planted feet are still, no leg is torn off */
function sound(rows: Row[]): void {
  for (let i = 1; i < rows.length; i++) for (const f of [0, 1]) {
    const a = rows[i - 1].feet[f], b = rows[i].feet[f], d = Math.hypot(b.x - a.x, b.z - a.z)
    if (a.planted && b.planted) expect(d).toBeLessThan(1e-9)
    expect(d, `foot ${f} jumps at ${rows[i].t.toFixed(2)} (${rows[i].state})`).toBeLessThan(0.42)
    expect(Math.hypot(b.x - rows[i].x, b.z - rows[i].z), `foot ${f} left behind at ${rows[i].t.toFixed(2)} (${rows[i].state})`).toBeLessThan(0.95)
  }
}

describe('state graphs', () => {
  it('reach every state, and nothing leaves a death', () => {
    for (const [g, d] of [[BODY, BODY_DEF], [ARMS, ARMS_DEF]] as const) {
      for (const s of d.states) expect(route(g, d.entry, s.name).length, s.name).toBeGreaterThan(0)
      for (const t of d.terminal!) for (const s of d.states) if (s.name !== t) expect(route(g, t, s.name)).toEqual([])
    }
  })
  it('ends a run in braking steps, never straight in a stand', () => {
    expect(route(BODY, 'move', 'idle')).toEqual(['move', 'brake', 'idle'])
    expect(route(BODY, 'sprint', 'idle')).toEqual(['sprint', 'move', 'brake', 'idle'])
  })
  it('brings the gun up before it fires after a sprint or a reload', () => {
    expect(route(ARMS, 'low', 'fire')).toEqual(['low', 'aim', 'fire'])
    expect(route(ARMS, 'reload', 'fire')).toEqual(['reload', 'aim', 'fire'])
    for (const s of POINTS) expect(ARMS.ids[s]).toBeDefined()
  })
  it('lets a death in at once from every state', () => {
    for (const s of BODY_DEF.states) {
      if (s.name.startsWith('die')) continue
      const f = new AnimFsm(BODY, BODY.ids[s.name])
      f.request(BODY.ids.die_back, 0); f.step(0, 0, false)
      expect(BODY.names[f.s]).toBe('die_back')
    }
  })
  it('names only clips the model holds', () => {
    for (const c of BODY.clips) expect(CLIPS as readonly string[]).toContain(c)
    for (const g of GAITS) expect(CLIPS as readonly string[]).toContain(g)
    for (const c of CLIPS) expect(CLIP_INFO[c].dur).toBeGreaterThan(0)
  })
})

describe('legs', () => {
  it('pick the clip from the real move, not from the facing', () => {
    const at = (k: Key) => { const m = new SoldierMotion(), p = { x: 0, z: 0, vx: 0, vz: 0 }; m.reset(0, 0, k.aim ?? 0); for (let i = 0; i < 60; i++) { walkStep(p, DT, k.x ?? 0, k.z ?? 0, k.aim ?? 0); m.update(DT, p.x, p.z, p.vx, p.vz, k.aim ?? 0) } return Object.fromEntries(GAITS.map((g, i) => [g, m.w[i]])) }
    expect(at({ z: 1 }).run_f).toBeGreaterThan(0.95)
    expect(at({ x: -1 }).run_r).toBeGreaterThan(0.95) // facing south, west is his right
    expect(at({ x: 1 }).run_l).toBeGreaterThan(0.95)
    expect(at({ z: -1 }).run_b).toBeGreaterThan(0.95)
    expect(at({ x: 1, aim: Math.PI / 2 }).run_f).toBeGreaterThan(0.95)
    const d = at({ x: 1, z: 1 })
    expect(d.run_f).toBeGreaterThan(0.3); expect(d.run_l).toBeGreaterThan(0.3)
  })
  it('stay sound in all eight directions at every heading', () => {
    for (let a = 0; a < 8; a++) for (let d = 0; d < 8; d++) {
      const aim = (a * Math.PI) / 4, go = (d * Math.PI) / 4
      sound(play(2.5, (t) => (t < 1.5 ? { x: Math.sin(go), z: Math.cos(go), aim } : { aim })))
    }
  })
  it('stop in about a second of shortening steps', () => {
    const r = play(3, (t) => (t < 1 ? { z: 1 } : {})), stop = r.filter((q) => q.t >= 1)
    sound(r)
    const still = stop.find((q) => q.speed === 0)!.t - 1
    expect(still).toBeGreaterThan(0.85); expect(still).toBeLessThan(1.15)
    expect(stop.slice(6, 30).every((q) => q.state === 'brake')).toBe(true)
    let steps = 0
    for (let i = 1; i < stop.length; i++) for (const f of [0, 1]) if (stop[i].feet[f].planted && !stop[i - 1].feet[f].planted) steps++
    expect(steps).toBeGreaterThanOrEqual(3)
    expect(stop[45].k).toBeLessThan(stop[6].k * 0.6)
    expect(stop[stop.length - 1].state).toBe('idle')
    expect(stop[stop.length - 1].feet.every((f) => f.planted)).toBe(true)
  })
  it('reverse a strafe by planting and leaning, without lagging', () => {
    const r = play(2.4, (t) => ({ x: Math.floor(t / 0.6) % 2 ? -1 : 1 }))
    sound(r)
    const turn = r.filter((q) => q.t >= 0.6 && q.t < 0.95)
    expect(turn.some((q) => q.state === 'reverse')).toBe(true)
    expect(Math.min(...turn.map((q) => q.leanX))).toBeLessThan(-0.12) // leans where he now goes
    expect(r.find((q) => q.t > 0.9)!.x).toBeLessThan(r.find((q) => q.t > 0.76)!.x + 1)
  })
  it('step round in place only past 60 degrees', () => {
    const small = play(1, (t) => ({ aim: t < 0.1 ? 0 : TURN_AT * 0.9 }))
    expect(small.every((q) => q.state === 'idle' && q.body === 0)).toBe(true)
    const big = play(2, (t) => ({ aim: t < 0.1 ? 0 : 2 }))
    sound(big)
    expect(big.some((q) => q.state === 'turn')).toBe(true)
    expect(Math.abs(wrap(big[big.length - 1].body - 2))).toBeLessThan(TURN_AT)
    expect(big[big.length - 1].feet.every((f) => f.planted)).toBe(true)
  })
  it('keep up with a cursor spin', () => {
    const r = play(3, (t) => ({ aim: wrap(t * 5) }))
    sound(r)
  })
  it('never stretch a planted leg far past its stride', () => {
    const r = play(1.5, () => ({ z: 1 }))
    for (const q of r) for (const f of q.feet) if (f.planted) expect(Math.hypot(f.x - q.x, f.z - q.z)).toBeLessThan(0.55 + OVERSTRETCH)
  })
})

describe('the game\'s own movement numbers', () => {
  it('are the numbers doc\'s: 1.4 m of coast, 0.17 s to stop on the other key, backwards at 75%', () => {
    const p = { x: 0, z: 0, vx: MOVE.top, vz: 0 }
    for (let i = 0; i < 120; i++) walkStep(p, DT, 0, 0, 0)
    expect(p.vx).toBe(0); expect(p.x).toBeGreaterThan(1.3); expect(p.x).toBeLessThan(1.5)
    const r = { x: 0, z: 0, vx: MOVE.top, vz: 0 }
    let t = 0
    while (r.vx > 0) { walkStep(r, DT, -1, 0, 0); t += DT }
    expect(t).toBeCloseTo(0.167, 1)
    const b = { x: 0, z: 0, vx: 0, vz: 0 }
    for (let i = 0; i < 60; i++) walkStep(b, DT, 0, -1, 0)
    expect(-b.vz).toBeCloseTo(MOVE.top * MOVE.back, 3)
    expect(cadence(6)).toBeGreaterThan(cadence(1))
  })
})

describe('a man who carries too much', () => {
  const run = (over: number, v: number, push = true) => { const m = new SoldierMotion(); m.reset(0, 0, 0); let steps = 0, was = 0, lean = 0, least = 9, z = 0; for (let i = 0; i < 240; i++) { z += v * DT; m.update(DT, 0, z, 0, v, 0, false, { over, pushX: 0, pushZ: push ? 1 : 0 }); if (m.phase < was) steps++; was = m.phase; if (i > 120) { lean = Math.max(lean, m.leanZ); least = Math.min(least, m.leanZ) } } return { m, steps, lean, least } }
  it('walks bent and slowly, more so the more he carries', () => {
    const free = run(0, 2), some = run(0.1, 2), much = run(0.3, 2)
    expect(some.lean).toBeGreaterThan(free.lean + 0.03); expect(much.lean).toBeGreaterThan(some.lean)
    expect(some.steps).toBeLessThan(free.steps); expect(much.m.drop).toBeGreaterThan(free.m.drop + 0.01)
  })
  it('stands stuck far over his limit: heaves the way he wants to go, sags back, and gets nowhere', () => {
    const q = run(0.6, 0); expect(q.m.state).toBe('strain'); expect(q.steps).toBe(0); expect(q.lean - q.least).toBeGreaterThan(0.1)
    expect(run(0.6, 0, false).m.state).toBe('idle') // and rests when nobody pushes
  })
  it('is himself again when he drops it', () => { const { m } = run(0.3, 2); for (let i = 0; i < 90; i++) m.update(DT, 0, 0, 0, 0, 0); expect(m.load).toBe(0); expect(Math.abs(m.leanZ)).toBeLessThan(0.02) })
})
describe('throwing and healing', () => {
  it('bring the gun back to the shoulder before it fires, and a hit ends either', () => {
    for (const s of ['throw', 'heal']) { expect(route(ARMS, s, 'fire'), s).toEqual([s, 'aim', 'fire']); expect(route(ARMS, s, 'hit').length, s).toBe(2) }
    expect(route(BODY, 'kneel', 'move')[0]).toBe('kneel'); expect(route(BODY, 'strain', 'sprint')).not.toEqual(['strain', 'sprint'])
  })
})
describe('a blow with the knife', () => {
  it('comes straight out of everything but a throw, and goes back to the gun on aim', () => {
    for (const s of ['aim', 'fire', 'low', 'reload', 'recharge', 'heal', 'hit']) expect(route(ARMS, s, 'knife'), s).toEqual([s, 'knife'])
    expect(route(ARMS, 'throw', 'knife')[1]).toBe('aim')
    for (const s of ['reload', 'recharge', 'low', 'heal', 'fire']) expect(route(ARMS, 'knife', s), s).toEqual(['knife', 'aim', s])
    expect(route(ARMS, 'knife', 'limp')).toEqual(['knife', 'limp'])
  })
  it('goes wide round him from his right, straight ahead at 0.40 s, and further on a miss than in a body', () => {
    expect(STAB_HIT).toBe(0.4)
    const at = (t: number, e: 'body' | 'miss' | 'stop' = 'body') => blowHand(t, e)[0] * 57.3
    expect(at(0.31)).toBeLessThan(-95); expect(Math.abs(at(STAB_HIT))).toBeLessThan(1); expect(at(0.53) - at(0.31)).toBeGreaterThan(120)
    expect(at(0.53, 'miss') - at(0.53)).toBeGreaterThan(18); expect(at(0.5, 'stop')).toBeLessThan(5)
    for (let t = 0.33; t < 0.53; t += 0.01) expect(at(t), `${t}`).toBeGreaterThanOrEqual(at(t - 0.01) - 1e-6) // never back on the way
    expect(blowChest(0.28, 'body') * 57.3).toBeLessThan(-48); expect(blowChest(STAB_HIT, 'body')).toBeGreaterThan(0.4)
  })
  it('begins and ends with his hand on the gun and the knife put away', () => {
    for (const t of [0, STAB_S]) { expect(blowGrip(t)).toBe(0); expect(Math.abs(blowChest(t, 'miss'))).toBeLessThan(1e-9) }
    expect(KNIFE_OUT).toBeGreaterThan(0); expect(KNIFE_IN).toBeLessThan(STAB_S); for (const t of [KNIFE_OUT, KNIFE_IN]) expect(blowHand(t, 'body')[1]).toBeLessThan(0.3) // at the sheath
  })
})
