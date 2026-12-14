// Crowd animation LOD (CTO step-12 fix: animate <= 4 ms for 100 firing Gunners at 4x throttle): half the crowd animates
// per frame with 2x dt, and actors off screen only advance clip time.
import { describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { CharacterActor } from './menagerieCharacter'
import { animModeFor } from './crowdLogic'

const X = new THREE.Vector3(1, 0, 0)
function model() {
  const g = new THREE.Group(); g.name = 'model'
  g.add(new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.8, 0.3).translate(0, 0.9, 0)))
  const hips = new THREE.Bone(); hips.name = 'mixamorigHips'; hips.position.set(0, 1, 0); g.add(hips)
  return g
}
/** A clip that turns the hips from 0 to `a` rad about x over `d` s. */
const turn = (name: string, d: number, a = 1) => new THREE.AnimationClip(name, d, [new THREE.QuaternionKeyframeTrack('mixamorigHips.quaternion', [0, d],
  [...new THREE.Quaternion().toArray(), ...new THREE.Quaternion().setFromAxisAngle(X, a).toArray()])])
const actor = () => {
  const a = CharacterActor.fromModel(model(), [turn('idle', 2), turn('walk', 2), turn('attack', 1)], new THREE.Vector3())
  new THREE.Scene().add(a.object)
  return a
}
const hips = (a: CharacterActor) => a.object.getObjectByName('mixamorigHips')!

describe('crowd animation LOD', () => {
  it('half the crowd animates each frame, each actor every other frame; off screen only clip time', () => {
    for (const f of [0, 1, 2, 3]) {
      const modes = Array.from({ length: 100 }, (_, i) => animModeFor(i, f, true))
      expect(modes.filter((m) => m === 'full').length).toBe(50)
    }
    for (let i = 0; i < 4; i++) expect(new Set([animModeFor(i, 6, true), animModeFor(i, 7, true)])).toEqual(new Set(['full', 'defer']))
    expect([animModeFor(0, 0, false), animModeFor(0, 1, false)]).toEqual(['time', 'defer'])
  })

  it('defer + full with 2x dt lands on the same pose as two full frames; the body moves every frame', () => {
    const a = actor(), b = actor()
    for (const x of [a, b]) x.move({ speed: 1, heading: 0 })
    for (let k = 0; k < 10; k++) {
      a.update(1 / 60); a.update(1 / 60)
      const z = b.position.z
      b.update(1 / 60, 'defer')
      expect(b.position.z).toBeGreaterThan(z) // the body moves on a deferred frame too
      b.update(1 / 60, 'full')
    }
    expect(hips(b).quaternion.angleTo(hips(a).quaternion)).toBeLessThan(1e-3) // cross-fade weights sampled half as often
    expect(b.position.distanceTo(a.position)).toBeLessThan(1e-9)
  })

  it('off screen: no track is evaluated, but a one-shot still ends on time and the loop stays in phase', async () => {
    const a = actor(), ref = actor()
    const mixerUpdate = vi.spyOn(THREE.AnimationMixer.prototype, 'update')
    for (const x of [a, ref]) x.update(1 / 60)
    const before = hips(a).quaternion.clone()
    let done = ''
    void a.play('attack').then((r) => { done = r })
    void ref.play('attack')
    mixerUpdate.mockClear()
    for (let k = 0; k < 30; k++) a.update(1 / 30, 'time')
    expect(mixerUpdate).not.toHaveBeenCalled()
    expect(hips(a).quaternion.angleTo(before)).toBeLessThan(1e-9) // nothing posed
    await Promise.resolve()
    expect(done).toBe('done') // the 1 s attack ended within 1 s of clip time
    mixerUpdate.mockRestore()
    // back on screen it picks up where the clip time is, like an actor that was animated all along
    for (let k = 0; k < 30; k++) ref.update(1 / 30)
    for (let k = 0; k < 30; k++) { a.update(1 / 60); ref.update(1 / 60) } // past the cross-fade
    expect(hips(a).quaternion.angleTo(hips(ref).quaternion)).toBeLessThan(0.02) // within ~2 frames of the idle (0.5 rad/s)
  })
})
