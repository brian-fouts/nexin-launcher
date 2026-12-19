// Of Fire and Fang bodies (art brief 6.3): the drained look, the neck stain and the hide sink. Shared by the
// Menagerie's victim (menagerieVictim.ts) and the game's bodies (arcade-frontend/src/art/fangBodies.ts is a copy: edit
// here, then copy; scripts/tests/test_shared_art.sh checks). No gore: no pool, spray or wound geometry.
import * as THREE from 'three'
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js'

export const BODY = {
  /** drained (art-director round 2): skin and cloth ~60% toward ash (desaturated first, the texture's light and dark
   *  kept), lips and eyes darker (the reddest and the darkest texels) */
  desat: 0.6, ash: '#9a948c', ashMix: 0.6, lips: 0.5, eyes: 0.45,
  /** the neck stain: dried blood, matte (no sun glint: round 3), at most 0.25 m across (art-director round 2) */
  stain: '#3e0a0c', stainRough: 0.85, stainSize: 0.18,
  /** hide: the body sinks this far (or its own height, whichever is more) over the last `sinkS` seconds of the cover */
  sink: 0.4, sinkS: 2,
  /** the victim pales over this much feeding (s) */
  drainS: 3,
  /** leaf litter puffed up at the cover sweeps (ground colours, no glow) */
  litter: ['#5a4a32', '#6e5a3a', '#4a4030', '#7a6a48'],
} as const

/** How pale a body is after `fed` seconds of feeding over a feed of `over` seconds (0 fresh .. 1 drained). */
export const drainAt = (fed: number, over: number = BODY.drainS) => Math.min(1, Math.max(0, fed / Math.max(1e-6, over)))

/** How far (m) a body covered for `t` of `len` seconds has sunk: nothing until the last BODY.sinkS s, then eased down
 *  to `depth` (its own height + a margin: nothing stays above the ground) at the end (then it is gone). */
export function sinkAt(t: number, len: number, depth: number = BODY.sink): number {
  const a = Math.max(0, len - BODY.sinkS), k = Math.min(1, Math.max(0, (t - a) / Math.max(1e-6, len - a)))
  return Math.max(BODY.sink, depth) * k * k * (3 - 2 * k)
}

export type DrainU = { uDrain: { value: number } }

/** A copy of `m` with the drained look blended in by `u.uDrain` (0..1): desaturated BODY.desat and lifted toward ash.
 *  Keeps the material's own onBeforeCompile (the dye). One copy per material, shared by every body of a kind. */
export function drainedMaterial(m: THREE.Material, u: DrainU): THREE.Material {
  const t = m.clone(), prev = m.onBeforeCompile.bind(m), key = m.customProgramCacheKey.bind(m)
  const ash = new THREE.Color(BODY.ash), ashLum = 0.2126 * ash.r + 0.7152 * ash.g + 0.0722 * ash.b
  t.onBeforeCompile = (sh, r) => {
    prev(sh, r)
    Object.assign(sh.uniforms, u)
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uDrain;')
      .replace('#include <map_fragment>', `#include <map_fragment>
  { vec3 c0 = diffuseColor.rgb; float dl = dot(c0, vec3(0.2126, 0.7152, 0.0722));
    vec3 ashC = vec3(${ash.r.toFixed(4)}, ${ash.g.toFixed(4)}, ${ash.b.toFixed(4)});
    vec3 grey = mix(c0, vec3(dl), ${BODY.desat.toFixed(2)});
    grey = mix(grey, ashC * clamp(dl / ${ashLum.toFixed(4)}, 0.45, 1.25), ${BODY.ashMix.toFixed(2)}); // toward ash, the texture's light and dark kept
    float red = clamp((c0.r - max(c0.g, c0.b)) * 5.0, 0.0, 1.0) * smoothstep(0.05, 0.2, dl); // lips
    float dark = smoothstep(0.12, 0.03, dl); // eyes, brows
    grey *= 1.0 - ${BODY.lips.toFixed(2)} * red;
    grey = mix(grey, c0 * 0.55, dark * ${BODY.eyes.toFixed(2)} * 2.0);
    diffuseColor.rgb = mix(c0, grey, uDrain); }`)
  }
  t.customProgramCacheKey = () => key() + '|fang-drain'
  return t
}

/** A skinned copy of `root` (bones and all) wearing `one(material)` on every mesh, never culled. compileAsync on it
 *  builds the very programs the drawn body will use (skinning, dye, pools, the drain), without touching that body:
 *  the AS6 freeze was a plain-Mesh stand-in, whose program lacked skinning, so the real one compiled on the frame. */
export function drainProbe(root: THREE.Object3D, one: (m: THREE.Material) => THREE.Material): THREE.Object3D {
  const p = SkeletonUtils.clone(root)
  p.traverse((o) => {
    const me = o as THREE.Mesh
    if (!me.isMesh) return
    me.material = Array.isArray(me.material) ? me.material.map(one) : one(me.material)
    me.frustumCulled = false
  })
  return p
}

/** Every mesh under `root` on drained copies driven by one uniform (made once per body set). */
export function drainBody(root: THREE.Object3D): DrainU {
  const u: DrainU = { uDrain: { value: 0 } }, done = new Map<THREE.Material, THREE.Material>()
  const one = (x: THREE.Material) => { let c = done.get(x); if (!c) { c = drainedMaterial(x, u); done.set(x, c) } return c }
  root.traverse((o) => { const me = o as THREE.Mesh; if (me.isMesh) me.material = Array.isArray(me.material) ? me.material.map(one) : one(me.material) })
  return u
}

/** The small dark stain at the neck: a flattened blob on top of the neck (seen from the side and from the game
 *  camera), shown once the body is fed on. */
export function neckStain(): THREE.Mesh {
  const s = BODY.stainSize
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 8), new THREE.MeshStandardMaterial({ color: BODY.stain, roughness: BODY.stainRough }))
  m.scale.set(s, s * 0.4, s * 0.75)
  m.name = 'fang-neck-stain'
  return m
}
