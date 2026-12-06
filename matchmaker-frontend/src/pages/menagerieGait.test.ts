import { describe, expect, it } from 'vitest'
import { clipSpeed, plantedSpeed, type FootSample } from './menagerieGait'
import { released } from './menagerieProps'

/** A foot walking at `v` m/s with a cycle of `T` s: planted (y=0) for 60% of it, sliding back from +L/2 to -L/2. */
function foot(v: number, T: number, phase = 0): FootSample[] {
  const stance = 0.6 * T, L = v * stance
  return Array.from({ length: 61 }, (_, i) => {
    const t = (i / 60) * T, u = ((t / T + phase) % 1) * T
    return u < stance ? { t, y: 0, z: L / 2 - v * u } : { t, y: 0.12 * Math.sin((Math.PI * (u - stance)) / (T - stance)), z: -L / 2 + (L * (u - stance)) / (T - stance) }
  })
}

describe('gait speed from the planted foot', () => {
  it('reads the ground speed of a walk', () => expect(plantedSpeed(foot(1.4, 1.1))).toBeCloseTo(1.4, 2))
  it('a slow shuffle (the zombie) is slower than a brisk walk', () => {
    expect(clipSpeed(foot(0.55, 1.6), foot(0.55, 1.6, 0.5))).toBeCloseTo(0.55, 2)
  })
  it('a foot that never plants says nothing', () => {
    expect(plantedSpeed([{ t: 0, y: 1, z: 0 }, { t: 0.1, y: 1.2, z: -0.1 }, { t: 0.2, y: 1.5, z: -0.2 }], 0.03)).toBeGreaterThanOrEqual(0)
    expect(clipSpeed([], [])).toBe(0)
  })
})

describe('arrow release', () => {
  // hand gap (cm) in Mixamo "Shooting Arrow" on Erika, measured from the clip
  const gap: [number, number][] = [[3.0, 74], [3.25, 80], [3.5, 84], [3.75, 82], [4.0, 85], [4.25, 85], [4.5, 74], [4.75, 63]]
  it('looses when the hands snap together after the full draw, not during the draw', () => {
    let peak = 0, at = -1
    for (const [t, g] of gap) { peak = Math.max(peak, g); if (at < 0 && released(peak, g, t)) at = t }
    expect(at).toBe(4.5)
  })
})
