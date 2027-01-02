// What a shot does to a big creature of The Diggings (docs/art/nexin-siege.md "Coming up, warning, dying"): on plate a dull
// spark and pale chips that fly back at the shooter, on hide a small dark spray that goes on with the shot. So the player sees
// at once whether it hurt. One pool, one draw call; nothing is made while it runs.
import * as THREE from 'three'

export const BITS = 96
/** s: the spark is gone, a chip, a drop */
export const SPARK_S = 0.1, CHIP_S = 0.5, SPRAY_S = 0.35
const SPARK = new THREE.Color('#e0ae6a'), CHIP = new THREE.Color('#c6ccd0'), SPRAY = new THREE.Color('#4d3a24')

export class SiegePlateHits {
  readonly mesh: THREE.InstancedMesh
  // x, y, z, vx, vy, vz, width, length, age, life, turn, spin
  private b = new Float32Array(BITS * 12); private kind = new Uint8Array(BITS); private i = 0; private seed = 5
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private p = new THREE.Vector3(); private k = new THREE.Vector3(); private d = new THREE.Vector3(); private e = new THREE.Euler()
  constructor() {
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.5, 1), new THREE.MeshBasicMaterial(), BITS); this.mesh.count = 0; this.mesh.visible = false; this.mesh.frustumCulled = false
    for (let i = 0; i < BITS; i++) this.mesh.setColorAt(i, CHIP)
  }
  private r(): number { this.seed = (Math.imul(this.seed, 1103515245) + 12345) & 0x7fffffff; return this.seed / 0x7fffffff }
  private add(kind: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, w: number, l: number, life: number): void { const i = this.i++ % BITS; this.kind[i] = kind; this.b.set([x, y, z, vx, vy, vz, w, l, 0, life, this.r() * 6, (this.r() - 0.5) * 30], i * 12) }
  /** a shot that flew along (dx, dz) struck plate at (x, y, z) */
  plate(x: number, y: number, z: number, dx: number, dz: number): void {
    for (let i = 0; i < 4; i++) { const a = (i - 1.5) * 0.55 + (this.r() - 0.5) * 0.3, c = Math.cos(a), s = Math.sin(a); this.add(0, x, y, z, (-dx * c + dz * s) * 3, 1.2 + this.r(), (-dz * c - dx * s) * 3, 0.035, 0.2 + 0.12 * this.r(), SPARK_S) }
    for (let i = 0; i < 6; i++) { const a = (this.r() - 0.5) * 2.2, c = Math.cos(a), s = Math.sin(a), v = 1.2 + 1.6 * this.r(); this.add(1, x, y, z, (-dx * c + dz * s) * v, 1.2 + 1.6 * this.r(), (-dz * c - dx * s) * v, 0.04 + 0.04 * this.r(), 0.07, CHIP_S) }
  }
  /** it struck hide */
  hide(x: number, y: number, z: number, dx: number, dz: number): void {
    for (let i = 0; i < 7; i++) { const a = (this.r() - 0.5) * 1.5, c = Math.cos(a), s = Math.sin(a), v = 0.8 + 1.8 * this.r(); this.add(2, x, y, z, (dx * c + dz * s) * v, 0.8 + 1.4 * this.r(), (dz * c - dx * s) * v, 0.045 + 0.035 * this.r(), 0.07, SPRAY_S) }
  }
  clear(): void { this.b.fill(0); this.update(0) }
  update(dt: number): void {
    const b = this.b; let n = 0
    for (let i = 0; i < BITS; i++) {
      const o = i * 12, life = b[o + 9]
      if (life <= 0 || (b[o + 8] += dt) > life) { b[o + 9] = 0; continue }
      const u = b[o + 8] / life, kind = this.kind[i]
      if (kind) b[o + 4] -= 9.8 * dt
      b[o] += b[o + 3] * dt; b[o + 1] = Math.max(0.02, b[o + 1] + b[o + 4] * dt); b[o + 2] += b[o + 5] * dt; b[o + 10] += b[o + 11] * dt
      if (kind) this.q.setFromEuler(this.e.set(b[o + 10], b[o + 10] * 0.6, 0)); else this.q.setFromUnitVectors(Z, this.d.set(b[o + 3], b[o + 4], b[o + 5]).normalize())
      const f = kind ? Math.min(1, (1 - u) * 3) : 1 - u
      this.mesh.setMatrixAt(n, this.m.compose(this.p.set(b[o], b[o + 1], b[o + 2]), this.q, this.k.set(b[o + 6] * f, b[o + 6] * f, b[o + 7] * f))); this.mesh.setColorAt(n++, kind === 0 ? SPARK : kind === 1 ? CHIP : SPRAY)
    }
    this.mesh.count = n; this.mesh.visible = n > 0; this.mesh.instanceMatrix.needsUpdate = n > 0; if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = n > 0
  }
  dispose(): void { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh.dispose(); this.mesh.removeFromParent() }
}
const Z = new THREE.Vector3(0, 0, 1)
