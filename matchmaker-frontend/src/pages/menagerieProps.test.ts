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
  const { ARCHER_HEADING, ARCHER_WARP, CAMERA_DIR } = await import('./menagerieLogic')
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

  it('sticks inside the Menagerie camera view at any page shape, with her heading', () => {
    const at = new THREE.Vector3(6, 0, 0) // the Menagerie's start spot (any spot: the camera keeps its offset)
    const r = archerRig(ARCHER_HEADING, at)
    playShot(r, 1, 1, 1.5)
    const [a] = arrowsIn(r.world)
    a.updateMatrixWorld(true)
    const nock = a.localToWorld(new THREE.Vector3()), head = a.localToWorld(new THREE.Vector3(0, 0, 0.77))
    expect(Math.hypot(a.position.x - at.x, a.position.z - at.z)).toBeGreaterThanOrEqual(6)
    // the framing of MenagerieScene.show for a 1.8 m character: span = size x 1.2, looking at mid-height
    const span = HEIGHT * 1.2, target = at.clone().setY(HEIGHT / 2)
    for (const aspect of [0.55, 1, 1.6, 2.2]) {
      const cam = new THREE.PerspectiveCamera(35, aspect, 0.05, 400)
      cam.position.copy(target).add(new THREE.Vector3(...CAMERA_DIR).multiplyScalar(span))
      cam.lookAt(target); cam.updateMatrixWorld(); cam.updateProjectionMatrix()
      for (const p of [nock, head]) {
        const ndc = p.clone().project(cam)
        expect(Math.abs(ndc.x), `aspect ${aspect}`).toBeLessThan(0.95)
        expect(Math.abs(ndc.y), `aspect ${aspect}`).toBeLessThan(0.95)
        expect(ndc.z).toBeLessThan(1) // in front of the camera
      }
    }
  })

  it('shares one geometry and material set between arrows (tech A1)', () => {
    const meshes = (g: THREE.Object3D) => g.children as THREE.Mesh[]
    const a = meshes(makeArrow()), b = meshes(makeArrow())
    expect(a).toHaveLength(5)
    a.forEach((m, i) => { expect(m.geometry).toBe(b[i].geometry); expect(m.material).toBe(b[i].material) })
  })

  it('leaves at most four arrows; the next Shoot or Volley clears the last (tech A2), geometry count flat', () => {
    const r = archerRig(ARCHER_HEADING)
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
