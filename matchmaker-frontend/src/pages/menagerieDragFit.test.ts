// Step 6 review round 2: the lying body's skeleton fitted to the dragged pose's static mesh, so one opaque body can
// blend between the two (menagerieDragFit).
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { FIT_MAX_CORE, NearGrid, fitDragPose, hornQuat, surfacePoints } from './menagerieDragFit'
import { bakedDrag, figure, skinnedFigure } from './menagerieVictim.testkit'

describe('menagerieDragFit', () => {
  it('hornQuat: the rotation that takes points onto their turned copies', () => {
    const want = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.4, -1.1, 2.3)), s = new Float64Array(9)
    for (const p of [[1, 0, 0], [0, 2, 0], [0, 0, 3], [1, 1, -1], [-2, 0.5, 1]]) {
      const a = new THREE.Vector3(...p), b = a.clone().applyQuaternion(want)
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) s[i * 3 + j] += a.getComponent(i) * b.getComponent(j)
    }
    expect(hornQuat(s, new THREE.Quaternion()).angleTo(want)).toBeLessThan(1e-6)
  })
  it('NearGrid: the same nearest point as a brute-force search', () => {
    const pts = surfacePoints(new THREE.TorusKnotGeometry(0.5, 0.15, 64, 8), 3000), g = new NearGrid(pts), q = new THREE.Vector3()
    let seed = 7
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5 }
    for (let k = 0; k < 200; k++) {
      const x = rnd() * 1.6, y = rnd() * 1.6, z = rnd() * 0.8
      let best = Infinity
      for (let i = 0; i < pts.length; i += 3) best = Math.min(best, (pts[i] - x) ** 2 + (pts[i + 1] - y) ** 2 + (pts[i + 2] - z) ** 2)
      expect(g.nearest(x, y, z, q)).toBeCloseTo(best, 9)
    }
  })
  it('fits the lying figure (arms over its head, laid toward +X) onto its own baked dragged pose', () => {
    const drag = bakedDrag(), { root, clips } = skinnedFigure()
    const mx = new THREE.AnimationMixer(root); mx.clipAction(clips[0]).play(); mx.setTime(clips[0].duration - 1e-3)
    for (const [n, s] of [['Left', 1], ['Right', -1]] as const) root.getObjectByName(`mixamorig${n}Arm`)!.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), s * 1.2)
    root.updateMatrixWorld(true)
    const hand = (n: string) => root.getObjectByName(`mixamorig${n}Hand`)!.getWorldPosition(new THREE.Vector3())
    const g = hand('Left').add(hand('Right')).multiplyScalar(0.5)
    const init = new THREE.Matrix4().makeRotationY(Math.PI / 2).multiply(new THREE.Matrix4().makeTranslation(-g.x, -g.y, -g.z)) // its feet lie toward +z
    const fit = fitDragPose(root, drag.geometry, init)!
    expect(fit.rms).toBeLessThan(0.025) // boxes on bones: the knees and hips fit to ~2-4 cm, the rest to ~0.5
    expect(fit.core).toBeLessThan(FIT_MAX_CORE)
    expect(fit.within).toBeGreaterThan(0.95)
    expect(fit.bones[0].name).toBe('mixamorigHips')
    // the hips as fitted: where the baked pose has them (in its frame: the grip at the origin)
    const want = bakedDrag().userData.hips as THREE.Vector3 | undefined
    if (want) expect(new THREE.Vector3().setFromMatrixPosition(fit.hips).distanceTo(want)).toBeLessThan(0.1) // not mirrored, not flipped
  })
  /** the lying figure (with or without its sack) fitted onto `drag` */
  function fitOnto(drag: THREE.BufferGeometry, sack: boolean) {
    const { root, clips } = skinnedFigure(sack)
    const mx = new THREE.AnimationMixer(root); mx.clipAction(clips[0]).play(); mx.setTime(clips[0].duration - 1e-3)
    for (const [n, s] of [['Left', 1], ['Right', -1]] as const) root.getObjectByName(`mixamorig${n}Arm`)!.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), s * 1.2)
    root.updateMatrixWorld(true)
    const hand = (n: string) => root.getObjectByName(`mixamorig${n}Hand`)!.getWorldPosition(new THREE.Vector3())
    const g = hand('Left').add(hand('Right')).multiplyScalar(0.5)
    return fitDragPose(root, drag, new THREE.Matrix4().makeRotationY(Math.PI / 2).multiply(new THREE.Matrix4().makeTranslation(-g.x, -g.y, -g.z)))!
  }
  it('a part the dragged bake lacks (the real worker\'s front bulge): the RMS is off, the core and the bones still fit, so it is used', () => {
    const drag = bakedDrag(), fit = fitOnto(drag.geometry, true)
    expect(fit.rms).toBeGreaterThan(0.04) // the whole surface's RMS: off by the sack (the real worker: 7.7 cm)
    expect(fit.core).toBeLessThan(FIT_MAX_CORE)
    expect(new THREE.Vector3().setFromMatrixPosition(fit.hips).distanceTo(drag.userData.hips)).toBeLessThan(0.1)
  })
  it('a dragged mesh of another shape (a crate): the core is off, not used', () => {
    const crate = new THREE.BoxGeometry(1.2, 0.6, 0.8, 8, 4, 6).translate(0.6, -0.3, 0)
    expect(fitOnto(crate, false).core).toBeGreaterThan(FIT_MAX_CORE)
  })
  it('no skinned mesh: no fit', () => {
    expect(fitDragPose(figure(true), bakedDrag().geometry, new THREE.Matrix4())).toBe(null)
  })
})
