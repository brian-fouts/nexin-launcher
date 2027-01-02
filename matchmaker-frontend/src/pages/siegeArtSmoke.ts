// Nexin Siege: the smoke grenade's cloud (docs/art/nexin-siege.md A3): thick dirty yellow-green smoke that churns on the
// floor, with a curled lip at its edge. What it is told each frame (place, radius now, seconds left) is what hurts and
// hides, and its drawn edge is that radius, stopped where walls stop it. One draw call for every cloud there is, normal
// blending, no second render. Each point of the smoke lies at the depth where the eye leaves the cloud, so men inside
// are covered and a man or a wall on this side of it stands in front.
import * as THREE from 'three'
import { CAMERA_DOWN } from './siegeKit'

/** clouds that exist at once; only the newest CHURN of them have lumps, the older ones keep their cover */
export const CLOUDS = 8, CHURN = 4, LUMPS = 19
/** s: the boil slows before the end, holes open, the last rags are gone, the spent can lies there */
export const SLOW_S = 1.5, HOLES_S = 0.3, RAGS_S = 1, CAN_S = 5
/** m: how high it covers; the edge that is half see-through; your own clear place's rim */
export const SMOKE_H = 1.9, RIM = 0.5, CLEAR_RIM = 0.7
/** the most it reaches, m, and the directions in which a wall can stop it: the server's 64 */
const FAR = 7, WAYS = 64
const SHEET = '/art-textures/siege/smoke.webp'
const ASIDE = 1 / Math.tan(CAMERA_DOWN) // metres towards the eye for a metre of height
const f = (n: number): string => n.toFixed(5)

export type CloudView = { x: number; z: number; /** the radius now */ r: number; /** s since it began, and until it ends */ age: number; left: number }
type Cloud = CloudView & { on: boolean; id: string; seen: number; ended: number; turn: number; seed: number; born: number; bulge: number; bx: number; bz: number; ways: Float32Array }
type Way = (dx: number, dz: number, max: number) => number

/** where the lumps lie: part of the radius, angle, size over the radius, how fast it turns; the outer ones roll out and down */
const LAY = Array.from({ length: LUMPS }, (_, i) => {
  const ring = i < 1 ? 0 : i < 7 ? 1 : 2, n = [1, 6, 12][ring], k = i - [0, 1, 7][ring], h = Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1
  return { ring, at: [0, 0.4, 0.8][ring], a: ((k + 0.5 * ring + (h - 0.5) * 0.3) / n) * Math.PI * 2, size: [0.42, 0.38, 0.34][ring] * (0.92 + 0.16 * h), spin: (i % 2 ? 1 : -1) * (0.16 + 0.2 * h), h }
})
/** a round thing wastes less of the card's work than a square */
const OCTAGON = Array.from({ length: 8 }, (_, i) => [0, i, i + 1].flatMap((k, j) => (j ? [Math.cos((k - 0.5) * Math.PI / 4) * 1.0824, Math.sin((k - 0.5) * Math.PI / 4) * 1.0824, 0] : [0, 0, 0]))).flat()
const MAX = CLOUDS + CHURN * LUMPS

export class SiegeSmoke {
  readonly root = new THREE.Group()
  /** fewer, larger lumps: the same cover and the same edge */
  low = false
  private mesh: THREE.Mesh; private geo = new THREE.InstancedBufferGeometry()
  private at = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); private how = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4)
  private c: Cloud[] = Array.from({ length: CLOUDS }, () => ({ on: false, id: '', x: 0, z: 0, r: 0, age: 0, left: 0, seen: 0, ended: -1, turn: 0, seed: 0, born: 0, bulge: 0, bx: 0, bz: 0, ways: new Float32Array(WAYS) }))
  private ways = new Float32Array(WAYS * CLOUDS); private tex: THREE.DataTexture
  private u = { uMap: { value: null as THREE.Texture | null }, uWays: { value: null as THREE.Texture | null }, uC: { value: Array.from({ length: CLOUDS }, () => new THREE.Vector4()) }, uE: { value: Array.from({ length: CLOUDS }, () => new THREE.Vector4()) }, uN: { value: 0 }, uT: { value: 0 }, uSight: { value: new THREE.Vector4(0, 0, 2, 0) },
    uFold: { value: new THREE.Color('#5d6145') }, uMean: { value: new THREE.Color('#8b8f66') }, uTop: { value: new THREE.Color('#a9ab7c') }, uPale: { value: new THREE.Color('#a3a582') } }
  private n = 0; private t = 0; private in = false
  private cans: { x: number; z: number; turn: number; left: number; id: string }[] = []

  constructor(url: (u: string) => string = (u) => u) {
    const g = this.geo
    g.setAttribute('position', new THREE.Float32BufferAttribute(OCTAGON, 3))
    for (const [k, a] of [['at', this.at], ['how', this.how]] as const) { a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a) }
    g.instanceCount = 0
    this.tex = new THREE.DataTexture(this.ways, WAYS, CLOUDS, THREE.RedFormat, THREE.FloatType); this.tex.needsUpdate = true; this.u.uWays.value = this.tex
    if (typeof document !== 'undefined') { const t = new THREE.TextureLoader().load(url(SHEET)); t.colorSpace = THREE.NoColorSpace; t.anisotropy = 2; t.premultiplyAlpha = false; this.u.uMap.value = t }
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: this.u,
      // at: the floor under its middle (x, z), half its size, its turn. how: cloud; -1 the sheet on the floor, else which of the four pictures; strength
      vertexShader: `attribute vec4 at; attribute vec4 how; varying vec2 vG; varying vec2 vP; varying vec4 vH; varying vec2 vR; varying vec2 vD;
void main() { vP = position.xy; vH = how; vR = vec2(cos(at.w), sin(at.w)); vec2 o = position.xy * at.z;
 vG = at.xy + vec2(o.x, -o.y * (how.y < -.5 ? 1. : ${f(1 / Math.sin(CAMERA_DOWN))})); // a lump is as high as wide on the screen
 mat4 m = projectionMatrix * viewMatrix; gl_Position = m * vec4(vG.x, 0., vG.y, 1.); vD = vec2(gl_Position.z, (m * vec4(vG.x, 1., vG.y + ${f(ASIDE)}, 1.)).z - gl_Position.z); }`,
      fragmentShader: `uniform sampler2D uMap; uniform highp sampler2D uWays; uniform vec4 uC[${CLOUDS}]; uniform vec4 uE[${CLOUDS}]; uniform int uN; uniform float uT; uniform vec4 uSight; uniform vec3 uFold, uMean, uTop, uPale;
varying vec2 vG; varying vec2 vP; varying vec4 vH; varying vec2 vR; varying vec2 vD;
float h1(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h1(i), h1(i + vec2(1., 0.)), f.x), mix(h1(i + vec2(0., 1.)), h1(i + vec2(1., 1.)), f.x), f.y); }
// metres inside cloud i's edge (less than nothing: outside), its walls and its lumpy outline counted
float inside(int i, vec2 g, float rough) { vec2 d = g - uC[i].xy; float l = length(d); if (l > uC[i].z + .3) return -1.;
 float a = (atan(d.y, d.x) / 6.2831853 + .5) * ${WAYS}., k = floor(a), f = a - k; int j = int(k) % ${WAYS};
 return min(uC[i].z - rough * min(1., uC[i].z), mix(texelFetch(uWays, ivec2(j, i), 0).r, texelFetch(uWays, ivec2((j + 1) % ${WAYS}, i), 0).r, f)) - l; }
void main() {
 int me = int(vH.x + .5); bool sheet = vH.y < -.5; vec4 own = uE[me]; // holes, pale, bulge, seed
 float big = n2(vG * 1.5 + vec2(uT * .16, -uT * .11)), fine = n2(vG * 4.3 - vec2(uT * .12, uT * .2)), rough = .0 + .24 * big + .2 * fine - own.z * .25, e = -1., up = 0., mine = -1., other = -1.;
 for (int i = 0; i < ${CLOUDS}; i++) { if (i >= uN) break; if (uE[i].x > 0. && i != me) continue;
  float q = inside(i, vG, rough); e = max(e, q); if (i == me) mine = q; else if (uE[i].x <= 0.) other = max(other, q); if (q > -.05) { vec2 d = vG - uC[i].xy; up = max(up, sqrt(max(0., uC[i].z * uC[i].z - d.x * d.x)) - d.y); } }
 if (e <= 0.) discard;
 up = clamp(up * ${f(1 / ASIDE)}, 0., ${f(SMOKE_H)}); gl_FragDepth = (vD.x + vD.y * up) * .5 + .5;
 vec3 s; float a, fold; // its slope, its cover, how open its folds are
 if (sheet) { s = vec3((fine - .5) * 1.3, (big - .5) * 1.3, .7); fold = .1 + .5 * big + .3 * fine; a = .9; }
 else { vec2 p = vec2(vR.x * vP.x + vR.y * vP.y, -vR.y * vP.x + vR.x * vP.y); p += (vec2(fine, n2(vG * 3.7 + 9.)) - .5) * .16; if (max(abs(p.x), abs(p.y)) > 1.) discard; // the air pulls at it
  float w = vH.y; vec4 t = texture2D(uMap, (p * .497 + .5 + vec2(mod(w, 2.), floor(w * .5))) * .5, 2.2); vec2 q = t.xy * 2. - 1.; q = vec2(vR.x * q.x - vR.y * q.y, vR.y * q.x + vR.x * q.y); // it turns; the light doesn't
  s = normalize(vec3(q * .68 + vP * .7, .8)); fold = t.z * t.z * (.72 + .5 * fine) - .25 * dot(vP, vP); a = smoothstep(.12, .95, t.w - (fine - .4) * .5 * smoothstep(.45, .95, length(vP))) * vH.z; }
 vec2 o = (vG - uC[me].xy) / max(.3, uC[me].z); vec3 no = normalize(s + vec3(o.x, -o.y, 0.) * .42);
 float l = dot(no, vec3(-.47, .694, .545)) * .8 + .16, lit = l * (.42 + .72 * fold);
 // its edge: half see-through, and a thick curl, bright on top and dark under it
 float lip = smoothstep(.1, .34, e) * (1. - smoothstep(.42, .85, e)), under = 1. - smoothstep(0., .2, e);
 lit += lip * (.02 + .3 * fine) - under * .3 - (1. - smoothstep(.55, 1.15, e)) * smoothstep(.42, .8, e) * .14;
 vec3 c = mix(uFold * .8, uFold, smoothstep(-.1, .2, lit)); c = mix(c, uMean, smoothstep(.16, .52, lit)); c = mix(c, uTop, smoothstep(.56, 1.02, lit)); c = mix(c, uPale, own.y * .65);
 a *= mix(.25, 1., smoothstep(0., ${f(RIM)}, e + (fine - .5) * .3)) * smoothstep(0., .1, e);
 if (own.x > 0.) { mat2 m = mat2(.8, .6, -.6, .8); vec2 g = m * vG + (vec2(n2(vG * 2.3 + 5.), n2(vG * 2.3 - 8.)) - .5) * .9; float h = n2(g * 1.3 + own.w * 5.) * .5 + n2(m * g * 3.1 - own.w * 3.) * .3 + n2(g * 7.3) * .2; a *= smoothstep(own.x - .06, own.x + .5, h + .2 * (1. - own.x)) * (1. - .35 * own.x); } // at its end it is torn open all over
 a *= smoothstep(-1.7, -.9, mine - other); // well inside another cloud that one's lumps are enough
 a = min(1., (a - .14) * 1.2); if (a <= 0.) discard; // the last faint fringe of a lump costs a layer and can't be seen
 if (uSight.w > 0.) { float far = clamp((length(vG - uSight.xy) + (big - .5) * .3 - 1.) / (uSight.z + ${f(CLEAR_RIM)} - 1.), 0., 1.); a *= mix(1., sheet ? .2 + .8 * far : .05 + .95 * far * far, uSight.w); } // from inside: the same smoke, a quarter at his feet and thicker with every step; the sheet under the lumps keeps it without holes
 if (a < .01) discard; gl_FragColor = vec4(c, a);
#include <colorspace_fragment>
}` }))
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 15; this.mesh.visible = false; this.root.add(this.mesh)
  }

  /** One cloud, every frame while it is there. `way`: how far it gets in a direction before a wall, asked once. */
  set(id: string, v: CloudView, way?: Way): void {
    let c = this.c.find((q) => q.on && q.id === id)
    if (!c) {
      c = this.c.find((q) => !q.on) ?? this.c.reduce((a, b) => (a.born < b.born ? a : b)); this.n++
      Object.assign(c, { on: true, id, ended: -1, turn: 0, seed: (this.n * 2.399) % 6.283, born: this.n, bulge: 0 })
      for (let i = 0; i < WAYS; i++) { const a = (i / WAYS - 0.5) * Math.PI * 2; c.ways[i] = way ? way(Math.cos(a), Math.sin(a), FAR) : FAR }
      this.cans.push({ x: v.x, z: v.z, turn: c.seed, left: CAN_S, id })
    }
    if (c.ended >= 0) return
    c.x = v.x; c.z = v.z; c.r = v.r; c.age = v.age; c.left = v.left; c.seen = 0
    if (v.left <= 0) c.ended = 0
  }
  /** it ends now: from this frame on it hurts and hides nobody */
  end(id: string): void { const c = this.c.find((q) => q.on && q.id === id); if (c && c.ended < 0) c.ended = 0 }
  /** your own view from inside one: clear round (x, z) for `r` metres; null outside */
  sight(s: { x: number; z: number; r: number } | null): void { this.in = !!s; if (s) this.u.uSight.value.set(s.x, s.z, s.r, this.u.uSight.value.w) }
  /** a shove of air from (x, z) out to `r`: the cloud gives way at its edge and closes again. It shows nothing it hid. */
  push(x: number, z: number, r: number): void {
    for (const c of this.c) { if (!c.on || c.ended >= 0) continue; const dx = c.x - x, dz = c.z - z, l = Math.hypot(dx, dz); if (l > r + c.r) continue; c.bulge = 1e-4; c.bx = l > 0.1 ? dx / l : 0; c.bz = l > 0.1 ? dz / l : 0 }
  }
  /** is this place covered by a cloud that still hides? (the flash of a muzzle in there isn't drawn) */
  hides(x: number, z: number): boolean {
    for (const c of this.c) if (c.on && c.ended < 0) { const d = Math.hypot(x - c.x, z - c.z), i = Math.round((Math.atan2(z - c.z, x - c.x) / (Math.PI * 2) + 0.5) * WAYS) % WAYS; if (d < c.r - RIM && d < c.ways[i]) return true }
    return false
  }
  /** the spent cans, from a cloud's first moment until CAN_S after its end */
  eachCan(f: (x: number, z: number, turn: number) => void): void { for (const c of this.cans) f(c.x, c.z, c.turn) }
  get count(): number { let n = 0; for (const c of this.c) if (c.on) n++; return n }
  clear(): void { for (const c of this.c) c.on = false; this.cans.length = 0; this.in = false; this.u.uSight.value.w = 0; this.update(0) }

  update(dt: number): void {
    this.t = (this.t + dt) % 600; this.u.uT.value = this.t
    const w = this.u.uSight.value; w.w += Math.max(-dt / 0.2, Math.min(dt / 0.2, (this.in ? 1 : 0) - w.w))
    for (let i = this.cans.length - 1; i >= 0; i--) { const k = this.cans[i]; if (!this.c.some((c) => c.on && c.id === k.id && c.ended < 0) && (k.left -= dt) <= 0) this.cans.splice(i, 1) }
    let m = 0; const live = this.live; live.length = 0
    const A = this.at.array as Float32Array, H = this.how.array as Float32Array
    const put = (x: number, z: number, s: number, turn: number, c: number, pic: number, a: number) => { const o = m++ * 4; A[o] = x; A[o + 1] = z; A[o + 2] = s; A[o + 3] = turn; H[o] = c; H[o + 1] = pic; H[o + 2] = a }
    for (const c of this.c) {
      if (!c.on) continue
      if (c.ended >= 0) c.ended += dt
      else { c.seen += dt; if (c.seen > 0.12) { if (c.left < 0.4) c.ended = 0; else { c.on = false; continue } } } // not told of any more: over, or out of sight
      if (c.ended > RAGS_S) { c.on = false; continue }
      const slow = c.ended >= 0 ? 1 : 1 - Math.min(1, Math.max(0, c.left / SLOW_S)), i = live.length
      c.turn += dt * (1 - 0.8 * slow); live.push(c)
      if (c.bulge) { c.bulge += dt; if (c.bulge > 0.6) c.bulge = 0 }
      const b = c.bulge ? Math.sin(Math.min(1, c.bulge / 0.12) * Math.PI / 2) * (1 - Math.min(1, Math.max(0, (c.bulge - 0.12) / 0.48)) ** 2) : 0
      this.u.uC.value[i].set(c.x, c.z, c.r + 0.02, 0)
      // at once plainly open, then less and less of it
      const hole = c.ended < 0 ? 0 : c.ended < HOLES_S ? 0.32 + 0.16 * (c.ended / HOLES_S) : 0.48 + 0.34 * ((c.ended - HOLES_S) / (RAGS_S - HOLES_S))
      this.u.uE.value[i].set(hole, slow, b, c.seed); this.ways.set(c.ways, i * WAYS)
    }
    this.u.uN.value = live.length; if (live.length) this.tex.needsUpdate = true
    live.forEach((c, i) => put(c.x, c.z, c.r + 0.3, 0, i, -1, 1))
    const fresh = live.length > CHURN ? live.map((c) => c.born).sort((a, b) => b - a)[CHURN - 1] : 0, from = m
    live.forEach((c, i) => {
      if (c.born < fresh) return
      const b = this.u.uE.value[i].z, sink = c.ended > 0 ? c.ended / RAGS_S : 0
      LAY.forEach((l, j) => {
        if (this.low && l.ring && j % 2) return
        const u = l.ring === 2 ? (c.turn / 2.6 + l.h * 7) % 1 : 0.5, at = (l.ring === 2 ? 0.68 + 0.24 * u : l.at + 0.03 * Math.sin(c.turn * 1.1 + j)) * c.r, a = l.a + c.seed + (l.ring === 1 ? c.turn * 0.05 : 0)
        const s = l.size * c.r * (this.low && l.ring ? 1.35 : 1) * (1 + 0.06 * Math.sin(c.turn * 1.7 + j * 2)) * (l.ring === 2 ? 0.82 + 0.3 * u : 1) * (1 - 0.25 * sink), k = l.ring === 2 ? Math.min(1, u / 0.2) * Math.min(1, (1 - u) / 0.25) : 1
        const x = Math.cos(a) * at, z = Math.sin(a) * at, side = Math.max(0, 1 - Math.abs(x * c.bx + z * c.bz + c.r) / (c.r * 1.4)) // those nearest the shove give way most
        put(c.x + x + c.bx * b * 0.45 * side, c.z + z + c.bz * b * 0.45 * side + sink * 0.25, s, c.seed + j * 1.7 + c.turn * l.spin * (l.ring === 2 ? 2.2 : 1), i, j % 4, 0.94 * k)
      })
    })
    this.sort(from, m)
    this.geo.instanceCount = m; this.mesh.visible = m > 0
    if (m) this.at.needsUpdate = this.how.needsUpdate = true
  }
  private live: Cloud[] = []; private order: number[] = []; private copyA = new Float32Array(MAX * 4); private copyH = new Float32Array(MAX * 4)
  /** the ones farther up the screen first, whosever cloud they are in */
  private sort(from: number, to: number): void {
    const A = this.at.array as Float32Array, H = this.how.array as Float32Array, o = this.order; o.length = 0
    for (let i = from; i < to; i++) o.push(i)
    o.sort((a, b) => A[a * 4 + 1] - A[b * 4 + 1]); this.copyA.set(A); this.copyH.set(H)
    o.forEach((s, k) => { const d = (from + k) * 4; for (let q = 0; q < 4; q++) { A[d + q] = this.copyA[s * 4 + q]; H[d + q] = this.copyH[s * 4 + q] } })
  }
  dispose(): void { this.geo.dispose(); this.tex.dispose(); this.u.uMap.value?.dispose(); (this.mesh.material as THREE.Material).dispose(); this.root.removeFromParent() }
}
