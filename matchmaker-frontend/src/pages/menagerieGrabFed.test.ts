// Of Fire and Fang (live bug on 88e23850): Feed -> Stand still -> Drag body. The grab from a body he fed on (lying
// where the feed laid it) floated it in mid-air beside him, its legs raised at the let-go, and it went from the drained
// look to full colour at the grab and stayed so after the let-go. Here the same sequence on the skinned test figure:
// the body keeps its lowest point on the ground the whole way, and its drained look on both meshes.
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { GRAB } from './menagerieVictimLogic'
import { RELEASE_S } from './menagerieLogic'
import type { VictimRig } from './menagerieVictim'
import { figure, handsAt, makeRig, makeSkinnedRig, realDrag } from './menagerieVictim.testkit'
import LETGO from './menagerieLetGo.json'

/** the lowest point (world y) of what shows of the body: the skinned body or the dragged mesh */
function lowest(v: VictimRig): number {
  v.object.updateMatrixWorld(true)
  let lo = Infinity
  const p = new THREE.Vector3()
  v.object.traverseVisible((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh || m.name === 'fang-neck-stain') return
    const sk = (o as THREE.SkinnedMesh).isSkinnedMesh
    for (let i = 0; i < m.geometry.getAttribute('position').count; i++) {
      if (sk) m.getVertexPosition(i, p).applyMatrix4(m.matrixWorld)
      else p.fromBufferAttribute(m.geometry.getAttribute('position') as THREE.BufferAttribute, i).applyMatrix4(m.matrixWorld)
      lo = Math.min(lo, p.y)
    }
  })
  return lo
}
/** the drained share each shown mesh wears (its material's uDrain; 0 for a material without one) */
function drainOf(v: VictimRig): number[] {
  const out: number[] = []
  v.object.traverseVisible((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh || m.name === 'fang-neck-stain') return
    for (const x of Array.isArray(m.material) ? m.material : [m.material]) {
      const sh = { uniforms: {} as Record<string, { value: number }>, fragmentShader: '#include <common>\n#include <map_fragment>', vertexShader: '' }
      x.onBeforeCompile(sh as never, {} as never) // the uniform the drained copy hands its program
      out.push(sh.uniforms.uDrain?.value ?? 0)
    }
  })
  return out
}
/** the actor turned to `yaw`, standing at (x, z), the grip track (his frame at the origin facing +z) in the world */
const place = (actor: THREE.Object3D, x: number, z: number, yaw: number) => { actor.position.set(x, 0, z); actor.rotation.y = yaw; actor.updateMatrixWorld(true) }
const world = (actor: THREE.Object3D, at: readonly number[]) => new THREE.Vector3(at[0], at[1], at[2]).applyMatrix4(actor.matrixWorld).toArray()

function fedThenGrabbed(real = false) {
  const extra = { [GRAB]: 'drag', 'feed-kneel': 'feed', 'feed-rise': 'feed' }
  const actor = figure(false), v = real ? makeRig(realDrag(LETGO.drag.underside), extra) : makeSkinnedRig(extra)
  const run = (s: number) => { for (let t = 0; t < s - 1e-9; t += 1 / 60) v.update(1 / 60, actor) }
  v.start('feed-kneel', 1, actor); run(1)
  v.start('feed', 6, actor); run(6)
  v.start('feed-rise', 1, actor); run(1); v.end('feed-rise') // Stand still: he rises, the body stays lying
  run(0.5)
  const drained = v.drained
  // Drag body: the scene shuffles him onto the spot where the let-go crouch's hands are on its wrists
  const spot = { x: 0, z: 0, fx: 0, fz: 0 }
  expect(v.grabSpot(spot)).toBe(true)
  const rel = LETGO.grip['hide-release'], crouch = rel[Math.min(rel.length - 1, Math.round(RELEASE_S.drop * 60))]
  const yaw = Math.atan2(spot.fx, spot.fz)
  place(actor, 0, 0, yaw)
  const h = new THREE.Vector3(crouch[0], crouch[1], crouch[2]).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw)
  place(actor, spot.x - h.x, spot.z - h.z, yaw)
  return { actor, v, drained }
}

describe('Feed -> Stand still -> Drag body -> let-go (live bug: it floated, raised its legs and lost its drained look)', () => {
  it('the grab: the body never leaves the ground (lying, blending into the hands, dragged)', () => {
    const { actor, v } = fedThenGrabbed()
    const ground = lowest(v)
    expect(Math.abs(ground)).toBeLessThan(0.03) // lying on the ground
    v.start(GRAB, 1.367, actor)
    let worst = -Infinity
    for (const at of [...LETGO.grip['hide-release']].reverse()) { handsAt(actor, world(actor, at)); v.update(1 / 60, actor); worst = Math.max(worst, lowest(v)) }
    v.end(GRAB)
    v.start('hide-drag', 1.3, actor)
    for (const at of LETGO.grip['hide-drag']) { handsAt(actor, world(actor, at)); v.update(1 / 60, actor); worst = Math.max(worst, lowest(v)) }
    expect(v.dragged.visible).toBe(true)
    expect(worst).toBeLessThan(0.08) // the drag's own step lift and sag: never off the ground
  })
  it('the let-go after it: the body lies down without lifting its far end', () => {
    const { actor, v } = fedThenGrabbed()
    v.start(GRAB, 1.367, actor)
    for (const at of [...LETGO.grip['hide-release']].reverse()) { handsAt(actor, world(actor, at)); v.update(1 / 60, actor) }
    v.end(GRAB)
    v.start('hide-drag', 1.3, actor)
    for (const at of LETGO.grip['hide-drag']) { handsAt(actor, world(actor, at)); v.update(1 / 60, actor) }
    v.start('hide-release', LETGO.grip['hide-release'].length / 60, actor)
    let worst = -Infinity
    for (const at of LETGO.grip['hide-release']) { handsAt(actor, world(actor, at)); v.update(1 / 60, actor); worst = Math.max(worst, lowest(v)) }
    v.end('hide-release')
    for (let i = 0; i < 60; i++) { v.update(1 / 60, actor); worst = Math.max(worst, lowest(v)) }
    expect(worst).toBeLessThan(0.08)
    expect(Math.abs(lowest(v))).toBeLessThan(0.03)
  })
  it('the drained look: carried onto the dragged mesh at the grab and kept on the body after the let-go', () => {
    const { actor, v, drained } = fedThenGrabbed()
    expect(drained).toBe(1)
    v.start(GRAB, 1.367, actor)
    for (const at of [...LETGO.grip['hide-release']].reverse()) { handsAt(actor, world(actor, at)); v.update(1 / 60, actor); for (const d of drainOf(v)) expect(d).toBe(1) }
    v.end(GRAB)
    v.start('hide-drag', 1.3, actor)
    for (const at of LETGO.grip['hide-drag']) { handsAt(actor, world(actor, at)); v.update(1 / 60, actor); for (const d of drainOf(v)) expect(d).toBe(1) }
    expect(v.dragged.visible).toBe(true)
    v.start('hide-release', LETGO.grip['hide-release'].length / 60, actor)
    for (const at of LETGO.grip['hide-release']) { handsAt(actor, world(actor, at)); v.update(1 / 60, actor); for (const d of drainOf(v)) expect(d).toBe(1) }
    v.end('hide-release')
    for (let i = 0; i < 60; i++) v.update(1 / 60, actor)
    expect(v.drained).toBe(1)
    for (const d of drainOf(v)) expect(d).toBe(1)
    // a plain drag of a fresh body stays fresh (only a fed body pales)
    v.hide()
    v.start('hide-drag', 1.3, actor)
    for (const at of LETGO.grip['hide-drag']) { handsAt(actor, world(actor, at)); v.update(1 / 60, actor) }
    for (const d of drainOf(v)) expect(d).toBe(0)
  })

  it('on the real underside (the worker\'s): the far end stays on the ground through the grab, the drag and the let-go', () => {
    const { actor, v } = fedThenGrabbed(true)
    const hull = LETGO.drag.underside, far = hull.reduce((a, b) => (b[0] > a[0] ? b : a)), p = new THREE.Vector3()
    const farY = () => { v.dragged.updateMatrixWorld(true); return p.set(far[0], far[1], 0).applyMatrix4(v.dragged.matrixWorld).y }
    let grab = -Infinity, drag = -Infinity, rel = -Infinity
    v.start(GRAB, 1.367, actor)
    for (const at of [...LETGO.grip['hide-release']].reverse()) { handsAt(actor, world(actor, at)); v.update(1 / 60, actor); if (v.dragged.visible) grab = Math.max(grab, farY()) }
    v.end(GRAB)
    v.start('hide-drag', 1.3, actor)
    for (const at of LETGO.grip['hide-drag']) { handsAt(actor, world(actor, at)); v.update(1 / 60, actor); drag = Math.max(drag, farY()) }
    v.start('hide-release', LETGO.grip['hide-release'].length / 60, actor)
    for (const at of LETGO.grip['hide-release']) { handsAt(actor, world(actor, at)); v.update(1 / 60, actor); if (v.dragged.visible) rel = Math.max(rel, farY()) }
    expect(grab).toBeGreaterThan(-Infinity)
    expect(drag).toBeLessThan(0.08) // the far end drags on the ground
    expect(grab).toBeLessThan(drag + 0.03) // floated at his kneeling hands (live)
    expect(rel).toBeLessThan(drag + 0.03) // its legs rose 30-50 cm at the let-go (live)
  })
})
