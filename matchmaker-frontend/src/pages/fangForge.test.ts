// Of Fire and Fang villager skills brief 1 to 7 and 9: the forge's size, looks and cost, and that nothing about the work in
// it can show (VS-R8): the model takes tier, state and facing only, and has no moving part, light or flame.
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { FANG_BOXES, FANG_STATES, FLAME_AT, FORGE_STAND, SERVER_KINDS, SHADOW_MODE, buildingModel, modelBounds, partsTris, type FangState, type PartKey } from './fangBuildings'

const STANDING: FangState[] = ['built', 'battered', 'damaged']
const points = (st: FangState, only?: PartKey) => (Object.entries(buildingModel('forge', 'wood', st).parts) as [PartKey, THREE.BufferGeometry][]).filter(([k]) => !only || k === only).flatMap(([, g]) => {
  const a = g.getAttribute('position'); return Array.from({ length: a.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(a, i)) })
const near = (p: THREE.Vector3) => Math.hypot(p.x - FORGE_STAND.anvil[0], p.z - FORGE_STAND.anvil[2]) < 0.5
const key = (p: THREE.Vector3) => p.toArray().map((v) => v.toFixed(4)).join()

describe('the forge', () => {
  it('stays within 2.05 m of its centre and 2.8 m of the ground, and casts its 3.5 x 3.5 x 2.5 box', () => {
    expect(FANG_BOXES.forge).toEqual({ w: 3.5, d: 3.5, h: 2.5 }); expect(SHADOW_MODE.forge).toBe('proxy')
    for (const st of FANG_STATES) {
      const b = modelBounds(buildingModel('forge', 'wood', st))
      for (const v of [-b.min.x, b.max.x, -b.min.z, b.max.z]) expect(v, st).toBeLessThanOrEqual(2.05)
      expect(b.max.y, st).toBeLessThanOrEqual(st === 'rubble' ? 0.6 : 2.8 + 1e-3)
    }
  })
  it('costs at most 2,500 triangles standing and 1,500 as a site or rubble, in the kit\'s own materials', () => {
    const n = Object.fromEntries(FANG_STATES.map((st) => [st, buildingModel('forge', 'wood', st).tris]))
    console.log('forge triangles', JSON.stringify(n))
    for (const st of FANG_STATES) {
      const m = buildingModel('forge', 'wood', st)
      expect(n[st]).toBeLessThanOrEqual(STANDING.includes(st) ? 2500 : 1500); expect(partsTris(m.parts)).toBe(m.tris)
      for (const k of Object.keys(m.parts)) expect(['stone', 'bark', 'plank', 'roof', 'iron', 'pitch']).toContain(k)
    }
  })
  it('has nothing that could show the work: no light, flame or moving part, one look for either tier, the same every time it is made', () => {
    expect(FLAME_AT.forge).toBeUndefined()
    for (const st of FANG_STATES) {
      const a = buildingModel('forge', 'wood', st), b = buildingModel('forge', 'stone', st, true)
      expect(a.moving).toEqual([]); expect(b.tris).toBe(a.tris)
      for (const [k, g] of Object.entries(a.parts)) expect(Array.from(b.parts[k as PartKey]!.getAttribute('position').array)).toEqual(Array.from(g!.getAttribute('position').array))
    }
  })
  it('the anvil stands in the same place in every standing look, its face 0.70 up, clear of where the smith stands', () => {
    const iron = (st: FangState) => points(st, 'iron').filter((p) => near(p) && p.y > 0.38).map(key).sort()
    expect(iron('built').length).toBeGreaterThan(50)
    for (const st of STANDING) {
      expect(iron(st)).toEqual(iron('built'))
      const [x, y, z] = FORGE_STAND.anvil, face = points(st, 'iron').filter((p) => Math.hypot(p.x - x, p.z - z) < 0.21 && Math.abs(p.y - y) < 0.0005); expect(face.length).toBeGreaterThanOrEqual(4)
      for (const p of points(st)) if (p.y < 0.6) expect(Math.hypot(p.x - FORGE_STAND.x, p.z - FORGE_STAND.z), `${st} ${key(p)}`).toBeGreaterThan(0.45)
    }
    const turned = new THREE.Vector3(0, 0, 0.67).applyAxisAngle(new THREE.Vector3(0, 1, 0), FORGE_STAND.yaw) // where the clip's hammer lands
    expect(FORGE_STAND.x + turned.x).toBeCloseTo(FORGE_STAND.anvil[0], 1); expect(FORGE_STAND.z + turned.z).toBeCloseTo(FORGE_STAND.anvil[2], 1)
  })
  it('the smith stands left of the anvil and the right wall stops short of it, so his body and the wall leave the blow in view', () => {
    expect(FORGE_STAND.x).toBeLessThan(FORGE_STAND.anvil[0]); expect(FORGE_STAND.z).toBeGreaterThan(FORGE_STAND.anvil[2])
    for (const st of ['site2', ...STANDING] as FangState[]) for (const [side, end] of [[1, 1.2], [-1, 1.6]]) {
      const wall = points(st, 'stone').filter((p) => p.x * side > 1.4), z = (up: (y: number) => boolean) => Math.max(...wall.filter((p) => up(p.y)).map((p) => p.z))
      expect(Math.abs(z((y) => y > 0.3) - end), `${st} ${side}`).toBeLessThan(0.07); expect(z((y) => y < 0.3), `${st} ${side} plinth`).toBeCloseTo(1.61, 2)
    }
  })
  it('the wrecked chimney is broken off at about 1.8 m; the coals are red, and black in a wreck', () => {
    const top = (st: FangState) => Math.max(...points(st, 'stone').map((p) => p.y))
    expect(top('built')).toBeGreaterThan(2.7); expect(top('damaged')).toBeLessThan(2.05); expect(top('damaged')).toBeGreaterThan(1.75)
    const red = (st: FangState) => { const c = buildingModel('forge', 'wood', st).parts.pitch!.getAttribute('color'); return Array.from({ length: c.count }, (_, i) => c.getX(i) / c.getY(i)).filter((r) => r > 3).length }
    expect(red('built')).toBeGreaterThan(0); expect(red('battered')).toBe(red('built')); expect(red('damaged')).toBe(0)
  })
  it('is the last of the game\'s buildings, as in the server\'s list (VS-R14)', () => expect(SERVER_KINDS[SERVER_KINDS.length - 1]).toBe('forge'))
})
