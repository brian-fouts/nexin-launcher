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
  const { ARROW_TIMING, ARROW_SHOWS, ARROW_STICK, MAX_ARROWS, makeArrow } = await import('./menagerieProps')
  const { ARCHER_WARP, CAMERA_DIR } = await import('./menagerieLogic')
  const { ShotFrame, SHOT_EASE, SHOT_HOLD } = await import('./menagerieShotFrame')
  const { HEIGHT, warpRate } = await import('./menagerieCharacter')
  const { archerRig, arrowsIn, playShot } = await import('./archerRig.testkit')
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
      const held = arrows.find((a) => a.position.distanceTo(r.nock(hand)) < 1e-6)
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

  it('points from the nock along the shaft to the rest on the bow at full draw', () => {
    const r = archerRig(0)
    let n = 0
    playShot(r, 1, 1, 0, (t) => {
      if (t < 3 || t >= ARROW_TIMING.release) return
      const a = arrowsIn(r.world)[0]
      const along = new THREE.Vector3(0, 0, 1).applyQuaternion(a.quaternion)
      expect(along.angleTo(r.rest().sub(r.nock()))).toBeLessThan(1e-3)
      n++
    })
    expect(n).toBeGreaterThan(30)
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

  /** A stuck arrow: where its shaft enters the ground, how far that is from her feet, its angle from the ground (deg). */
  const stuck = (a: THREE.Object3D, feet: THREE.Vector3) => {
    a.updateMatrixWorld(true)
    const entry = a.localToWorld(new THREE.Vector3(0, 0, ARROW_SHOWS)), nose = new THREE.Vector3(0, 0, 1).transformDirection(a.matrixWorld)
    return { entry, dist: Math.hypot(entry.x - feet.x, entry.z - feet.z), angle: THREE.MathUtils.radToDeg(Math.asin(-nose.y)),
      nockUp: a.position.y }
  }

  // owner 2026-12-19 ("stick in steeper"): real size, lofted on an upward arc, drops in at 30-45 deg about 5 m ahead
  for (const deg of [0, 45, 90, 135, 180, 225, 270, 315]) {
    it(`drops in at 30-45 deg, 4-6 m ahead, shaft and fletching standing out (Shoot and Volley, facing ${deg} deg)`, () => {
      const yaw = THREE.MathUtils.degToRad(deg), at = new THREE.Vector3(3, 0, -2)
      for (const cycles of [1, 4]) {
        const r = archerRig(yaw, at)
        let rising = false
        playShot(r, cycles, cycles, 1.5, () => {
          for (const a of arrowsIn(r.world)) if (a.position.y > 1.75) rising = true // nock above the full-draw height: it arcs up
        })
        expect(rising).toBe(true)
        const arrows = arrowsIn(r.world)
        expect(arrows).toHaveLength(cycles)
        for (const a of arrows) {
          const g = stuck(a, at)
          expect(g.entry.y).toBeCloseTo(0, 6) // in the ground exactly where the shaft meets it
          expect(g.angle).toBeGreaterThanOrEqual(30); expect(g.angle).toBeLessThanOrEqual(45)
          expect(g.dist).toBeGreaterThanOrEqual(4); expect(g.dist).toBeLessThanOrEqual(6)
          expect(g.nockUp).toBeGreaterThan(0.3) // the fletching well clear of the ground
          // ahead of her, the way she faces
          expect(Math.cos(yaw) * (g.entry.z - at.z) + Math.sin(yaw) * (g.entry.x - at.x)).toBeGreaterThan(3.5)
        }
        if (cycles === 4) { // a volley's four are not one on top of another
          const e = arrows.map((a) => stuck(a, at).entry)
          for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) expect(e[i].distanceTo(e[j])).toBeGreaterThan(0.15)
        }
      }
    })
  }

  it('keeps the arrow real size (77 cm, 9 mm feathers) and buries only its point', () => {
    expect(ARROW_STICK.length).toBe(0.77)
    expect(ARROW_STICK.pen).toBeLessThanOrEqual(0.15)
    const box = new THREE.Box3().setFromObject(makeArrow())
    expect(box.max.z - box.min.z).toBeCloseTo(0.77, 2)
  })

  // owner: "the camera perspective is overhead and offset. the direction the character is facing can be any
  // direction". After Walk she stops anywhere on the circle facing along it (the 8 compass yaws); the camera is the
  // page's, or orbited round her. The Menagerie camera as MenagerieScene.show frames a 1.8 m character, then each frame
  // the follow (she stands, so none) and the ShotFrame, as the scene's loop does.
  const CIRCLE = 6, W = 1280, H = 900
  type View = { cam: THREE.PerspectiveCamera; target: THREE.Vector3; frame: InstanceType<typeof ShotFrame>; steps: number[]; dist: number[] }
  const view = (at: THREE.Vector3, orbit = 0, aspect = W / H): View => {
    const target = at.clone().setY(HEIGHT / 2), cam = new THREE.PerspectiveCamera(35, aspect, 0.05, 400)
    cam.position.copy(target).add(new THREE.Vector3(...CAMERA_DIR).applyAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(orbit)).multiplyScalar(HEIGHT * 1.2))
    return { cam, target, frame: new ShotFrame(), steps: [], dist: [] }
  }
  const spot = new THREE.Vector3(), was = new THREE.Vector3()
  /** One frame of the scene's camera: the ShotFrame step, then lookAt (OrbitControls.update). */
  const tick = (v: View, r: ReturnType<typeof archerRig>, dt: number) => {
    was.copy(v.cam.position)
    v.frame.step(dt, r.rig.loosedCount, r.rig.shotSpot(spot), v.cam, v.target)
    v.steps.push(v.cam.position.distanceTo(was))
    v.dist.push(v.cam.position.distanceTo(v.target))
    v.cam.lookAt(v.target); v.cam.updateMatrixWorld(); v.cam.updateProjectionMatrix()
  }
  /** Each stuck arrow on a W x H screen: its length in pixels and whether all of it is in the frame. */
  const onScreen = (v: View, r: ReturnType<typeof archerRig>) => arrowsIn(r.world).map((a) => {
    a.updateMatrixWorld(true)
    // the part above the ground: nock (fletching end) to where the shaft goes in
    const n = a.localToWorld(new THREE.Vector3()).project(v.cam), h = a.localToWorld(new THREE.Vector3(0, 0, ARROW_SHOWS)).project(v.cam)
    const inside = [n, h].every((p) => Math.abs(p.x) < 0.95 && Math.abs(p.y) < 0.95 && p.z < 1)
    return { px: Math.hypot((h.x - n.x) * W / 2, (h.y - n.y) * H / 2), inside }
  })
  const walkTo = (deg: number) => {
    const yaw = THREE.MathUtils.degToRad(deg), th = yaw + Math.PI // on the circle, heading along it
    return { yaw, at: new THREE.Vector3(Math.cos(th) * CIRCLE, 0, Math.sin(th) * CIRCLE) }
  }
  let runs = 100

  for (const deg of [0, 45, 90, 135, 180, 225, 270, 315]) {
    for (const [move, cycles] of [['Shoot', 1], ['Volley', 4]] as const) {
      it(`${move} after Walk, facing ${deg} deg: the view glides to the stuck arrows, big on screen, and back to her`, () => {
        const { yaw, at } = walkTo(deg)
        for (const orbit of [0, deg * 0.7 + 30]) {
          const r = archerRig(yaw, at), v = view(at, orbit)
          const base = v.cam.position.distanceTo(v.target)
          let drawn = 0
          // while she draws the camera stays on her
          playShot(r, ++runs, cycles, 1.6, (t, dt) => {
            tick(v, r, dt)
            if (t > ARROW_TIMING.fullDraw && t < ARROW_TIMING.release && r.rig.loosedCount === 0) {
              drawn++
              expect(v.target.distanceTo(at.clone().setY(HEIGHT / 2))).toBeLessThan(1e-6)
            }
          })
          if (cycles === 1) expect(drawn).toBeGreaterThan(30)
          const label = `${move} ${deg} deg, orbit ${orbit}`
          const seen = onScreen(v, r)
          expect(seen, label).toHaveLength(cycles)
          for (const a of seen) {
            expect(a.inside, label).toBe(true)
            expect(a.px, label).toBeGreaterThanOrEqual(40) // an arrow, not a dot (1280 x 900)
          }
          for (const a of arrowsIn(r.world)) { const d = stuck(a, at).dist; expect(d).toBeGreaterThanOrEqual(4); expect(d).toBeLessThanOrEqual(6) }
          // the distance is the user's throughout (no zoom out), and no frame jumps
          for (const d of v.dist) expect(Math.abs(d - base)).toBeLessThan(1e-6)
          expect(Math.max(...v.steps), label).toBeLessThan(0.3) // m per 60 fps frame
          expect(v.steps[0]).toBeLessThan(0.02) // eases in: starts slow
          // then back to her
          for (let i = 0; i < 60 * (SHOT_HOLD + SHOT_EASE + 0.5); i++) tick(v, r, 1 / 60)
          expect(v.target.distanceTo(at.clone().setY(HEIGHT / 2)), label).toBeLessThan(1e-6)
          expect(Math.max(...v.steps), label).toBeLessThan(0.3)
        }
      })
    }
  }

  it('starts each glide slowly (ease in), never a jump, even on a long frame', () => {
    const { yaw, at } = walkTo(90), r = archerRig(yaw, at), v = view(at)
    let first = -1
    playShot(r, ++runs, 1, 0.3, (_t, dt) => { tick(v, r, dt); if (first < 0 && v.steps[v.steps.length - 1] > 0) first = v.steps[v.steps.length - 1] })
    expect(first).toBeGreaterThan(0); expect(first).toBeLessThan(0.02)
    const before = v.cam.position.clone()
    tick(v, r, 0.5) // a half-second hitch moves it no more than one 30 fps frame
    expect(v.cam.position.distanceTo(before)).toBeLessThan(0.6)
  })

  it('Stand still by old arrows never moves the camera (only a loosed arrow arms it)', () => {
    const { yaw, at } = walkTo(0), r = archerRig(yaw, at)
    const v0 = view(at)
    playShot(r, ++runs, 4, 1.5, (_t, dt) => tick(v0, r, dt))
    for (let i = 0; i < 60 * 5; i++) tick(v0, r, 1 / 60) // back on her
    // standing still with the volley's four arrows in the ground: 10 s, nothing moves
    const home = v0.cam.position.clone()
    for (let i = 0; i < 600; i++) { r.rig.update(1 / 60, null); tick(v0, r, 1 / 60) }
    expect(v0.cam.position.distanceTo(home)).toBeLessThan(1e-9)
    expect(v0.frame.busy).toBe(false)
    // a fresh camera (page reopened) beside old arrows: never arms either
    const v1 = view(at), start = v1.cam.position.clone()
    for (let i = 0; i < 300; i++) { r.rig.update(1 / 60, null); tick(v1, r, 1 / 60) }
    expect(v1.cam.position.distanceTo(start)).toBeLessThan(1e-9)
  })

  it('any wheel or orbit input stops the hold at once and eases back to her, keeping the user zoom', () => {
    const { yaw, at } = walkTo(225), r = archerRig(yaw, at), v = view(at)
    let cancelled = false
    playShot(r, ++runs, 1, 1.5, (_t, dt) => {
      if (!cancelled && v.frame.busy && v.steps.length && v.steps[v.steps.length - 1] > 0.05) { v.frame.cancel(); cancelled = true }
      tick(v, r, dt)
    })
    expect(cancelled).toBe(true)
    for (let i = 0; i < 60 * (SHOT_EASE + 0.2); i++) tick(v, r, 1 / 60)
    expect(v.frame.busy).toBe(false)
    expect(v.target.distanceTo(at.clone().setY(HEIGHT / 2))).toBeLessThan(1e-6)
    expect(Math.max(...v.steps)).toBeLessThan(0.3)
  })

  it('verifier repro: Stand still, Shoot, wait 2.6 s, wheel once, Walk: she comes back into frame at the new zoom', () => {
    const { yaw, at } = walkTo(0), r = archerRig(yaw, at), v = view(at)
    playShot(r, ++runs, 1, 0, (_t, dt) => tick(v, r, dt))
    for (let i = 0; i < 60 * 2.6; i++) { r.rig.update(1 / 60, null); tick(v, r, 1 / 60) }
    expect(v.target.distanceTo(at.clone().setY(HEIGHT / 2))).toBeGreaterThan(3.5) // looking at the arrows
    // one wheel step (OrbitControls: dolly in along the view, then its 'start' event cancels)
    const zoomed = v.cam.position.distanceTo(v.target) * 0.85
    v.cam.position.sub(v.target).setLength(zoomed).add(v.target)
    v.frame.cancel()
    // Walk: she moves; the scene's follow carries target and camera with her
    const walk = new THREE.Vector3(), dir = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw))
    for (let i = 0; i < 60 * 3; i++) {
      walk.copy(dir).multiplyScalar(1.4 / 60)
      at.add(walk); r.body.position.copy(at); v.target.add(walk); v.cam.position.add(walk)
      r.rig.update(1 / 60, null)
      tick(v, r, 1 / 60)
    }
    expect(v.target.distanceTo(at.clone().setY(HEIGHT / 2))).toBeLessThan(1e-6) // looking at her again
    expect(v.cam.position.distanceTo(v.target)).toBeCloseTo(zoomed, 6) // the user's zoom kept
    for (const p of [at.clone(), at.clone().setY(HEIGHT)]) {
      const ndc = p.project(v.cam)
      expect(Math.abs(ndc.x)).toBeLessThan(0.95); expect(Math.abs(ndc.y)).toBeLessThan(0.95)
    }
    expect(Math.max(...v.steps)).toBeLessThan(0.3) // the way back eases too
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
