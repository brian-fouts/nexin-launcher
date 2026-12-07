import { describe, expect, it } from 'vitest'
import { MAX_RIPPLES, rideScale, rippleHeight, type Ripple } from './iceRipples'

const r: Ripple = { x: 10, z: 10, amp: 0.4, freq: 0.5, reach: 6 }
describe('ice ripples (owner: epicenter, amplitude, frequency; riders on top)', () => {
  it('no ripples, flat ice', () => expect(rippleHeight([], 3, 4, 1)).toBe(0))
  it('stays within the amplitude and fades with distance', () => {
    let near = 0, far = 0
    for (let t = 0; t < 2; t += 0.05) {
      near = Math.max(near, Math.abs(rippleHeight([r], 22, 20, t)))
      far = Math.max(far, Math.abs(rippleHeight([r], 60, 20, t)))
    }
    expect(near).toBeLessThanOrEqual(0.4)
    expect(near).toBeGreaterThan(0.1)
    expect(far).toBeLessThan(near / 3)
  })
  it('moves at its frequency (one period later, the same wave)', () => {
    expect(rippleHeight([r], 25, 21, 0.3)).toBeCloseTo(rippleHeight([r], 25, 21, 0.3 + 1 / r.freq), 6)
    expect(rippleHeight([r], 25, 21, 0.3)).not.toBeCloseTo(rippleHeight([r], 25, 21, 0.8), 3)
  })
  it('waves travel outward from the epicenter', () => {
    // a crest at distance d at time t is at d + speed * dt later (speed = length * freq)
    const at = (d: number, t: number) => rippleHeight([{ ...r, reach: 1e6 }], 20 + d, 20, t)
    expect(at(3, 0.2)).toBeCloseTo(at(3 + 3 * 0.5 * 0.4, 0.6), 4)
  })
  it('uses at most MAX_RIPPLES sources, and riders grow on a crest', () => {
    const many = Array.from({ length: 6 }, () => r)
    expect(rippleHeight(many, 25, 21, 0.3)).toBeCloseTo(rippleHeight(many.slice(0, MAX_RIPPLES), 25, 21, 0.3))
    expect(rideScale(0.3)).toBeGreaterThan(1)
    expect(rideScale(-0.3)).toBeLessThan(1)
  })
})
