// The Menagerie's victim body (Of Fire and Fang 6.1, art-director rounds 1-3): a creature's feed / drag / cover buttons
// show the body they act on. The body is `spec.model` in its die end pose, lying in front of the creature with its feet
// away. Feed: the neck under the creature's head, the body paling to the drained look over the clip (fangBodies) with
// the small neck stain on top. Drag: hips and heels stay on the ground, the upper body rises toward the hands at
// 20-35 degrees with the collar (or, low, the armpits) in the grip, arms hanging, head lolling, the legs trailing with
// bent knees. Cover: laid ahead of the kneeling creature, it sinks fully under the ground over the last 2 s with
// everything it carries (the stain is a child of the body). A body never fed keeps its own colours. Loaded only for
// creatures with a `victim`. It shows only while its own button's clip plays, never inside the creature's legs, and the feed /
// cover body lies still where the clip's contact frame puts it (owner 2026-12-19).
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { drainAt, drainBody, neckStain, sinkAt, type DrainU } from './fangBodies'
import type { VictimSpec } from './menagerieLogic'
import { clearShift, VictimShow } from './menagerieVictimLogic'

const V = () => new THREE.Vector3()
const RAD = Math.PI / 180
/** The drag's torso pitch range (art-director round 2: 20-35 degrees). */
export const DRAG_PITCH: [number, number] = [20 * RAD, 35 * RAD]
/** How far ahead of the creature the body lies (m): its shins / knees clear the body (feed) and its legs (cover). */
const AHEAD = { feed: 0.12, cover: 0.32 }
const STAIN_UP = 0.1 // the stain sits on top of the neck, seen from the side and from above

type Bones = Partial<Record<'hips' | 'spine' | 'spine2' | 'neck' | 'head' | 'la' | 'ra' | 'lh' | 'rh' | 'lul' | 'rul' | 'll' | 'rl' | 'lf' | 'rf', THREE.Object3D>>
const NAMES: [keyof Bones, RegExp][] = [
  ['hips', /Hips$/], ['spine', /Spine$/], ['spine2', /Spine2$/], ['neck', /Neck$/], ['head', /Head$/],
  ['la', /LeftArm$/], ['ra', /RightArm$/], ['lh', /LeftHand$/], ['rh', /RightHand$/],
  ['lul', /LeftUpLeg$/], ['rul', /RightUpLeg$/], ['ll', /LeftLeg$/], ['rl', /RightLeg$/], ['lf', /LeftFoot$/], ['rf', /RightFoot$/],
]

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

  private constructor(scene: THREE.Object3D, clips: THREE.AnimationClip[], private spec: VictimSpec) {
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
    })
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

  static async load(url: string, spec: VictimSpec): Promise<VictimRig> {
    const g = await new GLTFLoader().loadAsync(url)
    return new VictimRig(g.scene, g.animations, spec)
  }

  /** A button started: shows the body for its kind (`len` = the clip's seconds); a feed starts on a fresh body, the
   *  drag and the cover show one never fed on (its own colours). */
  start(button: string, len: number, actor?: THREE.Object3D, clip?: THREE.AnimationClip | null) {
    this.t = 0; this.len = len; this.fed = 0
    const k = this.show.start(button)
    this.object.visible = !!k
    this.placed = false
    this.contact = k === 'feed' || k === 'cover' ? (actor && clip ? contactOf(actor, clip, k) : null) : null
  }

  /** Feed / cover (owner 2026-12-19, "it like yanks the body"): the body lies still for the whole clip, placed once
   *  against the clip's contact frame (sampled at start), never chased by the creature's moving head or hands. */
  private placed = false
  private contact: Contact | null = null

  /** A button's clip ended: its body goes with it (owner 2026-12-19: never left lying in the creature's legs). */
  end(button: string) { this.object.visible = !!this.show.end(button) }

  /** Any other control (a gait, Stand still, a look): the body is gone at once. */
  hide() { this.show.hide(); this.object.visible = false }

  /** Whether `button` is one of the body's own (feed / drag / cover). */
  owns(button: string) { return button in this.spec.buttons }

  /** Whether the body is on show (the scene's tests and the review harness). */
  get shown() { return this.object.visible }

  private pose() { for (const [o, q] of this.rest) o.quaternion.copy(q) }

  /** Per frame, after the creature's mixer: places the body against the creature's head / hands. */
  update(dt: number, actor: THREE.Object3D) {
    const kind = this.show.kind
    if (!kind) { this.object.visible = false; return }
    this.t += dt
    const { a, b, c, n, g } = this.s
    actor.updateMatrixWorld(true)
    let head: THREE.Object3D | undefined, lh: THREE.Object3D | undefined, rh: THREE.Object3D | undefined
    actor.traverse((o) => { if (/Head$/.test(o.name)) head = o; else if (/LeftHand$/.test(o.name)) lh = o; else if (/RightHand$/.test(o.name)) rh = o })
    if (!head || !lh || !rh) return
    const hands = lh.getWorldPosition(a).add(rh.getWorldPosition(b)).multiplyScalar(0.5)
    const fwd = c.set(0, 0, 1).applyQuaternion(actor.getWorldQuaternion(new THREE.Quaternion())).setY(0).normalize()
    const ground = actor.getWorldPosition(b).y
    if (kind === 'drag') {
      // feet away from the creature: the body's feet direction turned onto the creature's facing
      this.body.rotation.y = Math.atan2(fwd.x, fwd.z) - this.yaw0
      this.body.position.set(0, ground, 0)
      this.pose()
      this.dragPose(hands, fwd)
      const grip = this.grip(hands.y - ground, g)
      this.body.position.set(hands.x - grip.x, ground, hands.z - grip.z) // the grip under the hands, hips on the ground
      this.clearLegs(actor, fwd)
    } else if (!this.placed) { // once: lies still from here on (only the cover's sink moves it)
      this.placed = true
      this.body.rotation.y = Math.atan2(fwd.x, fwd.z) - this.yaw0
      this.body.position.set(0, ground, 0)
      this.pose()
      this.armsAlong(fwd)
      this.body.updateMatrixWorld(true)
      const neck0 = (this.b.neck ?? this.body).getWorldPosition(n)
      const root = actor.getWorldPosition(this.s.c2), right = this.s.r.set(fwd.z, 0, -fwd.x)
      const ct = this.contact
      const at = ct ? g.copy(root).addScaledVector(fwd, ct.ahead).addScaledVector(right, ct.side) : kind === 'feed' ? head.getWorldPosition(g) : hands
      const ahead = AHEAD[kind]
      this.body.position.set(at.x - neck0.x + fwd.x * ahead, ground, at.z - neck0.z + fwd.z * ahead)
      this.clearLegs(actor, fwd, ct?.legs)
      this.base.copy(this.body.position)
    }
    if (kind === 'feed') this.fed += dt
    if (kind === 'cover') this.body.position.y = this.base.y - sinkAt(this.t, this.len, this.depth)
    // the drained look over the first half of the feed (fresh at its start, fully drained, hands too, for the second
    // half the owner watches: round 3); a body never fed keeps its colours
    this.drain.uDrain.value = drainAt(this.fed, Math.max(0.5, this.len * 0.5))
    this.body.updateMatrixWorld(true)
    this.stain.visible = this.fed > 0
    if (this.stain.visible && this.b.neck) this.body.worldToLocal(this.b.neck.getWorldPosition(this.stain.position).add(n.set(0, STAIN_UP, 0)))
    if (kind === 'cover' && this.t >= this.len) this.object.visible = false // nothing remains
  }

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

  /** The drag: the torso pitched up toward the creature (pivot at the hips, which stay down), arms hanging, head
   *  lolling, the legs trailing with the knees a little up and swaying, the heels on the ground. */
  private dragPose(hands: THREE.Vector3, fwd: THREE.Vector3) {
    const b = this.b
    if (!b.spine || !b.hips || !b.neck || !b.spine2) return
    this.body.updateMatrixWorld(true)
    const toward = V().copy(fwd).negate() // from the body toward the creature
    const hipsY = b.hips.getWorldPosition(V()).y - this.body.position.y
    const L = b.hips.getWorldPosition(V()).distanceTo(b.neck.getWorldPosition(V()))
    const pitch = THREE.MathUtils.clamp(Math.asin(THREE.MathUtils.clamp((hands.y - this.body.position.y - hipsY) / Math.max(0.1, L), -1, 1)), DRAG_PITCH[0], DRAG_PITCH[1])
    const up = new THREE.Vector3(0, 1, 0), dir = V().copy(toward).multiplyScalar(Math.cos(pitch)).addScaledVector(up, Math.sin(pitch))
    aim(b.spine, b.neck, dir)
    const sway = Math.sin(this.t * 2 * Math.PI / 1.2) // the drag's step (1.2 s)
    const down = new THREE.Vector3(0, -1, 0)
    if (b.head) aim(b.neck, b.head, V().copy(dir).addScaledVector(down, 0.9 + 0.15 * sway).normalize(), 0.6) // head lolls back
    for (const [arm, hand, s] of [[b.la, b.lh, 1], [b.ra, b.rh, -1]] as const) {
      if (arm && hand) aim(arm, hand, V().copy(down).addScaledVector(fwd, 0.35 + 0.1 * s * sway).normalize(), 0.85) // arms hang, trailing
    }
    // legs: thighs out along the drag with the knees up 12-22 degrees, shins back down to the ground
    const away = fwd
    for (const [thigh, shin, foot, s] of [[b.lul, b.ll, b.lf, 1], [b.rul, b.rl, b.rf, -1]] as const) {
      if (!thigh || !shin || !foot) continue
      const k = (17 + 5 * s * sway) * RAD
      aim(thigh, shin, V().copy(away).multiplyScalar(Math.cos(k)).addScaledVector(up, Math.sin(k)).add(V().crossVectors(up, away).multiplyScalar(0.18 * s)).normalize())
      const knee = shin.getWorldPosition(V()), ls = knee.distanceTo(foot.getWorldPosition(V()))
      const heelY = this.body.position.y + 0.08, drop = Math.asin(THREE.MathUtils.clamp((knee.y - heelY) / Math.max(0.1, ls), 0, 1))
      aim(shin, foot, V().copy(away).multiplyScalar(Math.cos(drop)).addScaledVector(up, -Math.sin(drop)).normalize())
    }
    this.body.updateMatrixWorld(true)
  }

  /** Feed and cover: the arms laid along the body toward the feet, so the creature's knees and legs stay clear. */
  private armsAlong(fwd: THREE.Vector3) {
    const b = this.b
    for (const [arm, hand] of [[b.la, b.lh], [b.ra, b.rh]] as const) if (arm && hand) aim(arm, hand, V().copy(fwd).setY(-0.15).normalize(), 0.7)
  }

  /** The grip point (world, `out`): the collar, or lower toward the armpits when the hands (`h` m above the ground)
   *  are too low for the collar at the drag's lowest pitch. */
  private grip(h: number, out: THREE.Vector3): THREE.Vector3 {
    const b = this.b
    if (!b.neck || !b.spine2) return out.set(0, 0, 0)
    const neck = b.neck.getWorldPosition(V()), pits = b.spine2.getWorldPosition(V())
    const base = this.body.position.y, span = neck.y - pits.y
    const s = span > 1e-3 ? THREE.MathUtils.clamp((h - (pits.y - base)) / span, 0, 1) : 1
    return out.copy(pits).lerp(neck, s)
  }

  /** The body's grip to the creature's hands (m): the review's hand-to-body check. */
  gripGap(actor: THREE.Object3D): number {
    let lh: THREE.Object3D | undefined, rh: THREE.Object3D | undefined
    actor.traverse((o) => { if (/LeftHand$/.test(o.name)) lh = o; else if (/RightHand$/.test(o.name)) rh = o })
    if (!lh || !rh) return Infinity
    const hands = lh.getWorldPosition(V()).add(rh.getWorldPosition(V())).multiplyScalar(0.5)
    return hands.distanceTo(this.grip(hands.y - this.body.position.y, V()))
  }

  dispose() {
    this.object.removeFromParent()
    this.object.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (Array.isArray(m.material) ? m.material : [m.material]).forEach((x) => x.dispose()) } })
  }
}
