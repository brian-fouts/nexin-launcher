import { describe, expect, it } from 'vitest'
import { buildPine } from './terrainPines'

const top = (g: { computeBoundingBox(): void; boundingBox: { max: { y: number } } | null }) => { g.computeBoundingBox(); return g.boundingBox!.max.y }

describe('snowy pine', () => {
  it('hides the trunk tip inside the crown (no bare trunk above the needles)', () => {
    for (const seed of [1, 2, 3]) {
      const p = buildPine(seed, 8)
      expect(top(p.trunk)).toBeLessThan(top(p.needles))
      expect(top(p.trunk)).toBeLessThan(8 * 0.9)
    }
  })
})
