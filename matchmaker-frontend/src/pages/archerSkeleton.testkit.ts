// The archer's real skeleton for the pose and arrow tests: the bones the Menagerie's archer pose layer moves, with
// Mixamo's "Shooting Arrow" sampled at 30 fps (archerShoot.fixture.json, made from the live archer.glb by
// scripts/art-archer-fixture.mjs), scaled to the Menagerie's 1.8 m like CharacterActor does.
import * as THREE from 'three'
import fixture from './archerShoot.fixture.json'

type Fixture = { scale: number; bones: Record<string, { parent: string | null; t: number[]; r: number[] }>
  bow: { axis: number[]; middle: number[]; length: number }
  shoot: { times: number[]; tracks: Record<string, { r: number[][]; t?: number[][] }> }; idle: Record<string, { r: number[][] }> }
const F = fixture as unknown as Fixture

export type ArcherSkeleton = {
  /** The model's root (scaled), the body the actor turns, and the bones by plain name (`LeftHand`). */
  root: THREE.Group; bones: Record<string, THREE.Object3D>
  /** `mixamorig<Name>` lookup, as the actor gives the props and the pose layer. */
  bone: (name: string) => THREE.Object3D | null
  /** Pose the bones from the shoot clip at clip time t (s), or the idle's first frame (t null). */
  clip: (t: number | null) => void
  /** The bow's axis (unit, world; sign: as stored) and its middle (world). */
  bowAxis: (out: THREE.Vector3) => THREE.Vector3
  bowMiddle: (out: THREE.Vector3) => THREE.Vector3
}

const qa = new THREE.Quaternion(), qb = new THREE.Quaternion()

export function archerSkeleton(): ArcherSkeleton {
  const root = new THREE.Group()
  root.scale.setScalar(F.scale)
  const bones: Record<string, THREE.Object3D> = {}
  for (const [name, b] of Object.entries(F.bones)) {
    const o = new THREE.Object3D()
    o.name = 'mixamorig' + name
    o.position.fromArray(b.t); o.quaternion.fromArray(b.r)
    bones[name] = o
  }
  for (const [name, b] of Object.entries(F.bones)) (b.parent ? bones[b.parent] : root).add(bones[name])
  const rest = Object.fromEntries(Object.entries(F.bones).map(([n, b]) => [n, b.r]))
  const axis = new THREE.Vector3().fromArray(F.bow.axis), middle = new THREE.Vector3().fromArray(F.bow.middle)
  const { times, tracks } = F.shoot
  const clip = (t: number | null) => {
    if (t === null) {
      for (const n of Object.keys(bones)) bones[n].quaternion.fromArray(F.idle[n]?.r[0] ?? rest[n])
      return
    }
    const x = Math.min(Math.max(t, 0), times[times.length - 1]) * 30
    const i = Math.min(Math.floor(x), times.length - 2), u = x - i
    for (const [n, tr] of Object.entries(tracks)) {
      bones[n].quaternion.copy(qa.fromArray(tr.r[i])).slerp(qb.fromArray(tr.r[i + 1]), u)
      if (tr.t) bones[n].position.fromArray(tr.t[i]).lerp(new THREE.Vector3().fromArray(tr.t[i + 1]), u)
    }
  }
  return {
    root, bones, clip,
    bone: (name) => bones[name.replace(/^mixamorig/, '')] ?? null,
    bowAxis: (out) => out.copy(axis).transformDirection(bones.Left_arch1.matrixWorld),
    bowMiddle: (out) => out.copy(middle).applyMatrix4(bones.Left_arch1.matrixWorld),
  }
}

/** The points the arrow props use: the nock (drawing hand toward its index finger) and the grip (bow hand). */
export function nockPoint(s: ArcherSkeleton, out = new THREE.Vector3()): THREE.Vector3 {
  return s.bones.RightHand.getWorldPosition(out).lerp(s.bones.RightHandIndex1.getWorldPosition(new THREE.Vector3()), 0.7)
}
export function gripPoint(s: ArcherSkeleton, out = new THREE.Vector3()): THREE.Vector3 {
  return s.bones.LeftHand.getWorldPosition(out).lerp(s.bones.LeftHandMiddle1.getWorldPosition(new THREE.Vector3()), 0.4)
}
