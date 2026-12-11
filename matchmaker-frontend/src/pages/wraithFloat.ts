// The wraith floats (plan 2026-12-10 step 2, CTO H4/H5/H8): an upright hooded spectre with a robe hem instead of legs,
// moving with ordinary Mixamo clips. At load, once per clip (cached, shared by every clone; nothing per frame):
// - the leg tracks are dropped (the build deletes the leg geometry, H6), except the thigh and shin rotations in the
//   loops (SWAY: idle, walk), which the build keys as small swings so the robe weighted to them sways (Wraith review
//   2026-12-11: Glide was a rigid column); attack/hit keep none (their hidden legs crouch with the source's hips),
// - the hips are held at hover height (hem HOVER above the floor, the clip's own bob kept up to BOB),
// - the spine is kept upright: the hips turn back whenever hips -> neck leans more than TILT from vertical,
// - except `die` (follow-up to step 11): the hips sink on an eased curve of clip time from hover height to DIE_HIPS,
//   timed to the clip's own drop; the leg tracks are kept (a robe weighted to the leg joints folds with them, rotations
//   only, H7); a floor guard lifts the hips (never back up: the sink stays monotone) wherever a skinned vertex or a
//   weighted joint would pass below the floor. A robe weighted rigidly to the hips therefore stops with its hem on the
//   floor; one weighted to the legs folds into a heap with the hips low.
// Applied by CharacterActor in the shared load path, so the Menagerie (full model) and the Crowd (game LOD) both float.
import * as THREE from 'three'

/** Model ids that float upright. */
export const FLOATERS = ['wraith']
/** Metres: hem above the floor while hovering, the most the clip's own bob may move it, the most lean allowed. */
export const WRAITH = { hover: 0.2, bob: 0.05, tilt: THREE.MathUtils.degToRad(12), fps: 30 }
/** `die`: metres, the hips' height at the end of the sink (floor guard permitting), and the clearance the guard keeps. */
export const DIE = { hips: 0.4, clear: 0.01 }

/** Does the model at this URL (/art/characters[/game]/<id>.glb) float upright? */
export function floatsUpright(url: string): boolean {
  const id = url.split('?')[0].split('/').pop()!.replace(/\.glb$/, '')
  return FLOATERS.includes(id)
}

const LEG = /(Left|Right)(UpLeg|Leg|Foot|ToeBase|Toe_End)$/
/** The skirt joints (the robe is weighted to them) and the clips that keep their rotations to sway the robe. */
const SKIRT = /(Left|Right)(UpLeg|Leg)$/
export const SWAY = ['idle', 'walk']
const cache = new WeakMap<THREE.AnimationClip, Map<string, THREE.AnimationClip>>()

function find(root: THREE.Object3D, re: RegExp): THREE.Object3D | undefined {
  let hit: THREE.Object3D | undefined
  root.traverse((o) => { if (!hit && re.test(o.name)) hit = o })
  return hit
}

/**
 * The floating versions of `clips` for the model `root` (bind pose, already scaled and stood on the floor, not under
 * a transformed parent). `hem`: the hem's height below the hips in metres, the hips' height in the bind pose by default
 * (the build deletes the legs, so the bind-pose hem is the lowest point, which the loader stands on the floor).
 */
export function wraithFloat(root: THREE.Object3D, clips: THREE.AnimationClip[], hem?: number): THREE.AnimationClip[] {
  root.updateMatrixWorld(true)
  const hips = find(root, /Hips$/)
  const neck = hips && (find(hips, /Neck$/) ?? find(hips, /Head$/))
  if (!hips || !neck || !hips.parent) return clips
  const chain: THREE.Object3D[] = [] // neck's parent up to (not including) the hips
  for (let o = neck.parent; o && o !== hips; o = o.parent) chain.push(o)
  const M = hips.parent.matrixWorld.clone(), Minv = M.clone().invert()
  const parentQ = new THREE.Quaternion(), parentS = new THREE.Vector3()
  M.decompose(new THREE.Vector3(), parentQ, parentS)
  const hemY = hem ?? hips.getWorldPosition(new THREE.Vector3()).y
  const key = `${M.elements.map((x) => x.toFixed(5)).join(',')}|${hemY.toFixed(4)}`
  return clips.map((clip) => {
    let byRig = cache.get(clip)
    if (!byRig) cache.set(clip, byRig = new Map())
    let out = byRig.get(key)
    if (!out) byRig.set(key, out = floatClip(root, clip, hips, neck, chain, M, Minv, parentQ, hemY))
    return out
  })
}

function floatClip(root: THREE.Object3D, clip: THREE.AnimationClip, hips: THREE.Object3D, neck: THREE.Object3D, chain: THREE.Object3D[],
  M: THREE.Matrix4, Minv: THREE.Matrix4, parentQ: THREE.Quaternion, hem: number): THREE.AnimationClip {
  const node = (t: THREE.KeyframeTrack) => THREE.PropertyBinding.parseTrackName(t.name)
  const of = (o: THREE.Object3D, prop: string) => clip.tracks.find((t) => { const p = node(t); return p.nodeName === o.name && p.propertyName === prop })
  const hipsPos = of(hips, 'position'), hipsRot = of(hips, 'quaternion')
  const die = clip.name === 'die'
  const sway = SWAY.includes(clip.name)
  const legKept = (t: THREE.KeyframeTrack) => {
    const p = node(t)
    return die || !LEG.test(p.nodeName ?? '') || (sway && SKIRT.test(p.nodeName ?? '') && p.propertyName === 'quaternion')
  }
  const kept = clip.tracks.filter((t) => t !== hipsPos && t !== hipsRot && legKept(t))
  const n = clip.duration > 0 ? Math.max(2, Math.ceil(clip.duration * WRAITH.fps) + 1) : 1
  const times = Array.from({ length: n }, (_, i) => (n > 1 ? (clip.duration * i) / (n - 1) : 0))
  const sampler = (t: THREE.KeyframeTrack | undefined) => {
    if (!t) return null
    const size = t.getValueSize(), at = new Float32Array(size)
    const it = t instanceof THREE.QuaternionKeyframeTrack
      ? new THREE.QuaternionLinearInterpolant(t.times, t.values, size, at) : new THREE.LinearInterpolant(t.times, t.values, size, at)
    return (time: number) => Array.from(it.evaluate(time) as ArrayLike<number>)
  }
  const pos = sampler(hipsPos), rot = sampler(hipsRot)
  const chainRot = chain.map((o) => sampler(of(o, 'quaternion'))), chainPos = chain.map((o) => sampler(of(o, 'position')))
  const neckPos = sampler(of(neck, 'position'))

  // hips world height through the clip, as the clip has it
  const world = times.map((t) => (pos ? new THREE.Vector3().fromArray(pos(t)) : hips.position.clone()).applyMatrix4(M))
  const ys = world.map((w) => w.y)
  const mean = ys.reduce((a, b) => a + b, 0) / ys.length
  const hover = hem + WRAITH.hover
  const sink = die ? sinkCurve(times, ys, clip.duration, hover, Math.min(hover, DIE.hips)) : []
  const height = (y: number, i: number) => die ? sink[i] : hover + THREE.MathUtils.clamp(y - mean, -WRAITH.bob, WRAITH.bob)
  const P: number[] = [], Q: number[] = []
  const up = new THREE.Vector3(0, 1, 0), prev = new THREE.Quaternion()
  times.forEach((t, i) => {
    const w = world[i].clone()
    w.y = height(w.y, i)
    P.push(...w.applyMatrix4(Minv).toArray())
    const q = rot ? new THREE.Quaternion().fromArray(rot(t)) : hips.quaternion.clone()
    if (!die) {
      // hips -> neck in the hips' frame, through the spine chain at time t
      const acc = neckPos ? new THREE.Vector3().fromArray(neckPos(t)) : neck.position.clone()
      chain.forEach((o, j) => {
        const r = chainRot[j], p = chainPos[j]
        acc.multiply(o.scale).applyQuaternion(r ? new THREE.Quaternion().fromArray(r(t)) : o.quaternion)
        acc.add(p ? new THREE.Vector3().fromArray(p(t)) : o.position)
      })
      const worldQ = parentQ.clone().multiply(q)
      const dir = acc.applyQuaternion(worldQ).normalize()
      const lean = dir.angleTo(up)
      if (lean > WRAITH.tilt) {
        const axis = new THREE.Vector3().crossVectors(up, dir)
        if (axis.lengthSq() < 1e-8) axis.set(1, 0, 0)
        const target = up.clone().applyAxisAngle(axis.normalize(), WRAITH.tilt)
        const fix = new THREE.Quaternion().setFromUnitVectors(dir, target)
        q.copy(parentQ.clone().invert().multiply(fix.multiply(worldQ)))
      }
    }
    if (i > 0 && q.dot(prev) < 0) q.set(-q.x, -q.y, -q.z, -q.w) // keep the quaternion track continuous
    prev.copy(q)
    Q.push(q.x, q.y, q.z, q.w)
  })
  const posName = hipsPos?.name ?? `${hips.name}.position`
  const build = () => new THREE.AnimationClip(clip.name, clip.duration, [...kept,
    new THREE.VectorKeyframeTrack(posName, times, P), new THREE.QuaternionKeyframeTrack(hipsRot?.name ?? `${hips.name}.quaternion`, times, Q)])
  if (!die) return build()
  // floor guard: how far each frame's lowest guarded point is below the floor; the hips (whose move shifts the whole
  // guarded set by the same amount) go up by that much, and never back up later, so the sink stays monotone
  const below = floorDepth(root, hips, build(), times)
  const need = sink.map((h, i) => h + below[i])
  for (let i = n - 2; i >= 0; i--) need[i] = Math.max(need[i], need[i + 1])
  times.forEach((_, i) => {
    const w = world[i].clone()
    w.y = Math.max(sink[i], need[i])
    P.splice(3 * i, 3, ...w.applyMatrix4(Minv).toArray())
  })
  return build()
}

/**
 * Hips heights for `die`: from `from` down to `to` on a smootherstep of clip time (monotone, flat at both ends, no pop),
 * timed to the clip's own hip drop (`ys`: its hips world heights at `times`) from 5% to 95% of that drop; when the clip
 * has no drop of its own, over 15%-75% of the clip. The window is at least 0.4 s (or the clip) long.
 */
export function sinkCurve(times: number[], ys: number[], duration: number, from: number, to: number): number[] {
  const top = ys[0], drop = top - Math.min(...ys)
  let a = 0.15 * duration, b = 0.75 * duration
  if (drop > 0.02) {
    a = times[ys.findIndex((y) => top - y >= 0.05 * drop)]
    b = times[ys.findIndex((y) => top - y >= 0.95 * drop)]
  }
  const min = Math.min(0.4, duration)
  if (b - a < min) { const mid = (a + b) / 2; a = Math.max(0, Math.min(mid - min / 2, duration - min)); b = a + min }
  return times.map((t) => {
    const x = b > a ? THREE.MathUtils.clamp((t - a) / (b - a), 0, 1) : 1
    return from + (to - from) * x * x * x * (x * (6 * x - 15) + 10)
  })
}

/**
 * Per frame of `clip` (played on `root`), how far below the floor (+ DIE.clear) the lowest guarded point is (0 if none).
 * Guarded: every joint from the hips down and every skinned vertex on those bones. A blended vertex is never lower than
 * the lowest of its bones' rigid copies, so each (vertex, bone) pair is checked as a rigid point of that bone
 * (conservative, exact for rigid vertices). The model is restored to its rest pose afterwards.
 */
function floorDepth(root: THREE.Object3D, hips: THREE.Object3D, clip: THREE.AnimationClip, times: number[]): number[] {
  const under = new Set<THREE.Object3D>()
  hips.traverse((o) => under.add(o))
  const sets: { bone: THREE.Object3D; mesh?: THREE.SkinnedMesh; pts: Float32Array; c: THREE.Vector3; r: number }[] = []
  for (const o of under) if ((o as THREE.Bone).isBone) sets.push({ bone: o, pts: new Float32Array(3), c: new THREE.Vector3(), r: 0 })
  root.traverse((o) => {
    const m = o as THREE.SkinnedMesh
    if (!m.isSkinnedMesh) return
    const pos = m.geometry.attributes.position, si = m.geometry.attributes.skinIndex, sw = m.geometry.attributes.skinWeight
    const count = new Map<number, number>()
    for (let v = 0; v < pos.count; v++) for (let c = 0; c < 4; c++) {
      const k = si.getComponent(v, c)
      if (sw.getComponent(v, c) > 0 && under.has(m.skeleton.bones[k])) count.set(k, (count.get(k) ?? 0) + 1)
    }
    const byBone = new Map<number, { pts: Float32Array; n: number; e: number[] }>()
    for (const [k, c] of count) {
      const e = m.skeleton.boneInverses[k].clone().multiply(m.bindMatrix).elements // bind -> bone space
      byBone.set(k, { pts: new Float32Array(3 * c), n: 0, e })
    }
    for (let v = 0; v < pos.count; v++) {
      const x = pos.getX(v), y = pos.getY(v), z = pos.getZ(v)
      for (let c = 0; c < 4; c++) {
        const b = sw.getComponent(v, c) > 0 ? byBone.get(si.getComponent(v, c)) : undefined
        if (!b) continue
        const e = b.e, j = 3 * b.n++
        b.pts[j] = e[0] * x + e[4] * y + e[8] * z + e[12]
        b.pts[j + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]
        b.pts[j + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]
      }
    }
    for (const [k, b] of byBone) { // with a bounding sphere, so a frame skips the bones that are well clear of the floor
      const box = new THREE.Box3()
      for (let j = 0; j < b.pts.length; j += 3) box.expandByPoint(new THREE.Vector3(b.pts[j], b.pts[j + 1], b.pts[j + 2]))
      const c = box.getCenter(new THREE.Vector3())
      let r = 0
      for (let j = 0; j < b.pts.length; j += 3) r = Math.max(r, c.distanceToSquared(new THREE.Vector3(b.pts[j], b.pts[j + 1], b.pts[j + 2])))
      sets.push({ bone: m.skeleton.bones[k], mesh: m, pts: b.pts, c, r: Math.sqrt(r) })
    }
  })
  const rest: [THREE.Object3D, THREE.Vector3, THREE.Quaternion, THREE.Vector3][] = []
  root.traverse((o) => rest.push([o, o.position.clone(), o.quaternion.clone(), o.scale.clone()]))
  const mixer = new THREE.AnimationMixer(root), action = mixer.clipAction(clip).setLoop(THREE.LoopOnce, 1)
  action.clampWhenFinished = true
  action.play()
  const A = new THREE.Matrix4()
  const out = times.map((t) => {
    mixer.setTime(t)
    root.updateMatrixWorld(true)
    let lo = DIE.clear
    for (const { bone, mesh, pts, c, r } of sets) {
      const e = mesh ? A.multiplyMatrices(mesh.matrixWorld, mesh.bindMatrixInverse).multiply(bone.matrixWorld).elements // bone -> world
        : bone.matrixWorld.elements
      const ex = e[1], ey = e[5], ez = e[9], ew = e[13]
      if (ex * c.x + ey * c.y + ez * c.z + ew - r * Math.hypot(ex, ey, ez) >= lo) continue
      for (let j = 0; j < pts.length; j += 3) { const h = ex * pts[j] + ey * pts[j + 1] + ez * pts[j + 2] + ew; if (h < lo) lo = h }
    }
    return Math.max(0, DIE.clear - lo)
  })
  mixer.stopAllAction()
  mixer.uncacheRoot(root)
  for (const [o, pos, q, sc] of rest) { o.position.copy(pos); o.quaternion.copy(q); o.scale.copy(sc) }
  root.updateMatrixWorld(true)
  return out
}
