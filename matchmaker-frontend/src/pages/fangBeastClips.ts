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
// - attacks (owner 2026-12-18: "the boar attack is more of a charge. it will get used once and then there will be no
//   more distance to close."; art-director die + attack ruling): the game strikes once a second, so each creature's
//   attack is a 1.0 s in-place loop (`ATTACKS`): the bear rakes with alternating forepaws, the boar hooks its tusks up
//   and across to alternating sides, the wolf rears and bites at a human's throat height. Nothing travels.
// - the jaw is held shut on the dead (the wolf's death left its lips drawn back over the teeth): `installDie` sets the
//   jaw bone to its rest place on the head once the creature is dead.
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
/** Seconds into the death after which the jaw is held at rest (shut). */
export const JAW_SHUT_S = 0.2
/** Kinds whose dead mouth is shaded shut (`patchMouth`): the wolf, whose gums (bare skin), mucosa and teeth sit right
 *  under its lip line. Not the bear and boar: their material 5 is also claws, hooves and tusks. */
export const MOUTH_SHUT: Readonly<Record<ClipKind, boolean>> = { bear: false, boar: false, wolf: true }
/** Library material ids inside a mouth: 3 mucosa, 4 bare skin (gums), 5 keratin (teeth); 2 is the dark lip skin. */
export const MOUTH_MATS = [3, 4, 5] as const, LIP_MAT = 2
/** The library coat fragment shader with the mouth closed: uFangMouth 1 (dead) shades the lips (2) and the mouth's
 *  materials (3-5) as matte coat grey, so the shut mouth reads as muzzle (no black slot, no gum or tooth); 2 (alive, lying)
 *  in the kind's lying mouth colour (uFangMouthC), wrap-lit. Only inside the head's rest-pose sphere (uFangHead: centre,
 *  radius; radius 0: anywhere), so a bear's claws (material 5 too) keep their own colour. */
export function patchMouth(src: string): string {
  const a = 'if (painted > 0.5) mat = 2.0;', lip = 'if (painted > 0.5) { alb = eyeAlb;', bare = '  } else if (mat < 2.5) {'
  for (const x of [a, lip, bare]) if (!src.includes(x)) throw new Error(`fangBeastClips: the coat shader no longer has "${x}"`)
  return src.replace('void main() {', 'uniform float uFangMouth;\nuniform vec4 uFangHead;\nuniform vec3 uFangMouthC;\nvoid main() {\n  float fangM = 0.0;')
    .replace(a, `${a}\n  if (uFangMouth > 0.5 && painted < 0.5 && mat > ${LIP_MAT - 0.5} && mat < ${MOUTH_MATS[2] + 0.5} && (uFangHead.w <= 0.0 || length(vRest - uFangHead.xyz) < uFangHead.w)) { mat = ${LIP_MAT}.0; fangM = 1.0; }\n  if (uFangMouth > 1.5 && painted < 0.5 && mat > 0.5 && mat < 1.5 && length(vRest - uFangHead.xyz) < uFangHead.w) fangM = -1.0;`)
    // (lying alive, the nose and lip leather dull: their wet glints along the lip line read as teeth)
    .replace(bare, `    if (fangM < -0.5) { gRough = 0.85; gF0 = vec3(0.02); gCoat = 0.0; }\n${bare}`)
    // matte coat grey, not wet black lip: the drained coat's tone (8.4), so the closed mouth reads as the muzzle
    .replace(lip, `if (fangM > 0.5) { alb = (uFangMouth > 1.5 ? uFangMouthC : vec3(${MOUTH_GREY.toFixed(3)})) * uFangGrade.x; gRough = 0.85; gSSS = vec3(0.0); gWrap = uFangMouth > 1.5 ? 1.0 : 0.0; gF0 = vec3(0.02); }\n      ${lip}`)
}
/** Linear albedo of the closed dead mouth: the wolf's grey coat. */
export const MOUTH_GREY = 0.09
/** Linear albedo of the mouth lying alive (uFangMouth 2), wrap-lit as it sits in the head's own shadow: a little darker
 *  than the muzzle (round 6 ruling: the wolf's jaw gaps read as a split mouth, then as two dark slots; the bear's lips
 *  peeled off its teeth). The boar keeps its own: its material 5 is also its tusks. */
export const MOUTH_ALIVE: Readonly<Record<ClipKind, readonly [number, number, number] | null>> = { bear: [0.05, 0.034, 0.026], boar: null, wolf: [0.55, 0.55, 0.55] }
/** Extra jaw closing past rest on the dead (radians about the jaw hinge). */
export const JAW_SHUT: Readonly<Record<ClipKind, number>> = { bear: 0, boar: 0, wolf: 0.05 }
export const PAW_H: Readonly<Record<ClipKind, number>> = { bear: 0.1, boar: 0.06, wolf: 0.036 }

const smooth = (a: number, b: number, t: number) => { const x = Math.min(1, Math.max(0, (t - a) / (b - a))); return x * x * (3 - 2 * x) }
const RAD = Math.PI / 180
const UP = new THREE.Vector3(0, 1, 0)

// scratch (no per-frame allocation)
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _f = new THREE.Vector3(), _lat = new THREE.Vector3(), _v = new THREE.Vector3()
const _d = new THREE.Vector3(), _c = new THREE.Vector3(), _q = new THREE.Quaternion(), _dq = new THREE.Quaternion(), _rq = new THREE.Quaternion()
const _mid = new THREE.Vector3(), _ax = new THREE.Vector3(), _p = new THREE.Vector3()
const _lockM = new THREE.Matrix4()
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
export function installDie(animal: Animal, kind: ClipKind, ground: (x: number, z: number) => number = () => 0, mouth?: { value: unknown }, lie?: { head: { value: THREE.Vector4 }; colour: { value: THREE.Vector3 } }) {
  const a = animal as unknown as { update(dt: number): unknown; render: { update(): unknown } }
  const by = bonesOf(animal)
  const chains = LEG_CHAINS.map((c) => ({ fore: c.fore, bones: c.bones.map((n) => by[n]) }))
  if (chains.some((c) => c.bones.some((b) => !b)) || !by.pelvis || !by.chest || !by.spine2) throw new Error('fangBeastClips: the rig no longer has its leg bones')
  const st = { t: 0, w: 0, legW: 0, fresh: false, dead: false, shut: false }
  // the jaw's rest place on the head (bind pose), for holding the mouth shut on the dead
  const sk = (animal as unknown as { motion: { sk: { bones: THREE.Bone[]; inverses: THREE.Matrix4[] } } }).motion.sk
  const restOn = (n: string) => { const hi = sk.bones.indexOf(by.head), i = sk.bones.indexOf(by[n]); return hi >= 0 && i >= 0 ? sk.inverses[hi].clone().multiply(sk.inverses[i].clone().invert()) : null }
  const jawRest = restOn('jaw'), neckRest = restOn('neck2')
  const jawShut = JAW_SHUT[kind] ? new THREE.Matrix4().makeRotationX(JAW_SHUT[kind]) : null
  const torso = torsoPoints(animal), head = torsoPoints(animal, HEAD_BONES)
  const update = a.update.bind(a)
  lieOnSide(animal, kind)
  if (lie) { lie.head.value.copy(headSphere(animal)); const c = MOUTH_ALIVE[kind]; if (c) lie.colour.value.set(...c) }
  a.update = (dt: number) => {
    const dead = animal.state.action === 'death' || animal.state.posture === 'dead'
    st.dead = dead
    // dead: the slack timer; alive: the roll's weight (settled on the ground and legs laid as it rolls onto its side; belly
    // down it rests on its folded legs, round 5 ruling: settling the belly-down body pushed the forelegs through the chest)
    const lw = dead ? 0 : lyingWeight(animal)
    if (dead) { st.t += dt; st.w = smooth(SLACK_FROM, SLACK_TO, st.t); st.legW = st.w }
    else { st.t = lw > 0 ? st.t + dt : 0; st.w = rollWeight(lw); st.legW = st.w }
    st.shut = dead ? st.t > JAW_SHUT_S : lw > 0.5
    // the shut mouth's gums, mucosa and teeth shaded as coat (round 2 ruling: the wolf's lip line showed them; round 4:
    // the lying wolf too)
    if (mouth) mouth.value = !st.shut ? 0 : dead ? (MOUTH_SHUT[kind] ? 1 : 0) : (MOUTH_ALIVE[kind] && lie ? 2 : 0)
    st.fresh = true
    return update(dt)
  }
  const render = a.render.update.bind(a.render)
  a.render.update = () => {
    if (st.fresh && st.w > 0) { settle(animal, torso, st.w, ground); liftHead(animal, head, ground); if (st.legW > 0) layLegs(animal, kind, chains, st.dead ? st.t : 0, st.legW, ground) }
    // mouth shut, lips over the teeth (ruling: the dead wolf showed teeth and red gums): the jaw sits at rest on the head
    // (a little past it on the wolf, whose lips part at rest), and the upper neck follows the head so the limp neck bend
    // no longer stretches the cheeks back off the gums
    if (st.fresh && st.shut && jawRest) {
      by.jaw.matrixWorld.multiplyMatrices(by.head.matrixWorld, jawRest)
      if (jawShut) by.jaw.matrixWorld.multiply(jawShut)
      // (alive, blended in with the roll: belly down and getting up the neck stays free, round 5 ruling: the boar's neck
      // and chest ballooned; on its side the bear's cheeks peeled off the gums without it, round 6 ruling)
      const nw = st.dead ? 1 : smooth(0.5, 1, st.w)
      if (neckRest && nw > 0) {
        _lockM.multiplyMatrices(by.head.matrixWorld, neckRest)
        if (nw < 1) {
          by.neck2.matrixWorld.decompose(_p, _q, _c); _lockM.decompose(_d, _dq, _ax)
          _lockM.compose(_p.lerp(_d, nw), _q.slerp(_dq, nw), _c.lerp(_ax, nw))
        }
        by.neck2.matrixWorld.copy(_lockM)
      }
    }
    st.fresh = false
    return render()
  }
  return st
}

/** The library's lying postures, re-posed on the side like the carcass (owner 2026-12-18: "the bear laying down is still
 *  bad. the torso needs to be on the ground."): its belly-down lie and sleep kept the torso 6-13 cm up on folded legs. */
export const LYING = ['lie', 'sleep']
/** How far the lying body rolls onto its side (rad; the library's death ends at 1.42). */
export const LIE_ROLL = 1.42
/** Lying down and getting up (s; the posture's fade in and out, round 4 ruling: the bear popped up in ~0.4 s). The body
 *  first sinks belly down, then rolls onto its side; getting up it rolls upright first, then pushes up. */
export const LIE_FADE: Readonly<Record<ClipKind, { down: number; up: number }>> = { bear: { down: 1.6, up: 2.0 }, boar: { down: 1.3, up: 1.4 }, wolf: { down: 1.3, up: 1.4 } }
/** Share of the posture weight spent rolling (the rest sinks / pushes up belly down). */
const ROLL_SHARE = 0.5
/** How far the legs stay folded while belly down (lying down and getting up), per kind. */
const GATHER: Record<ClipKind, number> = { bear: 0, boar: 0, wolf: 0.5 }
/** Per-kind head pose while lying (round 4 ruling: the head lies along the spine, snout level, cheek on the ground;
 *  measured: the bear's head arched back 68 deg from the spine, the wolf's snout 11 deg up). */
export const LIE_HEAD: Readonly<Record<ClipKind, Readonly<Record<string, number>>>> = { bear: { headPitch: -0.3 }, boar: {}, wolf: { headW: 0 } }
/** How limp the lying head is (share of the death's limp): it rests on its cheek. */
const LIE_LIMP = 0.2
type PostureDef = { fadeIn: number; fadeOut: number; apply(P: Record<string, unknown>, w: number, ...r: unknown[]): void }
type Layer = { postureDefs: Record<string, PostureDef>; postures: { name: string; w: number; fadeIn?: number; fadeOut?: number }[]; hooks?: { update?: (P: Record<string, unknown>, ...r: unknown[]) => unknown } }
const layerOf = (animal: Animal) => (animal as unknown as { motion: { actionsLayer: Layer } }).motion.actionsLayer
/** The lying postures' weight now (0 up .. 1 lying), fading in and out. */
export const lyingWeight = (animal: Animal) => Math.min(1, layerOf(animal).postures.filter((p) => LYING.includes(p.name)).reduce((s, p) => s + p.w, 0))
/** Weight of the roll onto the side, from the posture weight: the last share of it. */
export const rollWeight = (w: number) => smooth(1 - ROLL_SHARE, 1, w)
/** Alive details the side-lying pose keeps from the library's own lie / sleep (breathing, eyes, ears, tail). */
const ALIVE_KEEP = ['eyelid', 'breathRate', 'breathAmp', 'earFlat', 'earTwitch', 'tailIdle'] as const
/** Each pose's belly-down base (roll, leg side and spread before the roll), for the species hook that runs after it. */
const BASES = new WeakMap<object, { roll: number; headRoll: number; side: number[]; spread: number[] }>()
/** The death posture's head fields: blended in with the roll, not the sink (round 5 ruling: the boar's head rolled onto
 *  its cheek while the body was still belly down, and the neck crumpled). */
const DEATH_HEAD = ['headRoll', 'headLimp', 'headRaise', 'headPitch', 'headW', 'lookW', 'jaw'] as const
type LiePose = Record<string, unknown>
/** The lying posture's own fold springs (front / hind fold progress, their speeds, its clock). */
const FOLD_STATE = ['kF', 'kH', 'vF', 'vH', 'tk', 'reached'] as const
const clonePose = (P: LiePose): LiePose => ({ ...P, legs: (P.legs as object[]).map((l) => ({ ...l })) })
function lieOnSide(animal: Animal, kind: ClipKind) {
  const L = layerOf(animal)
  const death = L?.postureDefs?.death
  if (!death || LYING.some((n) => !L.postureDefs[n])) throw new Error('fangBeastClips: the library has no lie / sleep / death posture')
  // the library shares the defs and hooks across animals (and species): this animal gets its own re-posed copies
  const defs = L.postureDefs
  L.postureDefs = { ...defs }
  const lieDef = defs.lie, lieOwn = lieDef.apply.bind(lieDef), dead = death.apply.bind(death)
  const onSide = (P: LiePose, w: number) => {
    const base = BASES.get(P)
    if (!base) return
    const r = rollWeight(w), sgn = Math.sign(base.roll) || 1
    P.roll = base.roll * (1 - r) + sgn * LIE_ROLL * r
    P.headRoll = base.headRoll * (1 - r) + sgn * 1.3 * r
    ;(P.legs as Record<string, number>[]).forEach((l, i) => { l.side = base.side[i] + (1 - base.side[i]) * r; l.spread = base.spread[i] + (1 - base.spread[i]) * r })
    // belly down the legs stay gathered under the body (round 5 ruling: getting up, the wolf's near hind leg straightened
    // under its hips and flipped the pale inner thigh out)
    const g = GATHER[kind] * (1 - r) * smooth(0.15, 0.5, w)
    if (g > 0) (P.legs as Record<string, number>[]).forEach((l) => { l.fold = Math.max(l.fold ?? 0, g) })
    // no curl (the wolf's curl lifted its chest and hips and pushed the tail and hind legs into the ground)
    P.bend = (P.bend as number) * (1 - w); P.flex = (P.flex as number) * (1 - w); P.tailCurl = (P.tailCurl as number) * (1 - w)
  }
  /** The side-lying body and head, once a frame from the combined Lie + Sleep weight (round 5 ruling: Lie then Sleep
   *  applied the head roll and pitch twice and turned the face up). */
  // Lie's own apply runs on a shadow of the posture: sleep's tune asks some species (the boar) for their own sideways
  // sleep, which fought the re-pose; and Sleep pressed while lying replaces Lie at once with a fresh posture whose fold
  // springs start unfolded (the body bobbed up and the head solver settled face up, round 5 ruling): its shadow carries
  // on Lie's springs.
  const shadows = new WeakMap<object, Record<string, unknown>>()
  let last: Record<string, unknown> | null = null, lastW = 0
  const shadowOf = (inst: Record<string, unknown>) => {
    let sh = shadows.get(inst)
    if (!sh) {
      sh = Object.create(inst) as Record<string, unknown>
      sh.name = 'lie'
      sh.tune = (L as unknown as { tuning?: Record<string, object> }).tuning?.lie ?? { ...(inst.tune as object), style: undefined }
      sh.tOff = 0
      if (last && lastW > 0.5) { for (const k of FOLD_STATE) if (k in last) sh[k] = last[k]; sh.tOff = last.t }
      shadows.set(inst, sh)
    }
    // its clock carries on Lie's (the staged kneel runs on it)
    sh.t = (inst.t as number) + (sh.tOff as number)
    return sh
  }
  const body = (P: LiePose, w: number, r: unknown[]) => {
    const sh = shadowOf(r[0] as Record<string, unknown>)
    last = sh; lastW = w
    r = [sh, ...r.slice(1)]
    // belly down first (sink, legs gathered), the roll onto the side last
    const wb = Math.min(1, w / (1 - ROLL_SHARE)), wr = rollWeight(w)
    lieOwn(P, wb, ...r)
    const legs = P.legs as Record<string, number>[]
    BASES.set(P, { roll: P.roll as number, headRoll: P.headRoll as number, side: legs.map((l) => l.side ?? 0), spread: legs.map((l) => l.spread ?? 0) })
    const head = clonePose(P)
    dead(P, wb, ...r)
    // the head follows the roll: upright, chin forward while belly down
    dead(head, wr, ...r)
    for (const k of DEATH_HEAD) P[k] = head[k]
    // alive: the head rests on its cheek but is not limp, the mouth shut
    P.headLimp = (P.headLimp as number) * LIE_LIMP
    P.jaw = 0
    for (const [k, v] of Object.entries(LIE_HEAD[kind])) P[k] = (P[k] as number) * (1 - wr) + v * wr
    onSide(P, w)
  }
  const combined = () => Math.min(1, L.postures.filter((p) => LYING.includes(p.name)).reduce((s, p) => s + p.w, 0))
  for (const n of LYING) {
    const def = defs[n], own = def.apply.bind(def)
    const apply: PostureDef['apply'] = (P, w, ...r) => {
      // the library's own lie / sleep only for the eyes, breathing, ears and tail (sleep's tucked head craned up off
      // the side, or twisted back over the shoulder)
      const Q = clonePose(P)
      own(Q, w, ...r)
      const keep = ALIVE_KEEP.map((k) => Q[k])
      // the body: from the first lying posture of the frame only, at the combined weight
      if (r[0] === L.postures.find((p) => LYING.includes(p.name))) body(P, combined(), r)
      ALIVE_KEEP.forEach((k, i) => { P[k] = keep[i] })
    }
    L.postureDefs[n] = Object.assign(Object.create(Object.getPrototypeOf(def)), def, { apply, fadeIn: LIE_FADE[kind].down, fadeOut: LIE_FADE[kind].up })
  }
  // a species hook runs after the postures (the wolf lies on its hip and curls up to sleep): it sees Lie, then the side again
  const hook = L.hooks?.update
  if (hook) {
    const upd: NonNullable<Layer['hooks']>['update'] = (P, ...r) => {
      const sleep = L.postures.filter((p) => p.name === 'sleep'), eyelid = P.eyelid
      sleep.forEach((p) => { p.name = 'lie' })
      const out = hook(P, ...r)
      sleep.forEach((p) => { p.name = 'sleep' })
      if (sleep.length) P.eyelid = eyelid
      const w = combined()
      if (w > 0) onSide(P, w)
      return out
    }
    L.hooks = { ...L.hooks, update: upd }
  }
  // the head rolls with the body (round 5 ruling: getting up, the head's own roll spring kept it on its cheek while the
  // body rose, a broken neck): getting up, its roll is the posture's, unsprung
  const mo = (animal as unknown as { motion: { solveHead?: (...a: unknown[]) => unknown; P: Record<string, unknown>; headRollS?: { x: number; v: number } } }).motion
  const solve = mo.solveHead
  if (typeof solve === 'function') mo.solveHead = (...a: unknown[]) => {
    const s = mo.headRollS
    const w = combined()
    // (getting up, more as the body comes upright: lying down and settled the solver keeps its own rest on the cheek)
    if (s && L.postures.some((p) => LYING.includes(p.name)) && !L.postures.some((p) => LYING.includes(p.name) && ((p as { target?: number }).target ?? 0) > 0)) { const k = 1 - w * w; s.x += ((mo.P.headRoll as number) - s.x) * k; s.v *= 1 - k }
    return solve.apply(mo, a)
  }
}

/** Torso underside sample points: each torso bone's skin (vertices it mostly moves), in the bone's bind-local frame, so
 *  `bone.matrixWorld * p` is where the rendered surface is (rigid per bone: the blend across joints is ignored). */
function torsoPoints(animal: Animal, names: readonly string[] = SETTLE_BONES) {
  const sk = (animal as unknown as { motion: { sk: { bones: THREE.Bone[]; inverses: THREE.Matrix4[] } } }).motion.sk
  const g = (animal.object.getObjectByName('base') as THREE.Mesh).geometry
  const P = g.attributes.position, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight
  const out: { bone: THREE.Bone; hind: boolean; pts: THREE.Vector3[] }[] = []
  for (const n of names) {
    const i = sk.bones.findIndex((b) => b.name === n)
    if (i < 0) throw new Error(`fangBeastClips: the rig has no ${n}`)
    const pts: THREE.Vector3[] = []
    for (let v = 0; v < P.count; v++) for (let k = 0; k < 4; k++) if (SI.getComponent(v, k) === i && SW.getComponent(v, k) >= 0.5) pts.push(new THREE.Vector3().fromBufferAttribute(P, v).applyMatrix4(sk.inverses[i]))
    out.push({ bone: sk.bones[i], hind: n === 'pelvis' || n === 'spine1', pts })
  }
  return out
}
/** The torso bones whose skin should rest on the ground when lying (hind: pelvis, spine1; front: the rest). */
export const SETTLE_BONES = ['pelvis', 'spine1', 'spine2', 'spine3', 'chest'] as const
/** The head's bones, lifted out of the ground after the settle (the ears and cheek of the lying head sank 3-5 cm). */
/** The head and jaw in the rest pose (the mesh's own space, the shader's vRest): the centre of their vertices and the
 *  radius that holds them all (+5%). */
export function headSphere(animal: Animal): THREE.Vector4 {
  const sk = (animal as unknown as { motion: { sk: { bones: THREE.Bone[] } } }).motion.sk, by = bonesOf(animal)
  const ids = new Set([sk.bones.indexOf(by.head), sk.bones.indexOf(by.jaw)])
  const g = (animal.object.getObjectByName('base') as THREE.Mesh).geometry
  const P = g.attributes.position, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight
  const pts: THREE.Vector3[] = []
  for (let i = 0; i < P.count; i++) {
    let best = 0, bi = -1
    for (let k = 0; k < 4; k++) { const w = SW.getComponent(i, k); if (w > best) { best = w; bi = SI.getComponent(i, k) } }
    if (ids.has(bi)) pts.push(new THREE.Vector3().fromBufferAttribute(P, i))
  }
  const c = pts.reduce((s, p) => s.add(p), new THREE.Vector3()).multiplyScalar(1 / Math.max(1, pts.length))
  return new THREE.Vector4(c.x, c.y, c.z, 1.05 * Math.max(0, ...pts.map((p) => p.distanceTo(c))))
}

export const HEAD_BONES = ['head', 'jaw', 'earL', 'earR', 'neck2'] as const
/** Raises the head (and half the upper neck) so no head skin is below the ground. */
function liftHead(animal: Animal, head: ReturnType<typeof torsoPoints>, ground: (x: number, z: number) => number) {
  const by = bonesOf(animal)
  let low = Infinity
  for (const t of head) for (const p of t.pts) low = Math.min(low, _w.copy(p).applyMatrix4(t.bone.matrixWorld).y)
  const hp = by.head.getWorldPosition(_a)
  const dy = ground(hp.x, hp.z) + SETTLE_GAP - low
  if (!(dy > 0)) return
  _T.makeTranslation(0, dy, 0)
  for (const t of head) t.bone.matrixWorld.premultiply(_T)
  _T.makeTranslation(0, dy / 2, 0)
  by.neck1.matrixWorld.premultiply(_T)
}
/** Gap left under the torso (m): touching, never sinking. */
export const SETTLE_GAP = 0.005
const _T = new THREE.Matrix4(), _R = new THREE.Matrix4(), _w = new THREE.Vector3(), _hp = new THREE.Vector3(), _fp = new THREE.Vector3(), _axis = new THREE.Vector3()

/** Lays the whole torso on the ground (owner 2026-12-18: "the torso needs to be on the ground"): the library's lying and
 *  dead poses keep the hips and belly 2-13 cm up. Tilts the skeleton about the front contact so the hips come down to the
 *  same height, then lowers it so the lowest torso skin touches the ground; weight `w` (0..1). Writes every bone. */
function settle(animal: Animal, torso: ReturnType<typeof torsoPoints>, w: number, ground: (x: number, z: number) => number) {
  const by = bonesOf(animal), bones = (animal as unknown as { motion: { sk: { bones: THREE.Bone[] } } }).motion.sk.bones
  const lowest = (hind: boolean | null, at: THREE.Vector3) => {
    let m = Infinity
    for (const t of torso) if (hind === null || t.hind === hind) for (const p of t.pts) { _w.copy(p).applyMatrix4(t.bone.matrixWorld); if (_w.y < m) { m = _w.y; at.copy(_w) } }
    return m
  }
  const mid = _mid.addVectors(by.pelvis.getWorldPosition(_a), by.chest.getWorldPosition(_b)).multiplyScalar(0.5)
  const gy = ground(mid.x, mid.z) + SETTLE_GAP
  const hy = lowest(true, _hp), fy = lowest(false, _fp)
  // tilt: the hind contact down (or up) to the front contact's height, about the horizontal axis across the body
  _d.subVectors(_hp, _fp).setY(0)
  const run = _d.length()
  _T.identity()
  if (run > 0.05) {
    const ang = Math.max(-0.3, Math.min(0.3, Math.atan2(hy - fy, run))) * w
    _axis.crossVectors(UP, _d).normalize() // rotating by +ang about it lowers the hind end
    _R.makeTranslation(_fp.x, _fp.y, _fp.z).multiply(new THREE.Matrix4().makeRotationAxis(_axis, ang)).multiply(new THREE.Matrix4().makeTranslation(-_fp.x, -_fp.y, -_fp.z))
    _T.copy(_R)
  }
  for (const b of bones) b.matrixWorld.premultiply(_T)
  const low = lowest(null, _c)
  _T.makeTranslation(0, (gy - low) * w, 0)
  for (const b of bones) b.matrixWorld.premultiply(_T)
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

/** The game strikes once a second (fang_vampire.py STRIKE_S = 1.0): every attack lands one hit per 1.0 s loop. */
export const ATTACK_S = 1.0

/** One channel of an attack: [seconds, value] keys, eased between them (smoothstep), starting and ending on the stand
 *  value so the loop is seamless. Channels are the library's pose request (P) plus `lead.*` (the striking foreleg, which
 *  alternates each loop) and `fore.*` (both forelegs). `side`-mirrored channels flip sign on alternate loops. Conventions
 *  measured on the rigs: headPitch - = snout up; headYaw + = snout to the creature's left; fwd = body over planted feet;
 *  pitch + = front up; leg tuck lifts the paw, fold carries it forward. */
export type Track = readonly (readonly [number, number])[]
export type AttackClip = { contact: number; mirror: readonly string[]; tracks: Readonly<Record<string, Track>> }

/** Brief 8.2 attacks, each 1.0 s, in place (the art-director's die + attack ruling, 2026-12-18). */
export const ATTACKS: Readonly<Record<ClipKind, AttackClip>> = {
  // all fours; the shoulders rise as one forepaw lifts high, rakes forward and down (contact 0.45 s), back down by 0.8 s
  bear: {
    contact: 0.45, mirror: ['headYaw', 'roll'],
    tracks: {
      'lead.tuck': [[0, 0], [0.25, 1], [0.45, 0.1], [0.62, 0.05], [0.8, 0], [1, 0]],
      'lead.fold': [[0, 0], [0.25, 0.6], [0.45, 2], [0.62, 1.2], [0.8, 0], [1, 0]],
      pitch: [[0, 0], [0.25, 0.18], [0.45, 0.04], [0.8, 0], [1, 0]],
      frontH: [[0, 0], [0.25, 1.15], [0.45, 1.0], [0.8, 0], [1, 0]],
      frontHW: [[0, 0], [0.25, 1], [0.45, 0.6], [0.8, 0], [1, 0]],
      dropF: [[0, 0], [0.25, 0], [0.45, 0.25], [0.7, 0.05], [1, 0]],
      fwd: [[0, 0], [0.25, -0.06], [0.45, 0.12], [0.8, 0], [1, 0]],
      headYaw: [[0, 0], [0.25, 0.15], [0.45, -0.2], [0.8, 0], [1, 0]],
      headPitch: [[0, 0], [0.25, -0.15], [0.45, 0.2], [0.8, 0], [1, 0]],
      roll: [[0, 0], [0.25, -0.08], [0.45, 0.1], [0.8, 0], [1, 0]],
      jaw: [[0, 0], [0.3, 0.4], [0.5, 0.3], [0.8, 0], [1, 0]],
    },
  },
  // head low and turned 28 deg to one side, then the tusks sweep up and across (contact 0.5 s) as the forequarters rise
  // and the body surges forward over planted hind feet and back; the side alternates each loop
  boar: {
    contact: 0.5, mirror: ['headYaw', 'roll'],
    tracks: {
      headYaw: [[0, 0], [0.26, 0.5], [0.33, 0.5], [0.45, -0.35], [0.7, -0.15], [1, 0]],
      headPitch: [[0, 0], [0.26, 0.45], [0.33, 0.5], [0.45, -1.05], [0.7, -0.3], [1, 0]],
      dropF: [[0, 0], [0.26, 0.45], [0.36, 0.45], [0.48, 0], [1, 0]],
      pitch: [[0, 0], [0.3, -0.05], [0.38, -0.05], [0.5, 0.62], [0.62, 0.4], [0.85, 0], [1, 0]],
      'fore.tuck': [[0, 0], [0.38, 0], [0.5, 0.35], [0.65, 0], [1, 0]],
      fwd: [[0, 0], [0.3, -0.06], [0.38, -0.04], [0.5, 0.26], [0.65, 0.14], [1, 0]],
      roll: [[0, 0], [0.3, 0.06], [0.5, -0.14], [0.75, 0], [1, 0]],
      headRaise: [[0, 0], [0.38, -0.05], [0.5, 0.15], [0.8, 0], [1, 0]],
      jaw: [[0, 0], [0.38, 0.1], [0.5, 0.3], [0.75, 0], [1, 0]],
    },
  },
  // crouch, then the forelegs lift off and the wolf lunges up to a human's throat (bite at 0.5 s), drops back by 0.8 s
  wolf: {
    contact: 0.5, mirror: ['headYaw'],
    tracks: {
      dropF: [[0, 0], [0.22, 0.3], [0.4, 0], [1, 0]],
      'fore.tuck': [[0, 0], [0.25, 0], [0.4, 1], [0.6, 1], [0.78, 0], [1, 0]],
      pitch: [[0, 0], [0.22, -0.05], [0.45, 1.2], [0.6, 1.0], [0.8, 0], [1, 0]],
      frontH: [[0, 0], [0.22, 0], [0.45, 1.5], [0.6, 1.3], [0.8, 0], [1, 0]],
      frontHW: [[0, 0], [0.22, 0], [0.4, 1], [0.6, 1], [0.8, 0], [1, 0]],
      fwd: [[0, 0], [0.22, -0.08], [0.5, 0.28], [0.8, 0], [1, 0]],
      headPitch: [[0, 0], [0.22, 0.2], [0.5, -0.35], [0.75, 0], [1, 0]],
      headRaise: [[0, 0], [0.5, 0.2], [0.8, 0], [1, 0]],
      headYaw: [[0, 0], [0.5, 0.12], [0.8, 0], [1, 0]],
      jaw: [[0, 0], [0.3, 0.2], [0.44, 0.75], [0.52, 0.05], [0.7, 0.1], [1, 0]],
    },
  },
}

/** Head / body spring stiffness during an attack (x the library's idle 1). */
export const HEAD_OMEGA = 6, BODY_OMEGA = 2.5

/** A track's value at `t` s (eased between keys; pure, for tests). */
export function trackAt(tr: Track, t: number): number {
  const x = Math.min(tr[tr.length - 1][0], Math.max(0, t))
  let i = 0
  while (i < tr.length - 2 && tr[i + 1][0] <= x) i++
  const [t0, v0] = tr[i], [t1, v1] = tr[i + 1]
  return v0 + (v1 - v0) * smooth(t0, t1, x)
}

type Pose = Record<string, unknown> & { legs: Record<string, number>[] }
type Act = { t: number; dur: number; fangSide?: number }

/** The library oneshot definition for one creature's attack: no travel (it never sets a run or a target), hind feet
 *  held planted; the side (and so the striking paw / tusk sweep) alternates per animal on each loop. */
export function attackDef(kind: ClipKind) {
  const clip = ATTACKS[kind]
  let next = 1
  return {
    kind: 'oneshot', fade: 0.1, needsStand: true,
    start(act: Act) { act.dur = ATTACK_S; act.fangSide = next; next = -next },
    /** true = done (the library then fades back to the stand) */
    update(act: Act) { return act.t >= act.dur },
    apply(P: Pose, w: number, act: Act) {
      const side = act.fangSide ?? 1
      const lead = side > 0 ? 0 : 1 // legs: FL, FR, HL, HR
      for (const [ch, tr] of Object.entries(clip.tracks)) {
        let v = trackAt(tr, act.t)
        if (clip.mirror.includes(ch)) v *= side
        if (ch.startsWith('lead.') || ch.startsWith('fore.')) {
          const k = ch.slice(5)
          for (const i of ch.startsWith('lead.') ? [lead] : [0, 1]) P.legs[i][k] = (P.legs[i][k] ?? 0) * (1 - w) + v * w
        } else if (ch === 'frontHW') P.frontHW = Math.max(P.frontHW as number, v * w)
        else P[ch] = (P[ch] as number) * (1 - w) + v * w
      }
      P.holdFeet = Math.max(P.holdFeet as number, w)
      // a snappy strike: the library's head and body springs lag ~0.3 s at their idle stiffness
      P.headOmega = (P.headOmega as number) * (1 - w) + HEAD_OMEGA * w
      P.bodyOmega = (P.bodyOmega as number) * (1 - w) + BODY_OMEGA * w
      if (kind === 'boar') {
        // the body reacts: bristles and ears up for the whole hook, tail raised
        P.furRaise = Math.max(P.furRaise as number, w)
        P.earFlat = Math.max(P.earFlat as number, 0.8 * w)
        P.tailLift = (P.tailLift as number) * (1 - w) + 0.7 * w
      }
    },
  }
}

/** Swaps the library's attack (the boar's 6 m charge, the bear's slow rear-up, the wolf's low snap) for the 1.0 s loop. */
export function installAttack(animal: Animal, kind: ClipKind) {
  const L = (animal as unknown as { motion: { actionsLayer: { oneshotDefs: Record<string, unknown> } } }).motion.actionsLayer
  if (!L?.oneshotDefs?.attack) throw new Error('fangBeastClips: the library has no attack to replace')
  L.oneshotDefs.attack = attackDef(kind)
}
