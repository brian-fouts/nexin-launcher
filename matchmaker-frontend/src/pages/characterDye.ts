// A character's player-colour cloth (Of Fire and Fang hero sash and hat band, docs/art/of-fire-and-fang.md 1.6/4a):
// the atlas keeps an undyed wool strip in one UV rect; a material listed here multiplies that rect by the player's
// dye, scaled by the wool's own lightness (folds and weave stay visible) and pulled a little toward grey so it reads
// as dyed wool, not plastic. Everything outside the rect is untouched. The game (4b) uses the same rect + shader.
import * as THREE from 'three'

/** The dyed rect in glTF UVs (v down): u in [u0, u1), v in [v0, 1]. */
export type DyeRect = { u0: number; u1: number; v0: number }

/** Material name (as exported in the GLB) -> its dye rect. */
export const DYE_RECTS: Record<string, DyeRect> = {
  'fang-hero': { u0: 0, u1: 0.375, v0: 0.875 },
}

/** How much the dye is pulled toward its own grey (wool, not plastic; the brightest folds most). */
export const DYE_DESAT = 0.3
/** The undyed wool strip's mean lightness is ~0.62: this brings a dyed fold back to the swatch's own lightness. */
export const DYE_GAIN = 1.5

export const inDyeRect = (r: DyeRect, u: number, v: number) => u >= r.u0 && u < r.u1 && v >= r.v0

/** Clones every material of `root` that has a dye rect, dyed `css`; returns the clones (the caller disposes them).
 *  Call again with a new colour: the clones keep their uniform, so only the value changes. */
export function dyeMaterials(root: THREE.Object3D, css: string, done = new Map<THREE.Material, THREE.Material>()): THREE.Material[] {
  const c = new THREE.Color(css)
  for (const d of done.values()) ((d.userData.uDye as { value: THREE.Color } | undefined)?.value)?.copy(c)
  root.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh) return
    const one = (mat: THREE.Material) => {
      if ([...done.values()].includes(mat)) return mat
      const r = DYE_RECTS[mat.name]
      if (!r) return mat
      let t = done.get(mat)
      if (!t) {
        t = mat.clone()
        const uDye = { value: c.clone() }
        t.userData.uDye = uDye
        t.onBeforeCompile = (sh) => {
          sh.uniforms.uDye = uDye
          sh.fragmentShader = sh.fragmentShader
            .replace('#include <common>', '#include <common>\nuniform vec3 uDye;')
            .replace('#include <map_fragment>', `#include <map_fragment>
#ifdef USE_MAP
  if (vMapUv.x >= ${r.u0.toFixed(4)} && vMapUv.x < ${r.u1.toFixed(4)} && vMapUv.y >= ${r.v0.toFixed(4)}) {
    float wool = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
    vec3 dyed = uDye * min(wool * ${DYE_GAIN.toFixed(2)}, 1.15);
    diffuseColor.rgb = mix(dyed, vec3(dot(dyed, vec3(0.2126, 0.7152, 0.0722))), ${DYE_DESAT.toFixed(2)} * (0.5 + 0.5 * smoothstep(0.6, 1.0, wool)));
  }
#endif`)
        }
        t.customProgramCacheKey = () => `dye-${mat.name}`
        done.set(mat, t)
      }
      return t
    }
    m.material = Array.isArray(m.material) ? m.material.map(one) : one(m.material)
  })
  return [...done.values()]
}
