import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { CharacterActor, holdsPose } from './menagerieCharacter'

// Owner 2026-12-19: the Vampire's Lie down ended lying, then popped back to standing at ~3.0 s. A resting one-shot
// holds its last frame until the next button (Get up plays from lying) or a gait.
const X = new THREE.Vector3(1, 0, 0)
const hipsTrack = (a0: number, a1: number, d: number) => {
  const q0 = new THREE.Quaternion().setFromAxisAngle(X, a0).toArray(), q1 = new THREE.Quaternion().setFromAxisAngle(X, a1).toArray()
  return new THREE.QuaternionKeyframeTrack('mixamorigHips.quaternion', [0, d], [...q0, ...q1])
}
function model() {
  const g = new THREE.Group(); g.name = 'model'
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.8, 0.3).translate(0, 0.9, 0)); g.add(body)
  const hips = new THREE.Bone(); hips.name = 'mixamorigHips'; hips.position.set(0, 1, 0); g.add(hips)
  return g
}
const LIE = Math.PI / 2
const clips = () => [
  new THREE.AnimationClip('idle', 2, [hipsTrack(0, 0, 2)]),
  new THREE.AnimationClip('walk', 1, [hipsTrack(0, 0, 1)]),
  new THREE.AnimationClip('lie-down', 3, [hipsTrack(0, LIE, 3)]), // upright to flat over 3 s
  new THREE.AnimationClip('get-up', 2, [hipsTrack(LIE, 0, 2)]),
  new THREE.AnimationClip('attack', 1, [hipsTrack(0, 0.3, 1)]),
]
const tilt = (a: CharacterActor) => {
  let hips!: THREE.Object3D
  a.object.traverse((o) => { if (o.name === 'mixamorigHips') hips = o })
  return Math.acos(Math.min(1, new THREE.Vector3(0, 1, 0).applyQuaternion(hips.quaternion).y))
}
const tick = (a: CharacterActor, s: number) => { for (let i = 0; i < s * 60; i++) a.update(1 / 60) }

describe('resting one-shots hold their last frame', () => {
  it('Lie down stays lying past its end (and Stand still keeps it lying)', () => {
    const a = CharacterActor.fromModel(model(), clips(), new THREE.Vector3())
    tick(a, 1)
    void a.play('lie-down')
    tick(a, 3.2)
    expect(a.holding).toBe(true)
    for (let i = 0; i < 4; i++) { tick(a, 1); a.stop(); expect(tilt(a)).toBeGreaterThan(LIE - 0.05) }
  })
  it('Get up plays from lying (never upright first) and ends standing', () => {
    const a = CharacterActor.fromModel(model(), clips(), new THREE.Vector3())
    tick(a, 1); void a.play('lie-down'); tick(a, 4)
    void a.play('get-up')
    a.update(1 / 60)
    expect(tilt(a)).toBeGreaterThan(LIE - 0.1)
    tick(a, 3)
    expect(a.holding).toBe(false)
    expect(tilt(a)).toBeLessThan(0.05)
  })
  it('a gait (walking) releases it; a non-resting one-shot still returns to the loop', () => {
    const a = CharacterActor.fromModel(model(), clips(), new THREE.Vector3())
    tick(a, 1); void a.play('lie-down'); tick(a, 4)
    a.move({ speed: 1.2 }); tick(a, 1)
    expect(a.holding).toBe(false)
    expect(tilt(a)).toBeLessThan(0.05)
    void a.play('attack'); tick(a, 2)
    expect(a.holding).toBe(false)
    expect(tilt(a)).toBeLessThan(0.05)
  })
  it('which clips hold', () => {
    for (const c of ['lie-down', 'sleep', 'lie', 'sit']) expect(holdsPose(c)).toBe(true)
    for (const c of ['get-up', 'attack', 'feed', 'hit']) expect(holdsPose(c)).toBe(false)
  })
})
