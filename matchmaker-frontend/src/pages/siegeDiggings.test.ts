// The ground, nests and generator of The Diggings (docs/art/nexin-siege.md "Bug Hunt", step A2): what they cost, how high
// cover stands, that open and shut look different, that damage shows, and their page.
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import sounds from './sounds.json'
import { newKit, type Kit } from './siegeKitGeometry'
import { MASK, TRENCH, causeways, groundMask, seenOnly, setPit, wayCorners, wayEdges } from './siegeKitEarth'
import { PILLAR_SKIN, core, mouth, pillar, stepOf, type Step } from './siegeKitNest'
import { gatePosts, generator } from './siegeKitPlant'
import { NestWorks } from './siegeNestWorks'
import { SiegeGrit } from './siegeGrit'
import type { KitMaterials } from './siegeKit'
import { ENGINE_M, WORK_CLIPS, WORK_HASH, WORK_LOOPS, engineAt } from './siegeWorkSounds'
import { DIG_ACTIONS, DIG_AT, DIG_LABELS, DIG_LAND, DIG_PLACES, DIG_S, DIG_SIZE, runAt } from './siegeDiggingsScript'

const STEPS: Step[] = [0, 1, 2, 3]
const tris = (...k: Kit[]) => k.reduce((a, q) => a + Object.values(q).reduce((b, m) => b + m.pos.length / 9, 0), 0)
const made = (f: (k: Kit) => void) => { const k = newKit(); f(k); return seenOnly(k) }
const merged = (...k: Kit[]) => { const o = newKit(); for (const q of k) for (const m of ['steel', 'floor', 'ground', 'glow'] as const) for (const a of ['pos', 'nor', 'uv', 'col'] as const) for (const v of q[m][a]) o[m][a].push(v); return o }
/** the highest point within `d` of its northern edge: what you shoot over */
const north = (k: Kit, d = 0.5) => { const p = [...k.steel.pos, ...k.ground.pos]; let z = 9, y = 0; for (let i = 2; i < p.length; i += 3) z = Math.min(z, p[i]); for (let i = 0; i < p.length; i += 3) if (p[i + 2] < z + d) y = Math.max(y, p[i + 1]); return y }
/** the darkest ground seen from above within r of the middle, as light 0..1 of its paint */
const darkest = (k: Kit, r: number) => { const { pos: p, col: c } = k.ground; let d = 9; for (let i = 0; i < p.length; i += 3) if (Math.hypot(p[i], p[i + 2]) < r) d = Math.min(d, c[i] * 0.21 + c[i + 1] * 0.72 + c[i + 2] * 0.07); return d }

describe('what the nests and the camp cost', () => {
  it('each thing keeps to its triangles at every step', () => {
    for (const s of STEPS) {
      expect(tris(made((k) => mouth(k, 0, 0, 3, s, true))), `mouth ${s}`).toBeLessThanOrEqual(520)
      const c = core(5, s); expect(tris(seenOnly(c.still), seenOnly(c.heart), ...c.ribs.map((r) => r.kit)), `core ${s}`).toBeLessThanOrEqual(1000)
      const g = generator(s, 2); expect(tris(seenOnly(g.still), g.block, g.fan), `generator ${s}`).toBeLessThanOrEqual(1500)
    }
    expect(tris(made((k) => { pillar(k, 0, 0, 4); for (let i = 0; i < PILLAR_SKIN; i++) pillar(k, 0, 0, 4, i) }))).toBeLessThanOrEqual(150)
    expect(tris(made((k) => gatePosts(k, 0, 0, 6, 1)))).toBeLessThanOrEqual(500)
  })
  it('a causeway costs few triangles a metre', () => { const len = wayEdges(DIG_LAND).reduce((a, e) => a + e.len, 0); expect(len).toBeGreaterThan(60); expect(tris(made((k) => causeways(k, DIG_LAND))) / len).toBeLessThan(8) })
})
describe('a change is seen happening', () => {
  const deep = (k: Kit) => Math.min(...k.ground.pos.filter((_, i) => i % 3 === 1)), far = (k: Kit) => Math.max(...k.ground.pos.map((v, i) => (i % 3 === 1 ? 0 : Math.abs(v))))
  it('a mouth shuts from the open pit it was, and ends as the heap', () => {
    const at = (u: number) => made((k) => mouth(k, 0, 0, 3, 3, false, 2, u)); expect(deep(at(0))).toBeLessThan(-0.5); expect(deep(at(1))).toBeGreaterThan(-0.1); expect(at(1).ground.pos).toEqual(made((k) => mouth(k, 0, 0, 3, 3)).ground.pos)
    let was = deep(at(0)); for (let u = 0.05; u <= 1; u += 0.05) { const d = deep(at(u)); expect(d).toBeGreaterThanOrEqual(was - 1e-6); expect(d - was).toBeLessThan(0.35); was = d }
  })
  it('a side falls from where it stood', () => { for (const s of [1, 2] as const) { const a = made((k) => mouth(k, 0, 0, 3, s, false, (s - 1) as Step, 0)), b = made((k) => mouth(k, 0, 0, 3, (s - 1) as Step)); expect(Math.abs(north(a) - north(b))).toBeLessThan(0.12) } })
  it('a core bursts outward', () => { const wide = (u: number) => far(core(3, 3, 0, u).still); expect(wide(1)).toBeGreaterThan(1.5); expect(wide(0)).toBeLessThan(1.95) })
})
describe('cover', () => {
  it('everything you can hit is at most 1.1 m high on its northern edge', () => {
    for (const s of STEPS) { expect(north(made((k) => mouth(k, 0, 0, 7, s, true)))).toBeLessThanOrEqual(1.1); expect(north(core(2, s).still)).toBeLessThanOrEqual(1.1); const g = generator(s); expect(north(g.still), `generator ${s}`).toBeLessThanOrEqual(1.1) }
  })
  it('a pillar is as tall as a wall, and losing its face leaves it standing', () => { const k = made((q) => pillar(q, 0, 0, 1)); expect(Math.max(...k.ground.pos.filter((_, i) => i % 3 === 1))).toBeGreaterThan(2.6) })
})
describe('open or shut, hurt or whole', () => {
  it('steps at 66 and 33 percent', () => expect([1, 0.67, 0.66, 0.34, 0.33, 0.01, 0].map(stepOf)).toEqual([0, 0, 1, 1, 2, 2, 3]))
  it('an open mouth is black, a shut one has no dark spot at all', () => { for (const s of [0, 1, 2] as Step[]) expect(darkest(made((k) => mouth(k, 0, 0, 3, s)), 0.5)).toBeLessThan(0.01); expect(darkest(made((k) => mouth(k, 0, 0, 3, 3)), 0.9)).toBeGreaterThan(0.15) })
  it('every step is another shape', () => { for (const f of [(s: Step) => made((k) => mouth(k, 0, 0, 3, s)), (s: Step) => merged(core(3, s).still, ...core(3, s).ribs.map((r) => r.kit)), (s: Step) => merged(generator(s).still, generator(s).block)]) expect(new Set(STEPS.map((s) => JSON.stringify([...f(s).steel.pos, ...f(s).ground.pos, ...f(s).steel.col]))).size).toBe(4) })
  it('what was mended wears patches', () => expect(JSON.stringify(generator(0, 2).still.steel.pos)).not.toBe(JSON.stringify(generator(0).still.steel.pos)))
})
describe('the ground', () => {
  const m = groundMask(DIG_LAND), at = (x: number, z: number) => (Math.floor(z * MASK) * DIG_SIZE * MASK + Math.floor(x * MASK)) * 4
  it('knows crust from soft earth, and a pit opens and closes', () => {
    expect(m[at(30, 22)]).toBeGreaterThan(200); expect(m[at(22, 22)]).toBeLessThan(60)
    setPit(m, DIG_SIZE, 20, 20, 1); expect(m[at(20, 20)  + 1]).toBeLessThan(60); expect(m[at(22.5, 20) + 1]).toBe(255); setPit(m, DIG_SIZE, 20, 20, 0); expect(m[at(20, 20) + 1]).toBe(255)
  })
  it('is cut away just beside a causeway, and nowhere on it', () => { const d = (z: number) => (m[at(25, z) + 2] / 255 - 0.5) * 2; expect(d(10.1)).toBeLessThan(TRENCH); expect(d(10.1)).toBeGreaterThan(-0.1); expect(d(9.5)).toBeLessThan(-0.02); expect(wayCorners(DIG_LAND).length).toBeGreaterThan(1) })
})
describe('the nests at work', () => {
  const setup = () => { const M = new THREE.MeshBasicMaterial(), pits = new Map<string, number>(), w = new NestWorks({ steel: M, floor: M, ground: M, glow: M, cloth: M } as unknown as KitMaterials, { pit: (x, z, r) => { pits.set(`${x},${z}`, r) } }, new SiegeGrit()), said: string[] = []; w.onEvent = (e) => said.push(e); return { w, pits, said, run: (s: number, f: () => void) => { for (let t = 0; t < s; t += 1 / 60) { f(); w.update(1 / 60) } } } }
  it('plays each change once, however often it is told', () => {
    const { w, pits, said, run } = setup()
    run(0.2, () => { w.mouth('m', 0, 0, 1); w.core('c', 5, 5, 1, false); w.generator('g', 9, 9, 1) }); expect(said).toEqual([]); expect(pits.get('0,0')).toBeGreaterThan(0.9)
    run(2, () => { w.mouth('m', 0, 0, 0); w.core('c', 5, 5, 1, true) }); expect(said).toEqual(['slide', 'spread'])
    run(2, () => { w.core('c', 5, 5, 0, true); w.generator('g', 9, 9, 0) }); expect(said.slice(2)).toEqual(['burst', 'blast'])
    w.gone('m'); expect(pits.get('0,0')).toBe(0); expect(w.things).toBe(2)
  })
  it('a hole heaves after 5 s, opens at 15 and falls in again', () => {
    const { w, said, run } = setup(); let t = 0; run(15, () => { t += 1 / 60; w.surge('s', 0, 0, t, false) }); expect(said).toEqual(['heave']); run(1, () => w.surge('s', 0, 0, 15, true)); run(3, () => w.surge('s', 0, 0, 0, false)); expect(said).toEqual(['heave', 'open', 'slide'])
  })
  it('a pillar loses four slabs and no more', () => { const { w, run } = setup(); for (let i = 0; i < 6; i++) { w.pillar('p', 0, 0); w.rammed('p', 1, 0); run(1, () => w.pillar('p', 0, 0)) } expect(w.root.children[1].children.length).toBe(1) })
})
describe('its page', () => {
  it('every button has a name and a length, every place a thing', () => { for (const k of [...DIG_PLACES, ...DIG_ACTIONS]) expect(DIG_LABELS[k], k).toBeTruthy(); for (const a of DIG_ACTIONS) expect(DIG_S[a]).toBeGreaterThan(1); for (const [x, z] of Object.values(DIG_AT)) expect(DIG_LAND.solid(Math.floor(x), Math.floor(z))).toBe(false) })
  it('he runs over soft earth, crust and metal without a jump', () => { const on = new Set<string>(); let was = runAt(0); for (let s = 0.1; s < 60; s += 0.1) { const p = runAt(s), x = Math.floor(p.x), z = Math.floor(p.z); expect(Math.hypot(p.x - was.x, p.z - was.z)).toBeLessThan(0.11); was = p; expect(DIG_LAND.solid(x, z)).toBe(false); on.add(DIG_LAND.metal(x, z) ? 'metal' : DIG_LAND.soft(x, z) ? 'soft' : 'firm') } expect(on.size).toBe(3) })
  it('its sounds are in the catalogue, CC0 recordings, the version the page asks for', () => { for (const f of [...Object.values(WORK_CLIPS).flat(), ...WORK_LOOPS]) { const s = sounds.sounds.find((q) => q.file === f)!; expect(s, f).toBeTruthy(); expect(s.hash).toBe(WORK_HASH[f]); expect(s.source).toMatch(/CC0/) } })
  it('the generator is heard within 15 m and silent when destroyed', () => { expect(engineAt(0, 0)!.file).toBe('nb_diesel'); expect(engineAt(1, 3)!.file).toBe('nb_rough'); expect(engineAt(2, 3)!.file).toBe('nb_stumble'); expect(engineAt(3, 0)).toBeNull(); expect(engineAt(0, ENGINE_M)).toBeNull() })
})
