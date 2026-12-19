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
    const { ARCHER_HEADING } = await import('./menagerieLogic')
    const { archerRig, playShot } = await import('./archerRig.testkit')
    const r = archerRig(ARCHER_HEADING)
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
  })
})
