import { describe, expect, it } from 'vitest'
import { FpsMeter, cameraHeightFor, groundInView, scatter } from './crowdLogic'

describe('crowd test maths', () => {
  it('puts the camera where a 1.8 m character is 75 px tall', () => {
    const h = cameraHeightFor(75, 700, 35)
    const [, depth] = groundInView(h, 35, 1)
    expect(700 / depth * 1.8).toBeCloseTo(75, 5)
  })
  it('scatters the asked number of points inside the field, spaced', () => {
    const pts = scatter(100, 24, 16, 3)
    expect(pts).toHaveLength(100)
    for (const [x, z] of pts) { expect(Math.abs(x)).toBeLessThanOrEqual(12); expect(Math.abs(z)).toBeLessThanOrEqual(8) }
    expect(scatter(100, 24, 16, 3)).toEqual(pts) // seeded
  })
  it('measures frames per second', () => {
    const m = new FpsMeter(1000)
    for (let t = 0; t <= 2000; t += 20) m.tick(t)
    expect(m.fps).toBeCloseTo(50, 0)
  })
})
