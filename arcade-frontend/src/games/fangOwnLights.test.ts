import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { OWN_LIGHT_S, OwnLights } from './fangOwnLights'

const light = (r: number) => ({ color: new THREE.Color(r, r, r), position: new THREE.Vector3(r, 0, 0), distance: 10, decay: 2 })
const setup = (shared: ReturnType<typeof light>[]) => {
  const m = new THREE.ShaderMaterial({ uniforms: { pointLights: { value: shared } } }), mesh = new THREE.Mesh(new THREE.BufferGeometry(), m)
  const own = new OwnLights(mesh, m), draw = () => { (mesh.onBeforeRender as () => void)(); return m.uniforms.pointLights.value as ReturnType<typeof light>[] }
  return { m, own, draw }
}

describe('an animal in a torch shadow gets its own copy of the point lights (LS-R13)', () => {
  it('only the cut light goes dark, only for this animal, and eases over 0.15 s', () => {
    const shared = [light(4), light(2)], a = setup(shared), b = setup(shared)
    a.own.step((i) => i === 0, 0, 0, 2, 0); b.own.step(() => false, 0, 0, 2, 0) // first sight: at once
    expect(a.draw().map((l) => l.color.r)).toEqual([0, 2]); expect(b.draw().map((l) => l.color.r)).toEqual([4, 2])
    expect(shared.map((l) => l.color.r)).toEqual([4, 2]) // the others' lights stay
    a.own.step(() => false, 0, 0, 2, OWN_LIGHT_S / 2); expect(a.draw()[0].color.r).toBeCloseTo(2)
    a.own.step(() => false, 0, 0, 2, OWN_LIGHT_S); expect(a.draw()[0].color.r).toBeCloseTo(4)
  })
  it('follows the lights every frame, also after three.js puts its own list back, and is always uploaded', () => {
    const shared = [light(4)], a = setup(shared); a.own.step(() => true, 0, 0, 1, 0); a.draw()
    shared[0].position = new THREE.Vector3(7, 0, 0); expect(a.draw()[0].position.x).toBe(7)
    const again = [light(3)]; a.m.uniforms.pointLights.value = again; expect(a.draw()[0].color.r).toBe(0); expect(a.draw()).not.toBe(again)
    const u = a.m.uniforms.pointLights as { needsUpdate?: boolean }; u.needsUpdate = false; expect(u.needsUpdate).toBe(true)
  })
  it('a shader without point lights is left alone', () => {
    const m = new THREE.ShaderMaterial(), mesh = new THREE.Mesh(new THREE.BufferGeometry(), m), was = mesh.onBeforeRender
    new OwnLights(mesh, m); expect(mesh.onBeforeRender).toBe(was)
  })
})
