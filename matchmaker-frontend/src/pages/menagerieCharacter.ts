// A Mixamo character (private art, docs/art/README.md) as a Menagerie actor: one GLB per character with its own
// clips (idle, walk, run, hit, die and its signature moves). Walk/run loop in place while the scene moves the
// character around its circle; every other clip plays once, then the character goes back to what it was doing
// (die holds its last frame until the character is told to move again).
import { airborneClips } from './airborne'
import * as THREE from 'three'
import { NECK_BONE, LUNGE, dragonPose, fallStep, lungeStep, neckOrder, type Pose } from './dragonPose'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js'
import { BreathRig, type Breath } from './menagerieBreath'
import { PropRig, type PropKind, type Spells } from './menagerieProps'
import { LongGun, loadGun, type GunTemplate } from './longGuns'
import { clipSpeed, slip, type FootSample } from './menagerieGait'
import { centaurClips, isCentaurRig } from './centaurClips'
import { floatsUpright, wraithFloat } from './wraithFloat'
import { hasWings, vampireWings } from './vampireWings'

export const HEIGHT = 1.8 // metres: every character is scaled to this
const SPEED: Record<string, number> = { walk: 1.3, run: 3.6, fly: 7 }
const FADE = 0.25

const cache = new Map<string, Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[] }>>()
function loadGlb(url: string) {
  let p = cache.get(url)
  if (!p) {
    p = new GLTFLoader().loadAsync(url).then((g) => ({ scene: g.scene, animations: g.animations }))
    p.catch(() => cache.delete(url))
    cache.set(url, p)
  }
  return p
}

type Listener = (e: { name?: string }) => void

/** Measurements of a clip, shared by every actor using it (a crowd of 100 measures each clip once). */
const gaitCache = new WeakMap<THREE.AnimationClip, { speed: number; left: FootSample[]; right: FootSample[] }>()
const releaseCache = new WeakMap<THREE.AnimationClip, number>()

export type CharacterOptions = {
  /** Crowd mode (many on screen): no lights on props, no per-actor shadow casting. */
  crowd?: boolean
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
}

/** What a character holds: `longgun` carries `gun` (a GUNS id, swappable) and `drop` (s into `die` the gun falls). */
export type PropSpec = { kind: PropKind; hand?: string; spells?: Spells; shots?: Record<string, number[]>; gun?: string; drop?: number }

/** Multiplies each mesh's material colour by `tint` on clones, so the cached GLB (and every other actor) keeps its own.
 *  Returns the clones (the actor disposes them). */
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
const reachCache = new WeakMap<THREE.AnimationClip, THREE.Box3>()
const DRIFT = new THREE.Vector3() // scratch for drift(): no allocation per frame

/**
 * A button that plays a clip differently: from `start`, `times` in a row, and time-warped (`warp`: [until clip
 * time, playback rate] segments). The archer's 1-second shot is the 5-second 'Shooting Arrow' clip, fast through
 * the draw and the long hold at full draw (owner: about one arrow a second).
 */
export type Move = { clip: string; times?: number; start?: number; warp?: [number, number][]; length?: number }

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
  private oneShot: { name: string; button: string; left: number; elapsed: number; move: Move; action: THREE.AnimationAction; resolve: (r: string) => void } | null = null
  private moves: Record<string, Move> = {}
  private heading = 0
  private speed = 0
  private dead = false
  private listeners = new Map<string, Set<Listener>>()
  private props: PropRig | null = null
  private breath: BreathRig | null = null
  private flying = false
  private readonly flies: boolean
  private altitude = 0
  /** A dragon's body-language overlay (dragonPose.ts): the model, its rest pose and the neck joints it stretches. */
  private pose: { body: THREE.Object3D; q: THREE.Quaternion; p: THREE.Vector3; pivot: number; neck: [THREE.Object3D, THREE.Vector3][] } | null = null
  private lunge = 0
  private dying: number | null = null
  private fallSpeed = 0
  private longGunTemplate: GunTemplate | null = null
  /** The Hips bone, for drift(): the camera follows a clip that carries the body away (17e framing). */
  private hips: THREE.Object3D | null = null
  /** Winged characters: the box every clip's poses fill, hips-centred, in the actor's frame (camera fit, 17e). */
  readonly reach: THREE.Box3 | null = null

  private runs = 0
  /** Materials cloned for a tint (tintMaterials): this actor's own, disposed with it. */
  private tinted: THREE.Material[] = []
  private constructor(model: THREE.Group, animations: THREE.AnimationClip[], at: THREE.Vector3, prop?: PropSpec, moves: Record<string, Move> = {},
    opts: CharacterOptions = {}, gun?: GunTemplate) {
    const body = SkeletonUtils.clone(model) as THREE.Group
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
    // stand it on the ground at HEIGHT tall
    body.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(body, true) // precise: the skinned shape, not the raw buffers
    const h = box.max.y - box.min.y || 1
    const H = opts.height ?? HEIGHT
    body.scale.multiplyScalar(H / h)
    body.position.y = -box.min.y * (H / h)
    // the wraith hovers upright: its clips are rebuilt once per clip (cached) for the Menagerie and the Crowd alike
    if (opts.floats) animations = wraithFloat(body, animations)
    // the vampire's wings: rotation tracks per clip, built once at load (cached) and shared by every clone
    if (hasWings(body)) animations = vampireWings(body, animations)
    this.object.add(body)
    this.size = H
    this.stats = { vertices, bones: bones.size }
    this.mixer = new THREE.AnimationMixer(body)
    // fliers never land except to die (owner 2026-12-10, the Harpy): ground clips take the hover's hips and legs
    if (opts.flies) animations = airborneClips(animations)
    for (const clip of animations) this.clips.set(clip.name, this.mixer.clipAction(clip))
    const names = [...this.clips.keys()]
    this.flies = !!opts.flies && names.includes('fly')
    this.flying = this.flies
    this.gaits = this.flies ? ['fly'] : ['walk', 'run', 'fly'].filter((g) => names.includes(g))
    this.moves = moves
    this.actions = [...new Set([...names.filter((n) => !['walk', 'run', 'idle', 'fly', ...(this.flies ? ['sit'] : [])].includes(n)), ...Object.keys(moves),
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
    }
    body.traverse((o) => { if (!this.hips && /Hips(_\d+)?$/.test(o.name)) this.hips = o })
    if (hasWings(body) && this.hips) this.reach = this.measureReach(body, animations, this.hips)
    this.mixer.addEventListener('finished', (e) => this.finished(e.action as THREE.AnimationAction))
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
   * The box all clips fill (8 poses per clip, precise skinned bounds), each pose shifted so its hips sit over the
   * origin: the camera follows the hips (drift), so only the pose's own extent matters, wings flared included.
   * Load time only, cached per clip set (the wing layer shares its clips between clones).
   */
  private measureReach(body: THREE.Object3D, animations: THREE.AnimationClip[], hips: THREE.Object3D): THREE.Box3 {
    const known = animations[0] && reachCache.get(animations[0])
    if (known) return known
    const all = new THREE.Box3(), box = new THREE.Box3(), h = new THREE.Vector3()
    for (const clip of animations) {
      const action = this.mixer.clipAction(clip)
      action.reset().setEffectiveWeight(1).play()
      for (let i = 0; i <= 8; i++) {
        this.mixer.setTime((clip.duration * i) / 8)
        body.updateMatrixWorld(true)
        box.setFromObject(body, true)
        hips.getWorldPosition(h)
        box.translate(h.set(-h.x, 0, -h.z))
        all.union(box)
      }
      action.stop()
    }
    this.mixer.setTime(0)
    if (animations[0]) reachCache.set(animations[0], all)
    return all
  }

  /** The hips' horizontal offset from the character's spot (metres, world): what a clip's root motion carried away. */
  drift(out = DRIFT): THREE.Vector3 {
    out.set(0, 0, 0)
    if (!this.hips) return out
    this.hips.getWorldPosition(out).sub(this.object.position)
    return out.setY(0)
  }

  /** Plays the clip in place on the (still unplaced) body and reads both feet on the ground. */
  private measureGait(body: THREE.Object3D, clip: THREE.AnimationClip): { speed: number; left: FootSample[]; right: FootSample[] } {
    // Mixamo: LeftToeBase / LeftFoot; the dragon (Rigify): DEF-toe.L_nnn / DEF-foot.L_nnn (dots dropped by the loader)
    const find = (re: RegExp) => { let hit: THREE.Object3D | undefined; body.traverse((o) => { if (!hit && re.test(o.name)) hit = o }); return hit }
    const foot = (side: string) => { const s = side[0]; return find(new RegExp(`^mixamorig${side}ToeBase$`)) ?? find(new RegExp(`^mixamorig${side}Foot$`)) ??
      find(new RegExp(`^CATRig${s}LegDigit12_`)) ?? // the centaur's hind hooves
      find(new RegExp(`^DEF-toe\\.?${s}_`)) ?? find(new RegExp(`^DEF-foot\\.?${s}_`)) }
    const l = foot('Left'), r = foot('Right')
    if (!l || !r) return { speed: 0, left: [], right: [] }
    const action = this.mixer.clipAction(clip)
    action.reset().setEffectiveWeight(1).play()
    const L: FootSample[] = [], R: FootSample[] = [], p = new THREE.Vector3(), N = 90
    for (let i = 0; i <= N; i++) {
      const t = (clip.duration * i) / N
      this.mixer.setTime(t)
      body.updateMatrixWorld(true)
      l.getWorldPosition(p); L.push({ t, y: p.y, z: p.z })
      r.getWorldPosition(p); R.push({ t, y: p.y, z: p.z })
    }
    action.stop()
    this.mixer.setTime(0)
    return { speed: clipSpeed(L, R, HEIGHT * 0.02), left: L, right: R }
  }

  static async load(url: string, at: THREE.Vector3, prop?: PropSpec,
    moves?: Record<string, Move>, opts?: CharacterOptions): Promise<CharacterActor> {
    const g = await loadGlb(url)
    // a long gun at the character's detail: the game LOD holds the game gun
    const gun = prop?.kind === 'longgun' ? await loadGun(prop.gun ?? 'rod10', url.includes('/characters/game/') ? 'game' : 'hero') : undefined
    return new CharacterActor(g.scene, g.animations, at, prop, moves, { ...opts, floats: opts?.floats ?? floatsUpright(url) }, gun)
  }

  /** Builds an actor from a model already loaded (tests; callers that load their own files). */
  static fromModel(model: THREE.Group, animations: THREE.AnimationClip[], at: THREE.Vector3, prop?: PropSpec, moves?: Record<string, Move>,
    opts?: CharacterOptions, gun?: GunTemplate): CharacterActor {
    return new CharacterActor(model, animations, at, prop, moves, opts, gun)
  }

  /** Kind `longgun`: hands the character another gun (attached within the frame, P1). */
  setGun(gun: GunTemplate) {
    this.longGunTemplate = gun
    if (this.object.parent) this.props?.longGun?.setGun(gun)
  }
  get longGun() { return this.props?.longGun ?? null }

  on(type: string, fn: Listener) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set())
    this.listeners.get(type)!.add(fn)
  }
  private emit(type: string, e: { name?: string } = {}) { this.listeners.get(type)?.forEach((f) => f(e)) }

  private setLoop(name: string) {
    const next = this.clips.get(name) ?? this.clips.get('idle')
    if (!next || next === this.loop) return
    next.reset().setLoop(THREE.LoopRepeat, Infinity).fadeIn(FADE).play()
    this.loop?.fadeOut(FADE)
    this.loop = next
  }

  /** Locomotion: speed in m/s along heading (0 faces +z); picks walk or run. */
  move({ speed, heading, gait }: { speed: number; heading?: number; gait?: string }) {
    if (heading !== undefined) this.heading = heading
    this.speed = speed
    if (this.flies) this.flying = true // hovers when still
    else {
      if (gait !== undefined) this.flying = gait === 'fly' && this.gaits.includes('fly')
      if (speed <= 0) this.flying = false
    }
    if (this.dead) { this.dead = false; this.dying = null; this.clips.get('die')?.fadeOut(FADE) }
    if (!this.oneShot) this.setLoop(this.flying ? 'fly' : speed <= 0 ? 'idle' : speed > (this.gears.walk + (this.gears.run ?? Infinity)) / 2 ? 'run' : 'walk')
  }
  stop() { this.move({ speed: 0 }) }

  /** Plays a clip once; resolves 'done' when it ends ('interrupted' if another replaces it). */
  play(button: string): Promise<string> {
    const move: Move = this.moves[button] ?? { clip: button }
    const name = move.clip
    let action = this.clips.get(name)
    if (!action && name === 'die' && this.pose) { // no clip: the wings stall and it falls (dragonPose)
      if (this.oneShot) { this.oneShot.action.fadeOut(FADE); this.oneShot.resolve('interrupted'); this.oneShot = null }
      this.speed = 0; this.dead = true; this.dying = 0; this.fallSpeed = 0
      this.emit('death')
      return Promise.resolve('done')
    }
    if (!action) return Promise.resolve('refused')
    // an attack over the loop that's playing (a dragon breathing while it flies): its own copy of the clip,
    // picked up at the same point in the wingbeat, so the loop isn't faded out from under itself
    const sameAsLoop = action === this.loop
    const loopTime = action.time
    if (sameAsLoop) {
      const key = name + '#once'
      if (!this.clips.has(key)) this.clips.set(key, this.mixer.clipAction(action.getClip().clone()))
      action = this.clips.get(key)!
    }
    if (this.oneShot) { this.oneShot.action.fadeOut(FADE); this.oneShot.resolve('interrupted') }
    if (name === 'die') { this.speed = 0; this.dead = true; this.emit('death'); if (this.flies) { this.dying = 0; this.fallSpeed = 0 } } // falls to the ground
    action.reset().setLoop(sameAsLoop ? THREE.LoopRepeat : THREE.LoopOnce, sameAsLoop ? Infinity : 1).fadeIn(0.15).play()
    action.time = sameAsLoop ? loopTime : move.start ?? 0
    action.timeScale = warpRate(move.warp, action.time)
    action.clampWhenFinished = name === 'die'
    this.loop?.fadeOut(0.15)
    this.loop = null
    this.emit('actionStart', { name: button })
    this.runs++
    return new Promise((resolve) => { this.oneShot = { name, button, elapsed: 0, left: (move.times ?? 1) - 1, move, action, resolve } })
  }

  private finished(action: THREE.AnimationAction) {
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
    if (s.name !== 'die') {
      const t = action.time
      action.fadeOut(FADE)
      this.move({ speed: this.speed })
      if (this.loop?.getClip().name === s.name) this.loop.time = t % this.loop.getClip().duration // same wingbeat
    }
  }

  update(dt: number) {
    if (this.speed > 0 && !this.dead && (!this.oneShot || this.flies)) { // a flyer keeps flying while it attacks
      this.position.x += Math.sin(this.heading) * this.speed * dt
      this.position.z += Math.cos(this.heading) * this.speed * dt
    }
    // take off / land
    if (this.dying !== null) { this.dying += dt; [this.altitude, this.fallSpeed] = fallStep(this.altitude, this.fallSpeed, dt) }
    else this.altitude = THREE.MathUtils.damp(this.altitude, this.flying ? ALTITUDE * (this.size / 3) : 0, 1.5, dt)
    this.object.position.copy(this.position)
    this.object.position.y += this.altitude
    // turn smoothly toward the heading (the models face +z)
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.heading)
    this.object.quaternion.slerp(q, Math.min(1, dt * 8))
    if (this.oneShot?.move.warp) this.oneShot.action.timeScale = warpRate(this.oneShot.move.warp, this.oneShot.action.time)
    const pose = this.pose ? dragonPose(this.lunge = lungeStep(this.lunge, this.oneShot?.button === 'breath', dt), this.dying) : null
    this.mixer.timeScale = pose ? pose.wingRate : 1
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
      this.props.update(dt, s ? { name: s.name, button: s.button, time: s.action.time, duration: s.action.getClip().duration, run: this.runs } : null, this.dead)
    }
  }

  /** Levels / rolls the body about its chest and stretches the neck, over whatever the clip did this frame. */
  private applyPose(pose: Pose) {
    const { body, q, p, pivot, neck } = this.pose!
    const r = new THREE.Quaternion().setFromEuler(new THREE.Euler(pose.pitch, 0, pose.roll, 'ZXY'))
    body.quaternion.copy(q).premultiply(r)
    const c = new THREE.Vector3(0, pivot, 0)
    body.position.copy(p).sub(c).applyQuaternion(r).add(c)
    for (const [j, rest] of neck) j.position.copy(rest).multiplyScalar(1 + pose.stretch)
    if (pose.straight <= 0 || !neck.length) return
    // the neck straightens out along the line of fire, bone by bone from its base (each bone points along its local +y):
    // forward and down toward what it breathes on
    this.object.updateMatrixWorld(true)
    const facing = new THREE.Vector3(0, 0, 1).applyQuaternion(this.object.quaternion).setY(0).normalize()
    const want = facing.multiplyScalar(Math.cos(LUNGE.aimDown)).add(new THREE.Vector3(0, -Math.sin(LUNGE.aimDown), 0)).normalize()
    const wq = new THREE.Quaternion(), pq = new THREE.Quaternion(), dir = new THREE.Vector3(), turn = new THREE.Quaternion()
    for (const [j] of neck) {
      j.updateWorldMatrix(true, false)
      j.getWorldQuaternion(wq)
      dir.set(0, 1, 0).applyQuaternion(wq)
      turn.setFromUnitVectors(dir, want)
      turn.slerp(new THREE.Quaternion(), 1 - pose.straight)
      wq.premultiply(turn)
      j.parent!.getWorldQuaternion(pq)
      j.quaternion.copy(pq.invert().multiply(wq))
    }
  }

  dispose() {
    this.mixer.stopAllAction()
    this.props?.dispose()
    this.breath?.dispose()
    this.tinted.forEach((m) => m.dispose())
    this.object.removeFromParent()
  }
}
