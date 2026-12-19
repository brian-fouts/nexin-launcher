// @vitest-environment jsdom
// Review notes on the art pages are for the owner, a human (2026-12-19): short plain bullets of small things that
// changed ("dress no longer clips through ground when filling bucket"), never feedback hashes or step codes.
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('./terrainScene', () => ({ TerrainScene: class { setTime() {} show() {} setRipples() {} dispose() {} } }))
import Terrain from './Terrain'
import { ReviewNote, reviewTip } from './ReviewNote'
import { ALL } from './menagerieLogic'
import { PIECES } from './terrainLogic'
import { FRAMES } from './terrainFrames'
import { BUILDINGS } from './strongholdLogic'
import { EFFECTS } from './effectsLogic'
import { SOUNDS } from './soundsLogic'

const NOTES: [string, string[] | undefined][] = [...ALL, ...PIECES, ...FRAMES, ...BUILDINGS, ...EFFECTS, ...SOUNDS].map((x) => [x.id, x.review])

describe('review notes are plain bullets for a human', () => {
  it('every flagged item has a list of short bullets', () => {
    const flagged = NOTES.filter(([, r]) => r)
    expect(flagged.length).toBeGreaterThan(0)
    for (const [id, r] of flagged) {
      expect(Array.isArray(r), id).toBe(true)
      expect(r!.length, id).toBeGreaterThan(0)
      for (const b of r!) {
        expect(b.trim(), id).toBe(b)
        expect(b.length, `${id}: ${b}`).toBeGreaterThan(0)
        expect(b.length, `${id}: ${b}`).toBeLessThanOrEqual(80)
      }
    }
  })
  it('no hashes, step codes or feedback ids in any bullet', () => {
    for (const [id, r] of NOTES) for (const b of r ?? []) {
      expect(b, id).not.toMatch(/\b[0-9a-f]{7,}\b/)
      expect(b, id).not.toMatch(/\bF\d/)
      expect(b.toLowerCase(), id).not.toContain('feedback ')
      expect(b.toLowerCase(), id).not.toMatch(/\b(step|round) \d/)
    }
  })
  it('the guard catches the old style', () => {
    const old = 'Of Fire and Fang villager (woman), feedback 17a6efea + 7d922f12 (F4)'
    expect(old).toMatch(/\b[0-9a-f]{7,}\b/)
    expect(old).toMatch(/\bF\d/)
  })
})

describe('the review note renders as a bulleted list', () => {
  afterEach(cleanup)
  it('one <li> per bullet in a ul.mng-review; nothing without a review', () => {
    const { container } = render(<ReviewNote review={['dress no longer clips', 'legs keep their shape']} />)
    const ul = container.querySelector('ul.mng-review')!
    expect([...ul.querySelectorAll('li')].map((li) => li.textContent)).toEqual(['dress no longer clips', 'legs keep their shape'])
    cleanup()
    expect(render(<ReviewNote />).container.innerHTML).toBe('')
    expect(render(<ReviewNote review={[]} />).container.innerHTML).toBe('')
  })
  it('the title tooltip joins the bullets with a dot', () => {
    expect(reviewTip(['a', 'b'])).toBe('For review: a · b')
    expect(reviewTip(['a'], 'Review: ')).toBe('Review: a')
    expect(reviewTip(undefined)).toBeUndefined()
  })
  it('Terrain: a flagged piece shows its bullets in the side list, never in the view', () => {
    const piece = PIECES.find((p) => p.review)!
    window.history.replaceState(null, '', '/terrain?pick=' + piece.id)
    const { container } = render(<Terrain />)
    const pick = screen.getAllByRole('button').find((b) => b.textContent?.startsWith(piece.name))!
    const items = [...pick.querySelectorAll('ul.mng-review li')].map((li) => li.textContent)
    expect(items).toEqual(piece.review)
    expect(pick.closest('.mng-list')).not.toBeNull()
    expect(container.querySelector('.mng-view ul.mng-review')).toBeNull()
  })
})
