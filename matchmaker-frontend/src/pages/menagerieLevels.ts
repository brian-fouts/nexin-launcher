// Castle Squabble's unit levels in the Menagerie (docs/art/castle-levels.md "Where it is reviewed"): a unit at L1, L4,
// L7 and L10 side by side, walking together, each wearing its tier's armour (src/castle/castleUnitTier.ts, the game's
// own mask rules and colours, on the game version of the model).
import * as THREE from 'three'
import { ARMOUR, TIER_FRAG, TIER_FRAG_DECL, armourMask, tierUniforms, unitTier } from '../castle/castleUnitTier'
import type { Creature } from './menagerieLogic'

/** The levels shown side by side. */
export const SIDE_LEVELS = [1, 4, 7, 10] as const

/** Does this creature have Castle Squabble levels (an armour rule, or the Catapult Wagon)? */
export const hasLevels = (c: Creature) => c.vehicle === 'wagon' || (!!c.model && !!ARMOUR[c.model])

/** Where the i-th of the row walks: in file behind the first (heading h; forward is (sin h, cos h)), `gap` apart, so a
 *  side view shows all four next to each other. */
export function sideOffset(i: number, heading: number, gap: number): [number, number] {
  return [-Math.sin(heading) * gap * i, -Math.cos(heading) * gap * i]
}

/** Dresses a loaded character `object` (model file `model`) in level `lvl`'s tier: its meshes get the armour mask and
 *  their own copies of the materials with the tier tint (the cached GLB's stay as they are). */
export function dressLevel(object: THREE.Object3D, model: string, lvl: number) {
  object.updateMatrixWorld(true)
  const meshes: THREE.Mesh[] = []
  object.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.visible) meshes.push(m) })
  const mask = armourMask(model, meshes)
  const tier = unitTier(lvl)
  let o = 0
  for (const m of meshes) {
    const n = m.geometry.attributes.position.count
    m.geometry = m.geometry.clone()
    m.geometry.setAttribute('aArmor', new THREE.BufferAttribute(mask.slice(o, o + n), 1))
    o += n
    const tint = (src: THREE.Material) => {
      const mat = src.clone()
      mat.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, tierUniforms(model), { uTier: { value: tier } })
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aArmor; uniform float uTier; varying float vArmor; varying float vTier;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvArmor = aArmor; vTier = uTier;')
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${TIER_FRAG_DECL}`)
          .replace('#include <map_fragment>', `#include <map_fragment>\n${TIER_FRAG}`)
      }
      mat.customProgramCacheKey = () => 'castle-tier'
      return mat
    }
    m.material = Array.isArray(m.material) ? m.material.map(tint) : tint(m.material)
  }
}
