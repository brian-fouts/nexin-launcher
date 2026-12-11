import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { CharacterActor } from './menagerieCharacter'
import { airborneClips } from './airborne'

// Owner 2026-12-11, the Harpy: when its Talon rake (or Hit) ended, the body popped straight upright for a frame with the
// wings spread and blended back to its hover over ~250 ms. A LoopOnce action that isn't clamped switches itself off on
// its last frame, so its fade-out did nothing and the loop fading back in shared its weight with the rest pose.
// Here: a rig whose rest pose is upright (as every Mixamo bind pose), and clips that never are.
const X = new THREE.Vector3(1, 0, 0)
const rotX = (name: string, a: number, d: number) => {
  const q = new THREE.Quaternion().setFromAxisAngle(X, a).toArray()
  return new THREE.QuaternionKeyframeTrack(`${name}.quaternion`, [0, d], [...q, ...q])
}
function model() {
  const g = new THREE.Group(); g.name = 'model' // named: an unnamed root reads as the centaur's rig (isCentaurRig)
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.8, 0.3).translate(0, 0.9, 0)); body.name = 'body'; g.add(body)
  const hips = new THREE.Bone(); hips.name = 'mixamorigHips'; hips.position.set(0, 1, 0)
  const spine = new THREE.Bone(); spine.name = 'mixamorigSpine2_2'; spine.position.set(0, 0.3, 0); hips.add(spine)
  const leg = new THREE.Bone(); leg.name = 'mixamorigLeftUpLeg_1'; leg.position.set(0.1, -0.05, 0); hips.add(leg)
  g.add(hips)
  return g
}
/** The hips' up axis (world y component) every frame while `button` plays and the loop takes over again. */
function run(actor: CharacterActor, button: string, seconds: number) {
  const scene = new THREE.Scene(); scene.add(actor.object)
  let hips: THREE.Object3D | undefined
  actor.object.traverse((o) => { if (o.name === 'mixamorigHips') hips = o })
  for (let i = 0; i < 60; i++) actor.update(1 / 60) // settle into the loop
  void actor.play(button)
  const ups: number[] = [], q = new THREE.Quaternion()
  for (let i = 0; i < seconds * 60; i++) {
    actor.update(1 / 60)
    actor.object.updateMatrixWorld(true)
    ups.push(new THREE.Vector3(0, 1, 0).applyQuaternion(hips!.getWorldQuaternion(q)).y)
  }
  return ups
}

describe('a Menagerie one-shot never passes through the rest pose when it ends', () => {
  it('the Harpy: Talon rake and Hit hand back to the hover with no upright frame', () => {
    const prone = 1.3 // the glide lies the body nearly flat; the hover (airborne.ts) is more upright
    const fly = new THREE.AnimationClip('fly', 2, [new THREE.VectorKeyframeTrack('mixamorigHips.position', [0, 2], [0, 1, 0, 0, 1, 0]),
      rotX('mixamorigHips', prone, 2), rotX('mixamorigSpine2_2', 0, 2), rotX('mixamorigLeftUpLeg_1', 0, 2)])
    const ground = (n: string, d: number) => new THREE.AnimationClip(n, d, [rotX('mixamorigHips', 0, d)])
    const clips = [fly, ground('attack', 3), ground('hit', 1), ground('die', 2)]
    // the most upright the hips ever are in the rebuilt hover, attack and hit themselves (the attack rears in its wind-up)
    const hipsUp = (c: THREE.AnimationClip) => {
      const t = c.tracks.find((x) => x.name === 'mixamorigHips.quaternion')!, q = new THREE.Quaternion()
      return Math.max(...Array.from({ length: t.times.length }, (_, i) => new THREE.Vector3(0, 1, 0).applyQuaternion(q.fromArray(t.values, i * 4)).y))
    }
    const own = Math.max(...airborneClips(clips).filter((c) => ['idle', 'attack', 'hit'].includes(c.name)).map(hipsUp))
    expect(own).toBeLessThan(0.9) // never the upright rest pose (1)
    for (const [button, len] of [['attack', 1.2], ['hit', 0.6]] as const) {
      const actor = CharacterActor.fromModel(model(), clips, new THREE.Vector3(), undefined, {}, { flies: true })
      const ups = run(actor, button, len + 1)
      expect(Math.max(...ups), `${button}: hips up (clips at most ${own.toFixed(2)}, rest 1)`).toBeLessThan(own + 0.02)
    }
  })
  it('the Harpy hovers (its rebuilt idle) on Stand still and flies (its glide, now flapping) when moving', () => {
    const fly = new THREE.AnimationClip('fly', 2, [new THREE.VectorKeyframeTrack('mixamorigHips.position', [0, 2], [0, 1, 0, 0, 1, 0]),
      rotX('mixamorigHips', 1.3, 2), rotX('mixamorigSpine2_2', 0, 2), rotX('mixamorigLeftUpLeg_1', 0, 2)])
    const actor = CharacterActor.fromModel(model(), [fly, new THREE.AnimationClip('die', 2, [])], new THREE.Vector3(), undefined, {}, { flies: true })
    const loop = () => (actor as unknown as { loop: THREE.AnimationAction | null }).loop?.getClip().name
    actor.move({ speed: 0 }); expect(loop()).toBe('idle')
    actor.move({ speed: 3, gait: 'fly' }); expect(loop()).toBe('fly')
    actor.stop(); expect(loop()).toBe('idle')
  })
  it('a ground creature: a one-shot hands back to idle with no rest-pose frame', () => {
    const crouch = 0.7, up = Math.cos(crouch)
    const idle = new THREE.AnimationClip('idle', 2, [rotX('mixamorigHips', crouch, 2)])
    const wave = new THREE.AnimationClip('wave', 1, [rotX('mixamorigHips', crouch, 1)])
    const actor = CharacterActor.fromModel(model(), [idle, wave], new THREE.Vector3())
    const ups = run(actor, 'wave', 2)
    expect(Math.max(...ups)).toBeLessThan(up + 0.05)
  })
})
