import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { CharacterActor, holdsPose } from './menagerieCharacter'
import { GraphDriver, graphFor, type GraphActor } from './menagerieGraph'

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

// AS6 live review (d87eb095): at the end of the kneel and the start of the rise the vampire flashed upright for one
// frame: the ended clip faded out under the idle loop, and the next clip's play() faded that idle out from full
// weight. The graph's clips now hold their last frame until the next clip fades in from it.
describe('AS6: no idle frame between two clips of a graph route', () => {
  const K = 1.2 // the kneel's hips tilt (rad); idle is upright (0)
  const route = () => [
    new THREE.AnimationClip('idle', 2, [hipsTrack(0, 0, 2)]),
    new THREE.AnimationClip('run', 1, [hipsTrack(0, 0, 1)]),
    new THREE.AnimationClip('walk', 1, [hipsTrack(0, 0, 1)]),
    new THREE.AnimationClip('feed-kneel', 0.93, [hipsTrack(0, K, 0.93)]),
    new THREE.AnimationClip('feed', 1.07, [hipsTrack(K, K, 1.07)]),
    new THREE.AnimationClip('feed-rise', 0.8, [hipsTrack(K, 0, 0.8)]),
  ]
  it('idle -> kneel -> feed -> rise -> idle through the GraphDriver: the hips never jump between frames', async () => {
    const a = CharacterActor.fromModel(model(), route(), new THREE.Vector3())
    // the scene's character adapter (menagerieScene graphActor), clips held to the next clip's fade
    const actor: GraphActor = {
      gait: () => { a.cancel(); a.move({ speed: 1 }) },
      rest: () => { a.cancel(); a.stop() },
      play: (clip) => { a.stop(); return a.play(clip, false, true) },
      loop: (clip) => { a.stop(); return a.play(clip, true) },
      fallback: () => {},
    }
    const d = new GraphDriver(graphFor('vampire', ['walk', 'run'], ['feed', 'feed-kneel', 'feed-rise']), actor, ['walk', 'run'], () => true)
    const seen: string[] = []
    d.onEnter = (n) => seen.push(n)
    let t = 0, prev = tilt(a), worst = 0, deepest = 0
    const frames = async (s: number) => {
      for (let i = 0; i < s * 60; i++) {
        t += 1 / 60
        d.step(t)
        a.update(1 / 60)
        const now = tilt(a)
        worst = Math.max(worst, Math.abs(now - prev))
        deepest = Math.max(deepest, now)
        prev = now
        await Promise.resolve(); await Promise.resolve() // the clip-end promises settle between frames, as in the browser
      }
    }
    await frames(0.5)
    void d.request('feed', t) // the Feed button: kneel, then the feed loop held until the next button
    await frames(3)
    expect(tilt(a)).toBeGreaterThan(K - 0.05)
    void d.request('still', t) // Stand still: the rise, then rest
    await frames(2)
    expect(seen).toEqual(['idle~feed', 'feed', 'feed~idle', 'idle'])
    expect(deepest).toBeGreaterThan(K - 0.05)
    // the rise moves 1.2 rad in 0.8 s (0.025 rad a frame) and the fades are 0.15 s: an idle flash would jump ~1 rad
    expect(worst).toBeLessThan(0.1)
    expect(tilt(a)).toBeLessThan(0.05)
  })
  it('a clip played without hold (a direct button) still returns to the loop by itself', () => {
    const a = CharacterActor.fromModel(model(), route(), new THREE.Vector3())
    tick(a, 0.5); void a.play('feed-kneel'); tick(a, 1.5)
    expect(a.holding).toBe(false)
    expect(tilt(a)).toBeLessThan(0.05)
  })
})
