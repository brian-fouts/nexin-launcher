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

// Live verify 2026-12-11: the Mummy's Rise starts lying on its back. Cross-faded from the standing idle, the mixer slerps
// the hips from upright to lying while it lerps them down, so the legs swing through the floor (RightToeBase 0.235 m
// under it) in a 0.15 s snap. No cross-fade avoids that (any mix of standing and lying drops the feet below the hips'
// arc), so the Rise cuts straight to its first frame (blendIn 0): it lies down, then rises.
describe('idle -> Rise (a clip that starts lying down)', () => {
  const lying = new THREE.Quaternion().setFromAxisAngle(X, -Math.PI / 2).toArray()
  function riser() {
    const g = new THREE.Group(); g.name = 'model'
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.8, 0.3).translate(0, 0.9, 0)); body.name = 'body'; g.add(body)
    const hips = new THREE.Bone(); hips.name = 'mixamorigHips'; hips.position.set(0, 1, 0)
    const foot = new THREE.Bone(); foot.name = 'mixamorigRightToeBase'; foot.position.set(0, -0.98, 0.1); hips.add(foot)
    g.add(hips)
    const clips = [
      new THREE.AnimationClip('idle', 2, [rotX('mixamorigHips', 0, 2), new THREE.VectorKeyframeTrack('mixamorigHips.position', [0, 2], [0, 1, 0, 0, 1, 0])]),
      new THREE.AnimationClip('walk', 1.2, [rotX('mixamorigHips', 0, 1.2)]),
      new THREE.AnimationClip('rise', 3, [
        new THREE.QuaternionKeyframeTrack('mixamorigHips.quaternion', [0, 0.3, 3], [...lying, ...lying, 0, 0, 0, 1]),
        new THREE.VectorKeyframeTrack('mixamorigHips.position', [0, 0.3, 3], [0, 0.12, -0.9, 0, 0.12, -0.9, 0, 1, 0]),
      ]),
    ]
    return { g, clips }
  }
  function lowestFoot(moves: Record<string, Move>) {
    const { g, clips } = riser()
    const actor = CharacterActor.fromModel(g, clips, new THREE.Vector3(), undefined, moves)
    const scene = new THREE.Scene(); scene.add(actor.object)
    const foot = actor.object.getObjectByName('mixamorigRightToeBase')!
    actor.move({ speed: 0, heading: 0 })
    for (let i = 0; i < 30; i++) actor.update(1 / 60)
    void actor.play('rise')
    let low = Infinity
    const p = new THREE.Vector3()
    for (let i = 0; i < 30; i++) { actor.update(1 / 60); actor.object.updateMatrixWorld(true); low = Math.min(low, foot.getWorldPosition(p).y) }
    return low
  }
  it('the Mummy: no joint goes below the floor while idle turns into Rise', () => {
    const mummy = CHARACTERS.find((c) => c.id === 'mummy')!
    expect(mummy.moves?.rise).toMatchObject({ clip: 'rise', blendIn: 0 })
    expect(lowestFoot(mummy.moves!)).toBeGreaterThanOrEqual(-0.02)
  })
  it('the default 0.15 s cross-fade would push the foot through the floor (why the Rise cuts)', () => {
    expect(lowestFoot({})).toBeLessThan(-0.05)
  })
})

// Step 4 review round 2 (feedback 2026-12-19, the Vampire: Drag body -> Feed): Drop body ends crouched, the idle starts
// fading in, the graph stands him (rest: cancel + stop) and kneels him a frame later. three's fadeOut starts at full
// weight, so the idle (at 6 % of its fade-in) popped to full weight: his hips jumped 25 cm in one frame.
describe('a clip still fading in fades out from where it is (no pop to full weight)', () => {
  const hipsY = (name: string, d: number, from: number, to: number) =>
    new THREE.AnimationClip(name, d, [new THREE.VectorKeyframeTrack('mixamorigHips.position', [0, d], [0, from, 0, 0, to, 0])])
  it('Drop body -> stand -> Kneel to feed: the hips move at most 6 cm a frame', () => {
    const actor = CharacterActor.fromModel(model(), [
      new THREE.AnimationClip('idle', 2, [new THREE.VectorKeyframeTrack('mixamorigHips.position', [0, 2], [0, 1.04, 0, 0, 1.04, 0])]),
      hipsY('hide-release', 0.367, 0.89, 0.51), hipsY('feed-kneel', 0.7, 0.85, 0.51),
    ], new THREE.Vector3())
    const scene = new THREE.Scene(); scene.add(actor.object)
    let hips!: THREE.Object3D
    actor.object.traverse((o) => { if (o.name === 'mixamorigHips') hips = o })
    for (let i = 0; i < 30; i++) actor.update(1 / 60)
    void actor.play('hide-release')
    const ys: number[] = []
    const frame = () => { actor.update(1 / 60); ys.push(hips.position.y) }
    for (let i = 0; i < 23; i++) frame() // the release runs out: the idle starts fading in
    actor.cancel(); actor.stop(); frame() // the graph's rest
    void actor.play('feed-kneel') // the kneel, a frame later
    for (let i = 0; i < 40; i++) frame()
    const steps = ys.slice(1).map((y, i) => Math.abs(y - ys[i]))
    expect(Math.max(...steps)).toBeLessThanOrEqual(0.06)
    expect(ys[ys.length - 1]).toBeLessThan(0.6) // and he kneels
  })
})
describe('weightNow: the weight at the mixer time now, fresh after a fade begun this frame', () => {
  const hipsY = (name: string, d: number, from: number, to: number) =>
    new THREE.AnimationClip(name, d, [new THREE.VectorKeyframeTrack('mixamorigHips.position', [0, d], [0, from, 0, 0, to, 0])])
  it('Kneel to feed runs out and the drink starts in the same frame (the live order): the hips move at most 6 cm a frame', () => {
    const actor = CharacterActor.fromModel(model(), [
      new THREE.AnimationClip('idle', 2, [new THREE.VectorKeyframeTrack('mixamorigHips.position', [0, 2], [0, 1.04, 0, 0, 1.04, 0])]),
      hipsY('feed-kneel', 0.7, 0.85, 0.51), hipsY('feed', 1, 0.5, 0.5),
    ], new THREE.Vector3())
    const scene = new THREE.Scene(); scene.add(actor.object)
    let hips!: THREE.Object3D
    actor.object.traverse((o) => { if (o.name === 'mixamorigHips') hips = o })
    for (let i = 0; i < 30; i++) actor.update(1 / 60)
    let ended = false
    actor.on('actionEnd', () => { ended = true })
    void actor.play('feed-kneel')
    const ys: number[] = []
    for (let i = 0; i < 80 && !ended; i++) { actor.update(1 / 60); ys.push(hips.position.y) }
    expect(ended).toBe(true) // it ran out in that update: the idle was just told to fade in
    void actor.play('feed', true) // the graph's next state, before the mixer runs again
    for (let i = 0; i < 30; i++) { actor.update(1 / 60); ys.push(hips.position.y) }
    const steps = ys.slice(1).map((y, i) => Math.abs(y - ys[i]))
    expect(Math.max(...steps.slice(10))).toBeLessThanOrEqual(0.06)
  })
})

// Feedback 2026-12-19 13bef1b6, art-director: "a pose flash about 0.07 s into a second swing": the Axe chop pressed again
// just after it ended restarted the clip that was still fading out, so its weight dropped to 0 while the idle had barely
// begun to fade in, and the bind pose filled the rest (the axe down at his side for two frames).
describe('the same one-shot again straight after it ends (two chops in a row)', () => {
  const at = (name: string, d: number, a: number, b = a) => new THREE.AnimationClip(name, d,
    [new THREE.QuaternionKeyframeTrack('mixamorigHips.quaternion', [0, d], [a, b].flatMap((x) => new THREE.Quaternion().setFromAxisAngle(X, x).toArray()))])
  const HELD = Math.PI / 2 // the idle and the chop's ends hold the hips 90 deg off the rest pose
  function chops(gap: number, times: number) {
    const actor = CharacterActor.fromModel(model(), [at('idle', 2, HELD), at('attack', 0.5, HELD)], new THREE.Vector3())
    const scene = new THREE.Scene(); scene.add(actor.object)
    let hips!: THREE.Object3D
    actor.object.traverse((o) => { if (o.name === 'mixamorigHips') hips = o })
    let low = Infinity
    const frame = () => { actor.update(1 / 60); low = Math.min(low, THREE.MathUtils.radToDeg(2 * Math.acos(Math.min(1, Math.abs(hips.quaternion.w))))) }
    for (let i = 0; i < 30; i++) actor.update(1 / 60)
    for (let k = 0; k < times; k++) { void actor.play('attack'); for (let i = 0; i < 30 + gap; i++) frame() }
    for (let i = 0; i < 40; i++) frame()
    return { low, name: actor.nowPlaying()?.name }
  }
  it('the rest pose never shows, whatever the gap between the presses', () => {
    for (const gap of [-20, -5, 0, 1, 2, 4, 6, 9, 12]) expect(chops(gap, 3).low, `gap ${gap} frames`).toBeGreaterThan(89)
  })
  it('walking off straight after a chop never shows the rest pose either', () => {
    for (const gap of [0, 1, 3, 6, 10, 14]) {
      const actor = CharacterActor.fromModel(model(), [at('idle', 2, HELD), at('walk', 1, HELD), at('attack', 0.5, HELD)], new THREE.Vector3())
      new THREE.Scene().add(actor.object)
      let hips!: THREE.Object3D, low = Infinity
      actor.object.traverse((o) => { if (o.name === 'mixamorigHips') hips = o })
      const run = (n: number) => { for (let i = 0; i < n; i++) { actor.update(1 / 60); low = Math.min(low, THREE.MathUtils.radToDeg(2 * Math.acos(Math.min(1, Math.abs(hips.quaternion.w))))) } }
      run(30); low = Infinity; void actor.play('attack'); run(31 + gap); actor.move({ speed: 1, heading: 0 }); run(30)
      expect(low, `gap ${gap} frames`).toBeGreaterThan(89)
    }
  })
  it('ends back in the idle', () => { expect(chops(2, 3).name).toBe('idle') })
})
