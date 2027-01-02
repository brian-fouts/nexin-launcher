// Nexin Siege: the repelling pulse (docs/art/nexin-siege.md A4): a hard shove of air. A torn wall of dust in the floor's
// own colour bursts from his feet out to the true reach, stops dead there or at a wall, and falls. The floor's pattern
// bends outward behind it and springs back (siegeKitShimmer.ts). No light, no ring that stays. One draw call for all.
import * as THREE from 'three'
import { SHOVES, shove } from './siegeKitShimmer'

/** at once at most; s until the front is at its reach, and until it is all gone after it let go */
export const PULSES = 6, FRONT_S = 0.12, FALL_S = 0.2
const SEG = 64, RINGS = 4
/** m behind the front at which each ring of the sheet runs, and how high it stands: trailing dust, the front's back, its foot, its torn top */
const BACK = ['2.', '.45', '.1', '.2'], HIGH = ['.02', '.05', '.05', '.75']
type Way = (dx: number, dz: number, max: number) => number

export class SiegePulses {
  readonly root = new THREE.Group()
  private mesh: THREE.Mesh; private ray: THREE.BufferAttribute; private p = Array.from({ length: PULSES }, () => ({ age: 9, hold: 0, x: 0, z: 0, r: 0 })); private n = 0
  private u = { uP: { value: Array.from({ length: PULSES }, () => new THREE.Vector4()) }, uQ: { value: Array.from({ length: PULSES }, () => new THREE.Vector4()) } }
  constructor() {
    const g = new THREE.BufferGeometry(), n = PULSES * (SEG + 1) * RINGS, kind = new Float32Array(n * 2), ix: number[] = []
    this.ray = new THREE.BufferAttribute(new Float32Array(n * 4), 4); this.ray.setUsage(THREE.DynamicDrawUsage)
    for (let p = 0, v = 0; p < PULSES; p++) for (let s = 0; s <= SEG; s++) for (let k = 0; k < RINGS; k++, v++) {
      kind.set([k, p], v * 2)
      if (s < SEG && k < RINGS - 1) ix.push(v, v + RINGS, v + 1, v + 1, v + RINGS, v + RINGS + 1)
    }
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('ray', this.ray); g.setAttribute('kind', new THREE.BufferAttribute(kind, 2)); g.setIndex(ix)
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...this.u, uEarth: { value: new THREE.Color('#8d7c68') }, uSteel: { value: new THREE.Color('#9a9d9a') } },
      // uP: x, z, how far out the front is, its strength; uQ: how far it has fallen, a seed. ray: direction, how far it gets that way, steel under it
      vertexShader: `attribute vec4 ray; attribute vec2 kind; uniform vec4 uP[${PULSES}]; uniform vec4 uQ[${PULSES}]; varying vec4 vK; varying vec4 vW;
void main() { int i = int(kind.y + .5); vec4 p = uP[i], q = uQ[i]; float k = kind.x, b = k < .5 ? ${BACK[0]} : k < 1.5 ? ${BACK[1]} : k < 2.5 ? ${BACK[2]} : ${BACK[3]}, h = k < .5 ? ${HIGH[0]} : k < 1.5 ? ${HIGH[1]} : k < 2.5 ? ${HIGH[2]} : ${HIGH[3]};
 float at = min(p.z, ray.z), d = max(0., at - b); vec3 w = vec3(p.x + ray.x * d, k > 2.5 ? h * (1. - q.x) * min(1., at / .8) : h, p.y + ray.y * d);
 vK = vec4(k, ray.w, p.w * (1. - smoothstep(.2, 1.2, p.z - ray.z)), q.x); vW = vec4(ray.xy * d, at - d, q.y * 9.); gl_Position = p.w > 0. ? projectionMatrix * viewMatrix * vec4(w, 1.) : vec4(2., 2., 2., 1.); }`,
      fragmentShader: `uniform vec3 uEarth, uSteel; varying vec4 vK; varying vec4 vW;
float h1(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h1(i), h1(i + vec2(1., 0.)), f.x), mix(h1(i + vec2(0., 1.)), h1(i + vec2(1., 1.)), f.x), f.y); }
float fb(vec2 p) { mat2 m = mat2(1.6, 1.2, -1.2, 1.6); float v = n2(p) * .48; p = m * p + 3.7; v += n2(p) * .3; p = m * p + 1.3; return v + n2(p) * .22; }
void main() { float r = length(vW.xy), b = vW.z, k = vK.x, a; vec2 c = vW.xy / max(r, .01);
 float clot = fb(vW.xy * 2.3 + vW.w), grain = n2(vW.xy * 17.), ray = fb(c * 9. + vec2(vW.w, r * .35)), gap = smoothstep(.3, .52, fb(c * 2.3 + vW.w * 2.)); // clumps, grit, streaks that run outward, and where it is torn
 float torn = (1. - clot) * .36 + (1. - gap) * .18 - .06;
 if (k > 2.) { float h = k - 2.; a = smoothstep(.36, .56, clot - h * .22 + gap * .08) * smoothstep(.1, .5, h) * (1. - h * h) * (.45 + .55 * gap); } // the standing part: torn from the top, gone in places
 else { a = smoothstep(.0, .14, b - torn) * exp(-max(0., b - .5) * 2.4) * smoothstep(.3, .54, clot); a = max(a, smoothstep(.4, .66, ray) * exp(-b * 1.2) * .75 * smoothstep(.15, .5, b) * (1. - smoothstep(1.3, 1.95, b))); }
 a *= .72 + .5 * grain;
 a *= vK.z * (1. - vK.w) * smoothstep(vK.w * .6 - .1, vK.w * .6 + .12, clot) * .95; if (a < .012) discard;
 vec3 col = mix(uEarth, uSteel, vK.y); gl_FragColor = vec4(col * (.62 + .5 * clot + .28 * grain), a);
#include <colorspace_fragment>
}` }))
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; this.mesh.visible = false; this.root.add(this.mesh)
  }
  /** One press at (x, z): it reaches `r` metres and works for `seconds`. `way`: how far it gets in a direction before a wall; `steel`: is it steel there? */
  pulse(x: number, z: number, r: number, seconds = 0.2, way?: Way, steel?: (x: number, z: number) => boolean): void {
    const i = this.n++ % PULSES, R = this.ray.array as Float32Array; Object.assign(this.p[i], { age: 0, hold: Math.max(FRONT_S, seconds), x, z, r }); this.u.uQ.value[i].set(0, (this.n * 0.61) % 1, 0, 0)
    for (let s = 0; s <= SEG; s++) {
      const a = ((s % SEG) / SEG - 0.5) * Math.PI * 2, c = Math.cos(a), n = Math.sin(a), l = way ? Math.min(r, way(c, n, r)) : r, on = steel?.(x + c * l * 0.6, z + n * l * 0.6) ? 1 : 0
      for (let k = 0; k < RINGS; k++) R.set([c, n, l, on], ((i * (SEG + 1) + s) * RINGS + k) * 4)
    }
    this.ray.needsUpdate = true
  }
  /** how far out the front is, `t` s after the press: fast, then it stops dead */
  static front(t: number, r: number): number { const u = Math.min(1, t / FRONT_S); return r * (1 - (1 - u) ** 1.7) }
  clear(): void { for (const p of this.p) p.age = 9; this.update(0) }
  update(dt: number): void {
    let any = false, b = 0
    for (let i = 0; i < PULSES; i++) {
      const p = this.p[i], v = this.u.uP.value[i], over = p.age - p.hold
      if (p.age > 8 || over >= FALL_S) { v.w = 0; p.age = 9; continue }
      any = true
      const fall = Math.max(0, over) / FALL_S; v.set(p.x, p.z, Math.max(0.05, SiegePulses.front(p.age + 1 / 60, p.r)), 1); this.u.uQ.value[i].x = fall
      if (b < SHOVES) shove(b++, p.x, p.z, v.z, fall ? (1 - fall) ** 2 * Math.cos(fall * 5) : Math.min(1, p.age / 0.03 + 0.4))
      p.age += dt
    }
    for (; b < SHOVES; b++) shove(b, 0, 0, 0, 0)
    this.mesh.visible = any
  }
  dispose(): void { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); for (let i = 0; i < SHOVES; i++) shove(i, 0, 0, 0, 0); this.root.removeFromParent() }
}
