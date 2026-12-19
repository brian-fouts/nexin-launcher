import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
describe('life drain wisps (owner: Bloodreaver glows green while life draining)', () => {
  it('leave the victim, spiral, and arrive exactly at the drainer', async () => {
    const THREE = await import('three')
    const { drainPath, DRAIN_COLOR } = await import('./menagerieProps')
    const from = new THREE.Vector3(0, 1.2, 2.3), to = new THREE.Vector3(0, 1.3, 0)
    const start = drainPath(0, from, to, 0), end = drainPath(1, from, to, 0)
    expect(end.distanceTo(to)).toBeLessThan(1e-6)
    expect(start.distanceTo(from)).toBeCloseTo(0.45, 5) // starts on the wide part of the spiral
    const mid = drainPath(0.5, from, to, 0)
    expect(mid.z).toBeGreaterThan(0.2); expect(mid.z).toBeLessThan(2.1) // on its way
    expect(drainPath(0.5, from, to, 1).distanceTo(mid)).toBeGreaterThan(0.05) // the phase spreads wisps around the line
    expect(DRAIN_COLOR).toBe('#5dff7a')
  })
})

describe("the archer's arrow can be seen (owner 2026-12-19: arrows are not drawn on the menagerie)", async () => {
  const { ARROW_TIMING, MAX_ARROWS, arrowLanding, makeArrow } = await import('./menagerieProps')
  const { ARCHER_WARP, CAMERA_DIR } = await import('./menagerieLogic')
  const { ShotFrame, SHOT_HOLD } = await import('./menagerieShotFrame')
  const { HEIGHT, warpRate } = await import('./menagerieCharacter')
  const { archerRig, arrowsIn, playShot, nockAt, FULL, GRIP } = await import('./archerRig.testkit')
  const OLD_WARP: [number, number][] = [[2.5, 3.2], [4.3, 9], [5.1, 2.6]] // before 2026-12-19
  /** Real seconds from clip time a to b under a warp (the Menagerie's per-frame rate, 240 fps). */
  const real = (warp: [number, number][] | undefined, a: number, b: number) => {
    let t = a, wall = 0
    const dt = 1 / 240
    while (t < b) { t += dt * warpRate(warp, t); wall += dt }
    return wall
  }

  it('is pulled from the quiver, nocked at the drawing hand, and loosed once at the release', () => {
    const r = archerRig(0)
    const seen: { t: number; n: number; onString: boolean }[] = []
    const hand = new THREE.Vector3()
    playShot(r, 1, 1, 0, (t) => {
      if (t < 0) return
      const arrows = arrowsIn(r.world)
      const held = arrows.find((a) => a.position.distanceTo(r.body.localToWorld(nockAt(t, hand))) < 1e-6)
      seen.push({ t, n: arrows.length, onString: !!held })
    })
    expect(seen.filter((s) => s.t < ARROW_TIMING.appear).every((s) => s.n === 0)).toBe(true)
    const inHand = seen.filter((s) => s.t >= ARROW_TIMING.appear && s.t < ARROW_TIMING.release)
    expect(inHand.length).toBeGreaterThan(10)
    expect(inHand.every((s) => s.n === 1 && s.onString)).toBe(true) // its nock is at the hand from appear to release
    const after = seen.filter((s) => s.t >= ARROW_TIMING.release)
    expect(after.every((s) => s.n === 1 && !s.onString)).toBe(true) // loosed, and only once: one arrow in all
    expect(r.rig.arrowCount).toBe(1)
  })

  it('points from the nock along the shaft to the bow hand at full draw', () => {
    const r = archerRig(0)
    playShot(r, 1, 1, 0, (t) => {
      if (t < 3 || t >= ARROW_TIMING.release) return
      const a = arrowsIn(r.world)[0]
      const along = new THREE.Vector3(0, 0, 1).applyQuaternion(a.quaternion)
      expect(along.angleTo(GRIP.clone().sub(FULL))).toBeLessThan(1e-3)
    })
  })

  it('holds the full draw at least 0.8 s real time; the warp only runs forward and a shot is at most 1 s longer', () => {
    expect(real(ARCHER_WARP, ARROW_TIMING.fullDraw, ARROW_TIMING.release)).toBeGreaterThanOrEqual(0.8)
    expect(real(OLD_WARP, ARROW_TIMING.fullDraw, ARROW_TIMING.release)).toBeLessThan(0.2) // the old 9x: never seen
    for (let i = 0; i < ARCHER_WARP.length; i++) {
      expect(ARCHER_WARP[i][1]).toBeGreaterThan(0) // no backwards (or frozen) time
      if (i) expect(ARCHER_WARP[i][0]).toBeGreaterThan(ARCHER_WARP[i - 1][0])
    }
    const now = real(ARCHER_WARP, 0.9, 5), before = real(OLD_WARP, 0.9, 5)
    expect(now - before).toBeLessThanOrEqual(1) // tech A5, per Shoot and per Volley arrow
    expect(now).toBeGreaterThan(before)
  })

  it('lands 6-10 m ahead (speed and gravity unchanged)', () => {
    const r = archerRig(0)
    playShot(r, 1, 1, 1.5)
    const [a] = arrowsIn(r.world)
    expect(a.position.y).toBeCloseTo(0.02, 5) // stuck in the ground
    expect(a.position.z).toBeGreaterThanOrEqual(6)
    expect(a.position.z).toBeLessThanOrEqual(10)
    expect(Math.abs(a.position.x)).toBeLessThan(1.5)
    // the flight maths agree (within a 60 fps step's error)
    const land = arrowLanding(FULL, GRIP.clone().sub(FULL).normalize())
    expect(land.distanceTo(a.position)).toBeLessThan(0.6)
    expect(ARROW_TIMING.flight).toBe(42)
  })

  // owner: "the camera perspective is overhead and offset. the direction the character is facing can be any
  // direction". After Walk she stops anywhere on the circle facing along it (the 8 compass yaws), the camera may be
  // orbited round; Shoot and Volley: the camera frames her and her arrows, every arrow stuck in view.
  const CIRCLE = 6
  for (const deg of [0, 45, 90, 135, 180, 225, 270, 315]) {
    for (const [move, cycles] of [['Shoot', 1], ['Volley', 4]] as const) {
      it(`${move} after Walk, facing ${deg} deg: her arrows stick inside the Menagerie camera view`, () => {
        const yaw = THREE.MathUtils.degToRad(deg)
        // walking round the circle: at angle th her heading is the tangent; pick th so the heading is `yaw`
        const th = yaw + Math.PI, at = new THREE.Vector3(Math.cos(th) * CIRCLE, 0, Math.sin(th) * CIRCLE)
        const r = archerRig(yaw, at)
        for (const orbit of [0, deg * 0.7 + 30]) { // the page's camera, and orbited round her
          for (const aspect of [0.55, 1, 1.6, 2.2]) {
            const frame = new ShotFrame()
            const span = HEIGHT * 1.2, target = at.clone().setY(HEIGHT / 2)
            const cam = new THREE.PerspectiveCamera(35, aspect, 0.05, 400)
            cam.position.copy(target).add(new THREE.Vector3(...CAMERA_DIR).applyAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(orbit)).multiplyScalar(span))
            const spot = new THREE.Vector3()
            playShot(r, ++runs, cycles, 1.5, (_t, dt) => {
              frame.step(dt, at, r.rig.shotSpot(spot), true, cam, target)
            })
            cam.lookAt(target); cam.updateMatrixWorld(); cam.updateProjectionMatrix()
            const arrows = arrowsIn(r.world)
            expect(arrows).toHaveLength(cycles)
            const label = `${move} ${deg} deg, orbit ${orbit}, aspect ${aspect}`
            const pts = [at.clone(), at.clone().setY(HEIGHT)] // her feet and head stay in view too
            for (const a of arrows) {
              a.updateMatrixWorld(true)
              expect(Math.hypot(a.position.x - at.x, a.position.z - at.z), label).toBeGreaterThanOrEqual(6)
              pts.push(a.localToWorld(new THREE.Vector3()), a.localToWorld(new THREE.Vector3(0, 0, 0.77)))
            }
            for (const p of pts) {
              const ndc = p.clone().project(cam)
              expect(Math.abs(ndc.x), label).toBeLessThan(0.95)
              expect(Math.abs(ndc.y), label).toBeLessThan(0.95)
              expect(ndc.z, label).toBeLessThan(1) // in front of the camera
            }
          }
        }
      })
    }
  }
  let runs = 100

  it('eases back to her own framing once she walks on', () => {
    const at = new THREE.Vector3(6, 0, 0), r = archerRig(0, at)
    const frame = new ShotFrame(), target = at.clone().setY(HEIGHT / 2)
    const cam = new THREE.PerspectiveCamera(35, 1.6, 0.05, 400)
    cam.position.copy(target).add(new THREE.Vector3(...CAMERA_DIR).multiplyScalar(HEIGHT * 1.2))
    const start = cam.position.clone(), spot = new THREE.Vector3()
    playShot(r, 1, 1, 1, (_t, dt) => frame.step(dt, at, r.rig.shotSpot(spot), true, cam, target))
    expect(cam.position.distanceTo(start)).toBeGreaterThan(2) // it framed the shot
    for (let i = 0; i < 60 * (SHOT_HOLD + 4); i++) frame.step(1 / 60, at, r.rig.shotSpot(spot), false, cam, target) // walking
    expect(cam.position.distanceTo(start)).toBeLessThan(0.05)
    expect(target.distanceTo(at.clone().setY(HEIGHT / 2))).toBeLessThan(0.05)
  })

  it('shares one geometry and material set between arrows (tech A1)', () => {
    const meshes = (g: THREE.Object3D) => g.children as THREE.Mesh[]
    const a = meshes(makeArrow()), b = meshes(makeArrow())
    expect(a).toHaveLength(5)
    a.forEach((m, i) => { expect(m.geometry).toBe(b[i].geometry); expect(m.material).toBe(b[i].material) })
  })

  it('leaves at most four arrows; the next Shoot or Volley clears the last (tech A2), geometry count flat', () => {
    const r = archerRig(2.4)
    const geometries = () => {
      const s = new Set<THREE.BufferGeometry>()
      r.world.traverse((o) => { if ((o as THREE.Mesh).isMesh) s.add((o as THREE.Mesh).geometry) })
      return s.size
    }
    const counts: number[] = [], geos: number[] = []
    const plays: [number, number][] = [[1, 1], [2, 1], [3, 4], [4, 1], [5, 4]] // run, cycles: 3 Shoot + 2 Volley
    for (const [run, cycles] of plays) {
      playShot(r, run, cycles, 1.5, () => expect(arrowsIn(r.world).length).toBeLessThanOrEqual(MAX_ARROWS))
      counts.push(arrowsIn(r.world).length)
      geos.push(geometries())
    }
    expect(counts).toEqual([1, 1, 4, 1, 4])
    expect(new Set(geos.slice(1))).toEqual(new Set([3])) // shaft, head, vane: shared, never more
  })
})
