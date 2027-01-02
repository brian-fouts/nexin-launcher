// Nexin Siege's soldiers (docs/art/nexin-siege.md "Soldiers", "Movement"): five classes on one 38-bone rig, each near
// (3.3 to 3.8k triangles) and far (0.9k), and whatever gun they carry (siegeArtGuns.ts). The clips are baked into flat arrays once; each frame blends
// the legs by the real velocity (siegeSoldierMotion.ts), lays the arms over them by the state graph
// (siegeSoldierGraph.ts), turns the chest until the barrel points at the cursor, and holds planted feet where they
// landed. The bodies are private art (/art/siege, art.lock); the guns are ours (/models/siege).
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { AnimFsm } from './animGraph'
import { ARMS, BODY, CLIPS } from './siegeSoldierGraph'
import { ARM_NAMES, GUN_ART, COILS, COIL_S, AT_HIP, CHARGE_S, COUGH_S, PULSE_OUT, PULSE_S, PUMP_S, SPENT_S, STAB_HIT, STAB_S, SWAP_S, UNCHARGE_S, isEnergy, START_ARMOUR, START_GUN, THROW_OUT, THROW_S, type ArmName, type GrenadeName, type GunName, type SoldierClass, type ToolName, type WornName } from './siegeArtGuns'
import { CLIP_INFO, GAITS, SoldierMotion, TOPS, smooth, wrap, type Burden } from './siegeSoldierMotion'

/** rad his head leans to the left beside a launcher; how high the tube's middle is over the grip; how far it stays from the middle of his head */
const TILT = 0.2, TUBE_Y = 0.16, CLEAR = 0.318, LIFT = 0.12, DIP = 0.2, AHEAD = 0.1
export const SIEGE_TEAM = { own: '#58b4f0', enemy: '#ff834e' } as const
const FPS = 30
const UP = new THREE.Vector3(0, 1, 0)
/** seconds a reload takes in the game (numbers doc), and each death */
export const RELOAD_S = 2, DIE_S = 1, SHOT_S = 0.2

/** one class's look: both meshes, and the same meshes without the plates his armour doesn't have (0 light, 1 combat, 2 plate) */
export type SoldierKit = {
  near: THREE.SkinnedMesh; far: THREE.SkinnedMesh
  worn: { near: THREE.BufferGeometry[]; far: THREE.BufferGeometry[] }
  base: THREE.MeshStandardMaterial; mask: THREE.Texture
  own: THREE.Material; enemy: THREE.Material
  fallen: { own: THREE.Material[]; enemy: THREE.Material[] }
}
export type ArmArt = { near: THREE.Mesh; far: THREE.Mesh; support: THREE.Vector3; muzzle: THREE.Vector3 }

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
  /** every class there is a model of, and everything the hands can hold */
  kits: Partial<Record<SoldierClass, SoldierKit>> & { rifleman: SoldierKit }
  arms: Partial<Record<ArmName, ArmArt>> & { rifle: ArmArt }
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
  diffuseColor.rgb = diffuseColor.rgb * (1. - tm.r) + pc * (tm.r - bar) + vec3(.012, .011, .012) * bar;
  diffuseColor.rgb *= 1. - .86 * uDull * smoothstep(.1, .35, wearL); // nothing bright stays on a body`)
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
  const body = async (n: string) => { const [g, mask] = await Promise.all([gl.loadAsync(url(`/art/siege/${n}.glb`)), new THREE.TextureLoader().loadAsync(url(`/art/siege/${n}-mask.png`))]); mask.flipY = false; mask.colorSpace = THREE.NoColorSpace; mask.anisotropy = 4; return { ...g, mask } }
  const [s, heavy, medic, engineer, infiltrator, arms] = await Promise.all([body('soldier'), body('heavy'), body('medic'), body('engineer').catch(() => null), body('infiltrator').catch(() => null), gl.loadAsync('/models/siege/arms.glb')])
  return assembleSoldier(s.scene, s.animations, arms.scene, s.mask, { heavy: { body: heavy.scene, mask: heavy.mask }, medic: { body: medic.scene, mask: medic.mask }, ...(engineer && { engineer: { body: engineer.scene, mask: engineer.mask } }), ...(infiltrator && { infiltrator: { body: infiltrator.scene, mask: infiltrator.mask } }) }) // whoever isn't in the art image yet is drawn as a rifleman
}
/** Puts the loaded parts together (the tests hand in a stick figure). */
export function assembleSoldier(body: THREE.Object3D, anims: THREE.AnimationClip[], gun: THREE.Object3D, mask: THREE.Texture, more: Partial<Record<SoldierClass, { body: THREE.Object3D; mask: THREE.Texture }>> = {}): SoldierArt {
  const near = body.getObjectByName('near') as THREE.SkinnedMesh, far = body.getObjectByName('far') as THREE.SkinnedMesh
  const bones = near.skeleton.bones, order: THREE.Bone[] = []
  const walk = (b: THREE.Object3D) => { if (bones.includes(b as THREE.Bone)) order.push(b as THREE.Bone); b.children.forEach(walk) }
  walk(body)
  const names = order.map((b) => b.name), id = Object.fromEntries(names.map((n, i) => [n, i]))
  const clips = bakeClips(body, anims, names)
  const kit = (near: THREE.SkinnedMesh, far: THREE.SkinnedMesh, mask: THREE.Texture): SoldierKit => {
    const base = near.material as THREE.MeshStandardMaterial
    for (const t of [base.map, base.normalMap, base.roughnessMap]) if (t) t.anisotropy = 4
    for (const m of [near, far]) remap(m, names) // both meshes keep their own bone order: point each at ours
    const wear = (m: THREE.SkinnedMesh) => [0, 1, 2].map((t) => worn(m.geometry, t))
    return {
      near, far, worn: { near: wear(near), far: wear(far) }, base, mask, own: paint(base, mask, SIEGE_TEAM.own, false), enemy: paint(base, mask, SIEGE_TEAM.enemy, true),
      fallen: { own: DULL.map((d) => paint(base, mask, SIEGE_TEAM.own, false, d)), enemy: DULL.map((d) => paint(base, mask, SIEGE_TEAM.enemy, true, d)) },
    }
  }
  const kits: SoldierArt['kits'] = { rifleman: kit(near, far, mask) }
  for (const [c, k] of Object.entries(more) as [SoldierClass, { body: THREE.Object3D; mask: THREE.Texture }][]) kits[c] = kit(k.body.getObjectByName('near') as THREE.SkinnedMesh, k.body.getObjectByName('far') as THREE.SkinnedMesh, k.mask)
  const arms = {} as SoldierArt['arms']
  for (const n of ARM_NAMES) {
    const m = gun.getObjectByName(n) as THREE.Mesh | undefined
    if (!m) continue
    const at = (k: string) => (m.children.find((c) => c.name === k || c.name.startsWith(`${n}${k}`) || c.name === `${n}.${k}`)?.position ?? V()).clone()
    arms[n] = { near: m, far: (gun.getObjectByName(`${n}-far`) as THREE.Mesh | undefined) ?? m, support: at('support'), muzzle: at('muzzle') }
    for (const c of [...m.children]) m.remove(c)
    for (const o of [arms[n]!.near, arms[n]!.far]) coilOf(o.geometry, COILS[n]?.from, COILS[n]?.to)
  }
  const rifle = arms.rifle.near, rifleFar = arms.rifle.far, { support, muzzle } = arms.rifle, { base, own, enemy, fallen } = kits.rifleman
  const gm = rifle.material as THREE.MeshStandardMaterial
  gm.metalness = 0.4; gm.side = THREE.FrontSide
  const art: SoldierArt = {
    names, id, parent: Int16Array.from(order.map((b) => (b.parent && id[b.parent.name] !== undefined ? id[b.parent.name] : -1))),
    restQ: order.map((b) => b.quaternion.clone()), restP: order.map((b) => b.position.clone()), clips, near, far,
    inverses: names.map((n) => near.skeleton.boneInverses[bones.findIndex((b) => b.name === n)].clone()),
    rifle, rifleFar, support, muzzle, base, mask, own, enemy, fallen, kits, arms,
    gunQ: Q(), gripP: V(), leftQ: Q(), flat: [0, 0], flatQ: [Q(), Q()],
  }
  calibrate(art)
  return art
}
/** A mesh without the plates of armour above `tier` (its second uv says whose each corner is). The corners are shared. */
function worn(g: THREE.BufferGeometry, tier: number): THREE.BufferGeometry {
  const of = g.getAttribute('uv1'), ix = g.index
  if (!of || !ix) return g
  const out = new THREE.BufferGeometry(), keep: number[] = []
  for (const k of Object.keys(g.attributes)) out.setAttribute(k, g.attributes[k])
  for (let i = 0; i < ix.count; i += 3) if (of.getX(ix.getX(i)) < tier + 0.5) keep.push(ix.getX(i), ix.getX(i + 1), ix.getX(i + 2))
  out.setIndex(keep)
  return out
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

const ARM_STATES = ['aim', 'fire', 'low', 'reload', 'hit', 'throw', 'heal', 'knife', 'recharge'] as const
/** rad: how far the gun dips while his arm throws the pulse, how far he bows in the smoke and how far a cough jerks him; how big a grenade is in his hand (siegeArtBlasts.ts) */
const SHOVE_DIP = 0.5, BOW = Math.PI / 15, JERK = 0.3, IN_HAND = 1.7
/** parts of a reload between which the left hand leaves the gun for the magazine */
const MAG_OUT = [0.14, 0.75] as const
/** a recharge: how far the barrel goes down, when his left hand leaves for the lever, has it, has pulled it, lets go and is
 *  back under the gun (parts of it), and how far it pulls */
const TIP = Math.PI / 9, LEVER = [0.06, 0.16, 0.26, 0.8, 0.92] as const, PULL = 0.055
/** the throw clip's second at which his arm is back, and how fast it plays */
const THROW_FROM = 0.28, THROW_RATE = 1.35
/** m: what he carries on his back keeps a class off the ground when he lies on it */
/** where the energy core hangs, standing still: metres to his left, up and behind, on the belt under what he has on his back */
const CORE: Record<SoldierClass, readonly [number, number, number]> = { rifleman: [0.19, 0.98, -0.22], heavy: [-0.19, 0.98, -0.24], medic: [0.19, 0.98, -0.22], engineer: [0.19, 0.98, -0.22], infiltrator: [0.19, 0.98, -0.19] }
/** the short things that hang on a hip */
const HIPPED: Partial<Record<GunName | ToolName, true>> = { injector: true, medkit: true, welder: true, pistol: true }
/** m: how far it holds his hips off the floor when he lies on it */
const CORE_LIE = 0.1
const BACK: Record<SoldierClass, number> = { rifleman: 0, heavy: 0.13, medic: 0.12, engineer: 0.17, infiltrator: 0 }

/** in a car: how high his feet are, how the car leans, and where his hands hold on (to his left and right, up, ahead); `bare`: nothing on his back, where a roof is close over him */
export type SoldierSeat = { lift: number; lean: THREE.Quaternion; hands: readonly [number, number, number]; bare?: boolean }

export class SiegeSoldier {
  readonly root = new THREE.Group()
  readonly motion = new SoldierMotion()
  readonly body = new AnimFsm(BODY)
  readonly arms = new AnimFsm(ARMS)
  cls: SoldierClass = 'rifleman'
  /** the gun he carries, and what his hands hold now */
  gunName: GunName = 'rifle'; held: GunName | ToolName = 'rifle'
  armour: 0 | 1 | 2 = 0
  readonly near: THREE.SkinnedMesh
  readonly far: THREE.SkinnedMesh
  readonly gun: THREE.Mesh
  readonly gunFar: THREE.Mesh
  /** the energy core on his belt: there exactly while he carries a gun that needs it */
  core = false
  private coreNear: THREE.Mesh | null = null; private coreFar: THREE.Mesh | null = null; private farNow = false; private readonly corePlace = new THREE.Matrix4()
  readonly bones: THREE.Bone[]
  /** read back by the check harness: the balls of both feet, the barrel's direction and the muzzle, world space */
  readonly feet = [V(), V()]
  readonly barrel = V(0, 0, 1)
  readonly muzzle = V()
  private legs: Pose; private up: Pose; private mix: Pose
  private aw = new Float64Array(ARM_STATES.length)
  private t = 0; private strode = 0
  private reloadT = 0; private hitT = 9; private fireT = 9; private dieT = -1; private dieClip = 'die_back'
  private hx = 0; private hz = 1
  private wish: 'aim' | 'fire' | 'low' | 'heal' = 'aim'
  private chargeT = 0; private charging: GunName = 'rifle'; private own: THREE.MeshStandardMaterial | null = null
  private asked: 'recharge' | 'reload' | 'hit' | 'throw' | 'knife' | null = null
  private throwT = 9; private stabT = 9; private kneel = 0; private healT = 0
  private pulseT = 9; private choke = 0; private coughT = 0; private joltK = 1
  /** what he throws */
  nade: GrenadeName = 'grenade-frag'
  private cuffs: THREE.Mesh[] = []; private nades: Partial<Record<GrenadeName, THREE.Mesh>> = {}; private readonly cuffPlace = [new THREE.Matrix4(), new THREE.Matrix4()]; private readonly nadePlace = new THREE.Matrix4()
  private x = 0; private z = 0; private sits = false
  private legLen: [number, number][]
  private armLen: [number, number]

  readonly art: SoldierArt
  constructor(art: SoldierArt, enemy = false) {
    this.art = art
    this.legs = new Pose(art); this.up = new Pose(art); this.mix = new Pose(art)
    this.bones = art.names.map((n) => { const b = new THREE.Bone(); b.name = n; return b })
    this.bones.forEach((b, i) => { b.position.copy(art.restP[i]); b.quaternion.copy(art.restQ[i]); if (art.parent[i] >= 0) this.bones[art.parent[i]].add(b); else this.root.add(b) })
    const sk = new THREE.Skeleton(this.bones, art.inverses)
    const mesh = (g: THREE.BufferGeometry) => { const s = new THREE.SkinnedMesh(g, art.own); s.bind(sk, new THREE.Matrix4()); s.castShadow = true; s.receiveShadow = true; s.frustumCulled = false; this.root.add(s); return s }
    this.near = mesh(this.kit.worn.near[this.armour]); this.far = mesh(this.kit.worn.far[this.armour]) // never the bare file: it holds all three sets of plates at once
    const g = (m: THREE.Mesh) => { const s = new THREE.Mesh(m.geometry, m.material); s.castShadow = true; this.bones[art.id.weapon].add(s); return s }
    this.gun = g(art.rifle); this.gunFar = g(art.rifleFar)
    const c = art.arms['energy-core']
    if (c) [this.coreNear, this.coreFar] = [c.near, c.far].map((m) => { const s = new THREE.Mesh(m.geometry, m.material); s.castShadow = true; s.visible = s.matrixAutoUpdate = false; this.bones[art.id.Hips].add(s); return s })
    const small = (n: ArmName, bone: number, at: THREE.Matrix4): THREE.Mesh | null => { const a = art.arms[n]; if (!a) return null; const s = new THREE.Mesh(a.near.geometry, a.near.material); s.castShadow = true; s.matrixAutoUpdate = false; s.matrix.copy(at); this.bones[bone].add(s); return s }
    ;(['Left', 'Right'] as const).forEach((s, i) => { this.cuffPlace[i].makeRotationY(i ? CUFF_TURN : -CUFF_TURN).setPosition(art.restP[art.id[`${s}Hand`]].clone().multiplyScalar(0.64)); const m = small('cuff', art.id[`${s}ForeArm`], this.cuffPlace[i]); if (m) this.cuffs.push(m) })
    this.nadePlace.makeScale(IN_HAND, IN_HAND, IN_HAND).setPosition(0, 0.1, 0.1)
    for (const n of ['grenade-frag', 'grenade-smoke'] as const) { const m = small(n, art.id.RightHand, this.nadePlace); if (m) { m.visible = false; this.nades[n] = m } }
    const len = (n: string) => art.restP[art.id[n]].length()
    this.legLen = [[len('LeftLeg'), len('LeftFoot')], [len('RightLeg'), len('RightFoot')]]
    this.knifePlace.makeRotationFromQuaternion(art.gunQ).setPosition(art.gripP)
    if (art.arms.blade) { const put = (n: WornName, o: THREE.Object3D, at?: THREE.Matrix4) => { const s = new THREE.Mesh(art.arms[n]!.near.geometry, art.arms[n]!.near.material); s.castShadow = true; s.matrixAutoUpdate = false; if (at) s.matrix.copy(at); s.visible = false; o.add(s); return s }, chest = this.bones[art.id.Spine2]; this.worn = { blade: put('blade', this.bones[art.id.RightHand], this.knifePlace), sheath: put('sheath', chest), 'sheath-empty': put('sheath-empty', chest), cable: put('cable', this.root), strap: put('strap', this.root) } }
    this.armLen = [len('LeftForeArm'), len('LeftHand')]
    this.aw[0] = 1
    this.setTeam(enemy); this.setFar(false)
  }
  private foe = false
  /** how far the cannon is charged, 0 to 1: its coils and the light in its mouth */
  power = 0
  /** the knife: in his hand, or in its sheath on his chest; he took it out at a blow's start */
  get armed(): boolean { return !this.dead && ARMS.names[this.arms.s] === 'knife' && this.stabT >= KNIFE_OUT && this.stabT < KNIFE_IN }
  get striking(): boolean { return !this.dead && ARMS.names[this.arms.s] === 'knife' }
  /** what his blow met (siegeScene.ts tells it as it lands): on nothing the arm takes him further round, on a wall it stops short */
  lands(on: BlowEnd): void { this.met = on }
  private met: BlowEnd = 'body'; private cutT = 9; private resume: 'reload' | 'recharge' | null = null
  /** where his gun was before the blow, seen from his hips along his aim */
  private readonly restG = Q(); private readonly restAt = V()
  /** one foot set (x, z) from where it stood, metres of the world, and back */
  private stride = { f: 0 as 0 | 1, x: 0, z: 0, t: 9, until: 0, on: false }
  private steps(f: 0 | 1, x: number, z: number, hold: number): void { if (this.motion.moving || this.sits) return; Object.assign(this.stride, { f, x, z, t: 0, until: hold, on: true }); this.footing(f, 0.09) }
  private braced = false
  private footing(f: 0 | 1, dur: number): void { this.freed = f; this.freedFor = dur }
  private freed: 0 | 1 | -1 = -1; private freedFor = 0.1
  private get kit(): SoldierKit { return this.art.kits[this.cls] ?? this.art.kits.rifleman }
  setTeam(enemy: boolean): void { this.foe = enemy; this.near.material = this.far.material = enemy ? this.kit.enemy : this.kit.own }
  /** His class, the gun he carries and the armour he wears: what he starts with, unless told. `core`: an energy core on
   *  his belt; say so when the gun in his hands needs none but another one he carries does. */
  setKit(cls: SoldierClass, gun: GunName = START_GUN[cls], armour: 0 | 1 | 2 = START_ARMOUR[cls], core = isEnergy(gun), other: GunName | ToolName | null = null): void {
    this.motion.top = TOPS[cls]
    if (cls === this.cls && !this.dead && gun !== this.gunName && gun === this.other) { this.swapT = 0; this.swapOf = this.held } else if (gun !== this.gunName || cls !== this.cls) this.swapT = 9
    if (cls !== this.cls || armour !== this.armour) { this.cls = cls; this.armour = armour; this.near.geometry = this.kit.worn.near[armour]; this.far.geometry = this.kit.worn.far[armour]; this.setTeam(this.foe) }
    this.gunName = gun; this.other = other; if (this.swapT >= SWAP_S / 2) this.hold(gun); this.core = core
    this.sheathPlace.copy(this.art.inverses[this.art.id.Spine2]).multiply(this.chest())
    this.corePlace.copy(this.art.inverses[this.art.id.Hips]).multiply(bm.makeTranslation(...CORE[cls]))
    for (const m of [this.coreNear, this.coreFar]) m?.matrix.copy(this.corePlace)
    this.setFar(this.farNow)
  }
  /** what he carries in his other slot: it hangs on him, and when he takes that one he changes over (SWAP_S) */
  other: GunName | ToolName | null = null
  private swapT = 9; private swapOf: GunName | ToolName = 'rifle'
  /** what hangs on him now, and where (writeBones): the other slot's, or his gun while he has a tool in his hands */
  get hung(): GunName | ToolName | null { const o = this.other, h = this.held === 'plasma-scoped' ? 'plasma' : this.held; return !o ? (h in HIPPED && !this.sits ? this.gunName : null) : o === h ? (h === this.gunName ? null : this.gunName) : o }
  readonly hungAt = new THREE.Matrix4(); private hungMesh: THREE.Mesh | null = null
  /** Where a gun hangs: on the heavy upright between his drums, on the infiltrator flat along his spine, on the rifleman
   *  across his back, on medic and engineer level under what they have on their backs; a tool on the right hip */
  private hangs(n: GunName | ToolName): { bone: number; m: THREE.Matrix4 } {
    const { id, inverses } = this.art, hip = n in HIPPED, c = this.cls, bone = hip ? id.Hips : id.Spine2, key = `hang ${c}${this.armour}${n}`, all = CHESTS.get(this.kit) ?? {}; CHESTS.set(this.kit, all)
    if (all[key]) return { bone, m: all[key] }
    const g = (this.art.arms[n] ?? this.art.arms.rifle).far.geometry; g.computeBoundingBox(); const b = g.boundingBox!, mid = b.getCenter(V()), wide = (b.max.x - b.min.x) / 2
    const [x, y, turn] = hip ? [-0.25, 0.88, 0.25] : c === 'heavy' ? [0, 1.1, 0] : c === 'infiltrator' ? [0, 1.08, 0.12] : c === 'rifleman' ? [0, 1.2, 0.72] : [0, 0.98, Math.PI / 2 - 0.12]
    const Z = V(Math.sin(turn), -Math.cos(turn), 0), X = hip ? V(-1, 0, 0) : V(0, 0, -1); if (hip) Z.set(0, -Math.cos(turn), -Math.sin(turn)) // along his leg, its grip up
    const m = new THREE.Matrix4().makeBasis(X, V().crossVectors(Z, X), Z).premultiply(bm.makeRotationX(hip ? 0 : c === 'heavy' ? -0.32 : -0.2)), at = mid.applyMatrix4(m).negate() // his back leans forward as he stands: it hangs down
    at.add(V(x - (hip ? wide : 0), y, hip ? 0 : this.behind(x, y, c === 'heavy' ? 0.05 : 0.12, Z, (b.max.z - b.min.z) / 2) - wide - 0.005))
    m.setPosition(at); all[key] = inverses[bone].clone().multiply(m); return { bone, m: all[key] }
  }
  /** how far back he reaches along a line over his back, `w` metres to both sides of it */
  private behind(x: number, y: number, w: number, along: THREE.Vector3, half: number): number {
    const p = this.near.geometry.getAttribute('position'), ix = this.near.geometry.index, n = ix ? ix.count : p.count; let z = -0.1
    for (let i = 0; i < n; i++) { const v = ix ? ix.getX(i) : i, dx = p.getX(v) - x, dy = p.getY(v) - y, l = dx * along.x + dy * along.y, s = dx * along.y - dy * along.x; if (Math.abs(l) < (w < 0.1 ? 0.1 : Math.min(half, 0.42)) && Math.abs(s) < w && p.getY(v) > 0.85) z = Math.min(z, p.getZ(v)) }
    return z
  }
  private hold(n: GunName | ToolName): void { if (n === this.held) return; this.held = n; const a = this.arm; this.gun.geometry = a.near.geometry; this.gunFar.geometry = a.far.geometry }
  private get arm(): ArmArt { return this.art.arms[this.held] ?? this.art.arms.rifle }
  get reloadS(): number { return GUN_ART[this.gunName].reload }
  setFar(far: boolean): void { this.farNow = far; if (this.coreNear && this.coreFar) { this.coreNear.visible = this.core && !far; this.coreFar.visible = this.core && far } this.cuffs.forEach((m, i) => { m.visible = !far && i < this.cuffCount }); this.near.visible = this.gun.visible = !far; this.far.visible = this.gunFar.visible = far }
  /** a heavy has one on each arm */
  get cuffCount(): number { return this.cls === 'heavy' ? 2 : 1 }
  /** the grenade is still in his hand */
  get holdsNade(): boolean { return !this.dead && ARMS.names[this.arms.s] === 'throw' && this.throwT < THROW_OUT }
  get dead(): boolean { return this.dieT >= 0 }
  /** the way he lies, as motion.body: where that was when he died, and how far a knife turned him */
  get lies(): number { return this.motion.body + this.round }
  private slain = false; private round = 0
  /** the clip he falls by */
  get falls(): string { return this.dieClip }
  /** the gun may fire: up at the cursor, nothing else in hand */
  get ready(): boolean { const s = ARMS.names[this.arms.s]; return !this.dead && this.swapT >= SWAP_S && (s === 'aim' || s === 'fire') && this.aw[0] + this.aw[1] > 0.75 }

  reset(x: number, z: number, aim: number): void {
    this.motion.reset(x, z, aim); this.body.snap(BODY.ids.idle, this.t); this.arms.snap(ARMS.ids.aim, this.t)
    this.aw.fill(0); this.aw[0] = 1; this.hitT = this.fireT = 9; this.dieT = -1; this.reloadT = 0; this.throwT = this.stabT = this.pulseT = this.cutT = 9; this.power = 0; this.swapT = 9; this.braced = false; this.resume = null; this.stride.on = false; this.freed = -1; this.choke = this.coughT = 0; this.kneel = this.healT = 0; this.asked = null; this.hold(this.gunName); this.setTeam(this.foe)
  }
  shot(): void { this.fireT = 0 }
  /** a new magazine; an energy gun is charged from the core on his belt instead */
  reload(): void { this.resume = null; if (!this.dead) this.asked = isEnergy(this.gunName) ? 'recharge' : 'reload' }
  /** how far his gun's coil is out: 1 dark, 0 pale */
  get dim(): number { const aw8 = Math.max(this.aw[8], this.resume === 'recharge' ? this.aw[7] : 0); return this.dead || !COILS[this.held] ? 0 : smooth(this.chargeT, 0, 0.12) * (1 - smooth(this.chargeT, this.reloadS - COIL_S, this.reloadS)) * Math.min(1, aw8 * 1.5) }
  /** that, on the gun in his own hands (the Menagerie's man; siegeCrowd.ts tints its batch instead) */
  glow(): void {
    const d = this.dim; if (!this.own && !d && !this.power) return
    if (!this.own) { this.own = coilPaint((this.gun.material as THREE.MeshStandardMaterial).clone(), true); this.gun.material = this.gunFar.material = this.own }
    this.own.userData.coil.value = 1 - d * COIL_DARK; this.own.userData.charge.value = this.power
  }
  /** throws a grenade where he points: it leaves his hand THROW_OUT later */
  throws(what: GrenadeName = 'grenade-frag'): void { if (!this.dead) { this.asked = 'throw'; this.nade = what } }
  /** the pulse: his weight drops and his left arm flies out flat, whatever his legs and his gun are doing (laid over them,
   *  as recoil is: a reload goes on under it) */
  pulses(): void { if (!this.dead) this.pulseT = 0 }
  /** the air of somebody's pulse goes past him along (dx, dz): a small flinch, nothing in his hands stops */
  jolt(dx: number, dz: number): void { if (this.dead || this.hitT < 0.3) return; const l = Math.hypot(dx, dz) || 1; this.hx = dx / l; this.hz = dz / l; this.hitT = 0; this.joltK = 0.5 }
  /** one blow with the knife, a wide cut from his right to his left: it lands STAB_HIT later, straight ahead. Not out of a
   *  throw, a scope or a seat */
  stabs(): void { if (this.dead || this.sits || this.scoped || ARMS.names[this.arms.s] === 'throw' || ARMS.names[this.arms.s] === 'knife') return; this.asked = 'knife'; this.met = 'body' }
  private scoped = false
  /** somebody's knife went across him along (dx, dz), from its owner's right to his left: his shoulders and head go round with
   *  it and he catches himself with one step; his legs are free, and what his hands do goes on */
  cut(dx: number, dz: number): void { if (this.dead) return; const l = Math.hypot(dx, dz) || 1; this.hx = dx / l; this.hz = dz / l; this.hitT = 0; this.joltK = 0.7; this.cutT = 0; this.steps((dx * Math.cos(this.motion.body) - dz * Math.sin(this.motion.body)) > 0 ? 0 : 1, (dx / l) * 0.34, (dz / l) * 0.34, 0.2) }
  /** hit by something flying along (dx, dz) */
  hit(dx: number, dz: number): void { if (this.dead) return; const l = Math.hypot(dx, dz) || 1; this.hx = dx / l; this.hz = dz / l; this.hitT = 0; this.joltK = 1; if (ARMS.names[this.arms.s] !== 'knife' && this.asked !== 'knife') this.asked = 'hit' } // a blow once begun lands
  /** falls away from the shot: back when it comes from the front, on his face from behind. `cut`: by a knife that went along
   *  (dx, dz): it takes him with it at once, and he turns as he goes down, so that he lies the way it went */
  die(dx: number, dz: number, cut = false): void {
    if (this.dead) return
    this.dieClip = dx * Math.sin(this.motion.body) + dz * Math.cos(this.motion.body) > 0 ? 'die_front' : 'die_back'
    this.slain = cut; this.round = cut ? Math.max(-1.1, Math.min(1.1, wrap(Math.atan2(dx, dz) - this.motion.body - (this.dieClip === 'die_front' ? 0 : Math.PI)))) : 0; if (cut) { const l = Math.hypot(dx, dz) || 1; this.hx = dx / l; this.hz = dz / l }
    this.body.request(BODY.ids[this.dieClip], this.t); this.arms.request(ARMS.ids.limp, this.t); this.dieT = 0
  }

  /** One frame: where he is, how fast he really moves, where he points. */
  update(dt: number, x: number, z: number, vx: number, vz: number, aim: number, o: { sprint?: boolean; firing?: boolean; heal?: ToolName | null; charging?: boolean; scope?: boolean; choking?: boolean; seat?: SoldierSeat | null } & Burden = {}): void {
    this.t += dt; this.x = x; this.z = z
    const m = this.motion, { art } = this, id = art.id
    this.hitT += dt; this.fireT += dt; this.throwT += dt; this.stabT += dt; this.pulseT += dt; this.cutT += dt; this.swapT += dt; this.scoped = !!o.scope
    const gunned = this.gunName === 'plasma-cannon' && !this.dead
    this.power = !gunned ? 0 : this.fireT < SPENT_S && !o.charging ? 1 - smooth(this.fireT, 0, SPENT_S) : o.charging && ARMS.names[this.arms.s] !== 'knife' ? Math.min(1, this.power + dt / CHARGE_S) : Math.max(0, this.power - dt / UNCHARGE_S)
    this.choke += ((o.choking && !this.dead ? 1 : 0) - this.choke) * (1 - Math.exp(-dt * 9)); this.coughT = this.choke > 0.05 ? this.coughT + dt : 0
    const seat = this.dead ? null : o.seat ?? null; this.sits = !!seat
    if (!this.dead) {
      if (seat) m.reset(x, z, aim); else m.update(dt, x, z, vx, vz, aim, o.sprint, o, this.cls === 'heavy' ? 1 : 0)
      this.wish = m.state === 'sprint' ? 'low' : o.heal ? 'heal' : o.firing ? 'fire' : 'aim'
      const a = this.arms, done = ARMS.names[a.s] === 'reload' ? this.reloadT >= this.reloadS : ARMS.names[a.s] === 'throw' ? this.throwT >= THROW_S : ARMS.names[a.s] === 'knife' ? this.stabT >= STAB_S : this.hitT >= 0.3
      const charging = ARMS.names[a.target] === 'recharge' && (!this.asked || this.asked === 'recharge')
      if (charging) { this.asked = null // until it is charged, he runs or he takes another gun
        if (this.wish === 'low') a.request(ARMS.ids.low, this.t)
        else if (ARMS.names[a.s] === 'recharge' && (this.chargeT >= this.reloadS || this.charging !== this.gunName)) a.request(ARMS.ids.aim, this.t)
      } else if (this.asked) { if (this.asked === 'recharge' && ARMS.names[a.target] !== 'recharge') { this.chargeT = 0; this.charging = this.gunName } a.request(ARMS.ids[this.asked], this.t); this.asked = null }
      else if (ARMS.names[a.target] !== 'hit' && !(ONCE.has(ARMS.names[a.target]) && !(ONCE.has(ARMS.names[a.s]) && done))) a.request(ARMS.ids[this.wish], this.t)
      const was = a.s
      const into = a.target === ARMS.ids.knife, cutIn = into && a.s !== a.target ? ARMS.names[a.s] : ''
      a.step(this.t, 0, done || (into && a.s !== a.target)) // the blow waits for nothing he does: it breaks into a reload and takes it up again after
      if (a.s !== was && ARMS.names[a.s] === 'knife') this.resume = (cutIn === 'reload' && this.reloadT < this.reloadS) ? 'reload' : cutIn === 'recharge' && this.chargeT < this.reloadS ? 'recharge' : null
      if (a.s !== was && ARMS.names[was] === 'knife' && this.resume) { if (!this.asked) a.request(ARMS.ids[this.resume], this.t); this.charging = this.gunName }
      this.chargeT += dt
      if (a.s !== was && ARMS.names[a.s] === 'reload' && ARMS.names[was] !== 'hit') { if (this.resume !== 'reload') this.reloadT = 0; this.resume = null }
      if (a.s !== was && ARMS.names[a.s] === 'recharge') this.resume = null
      if (ARMS.names[a.s] === 'reload' || this.resume === 'reload') this.reloadT += dt
      if (a.s !== was && ARMS.names[a.s] === 'throw') this.throwT = 0
      if (a.s !== was && ARMS.names[a.s] === 'knife') { this.stabT = 0; this.strode = 0 }
      const heal = ARMS.names[a.s] === 'heal'
      this.healT = heal ? this.healT + dt : 0
      if (heal && o.heal) this.hold(o.heal)
      else if (!heal && this.aw[6] < 0.5 && this.aw[7] < 0.5) this.hold(this.swapT < SWAP_S / 2 ? this.swapOf : this.gunName === 'plasma' && this.kneel > 0.5 ? 'plasma-scoped' : this.gunName)
    } else { this.dieT += dt; this.arms.step(this.t, 0, false) }
    this.body.step(this.t, 0, false)
    // he sets his right foot back before the cannon is charged, and takes it up after the shot
    const up = gunned && !!o.charging && this.power > 0.04
    if (up !== this.braced) { this.braced = up; if (up) this.steps(1, -Math.sin(aim) * 0.26 - Math.cos(aim) * 0.1, -Math.cos(aim) * 0.26 + Math.sin(aim) * 0.1, 99); else if (this.stride.until > 9) this.stride.until = this.stride.t + 0.35 }

    // legs: the gait blend at the shared phase, or standing
    const L = this.legs, U = this.up, M = this.mix, twist = wrap(aim - m.body)
    L.clear()
    // he heals, builds and looks through a scope on one knee when he stands, and is up again before he walks
    const down = m.state === 'idle' && ((ARMS.names[this.arms.s] === 'heal' && this.healT > 0.2) || o.scope) ? 1 : 0
    this.kneel += (down - this.kneel) * (1 - Math.exp(-dt / (down ? 0.11 : 0.06))); if (!down && this.kneel < 0.01) this.kneel = 0
    if (!this.dead && BODY.names[this.body.target] !== (down ? 'kneel' : m.state)) this.body.request(BODY.ids[down ? 'kneel' : m.state], this.t)
    const kn = art.clips.kneel ? this.kneel : 0
    if (m.still > 0) { L.add(art.clips.idle, this.t, m.still * (1 - kn)); if (kn) L.add(art.clips.kneel, this.t, m.still * kn) }
    for (let i = 0; i < GAITS.length; i++) if (m.w[i] > 0) { const c = art.clips[GAITS[i]]; L.add(c, m.phase * c.dur, m.w[i]) }
    L.normalize(); L.fk(0)

    // arms: the state's pose, with a third of the stride's own sway
    let sum = 0
    const st = ARMS.names[this.arms.s], fade = Math.max(0.03, this.arms.fade || 0.1)
    for (let i = 0; i < ARM_STATES.length; i++) { const on = ARM_STATES[i] === st ? 1 : 0, d = dt / fade; this.aw[i] = on ? Math.min(1, this.aw[i] + d) : Math.max(0, this.aw[i] - d); sum += this.aw[i] }
    if (sum < 1e-6) { this.aw[0] = 1; sum = 1 }
    const w = (i: number) => this.aw[i] / sum, aimW = w(0) + w(1) + w(6) + w(7) + w(8), sway = (1 - m.still) * 0.3
    U.clear()
    if (aimW) U.add(art.clips.idle, this.t, aimW * (1 - sway))
    if (w(3)) U.add(art.clips.reload, (this.reloadT / this.reloadS) * art.clips.reload.dur, w(3))
    if (w(4)) { U.add(art.clips.hit, 0.12 + this.hitT * 1.6, w(4) * 0.6); U.add(art.clips.idle, this.t, w(4) * 0.4) }
    if (w(5)) U.add(art.clips.throw, THROW_FROM + this.throwT * THROW_RATE, w(5))
    if (w(2)) { const c = art.clips.sprint; U.add(c, m.phase * c.dur, w(2)) }
    for (let b = 0; b < L.q.length; b++) { const q = U.q[b], s = L.q[b], k = aimW * sway * (q.dot(s) < 0 ? -1 : 1); q.set(q.x + s.x * k, q.y + s.y * k, q.z + s.z * k, q.w + s.w * k) }
    U.hips.copy(L.hips); U.normalize(); U.fk(0)

    // the body: hips from the legs, leaning into the acceleration about the knees, dropped under load
    const load = this.dead ? 0 : 1, c = Math.cos(m.body), n = Math.sin(m.body)
    const lx = (m.leanX * c - m.leanZ * n + m.sway) * load, lz = (m.leanX * n + m.leanZ * c) * load, tilt = Math.hypot(lx, lz)
    const kick = Math.exp(-this.hitT * 14) * (1 - Math.exp(-this.hitT * 90)) * load * this.joltK, hc = this.hx * c - this.hz * n, hs = this.hx * n + this.hz * c
    if (tilt > 1e-5) q1.setFromAxisAngle(v1.set(lz / tilt, 0, -lx / tilt), tilt); else q1.identity() // full tilt: the chest
    q2.identity().slerp(q1, 0.6) // the hips
    M.hips.copy(L.hips); M.pack.copy(L.pack)
    M.hips.y -= m.drop * load
    // a pulse, and a cough: two jerks of his chest about once a second
    const push = seat ? 0 : load * (1 - w(7)) * smooth(this.pulseT, 0, PULSE_OUT) * (1 - smooth(this.pulseT, PULSE_OUT + 0.1, PULSE_S)), u = this.coughT % COUGH_S, jerk = this.choke * load * (jerkAt(u - 0.1) + 0.7 * jerkAt(u - 0.36))
    M.hips.y -= push * 0.09 + jerk * 0.025
    // the cut: his weight goes back and down with the arm, then hips, shoulders and arm come round together over the front foot
    const B = w(7) * load, t7 = this.stabT, turn = B * blowChest(t7, this.met), still = m.still, tug = w(8) * load * this.pull
    const back = smooth(t7, 0.08, 0.24) * (1 - smooth(t7, 0.31, 0.39)), drive = smooth(t7, 0.32, 0.41) * (1 - smooth(t7, 0.55, 0.82)), lunge = B * (drive * 0.13 - back * 0.07) * (0.35 + 0.65 * still)
    if (B > 0.5 && !this.strode && t7 >= 0.31) { this.strode = 1; this.steps(0, Math.sin(aim) * STEP, Math.cos(aim) * STEP, 0.3) }
    // charging, he leans in behind the gun with his feet planted, and its push goes into his hips
    const brace = this.power * load * (this.fireT < SPENT_S ? 0.5 : 1), shoved = gunned ? Math.exp(-this.fireT * 7) * (1 - Math.exp(-this.fireT * 60)) : 0
    const spun = this.cutT < CUT_S ? load * smooth(this.cutT, 0, 0.06) * (1 - smooth(this.cutT, 0.16, CUT_S)) : 0
    const over = load * Math.sin(Math.PI * Math.min(1, this.swapT / SWAP_S)) // he changes his gun: down, across, up
    const wind = turn - over * 0.35 + tug * 0.16 - push * (this.cls === 'heavy' ? 0 : 0.3) - spun, into_ = lunge + brace * 0.06 - shoved * 0.1
    M.hips.x += Math.sin(twist) * into_; M.hips.z += Math.cos(twist) * into_; M.hips.y -= B * (back * 0.08 + drive * 0.06) + tug * 0.02 + brace * 0.07 + spun * 0.03
    M.hips.x += lx * 0.3 + hc * kick * 0.05; M.hips.z += lz * 0.3 + hs * kick * 0.05
    for (let b = 0; b < M.q.length; b++) M.q[b].copy(UPPER[art.names[b]] ?? true ? U.q[b] : L.q[b])
    const hq = M.q[id.Hips].copy(L.q[id.Hips]).premultiply(lq1.setFromAxisAngle(UP, (turn * 0.45 - spun * 0.35) * still)).premultiply(q2)
    { const k = this.stride; k.t += dt; if (k.on && k.t > k.until) { k.on = false; this.footing(k.f, 0.16) } if (m.moving) k.on = false }
    // legs and feet: planted feet stay where they are in the world
    M.mq[id.Hips].copy(hq); M.mp[id.Hips].copy(M.hips)
    if (!this.dead && !seat) {
      let sink = 0
      for (const f of [0, 1] as const) { const toe = id[f ? 'RightToeBase' : 'LeftToeBase'], ball = L.mp[toe], k = this.stride, g = k.on && k.f === f; m.plant(f, dt, ball.x + (g ? k.x * c - k.z * n : 0), ball.z + (g ? k.x * n + k.z * c : 0), Math.max(0, ball.y - art.flat[f])); const s = this.reach(f, c, n); if (s > SINK && (m.moving || s > MAX_SINK || (f ? m.left : m.right).planted)) m.release(f); sink = Math.max(sink, Math.min(s, MAX_SINK)) }
      if (this.freed >= 0) { m.release(this.freed as 0 | 1, this.freedFor, 0.05); this.freed = -1 }
      M.hips.y -= sink; M.mp[id.Hips].copy(M.hips) // a planted leg at full stretch takes the hips down, as a runner's does
    }
    for (const f of [0, 1] as const) this.leg(f, c, n)

    // the chest's own target: the arms' pose turned to the cursor, leaning with the body
    const s2 = id.Spine2
    q3.copy(U.mq[s2])
    const free = 1 - w(2)
    q2.setFromAxisAngle(UP, twist * free + wind)
    q3.premultiply(q2).premultiply(q1)
    if (kick > 1e-3) q3.premultiply(q2.setFromAxisAngle(v1.set(hs, 0, -hc), kick * 0.3))
    const stoop = brace * 0.2 + B * (back * 0.06 + drive * 0.14) - shoved * 0.1 // over the gun, and into the cut
    if (Math.abs(stoop) > 1e-3) q3.premultiply(q2.setFromAxisAngle(v1.set(Math.cos(twist), 0, -Math.sin(twist)), stoop))
    const pump = w(6) * (0.5 + 0.5 * Math.cos((this.healT / PUMP_S) * Math.PI * 2)) // the hand goes in and back with every squeeze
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
      q3.premultiply(q2.setFromAxisAngle(UP, wrap(twist + wind - yaw) * pw))
    }
    // he charges an energy gun: the barrel goes down in his right hand
    const bow = this.choke * load * BOW + jerk * JERK
    if (bow > 1e-3) { // he bows over, his gun stays on the cursor in both hands
      v1.set(0, 0, 1).applyQuaternion(M.mq[id.weapon]); const yaw = Math.atan2(v1.x, v1.z), h = id.RightHand; q3.premultiply(q2.setFromAxisAngle(v2.set(Math.cos(yaw), 0, -Math.sin(yaw)), bow))
      this.spine(q3); M.fk(id.Spine); M.mq[h].premultiply(q2.invert()); M.q[h].copy(lq1.copy(M.mq[art.parent[h]]).invert()).multiply(M.mq[h]); this.holdGun()
    }
    const tip = w(8) * load, dip = tip * TIP + push * SHOVE_DIP * (this.cls === 'heavy' ? 0.3 : 1) + over * 0.95
    if (dip > 1e-3) {
      const h = id.RightHand; v1.set(0, 0, 1).applyQuaternion(M.mq[id.weapon]); const yaw = Math.atan2(v1.x, v1.z)
      M.mq[h].premultiply(q2.setFromAxisAngle(v2.set(Math.cos(yaw), 0, -Math.sin(yaw)), dip)); M.q[h].copy(lq1.copy(M.mq[art.parent[h]]).invert()).multiply(M.mq[h]); this.holdGun()
    }
    const tube = this.held === 'launcher' && !this.dead
    // the head looks where he aims
    const hd = id.Head, nk = id.Neck
    q2.setFromAxisAngle(UP, wrap(aim - m.body) * free + 0).premultiply(q1).multiply(this.headRest(hd))
    if (tube) q2.premultiply(lq1.setFromAxisAngle(v1.set(Math.sin(wrap(aim - m.body)), 0, Math.cos(wrap(aim - m.body))), -TILT)) // his cheek leaves room for the tube
    M.mq[hd].slerp(q2, 0.75 * load)
    if (kick > 1e-3) M.mq[hd].premultiply(q2.setFromAxisAngle(v1.set(hs, 0, -hc), kick * 0.5))
    if (spun) M.mq[hd].premultiply(q2.setFromAxisAngle(UP, -spun * 0.75)) // his face goes round with the cut, then back at who did it
    M.q[hd].copy(M.mq[nk]).invert().multiply(M.mq[hd])
    // recoil: the gun jumps back into the shoulder, twice a frame's worth at most
    const ga = GUN_ART[this.held], hold = (1 - w(2) - w(5)) * load
    const rec = Math.exp(-this.fireT * (ga.kick > 1.5 ? 12 : 22)) * (this.fireT < 0.5 ? 1 : 0)
    v1.set(ga.off[0] * hold, ga.off[1] * hold, (ga.off[2] + pump * (this.held === 'welder' ? 0.035 : 0.1)) * hold)
    if (over) { v1.y -= over * 0.12; v1.z -= over * 0.1 }
    if (push && this.cls === 'heavy') v1.z += push * 0.2 // both his arms go out
    if (this.power > 0.75 && this.fireT > SPENT_S) { const k = ((this.power - 0.75) / 0.25) * 0.01; v1.x += Math.sin(this.t * 190) * k; v1.y += Math.sin(this.t * 233 + 1) * k } // it trembles when it is full
    if (rec > 0.01) v1.add(v2.set(0, 0.006 * ga.kick, -0.045 * rec * ga.kick))
    const carry = Math.min(1, w(2) + w(3) + w(5) + B), gone = B * blowGrip(t7)
    if (tube) this.shoulder(v1, carry, Math.max(w(5), gone), wrap(aim - m.body)) // the tube never leaves his shoulder, whatever his arms do
    else if (w(5) > 0.01) this.sling(w(5)) // while he throws, his left hand keeps the gun
    else if (v1.lengthSq() > 1e-8) { M.mp[id.weapon].add(v1.applyQuaternion(M.mq[id.weapon])); if (hold > 0.02) this.rightArm(hold); this.localPos(id.weapon) } else this.bones[id.weapon].position.copy(art.restP[id.weapon])
    if (!tube && !this.dead) this.hang(B, t7, twist)
    const r = this.reloadT / this.reloadS, away = ga.mag ? w(3) * smooth(r, MAG_OUT[0], MAG_OUT[0] + 0.08) * (1 - smooth(r, MAG_OUT[1], MAG_OUT[1] + 0.1)) : 0
    if (seat) for (const s of ['Left', 'Right'] as const) this.reachFor(s, v1.set(s === 'Left' ? seat.hands[0] : -seat.hands[0], seat.hands[1], seat.hands[2]), M.mq[id[`${s}Hand`]], 0, 1)
    else this.leftArm((1 - away) * load * (tube ? 1 : (1 - w(2) * 0.15) * (1 - w(5))), tip)
    if (push > 1e-3) { // flat out to the front of him, the hand open and up
      const k = push * (1 - w(5)), a = wrap(aim - m.body) + 0.18; lq5.setFromAxisAngle(UP, a).multiply(lq4.setFromAxisAngle(v5.set(1, 0, 0), -0.25))
      v1.set(0.06, -0.04, 0.66).applyQuaternion(q2.setFromAxisAngle(UP, a)).add(M.mp[id.LeftArm]); this.reachFor('Left', v1.lerpVectors(M.mp[id.LeftHand], v3.copy(v1), k), lq5, k, 0.3)
    }
    if (B > 1e-3) this.swing(gone, t7, twist)
    for (const n in this.nades) this.nades[n as GrenadeName]!.visible = n === this.nade && this.holdsNade
    if (this.dead) this.fall()
    if (this.tied) this.tieUp()
    this.solo()
    // to the bones
    for (let b = 0; b < M.q.length; b++) this.bones[b].quaternion.copy(M.q[b])
    this.bones[id.Hips].position.copy(M.hips); this.bones[id.pack].position.copy(M.pack)
    this.bones[id.pack].scale.setScalar(seat?.bare ? 1e-4 : 1) // what he has on his back hangs on this bone alone: shrunk to nothing it is gone
    this.root.position.set(this.x, 0, this.z); this.root.rotation.set(0, m.body, 0)
    if (seat) { this.root.position.y = seat.lift; this.root.quaternion.premultiply(seat.lean) }
    // for the checks and the shots
    v1.set(0, 0, 1).applyQuaternion(M.mq[id.weapon]); this.barrel.set(v1.x * c + v1.z * n, v1.y, -v1.x * n + v1.z * c)
    v1.copy(this.arm.muzzle).applyQuaternion(M.mq[id.weapon]).add(M.mp[id.weapon]); this.muzzle.set(this.x + v1.x * c + v1.z * n, v1.y, this.z - v1.x * n + v1.z * c)
  }

  /** how dull his paint is, 0 alive to 1 a corpse, and where the gun is: for a batch (siegeCrowd.ts), set by writeBones */
  get dull(): number { const f = this.dead ? Math.floor(smooth(this.dieT, 0.1, 0.8) * DULL.length) : 0; return f ? DULL[f - 1] : 0 }
  readonly sheathAt = new THREE.Matrix4(); readonly knifeAt = new THREE.Matrix4(); readonly cableAt = new THREE.Matrix4(); readonly strapAt = new THREE.Matrix4()
  private readonly sheathPlace = new THREE.Matrix4(); private readonly knifePlace = new THREE.Matrix4(); private readonly tie = [new THREE.Matrix4(), new THREE.Matrix4()]
  /** he carries the gun that hangs on a strap and drinks from the core: dead too */
  get tied(): boolean { return this.held === 'plasma-cannon' }
  readonly gunAt = new THREE.Matrix4(); readonly coreAt = new THREE.Matrix4(); readonly cuffAt = [new THREE.Matrix4(), new THREE.Matrix4()]; readonly nadeAt = new THREE.Matrix4()
  /** This frame's bones in the world, three rows of four numbers a bone from out[at]: a batch draws many men at once
   *  from them, without a scene object each. */
  writeBones(out: Float32Array, at: number): void {
    const { parent, inverses, id } = this.art, M = this.mix, hung = this.hung, h = hung && this.hangs(hung)
    for (let b = 0; b < this.bones.length; b++) {
      const o = this.bones[b], p = parent[b], pq = p < 0 ? this.root.quaternion : M.mq[p], pp = p < 0 ? this.root.position : M.mp[p]
      M.mp[b].copy(o.position).applyQuaternion(pq).add(pp); M.mq[b].multiplyQuaternions(pq, o.quaternion) // parents come first
      bm.compose(M.mp[b], M.mq[b], o.scale)
      if (b === id.weapon) this.gunAt.copy(bm)
      if (b === id.Hips && this.core) this.coreAt.multiplyMatrices(bm, this.corePlace)
      if (b === id.LeftForeArm) this.cuffAt[0].multiplyMatrices(bm, this.cuffPlace[0]); else if (b === id.RightForeArm) this.cuffAt[1].multiplyMatrices(bm, this.cuffPlace[1]); else if (b === id.RightHand) { this.nadeAt.multiplyMatrices(bm, this.nadePlace); this.knifeAt.multiplyMatrices(bm, this.knifePlace) } else if (b === id.Spine2) this.sheathAt.multiplyMatrices(bm, this.sheathPlace)
      if (h && b === h.bone) this.hungAt.multiplyMatrices(bm, h.m)
      const e = bm.multiply(inverses[b]).elements, k = at + b * 12
      out[k] = e[0]; out[k + 1] = e[4]; out[k + 2] = e[8]; out[k + 3] = e[12]; out[k + 4] = e[1]; out[k + 5] = e[5]; out[k + 6] = e[9]; out[k + 7] = e[13]; out[k + 8] = e[2]; out[k + 9] = e[6]; out[k + 10] = e[10]; out[k + 11] = e[14]
    }
    if (this.tied) { bm.compose(this.root.position, this.root.quaternion, this.root.scale); this.cableAt.multiplyMatrices(bm, this.tie[0]); this.strapAt.multiplyMatrices(bm, this.tie[1]) }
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
    if (this.dead || this.sits) { for (const b of [up, kn, an, toe]) { M.q[b].copy(L.q[b]); M.mq[b].multiplyQuaternions(M.mq[parent[b]], M.q[b]) } return }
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

  /** while he strikes, the gun is his left hand's: muzzle down and out to his left, or still at his hip when it hangs there. It
   *  starts from where it was before the blow, so it doesn't swing round with his shoulders */
  private hang(B: number, t: number, twist: number): void {
    const M = this.mix, { id } = this.art, g = id.weapon, head = q2.setFromAxisAngle(UP, twist)
    if (B < 1e-3) { lq1.copy(head).invert(); this.restG.copy(lq1).multiply(M.mq[g]); this.restAt.copy(M.mp[g]).sub(M.hips).applyQuaternion(lq1); return }
    const k = smooth(t, 0, 0.16) * (1 - smooth(t, 0.6, STAB_S)), hip = AT_HIP.includes(this.held)
    lq1.setFromEuler(e1.set(hip ? 0.2 : LOW_DIP, hip ? 0.3 : LOW_OUT, 0, 'YXZ')) // where it hangs, seen along his aim
    q4.copy(this.restG).slerp(lq1, k); v1.copy(this.restAt)
    if (!hip) v1.lerp(v2.set(0.27, 0.16, 0.34).sub(v3.copy(this.arm.support).applyQuaternion(lq1)), k); else v1.add(v2.set(0.03, -0.02, -0.03).multiplyScalar(k))
    q4.premultiply(head); v1.applyQuaternion(head).add(M.hips)
    // never further than his left arm is long
    const s = M.mp[id.LeftArm], [a, b] = this.armLen, at = v2.copy(this.arm.support).applyQuaternion(q4).add(v1), d = at.distanceTo(s), max = (a + b) * 0.93
    if (d > max) v1.add(v3.copy(at).sub(s).multiplyScalar(max / d - 1).multiplyScalar(k))
    M.mq[g].slerp(q4, B); M.mp[g].lerp(v1, B)
    M.q[g].copy(lq3.copy(M.mq[id.RightHand]).invert()).multiply(M.mq[g]); this.localPos(g)
  }
  /** his right arm in a blow: off the grip, the knife out of its sheath, round behind him to his right, across, and back */
  private swing(on: number, t: number, twist: number): void {
    const M = this.mix, { id, gunQ, gripP } = this.art, g = id.weapon, mid = av.copy(M.mp[id.LeftArm]).add(M.mp[id.RightArm]).multiplyScalar(0.5)
    blowHand(t, this.met, HAND); const a = twist + HAND[0]
    const hq = q4.copy(M.mq[g]).multiply(lq2.copy(gunQ).invert()), from = bv1.copy(M.mp[g]).sub(v2.copy(gripP).applyQuaternion(hq)) // on the grip
    const out = bq.setFromEuler(e1.set(HAND[3], a + HAND[4], 0, 'YXZ')).multiply(lq2.copy(gunQ).invert()), to = bv2.set(Math.sin(a) * HAND[1], HAND[2], Math.cos(a) * HAND[1]).add(mid).sub(v2.copy(gripP).applyQuaternion(out))
    hq.slerp(out, on); from.lerp(to, on); M.mq[g].copy(M.mq[g]) // the gun stays where it is
    this.reachFor('Right', from, hq, 1, 1 - on * 0.9)
    M.q[g].copy(lq3.copy(M.mq[id.RightHand]).invert()).multiply(M.mq[g]); this.localPos(g)
  }
  /** the strap over his left shoulder and the cable to the core, from where the gun is now */
  private tieUp(): void {
    const M = this.mix, { id } = this.art, g = id.weapon, on = (p: THREE.Vector3, x: number, y: number, z: number) => p.set(x, y, z).applyQuaternion(M.mq[g]).add(M.mp[g])
    bm.compose(M.mp[id.Hips], M.mq[id.Hips], this.bones[id.Hips].scale).multiply(this.corePlace)
    draw(on(bv1, 0, 0.15, -0.34), bv2.set(0, 0.06, 0).applyMatrix4(bm), v1.set(0, 0, -1).applyQuaternion(M.mq[id.Hips]), this.tie[0])
    draw(on(bv1, 0.02, 0.24, 0.02), bv2.copy(M.mp[id.LeftArm]).lerp(M.mp[id.Neck], 0.45).add(v2.set(0, 0.13, 0)), v1.set(0, 0, 1).applyQuaternion(M.mq[id.Spine2]), this.tie[1])
  }
  /** the small things on a man who is drawn by himself (the Menagerie's) */
  private solo(): void {
    const o = this.hung; if (o && !this.hungMesh) { const s = new THREE.Mesh(this.art.arms.rifle.far.geometry, this.art.arms.rifle.far.material); s.castShadow = true; s.matrixAutoUpdate = false; this.hungMesh = s }
    if (this.hungMesh) { const s = this.hungMesh; s.visible = !!o; if (o) { const h = this.hangs(o); s.geometry = (this.art.arms[o] ?? this.art.arms.rifle).far.geometry; s.matrix.copy(h.m); if (s.parent !== this.bones[h.bone]) this.bones[h.bone].add(s) } }
    const w = this.worn; if (!w) return
    const a = this.armed, far = this.farNow
    w.sheath.visible = !a && !far; w['sheath-empty'].visible = a && !far; w.blade.visible = a && !far; w.cable.visible = w.strap.visible = this.tied
    w.sheath.matrix.copy(this.sheathPlace); w['sheath-empty'].matrix.copy(this.sheathPlace); w.cable.matrix.copy(this.tie[0]); w.strap.matrix.copy(this.tie[1])
  }
  private worn: Record<WornName, THREE.Mesh> | null = null
  /** where the sheath lies on his chest: on the front of what he wears there, its grip up toward his right hand */
  private chest(): THREE.Matrix4 {
    const key = `${this.cls}${this.armour}`, was = CHESTS.get(this.kit)?.[key]; if (was) return was
    const p = this.near.geometry.getAttribute('position'), ix = this.near.geometry.index, n = ix ? ix.count : p.count; let z = 0
    for (let i = 0; i < n; i++) { const v = ix ? ix.getX(i) : i, x = p.getX(v), y = p.getY(v); if (Math.abs(x - SHEATH[0]) < 0.07 && Math.abs(y - SHEATH[1]) < 0.09) z = Math.max(z, p.getZ(v)) }
    const m = new THREE.Matrix4().makeBasis(V(0.94, 0.34, 0), V(0, 0, 1), V(0.34, -0.94, 0)).setPosition(SHEATH[0], SHEATH[1] + 0.1, (z || 0.14) + 0.012)
    const all = CHESTS.get(this.kit) ?? {}; all[key] = m; CHESTS.set(this.kit, all); return m
  }
  /** the gun in the left hand, across his front, as he throws with the right */
  private sling(k: number): void {
    const M = this.mix, { id, leftQ } = this.art, g = id.weapon, hd = id.LeftHand
    lq1.copy(M.mq[hd]).multiply(lq2.copy(leftQ).invert()); lq1.slerp(lq3.setFromAxisAngle(av.set(1, 0, 0), 0.5), 0.5)
    M.mq[g].slerp(lq1, k); v2.copy(PALM).applyQuaternion(M.mq[hd]).add(M.mp[hd]).sub(v3.copy(this.arm.support).applyQuaternion(M.mq[g])); M.mp[g].lerp(v2, k)
    M.q[g].copy(lq3.copy(M.mq[id.RightHand]).invert()).multiply(M.mq[g]); this.localPos(g)
  }
  /** a launcher: lies on his right shoulder, pointing where he looks, while he sprints, reloads or throws (carry);
   *  `off`: its place over the rifle's when he aims. The throwing hand lets go of it, the other holds on. */
  private shoulder(off: THREE.Vector3, carry: number, thrown: number, yaw: number): void {
    const M = this.mix, { id, gunQ } = this.art, g = id.weapon, s = id.Neck
    M.mp[g].add(off.applyQuaternion(M.mq[g]))
    if (carry > 0.01) { // in his own heading: a little over where it is as he aims, its nose low, its tail clear of his pack
      const turn = lq3.setFromAxisAngle(UP, yaw), dip = lq2.copy(turn).multiply(lq1.setFromAxisAngle(av.set(1, 0, 0), DIP))
      M.mq[g].slerp(dip, carry); M.mp[g].lerp(v2.set(-0.276, 0.005 + LIFT, 0.27).applyQuaternion(turn).add(M.mp[s]).add(av2.set(0, 0, AHEAD).applyQuaternion(dip)), carry)
    }
    this.besideHead(1)
    const hd = id.RightHand, k = 1 - thrown
    if (k > 0.02) { const hq = lq1.copy(M.mq[g]).multiply(lq2.copy(gunQ).invert()); this.reachFor('Right', v1.copy(M.mp[g]).sub(v3.copy(this.art.gripP).applyQuaternion(hq)).lerpVectors(M.mp[hd], v3.copy(v1), k), hq.clone(), k, k) }
    M.q[g].copy(lq3.copy(M.mq[hd]).invert()).multiply(M.mq[g]); this.localPos(g)
  }
  /** the tube goes out to his right as far as it must to clear his head, whatever his arms are doing */
  private besideHead(k: number): void {
    const M = this.mix, { id } = this.art, q = M.mq[id.weapon], d = av.set(0, 0, 1).applyQuaternion(q), side = av2.set(-d.z, 0, d.x).normalize()
    const w = av3.set(0, TUBE_Y, 0).applyQuaternion(q).add(M.mp[id.weapon]).sub(M.mp[id.Head]).sub(v5.set(0, 0.1, 0).applyQuaternion(lq3.copy(this.headRest(id.Head)).invert()).applyQuaternion(M.mq[id.Head])); w.addScaledVector(d, -w.dot(d))
    const out = w.dot(side), high2 = w.lengthSq() - out * out
    M.mp[id.weapon].addScaledVector(side, Math.max(0, Math.sqrt(Math.max(0, CLEAR * CLEAR - high2)) - out) * k)
  }
  /** the right hand follows the grip to where this gun is held, its turn unchanged, so the barrel still points */
  private rightArm(k: number): void {
    const M = this.mix, { id, gripP } = this.art, hd = id.RightHand
    this.reachFor('Right', v2.copy(M.mp[id.weapon]).sub(v3.copy(gripP).applyQuaternion(M.mq[hd])), M.mq[hd], 1, k)
  }
  /** how far the lever is pulled now */
  private get pull(): number { const r = this.chargeT / this.reloadS; return smooth(r, LEVER[1], LEVER[2]) * (1 - 0.35 * smooth(r, LEVER[2], LEVER[2] + 0.12)) * (1 - smooth(r, LEVER[3], LEVER[3] + 0.06)) }
  /** the left hand on the gun's fore-end, or on its lever */
  private leftArm(k: number, tip = 0): void {
    if (k < 1e-3) return
    const M = this.mix, { id, leftQ } = this.art, g = id.weapon, at = COILS[this.held]?.lever, r = this.chargeT / this.reloadS, on = at ? smooth(r, LEVER[0], LEVER[1]) * (1 - smooth(r, LEVER[3], LEVER[4])) * Math.min(1, tip * 1.3) : 0
    const hq = lq1.copy(M.mq[g]); if (on) hq.multiply(lq2.setFromAxisAngle(av.set(0, 0, 1), on * 1.2)) // palm up under the gun, then flat on its side
    hq.multiply(leftQ)
    const palm = v2.copy(PALM).applyQuaternion(hq); v1.copy(this.arm.support)
    if (at && on) { v1.lerp(v3.set(at[0], at[1], at[2] - PULL * this.pull), on); v1.x += Math.sin(on * Math.PI) * 0.05 } // round the gun's side, not through it
    if (this.held === 'launcher' && this.aw[7] > 0) for (let n = 0; n < 6; n++) { if (v3.copy(v1).applyQuaternion(M.mq[g]).add(M.mp[g]).sub(palm).distanceTo(M.mp[id.LeftArm]) < (this.armLen[0] + this.armLen[1]) * 0.99) break; v1.z -= 0.06 } // his shoulders turn under the tube: the hand slides back along it
    this.reachFor('Left', v1.applyQuaternion(M.mq[g]).add(M.mp[g]).sub(palm).lerpVectors(M.mp[id.LeftHand], v3.copy(v1), k), hq, k, 1)
  }
  private reachFor(side: 'Left' | 'Right', t: THREE.Vector3, hq: THREE.Quaternion, k: number, down: number): void {
    const M = this.mix, { id } = this.art, sh = id[`${side}Arm`], el = id[`${side}ForeArm`], hd = id[`${side}Hand`], [a, b] = this.armLen
    const s = M.mp[sh], dir = v3.copy(t).sub(s), d = Math.min((a + b) * 0.995, Math.max(0.15, dir.length())); dir.normalize()
    const pole = v4.copy(M.mp[el]).sub(s); pole.y -= 0.08 * down; pole.addScaledVector(dir, -pole.dot(dir)).normalize()
    const ca = (a * a + d * d - b * b) / (2 * a * d), sa = Math.sqrt(Math.max(0, 1 - ca * ca))
    const u = v5.copy(dir).multiplyScalar(ca).addScaledVector(pole, sa), elbow = v2.copy(s).addScaledVector(u, a)
    const from = av2.copy(M.mp[el]), hand = av3.copy(M.mp[hd])
    lq2.setFromUnitVectors(av.copy(from).sub(s).normalize(), u); M.mq[sh].premultiply(lq2)
    lq2.setFromUnitVectors(av.copy(hand).sub(from).normalize(), v4.copy(s).addScaledVector(dir, d).sub(elbow).normalize()); M.mq[el].premultiply(lq2)
    M.q[sh].copy(lq3.copy(M.mq[id[`${side}Shoulder`]]).invert()).multiply(M.mq[sh]); M.q[el].copy(lq3.copy(M.mq[sh]).invert()).multiply(M.mq[el])
    M.mp[el].copy(elbow); M.mp[hd].copy(s).addScaledVector(dir, d)
    M.mq[hd].slerp(hq, k); M.q[hd].copy(lq3.copy(M.mq[el]).invert()).multiply(M.mq[hd])
  }

  /** the death clip over the last living pose; a still body after DIE_S */
  private fall(): void {
    const fade = Math.floor(smooth(this.dieT, 0.1, 0.8) * DULL.length) // his paint goes dull as he falls: never taken for a living man
    if (fade) this.near.material = this.far.material = this.kit.fallen[this.foe ? 'enemy' : 'own'][fade - 1]
    const c = this.art.clips[this.dieClip], D = this.legs, M = this.mix, t = this.dieT, k = smooth(t, 0, this.slain ? 0.1 : 0.16), on = this.slain ? t * 0.9 + 0.34 * smooth(t, 0, 0.12) : t
    D.clear(); D.add(c, Math.min(1, on / DIE_S) * c.dur, 1); D.normalize()
    for (let b = 0; b < M.q.length; b++) if (b !== this.art.id.weapon) M.q[b].slerp(D.q[b], k)
    if (this.dieClip === 'die_back') D.hips.y += Math.max(BACK[this.cls], this.core ? CORE_LIE : 0, this.hung ? 0.09 : 0) * smooth(this.dieT, 0.5, 0.9) // what he has on his back is under him
    M.hips.lerp(D.hips, k); M.pack.lerp(D.pack, k)
    if (this.slain) { // over his own feet along the cut, and round
      const a = this.motion.body, c = Math.cos(a), n = Math.sin(a), over = 0.55 * smooth(t, 0, 0.1) * (1 - smooth(t, 0.18, 0.5)); q1.setFromAxisAngle(v1.set(this.hx * n + this.hz * c, 0, -(this.hx * c - this.hz * n)), over).multiply(q2.setFromAxisAngle(UP, this.round * smooth(t, 0, 0.4)))
      M.q[this.art.id.Hips].premultiply(q1); M.hips.applyQuaternion(q1)
    }
    M.fk(0); this.holdGun(); this.bones[this.art.id.weapon].position.copy(this.art.restP[this.art.id.weapon])
  }
}
export type BlowEnd = 'body' | 'miss' | 'stop'
/** s: when the knife leaves its sheath and is back in it; a struck man's turn. m: the front foot's step in a cut */
export const KNIFE_OUT = 0.07, KNIFE_IN = 0.71
const CUT_S = 0.45, STEP = 0.25, LOW_DIP = 0.62, LOW_OUT = 0.85, SHEATH = [0.1, 1.36] as const
const HAND = new Float64Array(5), CHESTS = new WeakMap<SoldierKit, Record<string, THREE.Matrix4>>()
const e1 = new THREE.Euler(), q4 = Q(), bv1 = V(), bv2 = V()
/** rad his shoulders are turned to his left (negative: right, and back) at a blow's second t */
export function blowChest(t: number, end: BlowEnd): number {
  const wind = -0.87 * smooth(t, 0.05, 0.22), u = Math.min(1, Math.max(0, (t - 0.3) / 0.11)), to = end === 'miss' ? 1.12 : end === 'stop' ? 0.5 : 0.85
  const come = (0.6 + 0.87) * u * u * (3 - 2 * u), on = (to - 0.6) * smooth(t, 0.4, 0.5)
  return (wind + come + on) * (1 - smooth(t, 0.55, STAB_S - 0.02))
}
/** how far his right hand is off the gun's grip, 0 to 1 */
export const blowGrip = (t: number): number => smooth(t, 0, 0.07) * (1 - smooth(t, 0.72, STAB_S))
/** The knife hand at a blow's second t, seen from between his shoulders along his aim: [rad to his left, metres out, metres
 *  up, rad the blade points down, rad it points further left]. Straight ahead at STAB_HIT. */
export function blowHand(t: number, end: BlowEnd, out: Float64Array = new Float64Array(5)): Float64Array {
  const swing = smooth(t, 0.08, 0.2) * (1 - smooth(t, 0.57, 0.71)) // 0: at the sheath
  let a = -1.72 - 0.1 * smooth(t, 0.2, 0.32)
  if (t > 0.32) a = t < STAB_HIT ? a * (1 - ((t - 0.32) / (STAB_HIT - 0.32)) ** 1.5) : end === 'stop' ? -0.3 * smooth(t, STAB_HIT, 0.47) : (end === 'miss' ? 1.5 : 1.15) * (1 - (1 - Math.min(1, (t - STAB_HIT) / 0.13)) ** 2.4)
  out[0] = 0.28 + (a - 0.28) * swing; out[1] = 0.27 + (0.63 - 0.27 - 0.1 * smooth(t, 0.42, 0.52)) * swing; out[2] = -0.1 + (0.0 - 0.06 * smooth(t, 0.34, 0.5) + 0.06 * smooth(t, 0.12, 0.25) * (1 - smooth(t, 0.32, 0.4))) * swing
  out[3] = 1.1 * (1 - swing); out[4] = 0.5 * (1 - swing) - 0.25 * smooth(t, 0.2, 0.3) * (1 - smooth(t, 0.33, 0.42)) * swing // it trails the hand, then catches up
  return out
}
/** a metre-long thing drawn from a to b, bulging toward `out` */
const dx1 = V(), dy1 = V(), dz1 = V()
function draw(a: THREE.Vector3, b: THREE.Vector3, out: THREE.Vector3, m: THREE.Matrix4): void { dz1.copy(b).sub(a); dx1.copy(out).cross(dz1).normalize(); dy1.copy(dz1).cross(dx1).normalize(); m.makeBasis(dx1, dy1, dz1).setPosition(a) }
/** one jerk of a cough, from its start: quick in, slower out */
const jerkAt = (t: number): number => (t < 0 ? 0 : smooth(t, 0, 0.05) * (1 - smooth(t, 0.05, 0.24)))
/** rad: the slats of the cuff lie along the outside of his arm */
const CUFF_TURN = 0
const ONCE = new Set(['reload', 'throw', 'knife'])
/** the left palm from its wrist, in the hand's own frame */
export const PALM = V(0.0, 0.085, 0.03)
const LEGS = new Set(['LeftUpLeg', 'LeftLeg', 'LeftFoot', 'LeftToeBase', 'RightUpLeg', 'RightLeg', 'RightFoot', 'RightToeBase', 'Hips', 'pack', 'gear_l', 'gear_r'])
const UPPER: Record<string, boolean> = Object.fromEntries([...LEGS].map((n) => [n, false]))
const bm = new THREE.Matrix4()
const bq = Q(), sq1 = Q(), sq2 = Q(), sq3 = Q(), sq4 = Q(), sq5 = Q(), sq6 = Q(), sq7 = Q(), sq8 = Q(), sq9 = Q(), lq1 = Q(), lq2 = Q(), lq3 = Q(), lq4 = Q(), lq5 = Q(), v4q = Q(), av = V(), av2 = V(), av3 = V()

/** how dark a coil goes while the gun is charged: this part of its paint is taken away */
export const COIL_DARK = 0.86
/** marks the corners of an arm's shape that are its coil (a number for each: 1 there, 0 elsewhere) */
function coilOf(g: THREE.BufferGeometry, from = Infinity, to = from): void { const p = g.getAttribute('position'), o = new Float32Array(p.count); for (let i = 0; i < p.count; i++) o[i] = p.getZ(i) >= from ? (to > from ? 1 + Math.min(1, (p.getZ(i) - from) / (to - from)) : 1) : 0; g.setAttribute('coil', new THREE.BufferAttribute(o, 1)) }
/** The guns' paint when a coil can go dark: by each copy's colour in a batch, or (`one`) by userData.coil, 1 pale. */
export function coilPaint<T extends THREE.Material>(m: T, one = false): T {
  m.userData = { coil: { value: 1 }, charge: { value: 0 } }
  m.onBeforeCompile = (s) => {
    s.uniforms.uCoil = m.userData.coil; s.uniforms.uCharge = m.userData.charge
    // coil: 0 not a coil, 1 one, up to 2 the cannon's, from his end to the mouth: they light up in that order
    const see = 'vCoil = mix(1., COIL, min(coil, 1.)); vGlow = coil > 1. ? CHARGE * smoothstep(0., .3, CHARGE * 1.3 - (coil - 1.)) : 0.;'
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float coil; varying float vCoil; varying float vGlow; uniform float uCoil; uniform float uCharge;')
      .replace('#include <color_vertex>', one ? see.replace('COIL', 'uCoil').replace(/CHARGE/g, 'uCharge') : `#include <color_vertex>\n${see.replace('COIL', 'vColor.r').replace(/CHARGE/g, '(1. - vColor.b)')} vColor.rgb = vec3(1.);`)
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vCoil; varying float vGlow;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vCoil * (1. - .8 * vGlow);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += mix(mix(vec3(.16, .03, .24), vec3(.72, .12, .86), smoothstep(.1, .6, vGlow)), vec3(.95, .55, 1.), smoothstep(.75, 1., vGlow)) * smoothstep(0., .25, vGlow);')
  }
  m.customProgramCacheKey = () => `siege-coil${one}`
  return m
}
