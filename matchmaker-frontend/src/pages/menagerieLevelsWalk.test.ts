import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { CharacterActor } from './menagerieCharacter'
import { SIDE_LEVELS, levelLook } from './menagerieLevels'
import scene from './menagerieScene.ts?raw'
import crowd from './crowdScene.ts?raw'
import { frameDt } from './menagerieLogic'

// Verifier report 2026-12-12 (artist filming step 6): "the L10 actor in the levels row stands in its rest pose for
// up to 3 s". Cause (probed live, Centaur): the filming script's installed clock steps performance.now() back, the
// loop's dt went negative and ran every mixer backwards (mixer.time -0.4 s); each walk came back once its mixer passed
// 0 again, the L10's last (rate 1/scale). frameDt never goes negative; the row starts at once at every level.
const rotX = (a: number, d: number) => {
  const q0 = new THREE.Quaternion().toArray(), q1 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), a).toArray()
  return new THREE.QuaternionKeyframeTrack('mixamorigHips.quaternion', [0, d / 2, d], [...q0, ...q1, ...q0])
}
function model() {
  const g = new THREE.Group(); g.name = 'model'
  const hips = new THREE.Bone(); hips.name = 'mixamorigHips'; hips.position.set(0, 1, 0); g.add(hips)
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.8, 0.3).translate(0, 0.9, 0)); body.name = 'body'; g.add(body)
  return g
}
const clips = () => [new THREE.AnimationClip('idle', 2, [rotX(0.05, 2)]), new THREE.AnimationClip('walk', 1.1, [rotX(0.4, 1.1)])]

describe('the Menagerie levels row walks at once at every level (L10 included)', () => {
  it.each(SIDE_LEVELS.map((l) => [l]))('L%i: walk at full weight within 0.5 s, the hips moving from the first frames', (lvl) => {
    const a = CharacterActor.fromModel(model(), clips(), new THREE.Vector3())
    const look = levelLook('minotaur', lvl)
    a.object.scale.multiplyScalar(look.scale)
    a.rate = look.rate
    expect(a.rate).toBeGreaterThan(0.5)
    let hips: THREE.Object3D | undefined
    a.object.traverse((o) => { if (o.name === 'mixamorigHips') hips = o })
    const angles: number[] = []
    for (let i = 0; i < 30; i++) { // 0.5 s at 60 fps
      a.move({ speed: 1.3, heading: 0, gait: 'walk' })
      a.update(1 / 60)
      angles.push(2 * Math.acos(Math.min(1, Math.abs(hips!.quaternion.w))))
    }
    const walk = (a as unknown as { clips: Map<string, THREE.AnimationAction> }).clips.get('walk')!
    expect(walk.getEffectiveWeight()).toBe(1)
    expect(Math.max(...angles.slice(0, 12)), 'moving within 0.2 s').toBeGreaterThan(0.05)
  })
  it('the scene moves and updates every row actor every frame, from the first one (no per-level start)', () => {
    const body = scene.slice(scene.indexOf('private driveRow'), scene.indexOf('private rowShift'))
    expect(body).toMatch(/this\.row\.forEach\(\(r, i\) =>/)
    expect(body).toMatch(/r\.move\(\{ speed: this\.speed, heading: h, gait: this\.gaitName \}\)/)
    expect(body).toMatch(/r\.update\(dt\)/)
    expect(body).not.toMatch(/setTimeout|delay|i \* /)
  })
})

describe('frameDt: a clock that steps back never runs the mixers backwards', () => {
  it('clamps to 0..max', () => {
    expect(frameDt(1000, 984)).toBeCloseTo(0.016)
    expect(frameDt(1000, 5000)).toBe(0) // the filming clock installed: time went back 4 s
    expect(frameDt(5000, 1000)).toBe(0.1)
    expect(frameDt(5000, 1000, 0.05)).toBe(0.05)
  })
  it('a backwards step then walking: the L10 walk is at full weight as soon as an L1 one', () => {
    const at = (rate: number) => {
      const a = CharacterActor.fromModel(model(), clips(), new THREE.Vector3())
      a.rate = rate
      let now = 10000, last = 10000, n = 0
      const walk = (a as unknown as { clips: Map<string, THREE.AnimationAction> }).clips.get('walk')!
      for (let i = 0; i < 300 && walk.getEffectiveWeight() < 1; i++, n++) {
        now = i === 3 ? 6000 : now + 16 // the clock steps back 4 s on the 4th frame
        a.move({ speed: 1.3, heading: 0, gait: 'walk' })
        a.update(frameDt(now, last))
        last = now
      }
      return n
    }
    expect(at(levelLook('minotaur', 10).rate)).toBeLessThan(40) // frames to full weight (FADE 0.25 s at rate ~0.6)
    expect(at(levelLook('minotaur', 10).rate) - at(1)).toBeLessThan(15)
  })
  it('the Menagerie and Crowd loops use it', () => {
    expect(scene).toMatch(/const dt = frameDt\(now, this\.last\)/)
    expect(crowd).toMatch(/const dt = frameDt\(now, this\.last\)/)
  })
})
