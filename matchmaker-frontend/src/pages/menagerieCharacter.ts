// A Mixamo character (private art, docs/art/README.md) as a Menagerie actor: one GLB per character with its own
// clips (idle, walk, run, hit, die and its signature moves). Walk/run loop in place while the scene moves the
// character around its circle; every other clip plays once, then the character goes back to what it was doing
// (die holds its last frame until the character is told to move again).
import { dyeMaterials } from './characterDye'
import { adoptPinnedTail, airborneClips, isHover, pinTail } from './airborne'
import * as THREE from 'three'
import { NECK_BONE, LUNGE, RECOIL, dragonPose, fallStep, lungeStep, neckOrder, wingsUpTime, type Pose } from './dragonPose'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js'
import { BreathRig, type Breath } from './menagerieBreath'
import { PropRig, type PropKind, type Spells } from './menagerieProps'
import { ArcherPose } from './menagerieArcherPose'
import { LongGun, loadGun, type GunDetail, type GunTemplate } from './longGuns'
import { DIRECTIONAL_GAITS, clipSpeed, gaitAxis, slip, type FootSample } from './menagerieGait'
import { centaurClips, hideCentaurGear, isCentaurRig } from './centaurClips'
import { withCutClips } from './fangBeastClips' // the deer's graze-up (AS5 T6), cut once per model at load
import { smithWays } from './animGraph' // the villager's way in and out of the forge's work, made from the repair's
import { floatsUpright, wraithFloat } from './wraithFloat'
import { marchClip, stowSpareArrow, type MarchLook } from '../castle/marchClips'
import { bakedWings, hasWings, vampireWings } from './vampireWings'
import type { Reach } from './menagerieLogic'
import { showWeapon, weaponClips, type SoldierWeapon } from './soldierWeapon'

export const HEIGHT = 1.8 // metres: every character is scaled to this
const SPEED: Record<string, number> = { walk: 1.3, run: 3.6, fly: 7 }
const FADE = 0.25
/** Fades `a` out from the weight it has now (step 4 review round 2: three's fadeOut starts at full weight, so a clip
 *  still fading in (the idle after Drop body) popped to full weight as the next one began: his hips jumped 25 cm). */
function fadeOutFrom(a: THREE.AnimationAction | null | undefined, d: number) {
  if (!a) return
  a.setEffectiveWeight(weightNow(a)).fadeOut(d)
}
/** An action's weight at the mixer's time now: getEffectiveWeight is last frame's, stale for a fade begun since (a clip
 *  started this frame reads full weight; the idle the kneel ends on popped in as the drink began). */
export function weightNow(a: THREE.AnimationAction): number {
  if (!a.enabled) return 0
  const f = (a as unknown as { _weightInterpolant: { parameterPositions: ArrayLike<number>; sampleValues: ArrayLike<number> } | null })._weightInterpolant
  if (!f) return a.weight
  const t0 = f.parameterPositions[0], t1 = f.parameterPositions[1], w0 = f.sampleValues[0], w1 = f.sampleValues[1]
  const k = t1 > t0 ? Math.min(1, Math.max(0, (a.getMixer().time - t0) / (t1 - t0))) : 1
  return a.weight * (w0 + (w1 - w0) * k)
}

const cache = new Map<string, Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[] }>>()
/** The model id of a character url (`…/characters/high/red-deer.glb?v=…` -> `red-deer`). */
export const modelOf = (url: string) => (url.split('?')[0].split('/').pop() ?? '').replace(/\.glb$/, '')
function loadGlb(url: string) {
  let p = cache.get(url)
  if (!p) {
    p = new GLTFLoader().loadAsync(url).then((g) => ({ scene: undress(g.scene, g.parser?.json ?? {}), animations: smithWays(withCutClips(modelOf(url), g.animations)) }))
    p.catch(() => cache.delete(url))
    cache.set(url, p)
  }
  return p
}

/** A loaded model as every actor clones it: the centaur is a melee kicker, so its bow, quiver, arrows and quiver lid are
 *  hidden (owner 2026-12-12: "has a melee attack but also has a bow. that makes no sense"; centaurClips CENTAUR_GEAR). */
export function undress(scene: THREE.Group, json: Parameters<typeof hideCentaurGear>[1]): THREE.Group {
  if (isCentaurRig(scene)) hideCentaurGear(scene, json)
  stowSpareArrow(scene) // Erika's spare arrow parked at her feet: the archer draws her own (menagerieProps.ts)
  return scene
}

type Listener = (e: { name?: string }) => void

/** Measurements of a clip, shared by every actor using it (a crowd of 100 measures each clip once). */
/** Gaits played by name rather than picked by speed (Castle Squabble's march clips). */
const FAST = ['march', 'gallop', ...Object.keys(DIRECTIONAL_GAITS)]
/** Loaded walks (Of Fire and Fang's carry_wood, carry_water ...): gaits played by name at their own planted-foot speed,
 *  not one-shots (owner 2026-12-19: a one-cycle carry over the walk looked like nothing started). */
export const isCarry = (clip: string) => clip.startsWith('carry_')
const named = (g: string) => FAST.includes(g) || isCarry(g)
const gaitCache = new WeakMap<THREE.AnimationClip, { speed: number; left: FootSample[]; right: FootSample[] }>()
const releaseCache = new WeakMap<THREE.AnimationClip, number>()

export type CharacterOptions = {
  /** Crowd mode (many on screen): no lights on props, no per-actor shadow casting. */
  crowd?: boolean
  /** Of Fire and Fang's soldier (F2b): the weapon he holds; the others' prop bones hide and his clips play under plain names. */
  weapon?: SoldierWeapon
  /** Standing height in metres (people 1.8; a dragon is bigger). */
  height?: number
  /** A dragon: its 'breath' move breathes fire or frost from the jaws. */
  breath?: Breath
  /** Always airborne (owner: dragons never land; they hover when still and attack from the air). */
  flies?: boolean
  /** Floats upright with no legs (wraithFloat.ts); load() sets it from the model id. */
  floats?: boolean
  /** Multiplies every material's base colour (the frost giant's blue-white): on per-actor clones, never the cached ones. */
  tint?: string
  /** The player colour on the model's dye rect (characterDye.ts: the Of Fire and Fang hero's sash); setDye changes it. */
  dye?: string
  /** Castle Squabble's march (art step 3): the Mixamo run reshaped to this look's stride, a `march` gait button. */
  march?: MarchLook
}

/** What a character holds: `longgun` carries `gun` (a GUNS id, swappable) and `drop` (s into `die` the gun falls). */
/** How a frame animates an actor (crowd LOD): see `CharacterActor.update`. */
export type AnimMode = 'full' | 'defer' | 'time'

export type PropSpec = { kind: PropKind; hand?: string; spells?: Spells; shots?: Record<string, number[]>; gun?: string; drop?: number }

/** Multiplies each mesh's material colour by `tint` on clones, so the cached GLB (and every other actor) keeps its own.
 *  Returns the clones (the actor disposes them). */
/**
 * The clip a loop request plays: the one asked for, else `idle`, else `walk` (in place: the scene doesn't move a still
 * creature), else the first looping-safe clip (not a one-shot `die`). Never none while the model has any clip, so a
 * creature without an `idle` can't fall back to its bind T-pose after an action (Wraith review 2026-12-11).
 */
export function loopClip(name: string, names: string[]): string | undefined {
  for (const n of [name, 'idle', 'walk', 'fly']) if (names.includes(n)) return n
  return names.find((n) => n !== 'die') ?? names[0]
}

export function tintMaterials(root: THREE.Object3D, tint: string): THREE.Material[] {
  const c = new THREE.Color(tint)
  const done = new Map<THREE.Material, THREE.Material>()
  const one = (m: THREE.Material) => {
    let t = done.get(m)
    if (!t) {
      t = m.clone()
      ;(t as THREE.MeshStandardMaterial).color?.multiply(c)
      done.set(m, t)
    }
    return t
  }
  root.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (mesh.isMesh) mesh.material = Array.isArray(mesh.material) ? mesh.material.map(one) : one(mesh.material)
  })
  return [...done.values()]
}

const ALTITUDE = 3.5 // metres above the ground while flying (scaled with the creature)
/** Reach per clip set, keyed by its first clip; the whole list is checked so another set starting alike can't reuse it. */
const reachCache = new WeakMap<THREE.AnimationClip, { clips: THREE.AnimationClip[]; reach: Reach }>()
const sameClips = (a: THREE.AnimationClip[], b: THREE.AnimationClip[]) => a.length === b.length && a.every((c, i) => c === b[i])
const DRIFT = new THREE.Vector3() // scratch for drift(): no allocation per frame

/**
 * A button that plays a clip differently: from `start`, `times` in a row, and time-warped (`warp`: [until clip
 * time, playback rate] segments). The archer's 1-second shot is the 5-second 'Shooting Arrow' clip, fast through
 * the draw and the long hold at full draw (owner: about one arrow a second).
 */
export type Move = { clip: string; times?: number; start?: number; warp?: [number, number][]; length?: number
  /** Seconds the one-shot cross-fades in over the loop (default 0.15), and a ground walker eases its speed to 0 over the
   *  same time instead of stopping dead (owner 2026-12-11, the Mummy's walk -> Grasp snapped its leaning torso upright). */
  blendIn?: number
  /** An upper-body layer (Of Fire and Fang's sun burn): the button plays the clip once over whatever loops (the run
   *  keeps its legs), weighted so its channels win over the loop's; it never stops the walk or run. */
  layer?: boolean
  /** Plays on its own copy of the clip (the Vampire's grab: the release played backward), so a fade-out of the same
   *  clip still under way is never reset under it. */
  copy?: boolean }

/** One-shots that end in a resting pose (owner 2026-12-19, the Vampire's Lie down popping upright at 3 s): they hold
 *  their last frame until the next button (Get up plays from lying) or a gait. */
export const HOLD_CLIPS = new Set(['lie-down', 'lie', 'sleep', 'sit', 'sit-down', 'knocked-out'])
export const holdsPose = (clip: string) => HOLD_CLIPS.has(clip)

/** Weight of a layer clip over the loop: three blends same-bone channels by weight, so 10 : 1 is the layer's ~91%. */
export const LAYER_WEIGHT = 10

/** Playback rate at clip time t: the first warp segment that t hasn't passed yet. */
export function warpRate(warp: [number, number][] | undefined, t: number): number {
  if (!warp) return 1
  for (const [until, rate] of warp) if (t < until) return rate
  return warp.length ? warp[warp.length - 1][1] : 1
}

export class CharacterActor {
  readonly object = new THREE.Group()
  readonly position = new THREE.Vector3()
  readonly gaits: string[]
  readonly actions: string[]
  readonly gears: Record<string, number> = { ...SPEED }
  /** Per gait: how many cm a planted foot still slides per cycle at the chosen speed (diagnostic, ?debug). */
  readonly slip: Record<string, number> = {}
  readonly stats: { vertices: number; bones: number }
  readonly size: number
  private mixer: THREE.AnimationMixer
  private clips = new Map<string, THREE.AnimationAction>()
  private loop: THREE.AnimationAction | null = null
  private oneShot: { name: string; button: string; left: number; elapsed: number; move: Move; action: THREE.AnimationAction; resolve: (r: string) => void; loops?: boolean; hold?: boolean } | null = null
  private moves: Record<string, Move> = {}
  private heading = 0
  private speed = 0
  private dead = false
  /** A resting one-shot held on its last frame (HOLD_CLIPS) until the next button or a gait. */
  private held: THREE.AnimationAction | null = null
  /** Whether a resting pose (Lie down, Sleep ...) is held. */
  get holding() { return !!this.held }
  private listeners = new Map<string, Set<Listener>>()
  private props: PropRig | null = null
  private breath: BreathRig | null = null
  private flying = false
  private readonly flies: boolean
  /** A Mixamo flier (the Harpy) hovers on Stand still: its rebuilt idle, more upright, wings beating (airborne.ts). */
  private readonly hovers: boolean
  private altitude = 0
  /** A dragon's body-language overlay (dragonPose.ts): the model, its rest pose and the neck joints it stretches. */
  private pose: { body: THREE.Object3D; q: THREE.Quaternion; p: THREE.Vector3; pivot: number; neck: [THREE.Object3D, THREE.Vector3][] } | null = null
  private lunge = 0
  private dying: number | null = null
  /** Seconds into a dragon's hit (dragonPose RECOIL), null when none. */
  private recoil: number | null = null
  /** A dragon's fly clip held at its wings-up frame (a hit's stall), and that frame's time (s). */
  private wingsUp: THREE.AnimationAction | null = null
  wingsUpAt = 0
  private fallSpeed = 0
  private longGunTemplate: GunTemplate | null = null
  /** The detail of this character's guns: the game LOD holds the game gun. */
  gunDetail: GunDetail = 'hero'
  /** The Hips bone, for drift(): the camera follows a clip that carries the body away (17e framing). */
  private hips: THREE.Object3D | null = null
  /** Winged characters: the lathe shape every clip's poses fill, hips-centred (camera fit, 17e). */
  readonly reach: Reach | null = null
  /** Milliseconds measureReach took (0 when cached or wingless): the one-time cost, read by the bench (17e-b). */
  reachMs = 0

  private runs = 0
  /** The march gait asked for (`march` or the Centaur's `gallop`), played whatever the speed; null: walk/run by speed. */
  private fast: string | null = null
  /** Materials cloned for a tint (tintMaterials): this actor's own, disposed with it. */
  private tinted: THREE.Material[] = []
  /** Dyed clones (characterDye.ts), original -> clone: setDye only changes their colour. */
  private dyed = new Map<THREE.Material, THREE.Material>()
  private constructor(model: THREE.Group, animations: THREE.AnimationClip[], at: THREE.Vector3, prop?: PropSpec, moves: Record<string, Move> = {},
    opts: CharacterOptions = {}, gun?: GunTemplate) {
    const body = SkeletonUtils.clone(model) as THREE.Group
    adoptPinnedTail(body) // a flier's tail bone, if an earlier clone already pinned the shared geometry to it
    if (opts.weapon) {
      animations = weaponClips(animations, opts.weapon, (c, name) => { const k = c.clone(); k.name = name; return k })
      showWeapon(body, opts.weapon)
    }
    if (isCentaurRig(body) && !animations.some((c) => c.name === 'walk')) { // only an idle: its gaits are made in code
      const idle = animations.find((c) => c.name.toLowerCase() === 'idle')
      const named = idle ? Object.assign(idle.clone(), { name: 'idle' }) : null
      animations = [...(named ? [named] : []), ...centaurClips(body, idle)]
    }
    let vertices = 0
    const seen = new Set<ArrayLike<number>>() // meshes can share one vertex buffer: count each buffer once
    const bones = new Set<THREE.Bone>()
    body.traverse((o) => {
      const m = o as THREE.SkinnedMesh
      if (m.isMesh) {
        m.castShadow = !opts.crowd
        m.receiveShadow = !opts.crowd
        m.frustumCulled = false
        const pos = m.geometry.attributes.position
        if (!seen.has(pos.array)) { seen.add(pos.array); vertices += pos.count }
        if (m.isSkinnedMesh) m.skeleton.bones.forEach((b) => bones.add(b))
      }
    })
    if (opts.tint) this.tinted = tintMaterials(body, opts.tint)
    if (opts.dye) dyeMaterials(body, opts.dye, this.dyed)
    // stand it on the ground at HEIGHT tall
    body.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(body, true) // precise: the skinned shape, not the raw buffers
    const h = box.max.y - box.min.y || 1
    const H = opts.height ?? HEIGHT
    body.scale.multiplyScalar(H / h)
    body.position.y = -box.min.y * (H / h)
    // the wraith hovers upright: its clips are rebuilt once per clip (cached) for the Menagerie and the Crowd alike
    if (opts.floats) animations = wraithFloat(body, animations)
    // the vampire's wings: rotation tracks per clip, built once at load (cached) and shared by every clone; a file
    // with the wing tracks baked in (Of Fire and Fang S3) plays its own
    if (hasWings(body) && !bakedWings(animations)) animations = vampireWings(body, animations)
    this.object.add(body)
    this.liftBody = body; this.liftBase = body.position.y
    this.size = H
    this.stats = { vertices, bones: bones.size }
    this.mixer = new THREE.AnimationMixer(body)
    // fliers never land except to die (owner 2026-12-10, the Harpy): ground clips take the hover's hips and legs
    if (opts.flies) { animations = airborneClips(animations); pinTail(body, animations) } // the tail trails with the body
    else if (opts.march && !animations.some((c) => c.name === 'march')) { // the castle march, built from the run (one per actor)
      const run = animations.find((c) => c.name === 'run')
      const march = run ? marchClip(body, run, H, opts.march) : null
      if (march) animations = [...animations, march]
    }
    for (const clip of animations) this.clips.set(clip.name, this.mixer.clipAction(clip))
    const names = [...this.clips.keys()]
    this.flies = !!opts.flies && names.includes('fly')
    this.hovers = this.flies && isHover(this.clips.get('idle')?.getClip())
    this.flying = this.flies
    this.gaits = this.flies ? ['fly'] : [...['walk', 'run', 'march', 'gallop', 'fly', ...Object.keys(DIRECTIONAL_GAITS)].filter((g) => names.includes(g)), ...names.filter(isCarry)]
    this.moves = moves
    this.actions = [...new Set([...names.filter((n) => !isCarry(n) && !['walk', 'run', 'march', 'gallop', 'idle', 'fly', ...Object.keys(DIRECTIONAL_GAITS), ...(this.flies ? ['sit'] : [])].includes(n)), ...Object.keys(moves),
      ...(opts.breath && !names.includes('die') ? ['die'] : [])])] // a dragon has no death clip: dragonPose falls it
    // walk/run at the speed the clip's planted feet travel, so they never slide
    for (const g of this.gaits.filter((x) => x !== 'fly')) { // flying has no planted feet
      const clip = animations.find((c) => c.name === g)!
      const m = gaitCache.get(clip) ?? this.measureGait(body, clip)
      gaitCache.set(clip, m)
      if (m.speed > 0.2) this.gears[g] = m.speed
      this.slip[g] = Math.round(100 * Math.max(slip(m.left, this.gears[g], HEIGHT * 0.02), slip(m.right, this.gears[g], HEIGHT * 0.02)))
    }
    if (opts.breath) {
      const neck = body.getObjectByName('DEF-neck004_012') ?? body.getObjectByName('DEF-neck.004_012')
      const jaw = body.getObjectByName('DEF-Teeth_Top_013')
      if (neck && jaw) this.breath = new BreathRig(opts.breath, neck, jaw, () => this.object.parent, H / 3,
        () => new THREE.Vector3(0, 0, 1).applyQuaternion(this.object.quaternion)) // models face +z
      const joints: [THREE.Object3D, THREE.Vector3][] = []
      const named: THREE.Object3D[] = []
      body.traverse((o) => { if (NECK_BONE.test(o.name)) named.push(o) })
      for (const name of neckOrder(named.map((o) => o.name))) { const o = named.find((x) => x.name === name)!; joints.push([o, o.position.clone()]) }
      this.pose = { body, q: body.quaternion.clone(), p: body.position.clone(), pivot: H * 0.55, neck: joints }
      // a hit throws the wings up over the back (motion review 19ccb9b): the fly clip held at its wings-up frame, blended in
      const fly = this.clips.get('fly')?.getClip()
      const tips: THREE.Object3D[] = []
      body.traverse((o) => { if (/^DEF-Wing_Fold_[34]\.?03\.?[LR]_\d+$/.test(o.name)) tips.push(o) }) // the wing tips (membrane)
      if (fly && tips.length) {
        const rest: [THREE.Object3D, THREE.Vector3, THREE.Quaternion, THREE.Vector3][] = []
        body.traverse((o) => rest.push([o, o.position.clone(), o.quaternion.clone(), o.scale.clone()]))
        const probe = new THREE.AnimationMixer(body), a = probe.clipAction(fly), heights: number[] = [], v = new THREE.Vector3()
        a.play()
        for (let i = 0; i < 48; i++) {
          probe.setTime((fly.duration * i) / 48)
          body.updateMatrixWorld(true)
          heights.push(tips.reduce((h, o) => h + o.getWorldPosition(v).y, 0)) // the model stands upright here: world up
        }
        probe.stopAllAction(); probe.uncacheRoot(body)
        for (const [o, pos, q, sc] of rest) { o.position.copy(pos); o.quaternion.copy(q); o.scale.copy(sc) } // back to rest
        body.updateMatrixWorld(true)
        this.wingsUpAt = wingsUpTime(heights, fly.duration)
        const up = this.mixer.clipAction(Object.assign(fly.clone(), { name: 'fly#up' }))
        up.play(); up.time = this.wingsUpAt; up.timeScale = 0; up.setEffectiveWeight(0)
        this.wingsUp = up
      }
    }
    body.traverse((o) => { if (!this.hips && /Hips(_\d+)?$/.test(o.name)) this.hips = o })
    if (hasWings(body) && this.hips) this.reach = this.measureReach(body, animations, this.hips)
    this.mixer.addEventListener('finished', (e) => this.finished(e.action as THREE.AnimationAction))
    this.mixer.addEventListener('loop', (e) => this.looped(e.action as THREE.AnimationAction))
    this.position.copy(at)
    this.object.position.copy(at)
    this.setLoop(this.flies ? 'fly' : 'idle')
    this.altitude = this.flies ? ALTITUDE * (H / 3) : 0
    this.object.position.y += this.altitude
    if (prop) {
      const bone = (n: string) => body.getObjectByName('mixamorig' + n) ?? null
      this.props = new PropRig(prop.kind, bone, () => this.object.parent, prop.hand,
        () => new THREE.Vector3(0, 0, 1).applyQuaternion(this.object.quaternion), () => this.object.position.y - this.altitude)
      this.props.spells = prop.spells ?? {}
      this.props.shots = prop.shots ?? {}
      // the archer's aim and follow-through over her shoot clip (menagerieArcherPose.ts): only a rig with the bow bone
      if (prop.kind === 'arrows' && bone('Left_arch1')) this.archerPose = new ArcherPose(bone)
      if (prop.kind === 'longgun' && gun) {
        const names = new Map<string, THREE.Object3D>() // hand bones resolved once, never searched per frame (P1)
        body.traverse((o) => { if (o.name.startsWith('mixamorig')) names.set(o.name.replace(/^mixamorig:?/, ''), o) })
        this.props.longGun = new LongGun({ bone: (n) => names.get(n) ?? null, world: () => this.object.parent,
          ground: () => this.object.position.y - this.altitude, facing: () => new THREE.Vector3(0, 0, 1).applyQuaternion(this.object.quaternion),
          crowd: opts.crowd, shots: prop.shots, drop: prop.drop })
        this.longGunTemplate = gun
      }
      // each spell leaves the staff when the casting hand is furthest forward in its clip
      const hand = this.props.castingHand, hips = bone('Hips')
      this.loop?.stop() // measure each spell clip on its own, not blended with the idle
      this.loop = null
      for (const name of Object.keys(this.props.spells)) {
        const clip = animations.find((c) => c.name === name)
        if (!clip || !hand || !hips) continue
        const known = releaseCache.get(clip)
        if (known !== undefined) { this.props.setRelease(name, known); continue }
        const action = this.mixer.clipAction(clip)
        action.reset().setEffectiveWeight(1).play()
        let best = -Infinity, at = clip.duration * 0.45
        const h = new THREE.Vector3(), p = new THREE.Vector3()
        for (let i = 0; i <= 60; i++) {
          const t = (clip.duration * i) / 60
          this.mixer.setTime(t); body.updateMatrixWorld(true)
          const reach = hand.getWorldPosition(h).z - hips.getWorldPosition(p).z
          if (reach > best) { best = reach; at = t }
        }
        action.stop()
        releaseCache.set(clip, at)
        this.props.setRelease(name, at)
      }
      this.mixer.setTime(0)
      this.setLoop('idle')
      // calibrate in the idle pose, once its fade-in is complete (at t=0 the hands are still in the T-pose)
      this.mixer.update(FADE + 0.05)
      this.object.updateMatrixWorld(true)
      this.props.calibrate(new THREE.Vector3(0, 0, 1))
      if (opts.crowd) this.props.crowd()
    }
  }

  /**
   * The lathe shape all clips fill (9 poses per clip, skinned vertices), hips-centred: per 0.25 m height slice, each
   * pose's farthest vertex from its own hips horizontally, and the lowest/highest point. The camera follows the hips
   * (drift), so only the pose's own extent matters, wings flared included; a lathe shape holds for any facing.
   * Load time only, cached per clip set (the wing layer shares its clips between clones).
   */
  private measureReach(body: THREE.Object3D, animations: THREE.AnimationClip[], hips: THREE.Object3D): Reach {
    return cachedReach(animations, () => {
      const t0 = performance.now()
      const reach = measureReach(this.mixer, body, animations, hips)
      this.reachMs = performance.now() - t0
      return reach
    })
  }

  /** Every clip with its length (seconds), for frame strips (?frames=, scripts/art-frames.mjs). */
  clipList(): { name: string; seconds: number }[] {
    return [...this.clips.entries()].filter(([k]) => !k.includes('#')).map(([name, a]) => ({ name, seconds: a.getClip().duration }))
  }

  /** The clip showing most right now and its clip time (s): what a paused frame report names (menageriePause.ts).
   *  In a cross-fade only the heavier clip is named. null when nothing plays. */
  nowPlaying(): { name: string; t: number } | null {
    let best: { name: string; t: number } | null = null, w = 0
    for (const [key, a] of this.clips) {
      const ew = a.isScheduled() ? a.getEffectiveWeight() : 0 // stopped actions keep a stale weight
      if (ew > w) { w = ew; best = { name: key.replace(/#.*$/, ''), t: a.time } }
    }
    return best
  }

  /**
   * Frame strips (?frames=, CTO W6/W9): the clip alone at clip time t, by seeking the mixer (no fades, no wall clock).
   * Loops wrap, one-shots hold their last frame at t = duration. Returns false for an unknown clip.
   */
  seek(name: string, t: number): boolean {
    const action = this.clips.get(name)
    if (!action || name.includes('#')) return false
    this.oneShot = null
    this.loop = null
    this.mixer.stopAllAction()
    action.reset().setLoop(['idle', 'walk', 'run', 'fly'].includes(name) || name in DIRECTIONAL_GAITS ? THREE.LoopRepeat : THREE.LoopOnce, Infinity)
    action.clampWhenFinished = true
    action.setEffectiveWeight(1).play()
    this.mixer.setTime(Math.max(0, Math.min(t, action.getClip().duration)))
    this.object.updateMatrixWorld(true)
    return true
  }

  /** The hips' horizontal offset from the character's spot (metres, world): what a clip's root motion carried away. */
  drift(out = DRIFT): THREE.Vector3 {
    return this.hips ? hipsDrift(this.hips, this.object.position, out) : out.set(0, 0, 0)
  }

  /** Plays the clip in place on the (still unplaced) body and reads both feet on the ground. */
  private measureGait(body: THREE.Object3D, clip: THREE.AnimationClip): { speed: number; left: FootSample[]; right: FootSample[] } {
    // Mixamo: LeftToeBase / LeftFoot; the deer: RigLBLegAnkle_06; the dragon (Rigify): DEF-toe.L_nnn / DEF-foot.L_nnn (dots dropped by the loader)
    const find = (re: RegExp) => { let hit: THREE.Object3D | undefined; body.traverse((o) => { if (!hit && re.test(o.name)) hit = o }); return hit }
    const foot = (side: string) => { const s = side[0]; return find(new RegExp(`^mixamorig${side}ToeBase$`)) ?? find(new RegExp(`^mixamorig${side}Foot$`)) ??
      find(new RegExp(`^CATRig${s}LegDigit12_`)) ?? // the centaur's hind hooves
      find(new RegExp(`^Rig${s}BLegAnkle_`)) ?? // the red deer's hind hooves (WildMesh_3D elk rig)
      find(new RegExp(`^DEF-toe\\.?${s}_`)) ?? find(new RegExp(`^DEF-foot\\.?${s}_`)) }
    const l = foot('Left'), r = foot('Right')
    if (!l || !r) return { speed: 0, left: [], right: [] }
    const action = this.mixer.clipAction(clip)
    action.reset().setEffectiveWeight(1).play()
    const L: FootSample[] = [], R: FootSample[] = [], p = new THREE.Vector3(), N = 90
    const [ax, az] = gaitAxis(clip.name) // a directional gait's planted foot moves back along its own axis
    for (let i = 0; i <= N; i++) {
      const t = (clip.duration * i) / N
      this.mixer.setTime(t)
      body.updateMatrixWorld(true)
      l.getWorldPosition(p); L.push({ t, y: p.y, z: p.x * ax + p.z * az })
      r.getWorldPosition(p); R.push({ t, y: p.y, z: p.x * ax + p.z * az })
    }
    action.stop()
    this.mixer.setTime(0)
    return { speed: clipSpeed(L, R, HEIGHT * 0.02), left: L, right: R }
  }

  static async load(url: string, at: THREE.Vector3, prop?: PropSpec,
    moves?: Record<string, Move>, opts?: CharacterOptions): Promise<CharacterActor> {
    const g = await loadGlb(url)
    // a long gun at the character's detail: the game LOD holds the game gun
    const gunDetail: GunDetail = url.includes('/characters/game/') ? 'game' : 'hero'
    const gun = prop?.kind === 'longgun' ? await loadGun(prop.gun ?? 'rod10', gunDetail) : undefined
    const a = new CharacterActor(g.scene, g.animations, at, prop, moves, { ...opts, floats: opts?.floats ?? floatsUpright(url) }, gun)
    a.gunDetail = gunDetail
    return a
  }

  /** Builds an actor from a model already loaded (tests; callers that load their own files). */
  static fromModel(model: THREE.Group, animations: THREE.AnimationClip[], at: THREE.Vector3, prop?: PropSpec, moves?: Record<string, Move>,
    opts?: CharacterOptions, gun?: GunTemplate): CharacterActor {
    return new CharacterActor(model, animations, at, prop, moves, opts, gun)
  }

  /** The player colour on the dye rect (no-op for a model without one). */
  setDye(css: string) {
    dyeMaterials(this.object, css, this.dyed)
  }

  /** Kind `longgun`: hands the character another gun (attached within the frame, P1). */
  setGun(gun: GunTemplate) {
    this.longGunTemplate = gun
    if (this.object.parent) this.props?.longGun?.setGun(gun)
  }
  get longGun() { return this.props?.longGun ?? null }

  /** Kind `longgun`: swaps to the gun `id` (the gun picker). The character is not reloaded and a gun file loads once per
   *  URL (loadGun caches), so swapping back and forth fetches nothing. False if it holds no long gun. */
  async swapGun(id: string): Promise<boolean> {
    if (!this.longGun) return false
    this.setGun(await loadGun(id, this.gunDetail))
    return true
  }

  on(type: string, fn: Listener) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set())
    this.listeners.get(type)!.add(fn)
  }
  private emit(type: string, e: { name?: string } = {}) { this.listeners.get(type)?.forEach((f) => f(e)) }

  private setLoop(name: string) {
    const key = loopClip(name, [...this.clips.keys()])
    const next = key ? this.clips.get(key) : undefined
    if (!next || next === this.loop) return
    next.reset().setEffectiveWeight(1).setLoop(THREE.LoopRepeat, Infinity).fadeIn(FADE).play()
    this.refade(next, FADE)
    fadeOutFrom(this.loop, FADE)
    this.loop = next
  }

  /** Clips still fading out of an earlier change take the new cross-fade's time: left on their own schedule they were
   *  gone before `next` was in, and the rest pose filled the gap (walking off straight after a chop dipped the axe,
   *  feedback 13bef1b6). Layers keep their own fades. */
  private refade(next: THREE.AnimationAction, d: number) {
    for (const [key, a] of this.clips) {
      if (a === next || a === this.loop || a === this.oneShot?.action || a === this.held || !a.isScheduled()) continue
      const f = (a as unknown as { _weightInterpolant: { sampleValues: ArrayLike<number> } | null })._weightInterpolant
      if (!f || f.sampleValues[1] !== 0 || weightNow(a) <= 0) continue
      if (Object.entries(this.moves).some(([b, m]) => m.layer && (m.clip === key || b === key))) continue
      fadeOutFrom(a, d)
    }
  }

  /** Locomotion: speed in m/s along heading (0 faces +z); picks walk or run. */
  move({ speed, heading, gait }: { speed: number; heading?: number; gait?: string }) {
    if (heading !== undefined) this.heading = heading
    this.speed = speed
    if (this.flies) this.flying = true // hovers when still
    else {
      if (gait !== undefined) this.flying = gait === 'fly' && this.gaits.includes('fly')
      if (gait !== undefined) this.fast = named(gait) && this.gaits.includes(gait) ? gait : null
      if (speed <= 0) this.flying = false
    }
    if (this.dead) { this.dead = false; this.dying = null; fadeOutFrom(this.clips.get('die'), FADE) }
    if (this.held) { if (speed <= 0) return; fadeOutFrom(this.held, FADE); this.held = null } // lying stays lying until it moves
    if (!this.oneShot) this.setLoop(this.flying ? (this.hovers && speed <= 0 ? 'idle' : 'fly') : speed <= 0 ? 'idle' : this.fast ? this.fast : speed > (this.gears.walk + (this.gears.run ?? Infinity)) / 2 ? 'run' : 'walk')
  }
  stop() { this.move({ speed: 0 }) }

  /** Ends the one-shot or the held pose now (the Menagerie's animation graph left its state, AS3): it fades out over
   *  `fade`, its promise resolves 'interrupted' and the loop for the current speed takes over. Layers play on. */
  cancel(fade = FADE) {
    const s = this.oneShot
    if (s) {
      this.oneShot = null
      fadeOutFrom(s.action, fade)
      this.emit('actionEnd', { name: s.button })
      s.resolve('interrupted')
    }
    const held = this.held
    if (held) { fadeOutFrom(held, fade); this.held = null }
    if ((s || held) && !this.dead) this.move({ speed: this.speed })
  }

  /** Where it is headed (radians; 0 faces +z). */
  get headingNow() { return this.heading }

  /** The model raised over its root this much (m; the root, and so the ground others read from it, stays put):
   *  menagerieToeLift keeps the toes off the ground through a cross-fade that dips them. */
  get lift() { return this.liftY }
  setLift(y: number) {
    if (!this.liftBody || this.pose) return // a posed body (applyPose) owns its own place
    this.liftY = y
    this.liftBody.position.y = this.liftBase + y
  }
  private liftBody: THREE.Object3D | null = null
  private liftBase = 0
  private liftY = 0

  /** Whether a cross-fade is under way (a playing clip between no and full weight). No allocation. */
  get blending(): boolean {
    const m = this.mixer as unknown as { _actions: THREE.AnimationAction[]; _nActiveActions: number }
    for (let i = 0; i < m._nActiveActions; i++) {
      const w = weightNow(m._actions[i])
      if (w > 1e-3 && w < 1 - 1e-3) return true
    }
    return false
  }

  /** A move the scene plays itself, not a button (the Vampire's grab, step 6 review): not in `actions`. */
  defineMove(name: string, move: Move) { this.moves[name] = move }

  /** The weight a button's clip has now (0 when it isn't playing): the scene keeps the hips still through a cut. */
  weightOf(button: string): number {
    const move = this.moves[button] ?? { clip: button }, a = this.clips.get(move.copy ? `${move.clip}#${button}` : move.clip)
    return a ? weightNow(a) : 0
  }

  /** A clip's seconds (0 if it has none): the Menagerie victim times its sink by it. */
  clipSeconds(name: string): number { return this.clips.get((this.moves[name] ?? { clip: name }).clip)?.getClip().duration ?? 0 }
  /** A button's clip (null if it has none): the Menagerie victim samples its contact frame. */
  clipOf(name: string): THREE.AnimationClip | null { return this.clips.get((this.moves[name] ?? { clip: name }).clip)?.getClip() ?? null }

  /** The layer button playing now (moves[...].layer), or null; layerDone ends it. */
  layerOn: string | null = null
  private layerDone: (() => void) | null = null

  /** Clip rate multiplier (Castle Squabble levels: a bigger unit walks at 1/scale so its feet stay planted). */
  rate = 1

  /** Plays a clip once; resolves 'done' when it ends ('interrupted' if another replaces it). `loop` (a held state:
   *  feed, sleep, the drag; feedback 2026-12-19): the clip plays round and round, seamlessly, until the next button;
   *  it resolves 'done' when the first round ends and stays the one-shot (the body stands for it) until replaced.
   *  `hold` (the animation graph's clips, AS6): it ends on its last frame, held until the next clip fades in from it
   *  (or rest() / a gait), so no frame of idle ever shows between two clips of a route (the kneel -> feed -> rise joins).
   *  `blendIn` overrides the move's fade (in, and out of what it replaces): a cut from the let-go crouch to the drink. */
  play(button: string, loop = false, hold = false, blendIn?: number): Promise<string> {
    const move: Move = this.moves[button] ?? { clip: button }
    const blend = blendIn ?? move.blendIn ?? 0.15 // the loop fades out over the same time, so the weights always sum to 1
    const name = move.clip
    let action = this.clips.get(name)
    if (action && move.layer) { // once through over the loop, never stopping the walk or run
      action.reset().setLoop(THREE.LoopOnce, 1).setEffectiveWeight(LAYER_WEIGHT).play()
      action.clampWhenFinished = false
      this.layerOn = button
      this.emit('actionStart', { name: button })
      return new Promise((resolve) => { this.layerDone = () => { this.layerOn = null; this.layerDone = null; this.emit('actionEnd', { name: button }); resolve('done') } })
    }
    if (!action && name === 'die' && this.pose) { // no clip: the wings stall and it falls (dragonPose)
      if (this.oneShot) { fadeOutFrom(this.oneShot.action, FADE); this.oneShot.resolve('interrupted'); this.oneShot = null }
      this.speed = 0; this.dead = true; this.dying = 0; this.fallSpeed = 0; this.recoil = null
      this.emit('death')
      return Promise.resolve('done')
    }
    if (!action) return Promise.resolve('refused')
    if (move.copy) {
      const key = `${name}#${button}`
      if (!this.clips.has(key)) this.clips.set(key, this.mixer.clipAction(action.getClip().clone()))
      action = this.clips.get(key)!
    }
    if (button === 'hit' && this.pose) this.recoil = 0 // a dragon: knocked back over its fly loop (dragonPose RECOIL)
    const prev = this.oneShot
    if (prev && !this.dead && prev.name === name && prev.action.loop === THREE.LoopRepeat) {
      // another move on the same looping clip (a hit during the breath): the wingbeat carries on unbroken, the old move
      // ends (the breath stops and its lunge eases out)
      prev.resolve('interrupted')
      this.emit('actionStart', { name: button })
      this.runs++
      return new Promise((resolve) => { this.oneShot = { name, button, elapsed: 0, left: (move.times ?? 1) - 1, move, action: prev.action, resolve, loops: loop } })
    }
    // an attack over the loop that's playing (a dragon breathing while it flies): its own copy of the clip,
    // picked up at the same point in the wingbeat, so the loop isn't faded out from under itself
    const sameAsLoop = action === this.loop
    const loopTime = action.time
    if (sameAsLoop) {
      const key = name + '#once'
      if (!this.clips.has(key)) this.clips.set(key, this.mixer.clipAction(action.getClip().clone()))
      action = this.clips.get(key)!
    }
    // the same one-shot again while its last run still shows (a second chop straight after the first): a copy plays it, so
    // the old run fades out as the new one fades in. Restarting the one action took its weight away in one frame and the
    // rest pose showed through (the axe level and low, 0.07 s into the second chop; art-director 2026-12-20)
    const showing = (a: THREE.AnimationAction) => (a.isScheduled() ? weightNow(a) : 0) // one that never ran reads weight 1
    if (!sameAsLoop && !loop && name !== 'die' && action !== this.held) {
      const own = action
      for (let k = 1; k <= 3 && showing(action) > 0.001; k++) { // 3 copies: a press every 0.05 s
        const key = `${name}#again${k}`
        if (!this.clips.has(key)) this.clips.set(key, this.mixer.clipAction(own.getClip().clone()))
        const copy = this.clips.get(key)!
        if (showing(copy) < showing(action)) action = copy
      }
    }
    this.refade(action, blend)
    if (this.oneShot) {
      // a cut (blendIn given: the let-go crouch into the drink) holds the clip it leaves where it is as it fades,
      // or it carries on (the release rose 35 cm under the kneel)
      if (blendIn !== undefined) this.oneShot.action.paused = true
      fadeOutFrom(this.oneShot.action, blendIn ?? FADE); this.oneShot.resolve('interrupted')
    }
    const fromSelf = !!this.held && this.held === action // the same clip again (a feed loop's next pass): no fade from nothing
    if (this.held) { if (this.held !== action) fadeOutFrom(this.held, blend); this.held = null } // Get up from lying
    // after die (held by clampWhenFinished) the next clip (a rise, an attack) takes over at full weight
    if (this.dead && name !== 'die') { this.dead = false; this.dying = null; fadeOutFrom(this.clips.get('die'), 0.15) }
    if (name === 'die') { this.speed = 0; this.dead = true; this.emit('death'); if (this.flies) { this.dying = 0; this.fallSpeed = 0 } } // falls to the ground
    const repeat = sameAsLoop || loop
    action.reset().setLoop(repeat ? THREE.LoopRepeat : THREE.LoopOnce, repeat ? Infinity : 1)
    if (fromSelf) action.setEffectiveWeight(1).play(); else action.setEffectiveWeight(1).fadeIn(blend).play()
    action.time = sameAsLoop ? loopTime : move.start ?? 0
    action.timeScale = warpRate(move.warp, action.time)
    // every one-shot holds its last frame when it ends (owner 2026-12-11, the Harpy popping upright after its rake): an
    // unclamped LoopOnce action switches itself off on its last frame, so its fade-out did nothing and the loop fading back
    // in shared its weight with the rest pose (a frame of the T-pose, blending away over FADE)
    action.clampWhenFinished = true
    fadeOutFrom(this.loop, blend)
    this.loop = null
    this.emit('actionStart', { name: button })
    this.runs++
    return new Promise((resolve) => { this.oneShot = { name, button, elapsed: 0, left: (move.times ?? 1) - 1, move, action, resolve, loops: loop && !sameAsLoop, hold } })
  }

  /** A held loop wrapped round: its first round ends the request ('done'); it plays on. */
  private looped(action: THREE.AnimationAction) {
    const s = this.oneShot
    if (s?.loops && s.action === action) s.resolve('done')
  }

  private finished(action: THREE.AnimationAction) {
    if (this.layerOn && this.layerDone && action === this.clips.get((this.moves[this.layerOn] ?? { clip: this.layerOn }).clip)) { this.layerDone(); return }
    const s = this.oneShot
    if (!s || s.action !== action) return
    if (s.left > 0) { // again, straight away (a volley never lowers the bow)
      s.left--
      action.reset().play()
      action.time = s.move.start ?? 0
      return
    }
    this.oneShot = null
    this.props?.finish(s.button, this.runs, action.getClip().duration)
    this.emit('actionEnd', { name: s.button })
    s.resolve('done')
    if (holdsPose(s.name) || (s.hold && s.name !== 'die')) { this.held = action; return } // clamped on its last frame: no idle, no pop upright
    if (s.name !== 'die') {
      const t = action.time
      fadeOutFrom(action, FADE)
      this.move({ speed: this.speed })
      if (this.loop?.getClip().name === s.name) this.loop.time = t % this.loop.getClip().duration // same wingbeat
    }
  }

  /** The archer's pose layer (aim, follow-through), and her facing for it (scratch, no allocation per frame). */
  private archerPose: ArcherPose | null = null
  private facing = new THREE.Vector3()

  /** Seconds of animation deferred by `update(dt, 'defer')`, played on the actor's next animated frame. */
  private animDebt = 0

  /** Per frame. `anim` (crowd LOD, OW17 fix): 'full' runs the mixer and props; 'defer' moves the body only and keeps the
   *  frame's dt for the next animated frame (half the crowd animates each frame, with 2x dt); 'time' (off screen)
   *  advances clip time without evaluating any track or prop, so clips end and loops stay in phase. */
  update(dt: number, anim: AnimMode = 'full') {
    // a flyer keeps flying while it attacks; a walker stops for a one-shot, easing to 0 over its blendIn as the walk fades out
    const shot = this.flies ? null : this.oneShot, ease = shot?.move.blendIn
    const speed = !shot ? this.speed : ease && shot.elapsed < ease ? this.speed * (1 - shot.elapsed / ease) : 0
    if (speed > 0 && !this.dead) {
      this.position.x += Math.sin(this.heading) * speed * dt
      this.position.z += Math.cos(this.heading) * speed * dt
    }
    // take off / land
    if (this.dying !== null) { this.dying += dt; [this.altitude, this.fallSpeed] = fallStep(this.altitude, this.fallSpeed, dt) }
    else this.altitude = THREE.MathUtils.damp(this.altitude, this.flying ? ALTITUDE * (this.size / 3) : 0, 1.5, dt)
    this.object.position.copy(this.position)
    this.object.position.y += this.altitude
    // turn smoothly toward the heading (the models face +z)
    // a directional gait (run_back, walk_left ...) moves the body along the heading while it faces heading - offset
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.heading - (this.fast ? DIRECTIONAL_GAITS[this.fast] ?? 0 : 0))
    this.object.quaternion.slerp(q, Math.min(1, dt * 8))
    if (anim === 'defer') { this.animDebt += dt; return }
    dt += this.animDebt
    this.animDebt = 0
    if (anim === 'time') { this.advanceClips(dt); return }
    if (this.oneShot?.move.warp) this.oneShot.action.timeScale = warpRate(this.oneShot.move.warp, this.oneShot.action.time)
    if (this.recoil !== null && (this.recoil += dt) >= RECOIL.length) this.recoil = null
    const pose = this.pose ? dragonPose(this.lunge = lungeStep(this.lunge, this.oneShot?.button === 'breath', dt), this.dying, this.recoil) : null
    if (this.wingsUp && pose) this.wingsUp.setEffectiveWeight(9 * pose.wingsUp) // its share: 9 / (1 + 9) = 0.9 at full
    this.mixer.timeScale = (pose ? pose.wingRate : 1) * this.rate
    this.mixer.update(dt)
    if (pose && this.pose) this.applyPose(pose)
    const os = this.oneShot
    if (os) os.elapsed += dt
    if (os?.move.length !== undefined && os.elapsed >= os.move.length) this.finished(os.action)
    if (this.breath) {
      this.object.updateMatrixWorld(true)
      this.breath.update(dt, this.oneShot?.button === 'breath')
    }
    if (this.props) {
      const lg = this.props.longGun
      if (lg && this.longGunTemplate && lg.template !== this.longGunTemplate && this.object.parent) lg.setGun(this.longGunTemplate) // once in a scene
      this.object.updateMatrixWorld(true)
      const s = this.oneShot
      this.archerPose?.apply(dt, s ? { name: s.name, time: s.action.time } : null, this.facing.set(0, 0, 1).applyQuaternion(this.object.quaternion))
      this.props.update(dt, s ? { name: s.name, button: s.button, time: s.action.time, duration: s.action.getClip().duration, run: this.runs } : null, this.dead)
    }
  }

  /** Where an archer's arrows land or lie (ground), or null (no arrows, or not an archer). */
  shotSpot(out: THREE.Vector3): THREE.Vector3 | null { return this.props?.shotSpot(out) ?? null }
  /** Arrows loosed so far (a new one = a shot just left the bow). */
  get shotsLoosed(): number { return this.props?.loosedCount ?? 0 }

  /** Off screen: clip time moves on with no track evaluated (the cost of `mixer.update`); a one-shot that runs out ends
   *  as it would have (volleys repeat, the promise resolves), and cross-fades stay on schedule (mixer.time). */
  private advanceClips(dt: number) {
    const k = this.mixer.timeScale = this.rate
    this.mixer.time += dt * k
    const loop = this.loop
    if (loop) { const d = loop.getClip().duration; if (d > 0) loop.time = (loop.time + dt * k * loop.timeScale) % d }
    const os = this.oneShot
    if (!os) return
    os.elapsed += dt
    const a = os.action, d = a.getClip().duration
    if (a.loop === THREE.LoopOnce) {
      a.time = Math.min(d, a.time + dt * k * a.timeScale)
      if (a.time >= d - 1e-6) this.finished(a) // float sums of dt land a hair short
    } else if (d > 0) {
      const t = a.time + dt * k * a.timeScale
      a.time = t % d
      if (t >= d) this.looped(a)
    }
    if (this.oneShot === os && os.move.length !== undefined && os.elapsed >= os.move.length) this.finished(os.action)
  }

  /** Levels / rolls the body about its chest and stretches the neck, over whatever the clip did this frame. */
  private applyPose(pose: Pose) {
    const { body, q, p, pivot, neck } = this.pose!
    const r = new THREE.Quaternion().setFromEuler(new THREE.Euler(pose.pitch, 0, pose.roll, 'ZXY'))
    body.quaternion.copy(q).premultiply(r)
    const c = new THREE.Vector3(0, pivot, 0)
    body.position.copy(p).sub(c).applyQuaternion(r).add(c)
    // a hit's drop moves the body, not the actor: the camera keeps the hover height, so it sinks against the horizon
    if (pose.drop) body.position.y -= Math.min(pose.drop * (this.size / 3), this.altitude) // never through the ground
    for (const [j, rest] of neck) j.position.copy(rest).multiplyScalar(1 + pose.stretch)
    if (!neck.length || (pose.straight <= 0 && pose.neckUp <= 0 && pose.toss <= 0)) return
    // the neck straightens out along the line of fire, bone by bone from its base (each bone points along its local +y):
    // forward and down toward what it breathes on
    this.object.updateMatrixWorld(true)
    const facing = new THREE.Vector3(0, 0, 1).applyQuaternion(this.object.quaternion).setY(0).normalize()
    const want = facing.multiplyScalar(Math.cos(LUNGE.aimDown)).add(new THREE.Vector3(0, -Math.sin(LUNGE.aimDown), 0)).normalize()
    const wq = new THREE.Quaternion(), pq = new THREE.Quaternion(), dir = new THREE.Vector3(), turn = new THREE.Quaternion()
    // a hit bends it back and up instead: each bone turns its share of neckUp about the sideways axis (nose toward the sky)
    const back = new THREE.Quaternion().setFromAxisAngle(facing.clone().cross(new THREE.Vector3(0, 1, 0)).normalize(), pose.neckUp / neck.length)
      .premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), pose.toss / neck.length)) // and tossed aside
    for (const [j] of neck) {
      j.updateWorldMatrix(true, false)
      j.getWorldQuaternion(wq)
      if (pose.straight > 0) {
        dir.set(0, 1, 0).applyQuaternion(wq)
        turn.setFromUnitVectors(dir, want)
        turn.slerp(new THREE.Quaternion(), 1 - pose.straight)
        wq.premultiply(turn)
      }
      if (pose.neckUp > 0 || pose.toss > 0) wq.premultiply(back)
      j.parent!.getWorldQuaternion(pq)
      j.quaternion.copy(pq.invert().multiply(wq))
    }
  }

  dispose() {
    this.mixer.stopAllAction()
    this.props?.dispose()
    this.breath?.dispose()
    this.tinted.forEach((m) => m.dispose())
    this.dyed.forEach((m) => m.dispose())
    this.object.removeFromParent()
  }
}


/** The reach of a clip set, measured once per set: the same array contents give the same object (17e-c). */
export function cachedReach(animations: THREE.AnimationClip[], measure: () => Reach): Reach {
  const known = animations[0] && reachCache.get(animations[0])
  if (known && sameClips(known.clips, animations)) return known.reach
  const reach = measure()
  if (animations[0]) reachCache.set(animations[0], { clips: animations.slice(), reach })
  return reach
}

/** The hips' horizontal offset (world, y = 0) from `spot`, written into `out`. */
export function hipsDrift(hips: THREE.Object3D, spot: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
  return hips.getWorldPosition(out).sub(spot).setY(0)
}

const REACH_RING = 0.25 // metres: the height slices of the reach's lathe profile
const REACH_VERTS = 1500 // vertices sampled per mesh and pose: neighbours are cm apart (same reach as every vertex)

/** One mesh's vertices ready for measureReach: bind-space positions and four bone influences each, read once. */
type ReachMesh = { mesh: THREE.Mesh; pos: Float32Array; bones: Uint16Array | null; weights: Float32Array | null }

function reachMesh(mesh: THREE.Mesh): ReachMesh {
  const a = mesh.geometry.attributes, n = a.position.count, pos = new Float32Array(n * 3), v = new THREE.Vector3()
  const skinned = (mesh as THREE.SkinnedMesh).isSkinnedMesh && a.skinIndex && a.skinWeight ? (mesh as THREE.SkinnedMesh) : null
  const bones = skinned ? new Uint16Array(n * 4) : null, weights = skinned ? new Float32Array(n * 4) : null
  for (let k = 0; k < n; k++) {
    v.fromBufferAttribute(a.position as THREE.BufferAttribute, k)
    if (skinned) v.applyMatrix4(skinned.bindMatrix)
    pos[k * 3] = v.x; pos[k * 3 + 1] = v.y; pos[k * 3 + 2] = v.z
    if (bones && weights) for (let j = 0; j < 4; j++) {
      bones[k * 4 + j] = a.skinIndex.getComponent(k, j)
      weights[k * 4 + j] = a.skinWeight.getComponent(k, j)
    }
  }
  return { mesh, pos, bones, weights }
}

/**
 * Plays every clip on the unplaced body at 9 poses and returns the hips-centred lathe shape its vertices fill (see
 * CharacterActor.measureReach). Skins the vertices itself from the bone matrices (the same sum as three's
 * SkinnedMesh.applyBoneTransform, without its four matrix products per vertex). Exported for the tests (17e-a).
 */
export function measureReach(mixer: THREE.AnimationMixer, body: THREE.Object3D, animations: THREE.AnimationClip[],
  hips: THREE.Object3D): Reach {
  const h = new THREE.Vector3(), W = new THREE.Matrix4(), meshes: ReachMesh[] = []
  body.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.geometry.attributes.position) meshes.push(reachMesh(m)) })
  let r2 = 0, low = Infinity, high = -Infinity
  const rings = new Map<number, number>() // height slice -> farthest squared distance from the hips
  for (const clip of animations) {
    const action = mixer.clipAction(clip)
    action.reset().setEffectiveWeight(1).play()
    for (let i = 0; i <= 8; i++) {
      mixer.setTime((clip.duration * i) / 8)
      body.updateMatrixWorld(true)
      hips.getWorldPosition(h)
      for (const { mesh, pos, bones, weights } of meshes) {
        const sk = bones ? (mesh as THREE.SkinnedMesh) : null
        if (sk) { sk.skeleton.update(); W.multiplyMatrices(sk.matrixWorld, sk.bindMatrixInverse) } else W.copy(mesh.matrixWorld)
        const bm = sk ? sk.skeleton.boneMatrices : null, w = W.elements
        for (let k = 0, n = pos.length / 3, step = Math.max(1, Math.round(n / REACH_VERTS)); k < n; k += step) {
          let x = pos[k * 3], y = pos[k * 3 + 1], z = pos[k * 3 + 2]
          if (bm && bones && weights) {
            let sx = 0, sy = 0, sz = 0
            for (let j = k * 4; j < k * 4 + 4; j++) {
              const f = weights[j]
              if (f === 0) continue
              const b = bones[j] * 16
              sx += f * (bm[b] * x + bm[b + 4] * y + bm[b + 8] * z + bm[b + 12])
              sy += f * (bm[b + 1] * x + bm[b + 5] * y + bm[b + 9] * z + bm[b + 13])
              sz += f * (bm[b + 2] * x + bm[b + 6] * y + bm[b + 10] * z + bm[b + 14])
            }
            x = sx; y = sy; z = sz
          }
          const wx = w[0] * x + w[4] * y + w[8] * z + w[12], wy = w[1] * x + w[5] * y + w[9] * z + w[13]
          const wz = w[2] * x + w[6] * y + w[10] * z + w[14]
          const dx = wx - h.x, dz = wz - h.z, d2 = dx * dx + dz * dz, ring = Math.floor(wy / REACH_RING)
          if (d2 > r2) r2 = d2
          if (d2 > (rings.get(ring) ?? -1)) rings.set(ring, d2)
          if (wy < low) low = wy
          if (wy > high) high = wy
        }
      }
    }
    action.stop()
  }
  mixer.setTime(0)
  if (!(low <= high)) return { radius: 0, low: 0, high: 0, rings: [] }
  const out: Reach['rings'] = []
  for (let i = Math.floor(low / REACH_RING); i <= Math.floor(high / REACH_RING); i++) {
    const d2 = rings.get(i)
    if (d2 !== undefined) out.push({ y0: Math.max(low, i * REACH_RING), y1: Math.min(high, (i + 1) * REACH_RING), r: Math.sqrt(d2) })
  }
  return { radius: Math.sqrt(r2), low, high, rings: out }
}
