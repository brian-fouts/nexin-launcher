// Nexin Siege's rifle fire (docs/art/nexin-siege.md "Shots and effects"): a warm streak with a bright core and a dark
// edge, at least 3 x 12 px at 1280 x 720, whose front is the bullet's real place; a muzzle flash of two frames; sparks on
// metal, a small dark spray on a soldier. Everything from two fixed pools: nothing is allocated while it runs.
import * as THREE from 'three'

export const STREAK = { length: 0.62, width: 0.115, speed: 11 } as const
export const FLASH_S = 2 / 60
const BULLETS = 256, BITS = 360, FLASHES = 24

const SPARK = new THREE.Color('#ffdb95'), HOT = new THREE.Color('#ff9a3c')

export class SiegeShots {
  readonly root = new THREE.Group()
  private edge: THREE.InstancedMesh; private core: THREE.InstancedMesh; private bits: THREE.InstancedMesh; private drops: THREE.InstancedMesh; private flash: THREE.InstancedMesh[] = []
  // x, y, z, dx, dz, way left, way gone
  private b = new Float32Array(BULLETS * 7); private bn = 0
  // the same for bullets somebody else moves (put), this frame only; the last number: how far spent
  private o = new Float32Array(BULLETS * 7); private on = 0
  // x, y, z, vx, vy, vz, age, life, size, colour
  private p = new Float32Array(BITS * 10); private pi = 0
  // x, y, z, angle, age, size
  private f = new Float32Array(FLASHES * 6).fill(9); private fi = 0
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private e = new THREE.Euler(); private s = new THREE.Vector3(); private v = new THREE.Vector3()
  private seed = 1

  constructor() {
    const mat = (c: string, order: number) => { const k = new THREE.MeshBasicMaterial({ color: c, depthTest: false, transparent: true }); k.userData.order = order; return k }
    const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), drop = new THREE.CircleGeometry(0.5, 7).rotateX(-Math.PI / 2)
    // the streak: a needle, pointed at the back
    const needle = new THREE.BufferGeometry(); needle.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0.36, 0.5, 0, 0.36, 0, 0, 0.5, -0.5, 0, 0.36, 0.28, 0, -0.5, 0.5, 0, 0.36, -0.5, 0, 0.36, -0.28, 0, -0.5, 0.28, 0, -0.5], 3))
    const inst = (g: THREE.BufferGeometry, c: string, n: number, order: number) => { const i = new THREE.InstancedMesh(g, mat(c, order), n); i.renderOrder = order; i.frustumCulled = false; i.count = 0; this.root.add(i); return i }
    this.edge = inst(needle, '#2a1c0c', BULLETS, 20); this.core = inst(needle, '#ffe2a0', BULLETS, 21); this.bits = inst(flat, '#ffffff', BITS, 19)
    for (const k of [this.edge, this.core]) (k.material as THREE.Material).side = THREE.DoubleSide
    ;(this.bits.material as THREE.MeshBasicMaterial).color.set('#ffffff'); this.bits.setColorAt(0, SPARK)
    this.drops = inst(drop, '#4a1512', BITS, 18); (this.drops.material as THREE.Material).depthTest = true // behind him, not over him
    for (let i = 0; i < 2; i++) {
      const f = new THREE.InstancedMesh(blaze(i), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide }), FLASHES)
      f.renderOrder = 22; f.frustumCulled = false; f.count = 0; this.root.add(f); this.flash.push(f)
    }
  }
  private r(): number { this.seed = (Math.imul(this.seed, 1103515245) + 12345) & 0x7fffffff; return this.seed / 0x7fffffff }

  /** fires from the muzzle along (dx, dz), `way` metres until it hits something */
  fire(x: number, y: number, z: number, dx: number, dz: number, way: number): void {
    const l = Math.hypot(dx, dz) || 1, o = (this.bn++ % BULLETS) * 7
    this.b.set([x, y, z, dx / l, dz / l, way, 0], o); this.blaze(x, y, z, dx, dz)
  }
  /** only the muzzle's flash */
  blaze(x: number, y: number, z: number, dx: number, dz: number, size = 1): void {
    const f = this.f, o = (this.fi++ % FLASHES) * 6; f[o] = x; f[o + 1] = y; f[o + 2] = z; f[o + 3] = Math.atan2(dx, dz); f[o + 4] = 0; f[o + 5] = (0.85 + this.r() * 0.3) * size
  }
  /** A bullet the game itself moves: call it every frame for each one in the air, before update(). `run`: metres since
   *  the muzzle or its last bounce; `bounces`: how many it has made (each takes a third off its streak). */
  put(x: number, y: number, z: number, dx: number, dz: number, run: number, bounces = 0): void {
    if (this.on >= BULLETS) return
    const l = Math.hypot(dx, dz) || 1, o = this.on++ * 7, q = this.o
    q[o] = x; q[o + 1] = y; q[o + 2] = z; q[o + 3] = dx / l; q[o + 4] = dz / l; q[o + 5] = bounces; q[o + 6] = run
  }
  /** sparks off steel, or a few small dark drops out of a soldier's far side: (x, z) is where the shot went in, (dx, dz)
   *  the way it flies */
  spray(x: number, y: number, z: number, dx: number, dz: number, kind: 'spark' | 'blood'): void {
    const l = Math.hypot(dx, dz) || 1, way = Math.atan2(dx, dz), ux = dx / l, uz = dz / l, blood = kind === 'blood', n = blood ? 7 : 6
    for (let i = 0; i < n; i++) {
      const o = (this.pi++ % BITS) * 10, a = way + (this.r() - 0.5) * (blood ? 1 : 2.4), v = blood ? 1.2 + this.r() * 2.2 : 3 * (0.4 + this.r()), out = blood ? 0.46 + this.r() * 0.14 : 0, side = blood ? ((i + 0.5) / n - 0.5) * 0.34 : 0
      this.p.set([x + ux * out + uz * side, y - (blood ? this.r() * 0.25 : 0), z + uz * out - ux * side, Math.sin(a) * v, blood ? 0.3 + this.r() * 1.2 : 1 + this.r() * 1.6, Math.cos(a) * v, 0, (blood ? 0.36 : 0.16) * (0.6 + this.r() * 0.6), blood ? 0.045 + this.r() * 0.04 : 0.06, blood ? 2 : 1], o)
    }
  }
  /** hot splinters of a blast: each flies as far as the blast hurts that way, and no farther */
  splinters(x: number, z: number, r: number, way?: (dx: number, dz: number, max: number) => number): void {
    for (let i = 0; i < 18; i++) {
      const a = ((i + this.r() * 0.8) / 18) * Math.PI * 2, c = Math.cos(a), n = Math.sin(a), far = way ? Math.min(r, way(c, n, r)) : r, life = 0.2 + this.r() * 0.14, v = Math.max(0, far - 0.12) / life
      this.p.set([x, 0.3, z, c * v, 4.5 * life + this.r(), n * v, 0, life, 0.085, 3], (this.pi++ % BITS) * 10)
    }
  }
  /** a rocket's flame, short and ragged, this frame only */
  flame(x: number, y: number, z: number, dx: number, dz: number): void { const f = this.f, o = (this.fi++ % FLASHES) * 6; f[o] = x; f[o + 1] = y; f[o + 2] = z; f[o + 3] = Math.atan2(-dx, -dz); f[o + 4] = FLASH_S * 0.99; f[o + 5] = 1.1 + this.r() * 0.5 }
  clear(): void { this.b.fill(0); this.p.fill(0); this.f.fill(9); this.on = 0; this.update(0) }

  /** `onHit` is told where a bullet ended */
  update(dt: number, onHit?: (x: number, y: number, z: number, dx: number, dz: number) => void): void {
    let n = 0
    for (let i = 0; i < BULLETS; i++) {
      const o = i * 7, b = this.b
      if (b[o + 5] <= 0) continue
      const d = Math.min(STREAK.speed * dt, b[o + 5]); b[o] += b[o + 3] * d; b[o + 2] += b[o + 4] * d; b[o + 5] -= d; b[o + 6] += d
      if (b[o + 5] <= 1e-6) { b[o + 5] = 0; onHit?.(b[o], b[o + 1], b[o + 2], b[o + 3], b[o + 4]); continue }
      this.streak(n++, b, o, 1)
    }
    for (let i = 0; i < this.on && n < BULLETS; i++) this.streak(n++, this.o, i * 7, (2 / 3) ** this.o[i * 7 + 5])
    this.on = 0
    this.edge.count = this.core.count = n; this.edge.instanceMatrix.needsUpdate = this.core.instanceMatrix.needsUpdate = true
    let k = 0, w = 0
    for (let i = 0; i < BITS; i++) {
      const o = i * 10, p = this.p, blood = p[o + 9] === 2
      if (p[o + 7] <= 0 || (p[o + 6] += dt) > p[o + 7]) continue
      p[o] += p[o + 3] * dt; p[o + 1] = Math.max(0.03, p[o + 1] + p[o + 4] * dt); p[o + 2] += p[o + 5] * dt; p[o + 4] -= 9 * dt
      const s = p[o + 8] * (1 - 0.5 * (p[o + 6] / p[o + 7])), hot = p[o + 9] === 3
      this.m.compose(this.v.set(p[o], p[o + 1], p[o + 2]), this.q.setFromEuler(this.e.set(0, Math.atan2(p[o + 3], p[o + 5]), 0)), this.s.set(s, 1, s * (blood ? 1.5 : hot ? 4 : 2.2)))
      if (blood) this.drops.setMatrixAt(w++, this.m); else { this.bits.setMatrixAt(k, this.m); this.bits.setColorAt(k++, hot ? HOT : SPARK) }
    }
    if (this.bits.instanceColor) this.bits.instanceColor.needsUpdate = k > 0
    this.bits.count = k; this.drops.count = w; this.bits.instanceMatrix.needsUpdate = this.drops.instanceMatrix.needsUpdate = true
    const f = this.f
    this.flash.forEach((m, v) => {
      let c = 0
      for (let i = v; i < FLASHES; i += 2) { const o = i * 6; if (f[o + 4] >= FLASH_S) continue; const s = f[o + 5] * (f[o + 4] ? 0.75 : 1); m.setMatrixAt(c++, this.m.compose(this.v.set(f[o], f[o + 1], f[o + 2]), this.q.setFromEuler(this.e.set(0, f[o + 3], 0)), this.s.set(i % 4 < 2 ? s : -s, 1, s))); f[o + 4] += dt }
      m.count = c; m.instanceMatrix.needsUpdate = true
    })
  }
  private streak(n: number, b: Float32Array, o: number, left: number): void {
    const len = Math.min(STREAK.length * left, Math.max(0.12, b[o + 6])), x = b[o] - (b[o + 3] * len) / 2, z = b[o + 2] - (b[o + 4] * len) / 2 // the front is the real place
    this.q.setFromEuler(this.e.set(0, Math.atan2(b[o + 3], b[o + 4]), 0))
    this.edge.setMatrixAt(n, this.m.compose(this.v.set(x, b[o + 1], z), this.q, this.s.set(STREAK.width + 0.07, 1, len + 0.08)))
    this.core.setMatrixAt(n, this.m.compose(this.v, this.q, this.s.set(STREAK.width, 1, len)))
  }
  dispose(): void { for (const o of this.root.children) { const m = o as THREE.Mesh; m.geometry.dispose(); (m.material as THREE.Material).dispose() } this.root.removeFromParent() }
}

/** A muzzle flash: a small ragged tongue of light, hot at the muzzle and gone to nothing at its edge; no two alike. */
function blaze(seed: number): THREE.BufferGeometry {
  const N = 18, pos: number[] = [], col: number[] = [], h = (i: number, k: number) => { const s = Math.sin((i % N) * 127.1 + k * 311.7 + seed * 74.7) * 43758.5453; return s - Math.floor(s) }
  const C = [[1, 0.86, 0.55, 0.95], [1, 0.56, 0.16, 0.6], [1, 0.34, 0.06, 0]]
  const at = (i: number, ring: number): number[] => {
    const a = (i / N) * Math.PI * 2, ahead = Math.max(0, Math.cos(a)), r = (0.065 + 0.25 * ahead ** 4) * (0.6 + 0.75 * h(i, 1)) * (ring === 2 ? 1.25 : 0.55) * (ring ? 1 : 0)
    return [Math.sin(a) * r, 0, 0.03 + Math.cos(a) * r]
  }
  for (let i = 0; i < N; i++) for (const [a, b, c] of [[[i, 0], [i, 1], [i + 1, 1]], [[i, 1], [i, 2], [i + 1, 2]], [[i, 1], [i + 1, 2], [i + 1, 1]]]) for (const [j, ring] of [a, b, c]) { pos.push(...at(j, ring)); col.push(...C[ring]) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4))
  return g
}
