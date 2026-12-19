// Castle Squabble's levels side by side in the Menagerie (docs/art/castle-levels.md "Where it is reviewed").
import { describe, expect, it } from 'vitest'
import { ALL } from './menagerieLogic'
import { SIDE_LEVELS, hasLevels, sideOffset } from './menagerieLevels'
import roles from './gameRoles.json'

describe('Menagerie: Castle Squabble units at L1/L4/L7/L10', () => {
  const squabble = [...new Set((roles as { roles: { games: string[]; creature: string }[] }).roles
    .filter((u) => u.games.includes('Castle Squabble')).map((u) => u.creature))]

  it('shows L1, L4, L7 and L10', () => expect([...SIDE_LEVELS]).toEqual([1, 4, 7, 10]))

  it('every Castle Squabble unit has its levels, approved, so none is flagged for review (owner 2026-12-13)', () => {
    expect(squabble.length).toBe(10)
    for (const id of squabble) {
      const c = ALL.find((x) => x.id === id)!
      expect(c, id).toBeTruthy()
      expect(hasLevels(c), id).toBe(true)
      // levels approved; the archer waits only for her new arrow (Shroom World step 8, 2026-12-14)
      if (id === 'archer') expect(c.review?.[0] ?? '', id).toMatch(/^new arrow/)
      else expect(c.review, id).toBeUndefined()
    }
  })

  it('creatures of other games have none', () => {
    expect(ALL.filter((c) => !squabble.includes(c.id)).some(hasLevels)).toBe(false)
  })

  it('the row walks in file behind the first, a gap apart', () => {
    const [x, z] = sideOffset(2, 0, 1.5) // heading +z: behind is -z
    expect(x).toBeCloseTo(0); expect(z).toBeCloseTo(-3)
  })
})

describe('Menagerie levels at the game size', () => {
  it('L10 is drawn bigger (the game rule), walkers at 1/scale, fliers 1/sqrt(scale) >= 0.8', async () => {
    const { levelLook } = await import('./menagerieLevels')
    expect(levelLook('warrok', 1)).toEqual({ scale: 1, rate: 1 })
    expect(levelLook('warrok', 10).scale).toBeCloseTo(1.63)
    expect(levelLook('warrok', 10).rate).toBeCloseTo(1 / 1.63)
    expect(levelLook('troll', 10).scale).toBeCloseTo(1.4)
    expect(levelLook('harpy', 10, true).rate).toBeCloseTo(Math.max(0.8, 1 / Math.sqrt(1.63)))
  })
})
