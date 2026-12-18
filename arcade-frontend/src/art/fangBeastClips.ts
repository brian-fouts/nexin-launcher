// Of Fire and Fang's creature clips made on each creature's own procedural-animals rig (art brief 8.2; never a Mixamo
// human clip on a beast). Shared by the Menagerie and the game (arcade-frontend/src/art/fangBeastClips.ts is a copy:
// edit here, then copy; scripts/tests/test_shared_art.sh checks).
//
// - die (owner 2026-12-18: "the bear laying down looks more like floating in a wall sit position"): the library's death
//   slumps and rolls the body onto its side, but it leaves the legs stiff and sticking straight out from the body, the
//   upper pair held up in the air. `installDie` adds a leg layer on top of it: as the body settles, every leg goes slack
//   (gently bent at the elbow/knee, wrist/hock and paw, forelegs a little forward and hind legs back, the four staggered),
//   and gravity lays it down: each leg swings about its shoulder/hip until its lowest joint rests on the ground, so the
//   upper legs drape down in front of the lower ones. The boar kicks once with its hind legs on the way down (8.2). The
//   carcass is this end pose.
// - boar attack (owner 2026-12-18: "the boar attack is more of a charge. it will get used once and then there will be
//   no more distance to close."): the library's boar attack runs ~6 m. `GORE` is an in-place tusk hook for melee range
//   that loops: feet planted, shoulders drop and the head goes down, then the tusks hook up with a head flick, the
//   body recoils and returns to the stand, bristles and ears up the whole time.
import * as THREE from 'three'
import type { Animal } from 'procedural-animals'

export type ClipKind = 'bear' | 'boar' | 'wolf'

/** The leg chains (bone names, shoulder/hip to paw). */
export const LEG_CHAINS = (['L', 'R'] as const).flatMap((s) => [
  { fore: true, bones: ['humerus', 'radius', 'metacarpus', 'fpaw'].map((b) => b + s) },
  { fore: false, bones: ['femur', 'tibia', 'metatarsus', 'hpaw'].map((b) => b + s) },
])

/** A slack leg, per segment (upper, lower, foot; paw flex last), in degrees from the belly direction toward the head
 *  (+) or the tail (-). Forelegs: upper arm back, forearm forward (a soft elbow), the wrist and paw a little curled.
 *  Hind legs: thigh forward, shin back (a soft knee), the hock and paw a little flexed. `lower`/`upper`: added to each
 *  segment for the leg on the ground side and the one on top, so the pairs don't lie stacked. */
export const SLACK = {
  fore: [-12, 22, 8, -35],
  hind: [22, -28, -8, 30],
  lower: { fore: 14, hind: -6 },
  upper: { fore: -8, hind: 10 },
} as const

/** Seconds into the death clip over which the legs go slack (the library rolls the body by ~0.8 s). */
export const SLACK_FROM = 0.3
export const SLACK_TO = 1.25
/** The boar's kick (8.2: "rolls onto its side, legs kick once"): seconds, and the hind legs' swing in degrees. */
export const KICK = { at: 0.95, dur: 0.45, deg: 34 }
/** Height of the paw bone over the ground when the paw rests on it (m: the paw's half thickness; standing value). */
export const PAW_H: Readonly<Record<ClipKind, number>> = { bear: 0.1, boar: 0.06, wolf: 0.036 }

const smooth = (a: number, b: number, t: number) => { const x = Math.min(1, Math.max(0, (t - a) / (b - a))); return x * x * (3 - 2 * x) }
const RAD = Math.PI / 180
const UP = new THREE.Vector3(0, 1, 0)

// scratch (no per-frame allocation)
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _f = new THREE.Vector3(), _lat = new THREE.Vector3(), _v = new THREE.Vector3()
const _d = new THREE.Vector3(), _c = new THREE.Vector3(), _q = new THREE.Quaternion(), _dq = new THREE.Quaternion(), _rq = new THREE.Quaternion()
const _mid = new THREE.Vector3(), _ax = new THREE.Vector3(), _p = new THREE.Vector3()
const SC = [0, 1, 2, 3].map(() => new THREE.Vector3())
const J = [0, 1, 2, 3].map(() => new THREE.Vector3()), NJ = [0, 1, 2, 3].map(() => new THREE.Vector3())
const SEG = [0, 1, 2].map(() => new THREE.Vector3()), LEN = [0, 0, 0]
const ROT = [0, 1, 2, 3].map(() => new THREE.Quaternion()), NQ = [0, 1, 2, 3].map(() => new THREE.Quaternion())

type Bones = { byName: Record<string, THREE.Bone> }
const bonesOf = (a: Animal) => (a as unknown as { motion: { sk: Bones } }).motion.sk.byName

/**
 * Poses one leg chain slack and lying (writes the bones' world matrices). `w`: 0..1 weight over the library's pose;
 * `degs`: segment angles (deg, see SLACK); f, v: the body's head and belly directions; `groundY` under the body.
 * Returns the swing about the shoulder/hip it chose (rad).
 */
function layLeg(bones: THREE.Bone[], degs: readonly number[], w: number, f: THREE.Vector3, v: THREE.Vector3, groundY: number, pawH: number) {
  for (let k = 0; k < 4; k++) {
    bones[k].matrixWorld.decompose(J[k], ROT[k], SC[k])
  }
  for (let k = 0; k < 3; k++) { SEG[k].subVectors(J[k + 1], J[k]); LEN[k] = SEG[k].length(); SEG[k].divideScalar(LEN[k] || 1) }
  // the chain for a swing `al` (rad) about the body's long axis, + toward the ground
  _ax.crossVectors(f, v)
  _ax.copy(f).multiplyScalar(_ax.y > 0 ? -1 : 1)
  const chain = (al: number) => {
    NJ[0].copy(J[0])
    _q.identity()
    for (let k = 0; k < 3; k++) {
      const th = degs[k] * RAD
      _d.copy(v).multiplyScalar(Math.cos(th)).addScaledVector(f, Math.sin(th))
      _rq.setFromAxisAngle(_ax, al)
      _d.applyQuaternion(_rq)
      _c.copy(SEG[k]).applyQuaternion(_q)
      _dq.setFromUnitVectors(_c, _d)
      _dq.slerp(_rq.identity(), 1 - w)
      _q.premultiply(_dq)
      NQ[k].copy(_q).multiply(ROT[k])
      NJ[k + 1].copy(SEG[k]).applyQuaternion(_q).multiplyScalar(LEN[k]).add(NJ[k])
    }
    // the paw: rigid with the foot, flexed about the body's side axis
    _rq.setFromAxisAngle(_a.crossVectors(v, f).normalize(), degs[3] * RAD * w)
    NQ[3].copy(_q).premultiply(_rq).multiply(ROT[3])
    let low = Infinity
    for (let k = 1; k < 4; k++) low = Math.min(low, NJ[k].y - groundY - pawH)
    return low
  }
  // the lowest joint rests on the ground: bisect the swing (the top legs swing down onto it; the ground-side legs start
  // near it and may swing a little either way)
  let lo = -0.9, hi = 1.4
  if (chain(lo) < 0) { /* already low at the top of the range: take it */ hi = lo }
  else if (chain(hi) > 0) lo = hi
  else for (let i = 0; i < 22; i++) { const mid = (lo + hi) / 2; if (chain(mid) > 0) lo = mid; else hi = mid }
  const al = ((lo + hi) / 2) * w
  chain(al)
  for (let k = 0; k < 4; k++) bones[k].matrixWorld.compose(NJ[k], NQ[k], SC[k])
  return al
}

/**
 * The slack-leg layer over the library's death (see the file note). `ground(x, z)`: the terrain under the creature (the
 * same function the animal was made with). Wraps the animal's update and the render step that uploads its bones, so the
 * legs are laid once per update, after the library posed the body and before the GPU sees it.
 */
export function installDie(animal: Animal, kind: ClipKind, ground: (x: number, z: number) => number = () => 0) {
  const a = animal as unknown as { update(dt: number): unknown; render: { update(): unknown } }
  const by = bonesOf(animal)
  const chains = LEG_CHAINS.map((c) => ({ fore: c.fore, bones: c.bones.map((n) => by[n]) }))
  if (chains.some((c) => c.bones.some((b) => !b)) || !by.pelvis || !by.chest || !by.spine2) throw new Error('fangBeastClips: the rig no longer has its leg bones')
  const st = { t: 0, w: 0, fresh: false }
  const update = a.update.bind(a)
  a.update = (dt: number) => {
    const dead = animal.state.action === 'death' || animal.state.posture === 'dead'
    if (dead) { st.t += dt; st.w = smooth(SLACK_FROM, SLACK_TO, st.t) }
    else { st.t = 0; st.w = Math.max(0, st.w - dt / 0.5) }
    st.fresh = true
    return update(dt)
  }
  const render = a.render.update.bind(a.render)
  a.render.update = () => {
    if (st.fresh && st.w > 0) layLegs(animal, kind, chains, st.t, st.w, ground)
    st.fresh = false
    return render()
  }
  return st
}

function layLegs(animal: Animal, kind: ClipKind, chains: { fore: boolean; bones: THREE.Bone[] }[], t: number, w: number, ground: (x: number, z: number) => number) {
  const by = bonesOf(animal)
  const pel = by.pelvis.getWorldPosition(_a), ch = by.chest.getWorldPosition(_b)
  _f.subVectors(ch, pel).normalize()
  // the body's side axis (the spine bone's x) and how far the body lies on its side (0 upright .. 1 on its side)
  by.spine2.matrixWorld.extractBasis(_lat, _v, _d)
  _lat.addScaledVector(_f, -_lat.dot(_f)).normalize()
  const side = Math.abs(_lat.dot(UP))
  if (_lat.dot(UP) < 0) _lat.negate() // the top side
  // the belly direction: across the body from the spine, on the paws' side
  _v.crossVectors(_f, _lat).normalize()
  _p.set(0, 0, 0)
  for (const c of chains) _p.add(c.bones[3].getWorldPosition(_c)).sub(c.bones[0].getWorldPosition(_d))
  if (_p.dot(_v) < 0) _v.negate()
  const ww = w * smooth(0.55, 0.9, side)
  if (ww <= 0) return
  const mid = _mid.addVectors(pel, ch).multiplyScalar(0.5)
  const gy = ground(mid.x, mid.z)
  const kick = kind === 'boar' ? Math.sin(Math.PI * smooth(KICK.at, KICK.at + KICK.dur, t)) * KICK.deg : 0
  const degs = [0, 0, 0, 0]
  for (const c of chains) {
    const top = c.bones[0].getWorldPosition(_c).sub(mid).dot(_lat) > 0
    const base = c.fore ? SLACK.fore : SLACK.hind
    const off = (top ? SLACK.upper : SLACK.lower)[c.fore ? 'fore' : 'hind']
    for (let k = 0; k < 4; k++) degs[k] = base[k] + (k < 3 ? off : 0)
    if (!c.fore && kick) { degs[0] -= kick; degs[1] += kick * 0.6 }
    layLeg(c.bones, degs, ww, _f, _v, gy, PAW_H[kind])
  }
}

/** One key of the boar's gore (seconds, then the pose channels it drives). */
type Key = { t: number; dropF: number; headPitch: number; headRaise: number; fwd: number; pitch: number; roll: number; neckReach: number; jaw: number }
/** The boar's in-place gore (owner 2026-12-18), 1.0 s, starting and ending on the stand pose so it loops: wind-up
 *  (shoulders drop, head down, weight back) to 0.30 s, the hook (tusks up, head flick, shoulders and hump rise, a
 *  twist) at 0.52 s, recoil to 0.70 s, back to the stand by 1.0 s. Channels are the library's pose request: dropF
 *  lowers the front, headPitch + lifts the snout, fwd shifts the body over planted feet. */
export const GORE_KEYS: readonly Key[] = [
  { t: 0, dropF: 0, headPitch: 0, headRaise: 0, fwd: 0, pitch: 0, roll: 0, neckReach: 0, jaw: 0 },
  { t: 0.3, dropF: 0.55, headPitch: -0.85, headRaise: -0.1, fwd: -0.11, pitch: -0.06, roll: 0, neckReach: 0.15, jaw: 0 },
  { t: 0.4, dropF: 0.5, headPitch: -0.9, headRaise: -0.08, fwd: 0.04, pitch: -0.04, roll: -0.04, neckReach: 0.12, jaw: 0.1 },
  { t: 0.52, dropF: 0.05, headPitch: 0.9, headRaise: 0.25, fwd: 0.12, pitch: 0.16, roll: 0.2, neckReach: 0, jaw: 0.35 },
  { t: 0.7, dropF: 0.08, headPitch: 0.2, headRaise: 0.06, fwd: -0.04, pitch: 0.03, roll: 0.03, neckReach: 0, jaw: 0.1 },
  { t: 1.0, dropF: 0, headPitch: 0, headRaise: 0, fwd: 0, pitch: 0, roll: 0, neckReach: 0, jaw: 0 },
]
export const GORE_S = 1.0
const CH = ['dropF', 'headPitch', 'headRaise', 'fwd', 'pitch', 'roll', 'neckReach', 'jaw'] as const

/** The gore's channels at `t` s (eased between keys; pure, for tests). */
export function goreAt(t: number): Omit<Key, 't'> {
  const x = Math.min(GORE_S, Math.max(0, t))
  let i = 0
  while (i < GORE_KEYS.length - 2 && GORE_KEYS[i + 1].t <= x) i++
  const k0 = GORE_KEYS[i], k1 = GORE_KEYS[i + 1]
  const u = smooth(k0.t, k1.t, x)
  const out = {} as Omit<Key, 't'>
  for (const c of CH) out[c] = k0[c] + (k1[c] - k0[c]) * u
  return out
}

type Pose = Record<string, number | unknown>
type Act = { t: number; dur: number }
/** The library oneshot definition for the gore: no travel (it never sets a run or a target), feet held planted. */
export const GORE = {
  kind: 'oneshot', fade: 0.12, needsStand: true,
  start(act: Act) { act.dur = GORE_S },
  /** true = done (the library then fades back to the stand over `fade`) */
  update(act: Act) { return act.t >= act.dur },
  apply(P: Pose, w: number, act: Act) {
    const g = goreAt(act.t)
    for (const c of CH) P[c] = (P[c] as number) * (1 - w) + g[c] * w
    P.holdFeet = Math.max(P.holdFeet as number, w)
    // the body reacts: bristles and ears up for the whole hook, tail raised
    P.furRaise = Math.max(P.furRaise as number, w)
    P.earFlat = Math.max(P.earFlat as number, 0.8 * w)
    P.tailLift = (P.tailLift as number) * (1 - w) + 0.7 * w
  },
}

/** Swaps the boar's charging attack for the in-place gore. */
export function installGore(animal: Animal) {
  const L = (animal as unknown as { motion: { actionsLayer: { oneshotDefs: Record<string, unknown> } } }).motion.actionsLayer
  if (!L?.oneshotDefs?.attack) throw new Error('fangBeastClips: the library has no attack to replace')
  L.oneshotDefs.attack = GORE
}
