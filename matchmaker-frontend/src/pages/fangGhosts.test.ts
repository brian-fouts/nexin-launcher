// Of Fire and Fang step 25 part B: the Stronghold's "Plan outlines" (a made-up set of pieces) and the three pictures. The
// outlines' own tests: arcade-frontend/src/games/fangGhosts.test.ts.
import { describe, expect, it } from 'vitest'
import { GHOST_KINDS, GHOST_TRIS, ghostOutlines } from './fangGhosts'
import { outlineYard } from './fangYard'
import { PLAN_PICTURES } from './fangPlanPictures'
import { FANG_BUILDINGS, artRef } from './strongholdLogic'

describe('the plan outlines entry', () => {
  it('shows every kind, wall and gate in wood and in stone, and some as the next piece on request', () => {
    const y = outlineYard()
    expect(new Set(y.map((p) => p.kind))).toEqual(new Set(GHOST_KINDS))
    for (const k of ['wall', 'gate']) expect(new Set(y.filter((p) => p.kind === k).map((p) => p.stone))).toEqual(new Set([false, true]))
    expect(y.some((p) => p.next)).toBe(false); expect(outlineYard(true).filter((p) => p.next)).toHaveLength(3)
    expect(ghostOutlines(y, () => 0).index!.count / 3).toBeLessThanOrEqual(y.length * GHOST_TRIS.piece)
  })
  it('is up for review in plain words, and feedback says what was showing', () => {
    const b = FANG_BUILDINGS.find((x) => x.yard === 'plan')!
    expect(b.review).toEqual(['How planned buildings are marked on the ground.', 'The three town plans.'])
    const ref = artRef({ b, level: 1, stage: 0, burning: false, firing: false, gameCam: false, fang: { tier: 'wood', state: 'built', next: true, time: 'night', gameCam: true }, fill: -1, pictures: true })
    expect(ref).toEqual({ page: 'stronghold', item: 'fang-plan', view: 'next=on pictures=on light=night cam=game' })
  })
  it('has the three pictures', () => {
    expect(PLAN_PICTURES.map((p) => p.name)).toEqual(['Stone Ring', 'Firelight', 'Watchposts'])
    for (const p of PLAN_PICTURES) expect(p.url).toMatch(/\.webp$/)
  })
})
