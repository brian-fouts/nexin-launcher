// The archer's volley lob (art-director review of ce361ab4, 2026-12-19): her aim and follow-through over the real
// "Shooting Arrow" (archer.glb skeleton, archerShoot.fixture.json) and the arrow's flight, at the 8 compass yaws (the
// camera is overhead and offset; she can face any way).
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { ARCHER_AIM, ARCHER_FOLLOW } from './menagerieArcherPose'
import { ARROW_FLIGHT, ARROW_IMPACT, ARROW_SHOWS, ARROW_STICK, ARROW_TIMING } from './menagerieProps'
import { CAMERA_DIR } from './menagerieLogic'
import { HEIGHT } from './menagerieCharacter'
import { ShotFrame, SHOT_LOOK_Y } from './menagerieShotFrame'
import { archerRig, arrowsIn, playShot, type ArcherRig } from './archerRig.testkit'
import { archerSkeleton } from './archerSkeleton.testkit'

const D = THREE.MathUtils.radToDeg
const UP = new THREE.Vector3(0, 1, 0)
const YAWS = [0, 45, 90, 135, 180, 225, 270, 315]
const P = (r: ArcherRig, n: string) => r.skel.bones[n].getWorldPosition(new THREE.Vector3())

/** Her shape this frame: bow arm, arrow, bow, drawing hand. */
function measure(r: ArcherRig) {
  const aim = r.facing().setY(0).normalize(), side = aim.clone().cross(UP)
  const sh = P(r, 'LeftArm'), el = P(r, 'LeftForeArm'), lh = P(r, 'LeftHand'), head = P(r, 'Head'), top = P(r, 'HeadTop_End')
  const arm = lh.clone().sub(sh), nock = r.nock(), rest = r.rest(), arrow = rest.clone().sub(nock), bow = r.skel.bowAxis(new THREE.Vector3())
  const fromHead = nock.clone().sub(head)
  return {
    armElev: D(Math.asin(arm.y / arm.length())), elbow: D(el.clone().sub(sh).angleTo(lh.clone().sub(el))),
    arrowElev: D(Math.asin(arrow.y / arrow.length())), armToArrow: D(arm.angleTo(arrow)), draw: arrow.length(),
    cant: D(Math.asin(Math.abs(bow.dot(side)))), bowFromVertical: D(Math.acos(Math.abs(bow.y))), bowToArrow: D(bow.angleTo(arrow)),
    nockDown: -fromHead.y, nockAcross: Math.hypot(fromHead.x, fromHead.z), nockFwd: fromHead.dot(aim), belowTop: top.y - nock.y,
    nock, aim, armDir: arm.normalize(), arrowDir: arrow.normalize(),
  }
}

/** The Menagerie camera on her (MenagerieScene.show), its ShotFrame stepped like the scene's loop. */
function gameCamera(at: THREE.Vector3, orbit = 0) {
  const target = at.clone().setY(HEIGHT / 2), cam = new THREE.PerspectiveCamera(35, 1280 / 900, 0.05, 400), frame = new ShotFrame()
  cam.position.copy(target).add(new THREE.Vector3(...CAMERA_DIR).applyAxisAngle(UP, THREE.MathUtils.degToRad(orbit)).multiplyScalar(HEIGHT * 1.2))
  const spot = new THREE.Vector3()
  const tick = (r: ArcherRig, dt: number) => {
    frame.step(dt, r.rig.loosedCount, r.rig.shotSpot(spot), cam, target)
    cam.lookAt(target); cam.updateMatrixWorld(); cam.updateProjectionMatrix()
  }
  return { cam, target, tick }
}
const inView = (p: THREE.Vector3, cam: THREE.Camera) => { const n = p.clone().project(cam); return Math.abs(n.x) <= 1 && Math.abs(n.y) <= 1 && n.z < 1 }

describe('archer volley lob: aim at full draw and release (item 1)', () => {
  it('the raw clip fails it (why the pose layer exists): bow arm level, bent elbow, canted bow', () => {
    const s = archerSkeleton(), r = { skel: s } as ArcherRig
    s.clip(3.9); s.root.updateMatrixWorld(true)
    const sh = P(r, 'LeftArm'), lh = P(r, 'LeftHand'), arm = lh.sub(sh)
    expect(D(Math.asin(arm.y / arm.length()))).toBeLessThan(5)
  })
  for (const deg of YAWS) {
    it(`facing ${deg} deg: bow arm straight and 35-45 deg up, bow upright, draw hand at the jaw, ~70 cm draw, arrow on the bow arm line`, () => {
      const r = archerRig(THREE.MathUtils.degToRad(deg), new THREE.Vector3(2, 0, -1))
      const seen: ReturnType<typeof measure>[] = []
      playShot(r, 1, 1, 0, (t) => { if (t >= ARROW_TIMING.fullDraw + 0.1 && t < ARROW_TIMING.release) seen.push(measure(r)) })
      expect(seen.length).toBeGreaterThan(30)
      for (const m of seen) {
        expect(m.armElev).toBeGreaterThanOrEqual(35); expect(m.armElev).toBeLessThanOrEqual(45)
        expect(m.elbow).toBeLessThanOrEqual(10) // straight
        expect(m.cant).toBeLessThanOrEqual(15) // upright
        expect(Math.abs(m.bowToArrow - 90)).toBeLessThanOrEqual(15) // square to the arrow
        expect(m.draw).toBeGreaterThanOrEqual(0.62); expect(m.draw).toBeLessThanOrEqual(0.78) // a full draw
        // the nock at the corner of the jaw: below her Head bone (ear level), at the face, well under the brow
        expect(m.nockDown).toBeGreaterThanOrEqual(0.03); expect(m.nockDown).toBeLessThanOrEqual(0.14)
        expect(m.nockAcross).toBeLessThanOrEqual(0.14)
        expect(m.nockFwd).toBeGreaterThanOrEqual(0)
        expect(m.belowTop).toBeGreaterThanOrEqual(0.2)
        expect(m.armToArrow).toBeLessThanOrEqual(15) // along the bow arm
        expect(m.arrowElev).toBeGreaterThanOrEqual(33); expect(m.arrowElev).toBeLessThanOrEqual(45)
        // and the way she faces
        expect(new THREE.Vector3(m.arrowDir.x, 0, m.arrowDir.z).normalize().dot(m.aim)).toBeGreaterThan(0.97)
      }
    })
  }
})

describe('archer volley lob: follow-through (item 3)', () => {
  for (const deg of YAWS) {
    it(`facing ${deg} deg: bow arm holds ~0.3 s, string hand flicks back past the ear, bow lowers over ~0.4 s staying upright`, () => {
      const r = archerRig(THREE.MathUtils.degToRad(deg))
      let since = -1, atRelease: ReturnType<typeof measure> | null = null
      const after: { s: number; m: ReturnType<typeof measure> }[] = []
      playShot(r, 1, 1, 1, (t, dt) => {
        if (since < 0 && t >= ARROW_TIMING.release) { since = 0; atRelease = measure(r) }
        else if (since >= 0) { since += dt; after.push({ s: since, m: measure(r) }) }
      })
      const rel = atRelease!
      const at = (s: number) => after.find((x) => x.s >= s - 1e-9)!.m
      for (const { s, m } of after) {
        if (s < ARCHER_FOLLOW.hold) expect(m.armElev).toBeGreaterThanOrEqual(rel.armElev - 3) // held up
        if (s <= ARCHER_FOLLOW.hold + ARCHER_FOLLOW.lower + 0.05) {
          expect(m.cant, `s ${s}`).toBeLessThanOrEqual(15) // never canted over ...
          expect(m.bowFromVertical, `s ${s}`).toBeLessThanOrEqual(45) // ... and never flat
        }
      }
      // the string hand: back along the arrow, behind her ear (the Head bone), within 0.1 s
      const flick = at(0.1)
      expect(rel.nock.distanceTo(flick.nock)).toBeGreaterThan(0.1)
      expect(flick.nockFwd).toBeLessThan(0)
      // the lowering: starts after the hold, done ~0.4 s later, bow arm below level
      const starts = after.find((x) => x.m.armElev < rel.armElev - 5)!.s, ends = after.find((x) => x.m.armElev <= ARCHER_FOLLOW.lowered + 5)!.s
      expect(starts).toBeGreaterThanOrEqual(0.3); expect(starts).toBeLessThanOrEqual(0.45)
      expect(ends - ARCHER_FOLLOW.hold).toBeGreaterThanOrEqual(0.3); expect(ends - ARCHER_FOLLOW.hold).toBeLessThanOrEqual(0.5)
      // then it hands back to the clip (the idle): off
      expect(r.layer.state).toBe('off')
    })
  }
  it('the raw clip flips the bow flat within ~0.6 s of the release (what the layer stops)', () => {
    const s = archerSkeleton()
    s.clip(4.9); s.root.updateMatrixWorld(true)
    expect(D(Math.acos(Math.abs(s.bowAxis(new THREE.Vector3()).y)))).toBeGreaterThan(60)
  })
  it('keeps the timing it was given', () => {
    expect(ARCHER_FOLLOW.hold).toBeCloseTo(0.3, 6)
    expect(ARCHER_FOLLOW.lower).toBeCloseTo(0.4, 6)
    expect(ARCHER_AIM.elevation).toBeGreaterThanOrEqual(35); expect(ARCHER_AIM.elevation).toBeLessThanOrEqual(45)
  })
})

/** Every frame of one arrow from the release at `fps`: its nock, nose direction, visibility, stuck. */
function flight(deg: number, fps: number, orbit = 0) {
  const at = new THREE.Vector3(1, 0, 2), r = archerRig(THREE.MathUtils.degToRad(deg), at), view = gameCamera(at, orbit)
  const frames: { s: number; pos: THREE.Vector3; nose: THREE.Vector3; visible: boolean; ghostInView: boolean; ghost: THREE.Vector3; target: THREE.Vector3 }[] = []
  let since = -1, releaseDir: THREE.Vector3 | null = null, armDir: THREE.Vector3 | null = null
  playShot(r, 1, 1, 2, (t, dt) => {
    view.tick(r, dt)
    if (since < 0 && t >= ARROW_TIMING.release) since = 0
    else if (since >= 0) since += dt
    if (since < 0) { const m = measure(r); releaseDir = m.arrowDir; armDir = m.armDir; return }
    const a = arrowsIn(r.world)[0]
    a.updateMatrixWorld(true)
    const nose = new THREE.Vector3(0, 0, 1).transformDirection(a.matrixWorld)
    // where it would be on its launch line now (hidden, it's not drawn): seen by the game camera or not
    const ghost = frames.length ? frames[0].pos.clone().addScaledVector(releaseDir!, ARROW_FLIGHT.launch * (since - frames[0].s)) : a.position.clone()
    frames.push({ s: since, pos: a.position.clone(), nose, visible: a.visible, target: view.target.clone(), ghost,
      ghostInView: inView(ghost, view.cam) || inView(ghost.clone().addScaledVector(releaseDir!, ARROW_STICK.length), view.cam) })
  }, fps)
  return { r, at, frames, releaseDir: releaseDir!, armDir: armDir!, view }
}

describe('archer volley lob: launch and descent (items 2, 4, 5)', () => {
  for (const deg of YAWS) {
    it(`facing ${deg} deg: off the bow at 40+ m/s for 2-3 frames out of the top of the view; hangs 0.8-1.2 s; down at 35-45 deg, 30+ m/s, seen 2-4 frames; quivers; camera glides from the release`, () => {
      for (const orbit of [0, deg * 0.7 + 30]) {
        const label = `${deg} deg, orbit ${orbit}`
        const { frames, releaseDir, armDir, at, r } = flight(deg, 30, orbit)
        const dt = 1 / 30
        // 2. launch: visible frames right after the release, each a fast straight streak along the arrow
        const streak = frames.filter((f) => f.visible && f.s < ARROW_FLIGHT.streak + 1e-9)
        expect(streak.length, label).toBeGreaterThanOrEqual(2); expect(streak.length, label).toBeLessThanOrEqual(3)
        for (let i = 1; i < streak.length; i++) {
          const v = streak[i].pos.clone().sub(streak[i - 1].pos)
          expect(v.length() / dt, label).toBeGreaterThanOrEqual(40)
          expect(D(v.angleTo(releaseDir)), label).toBeLessThan(2)
        }
        expect(D(releaseDir.angleTo(armDir)), label).toBeLessThanOrEqual(15) // along the bow arm line
        // ... and by the time it hides it has left the top of the view (no slow rise in sight)
        const hide = frames.findIndex((f) => !f.visible)
        expect(frames[hide].ghostInView, label).toBe(false)
        expect(frames[hide].ghost.y, label).toBeGreaterThan(3)
        expect(frames.slice(hide).filter((f) => f.s < ARROW_FLIGHT.streak + ARROW_FLIGHT.hang - 0.05).some((f) => f.ghostInView), label).toBe(false)
        // 4. hang: out of sight 0.8-1.2 s
        const back = frames.findIndex((f, i) => i > hide && f.visible)
        const hang = frames[back].s - frames[hide].s
        expect(hang, label).toBeGreaterThanOrEqual(0.8); expect(hang, label).toBeLessThanOrEqual(1.2)
        // the drop: visible 2-4 frames before it goes in, fast and steep
        const stuckAt = frames.findIndex((f) => f.s >= ARROW_IMPACT - 1e-9)
        const drop = frames.slice(back, stuckAt)
        expect(drop.length, label).toBeGreaterThanOrEqual(2); expect(drop.length, label).toBeLessThanOrEqual(4)
        const fall = drop[drop.length - 1].pos.clone().sub(drop[0].pos)
        expect(fall.length() / (drop[drop.length - 1].s - drop[0].s), label).toBeGreaterThanOrEqual(30)
        const steep = D(Math.asin(-fall.y / fall.length()))
        expect(steep, label).toBeGreaterThanOrEqual(35); expect(steep, label).toBeLessThanOrEqual(45)
        // in: about 5 m ahead, head buried, the shaft quivering ~0.15 s about the point it went in, then still
        const end = frames[frames.length - 1]
        const entry = end.pos.clone().addScaledVector(end.nose, ARROW_SHOWS), tip = end.pos.clone().addScaledVector(end.nose, ARROW_STICK.length)
        expect(entry.y).toBeCloseTo(0, 6); expect(tip.y).toBeLessThan(-0.05)
        const ahead = entry.clone().sub(at).setY(0)
        expect(ahead.length()).toBeGreaterThanOrEqual(4); expect(ahead.length()).toBeLessThanOrEqual(6)
        let wobble = 0
        for (const f of frames.filter((x) => x.s >= ARROW_IMPACT - 1e-9)) {
          const e = f.pos.clone().addScaledVector(f.nose, ARROW_SHOWS)
          expect(e.distanceTo(entry), label).toBeLessThan(1e-6) // pivots on its entry point
          const dev = D(f.nose.angleTo(end.nose))
          if (f.s > ARROW_IMPACT + ARROW_FLIGHT.shake + 1e-9) expect(dev).toBeLessThan(1e-4)
          else wobble = Math.max(wobble, dev)
        }
        expect(wobble, label).toBeGreaterThan(0.5); expect(wobble, label).toBeLessThanOrEqual(ARROW_FLIGHT.shakeDeg + 1e-6)
        // 5. the camera glide starts at the release and is on the spot when the arrow goes in
        const moved = frames.findIndex((f) => f.target.distanceTo(frames[0].target) > 1e-6)
        expect(frames[moved].s, label).toBeLessThanOrEqual(2 / 30 + 1e-9)
        const spot = r.rig.shotSpot(new THREE.Vector3())!
        expect(frames[stuckAt].target.distanceTo(spot.setY(SHOT_LOOK_Y)), label).toBeLessThan(0.05)
      }
    })
  }
})

describe('archer volley: 3-5 arrows ~1.5 m apart (item 6)', () => {
  for (const deg of [0, 135, 270]) {
    it(`facing ${deg} deg`, () => {
      const at = new THREE.Vector3(-1, 0, 1), r = archerRig(THREE.MathUtils.degToRad(deg), at)
      playShot(r, 1, 4, 1.5)
      const e = arrowsIn(r.world).map((a) => { a.updateMatrixWorld(true); return a.localToWorld(new THREE.Vector3(0, 0, ARROW_SHOWS)) })
      expect(e.length).toBeGreaterThanOrEqual(3); expect(e.length).toBeLessThanOrEqual(5)
      let far = 0, near = Infinity
      for (let i = 0; i < e.length; i++) for (let j = i + 1; j < e.length; j++) { const d = e[i].distanceTo(e[j]); far = Math.max(far, d); near = Math.min(near, d) }
      expect(far).toBeGreaterThanOrEqual(1.2); expect(far).toBeLessThanOrEqual(1.8)
      expect(near).toBeGreaterThanOrEqual(0.3)
    })
  }
})
