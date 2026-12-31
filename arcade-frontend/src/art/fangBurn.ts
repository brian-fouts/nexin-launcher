// Of Fire and Fang sun burn (art brief 6.2): grey-white smoke rising off a vampire in the sun, a few small embers, and
// the skin scorching darker. Strength follows t (seconds in the sun, the damage formula's t): wisps at 0, a full
// column by BURN.fullS; in shade it stops emitting and the last puffs rise and fade over BURN.fadeS. No emissive, no
// flash, no light: embers are small opaque points, the smoke is lit like everything else (lighter than the meadow).
// One pooled THREE.Points for every burning vampire (<= BURN.pool live, cto A1). Shared by the Effects page and the
// game (arcade-frontend/src/art/fangBurn.ts is a copy: edit here, then copy; test_shared_art.sh checks).
import * as THREE from 'three'

export const BURN = {
  fullS: 3, pool: 512,
  /** smoke puffs a second at strength 0 (wisps) and 1 (the full column); embers likewise */
  smoke: [8, 46], ember: [0.6, 7],
  /** smoke: rise speed (m/s), life (s), size (m) at birth and at death; the column still reads >= 2.5 m above the
   *  shoulders (6b live review: a column taller than the vampire, lighter than the meadow at its base) */
  rise: [1.7, 2.1], life: [2.6, 3.2],
  /** step 11 task 4 (reads as smoke, not steam): puffs grow 1.6x over life so the column widens with height, and
   *  each drifts sideways (downwind, +x) at 0.2-0.4 m/s, held over its life */
  size: [0.55, 0.88], drift: [0.2, 0.4],
  /** sideways spread at birth (m/s, full range, settling at 0.3/s): with the growth it widens the column with height */
  spread: 0.5,
  /** embers: life 0.5-1 s, rising a little, 3-6 px at 1280x720 from the game camera (CAM up 17 / back 15, fov 42:
   *  ~42 px per metre at the vampire); each keeps 85% of its birth size at death */
  emberLife: [0.5, 1.0],
  /** a few embers (this share) ride up with the smoke instead: rise speed (m/s) and life (s) so each climbs 0.5-1 m
   *  under the 0.4 m/s^2 slow-down (art review of task 4, 2026-12-19) */
  emberLoft: 0.3, loftRise: [0.9, 1.1], loftLife: [0.6, 0.9],
  emberSize: [0.085, 0.135], emberShrink: 0.15, emberCore: '#ffb062', emberEdge: '#c8702e',
  /** grey-white wood smoke, not blue-white steam */
  smokeColor: '#c9c5bd', smokeAlpha: 0.45,
  fadeS: 1,
  /** skin: toward scorched SCORCH, BURN.darkMax at t >= fullS, back to normal over recoverS in shade */
  scorch: '#4a3a32', darkMax: 0.5, recoverS: 5,
} as const

/** The bones the smoke and embers rise from: head, chest, shoulders, forearms and hands (8; step 11 task 4 added
 *  the chest and forearms so the column starts wide, not as one plume per shoulder). */
export const BURN_ANCHOR = /(Head|Spine2|LeftShoulder|RightShoulder|LeftForeArm|RightForeArm|LeftHand|RightHand)$/

/** Emission strength 0..1 after `t` s in the sun: a wisp floor, then up to the full column by BURN.fullS. */
export const burnStrength = (t: number) => (t < 0 ? 0 : 0.12 + 0.88 * Math.min(1, t / BURN.fullS))

/** The skin's scorch (0..BURN.darkMax) one step on: in the sun it tracks t, in shade (t null) it recovers linearly. */
export function scorchStep(cur: number, t: number | null, dt: number): number {
  if (t !== null) return Math.max(cur, BURN.darkMax * Math.min(1, Math.max(0, t) / BURN.fullS))
  return Math.max(0, cur - (BURN.darkMax / BURN.recoverS) * dt)
}

/** Puffs to emit this frame (fractional counts carry in `carry`, so low rates still emit). */
export function emitCount(rate: number, dt: number, carry: { v: number }): number {
  carry.v += rate * dt
  const n = Math.floor(carry.v)
  carry.v -= n
  return n
}

export type ScorchU = { uScorch: { value: number } }

export function scorchShader(sh: { fragmentShader: string }) {
  const c = new THREE.Color(BURN.scorch)
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform float uScorch;')
    .replace('#include <map_fragment>', `#include <map_fragment>
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)}), uScorch);`)
}

/** Patches `m` in place (once) so its albedo lerps toward BURN.scorch by u.uScorch; keeps the material's own
 *  onBeforeCompile (dye, torch pools). Albedo only: no emissive. */
export function addScorch(m: THREE.Material, u: ScorchU): THREE.Material {
  if (m.userData.fangScorch) return m
  m.userData.fangScorch = true
  const prev = m.onBeforeCompile.bind(m), key = m.customProgramCacheKey.bind(m)
  m.onBeforeCompile = (sh, r) => { prev(sh, r); Object.assign(sh.uniforms, u); scorchShader(sh) }
  m.customProgramCacheKey = () => key() + '|fang-scorch'
  m.needsUpdate = true
  return m
}

const VERT = `attribute float aSize; attribute float aAlpha; attribute vec3 aColor; attribute float aKind;
uniform float uScale; varying float vAlpha; varying vec3 vColor; varying float vKind; varying float vSeed;
#include <fog_pars_vertex>
void main() {
  vAlpha = aAlpha; vColor = aColor; vKind = aKind; vSeed = fract(aSize * 91.7 + position.x * 3.1);
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * uScale / max(0.1, -mvPosition.z);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`
const FRAG = `varying float vAlpha; varying vec3 vColor; varying float vKind; varying float vSeed;
#include <common>
#include <fog_pars_fragment>
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r = length(p);
  if (r > 1.0) discard;
  float a;
  vec3 col = vColor;
  if (vKind > 0.5) { a = vAlpha * step(r, 0.9); col = mix(vColor, vec3(0.784, 0.439, 0.18), smoothstep(0.3, 0.9, r)); } // ember: core -> edge
  else { // smoke: a lumpy soft puff
    float n = sin(p.x * 5.0 + vSeed * 20.0) * sin(p.y * 4.0 - vSeed * 13.0) * 0.18;
    a = vAlpha * smoothstep(1.0, 0.2, r + n);
  }
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`

/** The pooled smoke + embers. Per frame: `emit(key, anchors, t)` for each burning vampire (t = seconds in the sun, or
 *  null in shade), then `update(dt)`. Smoke is lit by `light` (0..1, the scene's daylight on it) so it never glows. */
export class SunBurnFx {
  readonly points: THREE.Points
  private n = BURN.pool
  private pos: Float32Array; private vel: Float32Array; private age: Float32Array; private life: Float32Array
  private size: Float32Array; private alpha: Float32Array; private color: Float32Array; private kind: Float32Array
  private owner: Int32Array; private base: Float32Array
  private next = 0
  private carry = new Map<number, { s: { v: number }; e: { v: number }; shade: boolean }>()
  private smoke = new THREE.Color(BURN.smokeColor); private core = new THREE.Color(BURN.emberCore)
  light = 1

  constructor() {
    const n = this.n, g = new THREE.BufferGeometry()
    this.pos = new Float32Array(n * 3); this.vel = new Float32Array(n * 3); this.age = new Float32Array(n).fill(1e9)
    this.life = new Float32Array(n).fill(1); this.size = new Float32Array(n); this.alpha = new Float32Array(n)
    this.color = new Float32Array(n * 3); this.kind = new Float32Array(n); this.owner = new Int32Array(n).fill(-1); this.base = new Float32Array(n)
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage))
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage))
    g.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage))
    g.setAttribute('aColor', new THREE.BufferAttribute(this.color, 3).setUsage(THREE.DynamicDrawUsage))
    g.setAttribute('aKind', new THREE.BufferAttribute(this.kind, 1))
    const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, fog: true,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uScale: { value: 600 } }]) })
    this.points = new THREE.Points(g, mat)
    this.points.frustumCulled = false
    this.points.name = 'fang-sun-burn'
  }

  /** Point size scale for the canvas height (px): sizes stay in metres on screen. */
  setViewport(heightPx: number, fovDeg: number) {
    (this.points.material as THREE.ShaderMaterial).uniforms.uScale.value = heightPx / (2 * Math.tan((fovDeg * Math.PI) / 360))
  }

  /** Live particles (tests, the cto's A1 count). */
  live(): number { let c = 0; for (let i = 0; i < this.n; i++) if (this.age[i] < this.life[i]) c++; return c }

  /** One burning vampire this frame: puffs from its `anchors` (shoulders, head, hands; world), t = seconds in the sun
   *  or null in shade (its puffs already up then fade within BURN.fadeS). */
  emit(key: number, anchors: THREE.Vector3[], t: number | null, dt: number) {
    let c = this.carry.get(key)
    if (!c) { c = { s: { v: 0 }, e: { v: 0 }, shade: false }; this.carry.set(key, c) }
    if (t === null) {
      if (!c.shade) for (let i = 0; i < this.n; i++) if (this.owner[i] === key) this.life[i] = Math.min(this.life[i], this.age[i] + BURN.fadeS)
      c.shade = true
      return
    }
    c.shade = false
    if (!anchors.length) return
    const k = burnStrength(t)
    const ns = emitCount(BURN.smoke[0] + (BURN.smoke[1] - BURN.smoke[0]) * k, dt, c.s)
    const ne = emitCount(BURN.ember[0] + (BURN.ember[1] - BURN.ember[0]) * k, dt, c.e)
    for (let j = 0; j < ns + ne; j++) {
      const i = this.next; this.next = (this.next + 1) % this.n // the oldest slot is reused: never more than the pool
      const a = anchors[(Math.random() * anchors.length) | 0], ember = j >= ns
      this.pos.set([a.x + (Math.random() - 0.5) * 0.15, a.y + Math.random() * 0.1, a.z + (Math.random() - 0.5) * 0.15], i * 3)
      const loft = ember && Math.random() < BURN.emberLoft
      const up = loft ? BURN.loftRise[0] + Math.random() * (BURN.loftRise[1] - BURN.loftRise[0]) : ember ? 0.6 + Math.random() * 0.8 : BURN.rise[0] + Math.random() * (BURN.rise[1] - BURN.rise[0])
      const drift = ember ? 0 : BURN.drift[0] + Math.random() * (BURN.drift[1] - BURN.drift[0])
      this.vel.set([(Math.random() - 0.5) * (ember ? 0.6 : BURN.spread) + drift, loft ? up : up * (0.6 + 0.4 * k), (Math.random() - 0.5) * (ember ? 0.6 : BURN.spread)], i * 3)
      this.base[i] = ember ? BURN.emberSize[0] + Math.random() * (BURN.emberSize[1] - BURN.emberSize[0]) : drift
      this.age[i] = 0
      this.life[i] = loft ? BURN.loftLife[0] + Math.random() * (BURN.loftLife[1] - BURN.loftLife[0]) : ember ? BURN.emberLife[0] + Math.random() * (BURN.emberLife[1] - BURN.emberLife[0]) : (BURN.life[0] + Math.random() * (BURN.life[1] - BURN.life[0])) * (0.55 + 0.45 * k)
      this.kind[i] = ember ? 1 : 0
      this.owner[i] = key
    }
    if (ns + ne) (this.points.geometry.getAttribute('aKind') as THREE.BufferAttribute).needsUpdate = true
  }

  /** Forgets a vampire (gone from view): its puffs fade out. */
  drop(key: number) { this.emit(key, [], null, 0); this.carry.delete(key) }

  update(dt: number) {
    const sm = this.smoke, co = this.core, L = this.light
    for (let i = 0; i < this.n; i++) {
      if (this.age[i] >= this.life[i]) { this.alpha[i] = 0; this.size[i] = 0; continue }
      this.age[i] += dt
      const x = Math.min(1, this.age[i] / this.life[i]), i3 = i * 3
      if (this.kind[i] > 0.5) {
        this.vel[i3 + 1] -= 0.4 * dt
        this.size[i] = this.base[i] * (1 - BURN.emberShrink * x)
        this.alpha[i] = 1 - x * x
        this.color.set([co.r, co.g, co.b], i3) // no glow: drawn opaque at its own colour, small
      } else {
        const d = this.base[i], damp = 1 - 0.3 * dt // the spread settles, the drift holds
        this.vel[i3] = d + (this.vel[i3] - d) * damp; this.vel[i3 + 2] *= damp; this.vel[i3 + 1] *= 1 - 0.15 * dt
        this.size[i] = BURN.size[0] + (BURN.size[1] - BURN.size[0]) * x
        this.alpha[i] = BURN.smokeAlpha * Math.min(1, x * 6) * (1 - x) // linear fade: the top of the column still reads
        this.color.set([sm.r * L, sm.g * L, sm.b * L], i3)
      }
      this.pos[i3] += this.vel[i3] * dt; this.pos[i3 + 1] += this.vel[i3 + 1] * dt; this.pos[i3 + 2] += this.vel[i3 + 2] * dt
    }
    const g = this.points.geometry
    for (const n of ['position', 'aSize', 'aAlpha', 'aColor']) (g.getAttribute(n) as THREE.BufferAttribute).needsUpdate = true
  }

  dispose() { this.points.geometry.dispose(); (this.points.material as THREE.Material).dispose(); this.points.removeFromParent() }
}
