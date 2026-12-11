import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { CharacterActor, type Move } from './menagerieCharacter'
import { CHARACTERS } from './menagerieLogic'

// Owner 2026-12-11, the Mummy: "the transition from walk to attack doesn't look that smooth". Its Injured Walk leans the
// hips ~25 deg away from the hand-keyed Grasp's first frame (the idle stance, held still for 0.1 s), and a one-shot cross-faded
// in over a fixed 0.15 s, so the torso snapped upright in 9 frames while the actor stopped dead. Move.blendIn stretches that
// cross-fade and eases the walk speed to 0 over it.
const X = new THREE.Vector3(1, 0, 0)
const rotX = (name: string, a: number, d: number) => {
  const q = new THREE.Quaternion().setFromAxisAngle(X, a).toArray()
  return new THREE.QuaternionKeyframeTrack(`${name}.quaternion`, [0, d], [...q, ...q])
}
function model() {
  const g = new THREE.Group(); g.name = 'model'
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.8, 0.3).translate(0, 0.9, 0)); body.name = 'body'; g.add(body)
  const hips = new THREE.Bone(); hips.name = 'mixamorigHips'; hips.position.set(0, 1, 0)
  const spine = new THREE.Bone(); spine.name = 'mixamorigSpine2_2'; spine.position.set(0, 0.3, 0); hips.add(spine)
  g.add(hips)
  return g
}
const LEAN = THREE.MathUtils.degToRad(25) // the mummy's walk vs its Grasp frame 0, measured on the GLB (hips)
const clips = () => [
  new THREE.AnimationClip('idle', 2, [rotX('mixamorigHips', 0, 2)]),
  new THREE.AnimationClip('walk', 1.2, [rotX('mixamorigHips', LEAN, 1.2)]),
  new THREE.AnimationClip('attack', 2, [rotX('mixamorigHips', 0, 2)]),
  new THREE.AnimationClip('hit', 1, [rotX('mixamorigHips', 0, 1)]),
]

/** Walk, then play `button`: per frame the hips' rotation step (deg) and the distance walked, for `seconds`. */
function walkThen(moves: Record<string, Move>, button: string, seconds = 0.6) {
  const actor = CharacterActor.fromModel(model(), clips(), new THREE.Vector3(), undefined, moves)
  const scene = new THREE.Scene(); scene.add(actor.object)
  let hips: THREE.Object3D | undefined
  actor.object.traverse((o) => { if (o.name === 'mixamorigHips') hips = o })
  actor.move({ speed: 1, heading: 0 })
  for (let i = 0; i < 60; i++) actor.update(1 / 60)
  void actor.play(button)
  const steps: number[] = [], walked: number[] = []
  let q = hips!.quaternion.clone(), z = actor.position.z
  for (let i = 0; i < seconds * 60; i++) {
    actor.update(1 / 60)
    steps.push(THREE.MathUtils.radToDeg(q.angleTo(hips!.quaternion)))
    walked.push(actor.position.z - z)
    q = hips!.quaternion.clone(); z = actor.position.z
  }
  return { steps, walked }
}

const MAX_STEP = 1.5 // deg per 60 fps frame (90 deg/s): the 0.15 s fade does ~2.8

describe('walk -> one-shot blend (Move.blendIn)', () => {
  const mummy = CHARACTERS.find((c) => c.id === 'mummy')!
  it('the Mummy: walk -> Grasp and walk -> Hit turn the hips smoothly (no snap upright)', () => {
    for (const button of ['attack', 'hit']) {
      const { steps } = walkThen(mummy.moves ?? {}, button)
      expect(Math.max(...steps), `${button}: max hips step`).toBeLessThan(MAX_STEP)
    }
  })
  it('the Mummy eases its walk to a stop over the blend instead of stopping dead', () => {
    const blend = mummy.moves!.attack.blendIn!
    expect(blend).toBeGreaterThanOrEqual(0.3)
    const { walked } = walkThen(mummy.moves!, 'attack')
    const n = Math.round(blend * 60)
    expect(walked[0]).toBeGreaterThan(0.8 / 60) // still nearly full speed on the first frame
    for (let i = 1; i < n; i++) expect(walked[i]).toBeLessThanOrEqual(walked[i - 1] + 1e-9) // slows every frame
    for (let i = 1; i < n; i++) expect(walked[i - 1] - walked[i]).toBeLessThan(0.1 / 60) // never a sudden stop
    expect(walked.slice(n + 1).every((d) => d === 0)).toBe(true) // stands for the grab
  })
  it('a creature with no blendIn keeps the 0.15 s cross-fade and stops on the spot (unchanged)', () => {
    const { steps, walked } = walkThen({}, 'attack')
    expect(Math.max(...steps)).toBeGreaterThan(MAX_STEP)
    expect(walked.every((d) => d === 0)).toBe(true)
  })
})
