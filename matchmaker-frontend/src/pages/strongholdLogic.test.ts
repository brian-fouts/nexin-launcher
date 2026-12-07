import { describe, expect, it } from 'vitest'
import { BUILDINGS, LEVELS, STAGES } from './strongholdLogic'

describe('stronghold', () => {
  it('lists the castle and all twelve Tower Defense towers, unique ids', () => {
    expect(BUILDINGS.filter((b) => b.kind === 'castle')).toHaveLength(1)
    const towers = BUILDINGS.filter((b) => b.kind === 'tower')
    expect(towers).toHaveLength(12)
    for (const t of towers) { expect(t.type).toBeTruthy(); expect(t.color).toMatch(/^#[0-9a-f]{6}$/) }
    expect(new Set(BUILDINGS.map((b) => b.id)).size).toBe(BUILDINGS.length)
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
