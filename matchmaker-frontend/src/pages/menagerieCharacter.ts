// A Mixamo character (private art, docs/art/README.md) as a Menagerie actor: one GLB per character with its own
// clips (idle, walk, run, hit, die and its signature moves). Walk/run loop in place while the scene moves the
// character around its circle; every other clip plays once, then the character goes back to what it was doing
// (die holds its last frame until the character is told to move again).
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js'
import { PropRig, type PropKind } from './menagerieProps'
import { clipSpeed, slip, type FootSample } from './menagerieGait'

export const HEIGHT = 1.8 // metres: every character is scaled to this
const SPEED: Record<string, number> = { walk: 1.3, run: 3.6 }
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
  private oneShot: { name: string; action: THREE.AnimationAction; resolve: (r: string) => void } | null = null
  private heading = 0
  private speed = 0
  private dead = false
  private listeners = new Map<string, Set<Listener>>()
  private props: PropRig | null = null

  private constructor(model: THREE.Group, animations: THREE.AnimationClip[], at: THREE.Vector3, prop?: { kind: PropKind; hand?: string }) {
    const body = SkeletonUtils.clone(model) as THREE.Group
    let vertices = 0
    const seen = new Set<ArrayLike<number>>() // meshes can share one vertex buffer: count each buffer once
    const bones = new Set<THREE.Bone>()
    body.traverse((o) => {
      const m = o as THREE.SkinnedMesh
      if (m.isMesh) {
        m.castShadow = true
        m.receiveShadow = true
        m.frustumCulled = false
        const pos = m.geometry.attributes.position
        if (!seen.has(pos.array)) { seen.add(pos.array); vertices += pos.count }
        if (m.isSkinnedMesh) m.skeleton.bones.forEach((b) => bones.add(b))
      }
    })
    // stand it on the ground at HEIGHT tall
    const box = new THREE.Box3().setFromObject(body)
    const h = box.max.y - box.min.y || 1
    body.scale.multiplyScalar(HEIGHT / h)
    body.position.y = -box.min.y * (HEIGHT / h)
    this.object.add(body)
    this.size = HEIGHT
    this.stats = { vertices, bones: bones.size }
    this.mixer = new THREE.AnimationMixer(body)
    for (const clip of animations) this.clips.set(clip.name, this.mixer.clipAction(clip))
    const names = [...this.clips.keys()]
    this.gaits = ['walk', 'run'].filter((g) => names.includes(g))
    this.actions = names.filter((n) => !['walk', 'run', 'idle'].includes(n))
    // walk/run at the speed the clip's planted feet travel, so they never slide
    for (const g of this.gaits) {
      const m = this.measureGait(body, animations.find((c) => c.name === g)!)
      if (m.speed > 0.2) this.gears[g] = m.speed
      this.slip[g] = Math.round(100 * Math.max(slip(m.left, this.gears[g], HEIGHT * 0.02), slip(m.right, this.gears[g], HEIGHT * 0.02)))
    }
    this.mixer.addEventListener('finished', (e) => this.finished(e.action as THREE.AnimationAction))
    this.position.copy(at)
    this.object.position.copy(at)
    this.setLoop('idle')
    if (prop) {
      const bone = (n: string) => body.getObjectByName('mixamorig' + n) ?? null
      this.props = new PropRig(prop.kind, bone, () => this.object.parent, prop.hand)
      // calibrate in the idle pose, once its fade-in is complete (at t=0 the hands are still in the T-pose)
      this.mixer.update(FADE + 0.05)
      this.object.updateMatrixWorld(true)
      this.props.calibrate(new THREE.Vector3(0, 0, 1))
    }
  }

  /** Plays the clip in place on the (still unplaced) body and reads both feet on the ground. */
  private measureGait(body: THREE.Object3D, clip: THREE.AnimationClip): { speed: number; left: FootSample[]; right: FootSample[] } {
    const foot = (side: string) => body.getObjectByName(`mixamorig${side}ToeBase`) ?? body.getObjectByName(`mixamorig${side}Foot`)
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

  static async load(url: string, at: THREE.Vector3, prop?: { kind: PropKind; hand?: string }): Promise<CharacterActor> {
    const g = await loadGlb(url)
    return new CharacterActor(g.scene, g.animations, at, prop)
  }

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
  move({ speed, heading }: { speed: number; heading?: number }) {
    if (heading !== undefined) this.heading = heading
    this.speed = speed
    if (this.dead) { this.dead = false; this.clips.get('die')?.fadeOut(FADE) }
    if (!this.oneShot) this.setLoop(speed <= 0 ? 'idle' : speed > (this.gears.walk + (this.gears.run ?? Infinity)) / 2 ? 'run' : 'walk')
  }
  stop() { this.move({ speed: 0 }) }

  /** Plays a clip once; resolves 'done' when it ends ('interrupted' if another replaces it). */
  play(name: string): Promise<string> {
    const action = this.clips.get(name)
    if (!action) return Promise.resolve('refused')
    if (this.oneShot) { this.oneShot.action.fadeOut(FADE); this.oneShot.resolve('interrupted') }
    if (name === 'die') { this.speed = 0; this.dead = true; this.emit('death') }
    action.reset().setLoop(THREE.LoopOnce, 1).fadeIn(0.15).play()
    action.clampWhenFinished = name === 'die'
    this.loop?.fadeOut(0.15)
    this.loop = null
    this.emit('actionStart', { name })
    return new Promise((resolve) => { this.oneShot = { name, action, resolve } })
  }

  private finished(action: THREE.AnimationAction) {
    const s = this.oneShot
    if (!s || s.action !== action) return
    this.oneShot = null
    this.emit('actionEnd', { name: s.name })
    s.resolve('done')
    if (s.name !== 'die') { action.fadeOut(FADE); this.move({ speed: this.speed }) }
  }

  update(dt: number) {
    if (this.speed > 0 && !this.dead && !this.oneShot) {
      this.position.x += Math.sin(this.heading) * this.speed * dt
      this.position.z += Math.cos(this.heading) * this.speed * dt
    }
    this.object.position.copy(this.position)
    // turn smoothly toward the heading (the models face +z)
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.heading)
    this.object.quaternion.slerp(q, Math.min(1, dt * 8))
    this.mixer.update(dt)
    if (this.props) {
      this.object.updateMatrixWorld(true)
      const s = this.oneShot
      this.props.update(dt, s ? { name: s.name, time: s.action.time } : null)
    }
  }

  dispose() {
    this.mixer.stopAllAction()
    this.props?.dispose()
    this.object.removeFromParent()
  }
}
