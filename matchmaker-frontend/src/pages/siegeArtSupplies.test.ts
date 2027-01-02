import { describe, expect, it } from 'vitest'
// @ts-ignore: a Node builtin (vitest runs in Node)
import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { GRAB_S, SUPPLIES, SUPPLY_KINDS, SiegeSupplies, assembleSupplies } from './siegeArtSupplies'

const art = () => { const g = new THREE.Group(); for (const k of SUPPLY_KINDS) { const m = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()); m.name = `supply-${k}`; g.add(m) } return assembleSupplies(g) }
const at = (s: SiegeSupplies, i = 0) => { const m = new THREE.Matrix4(); s.root.getMatrixAt(i, m); return new THREE.Vector3().setFromMatrixPosition(m) }
describe('what lies in buildings', () => {
  it('the real models: four kinds, 300 triangles at most, standing on the floor', () => {
    const b = readFileSync('public/models/siege/supplies.glb'), j = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString()); expect(b.length).toBeLessThan(150_000)
    for (const k of SUPPLY_KINDS) {
      const n = j.nodes.find((q: { name: string }) => q.name === `supply-${k}`), p = j.meshes[n.mesh].primitives[0], box = j.accessors[p.attributes.POSITION]
      expect(j.accessors[p.indices].count / 3).toBeLessThanOrEqual(300); expect(box.min[1]).toBeCloseTo(0, 2); expect(box.max[1]).toBeLessThan(0.6); expect(box.max[0] - box.min[0]).toBeLessThan(0.8)
    }
  })
  it('is there at once, goes up into the hands of who takes it, and its place is used again', () => {
    const s = new SiegeSupplies(art()); expect(s.root.visible).toBe(false); s.set('a', { kind: 'frag', x: 3, y: 4 }); expect(s.root.visible).toBe(true); expect(at(s).toArray()).toEqual([3, 0, 4])
    s.take('a', 4, 4); s.update(GRAB_S / 2); const p = at(s); expect(p.y).toBeGreaterThan(0.3); expect(p.x).toBeGreaterThan(3.2)
    s.set('a', { kind: 'frag', x: 3, y: 4 }); s.gone('a'); expect(s.count).toBe(1); s.update(GRAB_S); expect(s.count).toBe(0); expect(s.root.visible).toBe(false)
    for (let k = 0; k < 3; k++) { for (let i = 0; i < SUPPLIES + 5; i++) s.set(`${i}`, { kind: SUPPLY_KINDS[i % 4], x: i, y: 0 }); expect(s.count).toBe(SUPPLIES); s.clear(); expect(s.count).toBe(0) }
    s.dispose()
  })
})
