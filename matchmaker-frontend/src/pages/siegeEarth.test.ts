import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import type { KitMaterials } from './siegeKit'
import { bends } from './siegeKitShimmer'
import { SiegeEarth } from './siegeEarth'

const ground = (shimmers: boolean): string => {
  const mats = { ground: new THREE.MeshStandardMaterial(), floor: new THREE.MeshStandardMaterial() } as unknown as KitMaterials, t = new THREE.Texture()
  if (shimmers) bends(mats.ground)
  const e = new SiegeEarth({ size: 4, metal: () => false, soft: () => true, way: () => false, solid: () => false } as never, mats, { soft: t, softN: t, firm: t, firmN: t })
  const s = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader }
  e.kit.ground.onBeforeCompile(s as never, null as never); return s.fragmentShader
}
describe('a shimmer on the ground of The Diggings', () => {
  it('bends the earth, and never the edge of the crust', () => {
    const f = ground(true), edge = f.slice(f.indexOf('float eCrust'), f.indexOf('float eOn'))
    expect(f).toContain('shimPx.x'); expect(edge).toContain('uFirmN'); expect(edge).not.toMatch(/shimPx|eB\b/)
  })
  it('changes no place by more than about 40 of 255', () => {
    const caps = [...ground(true).matchAll(/clamp\(sqrt\(eBC\) - eS0, -mix\((\.\d+), (\.\d+), eCrust\)/g)][0].slice(1).map(Number)
    for (const c of caps) { expect(c).toBeGreaterThan(0.11); expect(c).toBeLessThanOrEqual(40 / 255) }
  })
  it('is left out where nothing shimmers', () => expect(ground(false)).not.toContain('shimPx'))
})
