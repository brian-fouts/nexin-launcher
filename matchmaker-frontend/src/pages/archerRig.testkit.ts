// A fake archer for the arrow tests (menagerieProps.test.ts, menagerieArrowAlloc.test.ts): two hand bones that move
// like Erika's in Mixamo's "Shooting Arrow", measured on the live archer.glb (hand bones, scaled to the Menagerie's
// 1.8 m), in her body frame (she faces +z), under a body turned to `heading` like the Menagerie's actor.
import * as THREE from 'three'
import { ARCHER_WARP } from './menagerieLogic'
import { warpRate } from './menagerieCharacter'
import { ARROW_TIMING, PropRig } from './menagerieProps'

/** Bow hand (the shaft rests on it) through the draw and hold. */
export const GRIP = new THREE.Vector3(-0.114, 1.463, 0.765)
/** Drawing hand: at the quiver (pulling the arrow out), nocked low, at full draw, and flying back after the release. */
const QUIVER = new THREE.Vector3(0.105, 1.9, -0.2), NOCKED = new THREE.Vector3(-0.17, 1.03, 0.29)
export const FULL = new THREE.Vector3(-0.236, 1.598, -0.07), BACK = new THREE.Vector3(-0.29, 1.45, -0.12)

/** The drawing hand at clip time t (body frame). */
export function nockAt(t: number, out = new THREE.Vector3()): THREE.Vector3 {
  const { nocked, fullDraw, release } = ARROW_TIMING
  if (t < nocked) return out.copy(QUIVER).lerp(NOCKED, Math.max(0, (t - 1.2) / (nocked - 1.2)))
  if (t < fullDraw) return out.copy(NOCKED).lerp(FULL, (t - nocked) / (fullDraw - nocked))
  if (t < release) return out.copy(FULL)
  return out.copy(FULL).lerp(BACK, Math.min(1, (t - release) / 0.3))
}

export type ArcherRig = { world: THREE.Group; body: THREE.Group; rig: PropRig; pose: (t: number) => void }

export function archerRig(heading: number, at = new THREE.Vector3()): ArcherRig {
  const world = new THREE.Group(), body = new THREE.Group()
  body.position.copy(at)
  body.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), heading)
  const rh = new THREE.Object3D(), lh = new THREE.Object3D(), hips = new THREE.Object3D()
  rh.name = 'mixamorigRightHand'; lh.name = 'mixamorigLeftHand'; hips.name = 'mixamorigHips'
  hips.position.set(0, 1, 0)
  body.add(rh, lh, hips)
  world.add(body)
  const bones: Record<string, THREE.Object3D> = { RightHand: rh, LeftHand: lh, Hips: hips }
  // facing as the Menagerie's actor gives it: +z turned by the body
  const rig = new PropRig('arrows', (n) => bones[n] ?? null, () => world, 'RightHand',
    () => new THREE.Vector3(0, 0, 1).applyQuaternion(body.quaternion))
  const pose = (t: number) => {
    nockAt(t, rh.position)
    lh.position.copy(GRIP)
    body.updateMatrixWorld(true)
  }
  return { world, body, rig, pose }
}

/**
 * Plays `cycles` of the shot (from 0.9 s, warped like the Menagerie's archer) as button press `run`, then `settle`
 * seconds more with no clip (the last arrow lands); `frame` sees every frame. Returns the real seconds played.
 */
export function playShot(r: ArcherRig, run: number, cycles = 1, settle = 1, frame?: (t: number, dt: number) => void): number {
  const dt = 1 / 60
  let wall = 0
  for (let c = 0; c < cycles; c++) {
    let t = 0.9
    while (t < 5) {
      r.pose(t)
      r.rig.update(dt, { name: 'shoot', time: t, duration: 5, button: cycles > 1 ? 'volley' : 'shoot', run })
      frame?.(t, dt)
      t = Math.min(5, t + dt * warpRate(ARCHER_WARP, t))
      wall += dt
    }
  }
  for (let s = 0; s < settle; s += dt) { r.rig.update(dt, null); frame?.(-1, dt) }
  return wall
}

/** Arrows (makeArrow groups) in the world. */
export const arrowsIn = (world: THREE.Object3D) => world.children.filter((o) => o.getObjectByName('shaft'))
