import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { CharacterActor } from './menagerieCharacter'

// Mummy/vampire-demon bug (verifier 2026-12-11): Die, wait, Rise. The clamped 'die' action kept full weight, so
// the rise blended ~50/50 with the death pose, ended leaning back and snapped to idle. A new clip after die
// must play at full weight.

const LEAN = -Math.PI / 2 // die ends lying back 90 deg about x
const span = (d: number) => Array.from({ length: 11 }, (_, i) => (d * i) / 10)
const rot = (times: number[], angle: (t: number) => number) =>
  new THREE.QuaternionKeyframeTrack('mixamorigHips.quaternion', times,
    times.flatMap((t) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), angle(t)).toArray()))

function model() {
  const root = new THREE.Group(); root.name = 'Scene' // named as a loaded glb is (an unnamed node reads as a centaur rig)
  const hips = new THREE.Bone(); hips.name = 'mixamorigHips'; hips.position.set(0, 1, 0); root.add(hips)
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.8, 0.3).translate(0, 0.9, 0)); body.name = 'Body'; root.add(body)
  return root
}
const clips = () => [
  new THREE.AnimationClip('idle', 1, [rot([0, 1], () => 0)]),
  new THREE.AnimationClip('die', 1.5, [rot(span(1.5), (t) => LEAN * Math.min(1, t / 1.5))]),
  new THREE.AnimationClip('rise', 2, [rot(span(2), (t) => LEAN * Math.max(0, 1 - t / 1.8))]), // upright by 1.8 s
  new THREE.AnimationClip('attack', 1, [rot([0, 1], () => 0)]),
]
const DT = 1 / 60
const run = (a: CharacterActor, s: number) => { for (let t = 0; t < s; t += DT) a.update(DT) }
const lean = (a: CharacterActor) => {
  const hips = a.object.getObjectByName('mixamorigHips')!
  return 2 * Math.acos(Math.min(1, Math.abs(hips.quaternion.w))) * 180 / Math.PI // deg from upright
}

describe('a clip played after die', () => {
  it('rise after a finished (clamped) die gets fully upright: the die pose no longer weighs in', async () => {
    const a = CharacterActor.fromModel(model(), clips(), new THREE.Vector3())
    const died = a.play('die')
    run(a, 3.5)
    expect(await died).toBe('done')
    expect(lean(a)).toBeGreaterThan(85) // lying back, held by clampWhenFinished
    void a.play('rise')
    run(a, 1.9) // rise is upright by 1.8 s, still before it ends
    expect(lean(a)).toBeLessThan(3)
  })

  it('any one-shot after die plays at full weight', async () => {
    const a = CharacterActor.fromModel(model(), clips(), new THREE.Vector3())
    const died = a.play('die')
    run(a, 3.5)
    await died
    void a.play('attack')
    run(a, 0.5)
    expect(lean(a)).toBeLessThan(3)
  })

  it('rise interrupting a die still in progress also drops the die pose', () => {
    const a = CharacterActor.fromModel(model(), clips(), new THREE.Vector3())
    void a.play('die')
    run(a, 0.75)
    void a.play('rise')
    run(a, 1.9)
    expect(lean(a)).toBeLessThan(3)
  })
})
