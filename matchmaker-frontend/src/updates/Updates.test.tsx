// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { UpdatesPanel } from './Updates'
import { formatDate, LAUNCHER, MAX_ITEMS, MAX_WORDS, UPDATES, updatesFor } from './updatesData'

/** Every game the launcher lists (2026-12-12). A new game must get an entry here and in UPDATES. */
const GAMES = [
  'Bling My Grunt', 'Bounty Hunters', 'Capture the Flag', 'Castle Squabble', 'Checkers', 'Chonk Sticks',
  'Ice Shenanigans', 'Polar Pickup', 'Shroom World', 'Skimmer Skirmish', "Texas Hold'em", 'Tower Defense',
]

afterEach(cleanup)

describe('update data (for humans: a few words per bullet)', () => {
  it('has an entry for the launcher and every game', () => {
    for (const g of [LAUNCHER, ...GAMES]) expect(UPDATES[g], g).toBeDefined()
  })

  it('keeps every bullet to a few words and every entry short', () => {
    for (const [game, u] of Object.entries(UPDATES)) {
      const bullets = [...u.next, ...u.new.flatMap((e) => e.items)]
      for (const b of bullets) {
        expect(b.trim().split(/\s+/).length, `${game}: "${b}"`).toBeLessThanOrEqual(MAX_WORDS)
        expect(b, `${game}: "${b}" is one line`).not.toMatch(/[\n.]$/)
      }
      for (const e of u.new) {
        expect(e.items.length, `${game} ${e.date}`).toBeGreaterThan(0)
        expect(e.items.length, `${game} ${e.date}`).toBeLessThanOrEqual(MAX_ITEMS)
      }
      expect(u.next.length, `${game} next`).toBeLessThanOrEqual(MAX_ITEMS)
    }
  })

  it('dates every update, newest first, one entry per date', () => {
    for (const [game, u] of Object.entries(UPDATES)) {
      const dates = u.new.map((e) => e.date)
      for (const d of dates) expect(d, game).toMatch(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/)
      expect(dates, game).toEqual([...dates].sort().reverse())
      expect(new Set(dates).size, game).toBe(dates.length)
    }
  })

  it('formats dates for people and handles unknown games', () => {
    expect(formatDate('2026-12-01')).toBe('Dec 1, 2026')
    expect(updatesFor('No Such Game')).toEqual({ next: [], new: [] })
  })
})

describe('UpdatesPanel', () => {
  it("shows What's next above What's new, newest update first", () => {
    render(<UpdatesPanel name="Castle Squabble" />)
    const next = screen.getByRole('region', { name: "What's next" })
    const news = screen.getByRole('region', { name: "What's new" })
    expect(next.compareDocumentPosition(news) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(within(next).getByText('Harpies get a scary shriek')).toBeTruthy()
    const entries = within(news).getAllByTestId('update-entry')
    expect(entries[0].textContent).toContain('Dec 12, 2026')
    expect(entries[entries.length - 1].textContent).toContain('Dec 7, 2026')
  })

  it('says so when nothing is planned', () => {
    render(<UpdatesPanel name="Checkers" />)
    expect(screen.getByText('Nothing planned right now.')).toBeTruthy()
  })
})
