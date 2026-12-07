// Ripples on the ice (owner: waves come out of an epicenter with an amplitude and a frequency; they ripple the ice
// only, never the ground or the snow; they make it harder to see but don't affect steering; players and monsters ride
// on top of the waves). Pure height maths (tested) plus the shader patch for the ice materials. Shared with
// arcade-frontend src/art (copy).
import type * as THREE from 'three'

/** One source of waves: epicenter (tiles), amplitude (metres), frequency (waves a second), reach (tiles; waves fade). */
export type Ripple = { x: number; z: number; amp: number; freq: number; reach: number }

/** Metres from one crest to the next. */
export const RIPPLE_LENGTH = 3
/** At most this many sources per map (the shader's array size). */
export const MAX_RIPPLES = 4

/** Wave height (metres) at (x, z) metres, t seconds, with `tile` metres per tile: waves travel outward and fade. */
export function rippleHeight(rs: Ripple[], x: number, z: number, t: number, tile = 2): number {
  let h = 0
  for (const r of rs.slice(0, MAX_RIPPLES)) {
    const d = Math.hypot(x - r.x * tile, z - r.z * tile)
    h += r.amp * Math.exp(-d / (r.reach * tile)) * Math.sin(2 * Math.PI * (d / RIPPLE_LENGTH - r.freq * t))
  }
  return h
}

/** How a sprite riding the waves looks: bigger on a crest (closer to the camera above), smaller in a trough. */
export const rideScale = (h: number) => 1 + 0.6 * h

/**
 * Patches an ice material so its surface ripples: the normal tilts with the waves (light glints and shades move over
 * it) and the ice picture wobbles. `time` is shared and advanced by the caller (seconds).
 */
export function rippleMaterial(mat: THREE.Material, rs: Ripple[], tile: number, time: { value: number }) {
  const src = rs.slice(0, MAX_RIPPLES)
  if (!src.length) return
  const a = Array.from({ length: MAX_RIPPLES }, (_, i) => {
    const r = src[i]
    return r ? [r.x * tile, r.z * tile, r.amp, r.freq] : [0, 0, 0, 0]
  })
  const reach = Array.from({ length: MAX_RIPPLES }, (_, i) => (src[i] ? src[i].reach * tile : 1))
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uRipT = time
    sh.uniforms.uRipA = { value: new Float32Array(a.flat()) } // a flat array: three uploads it as vec4[] as is
    sh.uniforms.uRipR = { value: reach }
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vRipW;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvRipW = (modelMatrix * vec4(transformed, 1.0)).xz;')
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec2 vRipW;
uniform float uRipT;
uniform vec4 uRipA[${MAX_RIPPLES}];
uniform float uRipR[${MAX_RIPPLES}];`)
      .replace('#include <map_fragment>', `
vec2 ripG = vec2(0.0);
for (int i = 0; i < ${MAX_RIPPLES}; i++) {
  vec4 r = uRipA[i];
  vec2 dv = vRipW - r.xy;
  float d = max(length(dv), 0.001);
  float env = r.z * exp(-d / uRipR[i]);
  float ph = 6.2831853 * (d / ${RIPPLE_LENGTH.toFixed(1)} - r.w * uRipT);
  ripG += env * (cos(ph) * 6.2831853 / ${RIPPLE_LENGTH.toFixed(1)} - sin(ph) / uRipR[i]) * dv / d;
}
vec2 ripUv = ripG * 0.015;
#ifdef USE_MAP
  diffuseColor *= texture2D(map, vMapUv + ripUv);
#endif`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
normal = normalize(normal + (viewMatrix * vec4(-ripG.x, 0.0, -ripG.y, 0.0)).xyz);`)
      .replace('#include <clearcoat_normal_fragment_maps>', `#include <clearcoat_normal_fragment_maps>
#ifdef USE_CLEARCOAT
clearcoatNormal = normalize(clearcoatNormal + (viewMatrix * vec4(-ripG.x, 0.0, -ripG.y, 0.0)).xyz);
#endif`)
  }
  mat.customProgramCacheKey = () => `ripples${src.length}`
}
