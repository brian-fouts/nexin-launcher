// The centaur's clips, made in code (owner: centaurs gallop; the only realistic rigged centaur we found, "Centauro"
// by AndresHM99, CC-BY, comes with just an idle). Its 3ds Max CAT rig has horse legs CATRig{L,R}Leg1 / Leg2 / Ankle
// (front, under the chest hub) and the same plus LegDigit11 / LegDigit12 (hind, under the pelvis hub). Every leg bone
// swings about one sideways axis (the legs move in planes parallel to the body), so each clip is a few angles per leg
// over time. The Menagerie measures the hind hooves of walk and run to set the speed, so the hooves don't slide.
import * as THREE from 'three'

/** Seconds per stride and how far the legs swing (radians), per gait. */
export const GAITS = {
  walk: { cycle: 1.15, swing: 0.32, lift: 0.9, phases: { LH: 0, LF: 0.25, RH: 0.5, RF: 0.75 }, rock: 0.02 },
  run: { cycle: 0.62, swing: 0.55, lift: 1.25, phases: { LH: 0, RH: 0.1, LF: 0.45, RF: 0.55 }, rock: 0.09 },
} as const
export const REAR = { length: 1.7, pitch: 0.75 }
export const FALL = { length: 1.9, roll: 1.45 }
/**
 * Hit (art brief 2026-12-11): struck from the front, it startles. The forehand jolts up in a small half-rear (pelvis
 * pitch, radians: at most a third of REAR.pitch, so it never reads as the attack), the left front leg snaps up and
 * stamps once, the tail flicks once and the human torso recoils back with the head turned aside, then it settles.
 * Seconds: `in` to the peak, `hold`, `out` to stand; `torso` / `head` radians.
 */
export const HIT = { length: 0.7, in: 0.1, hold: 0.06, out: 0.45, pitch: 0.2, torso: 0.25, head: 0.45, tail: 1.0 }
const FPS = 30
const ease = (x: number) => { const k = Math.min(1, Math.max(0, x)); return k * k * (3 - 2 * k) }

/** The hit's weights at t: body recoil `r`, the front leg's snap-and-stamp `leg`, the tail flick `tail` (-1..1). */
export function hitWeights(t: number): { r: number; leg: number; tail: number } {
  const r = ease(t / HIT.in) * (1 - ease((t - HIT.in - HIT.hold) / HIT.out))
  const leg = ease(t / 0.09) * (1 - ease((t - 0.15) / 0.17)) // up fast, stamped back down by ~0.32 s
  const u = Math.min(1, Math.max(0, (t - 0.03) / 0.45))
  return { r, leg, tail: Math.sin(Math.PI * u) * (1 - 0.6 * u) }
}

type Leg = 'LF' | 'RF' | 'LH' | 'RH'

/** Angles (radians) of one leg's bones at gait phase p (0..1): hip/shoulder, the next joint, the one after. */
export function legAngles(p: number, swing: number, lift: number, hind: boolean): [number, number, number] {
  const a = 2 * Math.PI * p
  const up = Math.max(0, Math.cos(a)) // the leg swings forward (sin rising) off the ground, folded
  const hip = swing * Math.sin(a)
  // front: the knee folds the cannon back; hind: the hock folds the gaskin back and the cannon forward under the body
  return hind ? [hip, -lift * up, lift * 0.9 * up] : [hip, -lift * up, -0.45 * lift * up]
}

/** The centaur model's bow (Arco), quiver (Carcaj), arrows (Flechas) and the quiver's lid (Hombrera: named a shoulder
 *  guard, but it is the cap that sits on the quiver's mouth and floats by the shoulder without it): separate meshes, by
 *  glTF mesh name. Our centaurs are melee (owner: they "are supposed to kick"; then "has a melee attack but also has a
 *  bow. that makes no sense", 2026-12-12), so they carry no bow. The chest strap is the body's texture and stays. */
export const CENTAUR_GEAR = /^(Arco|Carcaj|Flechas|Hombrera)_/;

/** The glTF node names whose mesh is centaur gear (CENTAUR_GEAR), from the file's JSON (the loader names each three.js
 *  object after its node, "Object_20", and drops the mesh's own name). */
export function centaurGearNodes(json: { nodes?: { name?: string; mesh?: number }[]; meshes?: { name?: string }[] }): Set<string> {
  const out = new Set<string>();
  for (const n of json.nodes ?? []) {
    const m = n.mesh === undefined ? undefined : json.meshes?.[n.mesh];
    if (n.name && m?.name && CENTAUR_GEAR.test(m.name)) out.add(n.name);
  }
  return out;
}

/** Hide the centaur's bow, quiver, arrows and quiver lid (centaurGearNodes) in a loaded model; returns how many meshes it hid. */
export function hideCentaurGear(root: THREE.Object3D, json: Parameters<typeof centaurGearNodes>[0]): number {
  const gear = centaurGearNodes(json);
  let hid = 0;
  root.traverse((o) => { if (gear.has(o.name) && (o as THREE.Mesh).isMesh) { o.visible = false; hid++ } });
  return hid;
}

/** Is this the centaur's rig? (Has a CATRigHub001 bone; not "has an object named ''", which every model has.) */
export const isCentaurRig = (root: THREE.Object3D) => boneName(root, 'Hub001') !== ''

function boneName(root: THREE.Object3D, part: string): string {
  let hit = ''
  root.traverse((o) => { if (!hit && o.name.startsWith('CATRig' + part)) hit = o.name })
  return hit
}

/**
 * The centaur's walk, run (gallop), attack (rears up and lashes out with its front hooves), die (its legs buckle and
 * it rolls onto its side) and hit (HIT: it startles). `root` is the model at rest; `idle` (if any) gives the upper
 * body's pose while it moves.
 */
export function centaurClips(root: THREE.Object3D, idle?: THREE.AnimationClip): THREE.AnimationClip[] {
  root.updateMatrixWorld(true)
  const get = (part: string) => { const n = boneName(root, part); return n ? root.getObjectByName(n)! : null }
  const pelvis = get('Hub001'), chest = get('Hub002')
  if (!pelvis || !chest) return []
  const wp = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3())
  const forward = wp(chest).sub(wp(pelvis)).setY(0).normalize()
  const side = new THREE.Vector3(0, -1, 0).cross(forward).normalize() // +angle about it swings a hanging leg forward
  const legs: Record<Leg, THREE.Object3D[]> = {
    LF: ['LLeg1', 'LLeg2', 'LLegAnkle'].map((n) => findUnder(chest, n)).filter(Boolean) as THREE.Object3D[],
    RF: ['RLeg1', 'RLeg2', 'RLegAnkle'].map((n) => findUnder(chest, n)).filter(Boolean) as THREE.Object3D[],
    LH: ['LLeg1', 'LLeg2', 'LLegAnkle'].map((n) => findUnder(pelvis, n, chest)).filter(Boolean) as THREE.Object3D[],
    RH: ['RLeg1', 'RLeg2', 'RLegAnkle'].map((n) => findUnder(pelvis, n, chest)).filter(Boolean) as THREE.Object3D[],
  }
  // a rotation of `angle` about a world axis, as a change to `bone`'s local rotation (from its rest pose)
  const restQ = new Map<THREE.Object3D, THREE.Quaternion>(), restW = new Map<THREE.Object3D, THREE.Quaternion>()
  const remember = (o: THREE.Object3D) => { restQ.set(o, o.quaternion.clone()); restW.set(o, o.getWorldQuaternion(new THREE.Quaternion())) }
  // the hit's human torso (the spine under the chest hub), head and tail
  const torso = ['Spine1', 'Spine2', 'Spine3'].map((n) => findUnder(chest, n)).filter(Boolean) as THREE.Object3D[]
  const head = firstNamed(chest, /^(Cabeza|CATRigHead)/)
  const tail = ['Tail1', 'Tail2', 'Tail3', 'Tail4', 'Tail5'].map((n) => findUnder(pelvis, n, chest)).filter(Boolean) as THREE.Object3D[]
  for (const o of [pelvis, chest, ...Object.values(legs).flat(), ...torso, ...(head ? [head] : []), ...tail]) remember(o)
  const turn = (o: THREE.Object3D, axis: THREE.Vector3, angle: number, extra?: THREE.Quaternion) => {
    const local = axis.clone().applyQuaternion(restW.get(o)!.clone().invert())
    const q = restQ.get(o)!.clone().multiply(new THREE.Quaternion().setFromAxisAngle(local, angle))
    return extra ? q.multiply(extra) : q
  }
  const hubY = pelvis.position.clone()
  const up = new THREE.Vector3(0, 1, 0)

  // the upper body holds the idle's first pose while the legs move
  const still = idle ? idle.tracks.filter((t) => !/LLeg|RLeg|Hub001|Tail/.test(t.name)).map((t) => {
    const k = t.getValueSize()
    const T = t.constructor as new (n: string, times: number[], values: number[]) => THREE.KeyframeTrack
    return new T(t.name, [0], Array.from(t.values.slice(0, k)))
  }) : []

  // the upper body's own pose in those clips (the idle's first frame), so the hit's torso recoil starts and ends on it
  const held = new Map(still.filter((t) => t.name.endsWith('.quaternion')).map((t) => [t.name.slice(0, -'.quaternion'.length), new THREE.Quaternion().fromArray(Array.from(t.values))]))
  const turnHeld = (o: THREE.Object3D, axis: THREE.Vector3, angle: number) => {
    const parentW = restW.get(o)!.clone().multiply(restQ.get(o)!.clone().invert())
    const local = axis.clone().applyQuaternion(parentW.invert())
    return (held.get(o.name) ?? restQ.get(o)!).clone().premultiply(new THREE.Quaternion().setFromAxisAngle(local, angle))
  }

  const clip = (name: string, length: number, pose: (t: number) => { q: Map<THREE.Object3D, THREE.Quaternion>; hub?: THREE.Vector3 }) => {
    const n = Math.max(2, Math.round(length * FPS)), times: number[] = [], qs = new Map<THREE.Object3D, number[]>(), hub: number[] = []
    for (let i = 0; i <= n; i++) {
      const t = (length * i) / n
      times.push(t)
      const p = pose(t)
      for (const [o, q] of p.q) { const a = qs.get(o) ?? []; a.push(q.x, q.y, q.z, q.w); qs.set(o, a) }
      const h = p.hub ?? hubY
      hub.push(h.x, h.y, h.z)
    }
    const tracks: THREE.KeyframeTrack[] = [...qs].map(([o, v]) => new THREE.QuaternionKeyframeTrack(`${o.name}.quaternion`, times, v))
    tracks.push(new THREE.VectorKeyframeTrack(`${pelvis.name}.position`, times, hub))
    const covered = new Set(tracks.map((t) => t.name))
    return new THREE.AnimationClip(name, length, [...tracks, ...still.filter((t) => !covered.has(t.name))])
  }

  const gait = (name: 'walk' | 'run') => {
    const g = GAITS[name]
    return clip(name, g.cycle, (t) => {
      const q = new Map<THREE.Object3D, THREE.Quaternion>(), u = t / g.cycle
      for (const leg of Object.keys(legs) as Leg[]) {
        const ang = legAngles((u + g.phases[leg]) % 1, g.swing, g.lift, leg.endsWith('H'))
        legs[leg].forEach((o, i) => q.set(o, turn(o, side, ang[i])))
      }
      // the body rocks nose up and down with the stride and bobs
      const rock = g.rock * Math.sin(2 * Math.PI * u * 2)
      q.set(pelvis, turn(pelvis, side, rock))
      q.set(chest, turn(chest, side, -rock * 0.5))
      return { q, hub: hubY.clone().add(new THREE.Vector3(0, hubY.y * g.rock * 0.5 * Math.abs(Math.sin(2 * Math.PI * u * 2)), 0)) }
    })
  }

  const attack = clip('attack', REAR.length, (t) => {
    // up on its hind legs, front hooves lashing, then back down
    const r = ease(t / 0.45) * (1 - ease((t - 1.15) / 0.5))
    const kick = Math.sin(2 * Math.PI * 3.2 * t)
    const q = new Map<THREE.Object3D, THREE.Quaternion>()
    q.set(pelvis, turn(pelvis, side, REAR.pitch * r))
    q.set(chest, turn(chest, side, -0.35 * r))
    for (const leg of ['LH', 'RH'] as Leg[]) legs[leg].forEach((o, i) => q.set(o, turn(o, side, i === 0 ? -REAR.pitch * r : i === 1 ? -0.25 * r : 0.25 * r)))
    for (const leg of ['LF', 'RF'] as Leg[]) {
      const k = leg === 'LF' ? kick : -kick
      legs[leg].forEach((o, i) => q.set(o, turn(o, side, i === 0 ? r * (0.7 + 0.45 * k) : i === 1 ? -r * (1.1 + 0.4 * k) : -0.3 * r)))
    }
    return { q }
  })
  const die = clip('die', FALL.length, (t) => {
    // the legs buckle, the body sinks, then it rolls onto its side
    const b = ease(t / 0.7), roll = ease((t - 0.5) / 1.1)
    const q = new Map<THREE.Object3D, THREE.Quaternion>()
    const rollQ = new THREE.Quaternion().setFromAxisAngle(forward.clone().applyQuaternion(restW.get(pelvis)!.clone().invert()), FALL.roll * roll)
    q.set(pelvis, turn(pelvis, side, 0.12 * b, rollQ))
    q.set(chest, turn(chest, side, -0.2 * b))
    for (const leg of ['LF', 'RF'] as Leg[]) legs[leg].forEach((o, i) => q.set(o, turn(o, side, i === 0 ? 0.35 * b : i === 1 ? -1.5 * b : -0.4 * b)))
    for (const leg of ['LH', 'RH'] as Leg[]) legs[leg].forEach((o, i) => q.set(o, turn(o, side, i === 0 ? 0.5 * b : i === 1 ? -1.1 * b : 1.0 * b)))
    return { q, hub: hubY.clone().multiply(new THREE.Vector3(1, 1 - 0.55 * b - 0.15 * roll, 1)) }
  })
  const hit = clip('hit', HIT.length, (t) => {
    // the forehand jolts up (hind hooves planted: the hind legs turn back by as much as the pelvis tips), the left fore
    // snaps up and stamps, the tail flicks, the torso recoils back and the head turns aside
    const { r, leg, tail: f } = hitWeights(t)
    const q = new Map<THREE.Object3D, THREE.Quaternion>()
    q.set(pelvis, turn(pelvis, side, HIT.pitch * r))
    for (const l of ['LH', 'RH'] as Leg[]) legs[l].forEach((o, i) => q.set(o, turn(o, side, i === 0 ? -HIT.pitch * r : 0)))
    legs.LF.forEach((o, i) => q.set(o, turn(o, side, i === 0 ? 0.8 * leg : i === 1 ? -1.5 * leg : -0.4 * leg)))
    legs.RF.forEach((o, i) => q.set(o, turn(o, side, i === 0 ? -0.5 * HIT.pitch * r : 0)))
    torso.forEach((o) => q.set(o, turnHeld(o, side, (HIT.torso / torso.length) * r)))
    if (head) q.set(head, turnHeld(head, up, HIT.head * r))
    tail.forEach((o, i) => q.set(o, turn(o, forward, (HIT.tail / tail.length) * f * (1 + 0.3 * i)))) // the hanging tail swings sideways
    return { q }
  })
  return [gait('walk'), gait('run'), attack, die, hit]
}

/** The first bone under `root` whose CAT name has `part` (not inside `skip`, e.g. the hind legs aren't the front's). */
function findUnder(root: THREE.Object3D, part: string, skip?: THREE.Object3D): THREE.Object3D | null {
  let hit: THREE.Object3D | null = null
  const visit = (o: THREE.Object3D) => {
    if (hit || o === skip) return
    if (o.name.startsWith('CATRig' + part + '_')) { hit = o; return }
    o.children.forEach(visit)
  }
  root.children.forEach(visit)
  return hit
}

/** The first object under `root` (depth first) whose name matches. */
function firstNamed(root: THREE.Object3D, re: RegExp): THREE.Object3D | null {
  const found: THREE.Object3D[] = []
  root.traverse((o) => { if (o !== root && re.test(o.name)) found.push(o) })
  return found[0] ?? null
}
