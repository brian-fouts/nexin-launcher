// The Vampire's wings (plan 2026-12-08 step 17d, CTO V6): the body moves with Mixamo clips; the 12 wing bones
// (wing_<L|R>_<root|upper|forearm|digit1..3>, added on Spine2 by the art build) get rotation-only tracks made here.
// Per clip a short list of key poses (wrap, fold, flare, strike, flinch, bite, half, crumple) is eased into a curve,
// sampled at WINGS.fps, kept off the floor and merged into the clip. Built once per clip at load (cached, shared by
// every clone and by the Crowd); nothing per frame or per instance.
//
// Frames: "model" = the glTF scene (y up, facing +z, the creature's left +x). Each wing bone's bind frame is
// model-aligned; its bind vector is its child joint's translation (digits: extras.wingTip). Body poses are given
// relative to the spine (they bend with it); `crumple` is given in the model frame (the wings lie on the floor).
import * as THREE from 'three'

export const WINGS = { fps: 15, blend: 0.25, floor: 0.02, unbend: 0.85 }
export const PARTS = ['root', 'upper', 'forearm', 'digit1', 'digit2', 'digit3'] as const
export type Part = (typeof PARTS)[number]
type Side = 'L' | 'R'
const PARENT: Record<Part, Part | null> = { root: null, upper: 'root', forearm: 'upper', digit1: 'forearm', digit2: 'forearm', digit3: 'forearm' }
const CHILD: Partial<Record<Part, Part>> = { root: 'upper', upper: 'forearm', forearm: 'digit1' }
const boneName = (s: Side, p: Part) => `wing_${s}_${p}`
type V = [number, number, number]

/** Wing poses for the left wing in the model frame (the right one is its mirror): a bone direction per part, or one
 * rotation of the whole bind wing (`rigid`, degrees about x, y, z in that order). The digits are a `fan`: the forearm's
 * direction turned toward `toward` by deg[0] < deg[1] < deg[2] (< 180), so the struts keep their order and never
 * fold back past the forearm. */
export type Pose = { frame: 'body' | 'model'; dirs?: Partial<Record<Part, V>>; fan?: { toward: V; deg: V }; rigid?: V }
export const POSES: Record<string, Pose> = {
  // folded flat on the back (17R, the human vampire: roots in slits at the shoulder blades): upper arm out along the
  // back, forearm up and out to the wrist peak over the shoulder, digits closed back down along it (nearly antiparallel
  // to the forearm, so the membrane between them closes to a strip), hanging just behind the back
  fold: { frame: 'body', dirs: { upper: [0.2, -0.11, -0.15], forearm: [0.45, 1, 0.06] }, fan: { toward: [0.3, -0.94, -0.05], deg: [168, 171, 174] } },
  // idle life (17Rc): the fold with the elbows lifted a little (the wrist peak rises ~3 cm, then settles), and a twitch
  // (the struts part a few degrees, the membrane flicks open and shut)
  foldUp: { frame: 'body', dirs: { upper: [0.2, -0.02, -0.15], forearm: [0.42, 1, 0.04] }, fan: { toward: [0.3, -0.94, -0.05], deg: [168, 171, 174] } },
  twitch: { frame: 'body', dirs: { upper: [0.2, -0.09, -0.15], forearm: [0.45, 1, 0.06] }, fan: { toward: [0.3, -0.94, -0.05], deg: [156, 163, 170] } },
  // wrapped forward round the body like a cloak, tips in front of the shins
  wrap: { frame: 'body', dirs: { upper: [0.55, 0.45, 0.45], forearm: [0.02, -0.35, 0.95] }, fan: { toward: [-0.1, -1, 0.36], deg: [42, 56, 72] } },
  // flared in the leap: the bind wing swept back and lowered (stays in the Menagerie view), world-aligned
  leap: { frame: 'model', rigid: [-8, -45, -40] },
  // flared: the bind wing (struts spread, membrane taut) turned out and a little back
  flare: { frame: 'body', rigid: [-8, 0, 0] },
  // the attack's strike: the flare swept forward
  strike: { frame: 'body', rigid: [-10, -35, -4] },
  // the attack's wind-up and strike (17Rc round 2): the same, rolled 14 deg out and down, so the wings spread wide
  // to the sides instead of standing up as a sail over his head
  spread: { frame: 'body', rigid: [-8, 0, -14] },
  rake: { frame: 'body', rigid: [-10, -35, -14] },
  // the pounce's downstroke (17Re: fliers always flap): the spread swept down and forward, tips toward the floor (span stays <= 4 m)
  beatDown: { frame: 'body', rigid: [40, 0, -60] },
  // the fist strike (17Rf): on the punch the wings pull in tight, elbows back, out of the arm's way
  tuck: { frame: 'body', dirs: { upper: [0.15, -0.11, -0.3], forearm: [0.35, 1, -0.3] }, fan: { toward: [0.3, -0.94, -0.12], deg: [170, 173, 176] } },
  // the wing strike (17Rf): wound up flared back (rolled out and down like the spread, so no sail over his head),
  // then whipped forward together, tips slashing down in front of him
  windBack: { frame: 'body', rigid: [-25, 55, -60] },
  slam: { frame: 'body', rigid: [70, -60, -40] },
  // its follow-through (17Rf round 2): the tips keep travelling down and in after the slam
  slamFollow: { frame: 'body', rigid: [88, -52, -52] },
  // half-open, curling forward round the prey
  bite: { frame: 'body', dirs: { upper: [0.6, 0.35, 0.35], forearm: [0.25, -0.1, 0.95] }, fan: { toward: [-0.2, -0.6, 0.75], deg: [30, 45, 62] } },
  // limp on the floor beside the body, struts bent in a loose fan (not a flat rug)
  crumple: { frame: 'model', dirs: { upper: [0.75, -0.65, -0.1], forearm: [0.85, 0.2, 0.15] }, fan: { toward: [0.3, -0.35, -0.9], deg: [30, 60, 95] } },
}
/** Blends of two poses (slerp of the bones' local rotations). */
const MIX: Record<string, [string, string, number]> = {
  flinch: ['fold', 'flare', 0.3], half: ['fold', 'flare', 0.45],
  // 17Re life: the pounce lands folding in two steps, the feed mantles, the rise's holds stir
  spreadHalf: ['fold', 'spread', 0.5], biteOpen: ['bite', 'flare', 0.25], crumpleUp: ['crumple', 'flare', 0.12], halfFold: ['fold', 'flare', 0.3],
  // 17Rf: the wing strike's whip pulls the wings half shut before they snap forward (never broadside past 4 m)
  whip: ['fold', 'windBack', 0.5],
  // round 2: the membrane ripples as the follow-through eases (the digits part toward the half-open spread)
  slamRipple: ['slamFollow', 'spreadHalf', 0.3],
  // the feed's exit (17Rf round 2): unmantled in steps over ~0.7 s, no snap to the fold
  biteHalf: ['bite', 'fold', 0.45], biteFold: ['bite', 'fold', 0.8],
}

/** Key poses per clip: [seconds, pose]; plus a sway (degrees, cycles per clip, axis) on the roots. */
export function timeline(name: string, d: number, landing?: number): { keys: [number, string][]; sway?: { deg: number; axis: 'y' | 'z' }; unbend?: number } {
  switch (name) {
    // folded flat in idle too (17R: the human vampire's clothes stay in view; the cloak wrap hid them)
    // with slow life (17Rc): a peak rise and settle mid-clip, a membrane twitch late in it; starts and ends folded
    case 'idle': return { keys: [[0, 'fold'], [0.3 * d, 'fold'], [0.45 * d, 'foldUp'], [0.6 * d, 'fold'], [0.78 * d, 'fold'], [0.78 * d + 0.12, 'twitch'], [0.78 * d + 0.3, 'fold']], sway: { deg: 3, axis: 'z' } }
    // the sneak walk keeps the default unbend (17Rc: less of it wrapped the fold over his bent head)
    case 'walk': case 'run': case 'dash': return { keys: [[0, 'fold']], sway: { deg: 4, axis: 'y' } }
    // the wide spread of the attack (17Rd): on the human the plain flare stood up over his head as a sail
    case 'hiss': return { keys: [[0, 'fold'], [0.25, 'spread'], [Math.max(0.85, d - 0.5), 'spread'], [Math.max(1.1, d - 0.15), 'fold']] }
    // one flare on the wind-up, the forward sweep on the strike, then folded (17Rc: no second pump)
    case 'attack': return { keys: [[0, 'fold'], [0.2 * d, 'spread'], [0.36 * d, 'spread'], [0.42 * d, 'rake'], [0.55 * d, 'rake'], [0.8 * d, 'fold']] }
    // pounce (17Re): spread on take-off, one full wingbeat in the air (down, up), then folded over ~0.6 s after landing
    case 'pounce': {
      const land = landing ?? 0.7 * d, up = Math.max(0.3, land - 0.95)
      return { keys: [[0, 'fold'], [up, 'spread'], [up + 0.3, 'beatDown'], [up + 0.6, 'spread'], [land, 'spread'], [land + 0.3, 'spreadHalf'], [land + 0.6, 'fold']] }
    }
    // fist strike (17Rf): a small flare on the wind-up, wings tucked back while the fist lands, refolded by the end
    case 'punch': return { keys: [[0, 'fold'], [0.18 * d, 'flinch'], [0.4 * d, 'tuck'], [0.7 * d, 'tuck'], [Math.max(0.85 * d, d - 0.1), 'fold']] }
    // wing strike (17Rf): open, wound up flared back while the arms rise, whipped forward together as he slams down,
    // followed through (round 2: tips on down and in, the membrane rippling; no still canopy), then refolded
    case 'wingstrike': return { keys: [[0, 'fold'], [0.17 * d, 'spreadHalf'], [0.33 * d, 'windBack'], [0.43 * d, 'windBack'], [0.48 * d, 'whip'], [0.53 * d, 'slam'], [0.6 * d, 'slamFollow'], [0.67 * d, 'slamRipple'], [0.8 * d, 'spreadHalf'], [d - 0.05, 'fold']] }
    case 'hit': return { keys: [[0, 'fold'], [0.2, 'flinch'], [Math.max(0.5, 0.8 * d), 'fold']] }
    // a short spasm, then limp (crumple hangs from the shoulders while the body falls, and lies on the floor after)
    case 'die': return { keys: [[0, 'fold'], [0.15, 'flinch'], [0.35, 'flinch'], [0.6, 'crumple']] }
    // feed (17Re): curled forward round the prey, mantling (a little open and back) every ~0.6 s while he bites
    case 'bite': {
      const k: [number, string][] = [[0, 'fold'], [0.3, 'bite']]
      for (let t = 0.9, i = 0; t < d - 1.1; t += 0.6, i++) k.push([t, i % 2 ? 'bite' : 'biteOpen'])
      return { keys: [...k, [d - 0.8, 'bite'], [d - 0.55, 'biteHalf'], [d - 0.3, 'biteFold'], [d - 0.05, 'fold']] }
    }
    // rise (17Re): the struts stir in the floor hold, the half-open hold settles in two steps
    case 'rise': return { keys: [[0, 'crumple'], [0.15 * d, 'crumpleUp'], [0.3 * d, 'crumple'], [0.55 * d, 'half'], [0.68 * d, 'halfFold'], [0.76 * d, 'half'], [0.85 * d, 'fold']] }
    default: return { keys: [[0, 'fold']] }
  }
}

type Wing = { bones: Record<Part, THREE.Object3D>; bind: Record<Part, THREE.Vector3>; side: Side }
type Rig = { wings: Wing[]; spine: THREE.Object3D[]; hips: THREE.Object3D; bindParent: THREE.Quaternion; base: THREE.Matrix4; floor: number }

/** Does this model have the vampire's wing bones? */
export function hasWings(root: THREE.Object3D): boolean {
  return !!root.getObjectByName(boneName('L', 'root')) && !!root.getObjectByName(boneName('R', 'root'))
}

/** Do these clips already carry wing tracks (baked into the file by the art build, Of Fire and Fang S3)? Then the
 * wings play as the file has them and vampireWings() is not applied a second time. */
export function bakedWings(clips: THREE.AnimationClip[]): boolean {
  return clips.some((c) => c.tracks.some((t) => /^wing_[LR]_[a-z0-9]+\.quaternion$/.test(t.name)))
}

function rig(root: THREE.Object3D): Rig | null {
  const wings: Wing[] = []
  for (const side of ['L', 'R'] as Side[]) {
    const bones = {} as Record<Part, THREE.Object3D>, bind = {} as Record<Part, THREE.Vector3>
    for (const p of PARTS) { const b = root.getObjectByName(boneName(side, p)); if (!b) return null; bones[p] = b }
    for (const p of PARTS) {
      const c = CHILD[p], tip = bones[p].userData?.wingTip as V | undefined
      bind[p] = c ? bones[c].position.clone() : new THREE.Vector3().fromArray(tip ?? [0, -0.5, 0])
    }
    wings.push({ bones, bind, side })
  }
  const spine2 = wings[0].bones.root.parent!
  const spine: THREE.Object3D[] = []
  let hips: THREE.Object3D | null = null
  for (let o: THREE.Object3D | null = spine2; o && o !== root; o = o.parent) { spine.unshift(o); if (/Hips(_\d+)?$/.test(o.name)) { hips = o; break } }
  if (!hips) return null
  const bp = wings[0].bones.root.userData?.wingBindParent as number[] | undefined
  root.updateMatrixWorld(true)
  // model frame -> hips' parent: everything between the root and the hips at rest
  const base = new THREE.Matrix4().copy(root.matrixWorld).invert().multiply(hips.parent!.matrixWorld)
  const floor = -root.position.y / (root.scale.y || 1) // root's local y of its parent's y = 0
  return { wings, spine, hips, bindParent: new THREE.Quaternion().fromArray(bp ?? [0, 0, 0, 1]), base, floor }
}

const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1)
const mirrorQ = (q: THREE.Quaternion) => new THREE.Quaternion(q.x, -q.y, -q.z, q.w)

/** Model-frame world rotations of one wing's bones for a pose (bind -> pose). */
export function poseRotations(w: Pose, wing: { bind: Record<Part, THREE.Vector3>; side: Side }): Record<Part, THREE.Quaternion> {
  const out = {} as Record<Part, THREE.Quaternion>
  const m = wing.side === 'R' ? -1 : 1
  if (w.rigid) {
    const [a, b, c] = w.rigid.map((x) => THREE.MathUtils.degToRad(x))
    let q = new THREE.Quaternion().setFromAxisAngle(Z, c).multiply(new THREE.Quaternion().setFromAxisAngle(Y, b)).multiply(new THREE.Quaternion().setFromAxisAngle(X, a))
    if (m < 0) q = mirrorQ(q)
    for (const p of PARTS) out[p] = q.clone()
    return out
  }
  const dirs: Partial<Record<Part, V>> = { ...w.dirs }
  if (w.fan && w.dirs?.forearm) {
    const f = new THREE.Vector3(...w.dirs.forearm).normalize(), n = f.clone().cross(new THREE.Vector3(...w.fan.toward)).normalize()
    w.fan.deg.forEach((a, i) => { dirs[`digit${i + 1}` as Part] = f.clone().applyAxisAngle(n, THREE.MathUtils.degToRad(a)).toArray() as V })
  }
  for (const p of PARTS) {
    const d = dirs[p]
    if (!d) { out[p] = new THREE.Quaternion(); continue }
    out[p] = new THREE.Quaternion().setFromUnitVectors(wing.bind[p].clone().normalize(), new THREE.Vector3(d[0] * m, d[1], d[2]).normalize())
  }
  return out
}

/** Local rotations from model-frame world rotations, given the spine's (Spine2's) model rotation. */
function locals(W: Record<Part, THREE.Quaternion>, spineQ: THREE.Quaternion): THREE.Quaternion[] {
  return PARTS.map((p) => {
    const par = PARENT[p]
    return (par ? W[par].clone().invert() : spineQ.clone().invert()).multiply(W[p])
  })
}

const cache = new WeakMap<THREE.AnimationClip, Map<string, THREE.AnimationClip>>()

/** The clips with wing tracks for the model `root` (bind pose, already scaled and stood on the floor). */
export function vampireWings(root: THREE.Object3D, clips: THREE.AnimationClip[]): THREE.AnimationClip[] {
  const r = rig(root)
  if (!r) return clips
  const key = `${r.base.elements.map((x) => x.toFixed(5)).join(',')}|${r.floor.toFixed(4)}`
  return clips.map((clip) => {
    let byRig = cache.get(clip)
    if (!byRig) cache.set(clip, byRig = new Map())
    let out = byRig.get(key)
    if (!out) byRig.set(key, out = wingClip(clip, r))
    return out
  })
}

function sampler(t: THREE.KeyframeTrack | undefined) {
  if (!t) return null
  const size = t.getValueSize(), at = new Float32Array(size)
  const it = t instanceof THREE.QuaternionKeyframeTrack
    ? new THREE.QuaternionLinearInterpolant(t.times, t.values, size, at) : new THREE.LinearInterpolant(t.times, t.values, size, at)
  return (time: number) => it.evaluate(time) as Float32Array
}

const ease = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t) }

function wingClip(clip: THREE.AnimationClip, r: Rig): THREE.AnimationClip {
  const node = (t: THREE.KeyframeTrack) => THREE.PropertyBinding.parseTrackName(t.name)
  const isWing = (t: THREE.KeyframeTrack) => /^wing_[LR]_/.test(node(t).nodeName ?? '')
  const track = (o: THREE.Object3D, prop: string) => clip.tracks.find((t) => { const p = node(t); return p.nodeName === o.name && p.propertyName === prop })
  const rot = r.spine.map((o) => sampler(track(o, 'quaternion'))), pos = r.spine.map((o) => sampler(track(o, 'position')))
  const d = clip.duration
  // pounce: landing = the hips back down to their start height after the highest point of the leap
  let landing: number | undefined
  const hp = pos[0]
  if (clip.name === 'pounce' && hp) {
    // heights in the model frame (17Re: the Mixamo hips' parent is rotated, its local y is not up)
    const PM = r.base, v = new THREE.Vector3()
    const N = Math.max(2, Math.ceil(d * 30)), ys = Array.from({ length: N + 1 }, (_, i) => v.fromArray(hp((d * i) / N)).applyMatrix4(PM).y)
    const top = ys.indexOf(Math.max(...ys)), i = ys.findIndex((y, k) => k > top && y <= ys[0] + 0.02)
    if (top > 0 && i > top) landing = (d * i) / N
  }
  const plan = timeline(clip.name, d, landing)
  const n = d > 0 ? Math.max(2, Math.ceil(d * WINGS.fps) + 1) : 1
  const times = Array.from({ length: n }, (_, i) => (n > 1 ? (d * i) / (n - 1) : 0))
  const vals = r.wings.map(() => PARTS.map(() => new Float32Array(n * 4)))
  const M = new THREE.Matrix4(), T = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3()
  const spineQ = new THREE.Quaternion(), spineM = new THREE.Matrix4()
  const up = new THREE.Vector3(), rel = new THREE.Quaternion(), fix = new THREE.Quaternion(), ident = new THREE.Quaternion(), bindInv = r.bindParent.clone().invert()
  const poseCache = new Map<string, Record<Part, THREE.Quaternion>[]>()
  const posed = (name: string) => {
    let v = poseCache.get(name)
    if (!v) poseCache.set(name, v = r.wings.map((w) => poseRotations(POSES[name], w)))
    return v
  }
  const localsAt = (name: string, wi: number): THREE.Quaternion[] => {
    const mix = MIX[name]
    if (mix) {
      const a = localsAt(mix[0], wi), b = localsAt(mix[1], wi)
      return a.map((x, k) => x.clone().slerp(b[k], mix[2]))
    }
    const pose = POSES[name], W = posed(name)[wi]
    // body poses bend with the spine: their root is set against the spine's bind rotation
    return locals(W, pose.frame === 'body' ? r.bindParent : spineQ)
  }
  for (let i = 0; i < n; i++) {
    const t = times[i]
    // spine chain at t (model frame)
    M.copy(r.base)
    r.spine.forEach((o, k) => {
      p.copy(o.position); q.copy(o.quaternion); s.copy(o.scale)
      const pr = pos[k]?.(t), qr = rot[k]?.(t)
      if (pr) p.fromArray(pr)
      if (qr) q.fromArray(qr)
      M.multiply(T.compose(p, q, s))
    })
    spineM.copy(M); M.decompose(p, spineQ, s)
    // the pose pair around t
    const ks = plan.keys
    let j = 0
    while (j < ks.length - 1 && ks[j + 1][0] <= t) j++
    const [t0, a] = ks[j], next = ks[j + 1]
    // a key is the time its pose is reached: the move into it takes the last `blend` seconds before it
    const span = next ? Math.max(1e-3, Math.min(WINGS.blend, next[0] - t0)) : 1
    const u = next ? ease((t - (next[0] - span)) / span) : 0
    r.wings.forEach((w, wi) => {
      const A = localsAt(a, wi), L = next && u > 0 ? A.map((x, k) => x.clone().slerp(localsAt(next[1], wi)[k], u)) : A
      // the wings take only part of the spine's lean, so a crouch folds them over the back, not out like sails
      const crumpled = (name: string) => POSES[name]?.frame === 'model' // world-frame poses take no spine compensation
      const k = (plan.unbend ?? WINGS.unbend) * (crumpled(a) ? (next ? u : 0) : 1) * (next && crumpled(next[1]) ? 1 - u : 1)
      if (k > 0) {
        // the spine's lean (pitch and roll, not its heading) away from its bind pose, taken back by k
        up.set(0, 1, 0).applyQuaternion(rel.copy(spineQ).multiply(bindInv))
        fix.setFromUnitVectors(up, Y).slerp(ident, 1 - k)
        L[0] = spineQ.clone().invert().multiply(fix).multiply(spineQ).multiply(L[0])
      }
      if (plan.sway) {
        const cycles = Math.max(1, Math.round(d * (plan.sway.axis === 'z' ? 0.25 : 1)))
        const ang = THREE.MathUtils.degToRad(plan.sway.deg) * Math.sin((2 * Math.PI * cycles * t) / (d || 1)) * (w.side === 'L' ? 1 : -1)
        L[0] = L[0].clone().multiply(new THREE.Quaternion().setFromAxisAngle(plan.sway.axis === 'z' ? Z : Y, ang))
      }
      offFloor(w, L, spineM, r.floor)
      L.forEach((x, k) => x.normalize().toArray(vals[wi][k], i * 4))
    })
  }
  const tracks = r.wings.flatMap((w, wi) => PARTS.map((p, k) => new THREE.QuaternionKeyframeTrack(`${boneName(w.side, p)}.quaternion`, times, vals[wi][k])))
  return new THREE.AnimationClip(clip.name, d, [...clip.tracks.filter((t) => !isWing(t)), ...tracks])
}

/** Walk the wing from the spine; a bone whose tip would end below floor + WINGS.floor is turned up just enough.
 * The bones after it keep the world direction the pose gave them (they don't swing up with the turned bone). */
function offFloor(w: Wing, L: THREE.Quaternion[], spineM: THREE.Matrix4, floor: number) {
  const world: THREE.Quaternion[] = [], at: THREE.Vector3[] = [], want: THREE.Quaternion[] = []
  const sq = new THREE.Quaternion(), sp = new THREE.Vector3(), ss = new THREE.Vector3()
  spineM.decompose(sp, sq, ss)
  PARTS.forEach((p, k) => {
    const par = PARENT[p], pk = par ? PARTS.indexOf(par) : -1
    const parentQ = pk < 0 ? sq : world[pk]
    const origin = pk < 0 ? w.bones[p].position.clone().multiply(ss).applyQuaternion(sq).add(sp) : at[pk].clone().add(w.bind[par!].clone().multiply(ss).applyQuaternion(world[pk]))
    want[k] = (pk < 0 ? sq : want[pk]).clone().multiply(L[k])
    let Wq = want[k].clone()
    const v = w.bind[p].clone().multiply(ss).applyQuaternion(Wq), lim = floor + WINGS.floor
    if (origin.y + v.y < lim) {
      const len = v.length(), h = new THREE.Vector3(v.x, 0, v.z)
      const dy = Math.max(-len, lim - origin.y), hl = Math.sqrt(Math.max(0, len * len - dy * dy))
      const to = h.lengthSq() > 1e-9 ? h.normalize().multiplyScalar(hl).setY(dy) : new THREE.Vector3(0, dy, 0)
      Wq = new THREE.Quaternion().setFromUnitVectors(v.clone().normalize(), to.normalize()).multiply(Wq)
    }
    L[k] = parentQ.clone().invert().multiply(Wq)
    world[k] = Wq; at[k] = origin
  })
}
