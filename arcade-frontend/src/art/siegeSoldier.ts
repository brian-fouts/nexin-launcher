// Nexin Siege's soldier (docs/art/nexin-siege.md "Soldiers", "Movement"): one body and 38-bone rig for all classes, near
// (2.9k triangles) and far (0.8k), a rifle in both hands. The clips are baked into flat arrays once; each frame blends
// the legs by the real velocity (siegeSoldierMotion.ts), lays the arms over them by the state graph
// (siegeSoldierGraph.ts), turns the chest until the barrel points at the cursor, and holds planted feet where they
// landed. The model is private art (/art/siege, art.lock); the rifle is ours (/models/siege).
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { AnimFsm } from './animGraph'
import { ARMS, BODY, CLIPS } from './siegeSoldierGraph'
import { CLIP_INFO, GAITS, SoldierMotion, smooth, wrap } from './siegeSoldierMotion'

export const SIEGE_TEAM = { own: '#58b4f0', enemy: '#ff834e' } as const
const FPS = 30
const UP = new THREE.Vector3(0, 1, 0)
/** seconds a reload takes in the game (numbers doc), and each death */
export const RELOAD_S = 2, DIE_S = 1, SHOT_S = 0.2

type Clip = { frames: number; dur: number; loop: boolean; q: Float32Array; hips: Float32Array; pack: Float32Array }

export type SoldierArt = {
  names: string[]; parent: Int16Array; restQ: THREE.Quaternion[]; restP: THREE.Vector3[]
  id: Record<string, number>
  clips: Record<string, Clip>
  near: THREE.SkinnedMesh; far: THREE.SkinnedMesh
  inverses: THREE.Matrix4[]
  rifle: THREE.Mesh; rifleFar: THREE.Mesh
  support: THREE.Vector3; muzzle: THREE.Vector3
  own: THREE.Material; enemy: THREE.Material
  /** his own look and the paint mask over it, for a batch's shader */
  base: THREE.MeshStandardMaterial; mask: THREE.Texture
  /** the same paints going dull, step by step, on a corpse */
  fallen: { own: THREE.Material[]; enemy: THREE.Material[] }
  /** the gun's turn in the right hand, the left hand's turn in the gun's frame, both balls' height standing flat */
  gunQ: THREE.Quaternion; gripP: THREE.Vector3; leftQ: THREE.Quaternion; flat: [number, number]; flatQ: [THREE.Quaternion, THREE.Quaternion]
}

/** Team paint by mask (red: painted, green: the enemy's two dark bars), over the plate's own wear. */
function paint(base: THREE.MeshStandardMaterial, mask: THREE.Texture, colour: string, bars: boolean, dull = 0): THREE.Material {
  const m = base.clone()
  m.metalness = 0.35; m.roughness = 1; m.side = THREE.FrontSide
  m.onBeforeCompile = (s) => {
    s.uniforms.uMask = { value: mask }
    s.uniforms.uTeam = { value: new THREE.Color(colour) }
    s.uniforms.uBars = { value: bars ? 1 : 0 }
    s.uniforms.uDull = { value: dull }
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uMask; uniform vec3 uTeam; uniform float uBars; uniform float uDull;')
      .replace('#include <map_fragment>', `#include <map_fragment>
  vec2 tm = texture2D(uMask, vMapUv).rg;
  float wearL = dot(diffuseColor.rgb, vec3(.3, .6, .1));
  float bar = min(tm.g, tm.r) * uBars;
  vec3 pc = uTeam * clamp(.76 + wearL * 3., .66, 1.12);
  pc = mix(pc, mix(vec3(dot(pc, vec3(.3, .6, .1))), pc, .35) * .13, uDull);
  diffuseColor.rgb = diffuseColor.rgb * (1. - tm.r) + pc * (tm.r - bar) + vec3(.012, .011, .012) * bar;`)
  }
  m.customProgramCacheKey = () => 'siege-paint'
  return m
}

const DULL = [0.3, 0.55, 0.8, 1]
const Q = () => new THREE.Quaternion(), V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)

export function bakeClips(scene: THREE.Object3D, anims: THREE.AnimationClip[], names: string[]): Record<string, Clip> {
  const out: Record<string, Clip> = {}
  const rest = names.map((n) => scene.getObjectByName(n)!)
  for (const name of CLIPS) {
    const a = anims.find((c) => c.name === name)
    if (!a) throw new Error(`soldier.glb has no clip ${name}`)
    const dur = CLIP_INFO[name].dur, frames = Math.round(dur * FPS) + 1
    const c: Clip = { frames, dur, loop: CLIP_INFO[name].loop, q: new Float32Array(frames * names.length * 4), hips: new Float32Array(frames * 3), pack: new Float32Array(frames * 3) }
    names.forEach((n, b) => {
      const qt = a.tracks.find((t) => t.name === `${n}.quaternion`), it = qt && (qt as unknown as { createInterpolant(): { evaluate(t: number): ArrayLike<number> } }).createInterpolant()
      for (let f = 0; f < frames; f++) { const v = it ? it.evaluate(f / FPS) : rest[b].quaternion.toArray(); for (let k = 0; k < 4; k++) c.q[(f * names.length + b) * 4 + k] = v[k] as number }
      if (n !== 'Hips' && n !== 'pack') return
      const pt = a.tracks.find((t) => t.name === `${n}.position`), ip = pt && (pt as unknown as { createInterpolant(): { evaluate(t: number): ArrayLike<number> } }).createInterpolant(), to = n === 'Hips' ? c.hips : c.pack
      for (let f = 0; f < frames; f++) { const v = ip ? ip.evaluate(f / FPS) : rest[b].position.toArray(); for (let k = 0; k < 3; k++) to[f * 3 + k] = v[k] as number }
    })
    out[name] = c
  }
  return out
}

let cache: Promise<SoldierArt> | null = null
/** Loads and prepares the soldier once. `url` resolves art paths (artUrl where the site has versions). */
export function loadSoldier(url: (u: string) => string = (u) => u): Promise<SoldierArt> {
  return (cache ??= build(url).catch((e) => { cache = null; throw e }))
}
async function build(url: (u: string) => string): Promise<SoldierArt> {
  const gl = new GLTFLoader()
  const [s, r, mask] = await Promise.all([gl.loadAsync(url('/art/siege/soldier.glb')), gl.loadAsync('/models/siege/rifle.glb'), new THREE.TextureLoader().loadAsync(url('/art/siege/soldier-mask.png'))])
  mask.flipY = false; mask.colorSpace = THREE.NoColorSpace; mask.anisotropy = 4
  return assembleSoldier(s.scene, s.animations, r.scene, mask)
}
/** Puts the loaded parts together (the tests hand in a stick figure). */
export function assembleSoldier(body: THREE.Object3D, anims: THREE.AnimationClip[], gun: THREE.Object3D, mask: THREE.Texture): SoldierArt {
  const near = body.getObjectByName('near') as THREE.SkinnedMesh, far = body.getObjectByName('far') as THREE.SkinnedMesh
  const bones = near.skeleton.bones, order: THREE.Bone[] = []
  const walk = (b: THREE.Object3D) => { if (bones.includes(b as THREE.Bone)) order.push(b as THREE.Bone); b.children.forEach(walk) }
  walk(body)
  const names = order.map((b) => b.name), id = Object.fromEntries(names.map((n, i) => [n, i]))
  const clips = bakeClips(body, anims, names)
  const base = near.material as THREE.MeshStandardMaterial
  for (const t of [base.map, base.normalMap, base.roughnessMap]) if (t) t.anisotropy = 4
  const rifle = gun.getObjectByName('rifle') as THREE.Mesh, rifleFar = gun.getObjectByName('rifle-far') as THREE.Mesh
  const at = (n: string) => rifle.getObjectByName(n)!.position.clone(), support = at('support'), muzzle = at('muzzle')
  for (const c of [...rifle.children]) rifle.remove(c)
  const gm = rifle.material as THREE.MeshStandardMaterial
  gm.metalness = 0.4; gm.side = THREE.FrontSide
  const art: SoldierArt = {
    names, id, parent: Int16Array.from(order.map((b) => (b.parent && id[b.parent.name] !== undefined ? id[b.parent.name] : -1))),
    restQ: order.map((b) => b.quaternion.clone()), restP: order.map((b) => b.position.clone()), clips, near, far,
    inverses: names.map((n) => near.skeleton.boneInverses[bones.findIndex((b) => b.name === n)].clone()),
    rifle, rifleFar, support, muzzle, base, mask, own: paint(base, mask, SIEGE_TEAM.own, false), enemy: paint(base, mask, SIEGE_TEAM.enemy, true),
    fallen: { own: DULL.map((d) => paint(base, mask, SIEGE_TEAM.own, false, d)), enemy: DULL.map((d) => paint(base, mask, SIEGE_TEAM.enemy, true, d)) },
    gunQ: Q(), gripP: V(), leftQ: Q(), flat: [0, 0], flatQ: [Q(), Q()],
  }
  // both meshes keep their own bone order: point each at ours
  for (const m of [near, far]) remap(m, names)
  calibrate(art)
  return art
}
function remap(m: THREE.SkinnedMesh, names: string[]): void {
  const map = m.skeleton.bones.map((b) => names.indexOf(b.name)), si = m.geometry.getAttribute('skinIndex')
  for (let i = 0; i < si.count; i++) si.setXYZW(i, map[si.getX(i)], map[si.getY(i)], map[si.getZ(i)], map[si.getW(i)])
}
/** In the aim pose the barrel is level and straight ahead: that fixes how the gun sits in the right hand. */
function calibrate(art: SoldierArt): void {
  const p = new Pose(art), h = art.id.RightHand, l = art.id.LeftHand
  p.clear(); p.add(art.clips.idle, 0, 1); p.normalize(); p.fk(0)
  art.gripP.copy(art.restP[art.id.weapon])
  art.gunQ.copy(p.mq[h]).invert()
  art.leftQ.copy(p.mq[l]) // the gun's frame is the body's here
  for (const f of [0, 1] as const) { const b = f ? art.id.RightToeBase : art.id.LeftToeBase; art.flat[f] = p.mp[b].y }
}

/** One blended skeleton pose: local turns, then model-space turns and places (parents come first). */
class Pose {
  readonly q: THREE.Quaternion[]; readonly mq: THREE.Quaternion[]; readonly mp: THREE.Vector3[]
  readonly hips = V(); readonly pack = V()
  readonly art: SoldierArt
  constructor(art: SoldierArt) { this.art = art; this.q = art.names.map(Q); this.mq = art.names.map(Q); this.mp = art.names.map(() => V()) }
  clear(): void { for (const q of this.q) q.set(0, 0, 0, 0); this.hips.set(0, 0, 0); this.pack.set(0, 0, 0) }
  /** adds clip `c` at time `t` with weight `w` */
  add(c: Clip, t: number, w: number): void {
    const n = this.q.length, last = c.frames - 1
    let f = c.loop ? (((t / c.dur) % 1) + 1) % 1 * last : Math.min(last, Math.max(0, t * FPS))
    const i = Math.min(last - 1, Math.floor(f)); f -= i
    for (let b = 0; b < n; b++) {
      const o = (i * n + b) * 4, e = o + n * 4, q = this.q[b], s = c.q
      const sg = s[o] * s[e] + s[o + 1] * s[e + 1] + s[o + 2] * s[e + 2] + s[o + 3] * s[e + 3] < 0 ? -f : f
      const x = s[o] * (1 - f) + s[e] * sg, y = s[o + 1] * (1 - f) + s[e + 1] * sg, z = s[o + 2] * (1 - f) + s[e + 2] * sg, v = s[o + 3] * (1 - f) + s[e + 3] * sg
      const k = q.x * x + q.y * y + q.z * z + q.w * v < 0 ? -w : w
      q.set(q.x + x * k, q.y + y * k, q.z + z * k, q.w + v * k)
    }
    const a = i * 3
    for (const [to, s] of [[this.hips, c.hips], [this.pack, c.pack]] as const) { to.x += w * (s[a] * (1 - f) + s[a + 3] * f); to.y += w * (s[a + 1] * (1 - f) + s[a + 4] * f); to.z += w * (s[a + 2] * (1 - f) + s[a + 5] * f) }
  }
  normalize(): void { for (const q of this.q) q.normalize() }
  /** model space from bone `from` on */
  fk(from: number): void {
    const { parent, restP, id } = this.art
    for (let b = from; b < this.q.length; b++) {
      const p = parent[b], lp = b === id.Hips ? this.hips : b === id.pack ? this.pack : restP[b]
      if (p < 0) { this.mq[b].copy(this.q[b]); this.mp[b].copy(lp) } else { this.mq[b].multiplyQuaternions(this.mq[p], this.q[b]); this.mp[b].copy(lp).applyQuaternion(this.mq[p]).add(this.mp[p]) }
    }
  }
}

const q1 = Q(), q2 = Q(), q3 = Q(), v1 = V(), v2 = V(), v3 = V(), v4 = V(), v5 = V()

/** m the hips may sink to keep a planted foot where it is; past SINK that foot lifts */
const SINK = 0.06, MAX_SINK = 0.18

const ARM_STATES = ['aim', 'fire', 'low', 'reload', 'hit'] as const
/** reload clip seconds (game time) between which the left hand leaves the gun for the magazine */
const MAG_OUT = [0.28, 1.5] as const

export class SiegeSoldier {
  readonly root = new THREE.Group()
  readonly motion = new SoldierMotion()
  readonly body = new AnimFsm(BODY)
  readonly arms = new AnimFsm(ARMS)
  readonly near: THREE.SkinnedMesh
  readonly far: THREE.SkinnedMesh
  readonly gun: THREE.Mesh
  readonly gunFar: THREE.Mesh
  readonly bones: THREE.Bone[]
  /** read back by the check harness: the balls of both feet, the barrel's direction and the muzzle, world space */
  readonly feet = [V(), V()]
  readonly barrel = V(0, 0, 1)
  readonly muzzle = V()
  private legs: Pose; private up: Pose; private mix: Pose
  private aw = new Float64Array(ARM_STATES.length)
  private t = 0
  private reloadT = 0; private hitT = 9; private fireT = 9; private dieT = -1; private dieClip = 'die_back'
  private hx = 0; private hz = 1
  private wish: 'aim' | 'fire' | 'low' = 'aim'
  private asked: 'reload' | 'hit' | null = null
  private x = 0; private z = 0
  private legLen: [number, number][]
  private armLen: [number, number]

  readonly art: SoldierArt
  constructor(art: SoldierArt, enemy = false) {
    this.art = art
    this.legs = new Pose(art); this.up = new Pose(art); this.mix = new Pose(art)
    this.bones = art.names.map((n) => { const b = new THREE.Bone(); b.name = n; return b })
    this.bones.forEach((b, i) => { b.position.copy(art.restP[i]); b.quaternion.copy(art.restQ[i]); if (art.parent[i] >= 0) this.bones[art.parent[i]].add(b); else this.root.add(b) })
    const sk = new THREE.Skeleton(this.bones, art.inverses)
    const mesh = (m: THREE.SkinnedMesh) => { const s = new THREE.SkinnedMesh(m.geometry, art.own); s.bind(sk, new THREE.Matrix4()); s.castShadow = true; s.receiveShadow = true; s.frustumCulled = false; this.root.add(s); return s }
    this.near = mesh(art.near); this.far = mesh(art.far)
    const g = (m: THREE.Mesh) => { const s = new THREE.Mesh(m.geometry, m.material); s.castShadow = true; this.bones[art.id.weapon].add(s); return s }
    this.gun = g(art.rifle); this.gunFar = g(art.rifleFar)
    const len = (n: string) => art.restP[art.id[n]].length()
    this.legLen = [[len('LeftLeg'), len('LeftFoot')], [len('RightLeg'), len('RightFoot')]]
    this.armLen = [len('LeftForeArm'), len('LeftHand')]
    this.aw[0] = 1
    this.setTeam(enemy); this.setFar(false)
  }
  private foe = false
  setTeam(enemy: boolean): void { this.foe = enemy; this.near.material = this.far.material = enemy ? this.art.enemy : this.art.own }
  setFar(far: boolean): void { this.near.visible = this.gun.visible = !far; this.far.visible = this.gunFar.visible = far }
  get dead(): boolean { return this.dieT >= 0 }
  /** the clip he falls by */
  get falls(): string { return this.dieClip }
  /** the gun may fire: up at the cursor, nothing else in hand */
  get ready(): boolean { const s = ARMS.names[this.arms.s]; return !this.dead && (s === 'aim' || s === 'fire') && this.aw[0] + this.aw[1] > 0.75 }

  reset(x: number, z: number, aim: number): void {
    this.motion.reset(x, z, aim); this.body.snap(BODY.ids.idle, this.t); this.arms.snap(ARMS.ids.aim, this.t)
    this.aw.fill(0); this.aw[0] = 1; this.hitT = this.fireT = 9; this.dieT = -1; this.reloadT = 0; this.asked = null; this.setTeam(this.foe)
  }
  shot(): void { this.fireT = 0 }
  reload(): void { if (!this.dead) this.asked = 'reload' }
  /** hit by something flying along (dx, dz) */
  hit(dx: number, dz: number): void { if (this.dead) return; const l = Math.hypot(dx, dz) || 1; this.hx = dx / l; this.hz = dz / l; this.hitT = 0; this.asked = 'hit' }
  /** falls away from the shot: back when it comes from the front, on his face from behind */
  die(dx: number, dz: number): void {
    if (this.dead) return
    this.dieClip = dx * Math.sin(this.motion.body) + dz * Math.cos(this.motion.body) > 0 ? 'die_front' : 'die_back'
    this.body.request(BODY.ids[this.dieClip], this.t); this.arms.request(ARMS.ids.limp, this.t); this.dieT = 0
  }

  /** One frame: where he is, how fast he really moves, where he points. */
  update(dt: number, x: number, z: number, vx: number, vz: number, aim: number, o: { sprint?: boolean; firing?: boolean } = {}): void {
    this.t += dt; this.x = x; this.z = z
    const m = this.motion, { art } = this, id = art.id
    this.hitT += dt; this.fireT += dt
    if (!this.dead) {
      m.update(dt, x, z, vx, vz, aim, o.sprint)
      this.body.request(BODY.ids[m.state], this.t)
      this.wish = m.state === 'sprint' ? 'low' : o.firing ? 'fire' : 'aim'
      const a = this.arms, done = ARMS.names[a.s] === 'reload' ? this.reloadT >= RELOAD_S : this.hitT >= 0.3
      if (this.asked) { a.request(ARMS.ids[this.asked], this.t); this.asked = null }
      else if (ARMS.names[a.target] !== 'hit' && !(ARMS.names[a.target] === 'reload' && !(ARMS.names[a.s] === 'reload' && done))) a.request(ARMS.ids[this.wish], this.t)
      const was = a.s
      a.step(this.t, 0, done)
      if (a.s !== was && ARMS.names[a.s] === 'reload' && ARMS.names[was] !== 'hit') this.reloadT = 0
      if (ARMS.names[a.s] === 'reload') this.reloadT += dt
    } else { this.dieT += dt; this.arms.step(this.t, 0, false) }
    this.body.step(this.t, 0, false)

    // legs: the gait blend at the shared phase, or standing
    const L = this.legs, U = this.up, M = this.mix, twist = wrap(aim - m.body)
    L.clear()
    if (m.still > 0) L.add(art.clips.idle, this.t, m.still)
    for (let i = 0; i < GAITS.length; i++) if (m.w[i] > 0) { const c = art.clips[GAITS[i]]; L.add(c, m.phase * c.dur, m.w[i]) }
    L.normalize(); L.fk(0)

    // arms: the state's pose, with a third of the stride's own sway
    let sum = 0
    const st = ARMS.names[this.arms.s], fade = Math.max(0.03, this.arms.fade || 0.1)
    for (let i = 0; i < ARM_STATES.length; i++) { const on = ARM_STATES[i] === st ? 1 : 0, d = dt / fade; this.aw[i] = on ? Math.min(1, this.aw[i] + d) : Math.max(0, this.aw[i] - d); sum += this.aw[i] }
    if (sum < 1e-6) { this.aw[0] = 1; sum = 1 }
    const w = (i: number) => this.aw[i] / sum, aimW = w(0) + w(1), sway = (1 - m.still) * 0.3
    U.clear()
    if (aimW) U.add(art.clips.idle, this.t, aimW * (1 - sway))
    if (w(3)) U.add(art.clips.reload, (this.reloadT / RELOAD_S) * art.clips.reload.dur, w(3))
    if (w(4)) { U.add(art.clips.hit, 0.12 + this.hitT * 1.6, w(4) * 0.6); U.add(art.clips.idle, this.t, w(4) * 0.4) }
    if (w(2)) { const c = art.clips.sprint; U.add(c, m.phase * c.dur, w(2)) }
    for (let b = 0; b < L.q.length; b++) { const q = U.q[b], s = L.q[b], k = aimW * sway * (q.dot(s) < 0 ? -1 : 1); q.set(q.x + s.x * k, q.y + s.y * k, q.z + s.z * k, q.w + s.w * k) }
    U.hips.copy(L.hips); U.normalize(); U.fk(0)

    // the body: hips from the legs, leaning into the acceleration about the knees, dropped under load
    const load = this.dead ? 0 : 1, c = Math.cos(m.body), n = Math.sin(m.body)
    const lx = (m.leanX * c - m.leanZ * n) * load, lz = (m.leanX * n + m.leanZ * c) * load, tilt = Math.hypot(lx, lz)
    const kick = Math.exp(-this.hitT * 14) * (1 - Math.exp(-this.hitT * 90)) * load, hc = this.hx * c - this.hz * n, hs = this.hx * n + this.hz * c
    if (tilt > 1e-5) q1.setFromAxisAngle(v1.set(lz / tilt, 0, -lx / tilt), tilt); else q1.identity() // full tilt: the chest
    q2.identity().slerp(q1, 0.6) // the hips
    M.hips.copy(L.hips); M.pack.copy(L.pack)
    M.hips.y -= m.drop * load
    M.hips.x += lx * 0.3 + hc * kick * 0.05; M.hips.z += lz * 0.3 + hs * kick * 0.05
    for (let b = 0; b < M.q.length; b++) M.q[b].copy(UPPER[art.names[b]] ?? true ? U.q[b] : L.q[b])
    const hq = M.q[id.Hips].copy(L.q[id.Hips]).premultiply(q2)
    // legs and feet: planted feet stay where they are in the world
    M.mq[id.Hips].copy(hq); M.mp[id.Hips].copy(M.hips)
    if (!this.dead) {
      let sink = 0
      for (const f of [0, 1] as const) { const toe = id[f ? 'RightToeBase' : 'LeftToeBase'], ball = L.mp[toe]; m.plant(f, dt, ball.x, ball.z, Math.max(0, ball.y - art.flat[f])); const s = this.reach(f, c, n); if (s > SINK && (m.moving || s > MAX_SINK || (f ? m.left : m.right).planted)) m.release(f); sink = Math.max(sink, Math.min(s, MAX_SINK)) }
      M.hips.y -= sink; M.mp[id.Hips].copy(M.hips) // a planted leg at full stretch takes the hips down, as a runner's does
    }
    for (const f of [0, 1] as const) this.leg(f, c, n)

    // the chest's own target: the arms' pose turned to the cursor, leaning with the body
    const s2 = id.Spine2
    q3.copy(U.mq[s2])
    const free = 1 - w(2)
    q2.setFromAxisAngle(UP, twist * free)
    q3.premultiply(q2).premultiply(q1)
    if (kick > 1e-3) q3.premultiply(q2.setFromAxisAngle(v1.set(hs, 0, -hc), kick * 0.3))
    for (let pass = 0; pass < 2; pass++) {
      this.spine(q3)
      M.fk(id.Spine)
      // the gun in the right hand; the barrel level and at the cursor
      this.holdGun()
      const pw = (aimW + w(4) * 0.85) * load
      if (pass || pw < 1e-3) break
      v1.set(0, 0, 1).applyQuaternion(M.mq[id.weapon])
      const yaw = Math.atan2(v1.x, v1.z), pitch = Math.asin(Math.max(-1, Math.min(1, v1.y)))
      q3.premultiply(q2.setFromAxisAngle(v2.set(Math.cos(yaw), 0, -Math.sin(yaw)), pitch * 0.9 * pw)) // about his own right
      q3.premultiply(q2.setFromAxisAngle(UP, wrap(twist - yaw) * pw))
    }
    // recoil: the gun jumps back into the shoulder, twice a frame's worth at most
    const rec = Math.exp(-this.fireT * 22) * (this.fireT < 0.5 ? 1 : 0)
    if (rec > 0.01) { M.mp[id.weapon].add(v1.set(0, 0.006, -0.045 * rec).applyQuaternion(M.mq[id.weapon])); this.localPos(id.weapon) } else this.bones[id.weapon].position.copy(art.restP[id.weapon])
    const r = this.reloadT, away = w(3) * smooth(r, MAG_OUT[0], MAG_OUT[0] + 0.16) * (1 - smooth(r, MAG_OUT[1], MAG_OUT[1] + 0.2))
    this.leftArm((1 - away) * load * (1 - w(2) * 0.15))
    // the head looks where he aims
    const hd = id.Head, nk = id.Neck
    q2.setFromAxisAngle(UP, wrap(aim - m.body) * free + 0).premultiply(q1).multiply(this.headRest(hd))
    M.mq[hd].slerp(q2, 0.75 * load)
    if (kick > 1e-3) M.mq[hd].premultiply(q2.setFromAxisAngle(v1.set(hs, 0, -hc), kick * 0.5))
    M.q[hd].copy(M.mq[nk]).invert().multiply(M.mq[hd])

    if (this.dead) this.fall()
    // to the bones
    for (let b = 0; b < M.q.length; b++) this.bones[b].quaternion.copy(M.q[b])
    this.bones[id.Hips].position.copy(M.hips); this.bones[id.pack].position.copy(M.pack)
    this.root.position.set(this.x, 0, this.z); this.root.rotation.y = m.body
    // for the checks and the shots
    v1.set(0, 0, 1).applyQuaternion(M.mq[id.weapon]); this.barrel.set(v1.x * c + v1.z * n, v1.y, -v1.x * n + v1.z * c)
    v1.copy(art.muzzle).applyQuaternion(M.mq[id.weapon]).add(M.mp[id.weapon]); this.muzzle.set(this.x + v1.x * c + v1.z * n, v1.y, this.z - v1.x * n + v1.z * c)
  }

  /** how dull his paint is, 0 alive to 1 a corpse, and where the gun is: for a batch (siegeCrowd.ts), set by writeBones */
  get dull(): number { const f = this.dead ? Math.floor(smooth(this.dieT, 0.1, 0.8) * DULL.length) : 0; return f ? DULL[f - 1] : 0 }
  readonly gunAt = new THREE.Matrix4()
  /** This frame's bones in the world, three rows of four numbers a bone from out[at]: a batch draws many men at once
   *  from them, without a scene object each. */
  writeBones(out: Float32Array, at: number): void {
    const { parent, inverses, id } = this.art, M = this.mix
    for (let b = 0; b < this.bones.length; b++) {
      const o = this.bones[b], p = parent[b], pq = p < 0 ? this.root.quaternion : M.mq[p], pp = p < 0 ? this.root.position : M.mp[p]
      M.mp[b].copy(o.position).applyQuaternion(pq).add(pp); M.mq[b].multiplyQuaternions(pq, o.quaternion) // parents come first
      bm.compose(M.mp[b], M.mq[b], ONE)
      if (b === id.weapon) this.gunAt.copy(bm)
      const e = bm.multiply(inverses[b]).elements, k = at + b * 12
      out[k] = e[0]; out[k + 1] = e[4]; out[k + 2] = e[8]; out[k + 3] = e[12]; out[k + 4] = e[1]; out[k + 5] = e[5]; out[k + 6] = e[9]; out[k + 7] = e[13]; out[k + 8] = e[2]; out[k + 9] = e[6]; out[k + 10] = e[10]; out[k + 11] = e[14]
    }
  }

  private headQ: THREE.Quaternion | null = null
  private headRest(hd: number): THREE.Quaternion {
    if (!this.headQ) { const p = new Pose(this.art); p.clear(); p.add(this.art.clips.idle, 0, 1); p.normalize(); p.fk(0); this.headQ = p.mq[hd].clone() }
    return this.headQ
  }
  private localPos(b: number): void {
    const M = this.mix, p = this.art.parent[b]
    this.bones[b].position.copy(M.mp[b]).sub(M.mp[p]).applyQuaternion(v4q.copy(M.mq[p]).invert())
  }

  /** the turn from the hips to the chest, shared by the three spine bones */
  private spine(chest: THREE.Quaternion): void {
    const M = this.mix, id = this.art.id, U = this.up
    const a = M.mq[id.Hips], need = sq1.copy(a).invert().multiply(chest), have = sq2.copy(U.q[id.Spine]).multiply(U.q[id.Spine1]).multiply(U.q[id.Spine2])
    // local correction per joint: a third of (need * have^-1), applied in the hips' frame
    const d = sq3.copy(need).multiply(sq4.copy(have).invert())
    const t1 = sq5.identity().slerp(d, 1 / 3), t2 = sq6.identity().slerp(d, 2 / 3)
    const h1 = sq7.copy(t1).multiply(U.q[id.Spine]), h2 = sq8.copy(t2).multiply(sq9.copy(U.q[id.Spine]).multiply(U.q[id.Spine1]))
    M.q[id.Spine].copy(h1)
    M.q[id.Spine1].copy(sq9.copy(h1).invert()).multiply(h2)
    M.q[id.Spine2].copy(sq9.copy(h2).invert()).multiply(need)
  }

  private holdGun(): void {
    const M = this.mix, { id, gunQ, gripP } = this.art, h = id.RightHand, g = id.weapon
    M.q[g].copy(gunQ); M.mq[g].multiplyQuaternions(M.mq[h], gunQ); M.mp[g].copy(gripP).applyQuaternion(M.mq[h]).add(M.mp[h])
  }

  /** where the ankle of a foot belongs (v4, body's frame) with its turn in lq1; a foot left far behind rolls up onto its ball */
  private ankle(f: 0 | 1, c: number, n: number, hip: THREE.Vector3): number {
    const { id, flat, restP } = this.art, F = f ? this.motion.right : this.motion.left, wx = F.x - this.x, wz = F.z - this.z, [a, b] = this.legLen[f], max = (a + b) * 0.992
    const fq = lq1.copy(this.legs.mq[id[f ? 'RightFoot' : 'LeftFoot']]).premultiply(lq2.setFromAxisAngle(UP, F.yaw)), side = v5.set(1, 0, 0).applyQuaternion(fq); side.y = 0; side.normalize()
    for (let i = 0; ; i++) {
      v4.copy(restP[id[f ? 'RightToeBase' : 'LeftToeBase']]).applyQuaternion(fq).negate().add(v3.set(wx * c - wz * n, flat[f] + F.h, wx * n + wz * c))
      const d = v4.distanceTo(hip)
      if (d <= max || i === 6) return d
      fq.premultiply(lq2.setFromAxisAngle(side, Math.min(0.13, (d - max) * 7 + 0.01)))
    }
  }
  private hipOf(f: 0 | 1, out: THREE.Vector3): THREE.Vector3 { const { id, restP } = this.art, M = this.mix; return out.copy(restP[id[f ? 'RightUpLeg' : 'LeftUpLeg']]).applyQuaternion(M.mq[id.Hips]).add(M.hips) }
  /** how far the hips must sink for a planted foot to stay where it is */
  private reach(f: 0 | 1, c: number, n: number): number {
    if (!(f ? this.motion.right : this.motion.left).planted) return 0
    const hip = this.hipOf(f, v1), d = this.ankle(f, c, n, hip), max = (this.legLen[f][0] + this.legLen[f][1]) * 0.99
    if (d <= max) return 0
    const flat2 = (v4.x - hip.x) ** 2 + (v4.z - hip.z) ** 2, tall = max * max - flat2
    return tall <= 0 ? 1 : Math.max(0, hip.y - v4.y - Math.sqrt(tall))
  }

  private leg(f: 0 | 1, c: number, n: number): void {
    const { id, flat, parent } = this.art, M = this.mix, L = this.legs, s = f ? 'Right' : 'Left'
    const up = id[s + 'UpLeg'], kn = id[s + 'Leg'], an = id[s + 'Foot'], toe = id[s + 'ToeBase']
    if (this.dead) { for (const b of [up, kn, an, toe]) { M.q[b].copy(L.q[b]); M.mq[b].multiplyQuaternions(M.mq[parent[b]], M.q[b]) } return }
    const F = f ? this.motion.right : this.motion.left, [a, b] = this.legLen[f], max = (a + b) * 0.992
    const hip = this.hipOf(f, v1)
    this.ankle(f, c, n, hip)
    const fq = lq1
    const d = Math.min(max, Math.max(0.2, v4.distanceTo(hip)))
    const dir = v4.sub(hip).normalize()
    // the knee keeps the clip's side of the leg, turned with the foot
    const pole = v2.copy(L.mp[kn]).sub(L.mp[up])
    const ld = v3.copy(L.mp[an]).sub(L.mp[up]).normalize()
    pole.addScaledVector(ld, -pole.dot(ld)).applyAxisAngle(UP, F.yaw * 0.5)
    pole.z += 0.02 // never backwards
    pole.addScaledVector(dir, -pole.dot(dir)).normalize()
    const ca = (a * a + d * d - b * b) / (2 * a * d), sa = Math.sqrt(Math.max(0, 1 - ca * ca))
    const thigh = v5.copy(dir).multiplyScalar(ca).addScaledVector(pole, sa)
    this.aimBone(up, L.mq[up], L.mp[kn], L.mp[up], thigh)
    const knee = v3.copy(hip).addScaledVector(thigh, a)
    const shin = v2.copy(hip).addScaledVector(dir, d).sub(knee).normalize()
    this.aimBone(kn, L.mq[kn], L.mp[an], L.mp[kn], shin)
    M.mq[an].copy(fq)
    M.q[an].copy(M.mq[kn]).invert().multiply(fq); M.q[toe].copy(L.q[toe])
    // where the ball really ended (the checks read it)
    const end = v5.copy(this.art.restP[toe]).applyQuaternion(fq).add(knee.addScaledVector(shin, b))
    this.feet[f].set(this.x + end.x * c + end.z * n, end.y - flat[f], this.z - end.x * n + end.z * c)
  }
  /** turns bone b (from its clip pose, where it points from `p` to `to`) to point along `dir` */
  private aimBone(b: number, clipQ: THREE.Quaternion, to: THREE.Vector3, p: THREE.Vector3, dir: THREE.Vector3): void {
    const M = this.mix
    lq2.setFromUnitVectors(av.copy(to).sub(p).normalize(), dir)
    M.mq[b].multiplyQuaternions(lq2, clipQ)
    M.q[b].copy(lq3.copy(M.mq[this.art.parent[b]]).invert()).multiply(M.mq[b])
  }

  /** the left hand on the gun's fore-end */
  private leftArm(k: number): void {
    if (k < 1e-3) return
    const M = this.mix, { id, support, leftQ } = this.art, g = id.weapon, sh = id.LeftArm, el = id.LeftForeArm, hd = id.LeftHand
    const [a, b] = this.armLen, hq = lq1.copy(M.mq[g]).multiply(leftQ), palm = v2.copy(PALM).applyQuaternion(hq)
    const t = v1.copy(support).applyQuaternion(M.mq[g]).add(M.mp[g]).sub(palm)
    t.lerpVectors(M.mp[hd], t, k)
    const s = M.mp[sh], dir = v3.copy(t).sub(s), d = Math.min((a + b) * 0.995, Math.max(0.15, dir.length())); dir.normalize()
    const pole = v4.copy(M.mp[el]).sub(s); pole.y -= 0.08; pole.addScaledVector(dir, -pole.dot(dir)).normalize()
    const ca = (a * a + d * d - b * b) / (2 * a * d), sa = Math.sqrt(Math.max(0, 1 - ca * ca))
    const u = v5.copy(dir).multiplyScalar(ca).addScaledVector(pole, sa), elbow = v2.copy(s).addScaledVector(u, a)
    const from = av2.copy(M.mp[el]), hand = av3.copy(M.mp[hd])
    lq2.setFromUnitVectors(av.copy(from).sub(s).normalize(), u); M.mq[sh].premultiply(lq2)
    lq2.setFromUnitVectors(av.copy(hand).sub(from).normalize(), v4.copy(s).addScaledVector(dir, d).sub(elbow).normalize()); M.mq[el].premultiply(lq2)
    M.q[sh].copy(lq3.copy(M.mq[id.LeftShoulder]).invert()).multiply(M.mq[sh]); M.q[el].copy(lq3.copy(M.mq[sh]).invert()).multiply(M.mq[el])
    M.mq[hd].slerp(hq, k); M.q[hd].copy(lq3.copy(M.mq[el]).invert()).multiply(M.mq[hd])
  }

  /** the death clip over the last living pose; a still body after DIE_S */
  private fall(): void {
    const fade = Math.floor(smooth(this.dieT, 0.1, 0.8) * DULL.length) // his paint goes dull as he falls: never taken for a living man
    if (fade) this.near.material = this.far.material = this.art.fallen[this.foe ? 'enemy' : 'own'][fade - 1]
    const c = this.art.clips[this.dieClip], D = this.legs, M = this.mix, k = smooth(this.dieT, 0, 0.16)
    D.clear(); D.add(c, Math.min(1, this.dieT / DIE_S) * c.dur, 1); D.normalize()
    for (let b = 0; b < M.q.length; b++) if (b !== this.art.id.weapon) M.q[b].slerp(D.q[b], k)
    M.hips.lerp(D.hips, k); M.pack.lerp(D.pack, k)
    M.fk(0); this.holdGun()
  }
}
/** the left palm from its wrist, in the hand's own frame */
const PALM = V(0.0, 0.085, 0.03)
const LEGS = new Set(['LeftUpLeg', 'LeftLeg', 'LeftFoot', 'LeftToeBase', 'RightUpLeg', 'RightLeg', 'RightFoot', 'RightToeBase', 'Hips', 'pack', 'gear_l', 'gear_r'])
const UPPER: Record<string, boolean> = Object.fromEntries([...LEGS].map((n) => [n, false]))
const bm = new THREE.Matrix4(), ONE = V(1, 1, 1)
const sq1 = Q(), sq2 = Q(), sq3 = Q(), sq4 = Q(), sq5 = Q(), sq6 = Q(), sq7 = Q(), sq8 = Q(), sq9 = Q(), lq1 = Q(), lq2 = Q(), lq3 = Q(), v4q = Q(), av = V(), av2 = V(), av3 = V()
