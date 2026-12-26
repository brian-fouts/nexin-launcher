import { describe, expect, it } from 'vitest'
import { BUILDINGS, FANG_BUILDINGS, GROUPS, LEVELS, STAGES } from './strongholdLogic'
import { FANG_BUILDS } from './fangBuildings'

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

describe('realistic building candidates (owner: the kit towers "dont match the art style")', () => {
  it('lists every downloaded building for review, each with its private-art file and its credit', () => {
    const models = BUILDINGS.filter((b) => b.kind === 'model')
    expect(models.length).toBeGreaterThanOrEqual(12)
    for (const b of models) {
      expect(b.model).toBe(b.id)
      expect(b.blurb).toMatch(/ by /) // whose work it is (CC-BY)
    }
  })
})


describe('Of Fire and Fang (art brief 5.3)', () => {
  it('shows every buildable kind, the wall run and the berry bush in its own group, each flagged for review', () => {
    expect(GROUPS.map(([k]) => k)).toContain('fang')
    const yards = FANG_BUILDINGS.map((b) => b.yard)
    for (const k of FANG_BUILDS) expect(yards).toContain(k)
    expect(FANG_BUILDINGS.find((b) => b.yard === 'forge')!.review).toEqual(['New building: the forge.'])
    expect(FANG_BUILDINGS.find((b) => b.yard === 'gate')!.review).toContain('A broken bar now looks clearly broken.')
    expect(FANG_BUILDINGS.find((b) => b.yard === 'run')!.review![0]).toBe('Walls now join up at corners and steps.')
    expect(yards).toContain('run'); expect(yards).toContain('bush')
    for (const b of FANG_BUILDINGS) { expect(b.review).toBeTruthy(); expect(BUILDINGS).toContain(b) }
  })
})
