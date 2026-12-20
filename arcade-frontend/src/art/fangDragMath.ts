// Of Fire and Fang F6: the dragged body's anchor maths (G3-G5), shared by the game's drag (arcade-frontend/src/games/
// fangDrag.ts) and the Menagerie's travelling drag (menagerieVictim.ts, feedback 2026-12-19 step 3), so the body trails
// and pitches the same in both. The original is this file; arcade-frontend/src/art/fangDragMath.ts is a
// byte-identical copy (scripts/tests/test_shared_art.sh checks it, and that DRAG_SPEED / DRAG_TURN_DPS equal
// arcade-backend/arcade/games/fang_vampire.py). Pure maths, no allocation per call.
import * as THREE from 'three'

/** The drag's travel speed (m/s backward at playback rate 1: hide-drag's native speed) and the most the dragger turns
 *  (deg/s): the server's DRAG_SPEED / DRAG_TURN_DPS (fang_vampire.py N16). */
export const DRAG_SPEED = 1.0
export const DRAG_TURN_DPS = 270

/** The drag's numbers (A4 + G3/G4/G5). */
export const DRAG = {
  /** hide-drag's native speed (m/s backward) and its loop (s) */
  native: DRAG_SPEED, loop: 1.267,
  /** below this (m/s) the hold loop plays; turning faster than turnDps (deg/s) on the spot steps round at turnRate */
  still: 0.15, turnDps: 30, turnRate: 0.85,
  /** crossfade (s) between drag and hold */
  fade: 0.2,
  /** feedback 2026-12-20 (the body bounced every second or so): the grip's two cascaded eases toward the palms (s
   *  each; easeGrip) while held, and at the let-go (the hands lower it: followed closely) */
  gripTau: 0.35, gripTauLetGo: 0.04,
  /** how far the far end (hips / heels) sinks into the ground (m): never floats */
  sink: 0.01,
  /** the steepest pitch the ground solve may give (radians, ~57 degrees: the hands lowered to the ground at a let-go
   *  lay the body flat; a slope needs far less) */
  pitchMax: 1.0,
  /** how fast the drawn feet direction follows the body's (s): it swings out on a turn, then falls in behind */
  yawTau: 0.25,
  /** seconds into hide-cover / hide-release when the hands let go (A4 COVER_RELEASE_S, DROP_RELEASE_S) */
  release: { cover: 0.35, drop: 0.35 },
} as const

/** The four bones of the hand anchor: each hand joint and its middle finger's root (A4: the palm between them). */
export type Hands = [THREE.Object3D, THREE.Object3D, THREE.Object3D, THREE.Object3D]
export function handBones(root: THREE.Object3D): Hands | null {
  let l: THREE.Object3D | undefined, r: THREE.Object3D | undefined, lm: THREE.Object3D | undefined, rm: THREE.Object3D | undefined
  root.traverse((o) => {
    if (!l && /LeftHand$/.test(o.name)) l = o
    else if (!r && /RightHand$/.test(o.name)) r = o
    else if (!lm && /LeftHandMiddle1$/.test(o.name)) lm = o
    else if (!rm && /RightHandMiddle1$/.test(o.name)) rm = o
  })
  return l && r ? [l, r, lm ?? l, rm ?? r] : null
}
const _p = new THREE.Vector3()
/** G1: the hand anchor (world) into `out`: the midpoint of both palms. The bones' matrixWorld must be current. */
export function handAnchor(h: Hands, out: THREE.Vector3): THREE.Vector3 {
  out.set(0, 0, 0)
  for (const b of h) out.add(_p.setFromMatrixPosition(b.matrixWorld))
  return out.multiplyScalar(0.25)
}

/** Feedback 2026-12-20 (the dragged body bounced every second or so): hide-drag's palms surge ~5 cm along the drag
 *  and snap back once a loop (1.27 s), and the body was pinned to them (with a 2 cm lift on each pull on top: gone).
 *  The grip now follows the palms through two cascaded eases of `tau` s each, `mid` the first stage, `cur` the drawn
 *  grip; given in the dragger's own frame they never lag his walk or turn. The loop's surge shrinks to a few mm and its
 *  snap is gone, while a held pose change (the grab, the hold, the let-go) still carries the body. No allocation. */
export function easeGrip(cur: THREE.Vector3, mid: THREE.Vector3, target: THREE.Vector3, dt: number, tau: number): THREE.Vector3 {
  const k = 1 - Math.exp(-Math.max(0, dt) / tau)
  mid.lerp(target, k)
  return cur.lerp(mid, k)
}

/** A drag pose's measures (local, metres): the grip's height over the lowest point, where along +X the body rests on
 *  the ground (the mean x of its lowest 5 cm: hips and heels), and its footprint's middle along +X. */
export interface DragPose { grip: number; contactX: number; midX: number }
export function dragPose(geo: THREE.BufferGeometry): DragPose {
  const p = geo.getAttribute('position')
  let minY = Infinity, minX = Infinity, maxX = -Infinity
  for (let i = 0; i < p.count; i++) { minY = Math.min(minY, p.getY(i)); minX = Math.min(minX, p.getX(i)); maxX = Math.max(maxX, p.getX(i)) }
  let sx = 0, n = 0
  for (let i = 0; i < p.count; i++) if (p.getY(i) < minY + 0.05) { sx += p.getX(i); n++ }
  return { grip: -minY, contactX: Math.max(0.3, n ? sx / n : maxX * 0.6), midX: (minX + maxX) / 2 }
}

/** G5: the pitch (radians about the pose's local Z, at the grip) that rests its far end (contactX along +X, `grip` below
 *  the origin) on the ground at `groundY` - DRAG.sink when the grip is held at `originY`. */
export function solvePitch(originY: number, pose: DragPose, groundY: number): number {
  // the far end (contactX, -grip) turned by p sits at contactX sin p - grip cos p = R sin(p - al) under the grip
  const R = Math.hypot(pose.contactX, pose.grip), al = Math.atan2(pose.grip, pose.contactX)
  const want = groundY - DRAG.sink - originY
  const p = al + Math.asin(Math.max(-1, Math.min(1, want / R)))
  return Math.max(-DRAG.pitchMax, Math.min(DRAG.pitchMax, p))
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
/** Eases an angle toward `target` the short way round, with time constant `tau` (s). */
export function easeAngle(cur: number, target: number, dt: number, tau: number): number {
  if (!Number.isFinite(cur)) return target
  return wrap(cur + wrap(target - cur) * (1 - Math.exp(-Math.max(0, dt) / tau)))
}
/** The scene yaw (rotation.y) that turns a pose's +X onto the feet of a body whose row faces `bodyA` degrees (the
 *  server: body a = vampire a + 180, head toward the hands, so the feet point along the vampire's facing). */
export const feetYaw = (bodyA: number) => wrap(((bodyA + 180) * Math.PI) / 180)
/** The scene yaw of a direction (dx, dz): rotation.y that turns +X onto it. */
export const yawOfDir = (dx: number, dz: number) => Math.atan2(-dz, dx)

const _q = new THREE.Quaternion(), _e = new THREE.Euler(), ONE = new THREE.Vector3(1, 1, 1)
/** The pose's rotation: +X yawed onto the feet, pitched about the grip. */
export function dragQuat(out: THREE.Quaternion, yaw: number, pitch: number): THREE.Quaternion {
  return out.setFromEuler(_e.set(0, yaw, pitch, 'YZX'))
}
/** The instance matrix: the grip at `at`, +X yawed onto the feet, pitched about the grip. */
export function dragMatrix(out: THREE.Matrix4, at: THREE.Vector3, yaw: number, pitch: number): THREE.Matrix4 {
  return out.compose(at, dragQuat(_q, yaw, pitch), ONE)
}
