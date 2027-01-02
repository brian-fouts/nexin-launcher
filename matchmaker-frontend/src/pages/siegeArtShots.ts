// Nexin Siege's rifle fire (docs/art/nexin-siege.md "Shots and effects"): a warm streak with a bright core and a dark
// edge, at least 3 x 12 px at 1280 x 720, whose front is the bullet's real place; a muzzle flash of two frames; sparks on
// metal, a small dark spray on a soldier. Everything from two fixed pools: nothing is allocated while it runs.
import * as THREE from 'three'

export const STREAK = { length: 0.62, width: 0.115, speed: 11 } as const
export const FLASH_S = 2 / 60
const BULLETS = 48, BITS = 160

export class SiegeShots {
  readonly root = new THREE.Group()
  private edge: THREE.InstancedMesh; private core: THREE.InstancedMesh; private bits: THREE.InstancedMesh; private flash: THREE.Mesh[] = []
  // x, y, z, dx, dz, way left, way gone
  private b = new Float32Array(BULLETS * 7); private bn = 0
  // x, y, z, vx, vy, vz, age, life, size, colour
  private p = new Float32Array(BITS * 10); private pi = 0
  private flashes: { x: number; y: number; z: number; a: number; t: number }[] = []
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private e = new THREE.Euler(); private s = new THREE.Vector3(); private v = new THREE.Vector3()
  private seed = 1

  constructor() {
    const mat = (c: string, order: number) => { const k = new THREE.MeshBasicMaterial({ color: c, depthTest: false, transparent: true }); k.userData.order = order; return k }
    const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
    // the streak: a needle, pointed at the back
    const needle = new THREE.BufferGeometry(); needle.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0.36, 0.5, 0, 0.36, 0, 0, 0.5, -0.5, 0, 0.36, 0.28, 0, -0.5, 0.5, 0, 0.36, -0.5, 0, 0.36, -0.28, 0, -0.5, 0.28, 0, -0.5], 3))
    const inst = (g: THREE.BufferGeometry, c: string, n: number, order: number) => { const i = new THREE.InstancedMesh(g, mat(c, order), n); i.renderOrder = order; i.frustumCulled = false; i.count = 0; this.root.add(i); return i }
    this.edge = inst(needle, '#2a1c0c', BULLETS, 20); this.core = inst(needle, '#ffe2a0', BULLETS, 21); this.bits = inst(flat, '#ffffff', BITS, 19)
    for (const k of [this.edge, this.core]) (k.material as THREE.Material).side = THREE.DoubleSide
    this.bits.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(BITS * 3), 3)
    const star = new THREE.BufferGeometry(); star.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.62, 0.11, 0, 0.1, -0.11, 0, 0.1, 0.34, 0, 0.3, 0.1, 0, -0.02, 0, 0, 0.14, -0.34, 0, 0.3, 0, 0, 0.14, -0.1, 0, -0.02], 3))
    for (let i = 0; i < 4; i++) { const f = new THREE.Mesh(star, mat('#fff3cf', 22)); (f.material as THREE.Material).side = THREE.DoubleSide; f.renderOrder = 22; f.visible = false; this.root.add(f); this.flash.push(f) }
  }
  private r(): number { this.seed = (Math.imul(this.seed, 1103515245) + 12345) & 0x7fffffff; return this.seed / 0x7fffffff }

  /** fires from the muzzle along (dx, dz), `way` metres until it hits something */
  fire(x: number, y: number, z: number, dx: number, dz: number, way: number): void {
    const l = Math.hypot(dx, dz) || 1, o = (this.bn++ % BULLETS) * 7
    this.b.set([x, y, z, dx / l, dz / l, way, 0], o); this.flashes.push({ x, y, z, a: Math.atan2(dx, dz), t: 0 }); if (this.flashes.length > 4) this.flashes.shift()
  }
  /** sparks off steel, or the small dark spray off a soldier, flying along (dx, dz) */
  spray(x: number, y: number, z: number, dx: number, dz: number, kind: 'spark' | 'blood'): void {
    const n = kind === 'spark' ? 6 : 8
    for (let i = 0; i < n; i++) { const a = Math.atan2(dx, dz) + (this.r() - 0.5) * (kind === 'spark' ? 2.4 : 1.1), v = (kind === 'spark' ? 3 : 1.6) * (0.4 + this.r()), o = (this.pi++ % BITS) * 10; this.p.set([x, y, z, Math.sin(a) * v, 1 + this.r() * 1.6, Math.cos(a) * v, 0, (kind === 'spark' ? 0.16 : 0.34) * (0.6 + this.r() * 0.6), kind === 'spark' ? 0.06 : 0.08 + this.r() * 0.05, kind === 'spark' ? 1 : 2], o) }
  }
  clear(): void { this.b.fill(0); this.p.fill(0); this.flashes.length = 0; this.update(0) }

  /** `onHit` is told where a bullet ended */
  update(dt: number, onHit?: (x: number, y: number, z: number, dx: number, dz: number) => void): void {
    let n = 0
    for (let i = 0; i < BULLETS; i++) {
      const o = i * 7, b = this.b
      if (b[o + 5] <= 0) continue
      const d = Math.min(STREAK.speed * dt, b[o + 5]); b[o] += b[o + 3] * d; b[o + 2] += b[o + 4] * d; b[o + 5] -= d; b[o + 6] += d
      if (b[o + 5] <= 1e-6) { b[o + 5] = 0; onHit?.(b[o], b[o + 1], b[o + 2], b[o + 3], b[o + 4]); continue }
      const len = Math.min(STREAK.length, Math.max(0.12, b[o + 6])), x = b[o] - (b[o + 3] * len) / 2, z = b[o + 2] - (b[o + 4] * len) / 2 // the front is the real place
      this.q.setFromEuler(this.e.set(0, Math.atan2(b[o + 3], b[o + 4]), 0))
      this.edge.setMatrixAt(n, this.m.compose(this.v.set(x, b[o + 1], z), this.q, this.s.set(STREAK.width + 0.07, 1, len + 0.08)))
      this.core.setMatrixAt(n, this.m.compose(this.v, this.q, this.s.set(STREAK.width, 1, len))); n++
    }
    this.edge.count = this.core.count = n; this.edge.instanceMatrix.needsUpdate = this.core.instanceMatrix.needsUpdate = true
    let k = 0
    for (let i = 0; i < BITS; i++) {
      const o = i * 10, p = this.p
      if (p[o + 7] <= 0 || (p[o + 6] += dt) > p[o + 7]) continue
      p[o] += p[o + 3] * dt; p[o + 1] = Math.max(0.03, p[o + 1] + p[o + 4] * dt); p[o + 2] += p[o + 5] * dt; p[o + 4] -= 9 * dt
      const s = p[o + 8] * (1 - 0.6 * (p[o + 6] / p[o + 7]))
      this.bits.setMatrixAt(k, this.m.compose(this.v.set(p[o], p[o + 1], p[o + 2]), this.q.setFromEuler(this.e.set(0, Math.atan2(p[o + 3], p[o + 5]), 0)), this.s.set(s, 1, s * (p[o + 9] === 1 ? 2.2 : 1.3))))
      this.bits.instanceColor!.setXYZ(k, p[o + 9] === 1 ? 1 : 0.07, p[o + 9] === 1 ? 0.72 : 0.006, p[o + 9] === 1 ? 0.3 : 0.005); k++
    }
    this.bits.count = k; this.bits.instanceMatrix.needsUpdate = true; this.bits.instanceColor!.needsUpdate = true
    this.flash.forEach((f, i) => { const q = this.flashes[i]; f.visible = !!q && q.t < FLASH_S; if (!q) return; f.position.set(q.x, q.y, q.z); f.rotation.y = q.a; f.scale.setScalar(0.9 + 0.3 * (i % 2)); q.t += dt })
    while (this.flashes.length && this.flashes[0].t > FLASH_S) this.flashes.shift()
  }
  dispose(): void { for (const o of this.root.children) { const m = o as THREE.Mesh; m.geometry.dispose(); (m.material as THREE.Material).dispose() } this.root.removeFromParent() }
}
