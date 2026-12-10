import { describe, expect, it } from 'vitest'
import { MAX_RIPPLES, RIPPLE_SLIDERS, rideScale, rippleBound, rippleDetail, rippleHeight, withSliders, type Ripple } from './iceRipples'

const r: Ripple = { x: 10, z: 10, amp: 0.4, freq: 0.5, reach: 6 }
describe('rippled ice (owner: the ground itself is shaped, not animated; amplitude and intensity sliders)', () => {
  it('no ripples, flat ice', () => expect(rippleHeight([], 3, 4)).toBe(0))
  it('a crest on the epicenter, at full amplitude', () => expect(rippleHeight([r], 20, 20)).toBeCloseTo(0.4))
  it('is a fixed shape: the same height every time it is asked', () => {
    expect(rippleHeight([r], 25, 21)).toBe(rippleHeight([r], 25, 21))
  })
  it('stays within the amplitude and dies down with distance', () => {
    let near = 0, far = 0
    for (let d = 0; d < 6; d += 0.1) near = Math.max(near, Math.abs(rippleHeight([r], 20 + d, 20)))
    for (let d = 40; d < 46; d += 0.1) far = Math.max(far, Math.abs(rippleHeight([r], 20 + d, 20)))
    expect(near).toBeLessThanOrEqual(0.4)
    expect(far).toBeLessThan(near / 3)
    expect(rippleBound([r, { ...r, amp: -0.2 }])).toBeCloseTo(0.6)
  })
  it('rings round the epicenter: every direction the same', () => {
    expect(rippleHeight([r], 20 + 3, 20)).toBeCloseTo(rippleHeight([r], 20, 20 - 3))
    expect(rippleHeight([r], 20 + 3, 20)).toBeCloseTo(rippleHeight([r], 20 + 3 * Math.SQRT1_2, 20 + 3 * Math.SQRT1_2))
  })
  it('intensity packs the rings tighter: crests one tile / freq apart', () => {
    const flat = { ...r, reach: 1e9 } // no fade, to compare crest heights
    expect(rippleHeight([flat], 20 + 2 / 0.5, 20)).toBeCloseTo(0.4) // freq 0.5: next crest 2 tiles (4 m) out
    expect(rippleHeight([flat], 20 + 2 / 0.5 / 2, 20)).toBeCloseTo(-0.4) // a trough halfway
    const tight = { ...flat, freq: 1 }
    expect(rippleHeight([tight], 22, 20)).toBeCloseTo(0.4) // freq 1: a crest every tile
  })
  it('amplitude scales the height', () => {
    expect(rippleHeight([{ ...r, amp: 0.8 }], 23, 21)).toBeCloseTo(2 * rippleHeight([r], 23, 21))
  })
  it('sliders set amplitude and intensity on every source, keeping where they are', () => {
    const tuned = withSliders([r, { ...r, x: 3 }], 0.9, 1.5)
    expect(tuned.map((t) => [t.x, t.amp, t.freq])).toEqual([[10, 0.9, 1.5], [3, 0.9, 1.5]])
    expect(RIPPLE_SLIDERS.amp.min).toBe(0) // all the way down is flat ice
    expect(rippleHeight(withSliders([r], 0, 1), 23, 21)).toBeCloseTo(0)
  })
  it('enough mesh for the tightest rings (about 8 vertices a crest)', () => {
    expect(rippleDetail([r])).toBe(4)
    expect(rippleDetail([{ ...r, freq: RIPPLE_SLIDERS.freq.max }])).toBe(16)
    expect(rippleDetail([{ ...r, freq: 50 }])).toBe(24) // capped
  })
  it('uses at most MAX_RIPPLES sources, and riders grow on a crest', () => {
    const many = Array.from({ length: 6 }, () => r)
    expect(rippleHeight(many, 25, 21)).toBeCloseTo(rippleHeight(many.slice(0, MAX_RIPPLES), 25, 21))
    expect(rideScale(0.3)).toBeGreaterThan(1)
    expect(rideScale(-0.3)).toBeLessThan(1)
  })
})
