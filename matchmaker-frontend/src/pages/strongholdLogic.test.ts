import { describe, expect, it } from 'vitest'
import { BUILDINGS, LEVELS, STAGES } from './strongholdLogic'

describe('stronghold', () => {
  it('lists the castle, all twelve Tower Defense towers and the arrow tower, unique ids', () => {
    expect(BUILDINGS.filter((b) => b.kind === 'castle')).toHaveLength(1)
    const towers = BUILDINGS.filter((b) => b.kind === 'tower')
    expect(towers).toHaveLength(13)
    for (const t of towers) { expect(t.type).toBeTruthy(); expect(t.color).toMatch(/^#[0-9a-f]{6}$/) }
    expect(new Set(BUILDINGS.map((b) => b.id)).size).toBe(BUILDINGS.length)
  })
  it('the arrow tower is ready for Tower Defense but not in it (owner)', () => {
    expect(BUILDINGS.find((b) => b.id === 'arrow')!.usedIn).not.toContain('Tower Defense,')
    expect(BUILDINGS.find((b) => b.id === 'arrow')!.type).toBe('arrow')
  })
  it('the castle is used in Castle Squabble too (owner)', () => {
    expect(BUILDINGS.find((b) => b.id === 'castle')!.usedIn).toContain('Castle Squabble')
  })
  it('shows the levels where a tower changes shape', () => {
    expect(LEVELS).toContain(5)
    expect(LEVELS).toContain(10)
    expect(STAGES[0][0]).toBe(0)
  })
})
