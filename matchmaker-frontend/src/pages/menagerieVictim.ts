// The Menagerie's victim body (Of Fire and Fang 6.1, art-director rounds 1-3): a creature's feed / drag / cover buttons
// show the body they act on. The body is `spec.model` in its die end pose, lying in front of the creature with its feet
// away. Feed: the neck under the creature's head, the body paling to the drained look over the clip (fangBodies) with
// the small neck stain on top. Drag / hold (F6 A2/A3): the victim's dragged pose (characters/bodies/, one static mesh,
// origin at the grip) lies on the ground with its grip under the hand anchor, the palms' midpoint, its feet trailing
// back along the hands' path.
// The drag (feedback 2026-12-19 step 3) uses the game's anchor maths (fangDragMath.ts, shared with arcade's fangDrag.ts):
// the grip at the palms, the far end resting on the ground (pitch) with a small lift on each pull, the feet direction
// easing after his facing (DRAG.yawTau), so on a corner the body swings out and falls in behind, never bolted on.
// Cover / drop: the dragged pose until the hands let go (RELEASE_S), then the lying body; the cover's, laid ahead of the
// kneeling creature, sinks fully under the ground over the last 2 s with everything it carries (the stain is a child
// of the body). A body never fed keeps its own colours. Loaded only for
// creatures with a `victim`. It shows only while its own button's clip plays, never inside the creature's legs, and the feed /
// cover body lies still where the clip's contact frame puts it (owner 2026-12-19).
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { drainAt, drainBody, neckStain, sinkAt, type DrainU } from './fangBodies'
import { RELEASE_S, type VictimSpec } from './menagerieLogic'
import { clearShift, heldAt, VictimShow } from './menagerieVictimLogic'
import { DRAG, dragPose, dragQuat, easeAngle, handAnchor as gripAt, handBones, solvePitch, stepLift, yawOfDir, type DragPose, type Hands } from './fangDragMath'

/** What VictimRig.load reads models with (GLTFLoader; a stub in tests). */
export type VictimLoader = { loadAsync(url: string): Promise<{ scene: THREE.Object3D; animations: THREE.AnimationClip[] }> }
const V = () => new THREE.Vector3()
/** How far ahead of the creature the body lies (m): its shins / knees clear the body (feed) and its legs (cover, drop). */
const AHEAD = { feed: 0.12, cover: 0.32, drop: 0.32 }
const STAIN_UP = 0.1 // the stain sits on top of the neck, seen from the side and from above

type Bones = Partial<Record<'hips' | 'spine' | 'spine2' | 'neck' | 'head' | 'la' | 'ra' | 'lh' | 'rh' | 'lul' | 'rul' | 'll' | 'rl' | 'lf' | 'rf', THREE.Object3D>>
const NAMES: [keyof Bones, RegExp][] = [ // Mixamo, or the red deer's rig (WildMesh_3D elk: its neck, head and hind hooves)
  ['hips', /Hips$|^RigPelvis_/], ['spine', /Spine$/], ['spine2', /Spine2$/], ['neck', /Neck$|^RigNeck1_/], ['head', /Head$|^RigHead_/],
  ['la', /LeftArm$/], ['ra', /RightArm$/], ['lh', /LeftHand$/], ['rh', /RightHand$/],
  ['lul', /LeftUpLeg$/], ['rul', /RightUpLeg$/], ['ll', /LeftLeg$/], ['rl', /RightLeg$/], ['lf', /LeftFoot$|^RigLBLegAnkle_/], ['rf', /RightFoot$|^RigRBLegAnkle_/],
]

/** The creature's hand anchor (world, `out`): the midpoint of its two palms, each between the hand joint and the middle
 *  finger's root (the A4 grip). null without hands. */
export function handAnchor(actor: THREE.Object3D, out: THREE.Vector3): THREE.Vector3 | null {
  const f: Record<string, THREE.Object3D> = {}
  actor.traverse((o) => { const m = /(Left|Right)Hand(Middle1)?$/.exec(o.name), k = m ? m[1] + (m[2] ?? '') : ''; if (m && !f[k]) f[k] = o })
  if (!f.Left || !f.Right) return null
  out.set(0, 0, 0)
  const p = new THREE.Vector3()
  for (const k of ['Left', 'Right', 'LeftMiddle1', 'RightMiddle1']) out.add((f[k] ?? f[k.replace('Middle1', '')]).getWorldPosition(p))
  return out.multiplyScalar(0.25)
}

const _q = new THREE.Quaternion(), _p = new THREE.Quaternion(), _a = V(), _b = V(), _c = V()
/** Turns `bone` (world) so its `tip` points `k` of the way from where it points now to `dir`. */
function aim(bone: THREE.Object3D, tip: THREE.Object3D, dir: THREE.Vector3, k = 1) {
  bone.updateWorldMatrix(true, true)
  const from = bone.getWorldPosition(_a), cur = tip.getWorldPosition(_b).sub(from).normalize()
  const want = _c.copy(cur).lerp(dir, k).normalize()
  _q.setFromUnitVectors(cur, want).multiply(bone.getWorldQuaternion(_p))
  const parent = bone.parent!.getWorldQuaternion(new THREE.Quaternion()).invert()
  bone.quaternion.copy(parent.multiply(_q))
  bone.updateWorldMatrix(false, true)
}

/** A feed / cover clip's contact, in the creature's frame (m): where its mouth (feed) or hands (cover) are lowest,
 *  ahead / to the side of its root, and how far ahead its legs reach at any point of the clip. */
export type Contact = { ahead: number; side: number; legs: number }
const SAMPLES = 24

/** The dragged pose's underside: the lower convex hull of its outline seen from the side (local x, y pairs, by x).
 *  Pitched by any angle under 90 degrees its lowest point is one of these, exactly (round 2: binned, it was 5 mm out). */
export function underside(geo: THREE.BufferGeometry): Float32Array {
  const p = geo.getAttribute('position'), pts: [number, number][] = []
  for (let i = 0; i < p.count; i++) pts.push([p.getX(i), p.getY(i)])
  return lowerHull(pts)
}
/** Andrew's monotone chain, the lower half: the points no line from below can pass over. */
export function lowerHull(pts: [number, number][]): Float32Array {
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const h: [number, number][] = []
  for (const q of pts) {
    while (h.length >= 2) {
      const [ax, ay] = h[h.length - 2], [bx, by] = h[h.length - 1]
      if ((bx - ax) * (q[1] - ay) - (by - ay) * (q[0] - ax) <= 0) h.pop(); else break
    }
    h.push(q)
  }
  return Float32Array.from(h.flat())
}
/** How far below the grip (m, negative) the underside reaches pitched by `pitch` about local Z (Euler 'YZX'). */
export function lowest(hull: Float32Array, pitch: number): number {
  const s = Math.sin(pitch), c = Math.cos(pitch)
  let m = Infinity
  for (let i = 0; i < hull.length; i += 2) { const y = hull[i] * s + hull[i + 1] * c; if (y < m) m = y }
  return m === Infinity ? -Infinity : m
}

/** Samples `clip` on the creature off its own mixer (a throwaway mixer, its bones restored after). */
export function contactOf(actor: THREE.Object3D, clip: THREE.AnimationClip, kind: 'feed' | 'cover'): Contact | null {
  let head: THREE.Object3D | undefined, lh: THREE.Object3D | undefined, rh: THREE.Object3D | undefined
  const legs: THREE.Object3D[] = []
  actor.traverse((o) => {
    if (/Head$/.test(o.name)) head = o; else if (/LeftHand$/.test(o.name)) lh = o; else if (/RightHand$/.test(o.name)) rh = o
    else if (/(UpLeg|Leg|Foot|ToeBase|Toe_End)$/.test(o.name)) legs.push(o)
  })
  if (!head || !lh || !rh) return null
  const mx = new THREE.AnimationMixer(actor), act = mx.clipAction(clip)
  act.play()
  actor.updateMatrixWorld(true)
  const root = actor.getWorldPosition(V())
  const fwd = V().set(0, 0, 1).applyQuaternion(actor.getWorldQuaternion(new THREE.Quaternion())).setY(0).normalize()
  const right = V().set(fwd.z, 0, -fwd.x), p = V(), q = V()
  let best: Contact | null = null, low = Infinity, reach = -Infinity
  for (let i = 0; i <= SAMPLES; i++) {
    mx.setTime(clip.duration * i / SAMPLES)
    actor.updateMatrixWorld(true)
    const at = kind === 'feed' ? head.getWorldPosition(p) : lh.getWorldPosition(p).add(rh.getWorldPosition(q)).multiplyScalar(0.5)
    if (at.y < low) { low = at.y; at.sub(root); best = { ahead: at.dot(fwd), side: at.dot(right), legs: 0 } }
    for (const l of legs) reach = Math.max(reach, l.getWorldPosition(q).sub(root).dot(fwd))
  }
  act.stop()
  mx.uncacheRoot(actor) // the bones go back to the pose they had
  actor.updateMatrixWorld(true)
  if (best) best.legs = reach
  return best
}

/** The rise out of a feed (the vampire's graph): it ends a drink, never starts one. */
const RISE = 'feed-rise'

export class VictimRig {
  readonly object = new THREE.Group()
  private body = new THREE.Group()
  private b: Bones = {}
  private rest = new Map<THREE.Object3D, THREE.Quaternion>()
  private stain = neckStain()
  private drain: DrainU
  private yaw0: number // the posed body's feet direction (radians, model space)
  private depth: number // how deep the cover sinks it: its whole height and a little more
  private show: VictimShow
  private legs: THREE.Object3D[] = [] // the creature's leg bones (cached per creature)
  private legsOf: THREE.Object3D | null = null
  private dLegs: number[] = []
  private dBody: number[] = []
  private t = 0
  private len = 1
  private fed = 0
  private s = { a: V(), b: V(), c: V(), n: V(), g: V(), c2: V(), r: V() }
  private base = V() // where a feed / cover body lies

  /** The dragged pose (F6 A2): its origin is the grip, +X toward the feet. */
  private dragBody = new THREE.Group()
  /** The dragged pose's measures (grip height, ground contact, footprint middle along +X): the game's dragPose. */
  private dragMeasure: DragPose | null = null
  /** The dragged pose's middle (local): where its footprint's centre is, turned with it, for the let-go. */
  private dragMid = new THREE.Vector3()
  /** The dragged pose's underside (local x, y pairs: its lower convex hull seen from the side, underside()): however
   *  it is pitched, none of it goes under the ground (step 4 review: lowered with his hands at the let-go, it sank
   *  31 cm). */
  private hull = new Float32Array(0)
  /** The drag as the game draws it: the feet yaw (eased after his facing), the pitch, the pulls' phase, and whether he
   *  walks (hide-drag: full pulls) or holds (a third). Kept from Drag body through Drag hold and the let-go. */
  private follow = { yaw: NaN, pitch: 0, phase: 0, moving: false }
  private held = false
  /** Where the dragged pose lay when last held (its footprint's centre on the ground, and its feet direction): the
   *  lying body takes its place there when the hands let go (G6: the swap moves the body at most 10 cm). */
  private letGo = { x: 0, z: 0, dx: 0, dz: 1 }
  private hasLetGo = false
  /** The creature's bones this rig reads each frame (found once per creature: no traverse per frame). */
  private bonesOf: THREE.Object3D | null = null
  private head: THREE.Object3D | null = null
  private lh: THREE.Object3D | null = null
  private rh: THREE.Object3D | null = null
  private hands: Hands | null = null

  private constructor(scene: THREE.Object3D, clips: THREE.AnimationClip[], private spec: VictimSpec, drag?: THREE.Object3D) {
    // the height of its own Menagerie entry, measured standing
    scene.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(scene, true) // precise: the skinned shape (as CharacterActor)
    scene.scale.multiplyScalar(spec.height / Math.max(0.1, box.max.y - box.min.y))
    const die = clips.find((c) => c.name === 'die')
    if (die) { const mx = new THREE.AnimationMixer(scene); mx.clipAction(die).play(); mx.setTime(die.duration - 1e-3) } // the end pose, kept
    scene.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.frustumCulled = false }
      for (const [k, re] of NAMES) if (!this.b[k] && re.test(o.name)) this.b[k] = o
      if ((o as THREE.Bone).isBone) this.rest.set(o, o.quaternion.clone())
      if ((o as THREE.Bone).isBone && /^prop_/.test(o.name)) o.scale.setScalar(1e-4) // a soldier's weapons: the victim is unarmed
    })
    if (drag) {
      drag.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.frustumCulled = false } })
      this.dragBody.add(drag)
      drag.updateMatrixWorld(true)
      let mesh: THREE.Mesh | undefined
      drag.traverse((o) => { if (!mesh && (o as THREE.Mesh).isMesh) mesh = o as THREE.Mesh })
      if (mesh) {
        const geo = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld)
        this.dragMeasure = dragPose(geo)
        geo.computeBoundingBox(); geo.boundingBox!.getCenter(this.dragMid)
        this.hull = underside(geo)
        geo.dispose()
      }
    }
    this.dragBody.visible = false
    this.object.add(this.dragBody)
    this.show = new VictimShow(spec.buttons)
    this.drain = drainBody(scene)
    this.body.add(scene, this.stain) // the stain is the body's: it moves and sinks with it
    this.object.add(this.body)
    this.object.visible = false
    // lay it on the ground, then find which way its feet lie from its neck
    this.body.updateMatrixWorld(true)
    const lying = new THREE.Box3().setFromObject(scene, true)
    scene.position.y -= lying.min.y
    this.depth = lying.max.y - lying.min.y + 0.05
    this.body.updateMatrixWorld(true)
    const neck = this.b.neck ?? scene, feet = [this.b.lf, this.b.rf].filter(Boolean) as THREE.Object3D[]
    const n = neck.getWorldPosition(V()), f = feet.reduce((acc, o) => acc.add(o.getWorldPosition(V())), V()).multiplyScalar(1 / Math.max(1, feet.length))
    this.yaw0 = Math.atan2(f.x - n.x, f.z - n.z)
    this.stain.visible = false
  }

  /** `url` the lying body (a character), `dragUrl` the dragged pose (characters/bodies/, optional). A dragged pose
   *  that fails to load leaves the rig without one (the drag / cover show the lying body), never no victim at all. */
  static async load(url: string, spec: VictimSpec, dragUrl?: string, loader: VictimLoader = new GLTFLoader()): Promise<VictimRig> {
    const [g, d] = await Promise.all([loader.loadAsync(url), dragUrl ? loader.loadAsync(dragUrl).catch(() => null) : Promise.resolve(null)])
    return new VictimRig(g.scene, g.animations, spec, d?.scene)
  }

  /** A button started: shows the body for its kind (`len` = the clip's seconds); a feed starts on a fresh body, the
   *  drag and the cover show one never fed on (its own colours). */
  start(button: string, len: number, actor?: THREE.Object3D, clip?: THREE.AnimationClip | null) {
    const was = this.show.kind, wasHeld = this.held && was !== null, wasActive = this.show.active
    const k = this.show.start(button)
    this.object.visible = !!k
    if (k && !this.owns(button)) { // another clip: a drag lets go at once, a lying body stays as it is
      if (was === 'drag') { this.t = RELEASE_S.drop; this.placed = false; this.held = false }
      return
    }
    // kneel -> feed -> rise (and Feed again where he knelt): one body, placed once, its drain carried on (step 4 review:
    // it jumped 19 cm at the drink and back at the rise, and popped out after the rise)
    if (k === 'feed' && was === 'feed' && this.placed && (wasActive || this.stillAt(actor))) { this.kneeling = button === 'feed-kneel'; this.rising = button === RISE; return }
    // the rise out of a feed is always the same body, whatever came between (AS6 re-review: the feed's end came first
    // and he stood > 0.3 m off, so the rise placed a fresh body: full colour again and a few cm over, on its first frame)
    if (k === 'feed' && was === 'feed' && this.placed && button === RISE) { this.kneeling = false; this.rising = true; return }
    this.rising = false
    // Feed on a body he just let go of (Drag -> Feed: the graph drops it, then kneels): it stays where it fell, its
    // pose too, never placed again once seen (step 4 review round 2: it moved 42 cm two frames after it showed)
    if (k === 'feed' && was === 'drop' && this.placed && !this.held) {
      this.t = 0; this.len = len; this.fed = 0; this.kneeling = button === 'feed-kneel'; this.contact = null
      if (actor) { this.placedAt.x = actor.position.x; this.placedAt.z = actor.position.z } // the drink after the kneel: same body
      return
    }
    this.kneeling = button === 'feed-kneel'
    this.t = 0; this.len = len; this.fed = 0
    // Drag body -> Drag hold -> Drop body: one drag, its trailing state carried on (no snap of the feet at a change)
    if (!(wasHeld && (k === 'drag' || k === 'drop' || k === 'cover'))) { this.follow.yaw = NaN; this.follow.phase = 0; this.hasLetGo = false }
    this.follow.moving = button === 'hide-drag'
    this.placed = false
    this.contact = k === 'feed' || k === 'cover' ? (actor && clip ? contactOf(actor, clip, k) : null) : null
  }

  /** Where the creature stood when the feed's body was placed: a Feed from the same spot feeds on the same body. */
  private placedAt = { x: NaN, z: NaN }
  /** Kneeling to feed: the body is there, the drink (and the drain) not begun. */
  private kneeling = false
  /** Rising from the feed: the drink is over, the body keeps the drain it had (no more, no less). */
  private rising = false
  private stillAt(actor?: THREE.Object3D) {
    return !!actor && Math.hypot(actor.position.x - this.placedAt.x, actor.position.z - this.placedAt.z) <= 0.3
  }

  /** Feed / cover (owner 2026-12-19, "it like yanks the body"): the body lies still for the whole clip, placed once
   *  against the clip's contact frame (sampled at start), never chased by the creature's moving head or hands. */
  private placed = false
  private contact: Contact | null = null

  /** A button's clip ended: its body goes with it (owner 2026-12-19: never left lying in the creature's legs). */
  end(button: string) { this.object.visible = !!this.show.end(button) }

  /** Any other control (a gait, Stand still, a look): the body is gone at once. */
  hide() { this.show.hide(); this.object.visible = false }
  /** Out through other controls (step 4 review: no pop out): in the hands, or lying after a drop or a feed. */
  get stays() { return this.show.stays }
  /** How drained the body looks (0 fresh .. 1): tests. */
  get drained(): number { return this.drain.uDrain.value }
  /** See VictimShow.keepsOn. */
  keepsOn(control: boolean) { return this.show.keepsOn(control) }
  /** In the hands of a drag (Drag body / Drag hold): leaving it goes through Drop body, so no control hides it. */
  get dragging() { return this.show.kind === 'drag' }

  /** The body's kind for `button` (undefined: not one of its own). */
  kindOf(button: string) { return this.spec.buttons[button] }

  /** Whether `button` is one of the body's own (feed / drag / cover). */
  owns(button: string) { return button in this.spec.buttons }

  /** The dragged pose's group (tests, the review harness). */
  get dragged(): THREE.Object3D { return this.dragBody }

  /** Whether the body is on show (the scene's tests and the review harness). */
  get shown() { return this.object.visible }

  private pose() { for (const [o, q] of this.rest) o.quaternion.copy(q) }

  /** Finds the creature's head and hands once per creature. */
  private bonesFor(actor: THREE.Object3D) {
    if (this.bonesOf === actor) return
    this.bonesOf = actor
    this.head = this.lh = this.rh = null
    actor.traverse((o) => { if (/Head$/.test(o.name)) this.head = o; else if (/LeftHand$/.test(o.name)) this.lh = o; else if (/RightHand$/.test(o.name)) this.rh = o })
    this.hands = handBones(actor)
  }

  /** Per frame, after the creature's mixer: places the body against the creature's head / hands. While it is in the
   *  hands nothing is allocated (cto FB9). */
  update(dt: number, actor: THREE.Object3D) {
    const kind = this.show.kind
    if (!kind) { this.object.visible = false; return }
    this.t += dt
    const { a, b, c, n, g } = this.s
    actor.updateMatrixWorld(true)
    this.bonesFor(actor)
    const head = this.head, lh = this.lh, rh = this.rh
    if (!head || !lh || !rh) return
    const hands = a.setFromMatrixPosition(lh.matrixWorld).add(b.setFromMatrixPosition(rh.matrixWorld)).multiplyScalar(0.5)
    const fwd = c.setFromMatrixColumn(actor.matrixWorld, 2).setY(0).normalize()
    const ground = b.setFromMatrixPosition(actor.matrixWorld).y
    this.held = heldAt(kind, this.t) && this.dragMeasure !== null
    this.dragBody.visible = this.held
    this.body.visible = !this.held && kind !== 'drag' // no dragged pose: nothing in the hands
    if (this.held) {
      this.dragAt(this.hands ? gripAt(this.hands, g) : g.copy(hands), fwd, ground, dt)
      this.stain.visible = false
      return
    }
    if (kind === 'drag') return
    // once: lies still from here on (only the cover's sink moves it)
    const lg = !this.placed && kind !== 'feed' && this.hasLetGo ? this.letGo : null
    if (lg) { // the dragged pose's place: same footprint centre, feet the same way, no jump at the swap
      this.placed = true
      this.body.rotation.y = Math.atan2(lg.dx, lg.dz) - this.yaw0
      this.body.position.set(0, ground, 0)
      this.pose()
      this.armsAlong(n.set(lg.dx, 0, lg.dz))
      this.body.updateMatrixWorld(true)
      const mid = new THREE.Box3().setFromObject(this.body).getCenter(g)
      this.body.position.set(lg.x - mid.x, ground, lg.z - mid.z)
      this.base.copy(this.body.position)
    }
    if (!this.placed) {
      this.placed = true
      this.placedAt.x = actor.position.x; this.placedAt.z = actor.position.z
      this.body.rotation.y = Math.atan2(fwd.x, fwd.z) - this.yaw0
      this.body.position.set(0, ground, 0)
      this.pose()
      this.armsAlong(fwd)
      this.body.updateMatrixWorld(true)
      const neck0 = (this.b.neck ?? this.body).getWorldPosition(n)
      const root = actor.getWorldPosition(this.s.c2), right = this.s.r.set(fwd.z, 0, -fwd.x)
      const ct = this.contact
      const at = ct ? g.copy(root).addScaledVector(fwd, ct.ahead).addScaledVector(right, ct.side) : kind === 'feed' ? head.getWorldPosition(g) : hands.setY(ground)
      const ahead = AHEAD[kind]
      this.body.position.set(at.x - neck0.x + fwd.x * ahead, ground, at.z - neck0.z + fwd.z * ahead)
      this.clearLegs(actor, fwd, ct?.legs)
      this.base.copy(this.body.position)
    }
    if (kind === 'feed' && this.show.active && !this.kneeling && !this.rising) this.fed += dt
    if (kind === 'cover') this.body.position.y = this.base.y - sinkAt(this.t, this.len, this.depth)
    // the drained look over the first half of the feed (fresh at its start, fully drained, hands too, for the second
    // half the owner watches: round 3); a body never fed keeps its colours
    this.drain.uDrain.value = drainAt(this.fed, Math.max(0.5, this.len * 0.5))
    this.body.updateMatrixWorld(true)
    this.stain.visible = this.fed > 0
    if (this.stain.visible && this.b.neck) this.body.worldToLocal(this.b.neck.getWorldPosition(this.stain.position).add(n.set(0, STAIN_UP, 0)))
    if (kind === 'cover' && this.t >= this.len) this.object.visible = false // nothing remains
  }

  /**
   * The dragged pose as the game draws it (fangDrag.ts DragView.draw, same maths): the grip at the hand anchor `at`,
   * lifted a little on each pull; the feet direction easing after his facing (it lags on a corner, then falls in
   * behind); pitched about the grip so its far end rests on the ground. Scratch only.
   */
  private dragAt(at: THREE.Vector3, fwd: THREE.Vector3, ground: number, dt: number) {
    const f = this.follow, pose = this.dragMeasure!
    f.yaw = easeAngle(f.yaw, yawOfDir(fwd.x, fwd.z), dt, DRAG.yawTau)
    f.phase = (f.phase + (f.moving ? dt / DRAG.loop : dt / 2.4)) % 1
    let y = at.y + stepLift(f.phase, f.moving)
    f.pitch = solvePitch(y, pose, ground)
    // the far end rests on the ground (the pitch); when the hands come lower than the body can lie (the let-go), the
    // grip stays above them rather than the body going under (it is being let go)
    y = Math.max(y, ground - DRAG.sink - lowest(this.hull, f.pitch))
    this.dragBody.position.set(at.x, y, at.z)
    dragQuat(this.dragBody.quaternion, f.yaw, f.pitch)
    // its footprint's centre on the ground and its feet direction: where the lying body goes at the let-go
    const mid = this.s.n.copy(this.dragMid).applyQuaternion(this.dragBody.quaternion)
    this.letGo.x = at.x + mid.x; this.letGo.z = at.z + mid.z; this.letGo.dx = Math.cos(f.yaw); this.letGo.dz = -Math.sin(f.yaw)
    this.hasLetGo = true
  }

  /** The feet direction the dragged body is drawn with (scene yaw, radians; NaN before the first frame): tests and
   *  the review harness. */
  get dragYaw(): number { return this.follow.yaw }

  /** Pushes the body ahead along the creature's facing until every bone of it is LEG_CLEAR past the creature's leg
   *  bones (owner 2026-12-19: the body lay inside the vampire's legs): whatever the clip does, they never meet. */
  private clearLegs(actor: THREE.Object3D, fwd: THREE.Vector3, sampled?: number) {
    if (this.legsOf !== actor) {
      this.legsOf = actor
      this.legs = []
      actor.traverse((o) => { if (/(UpLeg|Leg|Foot|ToeBase|Toe_End)$/.test(o.name)) this.legs.push(o) })
    }
    const o = actor.getWorldPosition(this.s.a), p = this.s.b
    this.dLegs.length = 0
    for (const l of this.legs) this.dLegs.push(l.getWorldPosition(p).sub(o).dot(fwd))
    if (sampled !== undefined) this.dLegs.push(sampled) // the legs' furthest reach over the whole clip
    this.body.updateMatrixWorld(true)
    this.dBody.length = 0
    for (const k in this.b) this.dBody.push(this.b[k as keyof Bones]!.getWorldPosition(p).sub(o).dot(fwd))
    const push = clearShift(this.dLegs, this.dBody)
    if (push > 0) { this.body.position.addScaledVector(fwd, push); this.body.updateMatrixWorld(true) }
  }

  /** Feed and cover: the arms laid along the body toward the feet, so the creature's knees and legs stay clear. */
  private armsAlong(fwd: THREE.Vector3) {
    const b = this.b
    for (const [arm, hand] of [[b.la, b.lh], [b.ra, b.rh]] as const) if (arm && hand) aim(arm, hand, V().copy(fwd).setY(-0.15).normalize(), 0.7)
  }

  /** The dragged body's grip to the creature's hand anchor (m; Infinity when no dragged body is in the hands): the
   *  review's hand-to-body check (only the height can differ: the body lies on the ground). */
  gripGap(actor: THREE.Object3D): number {
    this.bonesFor(actor)
    const at = this.held && this.hands ? gripAt(this.hands, V()) : null
    return at ? at.distanceTo(this.dragBody.getWorldPosition(V())) : Infinity
  }

  dispose() {
    this.object.removeFromParent()
    this.object.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (Array.isArray(m.material) ? m.material : [m.material]).forEach((x) => x.dispose()) } })
  }
}
