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
// - transitions (AS5, art brief "### AS transitions"; owner 2026-12-19: "stand up on hind legs to gallop.. this isn't how
//   bears walk"): the animation graph's `via` clips, as library one-shots on the creature's own rig (`VIA`): `drop`
//   (T1: from the rear on its hind legs down onto all fours, any species with the library's `standup`) and `getup`
//   (T2: from lying on its side: roll to belly down, forelegs push, then the hind legs; replaces the posture fade). The
//   deer's `graze-up` (T6) is cut from its own GLB graze clip (`CUT_CLIPS`, `withCutClips`): no new file.
// - reared wrists (owner 2026-12-19 022ffef2 "Bear wrists no longer flat standing"; art brief 12.3): on its hind legs
//   (`standup`, held or not) the forepaws hang from bent wrists, claws down and a little inward, toes curled; `drop`
//   starts from the same flex and lets go as the paws reach for the ground (`installWrists`). The Menagerie's held-rear
//   sway (menagerieRear.ts) makes them dangle a beat behind the body (PAW_SWING).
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
/** The coat shader's mark colour (patchMouth liftMarks). */
export const MARK_DECL = 'uniform vec3 uMarkColor;'
/** Rest-pose z where the wolf's nose leather starts (its 14 nose vertices are at z >= 0.797): marks in front keep their colour. */
export const MARK_NOSE_Z = 0.785
/** The lifted marks' colour: the lying mouth colour times this (they sit in the jaw's folds, so a little lighter than
 *  the mouth to read level with the muzzle fur, step 11 task 7: within 0.03 luma). */
export const MARK_LIFT = 1.32
/** Lying weight over which the lifted marks fade in (installDie: uFangMarks). */
export const MARK_FADE = [0.2, 0.8] as const
/** Seconds over which a wolf killed lying gets its dark marks back (the carcass keeps the standing look, no pop). */
export const MARK_FADE_DEAD_S = 0.6
/** The library coat fragment shader with the mouth closed: uFangMouth 1 (dead) shades the lips (2) and the mouth's
 *  materials (3-5) as matte coat grey, so the shut mouth reads as muzzle (no black slot, no gum or tooth); 2 (alive, lying)
 *  in the kind's lying mouth colour (uFangMouthC), wrap-lit. Only inside the head's rest-pose sphere (uFangHead: centre,
 *  radius; radius 0: anywhere), so a bear's claws (material 5 too) keep their own colour. */
export function patchMouth(src: string, liftMarks = false): string {
  const a = 'if (painted > 0.5) mat = 2.0;', lip = 'if (painted > 0.5) { alb = eyeAlb;', bare = '  } else if (mat < 2.5) {'
  for (const x of [a, lip, bare, ...(liftMarks ? [MARK_DECL] : [])]) if (!src.includes(x)) throw new Error(`fangBeastClips: the coat shader no longer has "${x}"`)
  // liftMarks (the wolf, step 11 task 7): lying alive, the dark muzzle marks inside the head's sphere take the lying
  // mouth colour. They run along the lip line and the jaw hinge, and from the belly side they read as two black slots
  // along the lower jaw. The coat shader reads the mark colour before it knows the material, so the nose is kept by
  // position (rest z >= MARK_NOSE_Z).
  if (liftMarks) src = src.replace(MARK_DECL, `${MARK_DECL}\nuniform float uFangMarks;\nvec3 fangMarkU() { return uMarkColor; }\nvec3 fangMark;\n#define uMarkColor fangMark`)
  return src.replace('void main() {', `uniform float uFangMouth;\nuniform vec4 uFangHead;\nuniform vec3 uFangMouthC;\nvoid main() {\n  float fangM = 0.0;${liftMarks ? `\n  fangMark = uFangMarks > 0.0 && vRest.z < ${MARK_NOSE_Z.toFixed(3)} && length(vRest - uFangHead.xyz) < uFangHead.w ? mix(fangMarkU(), uFangMouthC * (uFangGrade.x * ${MARK_LIFT.toFixed(3)}), uFangMarks) : fangMarkU();` : ''}`)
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

/** Belly down (Lie), per kind: how each leg lies (brief 10, art-director round 1 2026-12-19: "chest, belly and hips go
 *  on the ground; the bear belly down, not crouched on folded legs; the boar's forelegs should not show under its
 *  chest"). Segment angles (deg) from straight down toward the head (+) or tail (-) after the first, which is found so
 *  the lowest joint rests on the ground; `rel`: the later angles add to the first (a leg folded back on itself);
 *  `paw`: the paw's flex; `splay`: out from the body (deg). Bear: sphinx forelegs out in front, hind legs
 *  folded along the flank, feet forward (the wolf keeps its own sphinx on one hip, LIE_HIP); boar: forelegs folded back under the chest, hind legs along the flank.
 *  `lift`: the leg's lowest joint rests this much higher (m), so the shoulder's bulk above it stays out of the ground. */
export const BELLY_LEGS: Readonly<Partial<Record<ClipKind, { fore: BellyLeg; hind: BellyLeg }>>> = {
  bear: { fore: { segs: [86, 92], rel: false, paw: -8, splay: 10, lift: 0.05 }, hind: { segs: [-78, 92], rel: false, paw: 10, splay: 24 } },
  boar: { fore: { segs: [-165, -150], rel: true, paw: 0, splay: 6 }, hind: { segs: [-80, 90], rel: false, paw: 10, splay: 22 } },
}
type BellyLeg = { segs: readonly [number, number]; rel: boolean; paw: number; splay: number; lift?: number }
const _out = new THREE.Vector3(), _dn = new THREE.Vector3()
/** Lays one leg chain belly down (BELLY_LEGS), weight `w` over the library's pose; f: the body's head direction, out:
 *  away from the body on this leg's side. The first segment's angle is bisected so the lowest joint rests on the
 *  ground (+ pawH). Writes the bones' world matrices. */
function bellyLeg(bones: THREE.Bone[], hoof: THREE.Bone | undefined, L: BellyLeg, w: number, f: THREE.Vector3, out: THREE.Vector3, groundY: number, pawH: number) {
  for (let k = 0; k < 4; k++) bones[k].matrixWorld.decompose(J[k], ROT[k], SC[k])
  for (let k = 0; k < 3; k++) { SEG[k].subVectors(J[k + 1], J[k]); LEN[k] = SEG[k].length(); SEG[k].divideScalar(LEN[k] || 1) }
  // straight down, square to the body
  _dn.set(0, -1, 0).addScaledVector(f, f.y).normalize()
  const sp = Math.tan(L.splay * RAD)
  const chain = (p: number) => {
    NJ[0].copy(J[0])
    _q.identity()
    for (let k = 0; k < 3; k++) {
      const th = (k === 0 ? p : L.rel ? p + L.segs[k - 1] : L.segs[k - 1]) * RAD
      _d.copy(_dn).multiplyScalar(Math.cos(th)).addScaledVector(f, Math.sin(th)).addScaledVector(out, sp).normalize()
      _c.copy(SEG[k]).applyQuaternion(_q)
      _dq.setFromUnitVectors(_c, _d)
      _dq.slerp(_rq.identity(), 1 - w)
      _q.premultiply(_dq)
      NQ[k].copy(_q).multiply(ROT[k])
      NJ[k + 1].copy(SEG[k]).applyQuaternion(_q).multiplyScalar(LEN[k]).add(NJ[k])
    }
    _rq.setFromAxisAngle(_a.crossVectors(_dn, f).normalize(), L.paw * RAD * w)
    NQ[3].copy(_q).premultiply(_rq).multiply(ROT[3])
    let low = Infinity
    for (let k = 1; k < 4; k++) low = Math.min(low, NJ[k].y - groundY - pawH)
    return low
  }
  // the first segment swings forward from straight down until the leg's lowest joint is on the ground
  let lo = 0, hi = 110
  if (chain(lo) >= 0) hi = lo
  else if (chain(hi) < 0) lo = hi
  else for (let i = 0; i < 20; i++) { const mid = (lo + hi) / 2; if (chain(mid) < 0) lo = mid; else hi = mid }
  chain(hi)
  if (hoof) _hoofM.copy(bones[3].matrixWorld).invert()
  for (let k = 0; k < 4; k++) bones[k].matrixWorld.compose(NJ[k], NQ[k], SC[k])
  // a hoof goes with its paw
  if (hoof) hoof.matrixWorld.premultiply(_hoofM.premultiply(bones[3].matrixWorld))
}
const _hoofM = new THREE.Matrix4()
/** Belly down: lays all four legs (BELLY_LEGS) with weights `wF` (forelegs) and `wH` (hind legs). */
function bellyLegs(animal: Animal, kind: ClipKind, chains: { fore: boolean; bones: THREE.Bone[] }[], wF: number, wH: number, ground: (x: number, z: number) => number) {
  const by = bonesOf(animal)
  const pel = _a.setFromMatrixPosition(by.pelvis.matrixWorld), ch = _b.setFromMatrixPosition(by.chest.matrixWorld)
  _f.subVectors(ch, pel).normalize()
  const mid = _mid.addVectors(pel, ch).multiplyScalar(0.5)
  const gy = ground(mid.x, mid.z), B = BELLY_LEGS[kind]
  if (!B) return
  for (const c of chains) {
    const w = c.fore ? wF : wH
    if (!(w > 0)) continue
    // out: from the body's middle line to this leg's shoulder / hip, square to the spine and level
    _out.setFromMatrixPosition(c.bones[0].matrixWorld).sub(mid)
    _out.addScaledVector(_f, -_out.dot(_f)).setY(0).normalize()
    const L = c.fore ? B.fore : B.hind
    bellyLeg(c.bones, by[(c.fore ? 'fhoof' : 'hhoof') + c.bones[0].name.slice(-1)], L, w, _f, _out, gy, PAW_H[kind] + (L.lift ?? 0))
  }
}

/**
 * The slack-leg layer over the library's death (see the file note). `ground(x, z)`: the terrain under the creature (the
 * same function the animal was made with). Wraps the animal's update and the render step that uploads its bones, so the
 * legs are laid once per update, after the library posed the body and before the GPU sees it.
 */
export function installDie(animal: Animal, kind: ClipKind, ground: (x: number, z: number) => number = () => 0, mouth?: { value: unknown }, lie?: { head: { value: THREE.Vector4 }; colour: { value: THREE.Vector3 }; marks?: { value: number } }) {
  const a = animal as unknown as { update(dt: number): unknown; render: { update(): unknown } }
  const by = bonesOf(animal)
  const chains = LEG_CHAINS.map((c) => ({ fore: c.fore, bones: c.bones.map((n) => by[n]) }))
  if (chains.some((c) => c.bones.some((b) => !b)) || !by.pelvis || !by.chest || !by.spine2) throw new Error('fangBeastClips: the rig no longer has its leg bones')
  const st = { t: 0, w: 0, hw: 0, legW: 0, bw: 0, bF: 0, bH: 0, ph: 0, br: 0, fresh: false, dead: false, shut: false }
  // the jaw's rest place on the head (bind pose), for holding the mouth shut on the dead
  const sk = (animal as unknown as { motion: { sk: { bones: THREE.Bone[]; inverses: THREE.Matrix4[] } } }).motion.sk
  const restOn = (n: string) => { const hi = sk.bones.indexOf(by.head), i = sk.bones.indexOf(by[n]); return hi >= 0 && i >= 0 ? sk.inverses[hi].clone().multiply(sk.inverses[i].clone().invert()) : null }
  const jawRest = restOn('jaw'), neckRest = restOn('neck2')
  const jawShut = JAW_SHUT[kind] ? new THREE.Matrix4().makeRotationX(JAW_SHUT[kind]) : null
  const torso = torsoPoints(animal), head = torsoPoints(animal, HEAD_BONES)
  const bulk = torsoPoints(animal, BULK_BONES), halves = sagHalves(animal, torso, bulk)
  const update = a.update.bind(a)
  const L = fullLayer(animal)
  const G = getupState(), S: SleepState = { s: 0 }
  lieOnSide(animal, kind, G, S)
  installGetup(animal, kind, S)
  if (lie) { lie.head.value.copy(headSphere(animal)); const c = MOUTH_ALIVE[kind]; if (c) lie.colour.value.set(...c) }
  a.update = (dt: number) => {
    driveGetup(L, G, dt)
    const dead = animal.state.action === 'death' || animal.state.posture === 'dead'
    st.dead = dead
    // Lie rests belly down, Sleep rolls onto its side from there (brief 10): the sleep share eases in once lying
    const cw = lyingWeight(animal)
    stepSleep(L, G, S, cw, dt, SLEEP_ROLL_S[kind])
    // dead: the slack timer; alive: the roll's weight (settled on the ground and legs laid as it rolls onto its side; belly
    // down it rests on its folded legs, round 5 ruling: settling the belly-down body pushed the forelegs through the chest)
    // (getting up: the curve's own weight; the posture's lags it a frame, the first frame read as on its side)
    const lw = dead ? 0 : G.on ? Math.min(cw, G.w) : lyingPath(cw, sleepEase(S.s))
    if (dead) { st.t += dt; st.w = smooth(SLACK_FROM, SLACK_TO, st.t); st.legW = st.w }
    else { st.t = lw > 0 ? st.t + dt : 0; st.w = rollWeight(lw); st.legW = st.w }
    // the sleeping head lies down with the roll (getting up, it lifts first: T2)
    st.hw = dead ? 0 : G.on ? rollWeight(G.headW) : st.w
    // belly down (Lie, and on the way to and from the side): the torso on the ground, the legs laid out (BELLY_LEGS);
    // getting up, the fronts let go with the forelegs' push and the hinds with theirs
    const belly = dead || !BELLY_LEGS[kind] ? 0 : smooth(0, 1, Math.min(1, lw / (1 - ROLL_SHARE))) * (1 - smooth(0, 0.12, st.w))
    st.bw = G.on ? belly * G.kF : belly
    st.bF = G.on ? belly * G.kF : belly
    st.bH = G.on ? belly * G.kH : belly
    // breathing the eye can see (art-director round 1: Sleep's showed ~1/6 of Lie's): the ribs and belly swell, slower
    // and deeper asleep
    const sl = dead ? 0 : S.s, B = BREATH_SWELL
    st.ph = (st.ph + (dt * 2 * Math.PI) / (B.lie.period + (B.sleep.period - B.lie.period) * sl)) % (2 * Math.PI)
    st.br = dead ? 0 : cw * (B.lie.amp + (B.sleep.amp - B.lie.amp) * sl)
    st.shut = dead ? st.t > JAW_SHUT_S : cw > 0.5
    // the shut mouth's gums, mucosa and teeth shaded as coat (round 2 ruling: the wolf's lip line showed them; round 4:
    // the lying wolf too)
    if (mouth) mouth.value = !st.shut ? 0 : dead ? (MOUTH_SHUT[kind] ? 1 : 0) : (MOUTH_ALIVE[kind] && lie ? 2 : 0)
    // the wolf's lifted muzzle marks (patchMouth liftMarks) fade in with the roll onto its side and out as it gets up (no pop)
    if (lie?.marks) lie.marks.value = dead ? Math.max(0, lie.marks.value - dt / MARK_FADE_DEAD_S) : smooth(MARK_FADE[0], MARK_FADE[1], cw)
    st.fresh = true
    return update(dt)
  }
  const render = a.render.update.bind(a.render)
  a.render.update = () => {
    if (st.fresh && st.bw > 0 && st.w <= 0) sag(halves, st.bw, ground)
    if (st.fresh && (st.bF > 0 || st.bH > 0)) bellyLegs(animal, kind, chains, st.bF, st.bH, ground)
    if (st.fresh && st.bw > 0 && st.w <= 0) unsink(animal, torso, bulk, st.bw, ground)
    if (st.fresh && st.w > 0) {
      settle(animal, torso, CURL[kind] && !st.dead ? 0 : Math.min(1, st.w + st.bw), ground)
      if (!st.dead && !CURL[kind]) restHead(animal, kind, head, st.hw, ground)
      liftHead(animal, head, ground)
      if (st.legW > 0) layLegs(animal, kind, chains, st.dead ? st.t : 0, st.legW, ground)
    }
    // getting up, no leg goes through the ground (the ground-side legs swing under the rolling body)
    if (st.fresh && G.on) groundLegs(animal, kind, chains, ground)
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
    // breathing last (its swell skews the chest's frame, which the head's rest reads)
    if (st.fresh && st.br > 0) swell(animal, st.br * 0.5 * (1 - Math.cos(st.ph)), ground)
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
/** Share of the lying path spent rolling (the rest sinks / pushes up belly down). */
const ROLL_SHARE = 0.5
/** Lie and Sleep are two rests (owner 2026-12-19: "lie and sleep look identical"; brief 10): Lie stays belly down, head
 *  up; Sleep rolls on from there onto its side, head down. Seconds the roll takes (Lie -> Sleep, and back). */
export const SLEEP_ROLL_S: Readonly<Record<ClipKind, number>> = { bear: 1.8, boar: 1.5, wolf: 1.5 }
/** The sleep share as the roll shows it: eased in and out half as hard as a smoothstep, like T2's roll (art-director
 *  round 1: the turn packed into ~0.8 s of a 1.2 s roll; this spreads it over ~80% of SLEEP_ROLL_S). Pure (tests). */
export const sleepEase = (s: number) => unSmooth(0.5 * s + 0.5 * s * s * (3 - 2 * s))
/** The sleep share (0 belly down .. 1 on its side), eased per creature. */
export type SleepState = { s: number }
/** Where the body is on the lying path (0 standing, 1 - ROLL_SHARE belly down, 1 on its side) from the lying postures'
 *  weight `w` and the sleep share `s`. Pure (tests). */
export const lyingPath = (w: number, s: number) => w * (1 - ROLL_SHARE + ROLL_SHARE * s)
/** Each frame: the sleep share moves toward 1 while a Sleep is asked and the body is down (it sinks belly down first:
 *  Stand -> Sleep passes through Lie), toward 0 otherwise; nothing lying, 0. Getting up drives the path itself. */
function stepSleep(L: FullLayer, G: GetupState, S: SleepState, w: number, dt: number, rollS: number) {
  if (w <= 0) { S.s = 0; return }
  if (G.on) return
  let asleep = false
  for (const p of L.postures) if (p.name === 'sleep' && p.target > 0) asleep = true
  if (asleep) { if (w >= 0.98) S.s = Math.min(1, S.s + dt / rollS) }
  else S.s = Math.max(0, S.s - dt / rollS)
}
/** How far the legs stay folded while belly down (lying down and getting up), per kind. */
const GATHER: Record<ClipKind, number> = { bear: 0, boar: 0, wolf: 0.5 }
/** Per-kind head pose while lying (round 4 ruling: the head lies along the spine, snout level, cheek on the ground;
 *  measured: the bear's head arched back 68 deg from the spine, the wolf's snout 11 deg up). */
export const LIE_HEAD: Readonly<Record<ClipKind, Readonly<Record<string, number>>>> = { bear: { headPitch: -0.3 }, boar: {}, wolf: { headW: 0, headRaise: -0.26 } }
/** Lie (belly down, awake) head per kind, added at the belly-down weight: raise (the library's headRaise) and pitch
 *  (+ snout down), for the chin's height band; `chest` lifts the front a little (owner 2026-12-19: a resting sphinx,
 *  not a flat body) (brief 10: boar 10-20 cm, wolf 15-25, bear 15-30). */
export const LIE_UP: Readonly<Record<ClipKind, { headRaise: number; headPitch: number; chest?: number }>> = {
  bear: { headRaise: 0, headPitch: -0.2 }, boar: { headRaise: 0.15, headPitch: -0.45 }, wolf: { headRaise: -0.07, headPitch: 0, chest: 0.08 },
}
/** Kinds that sleep curled on the flank, not flat on the side (owner 2026-12-19: "the wolf looks dead when lying"; from the
 *  game camera the side-lying wolf showed its whole pale belly, legs splayed). A ring, like a sleeping dog (art-director
 *  d04d50f2: a mild curl read as a long grey S from the wolf's right): Sleep rolls on only `roll` rad, the legs stay
 *  folded under it (`foreSide`: the forelegs drawn to the inside, they stuck out of the ring), the spine curls (`bend`,
 *  the library's bend), the head turns round to the hind feet (`headYaw`, rad; low on the ground by LIE_HEAD) and rolls
 *  `headRoll`, and the brush sweeps round the hind feet toward the nose (tailCurl holds the root back, tailSide curves it
 *  forward: the wolf's own curled1 values). The sleeping head is the library's here (no restHead: it laid it along the
 *  spine, out of the ring). */
export const CURL: Readonly<Partial<Record<ClipKind, { roll: number; headRoll: number; bend: number; headYaw: number; foreSide: number; tailCurl: number; tailSide: number }>>> = {
  wolf: { roll: 0.3, headRoll: 0.3, bend: 2.6, headYaw: 2.8, foreSide: -0.5, tailCurl: -0.5, tailSide: 3.4 },
}
/** Lie on one hip (sphinx, the hind legs tucked to one side; the wolf's own lying1): body roll (rad) and the hind legs'
 *  side (the library's leg side). */
export const LIE_HIP: Readonly<Partial<Record<ClipKind, { roll: number; hind: number }>>> = { wolf: { roll: 0.2, hind: 0.5 } }
/** Lie's look-around (rad of headYaw; art-director d04d50f2: the old +-20 deg sway did not show from the game camera):
 *  the head turns about 30 deg each way and holds between turns. `keys`: [seconds into the cycle, target share of `amp`];
 *  each turn takes `turn` s, eased, from the previous target (the cycle's last one before the first), then holds. Uneven
 *  holds and targets, so no fixed rhythm. */
export const LOOK = { amp: 0.52, turn: 0.8, period: 16.5, keys: [[0, 0], [2.2, 1], [5.0, 0.2], [6.6, -1], [9.8, -0.3], [11.4, 0.7], [13.9, -0.85]] as const }
export const lookAround = (t: number) => {
  const K = LOOK.keys, u = ((t % LOOK.period) + LOOK.period) % LOOK.period
  let i = K.length - 1
  while (i > 0 && K[i][0] > u) i--
  const from = K[(i + K.length - 1) % K.length][1], to = K[i][1]
  return LOOK.amp * (from + (to - from) * smooth(0, LOOK.turn, u - K[i][0]))
}
/** Breathing (the library's rate / amplitude): Sleep slower and deeper than Lie (brief 10: rate <= 0.6x, amp >= 1.5x). */
export const BREATH = { lie: { rate: 0.8, amp: 1.0 }, sleep: { rate: 0.45, amp: 1.6 } } as const
/** The visible breath (art-director round 1, 2026-12-19): seconds per breath and how far the ribs and belly swell
 *  (share of their girth): Sleep slower and deeper than Lie. */
export const BREATH_SWELL = { lie: { period: 3.0, amp: 0.015 }, sleep: { period: 5.2, amp: 0.09 } } as const
/** How much of the swell each torso bone takes (the ribs most, the loins a little). */
const SWELL_BONES = [['chest', 1], ['spine3', 1], ['spine2', 0.8], ['spine1', 0.4]] as const
const _sm = new THREE.Matrix4(), _so = new THREE.Vector3()
/** Swells the torso square to the spine by `k` (0.05 = 5%) about the ground under each torso bone (it rises off the
 *  ground it lies on, never into it), the ribs most. */
function swell(animal: Animal, k: number, ground: (x: number, z: number) => number) {
  if (!(k > 0)) return
  const by = bonesOf(animal)
  _f.subVectors(_a.setFromMatrixPosition(by.chest.matrixWorld), _b.setFromMatrixPosition(by.pelvis.matrixWorld)).normalize()
  for (const [n, share] of SWELL_BONES) {
    const b = by[n]
    if (!b) continue
    const e = k * share, x = _f.x, y = _f.y, z = _f.z
    _so.setFromMatrixPosition(b.matrixWorld)
    _so.y = ground(_so.x, _so.z)
    // I + e (I - f f^T) about the bone's joint
    _sm.set(
      1 + e * (1 - x * x), -e * x * y, -e * x * z, 0,
      -e * y * x, 1 + e * (1 - y * y), -e * y * z, 0,
      -e * z * x, -e * z * y, 1 + e * (1 - z * z), 0,
      0, 0, 0, 1)
    _sm.setPosition(_so.x - (_sm.elements[0] * _so.x + _sm.elements[4] * _so.y + _sm.elements[8] * _so.z),
      _so.y - (_sm.elements[1] * _so.x + _sm.elements[5] * _so.y + _sm.elements[9] * _so.z),
      _so.z - (_sm.elements[2] * _so.x + _sm.elements[6] * _so.y + _sm.elements[10] * _so.z))
    b.matrixWorld.premultiply(_sm)
    // the neck eases from the rising chest to the head, which stays where it rests
    if (n === 'chest') {
      _so.setFromMatrixPosition(b.matrixWorld).sub(_a)
      for (const [r, k] of SWELL_RIDERS) { _sm.makeTranslation(_so.x * k, _so.y * k, _so.z * k); by[r]?.matrixWorld.premultiply(_sm) }
    }
  }
}
/** The neck's share of the chest's breathing rise. */
const SWELL_RIDERS = [['neck1', 0.6], ['neck2', 0.3]] as const
/** The sleeping head's roll on top of the body's (rad; per kind in LIE_HEAD.headRoll). */
const HEAD_ROLL = 1.3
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
function lieOnSide(animal: Animal, kind: ClipKind, G: GetupState, S: SleepState) {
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
    const r = rollWeight(w), sgn = Math.sign(base.roll) || 1, rh = G.on ? rollWeight(G.headW) : r, C = CURL[kind]
    P.roll = base.roll * (1 - r) + sgn * (C ? C.roll : LIE_ROLL) * r
    // (getting up, the head rolls upright ahead of the body: T2 "the head lifts first")
    P.headRoll = base.headRoll * (1 - rh) + sgn * (C ? C.headRoll : HEAD_ROLL) * rh
    // flat on the side the legs lie out sideways; curled they stay folded under the body
    if (!C) (P.legs as Record<string, number>[]).forEach((l, i) => { l.side = base.side[i] + (1 - base.side[i]) * r; l.spread = base.spread[i] + (1 - base.spread[i]) * r })
    else (P.legs as Record<string, number>[]).forEach((l, i) => { l.side = base.side[i] + (i < 2 ? (C.foreSide - base.side[i]) * r : 0); l.spread = base.spread[i] })
    // belly down the legs stay gathered under the body (round 5 ruling: getting up, the wolf's near hind leg straightened
    // under its hips and flipped the pale inner thigh out)
    const g = GATHER[kind] * (C ? 1 : 1 - r) * smooth(0.15, 0.5, w)
    if (g > 0) (P.legs as Record<string, number>[]).forEach((l) => { l.fold = Math.max(l.fold ?? 0, g) })
    // flat on the side no curl (the wolf's curl lifted its chest and hips and pushed the tail and hind legs into the
    // ground); curled, the kind's own curl and tail wrap come with the roll
    P.bend = (P.bend as number) * (1 - w) + (C ? sgn * C.bend * r : 0); P.flex = (P.flex as number) * (1 - w)
    P.tailCurl = (P.tailCurl as number) * (1 - w) + (C ? sgn * C.tailCurl * r : 0)
    if (C) P.tailSide = (P.tailSide as number) * (1 - r) + sgn * C.tailSide * r
    if (C) P.headYaw = (P.headYaw as number) * (1 - rh) + sgn * C.headYaw * rh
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
      // (its own tune object, so `getup` can switch the library's staged rise on and off: see body())
      sh.tune = Object.create(sh.tune as object)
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
    // getting up (`getup`): the library's staged rise with the fronts' and hinds' progress set by the clip, not its
    // springs (a zero spring step: tk = t). Off again, the boar's own staged tune comes back.
    const tune = sh.tune as Record<string, unknown>
    if (G.on) { tune.up = 'front'; sh.kF = G.kF; sh.kH = G.kH; sh.vF = 0; sh.vH = 0; sh.tk = sh.t }
    else if (Object.prototype.hasOwnProperty.call(tune, 'up')) tune.up = Object.getPrototypeOf(tune).up
    lieOwn(P, wb, ...r)
    const legs = P.legs as Record<string, number>[]
    // on one hip (the hinds tucked to the posture's side)
    const hip = LIE_HIP[kind]
    if (hip) {
      const sd = Math.sign((sh.side as number) ?? 1) || 1
      P.roll = (P.roll as number) + sd * hip.roll * wb
      for (let i = 2; i < legs.length; i++) legs[i].side = (legs[i].side ?? 0) + (hip.hind - (legs[i].side ?? 0)) * wb
    }
    BASES.set(P, { roll: P.roll as number, headRoll: P.headRoll as number, side: legs.map((l) => l.side ?? 0), spread: legs.map((l) => l.spread ?? 0) })
    const head = clonePose(P)
    dead(P, wb, ...r)
    // getting up, the front rises ahead of the hinds: the forelegs push (sphinx to sitting-front) while the hind end is
    // still down (the posture's own weight follows the hinds)
    if (G.on) P.dropF = (P.dropF as number) * Math.min(1, G.kF / Math.max(1e-3, G.kH))
    // (and no leg folds up on the way: the side-lying legs are straight like the stand, the death's sink held them so; as
    // its weight left, the library lie's folded hind legs lifted the hind paws 6 cm off the ground)
    if (G.on) for (const l of P.legs as Record<string, number>[]) l.fold = 0
    // the head follows the roll: upright, chin forward while belly down
    dead(head, G.on ? rollWeight(G.headW) : wr, ...r)
    for (const k of DEATH_HEAD) P[k] = head[k]
    // alive: the head rests on its cheek but is not limp, the mouth shut
    P.headLimp = (P.headLimp as number) * LIE_LIMP
    P.jaw = 0
    for (const [k, v] of Object.entries(LIE_HEAD[kind])) P[k] = (P[k] as number) * (1 - wr) + v * wr
    // belly down and awake (Lie): head up at the kind's height, a slow look left and right that never repeats exactly
    const up = wb * (1 - wr), B = LIE_UP[kind]
    if (up > 0) {
      P.headRaise = (P.headRaise as number) + B.headRaise * up
      P.headPitch = (P.headPitch as number) + B.headPitch * up
      // (chest: the share of the front's drop given back, a sphinx's chest up on the forearms)
      if (B.chest) P.dropF = (P.dropF as number) * (1 - B.chest * up)
      if (!G.on) P.headYaw = (P.headYaw as number) + lookAround(sh.t as number) * up
    }
    onSide(P, w)
  }
  const combined = () => { let s = 0; for (const p of L.postures) if (LYING.includes(p.name)) s += p.w; return Math.min(1, s) }
  /** The lying path now (see lyingPath; getting up, the posture weight is the path: driveGetup sets it). */
  const path = () => G.on ? combined() : lyingPath(combined(), sleepEase(S.s))
  for (const n of LYING) {
    const def = defs[n], own = def.apply.bind(def)
    const apply: PostureDef['apply'] = (P, w, ...r) => {
      // the library's own lie / sleep only for the eyes, breathing, ears and tail (sleep's tucked head craned up off
      // the side, or twisted back over the shoulder)
      const Q = clonePose(P)
      own(Q, w, ...r)
      const keep = ALIVE_KEEP.map((k) => Q[k])
      // the body: from the first lying posture of the frame only, at the combined weight
      if (r[0] === L.postures.find((p) => LYING.includes(p.name))) body(P, path(), r)
      ALIVE_KEEP.forEach((k, i) => { P[k] = keep[i] })
      // Sleep's eyes shut and its slow deep breathing come with the roll, not before it (Lie -> Sleep: the library
      // swaps the posture at once); getting up, T2 opens the eyes
      const c = combined(), sl = S.s
      if (!G.on) P.eyelid = (P.eyelid as number) * smooth(0.6, 1, sl)
      P.breathRate = (P.breathRate as number) * (1 - c) + (BREATH.lie.rate + (BREATH.sleep.rate - BREATH.lie.rate) * sl) * c
      P.breathAmp = (P.breathAmp as number) * (1 - c) + (BREATH.lie.amp + (BREATH.sleep.amp - BREATH.lie.amp) * sl) * c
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
      const w = path()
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
    const w = path()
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
/** The sleeping head (brief 10, owner 2026-12-19: "boar laying down tilts its head in a weird direction"): on its side
 *  the head lies down along the spine with the body, cheek on the ground. Per kind, in the body's frame (deg): `nod`
 *  the snout toward the belly (-) or the back (+) from the spine line, `turn` toward the ground (+). The head's roll is
 *  the body's. */
export const SLEEP_HEAD: Readonly<Record<ClipKind, { nod: number; turn: number }>> = {
  bear: { nod: -10, turn: 4 }, boar: { nod: -14, turn: 4 }, wolf: { nod: -28, turn: -40 },
}
/** Share of the sleeping head's turn taken at the base of the neck. */
const NECK_SHARE = 0.5
/** _T = the rotation `q` about the point `o`. */
const turnAbout = (o: THREE.Vector3, q: THREE.Quaternion) => _T.makeTranslation(o.x, o.y, o.z).multiply(_R.makeRotationFromQuaternion(q)).multiply(_lockM.makeTranslation(-o.x, -o.y, -o.z))
/** How far the sleeping head may be lowered onto the ground (m). */
const HEAD_DROP = 0.12
const _hq = new THREE.Quaternion(), _hs = new THREE.Vector3(), _hpos = new THREE.Vector3(), _hm = new THREE.Matrix4()
const _bx = new THREE.Vector3(), _bz = new THREE.Vector3(), _hd = new THREE.Vector3(), _hl = new THREE.Vector3()
/**
 * Lays the head down along the body (weight `w`: the roll onto the side): turns the head bone so its snout (+y) points
 * along the spine at SLEEP_HEAD's nod and turn and its side axis (+x) is the body's side axis, about the skull's base,
 * carrying the jaw and ears with it; then lowers it until the cheek touches the ground. The upper neck follows the head
 * afterwards (the shut-mouth neck lock). Writes world matrices; scratch only.
 */
function restHead(animal: Animal, kind: ClipKind, head: ReturnType<typeof torsoPoints>, w: number, ground: (x: number, z: number) => number) {
  if (!(w > 0)) return
  const by = bonesOf(animal)
  const pel = by.pelvis.getWorldPosition(_a), ch = by.chest.getWorldPosition(_b)
  _f.subVectors(ch, pel).normalize()
  by.spine2.matrixWorld.extractBasis(_lat, _v, _d)
  _lat.addScaledVector(_f, -_lat.dot(_f)).normalize()
  _v.crossVectors(_f, _lat)
  // the head's current frame
  by.head.matrixWorld.decompose(_hpos, _hq, _hs)
  _bx.set(1, 0, 0).applyQuaternion(_hq)
  // the target: snout along the spine (nod about the side axis, turn toward the ground side), side axis the body's
  const k = SLEEP_HEAD[kind], down = _lat.y > 0 ? -1 : 1
  _hd.copy(_f).multiplyScalar(Math.cos(k.nod * RAD)).addScaledVector(_v, Math.sin(k.nod * RAD)).addScaledVector(_lat, down * Math.tan(k.turn * RAD)).normalize()
  _hl.copy(_lat).multiplyScalar(_bx.dot(_lat) < 0 ? -1 : 1)
  _hl.addScaledVector(_hd, -_hl.dot(_hd)).normalize()
  _bz.crossVectors(_hl, _hd)
  _hm.makeBasis(_hl, _hd, _bz)
  _rq.setFromRotationMatrix(_hm)
  // the turn from where the library put it, weighted: a share of it bends the neck at its base (the whole head and
  // upper neck turn with it), the rest turns the head at the skull (one hinge alone folded the neck skin into a fin)
  _dq.copy(_hq).invert().premultiply(_rq) // target * current^-1
  _dq.slerp(_q.identity(), 1 - w * NECK_SHARE)
  by.neck1.matrixWorld.decompose(_p, _q, _hs)
  turnAbout(_p, _dq)
  by.neck1.matrixWorld.premultiply(_T)
  for (const t of head) t.bone.matrixWorld.premultiply(_T)
  by.head.matrixWorld.decompose(_hpos, _hq, _hs)
  _dq.copy(_hq).invert().premultiply(_rq)
  _dq.slerp(_q.identity(), 1 - w)
  turnAbout(_hpos, _dq)
  for (const t of head) if (t.bone !== by.neck2) t.bone.matrixWorld.premultiply(_T)
  // the cheek down onto the ground (never below: liftHead runs after)
  let low = Infinity
  for (const t of head) if (t.bone !== by.neck2) for (const p of t.pts) low = Math.min(low, _w.copy(p).applyMatrix4(t.bone.matrixWorld).y)
  const dy = Math.max(-HEAD_DROP, ground(_hpos.x, _hpos.z) + SETTLE_GAP - low) * w
  if (!(dy < 0)) return
  _T.makeTranslation(0, dy, 0)
  for (const t of head) if (t.bone !== by.neck2) t.bone.matrixWorld.premultiply(_T)
  _T.makeTranslation(0, dy / 2, 0)
  by.neck1.matrixWorld.premultiply(_T)
}

type SagHalf = { mid: [THREE.Bone, number][]; end: THREE.Bone[]; skin: ReturnType<typeof torsoPoints>; bulk: ReturnType<typeof torsoPoints> }
/** The torso's front and hind ends for sag(): the bone that takes half the drop, and the bones that take all of it. */
function sagHalves(animal: Animal, torso: ReturnType<typeof torsoPoints>, bulk: ReturnType<typeof torsoPoints>): SagHalf[] {
  const by = bonesOf(animal), bones = (animal as unknown as { motion: { sk: { bones: THREE.Bone[] } } }).motion.sk.bones
  // (the rig's bones are flat, no parent chain: each end lists its own)
  const front = bones.filter((b) => /^(chest|neck|head|jaw|ear|scapula|humerus|radius|metacarpus|fpaw|fhoof)/.test(b.name))
  const hind = bones.filter((b) => /^(pelvis|femur|tibia|metatarsus|hpaw|hhoof|tail)/.test(b.name))
  return [
    { mid: [[by.spine3, 0.5]], end: front, skin: torso.filter((t) => t.bone === by.chest), bulk: [...bulk.filter((t) => t.bone.name.startsWith('humerus')), ...torso.filter((t) => t.bone === by.spine3)] },
    { mid: [[by.spine2, 0.3], [by.spine1, 0.6]], end: hind, skin: torso.filter((t) => t.bone === by.pelvis), bulk: [...bulk.filter((t) => t.bone.name.startsWith('femur')), ...torso.filter((t) => t.bone === by.spine1)] },
  ]
}
const _sm2 = new THREE.Matrix4(), _sm3 = new THREE.Matrix4()
/** The tail bone's height over the ground it may come down to (m): the tail's thickness and its bend between joints. */
const TAIL_CLEAR = 0.07
/** Belly down, the chest and the hips come down to the ground too (art-director round 1, 2026-12-19: "chest, belly and
 *  hips go on the ground"): the library's lie arches the back, the chest and hips 4-10 cm up while the belly touches.
 *  Lowers each end of the torso until its lowest skin touches (the bone between takes half); weight w. */
function sag(halves: SagHalf[], w: number, ground: (x: number, z: number) => number) {
  for (const H of halves) {
    let h = Infinity
    for (const t of H.skin) for (const p of t.pts) {
      _w.copy(p).applyMatrix4(t.bone.matrixWorld)
      h = Math.min(h, _w.y - ground(_w.x, _w.z) - SETTLE_GAP)
    }
    h += SAG_EXTRA
    // the shoulders' / thighs' bulk under it may press in SINK_MAX, no more (the spine bone next to the end takes ~60%
    // of the drop)
    for (const t of H.bulk) for (const p of t.pts) {
      _w.copy(p).applyMatrix4(t.bone.matrixWorld)
      h = Math.min(h, _w.y - ground(_w.x, _w.z) + (t.bone.name.startsWith('spine') ? SINK_MAX / 0.6 : SINK_MAX))
    }
    if (!(h > 0) || !Number.isFinite(h)) continue
    h = Math.min(h, SAG_MAX) * w
    _sm2.makeTranslation(0, -h, 0)
    for (const b of H.end) {
      // the tail lies on the ground, not in it
      if (b.name.startsWith('tail')) {
        _w.setFromMatrixPosition(b.matrixWorld)
        _sm3.makeTranslation(0, -Math.min(h, Math.max(0, _w.y - ground(_w.x, _w.z) - TAIL_CLEAR)), 0)
        b.matrixWorld.premultiply(_sm3)
      } else b.matrixWorld.premultiply(_sm2)
    }
    for (const [b, k] of H.mid) { _sm2.makeTranslation(0, -h * k, 0); b.matrixWorld.premultiply(_sm2) }
  }
}
/** The shoulders' and thighs' bulk (it hangs under the chest and hips): kept out of the ground belly down. */
const BULK_BONES = ['humerusL', 'humerusR', 'femurL', 'femurR'] as const
/** How far (m) the body may press into the ground belly down: the belly's and shoulders' give. */
export const SINK_MAX = 0.02
/** Belly down after sag(): lifts the whole body if its torso or the shoulders' and thighs' bulk sink past SINK_MAX. */
function unsink(animal: Animal, torso: ReturnType<typeof torsoPoints>, bulk: ReturnType<typeof torsoPoints>, w: number, ground: (x: number, z: number) => number) {
  let sink = 0
  for (const set of [torso, bulk]) for (const t of set) for (const p of t.pts) {
    _w.copy(p).applyMatrix4(t.bone.matrixWorld)
    sink = Math.max(sink, ground(_w.x, _w.z) - SINK_MAX - _w.y)
  }
  if (!(sink > 0)) return
  _sm2.makeTranslation(0, sink * w, 0)
  for (const b of (animal as unknown as { motion: { sk: { bones: THREE.Bone[] } } }).motion.sk.bones) b.matrixWorld.premultiply(_sm2)
}
/** The most sag() lowers an end of the torso (m). */
export const SAG_MAX = 0.14
/** sag() goes this much further (m): the sampled torso points sit a little inside the skin's blended underside. */
export const SAG_EXTRA = 0.015

/** Gap left under the torso (m): touching, never sinking. */
export const SETTLE_GAP = 0.005
const _T = new THREE.Matrix4(), _R = new THREE.Matrix4(), _w = new THREE.Vector3(), _hp = new THREE.Vector3(), _fp = new THREE.Vector3(), _axis = new THREE.Vector3()

/** Lays the whole torso on the ground (owner 2026-12-18: "the torso needs to be on the ground"): the library's lying and
 *  dead poses keep the hips and belly 2-13 cm up. Tilts the skeleton about the front contact so the hips come down to the
 *  same height, then lowers it so the lowest torso skin touches the ground; weight `w` (0..1). Writes every bone. */
/** settle's soft contact (m): torso points this much above the lowest still carry ~1/e of the contact. */
const SETTLE_SOFT = 0.03
const _Rm = new THREE.Matrix4(), _Tm = new THREE.Matrix4()
function settle(animal: Animal, torso: ReturnType<typeof torsoPoints>, w: number, ground: (x: number, z: number) => number) {
  const by = bonesOf(animal), bones = (animal as unknown as { motion: { sk: { bones: THREE.Bone[] } } }).motion.sk.bones
  const lowest = (hind: boolean | null, at: THREE.Vector3) => {
    let m = Infinity
    for (const t of torso) if (hind === null || t.hind === hind) for (const p of t.pts) { _w.copy(p).applyMatrix4(t.bone.matrixWorld); if (_w.y < m) { m = _w.y; at.copy(_w) } }
    return m
  }
  // the contact as a soft minimum (points within a few cm share it): the hardest lowest point jumped from one torso point
  // to another as the body rolled, and the tilt with it (AS5 T2: the getting-up roll popped in one frame, d3f64cb0)
  const contact = (hind: boolean, at: THREE.Vector3) => {
    const m = lowest(hind, at)
    let ws = 0, ys = 0
    at.set(0, 0, 0)
    for (const t of torso) if (t.hind === hind) for (const p of t.pts) {
      _w.copy(p).applyMatrix4(t.bone.matrixWorld)
      const k = Math.exp((m - _w.y) / SETTLE_SOFT)
      ws += k; ys += k * _w.y; at.addScaledVector(_w, k)
    }
    at.multiplyScalar(1 / ws)
    return ys / ws
  }
  const mid = _mid.addVectors(by.pelvis.getWorldPosition(_a), by.chest.getWorldPosition(_b)).multiplyScalar(0.5)
  const gy = ground(mid.x, mid.z) + SETTLE_GAP
  const hy = contact(true, _hp), fy = contact(false, _fp)
  // tilt: the hind contact down (or up) to the front contact's height, about the horizontal axis across the body
  _d.subVectors(_hp, _fp).setY(0)
  const run = _d.length()
  _T.identity()
  if (run > 0.05) {
    const ang = Math.max(-0.3, Math.min(0.3, Math.atan2(hy - fy, run))) * w
    _axis.crossVectors(UP, _d).normalize() // rotating by +ang about it lowers the hind end
    _R.makeTranslation(_fp.x, _fp.y, _fp.z).multiply(_Rm.makeRotationAxis(_axis, ang)).multiply(_Tm.makeTranslation(-_fp.x, -_fp.y, -_fp.z))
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

// ------------------------------------------------------------------------------------------------------------------
// AS5 transitions (art brief "### AS transitions", plan "Animation state graphs"): the graph's `via` clips. Code-made
// curves on the creature's own rig, played as library one-shots (`animal.play(VIA.drop)`), at up to 2.5x through the
// library's `speed` option (the graph's compression). Zero allocation per frame (cto AG2): scratch objects only.

/** The graph's `via` names (animGraph edges): beasts' library actions and the deer's cut clip. */
export const VIA = { drop: 'drop', getup: 'getup', grazeUp: 'graze-up' } as const

/** T1 `drop`: seconds from the rear on the hind legs to the stand. */
export const DROP_S = 0.9
/** T1: the forepaws touch down (s): the lead paw, then the other. */
export const DROP_TOUCH = [0.55, 0.65] as const
/** T1: the forepaws reach out from 0.3 s: their path's forward and upward arc at its peak (bear metres). */
export const DROP_REACH = { fwd: 0.1, up: 0.07 }
/** T1: the chest dips on landing (dropF, a share of the girdle height: ~6 cm on the bear) and is back up by DROP_S. */
export const DROP_DIP = { at: 0.66, amount: 0.4 }
/** T1: the body's rear weight (the library's `standup` rise, 1 upright .. 0 on all fours; its `dur` finite: Infinity poisons its envelope with NaN) over the drop: [s, weight]
 *  keys. Near level (rear weight 0.3: the library's torso pitch is 0 there) before the lead paw lands, all fours by 0.78 s. */
export const DROP_BODY: Track = [[0, 1], [0.08, 0.97], [0.4, 0.4], [0.55, 0.16], [0.65, 0.07], [0.78, 0], [DROP_S, 0]]
/** T1: body spring stiffness during the drop (x the library's idle 1). */
export const DROP_BODY_OMEGA = 3
/** T1: how far the head leads the body down (headPitch +, nose down), peaking as the paws land. */
export const DROP_HEAD: Track = [[0, 0], [0.4, 0.3], [0.65, 0.2], [DROP_S, 0]]

/** T2 `getup` from its side (Sleep): seconds per kind, the roll (GETUP_ROLL_S), a rest belly down (GETUP_PAUSE_S) and then the push (the bear is heavy and
 *  slow; the wolf springs up). */
export const GETUP_S: Readonly<Record<ClipKind, number>> = { bear: 2.45, boar: 2.2, wolf: 2.05 }
/** T2: seconds the roll from the side to belly down takes, every kind (art-director d3f64cb0: under 0.4 s side to belly
 *  it read as a flip; at 35% of the clip the wolf's took 0.18 s; the turn shows over the roll's middle half; round 1
 *  2026-12-19: side to belly at least 0.6 s to see). */
export const GETUP_ROLL_S = 1.15
/** T2: seconds it rests belly down between the roll and the push (art-director round 1, 2026-12-19: "roll to belly
 *  down over 0.6 s or more, pause, then push up"). */
export const GETUP_PAUSE_S = 0.25
/** T2's pause share of the clip for a kind. */
export const getupPause = (kind: ClipKind) => GETUP_PAUSE_S / GETUP_S[kind]
/** T2: the push's share where the forelegs are up and the hinds start (forelegs first, then the hind legs). */
export const GETUP_PUSH_SPLIT = 0.46
/** T2's roll share of the clip for a kind: the forelegs push from there. */
export const getupRoll = (kind: ClipKind) => GETUP_ROLL_S / GETUP_S[kind]
/** T2 from Lie (belly down, no roll): seconds per kind (the push alone, a little slower than after a roll). */
export const GETUP_BELLY_S: Readonly<Record<ClipKind, number>> = { bear: 1.35, boar: 1.2, wolf: 0.9 }
/** T2: sleeping eyes open over this many seconds first. */
export const GETUP_EYES_S = 0.3

/** T6 `graze-up`: cut from each deer's own graze (its head lift, clip seconds): no new source, no file growth. */
export const CUT_CLIPS: Readonly<Record<string, readonly { name: string; from: string; t0: number; t1: number }[]>> = {
  'red-deer': [{ name: VIA.grazeUp, from: 'graze', t0: 6.4, t1: 7.0 }],
  'red-deer-hind': [{ name: VIA.grazeUp, from: 'graze', t0: 6.4, t1: 7.0 }],
}

/** The model's clips with its cut transition clips added (`CUT_CLIPS`; once per model at load, never per frame). Clips
 *  whose source is missing are skipped; the source clips are not changed. */
export function withCutClips(model: string, clips: THREE.AnimationClip[], fps = 30): THREE.AnimationClip[] {
  const cuts = CUT_CLIPS[model]
  if (!cuts) return clips
  const out = clips.slice()
  for (const c of cuts) {
    if (out.some((k) => k.name === c.name)) continue
    const src = clips.find((k) => k.name === c.from)
    if (!src || src.duration < c.t1 - 1e-3) continue
    // (half a frame either side: the keys' float times land a hair off whole frames, and its end is exclusive)
    const cut = THREE.AnimationUtils.subclip(src, c.name, c.t0 * fps - 0.5, c.t1 * fps + 0.5, fps)
    out.push(cut)
  }
  return out
}

/** Getting up, for the lying re-pose (lieOnSide): on, the fronts' and hinds' rise (1 down .. 0 up) and the head's lying
 *  weight (ahead of the body's). */
export type GetupState = { on: boolean; w: number; kF: number; kH: number; headW: number }
const getupState = (): GetupState => ({ on: false, w: 1, kF: 1, kH: 1, headW: 1 })

type Oneshot = { name: string; t: number; dur: number; w: number; speed: number; stopping: boolean; opts: Record<string, unknown>; [k: string]: unknown }
type Posture = { name: string; t: number; w: number; target: number; fadeOut: number }
type FullLayer = { oneshots: Oneshot[]; postures: Posture[]; oneshotDefs: Record<string, unknown>; names: string[]; play(name: string, opts?: object): Promise<string>; engine: Engine }
type Engine = { cfg: { s: number }; heading: number; fr: { shC: THREE.Vector3 }; legs: { plant: THREE.Vector3; def: { s: number } }[]
  forward(h: number, out: THREE.Vector3): THREE.Vector3; left(h: number, out: THREE.Vector3): THREE.Vector3 }
const fullLayer = (animal: Animal) => (animal as unknown as { motion: { actionsLayer: FullLayer } }).motion.actionsLayer
/** Lists a via clip with the creature's actions (the Menagerie's buttons; the game plays them by name, AS3/AS4). */
const listAction = (L: FullLayer, name: string) => { if (!L.names.includes(name)) L.names.push(name) }

// the inverse of smooth(0, 1, x) on 0..1
const unSmooth = (y: number) => 0.5 - Math.sin(Math.asin(1 - 2 * Math.min(1, Math.max(0, y))) / 3)
// the lying weight whose roll (rollWeight) is `r` of the way from w0's to belly down; the roll eases in and out half as
// hard as a smoothstep (a smoothstep packed the turn into the middle 40% of the roll)
function rolled(w0: number, x: number) {
  const r = 0.5 * x + 0.5 * x * x * (3 - 2 * x)
  return 1 - ROLL_SHARE + ROLL_SHARE * unSmooth(rollWeight(w0) * (1 - r))
}

/** T2's curve at share `u` (0..1) from a lying weight `w0`, the roll ending at share `a` (getupRoll): the lying
 *  posture's weight (1 on its side, 0.5 belly down, 0 standing), the fronts' and hinds' rise and the head's weight (it
 *  leads the roll). Pure (tests). */
export function getupAt(u: number, w0 = 1, out: GetupState = getupState(), a = 0.4, pause = 0): GetupState {
  const p0 = a + pause, b = p0 + (1 - p0) * GETUP_PUSH_SPLIT
  const belly = Math.min(w0, 1 - ROLL_SHARE)
  out.kF = 1 - smooth(p0, b, u)
  out.kH = 1 - smooth(b - 0.05, 1, u)
  // 0..a: roll to belly down; then the posture holds belly down while the hinds are still down, its weight leaving with
  // them (the fronts' push comes from kF)
  const roll = w0 > belly && u < a
  out.headW = roll ? rolled(w0, Math.min(1, u / (a * 0.75))) : belly * out.kH
  out.w = roll ? rolled(w0, u / a) : belly * out.kH
  out.on = true
  return out
}

/** Each frame before the library update: while a `getup` runs, the lying posture's weight follows the clip's curve
 *  (pre-compensated for the library's own fade step this frame), the rise is staged for lieOnSide. */
function driveGetup(L: FullLayer, G: GetupState, dt: number) {
  let g: Oneshot | null = null
  for (const a of L.oneshots) if (a.name === VIA.getup && !a.stopping && a.dur > 0) g = a
  if (!g) { G.on = false; return }
  const u0 = (g.u0 as number) || 0
  const u = u0 + (1 - u0) * Math.min(1, (g.t + dt * g.speed) / g.dur)
  getupAt(u, g.w0 as number, G, g.roll as number, g.pause as number)
  let first = true
  for (const p of L.postures) {
    if (!LYING.includes(p.name)) continue
    p.target = 0
    p.w = first ? Math.min(1, G.w + (G.w > 0 ? dt / p.fadeOut : 0)) : 0
    first = false
  }
}

/** Registers `getup` (T2) on the creature: a one-shot that stands a lying (or sleeping) creature up along getupAt. Not
 *  lying: it ends at once. */
function installGetup(animal: Animal, kind: ClipKind, S: SleepState) {
  const L = fullLayer(animal)
  L.oneshotDefs[VIA.getup] = {
    kind: 'oneshot', fade: 0.05,
    start(inst: Oneshot, layer: FullLayer) {
      let w0 = 0
      for (const p of layer.postures) if (LYING.includes(p.name)) w0 += p.w
      // where it lies on the path: belly down (Lie) it pushes straight up, skipping the roll (brief 10)
      w0 = lyingPath(Math.min(1, w0), sleepEase(S.s))
      inst.w0 = w0
      inst.sleeping = layer.postures.some((p) => p.name === 'sleep' && p.w > 0)
      const belly = w0 <= 1 - ROLL_SHARE + 0.01
      inst.roll = getupRoll(kind)
      inst.pause = getupPause(kind)
      // (belly down: straight into the push, no roll and no pause)
      inst.u0 = belly ? (inst.roll as number) + (inst.pause as number) : 0
      inst.dur = w0 > 0.02 ? (belly ? GETUP_BELLY_S[kind] : GETUP_S[kind]) : 0
      // the library's stand: the lying postures let go (their weight now follows the clip), its promise resolves when
      // they are gone
      if (inst.dur > 0) void layer.play('stand')
    },
    update(inst: Oneshot) { return inst.t >= inst.dur },
    apply(P: Pose, w: number, inst: Oneshot) {
      // waking: the eyes open first
      if (inst.sleeping) P.eyelid = (P.eyelid as number) * (1 - smooth(0, GETUP_EYES_S, inst.t) * w)
    },
  }
  listAction(L, VIA.getup)
}

/** How far up a running `standup` is (0 on all fours .. 1 upright): its own envelope and rise. */
export function riseOf(a: Oneshot): number {
  const s = a.w * a.w * (3 - 2 * a.w), dur = a.dur
  return s * smooth(0, 1.1, a.t) * (Number.isFinite(dur) ? 1 - smooth(dur - 0.9, dur, a.t) : 1)
}

// drop scratch
const _df = new THREE.Vector3(), _dl = new THREE.Vector3(), _dt = new THREE.Vector3()

/** The library oneshot for T1 `drop` (`standup`: the species' own rear, whose pose it plays back down). */
export function dropDef(standup: { apply(P: Pose, w: number, inst: unknown, L: unknown): void }) {
  return {
    kind: 'oneshot', fade: 0.001,
    start(inst: Oneshot, L: FullLayer) {
      // the rear it starts from: the running standup's rise (its own envelope), which stops showing at once
      let u0 = 0, look: unknown = null
      for (const a of L.oneshots) {
        if (a.name !== 'standup') continue
        const up = riseOf(a)
        if (up > u0) { u0 = up; look = a.look }
        a.w = 0; a.stopping = true
      }
      inst.u0 = u0
      inst.dur = u0 > 0.02 ? DROP_S : 0
      // the standup's pose at a held rise: its clock past the rise and in a sniff's pause (no nose-up sniff)
      inst.pose = { t: 1.7, dur: 1e9, look, opts: {}, tune: {} }
    },
    update(inst: Oneshot) { return inst.t >= inst.dur },
    apply(P: Pose, w: number, inst: Oneshot, L: FullLayer) {
      if (!(inst.dur > 0)) return
      const t = inst.t, u = (inst.u0 as number) * trackAt(DROP_BODY, t) * w
      standup.apply(P, u, inst.pose, L)
      const e = L.engine, s = e.cfg.s
      // the forepaws: from hanging at the chest out and down onto their plants, the lead first (no slide: they end on
      // the plants the gait takes them from)
      const fwd = e.forward(e.heading, _df), lat = e.left(e.heading, _dl)
      for (let i = 0; i < 2; i++) {
        const p = smooth(0.12, DROP_TOUCH[i], t), arc = Math.sin(Math.PI * p)
        const Ld = e.legs[i].def
        _dt.copy(e.fr.shC).addScaledVector(fwd, 0.26 * s).addScaledVector(lat, Ld.s * 0.1 * s)
        _dt.y -= 0.34 * s
        _dt.lerp(e.legs[i].plant, p).addScaledVector(fwd, DROP_REACH.fwd * s * arc)
        _dt.y += DROP_REACH.up * s * arc
        const k = smooth(0, 0.3, Math.max(u, 1 - smooth(DROP_TOUCH[i], DROP_S, t))) * w
        if (k <= 0) continue
        const leg = P.legs[i] as unknown as { target: THREE.Vector3; reach: number }
        leg.target.lerp(_dt, k / Math.max(1e-3, leg.reach * (1 - k) + k))
        leg.reach = leg.reach * (1 - k) + k
      }
      // weight: the head and chest lead down, the chest dips on landing and comes back up
      P.headPitch = (P.headPitch as number) + trackAt(DROP_HEAD, t) * w
      const dip = Math.sin(Math.PI * smooth(DROP_TOUCH[0], DROP_S, t)) * smooth(DROP_TOUCH[0], DROP_DIP.at, t)
      P.dropF = (P.dropF as number) + DROP_DIP.amount * dip * w
      // (the body follows the drop without the library's lazy spring: it falls, it does not float down)
      P.bodyOmega = Math.max(P.bodyOmega as number, DROP_BODY_OMEGA * w)
      // the hind paws stay planted the whole time
      P.holdFeet = Math.max(P.holdFeet as number, w)
      P.gaitW = (P.gaitW as number) * (1 - w * (1 - smooth(0.8, DROP_S, t)))
    },
  }
}

/** Registers `drop` (T1) on a creature whose species can rear (`standup`); others are left as they are. */
export function installDrop(animal: Animal): boolean {
  const L = fullLayer(animal)
  const standup = L?.oneshotDefs?.standup as Parameters<typeof dropDef>[0] | undefined
  if (!standup) return false
  L.oneshotDefs[VIA.drop] = dropDef(standup)
  listAction(L, VIA.drop)
  installWrists(animal)
  return true
}

/** Reared forepaws (art brief 12.3): the forearms in front of the chest with the wrists as far apart as the shoulder
 *  joints; the wrist (metacarpus against the forearm) flexed `flex` deg with the paw toward the ground and `inward` deg
 *  toward the midline, the toes curled `toes` deg more. */
export const WRIST = { flex: 55, inward: 10, toes: 18 } as const
/** The paws' dangle with the Menagerie's held-rear sway (menagerieRear.ts): their swing (deg, side to side; the body's
 *  is BEAR_SWAY_DEG) and how far it lags the body's (s). */
export const PAW_SWING = { deg: 4, lagS: 0.4 } as const
/** The wrists' curves: `rise`, the flex's share over the standup's rise (0 on all fours .. 1 up: the paws leave the
 *  ground straight, then hang); `drop`, the share kept over T1 `drop` (s: all of it at the join, none once the paws
 *  reach for their plants). Built once per page (FB13): every bear shares them. */
export type WristCurves = { readonly rise: Track; readonly drop: Track }
let wristMemo: WristCurves | null = null
export function wristCurves(): WristCurves {
  if (wristMemo) return wristMemo
  const keys = (n: number, end: number, f: (x: number) => number): Track => Array.from({ length: n + 1 }, (_, i) => [end * i / n, f(end * i / n)] as const)
  wristMemo = Object.freeze({
    rise: keys(10, 1, (u) => smooth(0.3, 0.85, u)),
    drop: keys(12, DROP_S, (t) => 1 - smooth(0.04, DROP_TOUCH[0] - 0.1, t)),
  })
  return wristMemo
}

/** The wrist layer's state (tests read it): `w` the flex's weight this frame (0 .. 1). */
export type WristState = { w: number; curves: WristCurves }

// wrist scratch
const _wE = new THREE.Vector3(), _wW = new THREE.Vector3(), _wK = new THREE.Vector3(), _wF = new THREE.Vector3(), _wP = new THREE.Vector3()
const _wD = new THREE.Vector3(), _wT = new THREE.Vector3(), _wAx = new THREE.Vector3(), _wIn = new THREE.Vector3(), _wC = new THREE.Vector3()
const _wFw = new THREE.Vector3(), _wQ = new THREE.Quaternion(), _wQ2 = new THREE.Quaternion(), _wI = new THREE.Quaternion(), _wM = new THREE.Matrix4()
const DOWN = new THREE.Vector3(0, -1, 0)

/** M := T(p) R T(-p): the rotation `q` about the point `p`. */
function aboutPoint(out: THREE.Matrix4, p: THREE.Vector3, q: THREE.Quaternion) {
  out.makeRotationFromQuaternion(q)
  _wC.copy(p).applyQuaternion(q)
  return out.setPosition(p.x - _wC.x, p.y - _wC.y, p.z - _wC.z)
}

/** The flex's weight this frame: the standup's rise through `rise`, or over a drop the rise it left through `drop`. */
function wristWeight(L: FullLayer, C: WristCurves): number {
  let w = 0
  for (const a of L.oneshots) {
    if (a.name === 'standup' && !a.stopping) w = Math.max(w, trackAt(C.rise, riseOf(a)))
    else if (a.name === VIA.drop && a.dur > 0) w = Math.max(w, trackAt(C.rise, (a.u0 as number) || 0) * trackAt(C.drop, a.t) * Math.min(1, a.w ?? 1))
  }
  return w
}

/**
 * Bends the forepaws' wrists while the creature is up on its hind legs (`standup`) and into `drop` (12.3); the library
 * rears with the forearms crossing in, so they are first brought round to shoulder width. Laid on the
 * world matrices the library posed (its bones are flat), before they are uploaded; nothing allocated per frame.
 */
export function installWrists(animal: Animal): WristState | null {
  const a = animal as unknown as { update(dt: number): unknown; render: { update(): unknown } }
  const by = bonesOf(animal), L = fullLayer(animal)
  const legs: ForeLeg[] = (['L', 'R'] as const).map((s) => ({ humerus: by['humerus' + s], radius: by['radius' + s], meta: by['metacarpus' + s], paw: by['fpaw' + s] }))
  if (!L?.oneshotDefs?.standup || !by.chest || legs.some((l) => !l.humerus || !l.radius || !l.meta || !l.paw)) return null
  const st: WristState = { w: 0, curves: wristCurves() }
  let fresh = false
  const update = a.update.bind(a)
  a.update = (dt: number) => { fresh = true; return update(dt) }
  const render = a.render.update.bind(a.render)
  a.render.update = () => {
    // (read in the render step: by then the library has started and stopped this frame's one-shots, so the drop's first
    // frame reads the rise it took over)
    if (fresh) { st.w = wristWeight(L, st.curves); if (st.w > 0) bendWrists(L, by.chest, legs, st.w) }
    fresh = false
    return render()
  }
  return st
}

type ForeLeg = { humerus: THREE.Bone; radius: THREE.Bone; meta: THREE.Bone; paw: THREE.Bone }

/** Lays the reared forelegs at weight `k`: forearms brought round to shoulder width, wrists bent, toes curled. */
function bendWrists(L: FullLayer, chest: THREE.Bone, legs: readonly ForeLeg[], k: number) {
  const lat = L.engine.left(L.engine.heading, _wIn), fwd = L.engine.forward(L.engine.heading, _wFw)
  _wC.setFromMatrixPosition(chest.matrixWorld)
  for (const leg of legs) {
    _wE.setFromMatrixPosition(leg.radius.matrixWorld)
    _wW.setFromMatrixPosition(leg.meta.matrixWorld)
    // 1. the forearm turns about the elbow (about the vertical) until the wrist is as far out as the shoulder joint
    const side = Math.sign(_wT.subVectors(_wE, _wC).dot(lat)) || 1
    _wP.subVectors(_wW, _wE).setY(0)
    const r = _wP.length()
    if (r > 1e-4) {
      const want = Math.min(0.98, Math.max(-0.98, (_wT.setFromMatrixPosition(leg.humerus.matrixWorld).sub(_wE).dot(lat)) / r))
      const ahead = Math.sign(_wP.dot(fwd)) || 1
      _wD.copy(fwd).multiplyScalar(ahead * Math.sqrt(1 - want * want)).addScaledVector(lat, want)
      _wQ.setFromUnitVectors(_wP.divideScalar(r), _wD)
      _wQ2.copy(_wI).slerp(_wQ, k)
      aboutPoint(_wM, _wE, _wQ2)
      leg.radius.matrixWorld.premultiply(_wM); leg.meta.matrixWorld.premultiply(_wM); leg.paw.matrixWorld.premultiply(_wM)
      _wW.setFromMatrixPosition(leg.meta.matrixWorld)
    }
    // 2. the wrist: the metacarpus and paw turn about it onto the bend, toward the ground and a little to the midline
    _wK.setFromMatrixPosition(leg.paw.matrixWorld)
    _wF.subVectors(_wW, _wE).normalize() // the forearm
    _wP.subVectors(_wK, _wW).normalize() // the metacarpus now
    _wD.copy(DOWN).addScaledVector(lat, -side * Math.tan(WRIST.inward * RAD))
    _wD.addScaledVector(_wF, -_wD.dot(_wF))
    if (_wD.lengthSq() < 1e-6) _wD.copy(fwd).addScaledVector(_wF, -fwd.dot(_wF))
    _wD.normalize()
    _wT.copy(_wF).multiplyScalar(Math.cos(WRIST.flex * RAD)).addScaledVector(_wD, Math.sin(WRIST.flex * RAD))
    _wQ.setFromUnitVectors(_wP, _wT)
    _wQ2.copy(_wI).slerp(_wQ, k)
    aboutPoint(_wM, _wW, _wQ2)
    leg.meta.matrixWorld.premultiply(_wM); leg.paw.matrixWorld.premultiply(_wM)
    // 3. the toes (the paw bone, along its own y axis) carry the bend on, `toes` deg past the metacarpus: the library
    // rears with them turned up, claws to the sky
    _wAx.setFromMatrixColumn(leg.paw.matrixWorld, 1).normalize()
    _wT.copy(_wF).multiplyScalar(Math.cos((WRIST.flex + WRIST.toes) * RAD)).addScaledVector(_wD, Math.sin((WRIST.flex + WRIST.toes) * RAD))
    _wQ.setFromUnitVectors(_wAx, _wT)
    _wQ2.copy(_wI).slerp(_wQ, k)
    aboutPoint(_wM, _wK.setFromMatrixPosition(leg.paw.matrixWorld), _wQ2)
    leg.paw.matrixWorld.premultiply(_wM)
  }
}

/** The paw bone's height over the ground standing (m): no joint of a leg below it while getting up. */
export const LEG_CLEAR: Readonly<Record<ClipKind, number>> = { bear: 0.04, boar: 0.06, wolf: 0.036 }
const _gp = new THREE.Vector3(), _gq = new THREE.Quaternion(), _gax = new THREE.Vector3()
/** Swings each leg about its shoulder / hip (about the body's long axis) just far enough that its elbow / knee, wrist /
 *  hock and paw clear the ground (LEG_CLEAR): a leg already clear is left as it is. Writes the bones' world matrices. */
function groundLegs(animal: Animal, kind: ClipKind, chains: { fore: boolean; bones: THREE.Bone[] }[], ground: (x: number, z: number) => number) {
  const by = bonesOf(animal)
  _gax.subVectors(by.chest.getWorldPosition(_a), by.pelvis.getWorldPosition(_b)).normalize()
  const gy = ground(_a.x, _a.z) + LEG_CLEAR[kind]
  for (const c of chains) {
    for (let k = 0; k < 4; k++) c.bones[k].matrixWorld.decompose(J[k], ROT[k], SC[k])
    const low = (al: number) => {
      _gq.setFromAxisAngle(_gax, al)
      let m = Infinity
      for (let k = 1; k < 4; k++) m = Math.min(m, _gp.subVectors(J[k], J[0]).applyQuaternion(_gq).add(J[0]).y)
      return m - gy
    }
    if (low(0) >= 0) continue
    // the way that lifts it (toward under the body), then bisect to the touch
    const sg = low(0.3) > low(-0.3) ? 1 : -1
    let lo = 0, hi = 1.6
    if (low(sg * hi) < 0) lo = hi
    else for (let i = 0; i < 18; i++) { const mid = (lo + hi) / 2; if (low(sg * mid) < 0) lo = mid; else hi = mid }
    _gq.setFromAxisAngle(_gax, sg * hi)
    for (let k = 1; k < 4; k++) {
      _gp.subVectors(J[k], J[0]).applyQuaternion(_gq).add(J[0])
      NQ[k].copy(_gq).multiply(ROT[k])
      c.bones[k].matrixWorld.compose(_gp, NQ[k], SC[k])
    }
    // (the shoulder / hip bone itself turns too: its segment leads to the elbow / knee)
    NQ[0].copy(_gq).multiply(ROT[0])
    c.bones[0].matrixWorld.compose(J[0], NQ[0], SC[0])
  }
}
