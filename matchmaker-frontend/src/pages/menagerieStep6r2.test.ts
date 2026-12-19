// Of Fire and Fang step 6 review, round 2 (the vampire): the re-grab's pace and the toes through his cross-fades.
// The pose blend at the let-go / grab: menagerieStep6.test.ts and menagerieDragFit.test.ts.
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { CharacterActor, warpRate } from './menagerieCharacter'
import { GRAB_RISE_S, grabMove } from './menagerieScene'
import { RELEASE_S } from './menagerieLogic'
import { LIFT_EASE, TOE_CLEAR, ToeLift, type Liftable } from './menagerieToeLift'

const X = new THREE.Vector3(1, 0, 0)
/** a model: a box (its height), hips ~0.77 m up, one leg (1 m, its toe at the end) swinging about x */
function model() {
  const g = new THREE.Group(); g.name = 'model'
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.8, 0.3).translate(0, 0.9, 0)); g.add(body)
  const hips = new THREE.Bone(); hips.name = 'mixamorigHips'; hips.position.set(0, 0.97 * Math.cos(0.7) + 0.03, 0); g.add(hips) // the toe 3 cm up at 40 deg
  const leg = new THREE.Bone(); leg.name = 'mixamorigLeftUpLeg'; hips.add(leg)
  const toe = new THREE.Bone(); toe.name = 'mixamorigLeftToeBase'; toe.position.set(0, -0.97, 0); leg.add(toe)
  return g
}
const swing = (name: string, d: number, a0: number, a1: number) => new THREE.AnimationClip(name, d, [new THREE.QuaternionKeyframeTrack('mixamorigLeftUpLeg.quaternion', [0, d / 2, d],
  [...new THREE.Quaternion().setFromAxisAngle(X, a0).toArray(), ...new THREE.Quaternion().setFromAxisAngle(X, a1).toArray(), ...new THREE.Quaternion().setFromAxisAngle(X, a0).toArray()])])
// the drag: the leg swings 40-50 deg back; the release: 40-45 deg forward. Alone each keeps the toe >= 2 cm up; a
// per-joint slerp between them swings it through straight down (the dip)
const clips = () => [
  new THREE.AnimationClip('idle', 1, []),
  swing('hide-drag', 1.2, -0.7, -0.87),
  swing('hide-release', 1.367, 0.7, 0.78),
]
function vampire() {
  const a = CharacterActor.fromModel(model(), clips(), new THREE.Vector3())
  new THREE.Scene().add(a.object)
  return a
}

describe('the grab (Drag body again): the rise out of the crouch at the feed-rise\'s pace (it sprang up in 0.2 s)', () => {
  it('the warp: stand -> crouch at the clip\'s speed, crouch -> drag pose over GRAB_RISE_S', () => {
    const m = grabMove(1.367)
    expect(m.start).toBe(1.367)
    expect(warpRate(m.warp, 1.2)).toBe(-1)
    expect(warpRate(m.warp, RELEASE_S.drop - 0.01) * GRAB_RISE_S).toBeCloseTo(-RELEASE_S.drop, 9)
    expect(GRAB_RISE_S).toBeGreaterThanOrEqual(0.9)
  })
  it('played: it takes (len - drop) + GRAB_RISE_S s, and the clip reaches its crouch at len - drop', async () => {
    const a = vampire()
    a.defineMove('hide-grab', grabMove(1.367))
    let done = false, t = 0, crouchAt = NaN
    void a.play('hide-grab', false, true).then(() => { done = true })
    const action = () => (a as unknown as { oneShot: { action: THREE.AnimationAction } | null }).oneShot?.action
    for (let i = 0; i < 400 && !done; i++) {
      a.update(1 / 60); t += 1 / 60
      await Promise.resolve()
      const act = action()
      if (act && Number.isNaN(crouchAt) && act.time <= RELEASE_S.drop) crouchAt = t
    }
    expect(done).toBe(true)
    expect(t).toBeGreaterThan(1.367 - RELEASE_S.drop + GRAB_RISE_S - 0.1)
    expect(t).toBeLessThan(1.367 - RELEASE_S.drop + GRAB_RISE_S + 0.1)
    expect(crouchAt).toBeCloseTo(1.367 - RELEASE_S.drop, 1)
  })
})

describe('toes through the cross-fades (round 2: -3.5 cm at the let-go, the fade\'s not the clip\'s)', () => {
  const lowestToe = (a: CharacterActor) => { a.object.updateMatrixWorld(true); return a.object.getObjectByName('mixamorigLeftToeBase')!.getWorldPosition(new THREE.Vector3()).y - a.object.position.y }
  /** drag for `phase` s, then let go (the graph: the release over the drag, its 0.15 s fade); the lowest toe and the
   *  raise per frame, with or without ToeLift */
  function letGo(phase: number, lift: boolean) {
    const a = vampire(), toes = new ToeLift(), low: number[] = [], up: number[] = []
    void a.play('hide-drag', true, true)
    for (let i = 0; i < Math.round(phase * 60); i++) { a.update(1 / 60); if (lift) toes.step(a, 1 / 60) }
    void a.play('hide-release', false, true)
    for (let i = 0; i < 60; i++) { a.update(1 / 60); if (lift) toes.step(a, 1 / 60); low.push(lowestToe(a)); up.push(a.lift) }
    return { low, up, a }
  }
  it('without it the fade dips the toe through the ground (the set-up is the reported one)', () => {
    expect(Math.min(...letGo(0.3, false).low)).toBeLessThan(-0.02)
  })
  for (const phase of [0.1, 0.3, 0.6, 0.9, 1.15]) {
    it(`drag phase ${phase} s: the toe stays >= ${TOE_CLEAR * 100} cm every frame; the raise eases back to 0 after the fade`, () => {
      const { low, up } = letGo(phase, true)
      for (const y of low) expect(y).toBeGreaterThanOrEqual(TOE_CLEAR - 1e-6)
      for (let i = 1; i < up.length; i++) expect(up[i - 1] - up[i]).toBeLessThanOrEqual(LIFT_EASE / 60 + 1e-9) // no drop
      expect(up[up.length - 1]).toBe(0)
    })
  }
  it('no fade, no raise: a clip\'s own low toe is left alone (a kneel keeps its knees down)', () => {
    const a = vampire(), toes = new ToeLift()
    void a.play('hide-drag', true, true)
    for (let i = 0; i < 60; i++) a.update(1 / 60) // the fade in from idle is over
    const fake: Liftable = { object: a.object, lift: 0, setLift: () => { throw new Error('raised') }, blending: false }
    expect(toes.step(fake, 1 / 60)).toBe(0)
  })
  it('`hold` (the grab): a dip of the clip itself is lifted out too, no fade needed', () => {
    const a = vampire(), toes = new ToeLift()
    const dip: Liftable = { object: a.object, get lift() { return a.lift }, setLift: (y) => a.setLift(y), blending: false }
    a.object.getObjectByName('mixamorigLeftUpLeg')!.quaternion.identity() // straight down: the toe 20 cm under the ground
    expect(toes.step(dip, 1 / 60)).toBe(0)
    expect(toes.step(dip, 1 / 60, true)).toBeGreaterThan(0.2)
    expect(toes.lowest(dip) + a.lift).toBeCloseTo(TOE_CLEAR, 6) // the toe raised to the clearance, no higher
  })
  it('the root (the ground others read) never moves: only the model rises', () => {
    const { a } = letGo(0.3, true)
    expect(a.object.position.y).toBe(0)
  })
})
