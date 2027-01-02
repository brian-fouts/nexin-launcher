// Nexin Siege: what an enemy sees of an invisible infiltrator who is close (docs/art/nexin-siege.md "Infiltrator"): the
// floor's own pattern bends by up to six pixels inside an upright, soft body shape and flows, a little lighter and
// darker. No outline, no colour, no glow, no gun, no side. It is a part of the land's materials, so it costs no draw
// call and no copy of the screen, and it is the same on every graphics setting. All it is told is a place and a strength.
import * as THREE from 'three'

/** at once at most; told of again within this many seconds, or it fades; s to come and go */
export const SHIMMERS = 4, FORGET_S = 0.3, EASE_S = 0.25
/** how strong each of the three steps is */
const STEP = [0, 0.75, 0.88, 1] as const

/** pulses that bend the floor at once (siegeArtPulse.ts), in places of their own: they never take a shimmer's away */
export const SHOVES = 4
const shoves = Array.from({ length: SHOVES }, () => new THREE.Vector4()), pushed = { value: 0 }
/** place `i`: the air's front is `front` metres out from (x, z); `k` -1 to 1: how strongly the floor behind it is bent outward */
export function shove(i: number, x: number, z: number, front: number, k: number): void { shoves[i].set(x, z, front, k); pushed.value = shoves.some((s) => s.w !== 0) ? SHOVES : 0 }

// x, z, strength, a turn of its own. One set for the page: there is one match at a time
const spots = Array.from({ length: SHIMMERS }, () => new THREE.Vector4()), now = { value: 0 }, many = { value: 0 }

/** Lets shimmers show on a material of the land (its texture, its bumps and its light). Do it once, before its first use. */
export function bends(m: THREE.Material): void {
  const was = m.onBeforeCompile, key = m.customProgramCacheKey()
  m.onBeforeCompile = (s, r) => {
    was.call(m, s, r)
    s.uniforms.uShim = { value: spots }; s.uniforms.uShimT = now; s.uniforms.uShimN = many; s.uniforms.uShove = { value: shoves }; s.uniforms.uShoveN = pushed
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vShimW;').replace('#include <project_vertex>', '#include <project_vertex>\n vShimW = (modelMatrix * vec4(transformed, 1.)).xyz;')
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
uniform vec4 uShim[${SHIMMERS}]; uniform float uShimT; uniform int uShimN; uniform vec4 uShove[${SHOVES}]; uniform int uShoveN; varying vec3 vShimW;
float shimLight; vec2 shimPx;
void shimmer() {
  shimLight = 1.; shimPx = vec2(0.);
  for (int i = 0; i < ${SHIMMERS}; i++) {
    if (i >= uShimN) break;
    vec4 s = uShim[i]; float u = vShimW.x - s.x, dz = vShimW.z - s.y, v = .5 * vShimW.y - .866 * dz; // across the screen, and up it from his feet, in metres
    if (s.z < .004 || abs(u) > .5 || v < -.35 || v > 1.3 || .866 * vShimW.y + .5 * dz > 1.73 * v + .3) continue; // only what is behind him
    float w = .36 - .13 * smoothstep(.55, 1., v), k = length(vec2(u / w, (v - .46) / .74)), a = smoothstep(1., .3, k) * s.z, t = uShimT * 2.1 + s.w;
    float p = sin(v * 11. - t * 1.9 + sin(u * 9. + t) * 1.3), q = cos(u * 13. + t * 1.3 + sin(v * 7. - t * .8) * 1.6);
    shimPx += vec2(p, q) * 6. * a; shimLight += (.24 + clamp(p * .85 + q * .55, -1., 1.) * .7) * a;
  }
  if (uShoveN > 0 && vShimW.y < .4) { float mPx = max(1e-4, length(vec2(dFdx(vShimW.x), dFdy(vShimW.x)))); // metres a pixel
    for (int i = 0; i < ${SHOVES}; i++) { vec4 s = uShove[i]; vec2 d = vShimW.xz - s.xy; float l = length(d); if (s.w == 0. || l > s.z || l < .05) continue;
      float a = smoothstep(0., .25, s.z - l) * smoothstep(.1, .9, l) * s.w, w = sin(l * 7. - s.z * 9.); // the pattern goes outward, in waves behind the front
      shimPx += vec2(-d.x, d.y * .866) / l * (.24 + .12 * w) * a / mPx; shimLight += (.16 * w + .06) * a; } }
}`)
      .replace('#include <uv_pars_fragment>', `#include <uv_pars_fragment>
#ifdef USE_MAP
 vec2 shimUv; vec2 shimMap() { return vMapUv; }
 #define vMapUv shimUv
#endif
#ifdef USE_NORMALMAP
 vec2 shimNv; vec2 shimNor() { return vNormalMapUv; }
 #define vNormalMapUv shimNv
#endif`)
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', `shimmer();
#ifdef USE_MAP
 vec2 shimX = dFdx(shimMap()), shimY = dFdy(shimMap()); shimUv = shimMap() + shimX * shimPx.x + shimY * shimPx.y;
#endif
#ifdef USE_NORMALMAP
 shimNv = shimNor() + dFdx(shimNor()) * shimPx.x + dFdy(shimNor()) * shimPx.y;
#endif
 vec4 diffuseColor = vec4( diffuse * shimLight, opacity );`)
  }
  m.customProgramCacheKey = () => `${key}|siege-shimmer`
  m.needsUpdate = true
}

type Spot = { on: boolean; id: string; x: number; z: number; toX: number; toZ: number; k: number; to: number; age: number; seed: number }
export class SiegeShimmers {
  private s: Spot[] = Array.from({ length: SHIMMERS }, () => ({ on: false, id: '', x: 0, z: 0, toX: 0, toZ: 0, k: 0, to: 0, age: 0, seed: 0 })); private n = 0
  /** how many are there to see */
  get count(): number { let n = 0; for (const s of this.s) if (s.on) n++; return n }
  /** One this frame, or whenever its row comes: near (x, z), in one of three strengths. `id`: the row's own number. */
  set(id: string, x: number, z: number, strength: 1 | 2 | 3): void {
    let s = this.s.find((q) => q.on && q.id === id)
    if (!s) { s = this.s.find((q) => !q.on); if (!s) return; s.on = true; s.id = id; s.x = x; s.z = z; s.k = 0; s.seed = (this.n++ * 2.399) % 6.283 }
    s.toX = x; s.toZ = z; s.to = STEP[strength]; s.age = 0
  }
  /** it isn't told of any more: it fades */
  gone(id: string): void { const s = this.s.find((q) => q.on && q.id === id); if (s) { s.to = 0; s.age = FORGET_S } }
  clear(): void { for (const s of this.s) s.on = false; this.update(0) }
  update(dt: number): void {
    let n = 0; now.value = (now.value + dt) % 600
    for (const s of this.s) {
      if (!s.on) continue
      if ((s.age += dt) > FORGET_S) s.to = 0
      s.k += Math.max(-dt / EASE_S, Math.min(dt / EASE_S, s.to - s.k))
      if (s.to === 0 && s.k <= 0) { s.on = false; continue }
      const e = 1 - Math.exp(-dt * 6); s.x += (s.toX - s.x) * e; s.z += (s.toZ - s.z) * e // the rows come in half metres: it drifts between them
      spots[n++].set(s.x, s.z, s.k, s.seed)
    }
    many.value = n
  }
}
