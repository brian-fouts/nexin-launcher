// The archer's shot as a volley lob (art-director review of ce361ab4, 2026-12-19): over Mixamo's "Shooting Arrow" the
// Menagerie turns a few bones after the mixer each frame (no new art), like the dragons' body-language layer:
// - aim: she bends at the waist toward her draw side and raises a straight bow arm ARCHER_AIM.elevation above level,
//   the bow upright (no cant, square to the arrow), the drawing hand anchored at the corner of her jaw (full draw);
// - follow-through: the bow arm holds up ARCHER_FOLLOW.hold s after the release while the string hand flicks back past
//   her ear, then the bow lowers over ARCHER_FOLLOW.lower s, staying upright (the clip flips it flat within 0.2 s);
// - then the layer fades out over the clip's own pose (the next volley arrow, or the idle).
// Only world-space rotations of the bones (spine, both arms, the bow hand): sizes and the skin are the clip's. No
// allocation per frame (scratch objects; bones looked up once).
import * as THREE from 'three'
import { ARROW_TIMING, BOW_AXIS } from './menagerieProps'

export const ARCHER_AIM = {
  /** Degrees above level of the arrow (anchor to the bow's rest) at full draw and release; the straight bow arm points
   *  at the bow hand on that line, a few degrees steeper. */
  elevation: 38,
  /** Metres from the anchor along the arrow to the bow hand's wrist (a full ~70 cm draw to the rest). */
  reach: 0.7,
  /** The share of the raise that comes from bending at the waist (spread over the three spine bones). */
  spineShare: 0.55,
  /** Clip seconds over which the bow arm comes up and the bow turns upright (while she draws). */
  raise: [2.0, 2.8] as const,
  /** Clip seconds over which the drawing hand comes to the anchor. */
  draw: [2.2, 2.8] as const,
  /** The anchor, from her Head bone, in the bent aim frame (m): below it, forward of it (to the face), to the draw side. */
  anchor: { down: 0.09, fwd: 0.02, side: 0.07 },
}

export const ARCHER_FOLLOW = {
  /** Real seconds the bow arm stays up after the release. */
  hold: 0.3,
  /** Real seconds of the string hand's flick back past the ear, and how far (m, in her bent frame): back, out, up. */
  flick: 0.08, back: 0.16, out: 0.04, up: 0.06,
  /** Real seconds the bow takes to come down after the hold, and the bow arm's angle then (degrees above level). */
  lower: 0.4, lowered: -35,
  /** Real seconds the layer takes to hand back to the clip (next volley arrow, or the idle). */
  fade: 0.35,
}


const UP = new THREE.Vector3(0, 1, 0)
const ID = new THREE.Quaternion()
const rad = THREE.MathUtils.degToRad
const ss = (a: number, b: number, x: number) => { const u = Math.min(1, Math.max(0, (x - a) / (b - a))); return u * u * (3 - 2 * u) }

type Phase = 'off' | 'aim' | 'follow' | 'fade'

export class ArcherPose {
  private b: Record<string, THREE.Object3D | null>
  private phase: Phase = 'off'
  private since = 0
  private fadeW = 0
  private v = { aim: new THREE.Vector3(), side: new THREE.Vector3(), dir: new THREE.Vector3(), a: new THREE.Vector3(), c: new THREE.Vector3(),
    d: new THREE.Vector3(), e: new THREE.Vector3(), w: new THREE.Vector3(), p: new THREE.Vector3(), q: new THREE.Quaternion(),
    pq: new THREE.Quaternion(), wq: new THREE.Quaternion(), bend: new THREE.Quaternion(), r: new THREE.Quaternion(), q2: new THREE.Quaternion(),
    f: new THREE.Vector3(), g: new THREE.Vector3(), k: new THREE.Vector3() }

  constructor(bone: (name: string) => THREE.Object3D | null) {
    const names = ['Spine', 'Spine1', 'Spine2', 'Head', 'LeftArm', 'LeftForeArm', 'LeftHand', 'Left_arch1', 'RightArm', 'RightForeArm',
      'RightHand', 'RightHandIndex1']
    this.b = Object.fromEntries(names.map((n) => [n, bone(n)]))
  }

  /** Where the layer is: off, aiming (raise and draw), following through, or fading back to the clip. */
  get state(): Phase { return this.phase }

  /**
   * Per frame, after the mixer, before the props (they read the hands). `clip`: the one-shot playing (name, clip time),
   * or null; `facing`: her facing (unit, world). The model's matrices must be current; on return the moved bones'
   * are again.
   */
  apply(dt: number, clip: { name: string; time: number } | null, facing: THREE.Vector3) {
    const shooting = clip?.name === 'shoot', t = clip?.time ?? 0, rel = ARROW_TIMING.release, F0 = ARCHER_FOLLOW
    const raising = shooting && t < rel && ss(ARCHER_AIM.raise[0], ARCHER_AIM.raise[1], t) > 0
    if (this.phase === 'follow') {
      // the follow-through runs its course even when the clip ends or a volley's next arrow starts (the reach for the
      // quiver), then hands back; a new draw takes over
      this.since += dt
      if (raising || (this.since >= F0.hold + F0.lower && !(shooting && t >= rel))) { this.phase = 'fade'; this.fadeW = 1 }
    } else if (shooting && t >= rel) { if (this.phase === 'aim') { this.phase = 'follow'; this.since = 0 } }
    else if (raising && this.phase !== 'aim') this.phase = 'aim'
    else if (this.phase === 'aim' && !raising) { this.phase = 'fade'; this.fadeW = 1 }
    if (this.phase === 'fade' && raising) this.phase = 'aim'
    if (this.phase === 'fade' && (this.fadeW -= dt / ARCHER_FOLLOW.fade) <= 0) { this.fadeW = 0; this.phase = 'off' }
    if (this.phase === 'off') return
    const F = ARCHER_FOLLOW, A = ARCHER_AIM
    let wBody: number, wDraw: number, elev: number, flick = 0
    if (this.phase === 'aim') {
      wBody = ss(A.raise[0], A.raise[1], t); wDraw = ss(A.draw[0], A.draw[1], t); elev = A.elevation
    } else if (this.phase === 'follow') {
      const low = ss(F.hold, F.hold + F.lower, this.since)
      wBody = 1; wDraw = 1 - low; elev = A.elevation + (F.lowered - A.elevation) * low; flick = ss(0, F.flick, this.since)
    } else { wBody = ss(0, 1, this.fadeW); wDraw = 0; elev = F.lowered }
    this.pose(wBody, wDraw, elev, flick, facing)
  }

  private pose(wBody: number, wDraw: number, elev: number, flick: number, facing: THREE.Vector3) {
    const { aim, side, dir, a, c, d, e, w, p, q, bend } = this.v, b = this.b
    aim.copy(facing).setY(0)
    if (aim.lengthSq() < 1e-8) aim.set(0, 0, 1)
    aim.normalize()
    side.crossVectors(aim, UP) // her right, the draw side; turning about it raises what points along `aim`
    const E = rad(elev)
    dir.copy(aim).multiplyScalar(Math.cos(E)).addScaledVector(UP, Math.sin(E)) // the arrow's line
    // 1. bend at the waist toward the draw side (side-on, that tips the shoulder line and the arrow up)
    const beta = rad(ARCHER_AIM.spineShare * Math.max(0, elev)) * wBody
    bend.setFromAxisAngle(side, beta)
    if (beta > 0) for (const n of ['Spine', 'Spine1', 'Spine2']) this.turn(b[n], q.setFromAxisAngle(side, beta / 3))
    // 2. the bow arm straight, pointing at where the arrow's line from the anchor puts the bow hand (the arrow then lies
    // along the arm, aimed the way she faces)
    const anchor = this.anchor(this.v.k, aim, side, bend, 0)
    const sh0 = b.LeftArm
    if (anchor && sh0) {
      w.copy(anchor).addScaledVector(dir, ARCHER_AIM.reach).sub(sh0.getWorldPosition(a)).normalize()
      this.aimBone(sh0, b.LeftForeArm, w, wBody)
      this.aimBone(b.LeftForeArm, b.LeftHand, w, wBody)
    }
    // 3. the bow upright: no cant, square to the arrow while it points up (straight up once the arm is below level)
    const arch = b.Left_arch1, hand = b.LeftHand
    if (arch && hand) {
      const Eb = Math.max(0, E)
      c.copy(UP).multiplyScalar(Math.cos(Eb)).addScaledVector(aim, -Math.sin(Eb))
      arch.getWorldQuaternion(q); a.copy(BOW_AXIS).applyQuaternion(q)
      q.setFromUnitVectors(a, c)
      this.turn(hand, this.v.r.slerpQuaternions(ID, q, wBody))
    }
    // 4. the drawing hand at the anchor (two-bone reach), flicking back past the ear after the release
    const head = b.Head, sh = b.RightArm, el = b.RightForeArm, wr = b.RightHand, idx = b.RightHandIndex1
    if (wDraw <= 0 || !head || !sh || !el || !wr) return
    this.anchor(p, aim, side, bend, flick) // the nock's target
    for (let k = 0; k < 2; k++) {
      // the wrist goes where the nock (toward the index finger, as the arrow props read it) lands on the anchor
      wr.getWorldPosition(w)
      if (idx) w.sub(a.copy(w).lerp(idx.getWorldPosition(d), 0.7)).add(p)
      else w.copy(p)
      const S = sh.getWorldPosition(a), Ep = el.getWorldPosition(d), H = wr.getWorldPosition(e)
      const l1 = Ep.distanceTo(S), l2 = H.distanceTo(Ep)
      c.subVectors(w, S)
      const len = Math.min(Math.max(c.length(), Math.abs(l1 - l2) + 1e-4), l1 + l2 - 1e-4)
      c.normalize()
      const cosA = (l1 * l1 + len * len - l2 * l2) / (2 * l1 * len), sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA))
      // the elbow back along the arrow line and a little out: pole minus its part along the reach
      H.copy(dir).negate().addScaledVector(side, 0.25)
      H.addScaledVector(c, -H.dot(c)).normalize()
      H.multiplyScalar(l1 * sinA).addScaledVector(c, l1 * cosA).add(S) // the elbow's target
      this.aimBone(sh, el, H.sub(S).normalize(), wDraw)
      el.getWorldPosition(Ep); wr.getWorldPosition(e)
      this.aimBone(el, wr, w.sub(Ep).normalize(), wDraw)
    }
  }

  /** The anchor at the corner of her jaw (world, into `out`), `flick` (0-1) of the way back past her ear; null: no head. */
  private anchor(out: THREE.Vector3, aim: THREE.Vector3, side: THREE.Vector3, bend: THREE.Quaternion, flick: number): THREE.Vector3 | null {
    const head = this.b.Head
    if (!head) return null
    const A = ARCHER_AIM.anchor, F = ARCHER_FOLLOW
    out.copy(UP).multiplyScalar(-A.down).addScaledVector(aim, A.fwd - F.back * flick).addScaledVector(side, A.side + F.out * flick)
      .addScaledVector(UP, F.up * flick).applyQuaternion(bend)
    return out.add(head.getWorldPosition(this.v.g))
  }

  /** Turns `bone` (world rotation `r`, about its own pivot) and refreshes its matrices and its children's. */
  private turn(bone: THREE.Object3D | null, r: THREE.Quaternion) {
    if (!bone?.parent) return
    const { pq, wq } = this.v
    bone.parent.getWorldQuaternion(pq)
    bone.getWorldQuaternion(wq).premultiply(r)
    bone.quaternion.copy(pq.invert().multiply(wq))
    bone.updateMatrixWorld(true)
  }

  /** Turns `bone` (weight `wt`) so its child `tip` lies along unit `to` from it. */
  private aimBone(bone: THREE.Object3D | null, tip: THREE.Object3D | null, to: THREE.Vector3, wt: number) {
    if (!bone || !tip || wt <= 0) return
    const { f, g, q2, r } = this.v
    const from = tip.getWorldPosition(f).sub(bone.getWorldPosition(g)).normalize()
    q2.setFromUnitVectors(from, to)
    this.turn(bone, r.slerpQuaternions(ID, q2, wt))
  }
}
