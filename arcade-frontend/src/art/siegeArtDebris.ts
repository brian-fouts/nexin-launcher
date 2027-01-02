// Nexin Siege: what a blast or a pulse throws up (docs/art/nexin-siege.md A2, A4): clods of earth, torn flakes of steel
// and grit. They go up, come down and lie for a moment; none of it is orange, because only what is orange hurts. Fixed
// pool, one draw call.
import * as THREE from 'three'

export const CHUNKS = 160
/** earth's clods, steel's flakes, and the paler grit the air takes along: two tones each */
const PAINT = { clod: ['#4b3a2c', '#6a5541'], flake: ['#50565a', '#8c9294'], grit: ['#8d7c68', '#a39682'], scale: ['#8a8f90', '#b0b3b0'], plate: ['#4f5655', '#7d8482'] } as const
export type Chunk = keyof typeof PAINT
type Way = (dx: number, dz: number, max: number) => number
/** heavier than the earth pulls, so that it is over in time */
const G = 30

export class SiegeDebris {
  readonly root = new THREE.Group()
  private mesh: THREE.InstancedMesh; private i = 0; private seed = 3
  // x, y, z, vx, vy, vz, age, life, size, turn speed, flat, turn
  private p = new Float32Array(CHUNKS * 12); private tone = Array.from({ length: CHUNKS }, () => new THREE.Color())
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private v = new THREE.Vector3(); private s = new THREE.Vector3(); private ax = new THREE.Vector3(); private c = new THREE.Color()
  constructor() {
    const g = new THREE.OctahedronGeometry(0.5, 0), pos = g.getAttribute('position') as THREE.BufferAttribute
    for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), k = 1 + 0.3 * Math.sin(x * 9 + y * 5 + z * 13); pos.setXYZ(i, x * k, y * k * 0.8, z * k * 1.15) }
    g.computeVertexNormals()
    this.mesh = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, flatShading: true }), CHUNKS); this.mesh.frustumCulled = false; this.mesh.setColorAt(0, this.c.set('#fff')); this.mesh.count = 0; this.mesh.visible = false; this.root.add(this.mesh)
  }
  private r(): number { this.seed = (Math.imul(this.seed, 1103515245) + 12345) & 0x7fffffff; return this.seed / 0x7fffffff }
  private put(kind: Chunk, x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number): void {
    const i = this.i++ % CHUNKS; this.p.set([x, y, z, vx, vy, vz, 0, life, size, 6 + this.r() * 12, kind === 'flake' || kind === 'scale' || kind === 'plate' ? 0.22 : 0.85, this.r() * 6.283], i * 12)
    this.tone[i].set(PAINT[kind][0]).lerp(this.c.set(PAINT[kind][1]), this.r())
  }
  /** the ground goes up where a blast went off: 1 to 1.5 m high, down again in 0.6 s, inside its radius. `way`: how far it gets before a wall */
  burst(x: number, z: number, r: number, steel: boolean, way?: Way): void {
    for (let i = 0; i < 15; i++) {
      const a = ((i + this.r() * 0.9) / 15) * Math.PI * 2, c = Math.cos(a), n = Math.sin(a), far = (way ? Math.min(r, way(c, n, r)) : r) * (0.25 + 0.6 * this.r()), up = 0.9 + this.r() * 0.6, vy = Math.sqrt(2 * G * up), t = (2 * vy) / G
      this.put(steel ? 'flake' : 'clod', x + c * 0.15, 0.05, z + n * 0.15, (c * far) / t, vy, (n * far) / t, (steel ? 0.2 : 0.17) * (0.6 + 0.9 * this.r()), t + 0.35)
    }
  }
  /** grit the air drives before it, along the floor out to `r` */
  blow(x: number, z: number, r: number, steel: (x: number, z: number) => boolean, way?: Way): void {
    for (let i = 0; i < 20; i++) {
      const a = ((i + this.r()) / 20) * Math.PI * 2, c = Math.cos(a), n = Math.sin(a), far = Math.max(0, (way ? Math.min(r, way(c, n, r)) : r) - 0.1), t = 0.17 + 0.08 * this.r()
      this.put(steel(x + c * far, z + n * far) ? 'scale' : 'grit', x + c * far * 0.25, 0.1, z + n * far * 0.25, (c * far * 0.75) / t, (G * t) / 2, (n * far * 0.75) / t, 0.05 + 0.05 * this.r(), 0.32)
    }
  }
  /** torn plates come off something at (x, y, z) and fall by its foot, on the side (dx, dz) points to */
  drop(x: number, y: number, z: number, dx: number, dz: number): void { for (let i = 0; i < 4; i++) { const a = (this.r() - 0.5) * 1.8, c = Math.cos(a), n = Math.sin(a), v = 0.9 + this.r() * 1.1; this.put(i ? 'plate' : 'flake', x, y + this.r() * 0.2, z, (dx * c - dz * n) * v, 1 + this.r() * 1.6, (dx * n + dz * c) * v, 0.16 + 0.14 * this.r(), 1.6 + this.r() * 0.8) } }
  /** a little chip where a grenade struck */
  chip(x: number, y: number, z: number, dx: number, dz: number, steel: boolean): void { for (let i = 0; i < 3; i++) this.put(steel ? 'scale' : 'grit', x, y, z, dx * 1.5 + (this.r() - 0.5) * 2.5, 1.5 + this.r() * 1.5, dz * 1.5 + (this.r() - 0.5) * 2.5, 0.05 + 0.04 * this.r(), 0.35) }
  get count(): number { return this.mesh.count }
  clear(): void { this.p.fill(0); this.update(0) }
  update(dt: number): void {
    let n = 0
    for (let i = 0; i < CHUNKS; i++) {
      const o = i * 12, p = this.p; if (p[o + 7] <= 0) continue
      const t = (p[o + 6] += dt), left = p[o + 7] - t; if (left <= 0) { p[o + 7] = 0; continue }
      if (p[o + 1] > 0.03 || p[o + 4] > 0) { p[o + 4] -= G * dt; p[o] += p[o + 3] * dt; p[o + 1] += p[o + 4] * dt; p[o + 2] += p[o + 5] * dt; if (p[o + 1] <= 0.03) { p[o + 1] = 0.03; p[o + 3] = p[o + 4] = p[o + 5] = 0 } p[o + 11] += p[o + 9] * dt }
      const k = p[o + 8] * Math.min(1, left / 0.12); this.ax.set(Math.sin(i * 2.4), 0.4, Math.cos(i * 2.4)).normalize()
      this.mesh.setMatrixAt(n, this.m.compose(this.v.set(p[o], p[o + 1], p[o + 2]), this.q.setFromAxisAngle(this.ax, p[o + 11]), this.s.set(k, k * p[o + 10], k))); this.mesh.setColorAt(n++, this.tone[i])
    }
    this.mesh.count = n; this.mesh.visible = n > 0
    if (n) { this.mesh.instanceMatrix.needsUpdate = true; this.mesh.instanceColor!.needsUpdate = true }
  }
  dispose(): void { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh.dispose(); this.root.removeFromParent() }
}
