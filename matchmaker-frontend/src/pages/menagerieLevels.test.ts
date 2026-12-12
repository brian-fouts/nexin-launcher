// Castle Squabble's levels side by side in the Menagerie (docs/art/castle-levels.md "Where it is reviewed").
import { describe, expect, it } from 'vitest'
import { ALL } from './menagerieLogic'
import { SIDE_LEVELS, hasLevels, sideOffset } from './menagerieLevels'
import roles from './gameRoles.json'

describe('Menagerie: Castle Squabble units at L1/L4/L7/L10', () => {
  const squabble = [...new Set((roles as { roles: { games: string[]; creature: string }[] }).roles
    .filter((u) => u.games.includes('Castle Squabble')).map((u) => u.creature))]

  it('shows L1, L4, L7 and L10', () => expect([...SIDE_LEVELS]).toEqual([1, 4, 7, 10]))

  it('every Castle Squabble unit has its levels, and is flagged for review', () => {
    expect(squabble.length).toBe(10)
    for (const id of squabble) {
      const c = ALL.find((x) => x.id === id)!
      expect(c, id).toBeTruthy()
      expect(hasLevels(c), id).toBe(true)
      expect(c.review, id).toContain('Castle Squabble levels')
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
