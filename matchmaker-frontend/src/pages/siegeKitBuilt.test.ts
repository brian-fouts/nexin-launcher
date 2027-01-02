// What an engineer builds (docs/art/nexin-siege.md "Bases and things you build"): each stage and damage step is its own
// picture, paint comes last, a turret turns before it fires, a wreck goes, and nothing grows while it runs.
import * as THREE from 'three'
import { beforeAll, describe, expect, it } from 'vitest'
import { bare } from './siegeBareGlb.fixture'
import { BUILT_ACTIONS, BUILT_S, builtAt } from './siegeArtScript'
import { BUILTS, BUILT_KINDS, GUN_Y, PARTS, SiegeBuilts, WRECK_S, assembleBuilt, damageOf, stageOf, type BuiltArt, type BuiltKind, type BuiltView } from './siegeKitBuilt'

const DT = 1 / 60
let art: BuiltArt
beforeAll(async () => {
  art = assembleBuilt((await bare('public/models/siege/built.glb')).scene)
})
const view = (kind: BuiltKind, o: Partial<BuiltView> = {}): BuiltView => ({ kind, x: 0, y: 0, a: 0, enemy: false, ...o })
function make() {
  const puffs: number[][] = [], s = new SiegeBuilts(art, { puff: (...a) => { puffs.push(a as number[]) } }), run = (t: number) => { for (let i = 0; i < t / DT; i++) s.update(DT) }
  const names = Object.keys(art.parts), m = new THREE.Matrix4(), c = new THREE.Color(), p = new THREE.Vector3()
  /** the parts drawn now: name, place and colour */
  const parts = () => Array.from({ length: s.drawn }, (_, i) => { s.root.getMatrixAt(i, m); s.root.getColorAt(i, c); return { name: names[s.root.getGeometryIdAt(i)], m: m.clone(), team: Math.round(c.r), burnt: c.g, dull: c.b % 2, gone: Math.floor(c.b / 2) } })
  const box = () => { const b = new THREE.Box3(); for (const q of parts()) { const a = art.parts[q.name as keyof BuiltArt['parts']].getAttribute('position'); for (let i = 0; i < a.count; i++) b.expandByPoint(p.fromBufferAttribute(a as THREE.BufferAttribute, i).applyMatrix4(q.m)) } return b }
  return { s, run, parts, box, puffs }
}

describe('turrets and barricades', () => {
  it('are as big as the game says: a turret 1.3 to 1.4 m high, a sensor 1.6 to 1.75 m, a barricade 2 m wide and never over 1.1 m', () => {
    for (const k of BUILT_KINDS) {
      const { s, run, box } = make(); s.set('a', view(k, { a: Math.PI / 2 })); run(0.1); const b = box(), h = b.max.y, w = b.max.x - b.min.x
      expect(b.min.y, k).toBeGreaterThan(-0.03)
      if (k === 'barricade') { expect(h).toBeLessThan(1.1); expect(h).toBeGreaterThan(0.95); expect(w).toBeGreaterThan(1.9); expect(w).toBeLessThan(2.06) } else if (k === 'sensor') { expect(h).toBeGreaterThan(1.55); expect(h).toBeLessThan(1.78) } else { expect(h, k).toBeGreaterThan(1.2); expect(h, k).toBeLessThan(1.42) }
    }
  })
  it('change their outline at every stage, and show whose they are on the parts in place, a turret\'s roof last', () => {
    for (const k of BUILT_KINDS) {
      const seen = new Map<number, string>()
      for (const done of [0.2, 0.47, 0.72, 0.97, 1]) {
        const { s, run, parts, box } = make(); s.set('a', view(k, { done, enemy: true })); run(0.1)
        const own = (q: string) => parts().filter((p) => p.name.startsWith(q)).map((p) => p.team)
        if (k === 'barricade') expect(own('panel'), `${done}`).toEqual(done < 0.9 ? [0, 0, 0] : done < 1 ? [2, 2, 0] : [2, 2, 2])
        else { if (done > 0.22 || k === 'sensor') expect(own('flap'), `${k} ${done}`).toEqual([0, 2, 0, 2]); expect(own(k === 'gun' ? 'shield' : k === 'sensor' ? 'dish' : 'tubes').every((q) => q === (done < 1 ? 0 : 2)), `${k} ${done}`).toBe(true) }
        const st = stageOf(k, done), look = `${parts().map((p) => p.name).sort().join()} ${box().max.y.toFixed(1)}`
        if (st < 4 && !seen.has(st)) { expect([...seen.values()], `${k} ${done}`).not.toContain(look); seen.set(st, look) }
      }
      expect(seen.size).toBe(k === 'barricade' ? 3 : 4)
    }
  })
  it('never stand higher while being built than when finished, and never under the floor', () => {
    for (const k of BUILT_KINDS) for (let d = 0; d <= 1; d += 0.02) { const { s, run, box } = make(); s.set('a', view(k, { done: d })); run(0.02); const b = box(); expect(b.max.y, `${k} ${d}`).toBeLessThan(k === 'barricade' ? 1.15 : 1.75); expect(b.min.y, `${k} ${d}`).toBeGreaterThan(-0.08) }
  })
  it('show three steps of damage: clean, dented and scorched, a plate missing with smoke', () => {
    for (const k of BUILT_KINDS) {
      const looks = new Set<string>()
      for (const health of [1, 0.6, 0.2]) {
        const { s, run, parts, puffs } = make(); s.set('a', view(k, { health })); run(1); looks.add(parts().map((p) => p.name).sort().join())
        expect(puffs.length > 0).toBe(health < 0.33); expect(parts()[0].burnt > 0).toBe(health < 0.66)
      }
      expect(looks.size, k).toBe(3)
    }
    expect([1, 0.67, 0.65, 0.34, 0.32, 0].map(damageOf)).toEqual([0, 0, 1, 1, 2, 2])
  })
  it('turn to where they point within the half second they take to lock on, and fire from the muzzle that way', () => {
    for (const k of ['gun', 'rocket'] as const) for (let h = 0; h < 8; h++) {
      const { s, run, parts } = make(), a = (h * Math.PI) / 4; s.set('a', view(k)); run(0.1); s.set('a', view(k, { a })); run(0.45)
      const top = parts().find((p) => p.name === (k === 'gun' ? 'head' : 'rack'))!.m.elements
      expect(top[8] * Math.cos(a) + top[10] * Math.sin(a), `${k} ${h}`).toBeGreaterThan(0.995)
      const m = s.fired('a')!; expect(m.dx).toBeCloseTo(Math.cos(a)); expect(m.dz).toBeCloseTo(Math.sin(a)); expect(m.x * m.dx + m.z * m.dz).toBeGreaterThan(0.45); if (k === 'gun') expect(m.y).toBe(GUN_Y)
    }
  })
  it('turns a sensor\'s dish slowly all the while, a broken one hardly, and it never fires', () => {
    const turned = (health: number) => { const { s, run, parts } = make(); s.set('a', view('sensor', { health })); run(0.1); const at = () => { const e = parts().find((p) => p.name.startsWith('dish'))!.m.elements; return Math.atan2(e[8], e[10]) }; const a = at(); run(1); expect(s.fired('a')).toBeNull(); return Math.abs(Math.atan2(Math.sin(at() - a), Math.cos(at() - a))) }
    expect(turned(1)).toBeGreaterThan(0.7); expect(turned(1)).toBeLessThan(1.1); expect(turned(0.2)).toBeLessThan(0.45)
  })
  it('empties one tube a rocket and loads it again', () => {
    const { s, run, parts } = make(), noses = () => parts().filter((p) => p.name === 'nose').length
    s.set('a', view('rocket')); run(0.1); expect(noses()).toBe(4); s.fired('a'); run(0.1); expect(noses()).toBe(3); run(2.3); expect(noses()).toBe(4)
  })
  it('leave a dark wreck for six seconds, and the same name can be built again meanwhile', () => {
    for (const k of BUILT_KINDS) {
      const { s, run, parts, box } = make(); s.set('a', view(k)); run(0.1); const was = box().max.y
      expect(s.wreck('a')).toMatchObject({ x: 0, z: 0 }); run(1); expect(parts().every((p) => p.dull > 0.9)).toBe(true); expect(box().max.y, k).toBeLessThan(was * 0.95); expect(box().min.y, k).toBeGreaterThan(-0.25)
      const n = s.drawn; s.set('a', view(k, { x: 5, done: 0.1 })); run(1); expect(s.drawn).toBeGreaterThan(n)
      s.gone('a'); run(WRECK_S - 2 + 0.3); expect(parts().some((p) => p.gone > 0)).toBe(true); run(0.6); expect(s.drawn).toBe(0)
    }
  })
  it('draw nothing out of view, and never more than their pool', () => {
    const { s, run } = make(); s.view(0, 0, 10, 7); s.set('far', view('gun', { x: 40 })); run(0.1); expect(s.drawn).toBe(0); expect(s.fired('far')).toBeNull()
    for (let i = 0; i < BUILTS + 9; i++) s.set(`t${i}`, view('gun', { x: i % 9, y: i % 5 })); run(0.1); expect(s.drawn).toBeLessThanOrEqual(PARTS); expect(s.drawn).toBeGreaterThan(PARTS - 15)
  })
  it('stay small: a finished turret under 1,800 triangles, a barricade under 700', () => {
    for (const k of BUILT_KINDS) { const { s, run, parts } = make(); s.set('a', view(k)); run(0.1); expect(parts().reduce((n, p) => n + art.parts[p.name as keyof BuiltArt['parts']].index!.count / 3, 0), k).toBeLessThan(k === 'barricade' ? 700 : 1800) }
  })
  it('play through every step in the Menagerie', () => {
    for (const a of BUILT_ACTIONS) { const end = builtAt(a, BUILT_S[a]); expect(end).toMatchObject({ done: 1, health: 1, work: false, dead: false }) }
    expect(builtAt('destroy', 1).dead).toBe(true); expect(builtAt('damage', 4).health).toBeLessThan(0.33); expect(builtAt('build', 1).work).toBe(true)
  })
})
