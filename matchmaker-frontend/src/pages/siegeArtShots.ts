// Nexin Siege's rifle fire (docs/art/nexin-siege.md "Shots and effects"): a warm streak with a bright core and a dark
// edge, at least 3 x 12 px at 1280 x 720, whose front is the bullet's real place; a muzzle flash of two frames; sparks on
// metal, a small dark spray on a soldier. A plasma bolt is a long white lance in a magenta skin with a thin tail: a
// different shape and length, not only a different colour. Everything from fixed pools: nothing is allocated while it runs.
import * as THREE from 'three'

export const STREAK = { length: 0.62, width: 0.115, speed: 11 } as const
export const FLASH_S = 2 / 60
/** the plasma rifle's: metres, metres a second, and the seconds its tail hangs in the air */
export const LANCE = { length: 1.5, width: 0.1, speed: 13, tail: 0.3 } as const
/** the plasma rifle's and carbine's drops: metres, metres a second. Short and plump, round at both ends and without a tail */
export const DROP = { 'plasma-rifle': { length: 0.45, width: 0.22 }, 'plasma-carbine': { length: 0.32, width: 0.17 }, speed: 11 } as const
/** how big plasma's blot is, beside the sniper's at his muzzle: where a shot of each gun lands */
export const SPLASH = { plasma: 1.5, 'plasma-rifle': 0.62, 'plasma-carbine': 0.47, 'plasma-cannon': 1.6 } as const
export type EnergyGun = keyof typeof SPLASH
export const DROPS = 160, FLARES = 48
const LANCES = 16, FLARE_S = 0.12
const BULLETS = 256, BITS = 360, FLASHES = 36

const SPARK = new THREE.Color('#ffdb95'), HOT = new THREE.Color('#ff9a3c'), CLOTH = new THREE.Color('#bdb398')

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
  // plasma bolts told of this frame (x, y, z, dx, dz, run), and their flares: x, y, z, angle, age, size
  private lance: THREE.InstancedMesh; private tail: THREE.InstancedMesh; private flare: THREE.InstancedMesh
  // the other two guns' drops told of this frame: x, y, z, dx, dz, run, 0 rifle / 1 carbine
  private plump: THREE.InstancedMesh; private d = new Float32Array(DROPS * 7); private dn = 0
  private l = new Float32Array(LANCES * 6); private ln = 0; private g = new Float32Array(FLARES * 6).fill(9); private gi = 0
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
    const glow = (g: THREE.BufferGeometry, n: number, order: number) => { const i = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide }), n); i.renderOrder = order; i.frustumCulled = false; i.count = 0; this.root.add(i); return i }
    this.tail = glow(strips([[[0, 0.5, 0.55], [-1, 0.12, 0]]], ['#c04fd6']), LANCES, 20); this.lance = glow(strips(LANCE_SHAPE, LANCE_PAINT), LANCES, 21); this.flare = glow(burst(), FLARES, 22); this.plump = glow(plump(), DROPS, 21)
  }
  /** a plasma bolt this frame: its point at (x, z), flying along (dx, dz), `run` metres from the muzzle */
  bolt(x: number, y: number, z: number, dx: number, dz: number, run: number): void { if (this.ln < LANCES) { const d = Math.hypot(dx, dz) || 1; this.l.set([x, y, z, dx / d, dz / d, run], this.ln++ * 6) } }
  /** the same for the plasma rifle and the carbine: one drop, its front at (x, z) */
  drop(x: number, y: number, z: number, dx: number, dz: number, run: number, gun: keyof typeof SPLASH = 'plasma-rifle'): void { if (this.dn < DROPS) { const d = Math.hypot(dx, dz) || 1; this.d.set([x, y, z, dx / d, dz / d, run, gun === 'plasma-carbine' ? 1 : 0], this.dn++ * 7) } }
  /** plasma leaves a muzzle, or bursts where it hit (then it flies back along (dx, dz)) */
  flares(x: number, y: number, z: number, dx: number, dz: number, size = 1): void { this.g.set([x, y, z, Math.atan2(dx, dz), 0, size], (this.gi++ % FLARES) * 6) }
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
  /** sparks off steel, a knife's chips of cloth, or a few small dark drops out of a soldier's far side: (x, z) is where the shot went in, (dx, dz)
   *  the way it flies */
  spray(x: number, y: number, z: number, dx: number, dz: number, kind: 'spark' | 'blood' | 'cloth'): void {
    const cloth = kind === 'cloth'
    const l = Math.hypot(dx, dz) || 1, way = Math.atan2(dx, dz), ux = dx / l, uz = dz / l, blood = kind === 'blood', n = blood ? 7 : cloth ? 9 : 6
    for (let i = 0; i < n; i++) {
      const o = (this.pi++ % BITS) * 10, a = way + (this.r() - 0.5) * (blood ? 1 : cloth ? 1.7 : 2.4), v = blood ? 1.2 + this.r() * 2.2 : cloth ? 2 + this.r() * 2.4 : 3 * (0.4 + this.r()), out = blood ? 0.46 + this.r() * 0.14 : cloth ? (i / n) * 0.34 - 0.1 : 0, side = blood ? ((i + 0.5) / n - 0.5) * 0.34 : cloth ? (this.r() - 0.5) * 0.2 : 0
      this.p.set([x + ux * out + uz * side, y - (blood ? this.r() * 0.25 : 0), z + uz * out - ux * side, Math.sin(a) * v, blood ? 0.3 + this.r() * 1.2 : 1 + this.r() * 1.6, Math.cos(a) * v, 0, (blood ? 0.36 : cloth ? 0.22 : 0.16) * (0.6 + this.r() * 0.6), blood ? 0.045 + this.r() * 0.04 : cloth ? 0.055 + this.r() * 0.05 : 0.06, blood ? 2 : cloth ? 4 : 1], o)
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
  flame(x: number, y: number, z: number, dx: number, dz: number, size = 1): void { const f = this.f, o = (this.fi++ % FLASHES) * 6; f[o] = x; f[o + 1] = y; f[o + 2] = z; f[o + 3] = Math.atan2(-dx, -dz); f[o + 4] = FLASH_S * 0.99; f[o + 5] = (1.1 + this.r() * 0.5) * size }
  clear(): void { this.b.fill(0); this.p.fill(0); this.f.fill(9); this.g.fill(9); this.on = this.ln = this.dn = 0; this.update(0) }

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
    this.lance.count = this.tail.count = this.ln
    for (let i = 0; i < this.ln; i++) {
      const o = i * 6, a = this.l, run = a[o + 5], len = Math.min(LANCE.length, Math.max(0.3, run)), tail = Math.min(LANCE.speed * LANCE.tail, Math.max(0, run - len * 0.8))
      this.q.setFromEuler(this.e.set(0, Math.atan2(a[o + 3], a[o + 4]), 0)); this.lance.setMatrixAt(i, this.m.compose(this.v.set(a[o], a[o + 1], a[o + 2]), this.q, this.s.set(1, 1, len / LANCE.length)))
      this.v.x -= a[o + 3] * len * 0.8; this.v.z -= a[o + 4] * len * 0.8; this.tail.setMatrixAt(i, this.m.compose(this.v, this.q, this.s.set(0.1, 1, tail)))
    }
    if (this.ln) this.lance.instanceMatrix.needsUpdate = this.tail.instanceMatrix.needsUpdate = true
    this.ln = 0
    this.plump.count = this.dn
    for (let i = 0; i < this.dn; i++) {
      const o = i * 7, a = this.d, k = DROP[a[o + 6] ? 'plasma-carbine' : 'plasma-rifle'], len = Math.min(k.length, Math.max(k.width, a[o + 5])) // it comes out of the muzzle
      this.plump.setMatrixAt(i, this.m.compose(this.v.set(a[o] - (a[o + 3] * len) / 2, a[o + 1], a[o + 2] - (a[o + 4] * len) / 2), this.q.setFromEuler(this.e.set(0, Math.atan2(a[o + 3], a[o + 4]), 0)), this.s.set(k.width, 1, len)))
    }
    if (this.dn) this.plump.instanceMatrix.needsUpdate = true
    this.dn = 0
    let u = 0
    for (let i = 0; i < FLARES; i++) { const o = i * 6, a = this.g, t = a[o + 4] / FLARE_S; if (t >= 1) continue; const s = a[o + 5] * (0.55 + 0.6 * Math.sqrt(t)) * (t > 0.6 ? (1 - t) * 2.5 : 1); this.flare.setMatrixAt(u++, this.m.compose(this.v.set(a[o], a[o + 1], a[o + 2]), this.q.setFromEuler(this.e.set(0, a[o + 3], 0)), this.s.set(i % 2 ? s : -s, 1, s))); a[o + 4] += dt }
    this.flare.count = u; if (u) this.flare.instanceMatrix.needsUpdate = true
    let k = 0, w = 0
    for (let i = 0; i < BITS; i++) {
      const o = i * 10, p = this.p, blood = p[o + 9] === 2
      if (p[o + 7] <= 0 || (p[o + 6] += dt) > p[o + 7]) continue
      p[o] += p[o + 3] * dt; p[o + 1] = Math.max(0.03, p[o + 1] + p[o + 4] * dt); p[o + 2] += p[o + 5] * dt; p[o + 4] -= 9 * dt
      const s = p[o + 8] * (1 - 0.5 * (p[o + 6] / p[o + 7])), hot = p[o + 9] === 3
      this.m.compose(this.v.set(p[o], p[o + 1], p[o + 2]), this.q.setFromEuler(this.e.set(0, Math.atan2(p[o + 3], p[o + 5]), 0)), this.s.set(s, 1, s * (blood ? 1.5 : hot ? 4 : p[o + 9] === 4 ? 1.1 : 2.2)))
      if (blood) this.drops.setMatrixAt(w++, this.m); else { this.bits.setMatrixAt(k, this.m); this.bits.setColorAt(k++, hot ? HOT : p[o + 9] === 4 ? CLOTH : SPARK) }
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

/** the lance, point first: a dark edge, its magenta skin and the white core, each as [place along it, half its width] */
const LANCE_SHAPE = [[[0.06, 0], [-0.2, 0.15, 0.8], [-1.05, 0.13, 0.7], [-1.6, 0]], [[0.02, 0], [-0.22, 0.105], [-1.0, 0.09], [-1.55, 0]], [[-0.05, 0], [-0.25, 0.052], [-0.9, 0.045], [-1.3, 0]]], LANCE_PAINT = ['#33123c', '#e06cf0', '#ffffff']
/** flat shapes one over the other, drawn with their width across the screen's ground; each place: along, half width, how solid */
function strips(shapes: number[][][], paint: string[]): THREE.BufferGeometry {
  const pos: number[] = [], col: number[] = [], c = new THREE.Color()
  shapes.forEach((s, i) => { c.set(paint[i]); for (let k = 0; k + 1 < s.length; k++) { const [a, w, o = 1] = s[k], [b, v, p = 1] = s[k + 1]; for (const [x, z, t] of [[-w, a, o], [w, a, o], [v, b, p], [-w, a, o], [v, b, p], [-v, b, p]]) { pos.push(x, 0, z); col.push(c.r, c.g, c.b, t) } } })
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); return g
}
/** the plump drop, one long and one wide: a dark edge, its magenta skin and a white core over half as wide, 36 triangles */
function plump(): THREE.BufferGeometry {
  const pos: number[] = [], col: number[] = [], c = new THREE.Color()
  for (const [paint, w, l] of [['#33123c', 0.68, 0.59], ['#e06cf0', 0.5, 0.5], ['#ffffff', 0.3, 0.36]] as const) {
    c.set(paint)
    const N = 14, at = (i: number) => { const a = ((i + 0.5) / N) * Math.PI * 2, x = Math.sin(a), z = Math.cos(a); return [Math.sign(x) * Math.abs(x) ** 0.75 * w, 0, Math.sign(z) * Math.abs(z) ** 0.9 * l] }
    for (let i = 1; i + 1 < N; i++) for (const k of [0, i, i + 1]) { pos.push(...at(k)); col.push(c.r, c.g, c.b, 1) }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); return g
}
/** plasma at a muzzle or where it hit: a soft uneven blot thrown forward, white in the middle, gone to nothing at its edge */
function burst(): THREE.BufferGeometry {
  const N = 20, pos: number[] = [], col: number[] = [], C = [[1, 1, 1, 1], [0.96, 0.62, 1, 0.9], [0.74, 0.16, 0.86, 0.5], [0.6, 0.08, 0.72, 0]], R = [0, 0.3, 0.62, 1]
  const at = (i: number, k: number): number[] => { const a = ((i % N) / N) * Math.PI * 2, r = (0.17 + 0.3 * Math.max(0, Math.cos(a)) ** 2) * (1 + 0.16 * Math.sin(a * 3 + 1) + 0.13 * Math.sin(a * 5 + 2.4)) * R[k]; return [Math.sin(a) * r, 0, Math.cos(a) * r] }
  for (let i = 0; i < N; i++) for (let k = 0; k < 3; k++) for (const [a, b] of [[i, k], [i, k + 1], [i + 1, k + 1], [i, k], [i + 1, k + 1], [i + 1, k]]) { pos.push(...at(a, b)); col.push(...C[b]) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); return g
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
