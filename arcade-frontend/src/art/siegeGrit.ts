// Loose ground in The Diggings (docs/art/nexin-siege.md "Coming up, warning, dying"): small stones that hop, roll and lie,
// and low brown dust under everybody, gone within a second. Two fixed pools, two draw calls; nothing is made while it runs.
import * as THREE from 'three'

export const STONES = 160, DUSTS = 120
const UP_SCREEN = 1 / Math.tan(Math.PI / 3)

export class SiegeGrit {
  readonly root = new THREE.Group()
  private stones: THREE.InstancedMesh; private dust: THREE.Mesh; private at: THREE.InstancedBufferAttribute; private look: THREE.InstancedBufferAttribute
  // x, y, z, vx, vy, vz, turn, spin, size, age, life, floor
  private s = new Float32Array(STONES * 12); private si = 0
  // x, z, size, grow, alpha, age, life, vx, vz, height, rise
  private d = new Float32Array(DUSTS * 11); private di = 0
  private seed = 9
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private e = new THREE.Euler(); private p = new THREE.Vector3(); private k = new THREE.Vector3()
  /** is there a hole here? stones roll into it */
  hole: ((x: number, z: number) => boolean) | null = null

  constructor() {
    const g = new THREE.DodecahedronGeometry(0.5, 0), a = g.getAttribute('position')
    for (let i = 0; i < a.count; i++) a.setXYZ(i, a.getX(i) * 1.15, a.getY(i) * 0.7, a.getZ(i) * (0.8 + 0.25 * Math.sin(i * 2.4)))
    g.computeVertexNormals()
    this.stones = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: '#8a7d6c', roughness: 0.95, metalness: 0, flatShading: true }), STONES); this.stones.count = 0
    const q = new THREE.InstancedBufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -1, 1, 0, 1, 1, 0, -1, -1, 0, -1, -1, 0, 1, 1, 0, 1], 3))
    this.at = new THREE.InstancedBufferAttribute(new Float32Array(DUSTS * 4), 4); this.look = new THREE.InstancedBufferAttribute(new Float32Array(DUSTS), 1)
    this.at.setUsage(THREE.DynamicDrawUsage); this.look.setUsage(THREE.DynamicDrawUsage); q.setAttribute('at', this.at); q.setAttribute('look', this.look); q.instanceCount = 0
    this.dust = new THREE.Mesh(q, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      vertexShader: 'attribute vec4 at; attribute float look; varying vec2 vP; varying float vA; varying float vS; void main() { vP = position.xz; vA = look; vS = at.w; gl_Position = projectionMatrix * viewMatrix * vec4(at.x + position.x * at.z, .05, at.y + position.z * at.z, 1.); }',
      fragmentShader: `varying vec2 vP; varying float vA; varying float vS;
float h1(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h1(i), h1(i + vec2(1., 0.)), f.x), mix(h1(i + vec2(0., 1.)), h1(i + vec2(1., 1.)), f.x), f.y); }
void main() { float n = n2(vP * 2.1 + vS) * .65 + n2(vP * 5.3 - vS) * .35, r = length(vP) + (n - .5) * .7, a = vA * (1. - smoothstep(.15, .95, r)) * (.55 + .6 * n); if (a < .01) discard; gl_FragColor = vec4(mix(vec3(.19, .145, .10), vec3(.30, .245, .185), n), a);
#include <colorspace_fragment>
}` })); this.dust.renderOrder = 3
    for (const o of [this.stones, this.dust]) { o.frustumCulled = false; this.root.add(o) }
    this.stones.castShadow = false; this.stones.receiveShadow = true
  }
  private r(): number { this.seed = (Math.imul(this.seed, 1103515245) + 12345) & 0x7fffffff; return this.seed / 0x7fffffff }
  /** a cloud `size` metres across at (x, z), `h` metres up, drifting (vx, vz) */
  puff(x: number, z: number, size: number, alpha = 0.4, life = 0.6, h = 0, vx = 0, vz = 0): void { this.d.set([x, z, size * (0.8 + 0.4 * this.r()), 0.7, alpha, 0, life * (0.8 + 0.4 * this.r()), vx, vz, h, 0.2], (this.di++ % DUSTS) * 11) }
  /** a stone thrown from (x, y, z) at (vx, vy, vz) */
  stone(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life = 1.6): void { this.s.set([x, y, z, vx, vy, vz, this.r() * 6, (this.r() - 0.5) * 22, size, 0, life * (0.7 + 0.6 * this.r()), 0], (this.si++ % STONES) * 12) }
  /** `n` stones and a cloud thrown out from (x, z), mostly along (dx, dz) */
  kick(x: number, z: number, dx: number, dz: number, n: number, v = 1.4, size = 0.05): void {
    for (let i = 0; i < n; i++) { const a = this.r() * 6.283, k = v * (0.4 + this.r()); this.stone(x + (this.r() - 0.5) * 0.3, 0.06, z + (this.r() - 0.5) * 0.3, dx * k + Math.cos(a) * k * 0.5, 1 + this.r() * 1.6, dz * k + Math.sin(a) * k * 0.5, size * (0.6 + 0.8 * this.r())) }
    this.puff(x, z, 0.22 + 0.06 * n, 0.34, 0.6, 0, dx * 0.5, dz * 0.5)
  }
  clear(): void { this.s.fill(0); this.d.fill(0); this.update(0) }
  update(dt: number): void {
    let n = 0
    const s = this.s, d = this.d
    for (let i = 0; i < STONES; i++) {
      const o = i * 12
      if (s[o + 10] <= 0 || (s[o + 9] += dt) > s[o + 10]) { s[o + 10] = 0; continue }
      const deep = this.hole?.(s[o], s[o + 2]) ? -1.1 : 0
      s[o + 4] -= 9.8 * dt; s[o] += s[o + 3] * dt; s[o + 1] += s[o + 4] * dt; s[o + 2] += s[o + 5] * dt; s[o + 6] += s[o + 7] * dt
      const r = s[o + 8] * 0.3
      if (s[o + 1] < deep + r) { s[o + 1] = deep + r; if (s[o + 4] < 0) s[o + 4] *= -0.3; const k = Math.exp(-dt * 6); s[o + 3] *= k; s[o + 5] *= k; s[o + 7] *= k }
      const f = Math.min(1, (s[o + 10] - s[o + 9]) / 0.25)
      this.stones.setMatrixAt(n++, this.m.compose(this.p.set(s[o], s[o + 1], s[o + 2]), this.q.setFromEuler(this.e.set(s[o + 6], s[o + 6] * 0.7, 0)), this.k.setScalar(s[o + 8] * f)))
    }
    this.stones.count = n; this.stones.visible = n > 0; this.stones.instanceMatrix.needsUpdate = n > 0
    const A = this.at.array as Float32Array, L = this.look.array as Float32Array; let c = 0
    for (let i = 0; i < DUSTS; i++) {
      const o = i * 11
      if (d[o + 6] <= 0 || (d[o + 5] += dt) > d[o + 6]) { d[o + 6] = 0; continue }
      const u = d[o + 5] / d[o + 6], k = Math.exp(-dt * 3); d[o] += d[o + 7] * dt; d[o + 1] += d[o + 8] * dt; d[o + 7] *= k; d[o + 8] *= k
      A[c * 4] = d[o]; A[c * 4 + 1] = d[o + 1] - (d[o + 9] + d[o + 10] * u) * UP_SCREEN; A[c * 4 + 2] = d[o + 2] * (0.55 + d[o + 3] * Math.sqrt(u)); A[c * 4 + 3] = i * 3.7; L[c++] = d[o + 4] * Math.min(1, u * 8) * (1 - u) ** 1.3
    }
    ;(this.dust.geometry as THREE.InstancedBufferGeometry).instanceCount = c; this.dust.visible = c > 0; this.at.needsUpdate = this.look.needsUpdate = c > 0
  }
  dispose(): void { for (const o of [this.stones, this.dust]) { o.geometry.dispose(); (o.material as THREE.Material).dispose() } this.root.removeFromParent() }
}
