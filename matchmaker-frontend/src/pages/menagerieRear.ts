// The Menagerie's held rear (feedback 2026-12-19 ce5f1713, step 3; art brief docs/art/of-fire-and-fang.md 12.1; cto
// FB8): the bear's Stand up holds until another button, at the library posture's full weight (played with a duration
// of HELD_S: its envelope never falls back), and stays alive: a slow breath and a balance sway on top of the held pose.
//
// The library's bones are flat (no parents; it writes each bone's world matrix itself), so the motion is laid on their
// world matrices after the library posed the body, then uploaded again, by three drivers:
//   1. the sway: the whole body above the hind legs turns about the hip joints (the pelvis / spine base, not the root):
//      BEAR_SWAY_DEG side to side over BEAR_SWAY_S, a smaller fore-aft share; the hind legs are not touched, so the
//      hind feet stay planted;
//   2. the breath: the chest (and what rides on it) rises BREATH_CM along the spine over BREATH_S, a sine with the out-breath longer
//      than the in-breath;
//   3. the head counter-turns about half the sway (it keeps its eyes level, as a balancing animal does).
//   4. the forepaws dangle (step 7, 022ffef2; art brief 12.3): they hang from bent wrists (fangBeastClips.ts
//      installWrists) and swing PAW_SWING.deg with the sway, PAW_SWING.lagS behind the body, about the wrists.
// It eases in once the rise is up and out over FADE_OUT_S when the drop starts, so the drop begins from the held pose
// (no step at the join). Module-scope scratch only: nothing allocated per frame.
import * as THREE from 'three'
import type { Animal } from 'procedural-animals'
import { PAW_SWING } from './fangBeastClips'

/** The sway's period (s) and its side-to-side amplitude (degrees, at the hips); fore-aft is FORE_AFT of it. */
export const BEAR_SWAY_S = 5.2
export const BEAR_SWAY_DEG = 2.5
export const FORE_AFT = 0.4
/** The breath's period (s), its share breathing in (the rest is the longer out-breath) and the chest's rise (m). */
export const BREATH_S = 3.4
export const BREATH_IN = 0.4
export const BREATH_CM = 0.015
/** How much of the sway the head turns back (it keeps level). */
export const HEAD_COUNTER = 0.5
/** The held rear's library duration (s): long enough never to end (Infinity poisons the library's envelope maths). */
export const HELD_S = 1e9
/** The life eases in over the rise's last part (s into the rear) and out this fast (s) when the drop starts. */
export const EASE_IN: readonly [number, number] = [1.1, 2.2]
export const FADE_OUT_S = 0.3

type Oneshot = { name: string; t: number; dur: number; stopping: boolean }
type Lib = {
  update(dt: number): unknown
  render: { update(): unknown }
  motion: { sk: { byName: Record<string, THREE.Bone>; bones: THREE.Bone[] }; actionsLayer: { oneshots: Oneshot[]; engine: { heading: number; forward(h: number, out: THREE.Vector3): THREE.Vector3 } } }
}

/** The bones the sway leaves alone: the hind legs (their feet stay planted). */
const HIND = /^(femur|tibia|metatarsus|hpaw)[LR]$/
/** What rides on the chest for the breath (the chest, the neck and head, the forelegs). */
const ON_CHEST = /^(chest|neck\d|head|jaw|ear[LR]|scapula[LR]|humerus[LR]|radius[LR]|metacarpus[LR]|fpaw[LR])$/
const HEAD = /^(head|jaw|ear[LR])$/
/** The forepaws below the wrists, per side (the wrist is the metacarpus' joint). */
const PAWS = [['metacarpusL', 'fpawL'], ['metacarpusR', 'fpawR']] as const

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

/** The breath at `t` s (0 out .. 1 in): in over BREATH_IN of the period, out over the rest, sine-shaped both ways. */
export function breathAt(t: number): number {
  const u = ((t / BREATH_S) % 1 + 1) % 1
  return u < BREATH_IN ? 0.5 - 0.5 * Math.cos(Math.PI * u / BREATH_IN) : 0.5 + 0.5 * Math.cos(Math.PI * (u - BREATH_IN) / (1 - BREATH_IN))
}
/** The sway at `t` s (radians): side to side and fore-aft. */
export function swayAt(t: number, out: { side: number; fore: number }) {
  const w = 2 * Math.PI * t / BEAR_SWAY_S, a = BEAR_SWAY_DEG * Math.PI / 180
  out.side = a * Math.sin(w)
  out.fore = a * FORE_AFT * Math.sin(w + 1.3)
  return out
}

/** The paws' swing at `t` s (radians, side and fore-aft): the body's sway PAW_SWING.lagS ago, at PAW_SWING.deg. */
export function pawSwingAt(t: number, out: { side: number; fore: number }) {
  swayAt(t - PAW_SWING.lagS, out)
  const k = PAW_SWING.deg / BEAR_SWAY_DEG
  out.side *= k; out.fore *= k
  return out
}

/** The held rear's state (tests read it). */
export type RearState = { t: number; w: number; held: boolean; side: number; fore: number }

// scratch
const _hip = new THREE.Vector3(), _a = new THREE.Vector3(), _fwd = new THREE.Vector3(), _lat = new THREE.Vector3()
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4(), _t = new THREE.Matrix4()
const UP = new THREE.Vector3(0, 1, 0)
const _sw = { side: 0, fore: 0 }, _qb = new THREE.Quaternion()

/** M := T(p) R T(-p) for rotation `q` about point `p`. */
function about(out: THREE.Matrix4, p: THREE.Vector3, q: THREE.Quaternion) {
  out.makeRotationFromQuaternion(q)
  _a.copy(p).applyQuaternion(q)
  return out.setPosition(p.x - _a.x, p.y - _a.y, p.z - _a.z)
}

/**
 * Installs the held rear's life on a library creature that rears (`standup`); others are left as they are (null).
 * Wraps its update: the clock, the weight, and the bones after the library posed them.
 */
export function installRear(animal: Animal): RearState | null {
  const a = animal as unknown as Lib
  const by = a.motion?.sk?.byName, bones = a.motion?.sk?.bones, L = a.motion?.actionsLayer
  if (!by?.femurL || !by.femurR || !by.chest || !by.head || !L || !(L as unknown as { oneshotDefs?: Record<string, unknown> }).oneshotDefs?.standup) return null
  const body = bones.filter((b) => !HIND.test(b.name)), chest = bones.filter((b) => ON_CHEST.test(b.name)), head = bones.filter((b) => HEAD.test(b.name))
  const paws = PAWS.filter((p) => by[p[0]] && by[p[1]]).map((p) => [by[p[0]], by[p[1]]] as const)
  const st: RearState = { t: 0, w: 0, held: false, side: 0, fore: 0 }
  const update = a.update.bind(a), render = a.render.update.bind(a.render)
  a.update = (dt: number) => {
    const r = update(dt)
    let up: Oneshot | null = null
    for (const o of L.oneshots) if (o.name === 'standup' && o.dur >= HELD_S / 2 && !o.stopping) up = o
    st.held = !!up
    const target = up ? smooth(EASE_IN[0], EASE_IN[1], up.t) : 0
    // in with the rise; out at the drop no faster than FADE_OUT_S
    st.w = up ? target : Math.max(0, st.w - Math.max(0, dt) / FADE_OUT_S)
    st.t = st.w > 0 ? st.t + Math.max(0, dt) : 0
    // the library posed and uploaded the bones inside its update (its render step, more than once): laid on the posed
    // bones once, then uploaded again (a render step on its own changes nothing: the bones keep their world matrices)
    if (st.w > 0) { lay(); render() }
    return r
  }
  const lay = () => {
    swayAt(st.t, st)
    const w = st.w
    L.engine.forward(L.engine.heading, _fwd).setY(0).normalize()
    _lat.crossVectors(UP, _fwd).normalize()
    // 1. the sway about the hip joints: side to side about the facing, fore-aft about the hips' line
    _hip.setFromMatrixPosition(by.femurL.matrixWorld).add(_a.setFromMatrixPosition(by.femurR.matrixWorld)).multiplyScalar(0.5)
    _q.setFromAxisAngle(_fwd, st.side * w).multiply(_q2.setFromAxisAngle(_lat, st.fore * w))
    about(_m, _hip, _q)
    for (const b of body) b.matrixWorld.premultiply(_m)
    _qb.copy(_q)
    // 2. the breath: the chest and what rides on it rise along the spine (up the upright body; no tilt)
    _a.setFromMatrixPosition(by.chest.matrixWorld).sub(_hip.setFromMatrixPosition(by.pelvis.matrixWorld)).normalize().multiplyScalar(BREATH_CM * breathAt(st.t) * w)
    _t.makeTranslation(_a.x, _a.y, _a.z)
    for (const b of chest) b.matrixWorld.premultiply(_t)
    // 3. the head turns back about half the sway, about its own joint
    _q.invert(); _q2.identity().slerp(_q, HEAD_COUNTER)
    about(_m, _hip.setFromMatrixPosition(by.head.matrixWorld), _q2)
    for (const b of head) b.matrixWorld.premultiply(_m)
    // 4. the forepaws dangle: from the body's sway to their own, lagging one, about each wrist
    pawSwingAt(st.t, _sw)
    _q.setFromAxisAngle(_fwd, _sw.side * w).multiply(_q2.setFromAxisAngle(_lat, _sw.fore * w)).multiply(_qb.invert())
    for (const [meta, paw] of paws) {
      about(_m, _hip.setFromMatrixPosition(meta.matrixWorld), _q)
      meta.matrixWorld.premultiply(_m); paw.matrixWorld.premultiply(_m)
    }
  }
  return st
}
