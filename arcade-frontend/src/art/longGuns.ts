// Swappable long guns for two-handed Mixamo shooters (Menagerie plan 18, the Gunner; tech limits docs/tech/gunner.md
// G1-G5, P1-P6). Kept free of page code so a future game mode can copy it as-is (like handWeapon.ts).
//
// Every gun is modelled in metres with four named nodes: `grip` (right hand, the origin), `support` (left hand on the
// fore-stock), `muzzle` (barrel along +Z) and `butt` (0.30-0.35 m behind grip on -Z). At runtime the gun sits in the
// right fist and its barrel turns to point from the right palm through the left palm, but only while the left palm is
// within TRACK_RADIUS of where it holds the gun; otherwise (hit, die, reload, roll) it keeps the plain right-hand pose,
// blended over BLEND seconds. So one set of Mixamo rifle clips fits a gun of any length, and switching guns needs no
// new character art.
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

export type FireKind = 'spread' | 'single' | 'burst' | 'lob'
export type GunDetail = 'hero' | 'game'

/** A gun in the registry: a file pair under /art/characters/guns/ (full + game LOD), or code-built (`build`). */
export type GunEntry = { name: string; fire: FireKind; build?: () => THREE.Object3D; test?: boolean }

/** The gun registry; later guns follow (README backlog). */
export const GUNS: Record<string, GunEntry> = {
  // 18c: Luka92's "Low-poly blunderbuss" (CC-BY 4.0), 1.0 m, flared bell; files in the private art image
  blunderbuss: { name: 'Blunderbuss', fire: 'spread' },
  // test rods (the 18b seam, review shot 5): any length from 0.6 to 1.6 m fits the same clips
  rod06: { name: 'Test rod 0.6 m', fire: 'single', build: () => makeRod(0.6), test: true },
  rod10: { name: 'Test rod 1.0 m', fire: 'spread', build: () => makeRod(1.0), test: true },
  rod16: { name: 'Test rod 1.6 m', fire: 'single', build: () => makeRod(1.6), test: true },
}

export const ANCHORS = ['grip', 'support', 'muzzle', 'butt'] as const
/** G4 (art-check.mjs checks the same numbers on the files). */
export const LIMITS = { butt: [0.3, 0.35], length: [0.6, 1.6], supportOffAxis: 0.03 } as const
/** The left hand counts as on the gun within this distance (m) of where it holds it. */
export const TRACK_RADIUS = 0.1
/** Seconds to blend between the one-hand and the two-hand pose. */
export const BLEND = 0.15
/** Clips where the left hand never steers the barrel, wherever it is. */
export const NO_TRACK = ['die', 'reload']
/** The death drop: fall time range (s), bounce height (m) and time (s), sideways speed away from the body (m/s). */
export const DROP = { fall: [0.3, 0.5], bounce: 0.03, bounceTime: 0.16, push: 0.6 } as const
/** While the body falls with the gun still in hand: the barrel tips at most this far below level (rad), and its lowest
 *  point stays this far above the floor (m). The fist turns down as the arm goes limp; the gun never hangs straight
 *  down through the floor (AD7). */
export const FALL_TIP = { maxDown: THREE.MathUtils.degToRad(35), floorGap: 0.02 } as const

export function gunUrl(id: string, detail: GunDetail): string {
  return detail === 'game' ? `/art/characters/guns/game/${id}.glb` : `/art/characters/guns/${id}.glb`
}

/** A test rod: one merged cylinder from the butt to the muzzle, with the four anchors. Not shipped art. */
export function makeRod(length: number): THREE.Group {
  const g = new THREE.Group()
  const butt = 0.32
  const geo = new THREE.CylinderGeometry(0.018, 0.024, length + butt, 8).rotateX(Math.PI / 2).translate(0, 0, (length - butt) / 2)
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: '#6b5a48', roughness: 0.6, metalness: 0.2 }))
  mesh.name = 'rod'
  g.add(mesh)
  const anchor = (name: string, z: number) => { const o = new THREE.Object3D(); o.name = name; o.position.set(0, 0, z); g.add(o) }
  anchor('grip', 0); anchor('support', 0.35); anchor('muzzle', length); anchor('butt', -butt)
  return g
}

/** Anchor positions in the gun's frame (grip = origin), read once per gun file (never per frame, P1). */
export type Anchors = { support: THREE.Vector3; muzzle: THREE.Vector3; butt: THREE.Vector3; length: number }

/** Reads and checks the four anchors (G4). Throws with the reason if one is missing, doubled or out of place. */
export function readAnchors(root: THREE.Object3D): Anchors {
  root.updateMatrixWorld(true)
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert()
  const at: Record<string, THREE.Vector3[]> = {}
  root.traverse((o) => { if ((ANCHORS as readonly string[]).includes(o.name)) (at[o.name] ??= []).push(new THREE.Vector3().setFromMatrixPosition(o.matrixWorld).applyMatrix4(inv)) })
  for (const n of ANCHORS) if ((at[n]?.length ?? 0) !== 1) throw new Error(`gun anchor "${n}" found ${at[n]?.length ?? 0} times, want exactly once`)
  const [grip, support, muzzle, butt] = ANCHORS.map((n) => at[n][0])
  if (grip.length() > 0.01) throw new Error(`grip is ${grip.length().toFixed(3)} m from the origin`)
  const length = muzzle.z
  if (Math.hypot(muzzle.x, muzzle.y) > 0.02 || length < LIMITS.length[0] || length > LIMITS.length[1]) throw new Error(`muzzle at ${muzzle.toArray().map((v) => v.toFixed(2))}: want on +Z, ${LIMITS.length[0]}-${LIMITS.length[1]} m`)
  if (Math.hypot(support.x, support.y) > LIMITS.supportOffAxis || support.z <= 0 || support.z >= length) throw new Error('support is off the barrel axis')
  if (-butt.z < LIMITS.butt[0] - 1e-6 || -butt.z > LIMITS.butt[1] + 1e-6) throw new Error(`butt ${(-butt.z).toFixed(3)} m behind grip, want ${LIMITS.butt[0]}-${LIMITS.butt[1]}`)
  return { support, muzzle, butt, length }
}

/** A loaded gun: its node tree (shared geometry and materials), anchors and box, read once. */
export type GunTemplate = { id: string; fire: FireKind; object: THREE.Object3D; anchors: Anchors; box: THREE.Box3 }

export function templateOf(id: string, object: THREE.Object3D, fire: FireKind): GunTemplate {
  const anchors = readAnchors(object)
  const box = new THREE.Box3()
  object.updateMatrixWorld(true)
  object.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.computeBoundingBox(); box.union(m.geometry.boundingBox!.clone().applyMatrix4(m.matrixWorld)) } })
  return { id, fire, object, anchors, box }
}

const cache = new Map<string, Promise<GunTemplate>>()
/** Loads a gun once per URL (P1); every actor shares the result. Code-built guns are built once per id. */
export function loadGun(id: string, detail: GunDetail): Promise<GunTemplate> {
  const entry = GUNS[id]
  if (!entry) return Promise.reject(new Error(`unknown gun ${id}`))
  const key = entry.build ? `build:${id}` : gunUrl(id, detail)
  let p = cache.get(key)
  if (!p) {
    p = entry.build ? Promise.resolve(templateOf(id, entry.build(), entry.fire))
      : new GLTFLoader().loadAsync(key).then((g) => templateOf(id, g.scene, entry.fire))
    p.catch(() => cache.delete(key))
    cache.set(key, p)
  }
  return p
}

// ---------- per-frame pose (zero allocations: module scratch objects, P2) ----------

const UP = new THREE.Vector3(0, 1, 0)
const Z = new THREE.Vector3(0, 0, 1)
/** The gun's frame in the fist's frame (gripFrame axes) before a character's rest-pose calibration: the barrel runs
 * out of the top of the fist (+y), the gun's top faces back toward the wrist (-z). */
export const GRIP_ROT = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2)

const s = {
  w: new THREE.Vector3(), i: new THREE.Vector3(), m: new THREE.Vector3(), p: new THREE.Vector3(),
  x: new THREE.Vector3(), y: new THREE.Vector3(), z: new THREE.Vector3(), f: new THREE.Vector3(),
  a: new THREE.Vector3(), b: new THREE.Vector3(), c: new THREE.Vector3(), d: new THREE.Vector3(),
  mat: new THREE.Matrix4(), mat2: new THREE.Matrix4(), v2: new THREE.Vector2(), q1: new THREE.Quaternion(), q2: new THREE.Quaternion(), q3: new THREE.Quaternion(),
  one: new THREE.Vector3(1, 1, 1), none: new THREE.Matrix4().makeScale(0, 0, 0),
}

/** handWeapon.gripFrame without allocations: the fist's origin (palm) and orientation from four world positions. */
export function gripFrameInto(origin: THREE.Vector3, q: THREE.Quaternion, wrist: THREE.Vector3, index: THREE.Vector3, middle: THREE.Vector3, pinky: THREE.Vector3) {
  const y = s.y.subVectors(index, pinky).normalize()
  const f = s.f.subVectors(middle, wrist)
  const z = s.z.copy(f).addScaledVector(y, -f.dot(y)).normalize()
  const x = s.x.crossVectors(y, z)
  q.setFromRotationMatrix(s.mat.makeBasis(x, y, z))
  palmInto(origin, wrist, index, middle, pinky)
}

/** The palm: 70% from the wrist to the middle knuckle, nudged toward the index/pinky midpoint (as gripFrame). */
export function palmInto(out: THREE.Vector3, wrist: THREE.Vector3, index: THREE.Vector3, middle: THREE.Vector3, pinky: THREE.Vector3) {
  const mid = s.d.addVectors(index, pinky).multiplyScalar(0.5).sub(middle)
  return out.copy(wrist).lerp(middle, 0.7).addScaledVector(mid, 0.3)
}

type Hand = { wrist: THREE.Object3D; index: THREE.Object3D; middle: THREE.Object3D; pinky: THREE.Object3D }
/** The hand bones of `side` through `bone(name)` (Mixamo names without the prefix), resolved once. */
export function findHand(bone: (n: string) => THREE.Object3D | null, side: 'Left' | 'Right'): Hand | null {
  const wrist = bone(side + 'Hand'), index = bone(side + 'HandIndex1'), middle = bone(side + 'HandMiddle1')
  const pinky = bone(side + 'HandPinky1') ?? bone(side + 'HandRing1')
  return wrist && index && middle && pinky ? { wrist, index, middle, pinky } : null
}
const pos = (o: THREE.Object3D, out: THREE.Vector3) => out.setFromMatrixPosition(o.matrixWorld)

function smooth(x: number) { const k = Math.min(1, Math.max(0, x)); return k * k * (3 - 2 * k) }

// ---------- shot timing (P5) ----------

/**
 * Calls `fire` once for every shot time crossed since the last frame: (prev, now] while the clip runs on,
 * (prev, duration] then [0, now] when it wrapped (a loop or a repeat, even at low fps), and [0, now] on a fresh start
 * (prev < 0). No allocations.
 */
export function crossShots(times: readonly number[], prev: number, now: number, duration: number, fire: () => void) {
  if (prev >= 0 && now < prev) { // wrapped
    for (const t of times) if (t > prev && t <= duration) fire()
    prev = -1
  }
  for (const t of times) if (t > prev && t <= now) fire()
}

// ---------- crowd instancing (P6) ----------

type Batch = { meshes: { im: THREE.InstancedMesh; local: THREE.Matrix4 }[]; owners: { slot: number }[] }
const batches = new WeakMap<THREE.Object3D, Map<GunTemplate, Batch>>()

/** One InstancedMesh per mesh of a gun per scene (a game gun has one mesh: one draw call for every crowd gunner). */
function batchFor(scene: THREE.Object3D, t: GunTemplate): Batch {
  let byGun = batches.get(scene)
  if (!byGun) { byGun = new Map(); batches.set(scene, byGun) }
  let b = byGun.get(t)
  if (!b) {
    b = { meshes: [], owners: [] }
    t.object.updateMatrixWorld(true)
    const inv = new THREE.Matrix4().copy(t.object.matrixWorld).invert()
    t.object.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh) return
      const im = new THREE.InstancedMesh(m.geometry, m.material, 64)
      im.name = `longgun:${t.id}`
      im.count = 0
      im.castShadow = false
      im.receiveShadow = false
      im.frustumCulled = false
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      scene.add(im)
      b!.meshes.push({ im, local: new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld) })
    })
    byGun.set(t, b)
  }
  return b
}

function claim(b: Batch): { slot: number } {
  const owner = { slot: b.owners.length }
  b.owners.push(owner)
  for (const mesh of b.meshes) {
    if (b.owners.length > mesh.im.instanceMatrix.count) { // grow (rare): a bigger buffer, same draw call
      const old = mesh.im, im = new THREE.InstancedMesh(old.geometry, old.material, old.instanceMatrix.count * 2)
      im.name = old.name; im.castShadow = false; im.receiveShadow = false; im.frustumCulled = false
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      ;(im.instanceMatrix.array as Float32Array).set(old.instanceMatrix.array as Float32Array)
      old.parent?.add(im); old.removeFromParent(); old.dispose()
      mesh.im = im
    }
    mesh.im.count = b.owners.length
  }
  return owner
}

function release(b: Batch, owner: { slot: number }) {
  const last = b.owners.pop()!
  if (last !== owner) { // move the last instance into the freed slot
    for (const mesh of b.meshes) { mesh.im.getMatrixAt(last.slot, s.mat); mesh.im.setMatrixAt(owner.slot, s.mat); mesh.im.instanceMatrix.needsUpdate = true }
    b.owners[owner.slot] = last
    last.slot = owner.slot
  }
  for (const mesh of b.meshes) mesh.im.count = b.owners.length
}

/** Renderable objects the gun system put in a scene (tests: 100 crowd gunners add <= 2 draw calls). */
export function gunDrawables(scene: THREE.Object3D): THREE.Object3D[] {
  const out: THREE.Object3D[] = []
  scene.traverse((o) => { if (o.name.startsWith('longgun:') && ((o as THREE.Mesh).isMesh || (o as THREE.Points).isPoints)) out.push(o) })
  return out
}

// ---------- muzzle fx (P3/P4): one fixed pool per scene, THREE.Points per look, no lights ----------

type Look = 'flash' | 'pellet' | 'smoke'
/** Pool slots per look (256 in all). When a look is full its oldest particle is recycled. */
export const POOL = { flash: 32, pellet: 128, smoke: 96 } as const
/** Seconds a muzzle flash shows: 2-3 frames at 15-20 fps (AD8). */
export const FLASH_LIFE = 0.14
export const POOL_SIZE = POOL.flash + POOL.pellet + POOL.smoke
/** `core` tints the middle of each point (the rim keeps `color`). */
const LOOK: Record<Look, { color: string; core?: string; additive: boolean; soft: number; lumpy: number }> = {
  flash: { color: '#ffa040', additive: true, soft: 0.2, lumpy: 0 }, // warm orange-yellow, not a white halo (18c2)
  pellet: { color: '#2a2622', additive: false, soft: 0.6, lumpy: 0 },
  // a darker grey core so the puff reads against grey cobbles (art director, round 5)
  smoke: { color: '#b4ada2', core: '#7d776f', additive: false, soft: 0.05, lumpy: 1 },
}
/** Smoke opacity at age fraction k (0..1): in over the first 1/8, then out linearly. Peak 0.75 (1.5x the old 0.5,
 *  art director round 5: the first 0.3 s must read on grey cobbles); same shape, so the drift and fade are unchanged. */
export const SMOKE_PEAK = 0.75
export const smokeAlpha = (k: number): number => (k < 0 || k >= 1 ? 0 : SMOKE_PEAK * Math.min(1, k * 8) * (1 - k))
/** Per fire kind: [flash size m, pellets min/max, cone half-angle rad, smoke puffs min/max, smoke size m]. */
export const FIRE: Record<FireKind, { flash: number; pellets: [number, number]; cone: number; puffs: [number, number]; smoke: number; lob?: boolean }> = {
  spread: { flash: 0.28, pellets: [8, 12], cone: (5 * Math.PI) / 180, puffs: [4, 6], smoke: 0.3 },
  single: { flash: 0.16, pellets: [1, 1], cone: 0.004, puffs: [3, 4], smoke: 0.22 },
  burst: { flash: 0.12, pellets: [1, 1], cone: 0.02, puffs: [1, 2], smoke: 0.2 },
  lob: { flash: 0.2, pellets: [1, 1], cone: 0, puffs: [6, 6], smoke: 0.4, lob: true },
}

const VERT = /* glsl */ `
attribute float size; attribute float alpha; attribute float seed;
uniform float uScale; varying float vAlpha; varying float vSeed;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = alpha > 0.0 ? size * uScale / max(0.1, -mv.z) : 0.0;
  vAlpha = alpha; vSeed = seed;
}`
const FRAG = /* glsl */ `
uniform vec3 uColor; uniform vec3 uCore; uniform float uSoft; uniform float uLumpy; varying float vAlpha; varying float vSeed;
void main() {
  vec2 p = gl_PointCoord - 0.5;
  float d = length(p) * 2.0;
  float lump = 1.0 + uLumpy * 0.18 * (sin(p.x * 13.0 + vSeed * 6.3) * sin(p.y * 11.0 - vSeed * 4.1));
  float a = vAlpha * (1.0 - smoothstep(uSoft, 1.0, d * lump));
  if (a < 0.004) discard;
  gl_FragColor = vec4(mix(uCore, uColor, smoothstep(0.0, 0.8, d)), a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

/** Slot state, flat typed arrays (no objects per particle). */
class Layer {
  readonly points: THREE.Points
  readonly n: number
  next = 0
  born: Float64Array; life: Float32Array; size: Float32Array; grow: Float32Array; drag: Float32Array; lift: Float32Array
  p0: Float32Array; v0: Float32Array
  private pos: THREE.BufferAttribute; private sz: THREE.BufferAttribute; private al: THREE.BufferAttribute
  /** Drawn once (its shader compiled with the scene, P4); after that hidden whenever nothing is live. */
  rendered = false
  constructor(readonly look: Look, n: number) {
    this.n = n
    // birth times in 64 bits: a clock in seconds since the epoch (or a long-open page) loses whole seconds in 32
    this.born = new Float64Array(n).fill(-1e12); this.life = new Float32Array(n).fill(1)
    this.size = new Float32Array(n); this.grow = new Float32Array(n); this.drag = new Float32Array(n); this.lift = new Float32Array(n)
    this.p0 = new Float32Array(n * 3); this.v0 = new Float32Array(n * 3)
    const g = new THREE.BufferGeometry()
    this.pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage)
    this.sz = new THREE.BufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage)
    this.al = new THREE.BufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage)
    g.setAttribute('position', this.pos); g.setAttribute('size', this.sz); g.setAttribute('alpha', this.al)
    g.setAttribute('seed', new THREE.BufferAttribute(Float32Array.from({ length: n }, (_, i) => (i * 0.618) % 1), 1))
    g.setDrawRange(0, 0)
    const L = LOOK[look]
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false,
      blending: L.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { uScale: { value: 400 }, uColor: { value: new THREE.Color(L.color) }, uCore: { value: new THREE.Color(L.core ?? L.color) }, uSoft: { value: L.soft }, uLumpy: { value: L.lumpy } },
    })
    this.points = new THREE.Points(g, mat)
    this.points.name = `longgun:fx:${look}`
    this.points.frustumCulled = false
    this.points.renderOrder = 2
    // points sized in metres: scale by the viewport height and the camera's focal length
    this.points.onBeforeRender = (renderer, _scene, camera) => {
      this.rendered = true
      renderer.getDrawingBufferSize(s.v2)
      // sizes are metres in the points' own frame: a scaled parent (the Gunners' group, game units per metre) scales
      // the depth they are divided by, so it scales the size too (before: 41x too small to see in the game)
      mat.uniforms.uScale.value = (s.v2.y * camera.projectionMatrix.elements[5]) / 2 * this.points.matrixWorld.getMaxScaleOnAxis()
    }
  }
  /** Takes the next slot (the oldest when all are live). */
  take(now: number, life: number, size: number, grow: number, drag: number, lift: number, at: THREE.Vector3, vel: THREE.Vector3) {
    const i = this.next
    this.next = (i + 1) % this.n
    this.born[i] = now; this.life[i] = life; this.size[i] = size; this.grow[i] = grow; this.drag[i] = drag; this.lift[i] = lift
    this.p0[i * 3] = at.x; this.p0[i * 3 + 1] = at.y; this.p0[i * 3 + 2] = at.z
    this.v0[i * 3] = vel.x; this.v0[i * 3 + 1] = vel.y; this.v0[i * 3 + 2] = vel.z
  }
  live(now: number): number {
    let n = 0
    for (let i = 0; i < this.n; i++) if (now - this.born[i] < this.life[i]) n++
    return n
  }
  /** Positions from closed-form motion (drag, lift, gravity): nothing integrated, nothing allocated. */
  tick(now: number, floor: number) {
    const P = this.pos.array as Float32Array, S = this.sz.array as Float32Array, A = this.al.array as Float32Array
    let any = false
    for (let i = 0; i < this.n; i++) {
      const age = now - this.born[i], k = age / this.life[i]
      if (k >= 1 || age < 0) { A[i] = 0; continue }
      any = true
      const d = this.drag[i], travel = d > 0 ? (1 - Math.exp(-d * age)) / d : age
      const j = i * 3
      P[j] = this.p0[j] + this.v0[j] * travel
      P[j + 1] = Math.max(floor + 0.03, this.p0[j + 1] + this.v0[j + 1] * travel + 0.5 * this.lift[i] * age * age)
      P[j + 2] = this.p0[j + 2] + this.v0[j + 2] * travel
      S[i] = this.size[i] * (1 + (this.grow[i] - 1) * k)
      A[i] = this.look === 'flash' ? 1 - k : this.look === 'pellet' ? 1 - k * k : smokeAlpha(k)
    }
    this.points.geometry.setDrawRange(0, any ? this.n : 0)
    this.points.visible = any || !this.rendered // idle: not drawn at all (CTO 18b review)
    if (any) { this.pos.needsUpdate = true; this.sz.needsUpdate = true; this.al.needsUpdate = true }
  }
}

export class MuzzleFx {
  readonly layers: Record<Look, Layer>
  /** Seconds; tests set their own clock. */
  clock: () => number = () => performance.now() / 1000
  floor = 0
  private last = NaN
  constructor(readonly scene: THREE.Object3D, private rand: () => number = Math.random) {
    this.layers = { flash: new Layer('flash', POOL.flash), pellet: new Layer('pellet', POOL.pellet), smoke: new Layer('smoke', POOL.smoke) }
    // in the scene from the start and visible until first drawn, so its shaders compile with the scene, not on the
    // first shot (P4); hidden whenever idle after that
    for (const l of Object.values(this.layers)) scene.add(l.points)
  }
  get capacity() { return POOL_SIZE }
  live(): number { const now = this.clock(); return this.layers.flash.live(now) + this.layers.pellet.live(now) + this.layers.smoke.live(now) }

  /** One shot of `kind` from the muzzle at `at`, barrel direction `dir` (unit). */
  emit(kind: FireKind, at: THREE.Vector3, dir: THREE.Vector3) {
    const f = FIRE[kind], now = this.clock(), r = this.rand
    const side = s.b.crossVectors(dir, UP)
    if (side.lengthSq() < 1e-6) side.set(1, 0, 0)
    side.normalize()
    const up = s.c.crossVectors(side, dir).normalize()
    const v = s.p, p = s.i
    p.copy(at).addScaledVector(dir, 0.06)
    // the flash: an orange bloom and a smaller hot core on it (additive: white-hot at the centre), 2-3 frames (AD8)
    this.layers.flash.take(now, FLASH_LIFE * (kind === 'lob' ? 1.3 : 1), f.flash, 1.6, 0, 0, p, v.set(0, 0, 0))
    this.layers.flash.take(now, FLASH_LIFE * 0.7, f.flash * 0.45, 1.2, 0, 0, p, v)
    const pellets = f.pellets[0] + Math.floor(r() * (f.pellets[1] - f.pellets[0] + 1))
    for (let k = 0; k < pellets; k++) {
      const a = r() * Math.PI * 2, c = Math.sqrt(r()) * f.cone
      v.copy(dir).multiplyScalar(Math.cos(c)).addScaledVector(side, Math.sin(c) * Math.cos(a)).addScaledVector(up, Math.sin(c) * Math.sin(a))
      if (f.lob) { v.multiplyScalar(9).addScaledVector(UP, 4); this.layers.pellet.take(now, 1.6, 0.09, 1, 0, -9.8, p, v) }
      else { v.multiplyScalar(22 + r() * 6); this.layers.pellet.take(now, 0.34, kind === 'spread' ? 0.035 : 0.03, 1, 0, -9.8, p, v) } // fades by ~8 m
    }
    const puffs = f.puffs[0] + Math.floor(r() * (f.puffs[1] - f.puffs[0] + 1))
    for (let k = 0; k < puffs; k++) {
      if (f.lob) { const a = (k / puffs) * Math.PI * 2; v.copy(side).multiplyScalar(Math.cos(a) * 1.2).addScaledVector(up, Math.sin(a) * 1.2).addScaledVector(dir, 0.8) } // a smoke ring
      else v.copy(dir).multiplyScalar(1.5 + r() * 1.8).addScaledVector(side, (r() - 0.5) * 0.6).addScaledVector(up, (r() - 0.3) * 0.5)
      this.layers.smoke.take(now, 1.5 + r(), f.smoke * (0.8 + r() * 0.4), 3.5, 2.2, 0.35, p, v) // billows forward, rises, drifts
    }
    this.last = NaN
  }

  /** Advances every particle to the clock (once per frame however many gunners call it). */
  tick() {
    const now = this.clock()
    if (now === this.last) return
    this.last = now
    for (const l of Object.values(this.layers)) l.tick(now, this.floor)
  }
}

const pools = new WeakMap<THREE.Object3D, MuzzleFx>()
/** The scene's muzzle-fx pool, made (and added to the scene) on first use. */
export function muzzleFx(scene: THREE.Object3D): MuzzleFx {
  let p = pools.get(scene)
  if (!p) { p = new MuzzleFx(scene); pools.set(scene, p) }
  return p
}

// ---------- the gun in a character's hands ----------

export type LongGunClip = { name: string; button?: string; time: number; duration?: number; run?: number } | null
export type LongGunOptions = {
  bone: (name: string) => THREE.Object3D | null
  /** The parent the gun (and the scene's pools) live in: the character's scene. */
  world: () => THREE.Object3D | null
  ground?: () => number
  facing?: () => THREE.Vector3
  crowd?: boolean
  /** Button -> clip times (s) a shot goes off. */
  shots?: Record<string, number[]>
  /** Time (s) in the `die` clip the gun leaves the hand (the clip's ground contact); default half the clip. */
  drop?: number
}

export class LongGun {
  template: GunTemplate | null = null
  /** The attached gun (hero mode), or null in crowd mode (an instance slot instead). */
  object: THREE.Object3D | null = null
  /** 0 = one-hand grip-frame pose, 1 = barrel through the left palm. */
  weight = 0
  tracking = false
  readonly position = new THREE.Vector3()
  readonly quaternion = new THREE.Quaternion()
  private right: Hand | null
  private left: Hand | null
  private hips: THREE.Object3D | null
  private calib = GRIP_ROT.clone()
  /** The two-hand pose relative to the one-hand pose, from the last frame the left hand was on the gun. */
  private held = new THREE.Quaternion()
  private gap: number | null = null
  private slot: { batch: Batch; owner: { slot: number } } | null = null
  private clock: { key: string; run: number; t: number; duration: number } | null = null
  private drop: { t: number; T: number; p0: THREE.Vector3; q0: THREE.Quaternion; qFlat: THREE.Quaternion; v: THREE.Vector3; hFlat: number; floor: number } | null = null
  private fx: MuzzleFx | null = null
  private visible = true
  shotsFired = 0

  constructor(private o: LongGunOptions) {
    this.right = findHand(o.bone, 'Right')
    this.left = findHand(o.bone, 'Left')
    this.hips = o.bone('Hips')
  }

  get dropped() { return !!this.drop }

  /** Swaps the gun in one call (P1): exactly one gun stays attached; shared geometry and materials are never disposed. */
  setGun(t: GunTemplate) {
    this.detach()
    this.template = t
    const w = this.o.world()
    if (this.o.crowd) {
      if (w) { const batch = batchFor(w, t); this.slot = { batch, owner: claim(batch) } }
      if (!this.visible) this.write()
    } else {
      this.object = t.object.clone() // the node tree only: geometry and materials stay shared
      this.object.visible = this.visible
      this.object.traverse((m) => { m.castShadow = true })
      if (w) w.add(this.object)
    }
  }

  private detach() {
    this.object?.removeFromParent()
    this.object = null
    if (this.slot) { release(this.slot.batch, this.slot.owner); this.slot = null }
  }

  /** Call once in the rest (idle) pose: if both hands are on the gun there, remember how they hold it. */
  calibrate() {
    const R = this.right, L = this.left
    if (!R || !L) return
    const r = s.a, l = s.b, q = s.q1
    gripFrameInto(r, q, pos(R.wrist, s.w), pos(R.index, s.i), pos(R.middle, s.m), pos(R.pinky, s.p))
    palmInto(l, pos(L.wrist, s.w), pos(L.index, s.i), pos(L.middle, s.m), pos(L.pinky, s.p))
    const gap = l.distanceTo(r)
    if (gap < 0.15 || gap > 0.9) return // not a two-handed hold: keep GRIP_ROT
    const z = s.z.subVectors(l, r).normalize()
    const up = s.y.copy(UP).applyQuaternion(s.q2.copy(q).multiply(GRIP_ROT))
    up.addScaledVector(z, -up.dot(z)).normalize()
    const x = s.x.crossVectors(up, z)
    s.q3.setFromRotationMatrix(s.mat.makeBasis(x, up, z))
    this.calib.copy(q).invert().multiply(s.q3)
    this.gap = gap
  }

  /** Per frame, after the mixer and the actor's updateMatrixWorld. `dead`: the character lies dead. */
  update(dt: number, clip: LongGunClip, dead = false) {
    const t = this.template
    if (!t || !this.right) return
    const w = this.o.world()
    if (!w) return
    if (this.object && !this.object.parent) w.add(this.object)
    if (!this.fx) this.fx = muzzleFx(w)
    const floor = this.o.ground?.() ?? 0
    this.fx.floor = floor
    if (this.drop) {
      if (!dead && clip?.name !== 'die') this.drop = null // up again: back in the hand
      else { this.fall(dt); this.write(); this.fx.tick(); return }
    }
    // the right fist, and the plain (one-hand) pose
    const R = this.right, r = s.a, fq = s.q1
    gripFrameInto(r, fq, pos(R.wrist, s.w), pos(R.index, s.i), pos(R.middle, s.m), pos(R.pinky, s.p))
    const plain = s.q2.copy(fq).multiply(this.calib)
    const dir = s.c.copy(Z).applyQuaternion(plain)
    // the left palm: on the gun when it is near where it holds it
    let want = 0
    const L = this.left, l = s.b
    if (L && !dead && !(clip && NO_TRACK.includes(clip.name))) {
      palmInto(l, pos(L.wrist, s.w), pos(L.index, s.i), pos(L.middle, s.m), pos(L.pinky, s.p))
      const reach = this.gap ?? t.anchors.support.length()
      if (s.d.copy(r).addScaledVector(dir, reach).distanceTo(l) <= TRACK_RADIUS) want = 1
    }
    this.tracking = want === 1
    this.weight = want ? Math.min(1, this.weight + dt / BLEND) : Math.max(0, this.weight - dt / BLEND)
    this.position.copy(r)
    this.quaternion.copy(plain)
    if (this.tracking) {
      const to = s.z.subVectors(l, r)
      if (to.lengthSq() > 1e-6) { // turn the barrel onto the left palm, least roll; remembered in the fist's frame
        s.q3.setFromUnitVectors(dir, to.normalize()).multiply(plain)
        this.held.copy(plain).invert().multiply(s.q3)
      }
    }
    if (this.weight > 0) { // letting go: fade from the last two-hand hold (it rides the right fist), never chase the left
      s.q3.copy(plain).multiply(this.held)
      this.quaternion.slerp(s.q3, smooth(this.weight))
    }
    if (dead) this.keepUp(floor)
    this.write()
    // shots, once per loop (P5)
    const key = clip?.button ?? clip?.name
    const times = key ? this.o.shots?.[key] : undefined
    if (clip && key && times) {
      const run = clip.run ?? 0, same = this.clock && this.clock.key === key && this.clock.run === run
      crossShots(times, same ? this.clock!.t : -1, clip.time, clip.duration ?? Infinity, this.fire)
      if (same) { this.clock!.t = clip.time; this.clock!.duration = clip.duration ?? Infinity }
      else this.clock = { key, run, t: clip.time, duration: clip.duration ?? Infinity }
    } else this.clock = null
    // death: the gun leaves the hand at the clip's ground contact (or once the clip is over)
    const dropAt = this.o.drop ?? (clip?.duration ?? 0) * 0.5
    if (dead && (clip?.name !== 'die' || clip.time >= dropAt)) this.startDrop(floor)
    this.fx.tick()
  }

  /** The one-shot `button` ran to its end: shots after the last frame's time still go off (low fps). */
  finish(button: string, run: number, duration: number) {
    const c = this.clock, times = this.o.shots?.[button]
    if (c && times && c.key === button && c.run === run) crossShots(times, c.t, duration, duration, this.fire)
    this.clock = null
  }

  private fire = () => {
    const t = this.template, w = this.o.world()
    if (!t || !w || this.drop) return
    if (!this.fx) this.fx = muzzleFx(w)
    const at = s.f.copy(t.anchors.muzzle).applyQuaternion(this.quaternion).add(this.position)
    const dir = s.x.copy(Z).applyQuaternion(this.quaternion)
    this.fx.emit(t.fire, at, dir)
    this.shotsFired++
  }

  /** A falling body's gun, still in hand: pitched up about the grip (heading kept) so the barrel tips at most
   *  FALL_TIP.maxDown below level and no corner of the gun goes under the floor (no allocation). */
  private keepUp(floor: number) {
    const dir = s.x.copy(Z).applyQuaternion(this.quaternion)
    const flat = Math.hypot(dir.x, dir.z)
    const minY = -Math.sin(FALL_TIP.maxDown)
    if (dir.y < minY) {
      // the barrel's heading, or the body's facing when it points straight down
      if (flat > 1e-3) s.y.set(dir.x / flat, 0, dir.z / flat)
      else s.y.copy(this.o.facing?.() ?? Z).setY(0).normalize()
      const c = Math.sqrt(1 - minY * minY)
      s.z.set(s.y.x * c, minY, s.y.z * c)
      this.quaternion.premultiply(s.q3.setFromUnitVectors(dir, s.z))
    }
    // then the floor: raise the barrel 10 deg at a time until the lowest corner clears it (up to level)
    for (let i = 0; i < 9 && this.position.y - this.depth(this.quaternion) < floor + FALL_TIP.floorGap; i++) {
      dir.copy(Z).applyQuaternion(this.quaternion)
      const f = Math.hypot(dir.x, dir.z)
      if (f > 1e-3) s.y.set(dir.x / f, 0, dir.z / f); else s.y.copy(this.o.facing?.() ?? Z).setY(0).normalize()
      const up = Math.min(0, Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1)) + THREE.MathUtils.degToRad(10))
      const y = Math.sin(up), c = Math.cos(up)
      s.z.set(s.y.x * c, y, s.y.z * c)
      s.q3.setFromUnitVectors(dir, s.z)
      this.quaternion.premultiply(s.q3)
    }
  }

  /** The lowest point of the gun's box below its origin, at orientation q. */
  private depth(q: THREE.Quaternion): number {
    const b = this.template!.box
    let low = Infinity
    for (let i = 0; i < 8; i++) {
      s.y.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).applyQuaternion(q)
      low = Math.min(low, s.y.y)
    }
    return -low
  }

  private startDrop(floor: number) {
    if (this.drop) return
    this.weight = 0
    const q0 = this.quaternion.clone(), p0 = this.position.clone()
    // lying on its side, barrel level, heading kept
    const z = new THREE.Vector3(0, 0, 1).applyQuaternion(q0).setY(0)
    if (z.lengthSq() < 1e-4) z.copy(this.o.facing?.() ?? Z).setY(0)
    z.normalize()
    const gx = new THREE.Vector3(1, 0, 0).applyQuaternion(q0)
    const x = UP.clone().multiplyScalar(gx.y >= 0 ? 1 : -1)
    const y = new THREE.Vector3().crossVectors(z, x)
    const qFlat = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z))
    const hFlat = this.depth(qFlat)
    const height = Math.max(0, p0.y - floor - hFlat)
    const T = THREE.MathUtils.clamp(Math.sqrt((2 * height) / 9.8), DROP.fall[0], DROP.fall[1])
    // away from the body, so it lands beside it
    const v = this.hips ? p0.clone().sub(this.hips.getWorldPosition(new THREE.Vector3())).setY(0) : new THREE.Vector3()
    if (v.lengthSq() < 1e-4) v.crossVectors(this.o.facing?.() ?? Z, UP)
    v.normalize().multiplyScalar(DROP.push)
    this.drop = { t: 0, T, p0, q0, qFlat, v, hFlat, floor }
  }

  /** The drop, in closed form: falls with a small tumble to lying flat, one small bounce, then still. */
  private fall(dt: number) {
    const d = this.drop!
    d.t += dt
    const k = Math.min(1, d.t / d.T)
    this.quaternion.slerpQuaternions(d.q0, d.qFlat, smooth(k))
    this.position.copy(d.p0).addScaledVector(d.v, Math.min(d.t, d.T))
    const rest = d.floor + d.hFlat
    if (d.t < d.T) {
      const y = d.p0.y - (d.p0.y - rest) * k * k
      this.position.y = Math.max(y, d.floor + this.depth(this.quaternion)) // never through the floor while it tumbles
    } else {
      const b = (d.t - d.T) / DROP.bounceTime
      this.position.y = rest + (b < 1 ? DROP.bounce * Math.sin(Math.PI * b) : 0)
    }
  }

  /** Shows or hides the gun with its body (a crowd gun is an instance beside the body, so hiding the body's group does
   *  not hide it). A hidden crowd gun keeps its slot under a zero-scale matrix; showing writes the pose back at once,
   *  because a settled body never rewrites its gun. */
  setVisible(on: boolean) {
    if (on === this.visible) return
    this.visible = on
    if (this.object) this.object.visible = on
    this.write()
  }

  private write() {
    if (this.object) { this.object.position.copy(this.position); this.object.quaternion.copy(this.quaternion) }
    if (this.slot) {
      s.mat.compose(this.position, this.quaternion, s.one)
      for (const m of this.slot.batch.meshes) {
        m.im.setMatrixAt(this.slot.owner.slot, this.visible ? s.mat2.multiplyMatrices(s.mat, m.local) : s.none)
        m.im.instanceMatrix.needsUpdate = true
      }
    }
  }

  dispose() { this.detach(); this.template = null }
}
