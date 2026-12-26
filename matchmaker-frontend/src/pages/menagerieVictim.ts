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
import { BITE_GROUND, HUG_LIFT, hugSurface, biteDry, biteGround, biteGrowth, biteMap, biteStain, placeGround, drainAt, drainBody, drainedMaterial, neckStain, setBite, sinkAt, type BiteEntry, type DrainU } from './fangBodies'
import BITES from './fangBiteStain.json'
import { RELEASE_S, type VictimSpec } from './menagerieLogic'
import { clearShift, GRAB, heldAt, VictimShow } from './menagerieVictimLogic'
import { smooth, type XZ } from './menagerieRootPin'
import { FIT_MAX_CORE, fitDragPose, fitFromBake, type DragFit, type FitBake } from './menagerieDragFit'
import FITS from './menagerieDragFit.json'
import { DRAG, dragPose, dragQuat, easeAngle, easeGrip, handAnchor as gripAt, handBones, solvePitch, yawOfDir, type DragPose, type Hands } from './fangDragMath'

/** What VictimRig.load reads models with (GLTFLoader; a stub in tests). */
export type VictimLoader = { loadAsync(url: string): Promise<{ scene: THREE.Object3D; animations: THREE.AnimationClip[] }> }
const V = () => new THREE.Vector3()
/** How far ahead of the creature the body lies (m): its shins / knees clear the body (feed) and its legs (cover, drop). */
const AHEAD = { feed: 0.12, cover: 0.32, drop: 0.32 }
const STAIN_UP = 0.1 // the stain sits on top of the neck, seen from the side and from above
/** The bite (12.7): where the drink holds his snout, in his model's frame (m: his left, up, ahead; the artist's
 *  "Built" note). The body lies across his front, feet to his left, its bite point (fangBiteStain.json) here. */
export const FEED_BITE = { side: 0.061, up: 0.189, ahead: 0.705 } as const
/** The body's turn past "feet to his left" (radians, about the up axis through the bite), picked per feed from these
 *  so its stain runs away from him (biteYaw), and how far a bite point above his snout may be lowered (m). */
export const BITE_YAWS = [-30, -25, -20, -15, -10, -5, 0, 5, 10, 15, 20, 25, 30].map((d) => (d * Math.PI) / 180)
export const BITE_SINK = 0.03
/** After the drink (the rise, the clip's end, or a grab with no rise first) a body the layout lowered eases back up to
 *  the ground over UNSINK_S s: never left lying under it. */
export const UNSINK_S = 0.6
/** The victim's head rolls away from him into its fed-on pose (12.7) over ROLL.s, the last ROLL.s of the kneel (it
 *  starts ROLL.kneel s in) or at once on a drink with no kneel; the body keeps it (its drained pose). */
export const ROLL = { s: 0.6, kneel: 0.5 } as const
let BITE_MAP: THREE.Texture | null | undefined
/** the stain's texture, loaded once per page (none without a document: tests) */
const sharedBiteMap = () => BITE_MAP !== undefined ? BITE_MAP : (BITE_MAP = typeof document === 'undefined' ? null : biteMap())
let GROUND_MAP: THREE.Texture | null | undefined
/** the ground stain's texture (bite_ground.png), loaded once per page (none without a document: tests) */
const sharedGroundMap = () => GROUND_MAP !== undefined ? GROUND_MAP : (GROUND_MAP = typeof document === 'undefined' ? null : biteMap(undefined, BITE_GROUND.map))

/** Where the drink holds his snout (world, `out`): FEED_BITE through his model's own frame (its scale too). */
export function biteTarget(actor: THREE.Object3D, out: THREE.Vector3): THREE.Vector3 {
  const c = actor.children, glb = c.length === 1 && !(c[0] as THREE.Bone).isBone ? c[0] : actor
  actor.updateMatrixWorld(true)
  return glb.localToWorld(out.set(FEED_BITE.side, FEED_BITE.up, FEED_BITE.ahead))
}
/** Step 6 review (the let-go popped from the dragged pose, arms overhead, to the lying one in a frame): one opaque
 *  body blends its bones from the one pose to the other over SWAP_S (round 2: not a see-through cross-fade), and the
 *  lying body's arms come down from over its head to its sides over ARMS_S. */
export const SWAP_S = 0.3
export const ARMS_S = 0.6
/** The grab: the arms go up over the head this long before the hands close on the wrists. */
const ARMS_UP_S = 0.35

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
export type Contact = { ahead: number; side: number; legs: number; hips: number; hipsSide: number }
const SAMPLES = 24

/** Bones whose vertices are not floor points: the arms (they ease on their own) and anything on them. */
const ARMISH = /(Shoulder|Arm|ForeArm|Hand|Thumb|Index|Middle|Ring|Pinky)\d*$/
/** A sample (about `n`) of a skinned body's vertices that no arm moves: the points it lies on. */
export function floorPoints(root: THREE.Object3D, n = 700): { mesh: THREE.SkinnedMesh; idx: Int32Array } | null {
  let mesh: THREE.SkinnedMesh | undefined
  root.traverse((o) => { if (!mesh && (o as THREE.SkinnedMesh).isSkinnedMesh) mesh = o as THREE.SkinnedMesh })
  if (!mesh) return null
  const g = mesh.geometry, si = g.getAttribute('skinIndex'), sw = g.getAttribute('skinWeight'), count = g.getAttribute('position').count
  const ok: number[] = [], bones = mesh.skeleton.bones
  // a bone on an arm: an arm bone or below one (a soldier's weapon bones in its hands, shrunk, still follow them)
  const armed = bones.map((b) => { for (let o: THREE.Object3D | null = b; o; o = o.parent) if (ARMISH.test(o.name)) return true; return false })
  for (let i = 0; i < count; i++) { // none an arm moves at all (the shoulders too: they dip as the arms ease down)
    let arm = false
    for (let k = 0; k < 4; k++) if (sw.getComponent(i, k) > 0 && armed[si.getComponent(i, k)]) arm = true
    if (!arm) ok.push(i)
  }
  const step = Math.max(1, Math.floor(ok.length / n))
  return { mesh, idx: Int32Array.from(ok.filter((_, k) => k % step === 0)) }
}

/** The baked floor points (FitBake.floor) on `root`'s skinned mesh; null when its vertex count is not the baked one
 *  (another level of detail: they are found at load). */
function bakedFloor(root: THREE.Object3D, bake: FitBake): { mesh: THREE.SkinnedMesh; idx: Int32Array } | null {
  let mesh: THREE.SkinnedMesh | undefined
  root.traverse((o) => { if (!mesh && (o as THREE.SkinnedMesh).isSkinnedMesh) mesh = o as THREE.SkinnedMesh })
  if (!mesh || !bake.floor || mesh.geometry.getAttribute('position').count !== bake.floor.vertices) return null
  return { mesh, idx: Int32Array.from(bake.floor.idx) }
}

/** Of the floor points, the `n` that can be lowest: the lowest in each of the poses sampled (round-robin by rank), so
 *  the per-frame check reads ~128 vertices, not ~700 (cto, step 6 review round 3). `heights[p][k]`: floor point k's
 *  height in pose p. */
export function lowCandidates(idx: Int32Array, heights: Float32Array[], n = 128): Int32Array {
  if (idx.length <= n) return idx
  const orders = heights.map((h) => Array.from(idx.keys()).sort((a, b) => h[a] - h[b]))
  const out = new Set<number>()
  for (let r = 0; r < idx.length && out.size < n; r++) for (const o of orders) if (out.size < n) out.add(idx[o[r]])
  return Int32Array.from(out)
}

/** The dragged pose's underside: the lower convex hull of its outline seen from the side (local x, y pairs, by x).
 *  Pitched by any angle under 90 degrees its lowest point is one of these, exactly (round 2: binned, it was 5 mm out). */
export function underside(geo: THREE.BufferGeometry): Float32Array {
  const p = geo.getAttribute('position'), pts: [number, number][] = []
  for (let i = 0; i < p.count; i++) pts.push([p.getX(i), p.getY(i)])
  return lowerHull(pts)
}
/** About `n` of a skinned mesh's vertices that the bones named `re` move most (the pelvis, the head). */
export function regionPoints(mesh: THREE.SkinnedMesh, re: RegExp, n = 96): Int32Array {
  const g = mesh.geometry, si = g.getAttribute('skinIndex'), sw = g.getAttribute('skinWeight'), bones = mesh.skeleton.bones, out: number[] = []
  for (let i = 0; i < g.getAttribute('position').count; i++) {
    let k = 0
    for (let j = 1; j < 4; j++) if (sw.getComponent(i, j) > sw.getComponent(i, k)) k = j
    if (re.test(bones[si.getComponent(i, k)]?.name ?? '')) out.push(i)
  }
  const step = Math.max(1, Math.ceil(out.length / n))
  return Int32Array.from(out.filter((_, k) => k % step === 0))
}
/** The dragged pose's real underside: its lowest local y in each `step` square of local x and z (sags and all,
 *  which the hull bridges over), [x0, z0, step, nx, y...] (Infinity: nothing there). */
export function underProfile(geo: THREE.BufferGeometry, step = 0.04): Float32Array {
  const p = geo.getAttribute('position')
  if (!p.count) return new Float32Array([0, 0, step, 0])
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity
  for (let i = 0; i < p.count; i++) { x0 = Math.min(x0, p.getX(i)); x1 = Math.max(x1, p.getX(i)); z0 = Math.min(z0, p.getZ(i)); z1 = Math.max(z1, p.getZ(i)) }
  const nx = Math.floor((x1 - x0) / step) + 1, nz = Math.floor((z1 - z0) / step) + 1
  const out = new Float32Array(4 + nx * nz).fill(Infinity)
  out[0] = x0; out[1] = z0; out[2] = step; out[3] = nx
  for (let i = 0; i < p.count; i++) {
    const k = 4 + Math.floor((p.getX(i) - x0) / step) + nx * Math.floor((p.getZ(i) - z0) / step)
    out[k] = Math.min(out[k], p.getY(i))
  }
  return out
}
/** The underside's height (local y) at local `x`, `z` (underProfile): the lowest within `r` squares either way;
 *  Infinity off the body. */
export function profileAt(prof: Float32Array, x: number, z: number, r = 1): number {
  const nx = prof[3], nz = nx ? (prof.length - 4) / nx : 0, step = prof[2]
  const i = Math.floor((x - prof[0]) / step), j = Math.floor((z - prof[1]) / step)
  let lo = Infinity
  for (let a = Math.max(0, i - r); a <= Math.min(nx - 1, i + r); a++) for (let b = Math.max(0, j - r); b <= Math.min(nz - 1, j + r); b++) lo = Math.min(lo, prof[4 + a + nx * b])
  return lo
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
  let head: THREE.Object3D | undefined, lh: THREE.Object3D | undefined, rh: THREE.Object3D | undefined, hips: THREE.Object3D | undefined
  const legs: THREE.Object3D[] = []
  actor.traverse((o) => {
    if (/Hips$/.test(o.name)) hips = o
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
    if (at.y < low) {
      low = at.y; at.sub(root)
      const h = hips ? hips.getWorldPosition(q).sub(root) : null // the hips at the contact frame: the cut into it holds them
      best = { ahead: at.dot(fwd), side: at.dot(right), legs: 0, hips: h ? h.dot(fwd) : 0, hipsSide: h ? h.dot(right) : 0 }
    }
    for (const l of legs) reach = Math.max(reach, l.getWorldPosition(q).sub(root).dot(fwd))
  }
  act.stop()
  mx.uncacheRoot(actor) // the bones go back to the pose they had
  actor.updateMatrixWorld(true)
  if (best) best.legs = reach
  return best
}

/** Where the creature's hand anchor is `t` s into `clip` (its frame: ahead of and to the right of its root, m), off its
 *  own mixer like contactOf: the grab stands him where the let-go's crouch puts his hands on the body's wrists. */
export function handsOf(actor: THREE.Object3D, clip: THREE.AnimationClip, t: number): { ahead: number; side: number } | null {
  const hands = handBones(actor)
  if (!hands) return null
  const mx = new THREE.AnimationMixer(actor), act = mx.clipAction(clip)
  act.play()
  mx.setTime(Math.min(t, clip.duration))
  actor.updateMatrixWorld(true)
  const root = actor.getWorldPosition(V())
  const fwd = V().set(0, 0, 1).applyQuaternion(actor.getWorldQuaternion(new THREE.Quaternion())).setY(0).normalize()
  const at = gripAt(hands, V()).sub(root)
  act.stop()
  mx.uncacheRoot(actor)
  actor.updateMatrixWorld(true)
  return { ahead: at.dot(fwd), side: at.dot(V().set(fwd.z, 0, -fwd.x)) }
}

/** The rise out of a feed (the vampire's graph): it ends a drink, never starts one. */
const RISE = 'feed-rise'

/** Compiles `obj`'s materials ahead, its hidden parts too (a victim's lying and dragged bodies wait hidden), so their
 *  first show compiles nothing mid-play (cto, step 6 review round 3: 0.2-0.9 s tasks at the first drag / let-go). The
 *  hidden parts are shown only for the call's own synchronous pass: never drawn. */
export function precompile(renderer: Pick<THREE.WebGLRenderer, 'compileAsync'>, obj: THREE.Object3D, camera: THREE.Camera, scene: THREE.Scene): Promise<unknown> {
  const hidden: THREE.Object3D[] = []
  obj.traverse((o) => { if (!o.visible) { hidden.push(o); o.visible = true } })
  try { return renderer.compileAsync(obj, camera, scene).catch(() => undefined) } finally { for (const o of hidden) o.visible = false }
}

/** the bodies whose bake did not fit their art: warned once each */
const STALE = new Set<string>()

export class VictimRig {
  readonly object = new THREE.Group()
  private body = new THREE.Group()
  private b: Bones = {}
  private rest = new Map<THREE.Object3D, THREE.Quaternion>()
  private restP = new Map<THREE.Object3D, THREE.Vector3>()
  private stain = neckStain()
  /** The bite stain on the neck bone (12.7; null: no strip for this body, the old blob shows) and its copy on the
   *  dragged pose (where the fitted skeleton's neck lies in it): one material, grown and dried together. */
  private bite: THREE.Mesh | null = null
  /** The ground stain (artist 12.7 fix 1; null: none for this body): one flat quad on the ground under the neck, laid
   *  once at the drink's first frame and left there (the drag and the let-go included) until a fresh body; grown and
   *  dried with the strip. A child of `object`, so it hides with the body. */
  private ground: THREE.Mesh | null = null
  private groundLaid = false
  private biteEntry: BiteEntry | null = null
  /** The strip on the skin (skinOn): per point the skinned mesh and the vertex whose bones carry it, and its place
   *  and normal in that vertex's bind frame. Null: the strip stays rigid on the neck bone. */
  private onSkin: { meshes: THREE.SkinnedMesh[]; m: Int32Array; v: Int32Array; o: Float32Array; on: Float32Array } | null = null
  private fl = { g: new THREE.Matrix4(), t: new THREE.Matrix4(), inv: new THREE.Matrix4(), p: V(), n: V(), e: new Float32Array(16) }
  private dragBite: THREE.Mesh | null = null
  /** the bite's local point on the neck bone (fangBiteStain.json) and the strip's end (its last row's middle, the
   *  collar: where the trickle runs) */
  private bitePt = V()
  private biteEnd = V()
  /** the turn the last bite layout took (BITE_YAWS): tests, the review harness */
  biteYaw = 0
  /** seconds fed on (the stain's growth) and since the drink stopped (its drying); a fresh body starts at 0 */
  private biteS = { fed: 0, since: 0 }
  /** the drained look a body keeps through the drag and the cover once fed on (0 fresh) */
  private drainKept = 0
  /** The fed-on head roll (12.7): the neck and head turned from the die pose (rest) to the clip's (q), `u` of the way. */
  private roll = { bones: [] as THREE.Object3D[], q: [] as THREE.Quaternion[], t: Infinity, delay: 0, u: 0 }
  /** Feeding on a body lying after a drag (12.7): its turn across his front about its bite point (yaw from -> to over
   *  dur s; `c0` its middle at the start), as a fresh one is laid for the bite. */
  private turn = { from: 0, to: 0, t: Infinity, dur: 1, pivot: V(), c0: V() }
  /** how far under the ground the body is (m) and how far the bite layout wants it while he drinks (0..BITE_SINK):
   *  eased back to 0 after the drink, and down again for another drink on the same body (unsink) */
  private sunk = 0
  private sinkTo = 0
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
  private s = { a: V(), b: V(), c: V(), n: V(), g: V(), c2: V(), r: V(), lo: V() }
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
  private hull: Float32Array = new Float32Array(0)
  /** The dragged pose's underside as it is (underProfile): where the blend's pelvis comes down to. */
  private prof: Float32Array = new Float32Array([0, 0, 0.04, 0])
  /** The drag as the game draws it: the feet yaw (eased after his facing), the pitch, the pulls' phase, and whether he
   *  walks (hide-drag: full pulls) or holds (a third). Kept from Drag body through Drag hold and the let-go. */
  private follow = { yaw: NaN, pitch: 0, grip: V(), gripMid: V(), grip0: true, frame: new THREE.Matrix4() }
  private held = false
  /** Where the dragged pose lay when last held (its footprint's centre on the ground, and its feet direction): the
   *  lying body takes its place there when the hands let go (G6: the swap moves the body at most 10 cm). */
  private letGo = { x: 0, z: 0, dx: 0, dz: 1, gx: 0, gz: 0 }
  private hasLetGo = false
  /** The creature's bones this rig reads each frame (found once per creature: no traverse per frame). */
  private bonesOf: THREE.Object3D | null = null
  private head: THREE.Object3D | null = null
  private lh: THREE.Object3D | null = null
  private rh: THREE.Object3D | null = null
  private hands: Hands | null = null
  /** The grab under way (GRAB): the lying body until `grabAt` s in, then the dragged pose in the hands. */
  private grabbing = false
  /** Whether the grab (the release backward, its hands closing on the body) is playing. */
  get isGrabbing() { return this.grabbing }
  private grabAt = 0
  /** The dragged pose <-> lying body pose blend (SWAP_S): `t` s in, toward the hands or toward the ground. */
  private swap = { t: Infinity, toHeld: false, low0: Infinity }
  /** The lying body's skeleton fitted to the dragged pose (menagerieDragFit; null: none, or too far off): the swap
   *  blends its bones between the two, one opaque body (step 6 review round 2: the cross-fade showed a see-through
   *  double and floating leg pieces). Without it the swap is one frame. */
  private fit: DragFit | null = null
  /** the bones are blended this frame (put back to lying before the next) */
  private blended = false
  /** The skinned body's points that rest on the ground (a sample of its trunk, head and legs; the arms, easing up
   *  or down on their own, left out): kept on it through the blend. */
  private dragMesh: THREE.Mesh | null = null
  private floor: { mesh: THREE.SkinnedMesh; idx: Int32Array } | null = null
  /** The lying body's upper arms: along its sides (`a`) and over its head as the drag holds them (`o`), and the ease
   *  between (u 0 = along, 1 = over the head). */
  private arms = { a: [new THREE.Quaternion(), new THREE.Quaternion()], o: [new THREE.Quaternion(), new THREE.Quaternion()], t: Infinity, dur: 1, delay: 0, from: 0, to: 0, ok: false }
  /** The lying body's middle on the ground (the camera frames it with the creature). */
  private centre = V()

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
      if ((o as THREE.Bone).isBone) { this.rest.set(o, o.quaternion.clone()); this.restP.set(o, o.position.clone()) }
      if ((o as THREE.Bone).isBone && /^prop_/.test(o.name)) o.scale.setScalar(1e-4) // a soldier's weapons: the victim is unarmed
    })
    let dragGeo: THREE.BufferGeometry | null = null
    if (drag) {
      drag.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.frustumCulled = false } })
      this.dragBody.add(drag)
      drag.updateMatrixWorld(true)
      let mesh: THREE.Mesh | undefined
      drag.traverse((o) => { if (!mesh && (o as THREE.Mesh).isMesh) mesh = o as THREE.Mesh })
      if (mesh) {
        this.dragMesh = mesh
        const geo = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld)
        this.dragMeasure = dragPose(geo)
        geo.computeBoundingBox(); geo.boundingBox!.getCenter(this.dragMid)
        this.hull = underside(geo)
        this.prof = underProfile(geo)
        dragGeo = geo
      }
    }
    this.dragBody.visible = false
    this.object.add(this.dragBody)
    this.show = new VictimShow(spec.buttons)
    this.drain = drainBody(scene)
    if (drag) { // the dragged pose wears the body's drained look too (live bug: a fed body went to full colour at the grab)
      const done = new Map<THREE.Material, THREE.Material>()
      const one = (x: THREE.Material) => { let c = done.get(x); if (!c) { c = drainedMaterial(x, this.drain); done.set(x, c) } return c }
      drag.traverse((o) => { const me = o as THREE.Mesh; if (me.isMesh) me.material = Array.isArray(me.material) ? me.material.map(one) : one(me.material) })
    }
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
    this.biteSetup(clips)
    if (dragGeo) { this.fitDrag(scene, dragGeo); dragGeo.dispose() }
  }

  /** The bite strip on the neck bone (fangBiteStain.json, by the body's model) and the fed-on roll (its `fed-on`
   *  clip's neck and head, over the die pose). A body without either keeps the old stain / no roll. */
  private biteSetup(clips: THREE.AnimationClip[]) {
    const e = (BITES as Record<string, BiteEntry | undefined>)[this.spec.model]
    const neckName = e ? THREE.PropertyBinding.sanitizeNodeName(e.neck) : ''
    let neck: THREE.Object3D | undefined
    if (e) this.body.traverse((o) => { if (!neck && o.name === neckName) neck = o })
    neck ??= e ? this.b.neck : undefined
    if (e && neck) {
      this.bite = biteStain(e, sharedBiteMap())
      neck.add(this.bite)
      this.biteEntry = e
      if (e.ground && e.groundDir) { this.ground = biteGround(sharedGroundMap()); this.object.add(this.ground) }
      this.bitePt.fromArray(e.bite)
      this.biteEnd.fromArray(e.positions, ((e.rows - 1) * e.cols + (e.cols >> 1)) * 3)
    }
    const fed = clips.find((c) => c.name === 'fed-on')
    for (const b of [this.b.neck, this.b.head]) {
      const tr = b && fed?.tracks.find((t) => t.name === `${b.name}.quaternion`)
      if (!b || !tr) continue
      this.roll.bones.push(b)
      this.roll.q.push(new THREE.Quaternion().fromArray(tr.values, tr.values.length - 4).normalize())
    }
    if (this.bite) { // laid on the skin as it is fed on (fully rolled), then carried by it
      const was = this.roll.bones.map((b) => b.quaternion.clone())
      this.rollAt(1)
      this.skinOn()
      this.roll.bones.forEach((b, i) => b.quaternion.copy(was[i]))
      this.body.updateMatrixWorld(true)
    }
  }

  /** The strip onto the skin and carried by it (art review of 4b449e7b: rigid on the neck bone, it stood off the body
   *  as a thin red card when the grab raised his arms, a fin over the man's shoulder; the hero's outer edge lay 11 cm
   *  off his neck): each point moved to the nearest point of the skinned skin now (HUG_LIFT out along its face), then
   *  carried by the bones of that face's nearest vertex (followSkin, every frame), so it bends with the neck and the
   *  shoulders as the skin does. Once, at load. */
  private skinOn() {
    const st = this.bite!, neck = st.parent!
    this.body.updateMatrixWorld(true)
    const meshes: THREE.SkinnedMesh[] = []
    this.body.traverse((o) => { const m = o as THREE.SkinnedMesh; if (m.isSkinnedMesh && m !== (st as unknown) && m.geometry.getAttribute('skinIndex')) meshes.push(m) })
    if (!meshes.length) return
    const sp = st.geometry.getAttribute('position') as THREE.BufferAttribute, n = sp.count
    const w = new Array(n).fill(0).map((_, i) => V().fromBufferAttribute(sp, i).applyMatrix4(neck.matrixWorld))
    const c = new THREE.Box3().setFromPoints(w).getBoundingSphere(new THREE.Sphere())
    const reach2 = (c.radius + 0.3) ** 2, tri = new THREE.Triangle(), q = V(), fn = V(), v = V()
    const best = w.map(() => ({ d: Infinity, m: -1, v: -1, p: V(), n: V() }))
    meshes.forEach((m, mi) => {
      const a = m.geometry.getAttribute('position'), idx = m.geometry.getIndex()
      const pw = new Float32Array(a.count * 3), near = new Uint8Array(a.count)
      for (let i = 0; i < a.count; i++) {
        m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld)
        pw[i * 3] = v.x; pw[i * 3 + 1] = v.y; pw[i * 3 + 2] = v.z
        near[i] = v.distanceToSquared(c.center) <= reach2 ? 1 : 0
      }
      const cnt = idx ? idx.count : a.count
      for (let k = 0; k + 2 < cnt; k += 3) {
        const i0 = idx ? idx.getX(k) : k, i1 = idx ? idx.getX(k + 1) : k + 1, i2 = idx ? idx.getX(k + 2) : k + 2
        if (!near[i0] && !near[i1] && !near[i2]) continue
        tri.a.fromArray(pw, i0 * 3); tri.b.fromArray(pw, i1 * 3); tri.c.fromArray(pw, i2 * 3)
        tri.getNormal(fn)
        if (fn.lengthSq() < 0.5) continue // degenerate
        for (let s = 0; s < n; s++) {
          const d = tri.closestPointToPoint(w[s], q).distanceToSquared(w[s]), b = best[s]
          if (d >= b.d) continue
          const da = q.distanceToSquared(tri.a), db = q.distanceToSquared(tri.b), dc = q.distanceToSquared(tri.c)
          b.d = d; b.m = mi; b.v = da <= db && da <= dc ? i0 : db <= dc ? i1 : i2
          b.p.copy(q).addScaledVector(fn, HUG_LIFT); b.n.copy(fn)
        }
      }
    })
    if (best.some((b) => b.m < 0)) return
    const f = { meshes, m: new Int32Array(n), v: new Int32Array(n), o: new Float32Array(n * 3), on: new Float32Array(n * 3) }
    const nm = new THREE.Matrix3()
    best.forEach((b, s) => {
      f.m[s] = b.m; f.v[s] = b.v
      this.carry(meshes[b.m], b.v, this.fl.g)
      this.fl.inv.copy(this.fl.g).invert()
      v.copy(b.p).applyMatrix4(this.fl.inv); f.o[s * 3] = v.x; f.o[s * 3 + 1] = v.y; f.o[s * 3 + 2] = v.z
      v.copy(b.n).applyMatrix3(nm.setFromMatrix4(this.fl.inv)).normalize(); f.on[s * 3] = v.x; f.on[s * 3 + 1] = v.y; f.on[s * 3 + 2] = v.z
    })
    this.onSkin = f
    this.followSkin()
  }

  /** `out` = the world transform the skin gives vertex `i` of `m` now (its bones by its weights). No allocation. */
  private carry(m: THREE.SkinnedMesh, i: number, out: THREE.Matrix4): THREE.Matrix4 {
    const si = m.geometry.getAttribute('skinIndex'), sw = m.geometry.getAttribute('skinWeight'), e = this.fl.e, t = this.fl.t
    e.fill(0)
    for (let k = 0; k < 4; k++) {
      const wk = sw.getComponent(i, k)
      if (!wk) continue
      const bi = si.getComponent(i, k)
      t.multiplyMatrices(m.skeleton.bones[bi].matrixWorld, m.skeleton.boneInverses[bi])
      for (let j = 0; j < 16; j++) e[j] += wk * t.elements[j]
    }
    out.fromArray(e)
    return out.premultiply(m.bindMatrixInverse).premultiply(m.matrixWorld).multiply(m.bindMatrix)
  }

  /** The strip where the skin carries it now (skinOn; world matrices current). No allocation. */
  private followSkin() {
    const f = this.onSkin, st = this.bite
    if (!f || !st) return
    const neck = st.parent!, inv = this.fl.inv.copy(neck.matrixWorld).invert(), g = this.fl.g, p = this.fl.p, n = this.fl.n
    const pa = st.geometry.getAttribute('position') as THREE.BufferAttribute, na = st.geometry.getAttribute('normal') as THREE.BufferAttribute
    for (let s = 0; s < f.v.length; s++) {
      this.carry(f.meshes[f.m[s]], f.v[s], g)
      p.fromArray(f.o, s * 3).applyMatrix4(g).applyMatrix4(inv)
      n.fromArray(f.on, s * 3).transformDirection(g).transformDirection(inv)
      pa.setXYZ(s, p.x, p.y, p.z); na.setXYZ(s, n.x, n.y, n.z)
    }
    pa.needsUpdate = true; na.needsUpdate = true
  }

  /** The neck and head `u` of the way into the fed-on roll (from the die pose). No allocation. */
  private rollAt(u: number) {
    const r = this.roll
    for (let i = 0; i < r.bones.length; i++) r.bones[i].quaternion.slerpQuaternions(this.rest.get(r.bones[i])!, r.q[i], u)
  }

  /** How far the head is rolled away (0 die pose .. 1 fed-on): tests. */
  get rolled(): number { return this.roll.u }
  /** The bite stain's growth (0..1) and dryness (0..1): tests. */
  get biteLook(): { growth: number; dry: number; shown: boolean } {
    return { growth: biteGrowth(this.biteS.fed), dry: this.biteS.fed > 0 ? biteDry(this.biteS.since) : 0, shown: !!(this.bite?.visible && this.body.visible) || !!(this.dragBite?.visible && this.dragBody.visible) }
  }
  /** The bite point now (world, `out`; null without a strip): tests, the review harness. */
  /** The bite strip on the dragged pose as drawn (in the dragged pose's frame, laid on its skin; null: none): the
   *  game's bake (fangDragBite.json). */
  get dragBiteGeometry(): THREE.BufferGeometry | null { return this.dragBite?.geometry ?? null }

  bitePoint(out: THREE.Vector3): THREE.Vector3 | null {
    const n = this.bite?.parent
    if (!n) return null
    n.updateWorldMatrix(true, false)
    return out.copy(this.bitePt).applyMatrix4(n.matrixWorld)
  }

  /** A fresh body: never fed on (no stain, its own colours, its head as it died). */
  private freshBody() {
    this.biteS.fed = 0; this.biteS.since = 0; this.drainKept = 0; this.drain.uDrain.value = 0
    this.roll.u = 0; this.roll.t = Infinity; this.turn.t = Infinity
    this.groundLaid = false
  }

  /** The head starts rolling away (a drink begins: `kneel` with a kneel first). Once per body. */
  private rollIn(kneel: boolean) {
    const r = this.roll
    if (r.t !== Infinity || r.u > 0) return
    r.t = 0; r.delay = kneel ? ROLL.kneel : 0
  }

  /** The bite stain's look now (both strips share it): grown by the feeding, dried since. No allocation. */
  private biteShow() {
    if (!this.bite) return
    const g = biteGrowth(this.biteS.fed), d = this.biteS.fed > 0 ? biteDry(this.biteS.since) : 0
    setBite(this.bite, g, d)
    if (this.dragBite) this.dragBite.visible = this.bite.visible
    if (this.ground) { if (this.groundLaid) setBite(this.ground, g, d); else this.ground.visible = false }
  }

  /** The turn of a lying body onto the bite's layout (feet to his left, the best of BITE_YAWS), about its bite point
   *  (where his snout goes: feedHips reads it), eased over the kneel and the head's roll. Once per drink. */
  private turnIn(actor: THREE.Object3D, kneel: boolean) {
    if (!this.bite || this.turn.t !== Infinity) return
    actor.updateMatrixWorld(true)
    const fwd = this.s.c.setFromMatrixColumn(actor.matrixWorld, 2).setY(0).normalize(), w = this.turn
    const from = this.body.rotation.y, to = this.biteYawFor(fwd)
    this.body.rotation.y = from; this.rollAt(this.roll.u); this.body.updateMatrixWorld(true)
    this.bitePoint(w.pivot)
    new THREE.Box3().setFromObject(this.body).getCenter(w.c0)
    w.from = from; w.to = from + Math.atan2(Math.sin(to - from), Math.cos(to - from))
    w.t = 0; w.dur = (kneel ? ROLL.kneel : 0) + ROLL.s
  }

  /** The body's yaw for the bite: feet to his left, turned (biteYaw) so the stain runs away from him (12.7: never
   *  under his chest), measured in its fed-on pose. Leaves the body at that yaw, rolled. */
  private biteYawFor(fwd: THREE.Vector3): number {
    const left = this.s.r.set(fwd.z, 0, -fwd.x), yaw = Math.atan2(left.x, left.z) - this.yaw0
    this.rollAt(1)
    const neck = this.bite!.parent!, a = this.s.a, b = this.s.b
    let best = -Infinity
    for (const d of BITE_YAWS) {
      this.body.rotation.y = yaw + d
      this.body.updateMatrixWorld(true)
      a.copy(this.bitePt).applyMatrix4(neck.matrixWorld)
      const run = b.copy(this.biteEnd).applyMatrix4(neck.matrixWorld).sub(a).setY(0).normalize().dot(fwd)
      if (run > best + 1e-6) { best = run; this.biteYaw = d }
    }
    this.body.rotation.y = yaw + this.biteYaw
    return this.body.rotation.y
  }

  /** The ground stain under the neck as it lies now (the drink's first frame), flat on `ground`. Once per body. */
  private layGround(ground: number) {
    this.object.updateMatrixWorld(true)
    this.groundLaid = placeGround(this.ground!, this.biteEntry!, this.bite!.parent!, ground, this.object)
    if (this.groundLaid) { this.ground!.updateMatrix(); this.biteShow() }
  }

  /** Ground stain: where it lies (world, `out`), its run along the ground (world, unit) and its look: tests. */
  groundStain(out: THREE.Vector3, dir: THREE.Vector3): { laid: boolean; shown: boolean } | null {
    const s = this.ground
    if (!s) return null
    s.updateWorldMatrix(true, false)
    s.getWorldPosition(out); dir.set(0, 0, 1).transformDirection(s.matrixWorld)
    return { laid: this.groundLaid, shown: s.visible && this.object.visible }
  }

  /** One frame of the way back up to the ground after the drink (`drinking` false) or down to the layout's depth for
   *  another drink on the same body (BITE_SINK over UNSINK_S s). No allocation. */
  private unsink(dt: number, drinking: boolean) {
    const to = drinking ? this.sinkTo : 0, d = Math.max(-(BITE_SINK * dt) / UNSINK_S, Math.min((BITE_SINK * dt) / UNSINK_S, this.sunk - to))
    if (d === 0) return
    this.sunk -= d; this.body.position.y += d; this.base.y += d
  }

  /** One frame of the turn: the yaw eased, the bite point held where it was (and its middle turned with it). No
   *  allocation. */
  private turnStep(dt: number) {
    const w = this.turn
    if (w.t === Infinity) return
    w.t += dt
    const u = smooth(w.t / w.dur), a = w.from + (w.to - w.from) * u
    this.body.rotation.y = a
    this.body.updateMatrixWorld(true)
    const at = this.bitePoint(this.s.a)!
    this.body.position.x += w.pivot.x - at.x; this.body.position.z += w.pivot.z - at.z
    this.base.x = this.body.position.x; this.base.z = this.body.position.z
    const c = Math.cos(a - w.from), sn = Math.sin(a - w.from), dx = w.c0.x - w.pivot.x, dz = w.c0.z - w.pivot.z
    this.centre.x = w.pivot.x + c * dx + sn * dz; this.centre.z = w.pivot.z - sn * dx + c * dz
    if (u >= 1) w.t = Infinity
  }

  private rollStep(dt: number) {
    const r = this.roll
    if (!r.bones.length) return
    if (r.t !== Infinity) { r.t += dt; r.u = smooth((r.t - r.delay) / ROLL.s); if (r.u >= 1) { r.u = 1; r.t = Infinity } }
    this.rollAt(r.u)
  }

  /** The lying body's skeleton in the dragged pose: baked (menagerieDragFit.json; the fit takes seconds on a real
   *  body: cto, step 6 review round 3), or fitted here when the spec asks (tests, the bake: scripts/drag-fit.sh). Laid
   *  with its feet toward +X, arms over its head and its grip on the origin as the first guess; its own pose put back
   *  after. No bake for this body (or one for another dragged pose): no fit, the swap is one frame. */
  private fitDrag(scene: THREE.Object3D, geo: THREE.BufferGeometry) {
    const b = this.b
    if (!b.lh || !b.rh) return
    const feet = V().set(Math.sin(this.yaw0), 0, Math.cos(this.yaw0))
    this.armPoses(feet)
    this.armsAt(1)
    scene.updateMatrixWorld(true)
    const grip = b.lh.getWorldPosition(V()).add(b.rh.getWorldPosition(V())).multiplyScalar(0.5)
    const init = new THREE.Matrix4().makeRotationY(Math.atan2(feet.z, feet.x)).multiply(new THREE.Matrix4().makeTranslation(-grip.x, -grip.y, -grip.z))
    const t0 = performance.now()
    const bake = (FITS.victims as Record<string, FitBake | null | undefined>)[this.spec.model]
    const fit = this.spec.fitAtLoad ? fitDragPose(scene, geo, init) : bake ? fitFromBake(scene, bake, geo) : null
    if (bake && !fit && !this.spec.fitAtLoad && !STALE.has(this.spec.model)) {
      STALE.add(this.spec.model)
      console.warn(`menagerieDragFit.json: the bake for ${this.spec.model} does not fit its art (re-run scripts/drag-fit.sh); its let-go and grab swap in one frame`)
    }
    this.fitInfo = { rms: fit?.rms ?? Infinity, core: fit?.core ?? Infinity, within: fit?.within ?? 0, ms: performance.now() - t0, perBone: fit?.perBone ?? {}, baked: !this.spec.fitAtLoad && !!fit }
    this.fit = fit && fit.core <= FIT_MAX_CORE ? fit : null
    if (this.fit) this.floor = (bake && !this.spec.fitAtLoad && bakedFloor(scene, bake)) || this.floorFor(scene, this.fit, init)
    if (this.fit) this.dragBiteSetup(scene, this.fit, geo)
    if (this.floor) { this.pelvis = regionPoints(this.floor.mesh, /Hips$/); this.face = regionPoints(this.floor.mesh, /(Head|Neck)$/); this.shins = [regionPoints(this.floor.mesh, /LeftLeg$/), regionPoints(this.floor.mesh, /RightLeg$/)]; this.feet = [regionPoints(this.floor.mesh, /Left(Foot|ToeBase)$/), regionPoints(this.floor.mesh, /Right(Foot|ToeBase)$/)]; this.looseBones() }
    this.pose()
    this.arms.ok = false; this.arms.t = Infinity
    scene.updateMatrixWorld(true)
  }

  /** The bite stain on the dragged pose (12.7: a fed body keeps it in the hands): the strip where the fitted
   *  skeleton's neck lies in the dragged mesh's frame, sharing the lying strip's material. */
  private dragBiteSetup(scene: THREE.Object3D, fit: DragFit, dragGeo: THREE.BufferGeometry | null) {
    const neck = this.bite?.parent, hips = fit.bones[0]
    if (!this.bite || !neck) return
    this.pose()
    for (let i = 1; i < fit.bones.length; i++) fit.bones[i].quaternion.copy(fit.q[i])
    scene.updateMatrixWorld(true)
    const m = new THREE.Matrix4().copy(hips.matrixWorld).invert().multiply(neck.matrixWorld).premultiply(fit.hips)
    // the strip as the skin carries it in the fitted pose, then laid onto the dragged pose's skin (hugSurface; art
    // review of 4b449e7b: rigid on the neck, it stood off as a thin red card)
    this.followSkin()
    const g = this.bite.geometry.clone().applyMatrix4(m)
    const d = new THREE.Mesh(dragGeo ? hugSurface(g, dragGeo) : g, this.bite.material)
    d.name = 'fang-bite-stain-dragged'
    d.matrixAutoUpdate = false
    d.frustumCulled = false
    d.visible = false
    this.dragBody.add(d)
    this.dragBite = d
    this.pose()
  }

  /** The floor points to check per frame (lowCandidates): of all the body's points no arm moves, the lowest lying, in
   *  the dragged pose and three poses between (the two poses' feet lined up as at the let-go; `init`: the lying frame
   *  into the dragged one), each also tilted as the drag pitches it (head up, the feet down) and rolled a little. */
  private floorFor(scene: THREE.Object3D, fit: DragFit, init: THREE.Matrix4): { mesh: THREE.SkinnedMesh; idx: Int32Array } | null {
    const fl = floorPoints(scene, Infinity)
    if (!fl) return null
    const hips = fit.bones[0], par = hips.parent!, B = this.bl, v = V()
    this.pose()
    scene.updateMatrixWorld(true)
    hips.matrixWorld.decompose(B.pL, B.qL, B.sL)
    B.m.copy(init).invert().multiply(fit.hips).decompose(B.pD, B.qD, B.sD)
    B.inv.copy(par.matrixWorld).invert()
    // "down" for each tilt: about the axis across the body (the drag's pitch, either way) and along it (a roll)
    const feet = V().set(Math.sin(this.yaw0), 0, Math.cos(this.yaw0)), side = V().set(feet.z, 0, -feet.x)
    const downs = [[0, 0], [0.2, 0], [-0.2, 0], [0.45, 0], [-0.45, 0], [0.7, 0], [-0.7, 0], [0, 0.25], [0, -0.25]].map(([p, r]) =>
      V().set(0, -1, 0).applyAxisAngle(side, p).applyAxisAngle(feet, r))
    const heights: Float32Array[] = []
    for (const s of [0, 0.25, 0.5, 0.75, 1]) {
      this.pose()
      for (let i = 1; i < fit.bones.length; i++) fit.bones[i].quaternion.slerp(fit.q[i], s)
      B.m.compose(v.copy(B.pL).lerp(B.pD, s), new THREE.Quaternion().copy(B.qL).slerp(B.qD, s), B.sL).premultiply(B.inv)
      B.m.decompose(hips.position, hips.quaternion, B.sD)
      hips.updateMatrixWorld(true)
      const pts = Array.from(fl.idx, (i) => fl.mesh.getVertexPosition(i, V()).applyMatrix4(fl.mesh.matrixWorld))
      for (const d of downs) heights.push(Float32Array.from(pts, (p) => -p.dot(d))) // height along -d: lowest first
    }
    return { mesh: fl.mesh, idx: lowCandidates(fl.idx, heights) }
  }

  /** How close the fitted skeleton came to the dragged pose (RMS m; Infinity: none used): tests, the review harness. */
  get fitRms(): number { return this.fit?.rms ?? Infinity }
  /** The fit as tried (used or not): its RMS, share within 5 cm and time (ms): the review harness. */
  fitInfo: { rms: number; core: number; within: number; ms: number; perBone: Record<string, number>; baked: boolean } = { rms: Infinity, core: Infinity, within: 0, ms: 0, perBone: {}, baked: false }

  /** `url` the lying body (a character), `dragUrl` the dragged pose (characters/bodies/, optional). A dragged pose
   *  that fails to load leaves the rig without one (the drag / cover show the lying body), never no victim at all. */
  static async load(url: string, spec: VictimSpec, dragUrl?: string, loader: VictimLoader = new GLTFLoader()): Promise<VictimRig> {
    const [g, d] = await Promise.all([loader.loadAsync(url), dragUrl ? loader.loadAsync(dragUrl).catch(() => null) : Promise.resolve(null)])
    return new VictimRig(g.scene, g.animations, spec, d?.scene)
  }

  /** A button started: shows the body for its kind (`len` = the clip's seconds); a feed starts on a fresh body, a new
   *  drag or cover shows one never fed on (its own colours); the body in his hands, or grabbed, keeps its look. */
  start(button: string, len: number, actor?: THREE.Object3D, clip?: THREE.AnimationClip | null) {
    const was = this.show.kind, wasHeld = this.held && was !== null, wasActive = this.show.active
    const k = this.show.start(button)
    this.object.visible = !!k
    this.grabbing = false
    // the grab: the body lies where it is until his hands close on its wrists, then it is in the hands (step 6 review)
    if (button === GRAB && k === 'drag' && (was === 'drop' || was === 'feed') && this.placed && !this.held && this.lyingGrip()) {
      this.grabbing = true
      this.t = 0; this.len = len; this.grabAt = Math.max(0, len - RELEASE_S.drop)
      this.follow.yaw = NaN; this.follow.grip0 = true
      this.armsEase(0, 1, ARMS_UP_S, Math.max(0, this.grabAt - ARMS_UP_S))
      this.stain.visible = false
      return
    }
    if (k && !this.owns(button)) { // another clip: a drag lets go at once, a lying body stays as it is
      if (was === 'drag') { this.t = RELEASE_S.drop; this.placed = false; this.held = false }
      return
    }
    // kneel -> feed -> rise (and Feed again where he knelt): one body, placed once, its drain carried on (step 4 review:
    // it jumped 19 cm at the drink and back at the rise, and popped out after the rise)
    if (k === 'feed' && was === 'feed' && this.placed && (wasActive || this.stillAt(actor))) { this.kneeling = button === 'feed-kneel'; this.rising = button === RISE; if (button !== RISE) this.rollIn(this.kneeling); return }
    // the rise out of a feed is always the same body, whatever came between (AS6 re-review: the feed's end came first
    // and he stood > 0.3 m off, so the rise placed a fresh body: full colour again and a few cm over, on its first frame)
    if (k === 'feed' && was === 'feed' && this.placed && button === RISE) { this.kneeling = false; this.rising = true; return }
    this.rising = false
    // Feed on a body he just let go of (Drag -> Feed: the graph drops it, then kneels): it stays where it fell, its
    // pose too, never placed again once seen (step 4 review round 2: it moved 42 cm two frames after it showed)
    if (k === 'feed' && was === 'drop' && this.placed && !this.held) {
      this.t = 0; this.len = len; this.fed = 0; this.kneeling = button === 'feed-kneel'; this.contact = null
      this.rollIn(this.kneeling)
      if (actor) this.turnIn(actor, this.kneeling) // across his front, its bite away from his back
      if (actor) { this.placedAt.x = actor.position.x; this.placedAt.z = actor.position.z } // the drink after the kneel: same body
      return
    }
    this.kneeling = button === 'feed-kneel'
    this.t = 0; this.len = len; this.fed = 0
    // a body from the hands (Drop body, the cover after a drag) is the same one: its stain, roll and pallor stay (live
    // bug: a fed body grabbed, then let go, lay in full colour)
    // and so is a fed or dropped body covered where it lies (12.7: the cover keeps the stain)
    if (!(wasHeld && (k === 'drag' || k === 'drop' || k === 'cover')) && !(k === 'cover' && (was === 'feed' || was === 'drop'))) this.freshBody()
    if (k === 'feed' && button !== RISE) this.rollIn(this.kneeling)
    // Drag body -> Drag hold -> Drop body: one drag, its trailing state carried on (no snap of the feet at a change)
    if (!(wasHeld && (k === 'drag' || k === 'drop' || k === 'cover'))) { this.follow.yaw = NaN; this.follow.grip0 = true; this.hasLetGo = false }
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
  hide() { this.show.hide(); this.object.visible = false; this.grabbing = false; this.endSwap() }
  /** Out through other controls (step 4 review: no pop out): in the hands, or lying after a drop or a feed. */
  get stays() { return this.show.stays }
  /** How drained the body looks (0 fresh .. 1): tests. */
  get drained(): number { return this.drain.uDrain.value }
  /** See VictimShow.keepsOn. */
  keepsOn(control: boolean) { return this.show.keepsOn(control) }
  /** In the hands of a drag (Drag body / Drag hold): leaving it goes through Drop body, so no control hides it. */
  get dragging() { return this.show.kind === 'drag' }

  /** A body lying where it fell or was fed on (not in the hands, not being buried): the grab and a kneel go to it. */
  get lying(): boolean {
    const k = this.show.kind
    return this.object.visible && this.placed && !this.held && !this.grabbing && (k === 'drop' || k === 'feed')
  }

  /** Where the lying body's wrists are, over its head as the drag holds them (the grip, x / z) and which way its feet
   *  lie (`fx`, `fz`): from the let-go that laid it, or from the body itself (a fed one). Kept as the let-go for the
   *  grab, so a grab cut short lays it back exactly there. False with no lying body. */
  private lyingGrip(): boolean {
    if (!this.placed || !this.dragMeasure) return false
    if (!this.hasLetGo) {
      const a = this.body.rotation.y + this.yaw0, fx = Math.sin(a), fz = Math.cos(a)
      this.body.updateMatrixWorld(true)
      const mid = new THREE.Box3().setFromObject(this.body).getCenter(V())
      const off = V().copy(this.dragMid).applyQuaternion(dragQuat(new THREE.Quaternion(), Math.atan2(-fz, fx), 0))
      this.letGo.x = mid.x; this.letGo.z = mid.z; this.letGo.dx = fx; this.letGo.dz = fz
      this.letGo.gx = mid.x - off.x; this.letGo.gz = mid.z - off.z
      this.hasLetGo = true
    }
    return true
  }

  /** The grab's spot: the lying body's grip (x / z) and its feet direction (fx / fz). False with no body to grab. */
  grabSpot(out: { x: number; z: number; fx: number; fz: number }): boolean {
    if (!this.lying || !this.lyingGrip()) return false
    out.x = this.letGo.gx; out.z = this.letGo.gz; out.fx = this.letGo.dx; out.fz = this.letGo.dz
    return true
  }

  /**
   * Feeding on the lying body (step 6 review: after a drag he knelt where he stood, 50 cm short of it): where his hips
   * go (x / z, into `out`) for the drink's mouth to come down on its neck, facing as he faces; `clip` is the drink.
   * The feed's own placement (AHEAD, the clip's contact frame) in reverse. False with no lying body.
   */
  feedHips(actor: THREE.Object3D, clip: THREE.AnimationClip, out: XZ): boolean {
    if (!this.lying || !this.b.neck) return false
    const ct = contactOf(actor, clip, 'feed')
    if (!ct) return false
    actor.updateMatrixWorld(true)
    const fwd = V().setFromMatrixColumn(actor.matrixWorld, 2).setY(0).normalize(), right = V().set(fwd.z, 0, -fwd.x)
    this.body.updateMatrixWorld(true)
    const neck = this.b.neck.getWorldPosition(V())
    const root = this.bitePoint(neck) // the bite (12.7): his root where the drink holds his snout on its bite point
      ? neck.sub(biteTarget(actor, V())).add(actor.getWorldPosition(V())).setY(0)
      : neck.addScaledVector(fwd, -(ct.ahead + AHEAD.feed)).addScaledVector(right, -ct.side)
    this.placedAt.x = root.x; this.placedAt.z = root.z // Feed again from there: the same body
    out.x = root.x + fwd.x * ct.hips + right.x * ct.hipsSide
    out.z = root.z + fwd.z * ct.hips + right.z * ct.hipsSide
    return true
  }

  /** The body's middle on the ground (world, `out`) while it is out: in the hands or lying; null otherwise. The camera
   *  frames it with the creature (step 6 review: it ran off the bottom of the view). */
  focus(out: THREE.Vector3): THREE.Vector3 | null {
    const k = this.show.kind
    if (!this.object.visible || !k || k === 'cover') return null
    if (this.held) return out.set(this.letGo.x, this.dragBody.position.y, this.letGo.z)
    return this.placed ? out.copy(this.centre) : null
  }

  /** The body's kind for `button` (undefined: not one of its own). */
  kindOf(button: string) { return this.spec.buttons[button] }

  /** Whether `button` is one of the body's own (feed / drag / cover). */
  owns(button: string) { return button in this.spec.buttons }

  /** The dragged pose's group (tests, the review harness). */
  get dragged(): THREE.Object3D { return this.dragBody }

  /** Whether the body is on show (the scene's tests and the review harness). */
  get shown() { return this.object.visible }

  private pose() { for (const [o, q] of this.rest) o.quaternion.copy(q); for (const [o, p] of this.restP) o.position.copy(p) }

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
    this.step(dt, actor)
    if (this.onSkin && this.bite?.visible && this.body.visible && this.object.visible) { this.body.updateMatrixWorld(true); this.followSkin() } // the strip on the skin as it lies now
  }

  private step(dt: number, actor: THREE.Object3D) {
    const kind = this.show.kind
    if (!kind) { this.object.visible = false; return }
    this.t += dt
    // the bite (12.7): grows while he drinks, then dries, the drag and the cover included
    const feeding = kind === 'feed' && this.show.active && !this.kneeling && !this.rising
    if (feeding) { this.biteS.fed += dt; this.biteS.since = 0 } else if (this.biteS.fed > 0) this.biteS.since += dt
    this.biteShow()
    const { a, b, c, n, g } = this.s
    actor.updateMatrixWorld(true)
    this.bonesFor(actor)
    const head = this.head, lh = this.lh, rh = this.rh
    if (!head || !lh || !rh) return
    const hands = a.setFromMatrixPosition(lh.matrixWorld).add(b.setFromMatrixPosition(rh.matrixWorld)).multiplyScalar(0.5)
    const fwd = c.setFromMatrixColumn(actor.matrixWorld, 2).setY(0).normalize()
    const ground = b.setFromMatrixPosition(actor.matrixWorld).y
    const wasHeld = this.held, lyingShown = this.body.visible && this.placed
    this.held = (this.grabbing ? this.t >= this.grabAt : heldAt(kind, this.t)) && this.dragMeasure !== null
    // the hands close on a lying body (the grab) or let it go: the two poses cross-fade, never swap in a frame
    if (this.fit && this.held && !wasHeld && lyingShown) { this.swap.t = 0; this.swap.toHeld = true; this.swap.low0 = Infinity }
    else if (this.fit && !this.held && wasHeld && kind !== 'drag') { this.swap.t = 0; this.swap.toHeld = false; this.swap.low0 = Infinity }
    this.dragBody.visible = this.held
    this.body.visible = !this.held && (kind !== 'drag' || this.grabbing) // no dragged pose: nothing in the hands
    this.swapStep(dt)
    if (this.held) {
      this.dragAt(this.easedGrip(this.hands ? gripAt(this.hands, g) : g.copy(hands), actor, kind !== 'drag', dt), fwd, ground, dt)
      this.stain.visible = false
      this.rollStep(dt)
      this.blendStep()
      return
    }
    if (this.grabbing) { this.armsStep(dt); this.rollStep(dt); this.unsink(dt, false); this.blendStep(); return } // lying where it is, its arms going up for his hands
    if (kind === 'drag') return
    // once: lies still from here on (only the cover's sink moves it)
    const lg = !this.placed && kind !== 'feed' && this.hasLetGo ? this.letGo : null
    if (lg) { // the dragged pose's place: same footprint centre, feet the same way, no jump at the swap
      this.placed = true
      this.body.rotation.y = Math.atan2(lg.dx, lg.dz) - this.yaw0
      this.body.position.set(0, ground, 0)
      this.armPoses(n.set(lg.dx, 0, lg.dz))
      this.body.updateMatrixWorld(true)
      const mid = new THREE.Box3().setFromObject(this.body).getCenter(g)
      this.body.position.set(lg.x - mid.x, ground, lg.z - mid.z)
      this.base.copy(this.body.position); this.sunk = this.sinkTo = 0
      this.centre.set(lg.x, ground, lg.z)
      this.armsEase(1, 0, ARMS_S) // from over its head, as the hands held it, down to its sides
    }
    if (!this.placed && kind === 'feed' && this.bite) { // the bite (12.7): across his front, its bite on his snout
      this.placed = true
      this.placedAt.x = actor.position.x; this.placedAt.z = actor.position.z
      this.layBite(actor, fwd, ground)
    }
    if (!this.placed) {
      this.placed = true
      this.placedAt.x = actor.position.x; this.placedAt.z = actor.position.z
      this.body.rotation.y = Math.atan2(fwd.x, fwd.z) - this.yaw0
      this.body.position.set(0, ground, 0)
      this.armPoses(fwd)
      this.body.updateMatrixWorld(true)
      const neck0 = (this.b.neck ?? this.body).getWorldPosition(n)
      const root = actor.getWorldPosition(this.s.c2), right = this.s.r.set(fwd.z, 0, -fwd.x)
      const ct = this.contact
      const at = ct ? g.copy(root).addScaledVector(fwd, ct.ahead).addScaledVector(right, ct.side) : kind === 'feed' ? head.getWorldPosition(g) : hands.setY(ground)
      const ahead = AHEAD[kind]
      this.body.position.set(at.x - neck0.x + fwd.x * ahead, ground, at.z - neck0.z + fwd.z * ahead)
      this.clearLegs(actor, fwd, ct?.legs)
      this.base.copy(this.body.position); this.sunk = this.sinkTo = 0
      new THREE.Box3().setFromObject(this.body).getCenter(this.centre).setY(ground)
    }
    this.armsStep(dt)
    this.rollStep(dt)
    this.turnStep(dt)
    if (kind === 'feed') this.unsink(dt, feeding || this.kneeling) // the drink is over: back up onto the ground
    if (feeding && this.ground && !this.groundLaid) this.layGround(ground)
    this.blendStep()
    if (feeding) this.fed += dt
    if (kind === 'cover') this.body.position.y = this.base.y - sinkAt(this.t, this.len, this.depth)
    // the drained look over the first half of the feed (fresh at its start, fully drained, hands too, for the second
    // half the owner watches: round 3); a body never fed keeps its colours
    this.drainKept = this.drain.uDrain.value = Math.max(this.drainKept, drainAt(this.fed, Math.max(0.5, this.len * 0.5)))
    this.body.updateMatrixWorld(true)
    this.stain.visible = !this.bite && this.drainKept > 0
    if (this.stain.visible && this.b.neck) this.body.worldToLocal(this.b.neck.getWorldPosition(this.stain.position).add(n.set(0, STAIN_UP, 0)))
    if (kind === 'cover' && this.t >= this.len) this.object.visible = false // nothing remains
  }

  /** Lays the body for the bite (12.7): on its back across his front, feet to his left, turned (biteYaw) so its stain runs away from him, and
   *  moved so its bite point is where the drink holds his snout (biteTarget). It stays on the ground: a bite point
   *  higher than his snout (the hero's propped head) is lowered at most BITE_SINK. Once per feed. */
  private layBite(actor: THREE.Object3D, fwd: THREE.Vector3, ground: number) {
    const left = this.s.r.set(fwd.z, 0, -fwd.x) // his +X: his left
    this.body.rotation.y = Math.atan2(left.x, left.z) - this.yaw0
    this.body.position.set(0, ground, 0)
    this.armPoses(left)
    this.biteYawFor(fwd) // laid out in the pose it drinks in (fed-on), then back to where the roll is
    this.body.updateMatrixWorld(true)
    const at = this.bitePoint(this.s.n)!, to = biteTarget(actor, this.s.g)
    const dy = Math.max(-BITE_SINK, Math.min(0, to.y - at.y))
    this.body.position.set(to.x - at.x, ground + dy, to.z - at.z)
    this.sunk = this.sinkTo = -dy
    this.rollAt(this.roll.u)
    this.base.copy(this.body.position)
    this.body.updateMatrixWorld(true)
    new THREE.Box3().setFromObject(this.body).getCenter(this.centre).setY(ground)
  }

  /**
   * The dragged pose as the game draws it (fangDrag.ts DragView.draw, same maths): the grip at the (eased) hand
   * anchor `at`; the feet direction easing after his facing (it lags on a corner, then falls in
   * behind); pitched about the grip so its far end rests on the ground. Scratch only.
   */
  /** The grip as the game eases it (fangDrag.ts DragView.draw, easeGrip; feedback 2026-12-20: pinned to hide-drag's
   *  palm surge the body bounced once a loop): `at` (world, the palms) eased in his frame, back into `at`. */
  private easedGrip(at: THREE.Vector3, actor: THREE.Object3D, letGo: boolean, dt: number): THREE.Vector3 {
    const f = this.follow, inv = f.frame.copy(actor.matrixWorld).invert()
    at.applyMatrix4(inv)
    if (f.grip0) { f.grip.copy(at); f.gripMid.copy(at); f.grip0 = false }
    else easeGrip(f.grip, f.gripMid, at, dt, letGo ? DRAG.gripTauLetGo : DRAG.gripTau)
    return at.copy(f.grip).applyMatrix4(actor.matrixWorld)
  }

  private dragAt(at: THREE.Vector3, fwd: THREE.Vector3, ground: number, dt: number) {
    const f = this.follow, pose = this.dragMeasure!
    f.yaw = easeAngle(f.yaw, yawOfDir(fwd.x, fwd.z), dt, DRAG.yawTau)
    let y = at.y
    f.pitch = solvePitch(y, pose, ground)
    // the far end rests on the ground (the pitch); when the hands come lower than the body can lie (the grab, the
    // let-go), the grip stays above them rather than the body going under, and the pitch is solved again for the
    // raised grip: lifted on the first pitch, the whole body floated by his kneeling hands at the grab of a fed body
    // and its legs rose 30-50 cm at the let-go (live bug on 88e23850). A dozen rounds settle it (~10 underside points each).
    for (let k = 0; k < 12; k++) {
      const up = ground - DRAG.sink - lowest(this.hull, f.pitch)
      if (up <= y + 1e-4) break
      y = up
      f.pitch = solvePitch(y, pose, ground)
    }
    y = Math.max(y, ground - DRAG.sink - lowest(this.hull, f.pitch))
    this.dragBody.position.set(at.x, y, at.z)
    dragQuat(this.dragBody.quaternion, f.yaw, f.pitch)
    // its footprint's centre on the ground and its feet direction: where the lying body goes at the let-go
    const mid = this.s.n.copy(this.dragMid).applyQuaternion(this.dragBody.quaternion)
    this.letGo.x = at.x + mid.x; this.letGo.z = at.z + mid.z; this.letGo.dx = Math.cos(f.yaw); this.letGo.dz = -Math.sin(f.yaw)
    this.letGo.gx = at.x; this.letGo.gz = at.z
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

  /** The rest pose with both arm poses kept (along its sides, `feet` the feet direction; over its head), left along. */
  private armPoses(feet: THREE.Vector3) {
    const b = this.b, q = this.arms
    this.pose()
    this.armsAlong(V().copy(feet).negate().setY(0.05).normalize(), 1) // over the head, toward the grip
    q.o[0].copy(b.la?.quaternion ?? q.o[0]); q.o[1].copy(b.ra?.quaternion ?? q.o[1])
    this.pose()
    this.armsAlong(feet)
    q.a[0].copy(b.la?.quaternion ?? q.a[0]); q.a[1].copy(b.ra?.quaternion ?? q.a[1])
    q.ok = !!(b.la && b.ra)
    q.t = Infinity
  }

  /** Eases the arms from `from` to `to` (0 along, 1 over the head) over `dur` s, `delay` s from now. */
  private armsEase(from: number, to: number, dur: number, delay = 0) {
    const q = this.arms
    if (!q.ok) return
    q.from = from; q.to = to; q.dur = dur; q.delay = delay; q.t = 0
    this.armsAt(from)
  }

  private armsAt(u: number) {
    const b = this.b, q = this.arms
    if (!b.la || !b.ra) return
    b.la!.quaternion.slerpQuaternions(q.a[0], q.o[0], u)
    b.ra!.quaternion.slerpQuaternions(q.a[1], q.o[1], u)
  }

  private armsStep(dt: number) {
    const q = this.arms
    if (!q.ok || q.t > q.delay + q.dur) return
    q.t += dt
    this.armsAt(q.from + (q.to - q.from) * smooth((q.t - q.delay) / q.dur))
  }

  /** The swap between the dragged pose and the lying body (SWAP_S): the skinned body alone, opaque, its bones
   *  blending from one pose to the other (blendStep); the dragged mesh comes back once it is fully in the hands. */
  private swapStep(dt: number) {
    const w = this.swap
    if (w.t === Infinity) return
    w.t += dt
    if (w.t >= SWAP_S) { this.endSwap(); return }
    this.dragBody.visible = false
    this.body.visible = true
  }

  private endSwap() {
    this.swap.t = Infinity
    if (this.blended) { this.blended = false; this.lyingPose(); this.body.updateMatrixWorld(true) }
  }

  /** The lying body's own pose (its rest, its arms where they are easing). */
  private lyingPose() {
    this.pose()
    if (this.arms.ok) this.armsAt(this.armsUp)
    this.rollAt(this.roll.u)
  }

  /** While the swap runs: the skinned body's bones `swapShare` of the way from lying to the fitted dragged pose (the
   *  hips' world from where they lie to where the dragged pose holds them, the rest turning in their joints). Only
   *  the skeleton's parents and the hips' subtree are updated, ~128 floor points read: under 1 ms on a real body (cto,
   *  step 6 review round 3). No allocation per frame. */
  private blendStep() {
    const f = this.fit, w = this.swap
    if (!f || w.t === Infinity) return
    const s = this.swapShare, hips = f.bones[0], par = hips.parent!, B = this.bl
    this.lyingPose()
    par.updateWorldMatrix(true, false) // the body's place this frame
    this.dragBody.updateWorldMatrix(true, false)
    B.m.multiplyMatrices(this.dragBody.matrixWorld, f.hips).decompose(B.pD, B.qD, B.sD)
    B.inv.copy(par.matrixWorld).invert()
    if (w.low0 === Infinity) { // the swap's first frame: each pose's lowest point, where it rests on the ground
      hips.updateMatrixWorld(true)
      w.low0 = this.lowest() - this.body.matrixWorld.elements[13] // the arms left out, it is the same all the swap
      this.endHeights(0, w.low0 + this.body.matrixWorld.elements[13])
      this.pelvisH = this.lowOf(this.pelvis) - this.lowest()
      for (let i = 1; i < f.bones.length; i++) f.bones[i].quaternion.copy(f.q[i])
      B.m.compose(B.pD, B.qD, B.sD).premultiply(B.inv)
      B.m.decompose(hips.position, hips.quaternion, B.sL)
      hips.updateMatrixWorld(true)
      this.endHeights(1, this.lowest())
      this.lyingPose()
    }
    const low0 = w.low0 + this.body.matrixWorld.elements[13]
    hips.updateMatrix()
    B.m.multiplyMatrices(par.matrixWorld, hips.matrix).decompose(B.pL, B.qL, B.sL) // the hips' lying world
    this.qL0.copy(B.qL)
    if (this.b.lul && this.b.rul) { this.lq[0].copy(this.b.lul.quaternion); this.lq[1].copy(this.b.rul.quaternion) }
    for (let i = 1; i < f.bones.length; i++) f.bones[i].quaternion.slerp(f.q[i], s)
    B.pL.lerp(B.pD, s); B.qL.slerp(B.qD, s)
    B.m.compose(B.pL, B.qL, B.sL).premultiply(B.inv)
    B.m.decompose(hips.position, hips.quaternion, B.sD)
    hips.updateMatrixWorld(true)
    // the dragged bake is thicker than the skin can bend to (its back sags onto the ground): fitted to its top, the
    // skin floated 15-25 cm over the ground (round 3). Its lowest point stays on the ground the whole way instead.
    // from where the dragged mesh's lowest point is (at the hand-over) to where the lying pose's is: no jump at either end
    const dl = this.dragLowest(), ground = s * dl + (1 - s) * low0
    this.holdLowest(ground)
    // each joint slerped from the one pose to the other (the hips rolling ~170 degrees, face up to face down) arcs
    // through a fold: the legs and the torso rose 30-50 cm over both poses, only the hips low (live check of
    // d2ff5b85); and the fit sits on the dragged bake's top, thicker than the skin (round 3), so her hips and skirt
    // floated 20-30 cm over the ground as one plank (art review of a32287d7). Held down (settle), the skirt turning
    // with her thighs.
    this.settle(ground, s, dl)
    hips.updateMatrixWorld(true)
    this.followThighs(this.qL0)
    this.holdLowest(ground)
    this.blended = true
  }
  /** Moves the blended hips (B.pL, B.qL) up or down so the lowest floor point is on `ground`. */
  private holdLowest(ground: number) {
    const B = this.bl, hips = this.fit!.bones[0]
    const dy = ground - this.lowest()
    if (Math.abs(dy) <= 1e-5) return
    B.pL.y += dy
    B.m.compose(B.pL, B.qL, B.sL).premultiply(B.inv)
    B.m.decompose(hips.position, hips.quaternion, B.sD)
    hips.updateMatrixWorld(true)
  }
  /** The legs' and the neck's roots and far ends (settle); the far ends' heights over the lowest point lying
   *  (`endH`), and where they are in the dragged pose (`endD`, x y z in the dragged mesh's frame: it moves with his
   *  hands over the blend), that pose's skin's lowest point over the dragged mesh's (`endC`). */
  private chains: [THREE.Object3D | undefined, THREE.Object3D | undefined][] = []
  private endH = new Float32Array(3)
  private endD = new Float32Array(9)
  private endC = 0
  private endHeights(at: 0 | 1, low: number) {
    const b = this.b, v = this.s.lo
    if (!this.chains.length) this.chains = [[b.lul, b.lf], [b.rul, b.rf], [b.neck ?? b.spine2, b.head]]
    if (at === 1) { this.bl.m.copy(this.dragBody.matrixWorld).invert(); this.endC = low - this.dragLowest() }
    for (let k = 0; k < this.chains.length; k++) {
      const e = this.chains[k][1]
      if (!e) continue
      if (at === 0) { this.endH[k] = e.matrixWorld.elements[13] - low; continue }
      v.setFromMatrixPosition(e.matrixWorld).applyMatrix4(this.bl.m)
      this.endD[3 * k] = v.x; this.endD[3 * k + 1] = v.y; this.endD[3 * k + 2] = v.z
    }
    if (at === 1) this.pelvisEnd()
  }
  /** The fitted pose's pelvis (its lowest point, in the dragged mesh's frame, `pelD`) brought down onto the dragged
   *  mesh's underside under it: fitted to a thick bake's top (her dress), it floated 20 cm over it. */
  private pelvisEnd() {
    const f = this.floor, idx = this.pelvis, D = this.pelD, v = this.s.lo, m = this.dragBody.matrixWorld.elements
    D[3] = 0
    if (!f || !idx.length || !this.fit) return
    // through the hips: the fitted hips are the dragged mesh's frame * fit.hips. A skinned vertex comes back through
    // bindMatrixInverse, set where the body last had its matrices updated (the let-go: 2 m back along the drag)
    const toDrag = this.bl.m2.multiplyMatrices(f.mesh.bindMatrixInverse, this.fit.bones[0].matrixWorld).invert().premultiply(this.fit.hips)
    let lo = Infinity
    for (let k = 0; k < idx.length; k++) {
      f.mesh.getVertexPosition(idx[k], v).applyMatrix4(toDrag)
      const y = m[1] * v.x + m[5] * v.y + m[9] * v.z
      if (y < lo) { lo = y; D[0] = v.x; D[1] = v.y; D[2] = v.z }
    }
    let under = profileAt(this.prof, D[0], D[2])
    if (under === Infinity) under = profileAt(this.prof, D[0], D[2], 3) // the fit's pelvis can be off the bake's to one side
    if (under === Infinity) return
    // how far it floats over the underside there, in the world, the skin's float over the dragged mesh's (endC) aside
    const float = m[5] * (D[1] - under) - this.endC
    if (float > 0.03 && m[5] > 1e-3) D[1] -= (float - 0.03) / m[5]
    D[3] = 1
  }
  private pelD = new Float32Array(4)
  /** The hips' children the fit leaves out (a skirt's, ribbons): they turn with the thighs, as cloth hanging over
   *  them does. Kept as they lie, rolled face down with the hips, her skirt stuck 30 cm into the ground under her and
   *  lifted the whole body off it, one plank (art review of a32287d7). */
  private loose: THREE.Object3D[] = []
  private looseBones() {
    const f = this.fit!, hips = f.bones[0], inFit = new Set<THREE.Object3D>(f.bones)
    this.loose = hips.children.filter((c) => (c as THREE.Bone).isBone && !inFit.has(c) && !/^prop_/.test(c.name))
  }
  /** Turns the loose bones (looseBones) with the thighs: by half of each thigh's world turn since lying, a third of
   *  the way back to the hips'. `qL0` is the
   *  hips' lying world turn; the thighs' lying local turns are in `lq`. No allocation. */
  private followThighs(qL0: THREE.Quaternion) {
    const b = this.b, B = this.bl, hips = this.fit!.bones[0]
    if (!this.loose.length || !b.lul || !b.rul) return
    hips.getWorldQuaternion(B.qa)
    const t = this.thighT
    // each thigh's world turn since lying: (hips now * thigh now) * (hips lying * thigh lying)^-1
    t[0].copy(B.qa).multiply(b.lul.quaternion).multiply(t[2].copy(qL0).multiply(this.lq[0]).invert())
    t[1].copy(B.qa).multiply(b.rul.quaternion).multiply(t[2].copy(qL0).multiply(this.lq[1]).invert())
    t[0].slerp(t[1], 0.5)
    // a third of the way back to the hips' own turn: with the thighs alone her hem rose 16 cm off the ground behind
    // her legs, with the hips alone it went 36 cm into it
    t[0].slerp(t[2].copy(B.qa).multiply(t[1].copy(qL0).invert()), 0.35)
    // a loose bone's local: hips now^-1 * turn * hips lying * its lying local
    B.qb.copy(B.qa).invert().multiply(t[0]).multiply(qL0)
    for (const o of this.loose) o.quaternion.premultiply(B.qb)
    hips.updateMatrixWorld(true)
  }
  private thighT = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()]
  private lq = [new THREE.Quaternion(), new THREE.Quaternion()]
  private qL0 = new THREE.Quaternion()
  /** The pelvis and the head samples (regionPoints); the pelvis's lowest point over the body's lowest, lying. */
  private pelvis: Int32Array = new Int32Array(0)
  private face: Int32Array = new Int32Array(0)
  private shins: Int32Array[] = [new Int32Array(0), new Int32Array(0)]
  private feet: Int32Array[] = [new Int32Array(0), new Int32Array(0)]
  private pelvisH = 0
  /** The lowest of `idx` on the skinned body now (world y; Infinity: none). No allocation. */
  private lowOf(idx: Int32Array): number {
    const f = this.floor
    if (!f || !idx.length) return Infinity
    f.mesh.updateWorldMatrix(true, false)
    let lo = Infinity
    for (let k = 0; k < idx.length; k++) lo = Math.min(lo, f.mesh.getVertexPosition(idx[k], this.s.lo).applyMatrix4(f.mesh.matrixWorld).y)
    return lo
  }
  /** The blend held down where the poses lie (no allocation):
   *  - the pelvis no higher over the ground than lying, blended to the dragged pose's on its underside (pelvisEnd);
   *  - each foot at its two poses' heights there, blended (the dragged pose's as the hands hold it now);
   *  - the head no higher than its two poses' heights, its face not into the ground.
   *  The chest is left to rise as the dragged pose lifts it by the collar. */
  private settle(ground: number, s: number, dl: number) {
    const B = this.bl, hips = this.fit!.bones[0]
    let down = 0
    if (this.pelD[3]) {
      const m = this.dragBody.matrixWorld.elements, D = this.pelD
      const over = this.lowOf(this.pelvis) - (ground + (1 - s) * this.pelvisH + s * (m[1] * D[0] + m[5] * D[1] + m[9] * D[2] + m[13] - this.endC - dl))
      if (over > 1e-3 && over < Infinity) {
        B.pL.y -= over; down = over
        B.m.compose(B.pL, B.qL, B.sL).premultiply(B.inv)
        B.m.decompose(hips.position, hips.quaternion, B.sD)
        hips.updateMatrixWorld(true)
      }
    }
    for (let k = 0; k < 2; k++) { // each foot no higher than its target, and back up by what the pelvis came down
      const [r, e] = this.chains[k], top = this.endTop(k, ground, s, dl)
      this.turnTo(r, e, top, false)
      if (e && down > 0 && e.matrixWorld.elements[13] < top - 1e-3) this.turnTo(r, e, Math.min(top, e.matrixWorld.elements[13] + down), true)
      // its knee not into the ground: the pelvis held down, his bent knee went under and lifted him 25 cm
      const knee = k ? this.b.rl : this.b.ll, under = ground - this.lowOf(this.shins[k])
      if (knee && under > 1e-3 && under < Infinity) this.turnTo(r, knee, knee.matrixWorld.elements[13] + under, true)
      // its boot not into the ground either: turned down onto its target, the man's boot went 3 cm under and lifted him
      // (the last tenth eases back onto the fit's, where the dragged mesh takes over)
      for (let i = 0; i < 2; i++) { // twice: the sole is not under the ankle, one turn leaves a little
        const sole = (ground - this.lowOf(this.feet[k])) * Math.min(1, (1 - s) * 10)
        if (e && sole > 5e-4 && sole < Infinity) this.turnTo(r, e, e.matrixWorld.elements[13] + sole, true)
      }
    }
    // turned down at the neck by the head bone alone, her face went into the ground and lifted the whole body
    // the head comes down with the pelvis (its dragged height is the fit's, before the pelvis was held down): aimed at
    // the fit's, the man's head rose 8 cm over its way through the grab, then sank to where the held pelvis left it.
    // The neck alone is too short a lever for that: then turned at the chest too. The last tenth eases back onto the
    // fit's, where the dragged mesh takes over.
    const c = this.chains[2], top = this.endTop(2, ground, s, dl) - down * Math.min(1, (1 - s) * 10)
    this.turnTo(c[0], c[1], top, false)
    if (c[1] && this.b.spine2 && c[0] !== this.b.spine2 && c[1].matrixWorld.elements[13] > top + 1e-3) this.turnTo(this.b.spine2, c[1], top, false)
    const under = ground - this.lowOf(this.face)
    if (c[1] && under > 1e-3 && under < Infinity) this.turnTo(c[0], c[1], c[1].matrixWorld.elements[13] + under, true)
  }
  /** Chain `k`'s far end's height there: its lying and dragged heights over the ground, blended `s` (the dragged one
   *  as his hands hold it now). */
  private endTop(k: number, ground: number, s: number, dl: number): number {
    const m = this.dragBody.matrixWorld.elements, D = this.endD
    return ground + (1 - s) * this.endH[k] + s * (m[1] * D[3 * k] + m[5] * D[3 * k + 1] + m[9] * D[3 * k + 2] + m[13] - this.endC - dl)
  }
  /** Turns `r` about itself, in the world, so `e` (below it) is at height `y` (`both`), or no higher. */
  private turnTo(r: THREE.Object3D | undefined, e: THREE.Object3D | undefined, y: number, both: boolean) {
    if (!r || !e || !r.parent) return
    const B = this.bl, d = this.s.lo, n = B.sD, ey = e.matrixWorld.elements[13]
    if (ey <= y + 1e-3 && (!both || ey >= y - 1e-3)) return
    const rm = r.matrixWorld.elements
    d.set(e.matrixWorld.elements[12] - rm[12], ey - rm[13], e.matrixWorld.elements[14] - rm[14])
    const len = d.length(), flat = Math.hypot(d.x, d.z)
    if (len < 1e-4) return
    const dy = Math.min(len, Math.max(-len, y - rm[13])), h = Math.sqrt(Math.max(0, len * len - dy * dy))
    if (flat > 1e-6) n.set((d.x / flat) * h, dy, (d.z / flat) * h); else n.set(h, dy, 0)
    B.qa.setFromUnitVectors(d.divideScalar(len), n.divideScalar(len)) // the turn, in the world
    r.parent.getWorldQuaternion(B.qb)
    r.quaternion.premultiply(B.qb).premultiply(B.qa).premultiply(B.qb.invert()) // parent^-1 * turn * parent * local
    r.updateMatrixWorld(true)
  }
  /** The dragged mesh's lowest point now (world y): its underside's lowest at its pitch (exact: dragAt's yaw and
   *  pitch only). No allocation. */
  private dragLowest(): number {
    if (!this.dragMesh) return this.base.y
    return this.dragBody.matrixWorld.elements[13] + lowest(this.hull, this.follow.pitch)
  }
  /** The lowest of the floor points now (world y; matrices up to date). No allocation. */
  private lowest(): number {
    const f = this.floor
    if (!f) return 0
    f.mesh.updateWorldMatrix(true, false)
    let lo = Infinity
    for (let k = 0; k < f.idx.length; k++) lo = Math.min(lo, f.mesh.getVertexPosition(f.idx[k], this.s.lo).applyMatrix4(f.mesh.matrixWorld).y)
    return lo
  }
  private bl = { m: new THREE.Matrix4(), inv: new THREE.Matrix4(), pL: V(), qL: new THREE.Quaternion(), sL: V(), pD: V(), qD: new THREE.Quaternion(), sD: V(),
    qa: new THREE.Quaternion(), qb: new THREE.Quaternion(), m2: new THREE.Matrix4() }

  /** The cross-fade's share of the dragged pose (0..1; 1 with none under way): tests. */
  get swapShare(): number {
    const w = this.swap
    if (w.t === Infinity) return this.held ? 1 : 0
    const k = smooth(w.t / SWAP_S)
    return w.toHeld ? k : 1 - k
  }

  /** How far the lying body's arms are up over its head (0 along its sides .. 1): tests. */
  get armsUp(): number {
    const q = this.arms
    if (!q.ok || q.t === Infinity) return 0
    return q.from + (q.to - q.from) * smooth((q.t - q.delay) / q.dur)
  }

  /** Feed and cover: the arms laid along the body toward the feet, so the creature's knees and legs stay clear. */
  private armsAlong(fwd: THREE.Vector3, k = 0.7) {
    const b = this.b
    for (const [arm, hand] of [[b.la, b.lh], [b.ra, b.rh]] as const) if (arm && hand) aim(arm, hand, V().copy(fwd).setY(k < 1 ? -0.15 : fwd.y).normalize(), k)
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
