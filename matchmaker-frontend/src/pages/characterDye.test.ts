import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { DYE_RECTS, dyeMaterials, inDyeRect } from './characterDye'

const mesh = (name: string) => new THREE.Mesh(new THREE.BufferGeometry(), Object.assign(new THREE.MeshStandardMaterial(), { name }))

// Of Fire and Fang 4a: the hero's sash and hat band take the player colour (the atlas's wool strip, bottom left)
describe('character dye (the hero sash in the player colour)', () => {
  it('dyes only the wool strip of the hero atlas', () => {
    const r = DYE_RECTS['fang-hero']
    expect(inDyeRect(r, 0.1, 0.95)).toBe(true) // the wool strip
    expect(inDyeRect(r, 0.5, 0.95)).toBe(false) // the axe's wood
    expect(inDyeRect(r, 0.1, 0.5)).toBe(false) // the coat
  })
  it('clones the dyed material per actor and recolours it in place; other materials are untouched', () => {
    const root = new THREE.Group(), hero = mesh('fang-hero'), other = mesh('vampire_body')
    root.add(hero, other)
    const shared = hero.material as THREE.Material
    const done = new Map<THREE.Material, THREE.Material>()
    const [clone] = dyeMaterials(root, '#d23c3c', done)
    expect(hero.material).toBe(clone)
    expect(clone).not.toBe(shared) // the cached GLB's material stays undyed
    expect(other.material).not.toBe(clone)
    expect((other.material as THREE.Material).name).toBe('vampire_body')
    const u = clone.userData.uDye as { value: THREE.Color }
    expect(u.value.getHexString()).toBe(new THREE.Color('#d23c3c').getHexString())
    expect(dyeMaterials(root, '#3c64d2', done)).toEqual([clone]) // no second clone
    expect(u.value.getHexString()).toBe(new THREE.Color('#3c64d2').getHexString())
  })
  it('patches the map step of the shader with the rect and the dye uniform', () => {
    const root = new THREE.Group(), hero = mesh('fang-hero')
    root.add(hero)
    const [m] = dyeMaterials(root, '#ffffff')
    const sh = { uniforms: {} as Record<string, unknown>, vertexShader: '', fragmentShader: '#include <common>\n#include <map_fragment>' }
    m.onBeforeCompile(sh as unknown as THREE.WebGLProgramParametersWithUniforms, undefined as unknown as THREE.WebGLRenderer)
    expect(sh.uniforms.uDye).toBe(m.userData.uDye)
    const r = DYE_RECTS['fang-hero']
    expect((sh.uniforms.uDyeRect as { value: THREE.Vector3 }).value.toArray()).toEqual([r.u0, r.u1, r.v0])
    expect(sh.fragmentShader).toContain('uniform vec3 uDye; uniform vec3 uDyeRect;')
    expect(sh.fragmentShader).toContain('vMapUv.x >= uDyeRect.x && vMapUv.x < uDyeRect.y && vMapUv.y >= uDyeRect.z')
  })
})
