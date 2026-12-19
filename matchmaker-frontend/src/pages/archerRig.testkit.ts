// The archer for the arrow tests (menagerieProps.test.ts, menagerieArrowAlloc.test.ts, menagerieArcherPose.test.ts):
// her real skeleton playing Mixamo's "Shooting Arrow" (archerSkeleton.testkit.ts), the Menagerie's pose layer over it
// (menagerieArcherPose.ts) and the arrow props, under a body turned to `heading` like the Menagerie's actor.
import * as THREE from 'three'
import { ARCHER_WARP } from './menagerieLogic'
import { warpRate } from './menagerieCharacter'
import { ArcherPose } from './menagerieArcherPose'
import { ARROW_REST, PropRig } from './menagerieProps'
import { archerSkeleton, gripPoint, nockPoint, type ArcherSkeleton } from './archerSkeleton.testkit'

export type ArcherRig = {
  world: THREE.Group; body: THREE.Group; skel: ArcherSkeleton; layer: ArcherPose; rig: PropRig
  /** One frame's pose: the clip at clip time t (null: the idle), then the pose layer (real seconds dt). */
  pose: (t: number | null, dt: number) => void
  /** Her facing (world, unit). */
  facing: () => THREE.Vector3
  /** The nock (drawing hand) and the arrow's rest on the bow, as the props read them (world). */
  nock: (out?: THREE.Vector3) => THREE.Vector3
  rest: (out?: THREE.Vector3) => THREE.Vector3
}

export function archerRig(heading: number, at = new THREE.Vector3()): ArcherRig {
  const world = new THREE.Group(), body = new THREE.Group(), skel = archerSkeleton()
  body.position.copy(at)
  body.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), heading)
  body.add(skel.root)
  world.add(body)
  const facing = () => new THREE.Vector3(0, 0, 1).applyQuaternion(body.quaternion)
  const rig = new PropRig('arrows', skel.bone, () => world, 'RightHand', facing, () => at.y)
  const layer = new ArcherPose(skel.bone), f = new THREE.Vector3()
  const pose = (t: number | null, dt: number) => {
    skel.clip(t)
    body.updateMatrixWorld(true)
    layer.apply(dt, t === null ? null : { name: 'shoot', time: t }, f.copy(facing()))
    body.updateMatrixWorld(true)
  }
  const nock = (out = new THREE.Vector3()) => nockPoint(skel, out)
  const rest = (out = new THREE.Vector3()) => gripPoint(skel, out).addScaledVector(skel.bowAxis(new THREE.Vector3()), ARROW_REST)
  return { world, body, skel, layer, rig, pose, facing, nock, rest }
}

/**
 * Plays `cycles` of the shot (from 0.9 s, warped like the Menagerie's archer) as button press `run`, then `settle`
 * seconds more with no clip (the last arrow lands); `frame` sees every frame (clip time, or -1 after the clip). `fps`:
 * frames per second. Returns the real seconds played.
 */
export function playShot(r: ArcherRig, run: number, cycles = 1, settle = 1, frame?: (t: number, dt: number) => void, fps = 60): number {
  const dt = 1 / fps
  let wall = 0
  for (let c = 0; c < cycles; c++) {
    let t = 0.9
    while (t < 5) {
      r.pose(t, dt)
      r.rig.update(dt, { name: 'shoot', time: t, duration: 5, button: cycles > 1 ? 'volley' : 'shoot', run })
      frame?.(t, dt)
      t = Math.min(5, t + dt * warpRate(ARCHER_WARP, t))
      wall += dt
    }
  }
  for (let s = 0; s < settle; s += dt) { r.pose(null, dt); r.rig.update(dt, null); frame?.(-1, dt) }
  return wall
}

/** Arrows (makeArrow groups) in the world. */
export const arrowsIn = (world: THREE.Object3D) => world.children.filter((o) => o.getObjectByName('shaft'))
