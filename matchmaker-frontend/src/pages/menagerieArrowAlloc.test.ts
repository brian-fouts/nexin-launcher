// Tech A3 (docs/tech/menagerie-lie-sleep-arrows.md): the archer's prop update allocates nothing per frame at steady
// state (arrow on the string, arrows in the ground). three's maths classes are wrapped to count constructor calls
// made by our modules (three's own internals use the unwrapped ones).
import { describe, expect, it, vi } from 'vitest'

const made = vi.hoisted(() => ({ n: 0, counting: false }))
vi.mock('three', async (importOriginal) => {
  const T = await importOriginal<typeof import('three')>()
  const counted = <C extends new (...a: any[]) => object>(Base: C) => class extends Base {
    constructor(...a: any[]) { super(...a); if (made.counting) made.n++ }
  }
  return { ...T, Vector3: counted(T.Vector3), Quaternion: counted(T.Quaternion), Matrix4: counted(T.Matrix4), Euler: counted(T.Euler) }
})

describe('archer arrows: no allocation per frame (tech A3)', () => {
  it('constructs no vector, quaternion, matrix or euler in PropRig.update while drawing, holding or with arrows stuck', async () => {
    const { ARROW_TIMING } = await import('./menagerieProps')
    const { archerRig, playShot } = await import('./archerRig.testkit')
    const r = archerRig(2.4)
    playShot(r, 1, 4, 1.5) // a volley: four arrows in the ground
    // the same press again (they stay): count inside update only, on the string and after landing
    const update = r.rig.update.bind(r.rig)
    let frames = 0, steadyMade = 0, allMade = 0
    r.rig.update = (dt, clip, dead) => {
      const steady = !clip || (clip.time > ARROW_TIMING.appear + 0.05 && clip.time < ARROW_TIMING.release - 0.05)
      made.counting = true; made.n = 0
      update(dt, clip, dead)
      made.counting = false
      allMade += made.n
      if (steady) { steadyMade += made.n; frames++ }
    }
    playShot(r, 1, 1, 1)
    expect(frames).toBeGreaterThan(60)
    expect(steadyMade).toBe(0)
    expect(allMade).toBeGreaterThan(0) // the counter works: the release makes the arrow's own velocity
    // the camera's glide to the arrows and back: nothing either
    const THREE = await import('three')
    const { ShotFrame } = await import('./menagerieShotFrame')
    const frame = new ShotFrame(), cam = new THREE.PerspectiveCamera(), target = new THREE.Vector3(), spot = new THREE.Vector3(5, 0, 5)
    frame.step(1 / 60, 0, null, cam, target)
    made.counting = true; made.n = 0
    let far = 0
    for (let i = 0; i < 600; i++) { frame.step(1 / 60, i < 1 ? 0 : 1, spot, cam, target); far = Math.max(far, target.x) }
    made.counting = false
    expect(made.n).toBe(0)
    expect(far).toBeGreaterThan(4) // it did glide to the arrows (and back)
  })

  it('the archer pose layer (aim, follow-through, fade) constructs nothing per frame either', async () => {
    const { archerRig, playShot } = await import('./archerRig.testkit')
    const r = archerRig(1.1)
    const apply = r.layer.apply.bind(r.layer)
    let frames = 0
    r.layer.apply = (dt, clip, facing) => { made.counting = true; made.n = 0; apply(dt, clip, facing); made.counting = false; frames++; expect(made.n).toBe(0) }
    playShot(r, 1, 2, 1) // two volley arrows: aim, follow-through, the hand back over the next draw, the fade to idle
    expect(frames).toBeGreaterThan(200)
  })
})
