// Of Fire and Fang bodies (art brief 6.3): the drained look, the neck stain and the hide sink. Shared by the
// Menagerie's victim (menagerieVictim.ts) and the game's bodies (arcade-frontend/src/art/fangBodies.ts is a copy: edit
// here, then copy; scripts/tests/test_shared_art.sh checks). No gore: no pool, spray or wound geometry.
import * as THREE from 'three'

export const BODY = {
  /** drained: albedo desaturated 60% and lifted toward ash */
  desat: 0.6, ash: '#9a948c', ashMix: 0.45,
  /** the neck stain: dried blood, a little wet (lower roughness), at most 0.25 m across */
  stain: '#3e0a0c', stainRough: 0.35, stainSize: 0.12,
  /** hide: the body sinks this far over the last `sinkS` seconds of the cover */
  sink: 0.4, sinkS: 2,
  /** the victim pales over this much feeding (s) */
  drainS: 3,
  /** leaf litter puffed up at the cover sweeps (ground colours, no glow) */
  litter: ['#5a4a32', '#6e5a3a', '#4a4030', '#7a6a48'],
} as const

/** How pale a body is after `fed` seconds of feeding (0 fresh .. 1 drained). */
export const drainAt = (fed: number) => Math.min(1, Math.max(0, fed / BODY.drainS))

/** How far (m) a body covered for `t` of `len` seconds has sunk: nothing until the last BODY.sinkS s, then eased down
 *  to BODY.sink at the end (then it is gone). */
export function sinkAt(t: number, len: number): number {
  const a = Math.max(0, len - BODY.sinkS), k = Math.min(1, Math.max(0, (t - a) / Math.max(1e-6, len - a)))
  return BODY.sink * k * k * (3 - 2 * k)
}

export type DrainU = { uDrain: { value: number } }

/** A copy of `m` with the drained look blended in by `u.uDrain` (0..1): desaturated BODY.desat and lifted toward ash.
 *  Keeps the material's own onBeforeCompile (the dye). One copy per material, shared by every body of a kind. */
export function drainedMaterial(m: THREE.Material, u: DrainU): THREE.Material {
  const t = m.clone(), prev = m.onBeforeCompile.bind(m), key = m.customProgramCacheKey.bind(m)
  const ash = new THREE.Color(BODY.ash)
  t.onBeforeCompile = (sh, r) => {
    prev(sh, r)
    Object.assign(sh.uniforms, u)
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uDrain;')
      .replace('#include <map_fragment>', `#include <map_fragment>
  { float dl = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
    vec3 grey = mix(diffuseColor.rgb, vec3(dl), ${BODY.desat.toFixed(2)});
    grey = mix(grey, vec3(${ash.r.toFixed(4)}, ${ash.g.toFixed(4)}, ${ash.b.toFixed(4)}), ${BODY.ashMix.toFixed(2)});
    diffuseColor.rgb = mix(diffuseColor.rgb, grey, uDrain); }`)
  }
  t.customProgramCacheKey = () => key() + '|fang-drain'
  return t
}

/** Every mesh under `root` on drained copies driven by one uniform (made once per body set). */
export function drainBody(root: THREE.Object3D): DrainU {
  const u: DrainU = { uDrain: { value: 0 } }, done = new Map<THREE.Material, THREE.Material>()
  const one = (x: THREE.Material) => { let c = done.get(x); if (!c) { c = drainedMaterial(x, u); done.set(x, c) } return c }
  root.traverse((o) => { const me = o as THREE.Mesh; if (me.isMesh) me.material = Array.isArray(me.material) ? me.material.map(one) : one(me.material) })
  return u
}

/** The small dark stain at the neck: a flattened blob sitting half in the skin, shown once the body is fed on. */
export function neckStain(): THREE.Mesh {
  const s = BODY.stainSize
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 8), new THREE.MeshStandardMaterial({ color: BODY.stain, roughness: BODY.stainRough }))
  m.scale.set(s, s * 0.55, s * 0.8)
  m.name = 'fang-neck-stain'
  return m
}
