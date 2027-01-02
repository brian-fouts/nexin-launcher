// The Slinger's lump on its way and where it lands (docs/art/nexin-siege.md "Bug Hunt"): pale wet clay with a dark edge as
// wide as a pixel, tumbling, its shadow under it, then a flat splat that dries in five seconds. Two draw calls and a shadow,
// fixed pools, nothing is made while it runs. The game says where each lump is; it may also let this fly one by itself.
import * as THREE from 'three'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'

export const LUMPS = 16, DROPS = 48, SPLATS = 24
/** m, m/s, m, and s a splat lies there */
export const LUMP = { size: 0.4, speed: 10, reach: 13, dry: 5 } as const
/** m: where it comes down in the end */
const LOW = 0.2
/** how high it is after `s` metres of a throw `reach` metres long that began `from` metres up: a flat arc, as a thing thrown hard */
export const lumpHeight = (s: number, reach: number, from: number): number => { const k = Math.min(1, Math.max(0, s / Math.max(0.5, reach))); return from + (LOW - from) * k * k + Math.min(0.5, reach * 0.045) * 4 * k * (1 - k) * 0.5 }

type Lump = { id: string; x: number; z: number; h: number; vx: number; vz: number; t: number; seen: boolean; own: number; gone: number; from: number }
const PALE = new THREE.Color('#d2bd98')

export class SiegeLumps {
  readonly root = new THREE.Group()
  /** a lump that flew by itself came down */
  onLand: (id: string, x: number, z: number) => void = () => {}
  private body: THREE.InstancedMesh; private splat: THREE.Mesh; private at: THREE.InstancedBufferAttribute; private look: THREE.InstancedBufferAttribute
  private all = new Map<string, Lump>()
  private d = new Float32Array(DROPS * 9); private di = 0 // x y z vx vy vz size age life
  private s = new Float32Array(SPLATS * 5); private si = 0 // x z turn size age, age -1: none
  private n = 7
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private e = new THREE.Euler(); private p = new THREE.Vector3(); private k = new THREE.Vector3()

  constructor() {
    const ball = new THREE.IcosahedronGeometry(0.5, 1); ball.deleteAttribute('normal'); ball.deleteAttribute('uv'); const g = mergeVertices(ball, 1e-3), a = g.getAttribute('position')
    for (let i = 0; i < a.count; i++) { const x = a.getX(i), y = a.getY(i), z = a.getZ(i), w = 1 + 0.10 * Math.sin(x * 9 + y * 5) + 0.09 * Math.sin(z * 11 - x * 4); a.setXYZ(i, x * w, y * w * 0.92, z * w) }
    g.computeVertexNormals()
    const clay = new THREE.MeshStandardMaterial({ color: PALE, roughness: 0.45, metalness: 0 })
    clay.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', ' outgoingLight *= mix(.10, 1., smoothstep(.42, .64, normalize(vNormal).z));\n#include <opaque_fragment>') } // the camera looks along z: where it turns away is the edge
    clay.customProgramCacheKey = () => 'siege-lump'
    this.body = new THREE.InstancedMesh(g, clay, LUMPS + DROPS); this.body.count = 0; this.body.castShadow = true; this.body.receiveShadow = false
    const q = new THREE.InstancedBufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -1, 1, 0, 1, 1, 0, -1, -1, 0, -1, -1, 0, 1, 1, 0, 1], 3))
    this.at = new THREE.InstancedBufferAttribute(new Float32Array(SPLATS * 4), 4); this.look = new THREE.InstancedBufferAttribute(new Float32Array(SPLATS * 2), 2); q.setAttribute('at', this.at); q.setAttribute('look', this.look); q.instanceCount = 0
    this.splat = new THREE.Mesh(q, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      vertexShader: 'attribute vec4 at; attribute vec2 look; varying vec2 vP; varying vec3 vL; void main() { vP = position.xz; vL = vec3(look, at.w); float c = cos(at.w), s = sin(at.w); vec2 p = mat2(c, s, -s, c) * position.xz * at.z; gl_Position = projectionMatrix * viewMatrix * vec4(at.x + p.x, .03, at.y + p.y, 1.); }',
      // vL: how dry, how much is left, its turn
      fragmentShader: `varying vec2 vP; varying vec3 vL; float h1(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5); } float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h1(i), h1(i + vec2(1., 0.)), f.x), mix(h1(i + vec2(0., 1.)), h1(i + 1.), f.x), f.y); }
void main() { float a = atan(vP.y, vP.x), r = length(vP), arm = .34 + .44 * n2(vec2(sin(a), cos(a)) * 2.3 + vL.z * 3.) + .24 * n2(vec2(sin(a), cos(a)) * 5. + vL.z * 7.), e = r / (arm * mix(.55, 1., vL.y)), n = n2(vP * 5. + vL.z);
 float crack = smoothstep(.06, .0, abs(n2(vP * 4. + vL.z * 2.) - .5)) * vL.x; if (e > 1.) discard;
 vec3 c = mix(vec3(.19, .145, .092), vec3(.31, .255, .185), vL.x) * (.82 + .34 * n) * (1. - .55 * crack); c *= mix(.16, 1., smoothstep(1., .86, e)); gl_FragColor = vec4(c, smoothstep(0., .8, vL.y)); // dry, it draws together and goes over into the ground's own colour
#include <colorspace_fragment>
}` })); this.splat.renderOrder = 1
    for (const o of [this.body, this.splat]) { o.frustumCulled = false; this.root.add(o) }
  }
  private r(): number { this.n = (Math.imul(this.n, 1103515245) + 12345) & 0x7fffffff; return this.n / 0x7fffffff }
  private get(id: string): Lump | null { let l = this.all.get(id); if (!l) { if (this.all.size >= LUMPS) return null; l = { id, x: 0, z: 0, h: 1, vx: 0, vz: 0, t: this.r() * 6, seen: true, own: 0, gone: 0, from: 1 }; this.all.set(id, l) } return l }
  /** the game's word, every frame: where it is, how high, how fast */
  set(id: string, x: number, z: number, h: number, vx: number, vz: number): void { const l = this.get(id); if (l) { l.x = x; l.z = z; l.h = h; l.vx = vx; l.vz = vz; l.own = 0 } }
  /** let it fly by itself from (x, h, z) to (tx, tz) at the game's speed */
  fly(id: string, x: number, h: number, z: number, tx: number, tz: number): void { const l = this.get(id); if (!l) return; const d = Math.hypot(tx - x, tz - z) || 1; l.x = x; l.z = z; l.h = l.from = h; l.vx = ((tx - x) / d) * LUMP.speed; l.vz = ((tz - z) / d) * LUMP.speed; l.own = d; l.gone = 0 }
  /** it hit something at (x, z), `h` up: it bursts, and on the ground leaves its splat */
  land(id: string, x: number, z: number, h = 0): void {
    const l = this.all.get(id), vx = (l?.vx ?? 0) * 0.16, vz = (l?.vz ?? 0) * 0.16; this.all.delete(id)
    this.s.set([x + vx * 0.06, z + vz * 0.06, this.r() * 6.28, 0.52 + 0.1 * this.r(), 0.0001], (this.si++ % SPLATS) * 5)
    for (let i = 0; i < 7; i++) { const a = this.r() * 6.28, v = 0.7 + 1.5 * this.r(); this.d.set([x, h + 0.1, z, Math.sin(a) * v + vx, 1.2 + 1.8 * this.r(), Math.cos(a) * v + vz, 0.06 + 0.07 * this.r(), 0, 0.5 + 0.4 * this.r()], (this.di++ % DROPS) * 9) }
  }
  get count(): number { return this.all.size }
  clear(): void { this.all.clear(); this.d.fill(0); this.s.fill(0) }
  update(dt: number): void {
    let n = 0
    for (const l of this.all.values()) {
      l.t += dt
      if (l.own) { l.x += l.vx * dt; l.z += l.vz * dt; l.gone += LUMP.speed * dt; l.h = lumpHeight(l.gone, l.own, l.from); if (l.gone >= l.own) { this.land(l.id, l.x, l.z); this.onLand(l.id, l.x, l.z); continue } }
      // it rolls forward about the axis across its way
      const a = Math.atan2(l.vx, l.vz); this.body.setMatrixAt(n++, this.m.compose(this.p.set(l.x, l.h, l.z), this.q.setFromEuler(this.e.set(l.t * 9, a, l.t * 2.3, 'YXZ')), this.k.setScalar(LUMP.size)))
    }
    const d = this.d, s = this.s
    for (let o = 0; o < d.length; o += 9) {
      if (d[o + 8] <= 0) continue
      if ((d[o + 7] += dt) > d[o + 8]) { d[o + 8] = 0; continue }
      d[o + 4] -= 9.8 * dt; d[o] += d[o + 3] * dt; d[o + 1] += d[o + 4] * dt; d[o + 2] += d[o + 5] * dt; if (d[o + 1] < 0.02) { d[o + 1] = 0.02; d[o + 3] = d[o + 4] = d[o + 5] = 0 }
      this.body.setMatrixAt(n++, this.m.compose(this.p.set(d[o], d[o + 1], d[o + 2]), this.q.setFromEuler(this.e.set(d[o + 7] * 11, o, 0)), this.k.setScalar(d[o + 6] * Math.min(1, (d[o + 8] - d[o + 7]) / 0.15))))
    }
    this.body.count = n; this.body.visible = n > 0; if (n) this.body.instanceMatrix.needsUpdate = true
    let c = 0
    for (let o = 0; o < s.length; o += 5) {
      if (!s[o + 4]) continue
      const t = (s[o + 4] += dt); if (t > LUMP.dry) { s[o + 4] = 0; continue }
      this.at.setXYZW(c, s[o], s[o + 1], s[o + 3] * Math.min(1, 0.45 + t * 6), s[o + 2]); this.look.setXY(c++, Math.min(1, t / (LUMP.dry * 0.6)), Math.min(1, (LUMP.dry - t) / 1.2))
    }
    ;(this.splat.geometry as THREE.InstancedBufferGeometry).instanceCount = c; this.splat.visible = c > 0; if (c) this.at.needsUpdate = this.look.needsUpdate = true
  }
  dispose(): void { for (const o of [this.body, this.splat]) { o.geometry.dispose(); (o.material as THREE.Material).dispose() } this.body.dispose(); this.root.removeFromParent() }
}
