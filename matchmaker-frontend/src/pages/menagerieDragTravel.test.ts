// The travelling drag with its victim (feedback 2026-12-19 step 3, cto FB9 / FB12): the vampire walked round the
// loop as the scene does (DragTravel each frame), the body in his hands drawn by the game's anchor maths
// (fangDragMath, shared with arcade's fangDrag.ts), its let-go where it was, nothing allocated per frame. three's maths
// classes are wrapped to count constructor calls made by our modules.
import { describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { DRAG, easeAngle, yawOfDir } from './fangDragMath'
import { DRAG_SPEED, DragTravel, type PathAt } from './menagerieDragPath'
import { RELEASE_S } from './menagerieLogic'
import { figure, makeRig } from './menagerieVictim.testkit'

const made = vi.hoisted(() => ({ n: 0, counting: false }))
vi.mock('three', async (importOriginal) => {
  const T = await importOriginal<typeof import('three')>()
  const counted = <C extends new (...a: any[]) => object>(Base: C) => class extends Base {
    constructor(...a: any[]) { super(...a); if (made.counting) made.n++ }
  }
  return { ...T, Vector3: counted(T.Vector3), Quaternion: counted(T.Quaternion), Matrix4: counted(T.Matrix4), Euler: counted(T.Euler), Box3: counted(T.Box3) }
})

const DT = 1 / 60
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
const UP = new THREE.Vector3(0, 1, 0)

/** A vampire (stick figure) and a victim in his hands, walked `s` seconds round the loop from (x0, z0) facing h0. */
type Walk = { actor: THREE.Object3D; v: ReturnType<typeof makeRig>; travel: DragTravel; at: PathAt }
let walking: Walk | null = null
function walk(seconds: number, x0 = 2, z0 = -1, h0 = 0.6, each?: (i: number, at: PathAt) => void): Walk {
  const actor = figure(false), v = makeRig(true), travel = new DragTravel(), at: PathAt = { x: 0, z: 0, facing: 0 }
  walking = { actor, v, travel, at }
  actor.position.set(x0, 0, z0); actor.quaternion.setFromAxisAngle(UP, h0); actor.updateMatrixWorld(true)
  travel.anchor(x0, z0, h0)
  v.start('hide-drag', 1.3, actor)
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    travel.step(DT, 1, at)
    actor.position.x = at.x; actor.position.z = at.z
    actor.quaternion.setFromAxisAngle(UP, at.facing)
    v.update(DT, actor)
    each?.(i, at)
  }
  return walking
}

describe('the drag travels with its body (FB12)', () => {
  it('the grip stays on his palms (<= 5 cm) every frame round a whole lap', () => {
    let worst = 0
    walk(36, 0, 0, 0, () => { worst = Math.max(worst, walking!.v.gripGap(walking!.actor)) })
    expect(worst).toBeGreaterThan(0) // measured
    expect(worst).toBeLessThanOrEqual(0.05)
  })

  it('the body\'s feet yaw is the game\'s: eased after his facing with DRAG.yawTau, so it lags on a corner', () => {
    let ref = NaN, maxLag = 0, maxDiff = 0
    walk(36, 0, 0, 0, (_, at) => {
      const r = walking
      // the game's DragView.draw: yaw = easeAngle(yaw, feetYaw(body a), dt, yawTau); his facing here: (sin f, cos f)
      const target = yawOfDir(Math.sin(at.facing), Math.cos(at.facing))
      ref = easeAngle(ref, target, DT, DRAG.yawTau)
      maxDiff = Math.max(maxDiff, Math.abs(wrap(r!.v.dragYaw - ref)))
      if (r!.travel.path.onCorner(r!.travel.s)) maxLag = Math.max(maxLag, Math.abs(wrap(r!.v.dragYaw - target)))
    })
    expect(maxDiff).toBeLessThan(1e-9)
    expect(maxLag).toBeGreaterThan(0.01) // it swings behind on the corner ...
    expect(maxLag).toBeLessThan(0.1) // ... and follows: 12.7 deg/s x 0.25 s
  })

  it('the distance walked is DRAG_SPEED x rate x T (+-2%)', () => {
    let walked = 0, px = 2, pz = -1
    walk(20, 2, -1, 0.6, (_, at) => { walked += Math.hypot(at.x - px, at.z - pz); px = at.x; pz = at.z })
    expect(Math.abs(walked - DRAG_SPEED * 20) / (DRAG_SPEED * 20)).toBeLessThan(0.02)
  })

  it('nothing allocated per frame while dragging (path step + the body in his hands)', () => {
    const actor = figure(false), v = makeRig(true), t = new DragTravel(), at: PathAt = { x: 0, z: 0, facing: 0 }
    t.anchor(0, 0, 0)
    v.start('hide-drag', 1.3, actor)
    for (let i = 0; i < 5; i++) { t.step(DT, 1, at); v.update(DT, actor) } // first frames find his bones once
    made.n = 0; made.counting = true
    for (let i = 0; i < 600; i++) {
      t.step(DT, 1, at)
      actor.position.set(at.x, 0, at.z); actor.quaternion.setFromAxisAngle(UP, at.facing)
      v.update(DT, actor)
    }
    made.counting = false
    expect(made.n).toBe(0)
    // the counter works
    made.counting = true; new THREE.Vector3(); made.counting = false
    expect(made.n).toBe(1)
  })

  it('leaving the drag (Drop body): the body lies where it was dragged (<= 10 cm), feet the same way; it stays', () => {
    const { actor, v } = walk(14) // on a corner by now
    const before = new THREE.Box3().setFromObject(v.dragged).getCenter(new THREE.Vector3())
    const yaw = v.dragYaw
    v.start('hide-release', 0.37, actor) // he stops: the scene steps the path only in hide-drag
    for (let t = 0; t < RELEASE_S.drop + 1; t += DT) v.update(DT, actor)
    v.end('hide-release')
    expect(v.shown).toBe(true)
    expect(v.dragged.visible).toBe(false)
    let shape!: THREE.Object3D
    v.object.updateMatrixWorld(true)
    v.object.traverse((o) => { if ((o as THREE.Mesh).isMesh && ((o as THREE.Mesh).geometry as THREE.BoxGeometry).parameters?.width === 1.7) shape = o })
    const box = new THREE.Box3().setFromObject(shape), after = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3())
    expect(Math.hypot(after.x - before.x, after.z - before.z)).toBeLessThanOrEqual(0.10)
    // lies along the feet direction it was dragged with
    const fx = Math.abs(Math.cos(yaw)), fz = Math.abs(Math.sin(yaw))
    expect(fx > fz ? size.x > size.z : size.z > size.x).toBe(true)
    // a second later it has not moved
    for (let t = 0; t < 1; t += DT) v.update(DT, actor)
    v.object.updateMatrixWorld(true)
    expect(new THREE.Box3().setFromObject(shape).getCenter(new THREE.Vector3()).distanceTo(after)).toBeLessThan(1e-6)
  })

  it('Drag body, Drag hold, Drag body again: the path starts where he stands (root jump 0), the body\'s trail carries on', () => {
    const { actor, v, travel, at } = walk(8)
    const yaw = v.dragYaw
    v.start('hide-drag-hold', 2.43, actor) // he stands: no path step
    v.update(DT, actor)
    expect(Math.abs(wrap(v.dragYaw - yaw))).toBeLessThan(0.02) // no snap of the feet at the change
    // Drag body again (the scene anchors on entering it)
    const x = actor.position.x, z = actor.position.z
    travel.anchor(x, z, at.facing)
    travel.place(at)
    expect(Math.hypot(at.x - x, at.z - z)).toBe(0)
    expect(Math.abs(wrap(at.facing - at.facing))).toBe(0)
    travel.step(DT, 1, at)
    expect(Math.hypot(at.x - x, at.z - z)).toBeCloseTo(DRAG_SPEED * DT, 6) // one frame's walk, no jump
  })
})
