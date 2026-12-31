// Of Fire and Fang: one shader for everybody. A figure's looks (its dyed cloth, the way in and out, a vampire's scorch and
// night floor, your own unit's light floor, the hidden look, the drained look) used to be patched on one after another, each
// combination a shader program of its own: 20 to 40 of them, and a graphics driver can take seconds for each (feedback
// 6660c761: 3.1 s in Firefox on Windows). `addBody` puts all of them into a figure's material at once, every one at the value
// that changes nothing; a look is then a copy with other values (`withLook`), never another program.
import * as THREE from 'three'
import { DYE_NONE, dyeShader } from './characterDye'

export type Shader = { vertexShader: string; fragmentShader: string; uniforms: Record<string, unknown> }
type Uniforms = Record<string, { value: unknown }>
/** A look's shader text and the values at which it changes nothing. */
export type LookPatch = { patch: (sh: Shader) => void; none: Uniforms }

/** One texel each, for a material without that map: which maps there are decides the program too. They change nothing
 *  (a flat normal, to the last bit; 1 for roughness and metalness; no light of its own). Shared, never disposed. */
const texel = (r: number, g: number, b: number) => {
  const t = new THREE.DataTexture(new Float32Array([r, g, b, 1]), 1, 1, THREE.RGBAFormat, THREE.FloatType)
  t.needsUpdate = true
  return t
}
export const TEXEL = { normal: texel(0.5, 0.5, 1), one: texel(1, 1, 1), dark: Object.assign(texel(0, 0, 0), { channel: 1 }) }
/** Gives a figure's material every map the others have. */
function evenMaps(m: THREE.MeshStandardMaterial) {
  m.normalMap ??= TEXEL.normal; m.roughnessMap ??= TEXEL.one; m.metalnessMap ??= TEXEL.one; m.emissiveMap ??= TEXEL.dark
  if (!m.alphaTest) m.alphaTest = 1e-4 // solid cloth has alpha 1
}

/** Teaches `m` every look of `looks`, in that order, once. A material that already has a shader change of its own (but the
 *  dye's) keeps what it has: its looks then stay programs of their own. Call before addPools. */
export function addBody<M extends THREE.Material>(m: M, looks: readonly LookPatch[]): M {
  if (m.userData.fangBody || !(m as unknown as THREE.MeshStandardMaterial).isMeshStandardMaterial) return m
  const dyed = !!m.userData.uDye
  if (!dyed && Object.prototype.hasOwnProperty.call(m, 'onBeforeCompile')) return m
  m.userData.fangBody = true
  evenMaps(m as unknown as THREE.MeshStandardMaterial)
  const prev = m.onBeforeCompile
  m.onBeforeCompile = (sh, r) => {
    if (dyed) prev.call(m, sh, r)
    else { Object.assign(sh.uniforms, DYE_NONE); dyeShader(sh) }
    for (const l of looks) { l.patch(sh as unknown as Shader); Object.assign(sh.uniforms, l.none) }
  }
  m.customProgramCacheKey = () => 'fang-body'
  m.needsUpdate = true
  return m
}

/** A copy of `m` in which the look's values `u` are its own: the same program. Null: `m` has no looks (addBody). */
export function withLook(m: THREE.Material, u: Uniforms): THREE.Material | null {
  if (!m.userData.fangBody) return null
  const t = m.clone()
  t.onBeforeCompile = (sh, r) => { m.onBeforeCompile(sh, r); Object.assign(sh.uniforms, u) }
  t.customProgramCacheKey = () => m.customProgramCacheKey()
  return t
}
