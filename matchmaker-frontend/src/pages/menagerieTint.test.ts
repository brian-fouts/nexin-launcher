import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { ALL, FROST_GIANT_TINT } from './menagerieLogic'
import { tintMaterials } from './menagerieCharacter'

describe('frost giant tint (plan 2026-12-08 step 12)', () => {
  it('is the brief\'s slight blue-white #E4EEFF on the frost giant only', () => {
    expect(FROST_GIANT_TINT).toBe('#E4EEFF')
    expect(ALL.find((c) => c.id === 'frost-giant')?.tint).toBe(FROST_GIANT_TINT)
    expect(ALL.filter((c) => c.tint).map((c) => c.id)).toEqual(['frost-giant'])
  })

  it('stays subtle: blue over red at most ~12% on a neutral grey (sRGB, as it reads on screen)', () => {
    const n = parseInt(FROST_GIANT_TINT.slice(1), 16)
    const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255]
    expect(b).toBe(255)
    expect(b / r).toBeLessThanOrEqual(1.12)
    expect(g).toBeGreaterThan(r)
  })

  it('multiplies cloned materials, leaving the shared (cached) material and others untouched', () => {
    const shared = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 })
    const a = new THREE.Mesh(new THREE.BoxGeometry(), shared)
    const b = new THREE.Mesh(new THREE.BoxGeometry(), shared)
    const giant = new THREE.Group().add(a, b)
    const other = new THREE.Mesh(new THREE.BoxGeometry(), shared)
    const clones = tintMaterials(giant, FROST_GIANT_TINT)
    const t = a.material as THREE.MeshStandardMaterial
    expect(t).not.toBe(shared)
    expect(b.material).toBe(t) // one clone per source material
    expect(clones).toEqual([t])
    expect(t.color.getHexString()).toBe(new THREE.Color(FROST_GIANT_TINT).getHexString())
    expect(t.roughness).toBe(0.7)
    expect(shared.color.getHex()).toBe(0xffffff)
    expect(other.material).toBe(shared)
  })
})
