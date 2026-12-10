// The wraith floats (plan 2026-12-10 step 2, CTO H4/H5/H8): an upright hooded spectre with a robe hem instead of legs,
// moving with ordinary Mixamo clips. At load, once per clip (cached, shared by every clone; nothing per frame):
// - the leg tracks are dropped (the build deletes the leg geometry, H6),
// - the hips are held at hover height (hem HOVER above the floor, the clip's own bob kept up to BOB),
// - the spine is kept upright: the hips turn back whenever hips -> neck leans more than TILT from vertical,
// - except `die`: the hips sink with the clip's own drop until the hem rests on the floor (rotations untouched, H7).
// Applied by CharacterActor in the shared load path, so the Menagerie (full model) and the Crowd (game LOD) both float.
import * as THREE from 'three'

/** Model ids that float upright. */
export const FLOATERS = ['wraith']
/** Metres: hem above the floor while hovering, the most the clip's own bob may move it, the most lean allowed. */
export const WRAITH = { hover: 0.2, bob: 0.05, tilt: THREE.MathUtils.degToRad(12), fps: 30 }

/** Does the model at this URL (/art/characters[/game]/<id>.glb) float upright? */
export function floatsUpright(url: string): boolean {
  const id = url.split('?')[0].split('/').pop()!.replace(/\.glb$/, '')
  return FLOATERS.includes(id)
}

const LEG = /(Left|Right)(UpLeg|Leg|Foot|ToeBase|Toe_End)$/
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
    if (!out) byRig.set(key, out = floatClip(clip, hips, neck, chain, M, Minv, parentQ, hemY))
    return out
  })
}

function floatClip(clip: THREE.AnimationClip, hips: THREE.Object3D, neck: THREE.Object3D, chain: THREE.Object3D[],
  M: THREE.Matrix4, Minv: THREE.Matrix4, parentQ: THREE.Quaternion, hem: number): THREE.AnimationClip {
  const node = (t: THREE.KeyframeTrack) => THREE.PropertyBinding.parseTrackName(t.name)
  const of = (o: THREE.Object3D, prop: string) => clip.tracks.find((t) => { const p = node(t); return p.nodeName === o.name && p.propertyName === prop })
  const hipsPos = of(hips, 'position'), hipsRot = of(hips, 'quaternion')
  const kept = clip.tracks.filter((t) => t !== hipsPos && t !== hipsRot && !LEG.test(node(t).nodeName ?? ''))
  const die = clip.name === 'die'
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
  const top = ys[0], low = Math.min(...ys), drop = top - low
  let fell = 0
  const height = (y: number, i: number) => {
    if (!die) return hem + WRAITH.hover + THREE.MathUtils.clamp(y - mean, -WRAITH.bob, WRAITH.bob)
    // die: sinks as the clip's own hips drop (never back up), until the hem rests on the floor
    const f = drop > 1e-4 * Math.max(hem, 1e-3) ? THREE.MathUtils.clamp((top - y) / drop, 0, 1) : n > 1 ? i / (n - 1) : 1
    fell = Math.max(fell, f)
    return hem + WRAITH.hover * (1 - fell)
  }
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
  const tracks: THREE.KeyframeTrack[] = [...kept,
    new THREE.VectorKeyframeTrack(hipsPos?.name ?? `${hips.name}.position`, times, P),
    new THREE.QuaternionKeyframeTrack(hipsRot?.name ?? `${hips.name}.quaternion`, times, Q)]
  return new THREE.AnimationClip(clip.name, clip.duration, tracks)
}
