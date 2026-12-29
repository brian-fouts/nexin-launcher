// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { UpdatesPanel } from './Updates'
import {
  credited, feedbackUpdates, formatDate, LAUNCHER, MAX_ITEMS, MAX_WORDS, mergeFeedback, UPDATES, updatesFor,
  type FeedbackUpdate,
} from './updatesData'

/** Every game the launcher lists (2026-12-12). A new game must get an entry here and in UPDATES. */
const GAMES = [
  'Bling My Grunt', 'Bounty Hunters', 'Capture the Flag', 'Castle Squabble', 'Checkers', 'Chonk Sticks', 'Een',
  'Ice Shenanigans', 'Of Fire and Fang', 'Polar Pickup', 'Shroom World', 'Skimmer Skirmish', "Texas Hold'em", 'Tower Defense',
]

let served: unknown = []
let fetches = 0

beforeEach(() => {
  served = []
  fetches = 0
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (!url.endsWith('/api/v2/updates')) return new Response('{}', { status: 404 })
    fetches++
    if (served instanceof Error) throw served
    return new Response(JSON.stringify(served), { status: typeof served === 'number' ? served : 200 })
  }))
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('update data (for humans: a few words per bullet)', () => {
  it('has an entry for the launcher and every game', () => {
    for (const g of [LAUNCHER, ...GAMES]) expect(UPDATES[g], g).toBeDefined()
  })

  it('ships the play-area clean-up for every game that had messages over it (owner 2026-12-13)', () => {
    const games = ['Bling My Grunt', 'Bounty Hunters', 'Capture the Flag', 'Skimmer Skirmish', 'Castle Squabble', 'Chonk Sticks',
      'Ice Shenanigans', 'Polar Pickup', 'Shroom World', 'Tower Defense', "Texas Hold'em"]
    for (const g of games) {
      const item = g === "Texas Hold'em" ? 'Messages moved off the table' : 'Messages moved off the play area'
      expect(UPDATES[g].next, g).not.toContain(item)
      expect(UPDATES[g].new.find((e) => e.date === '2026-12-13')?.items, g).toContain(item)
    }
  })

  it('ships rejoin for the launcher (matchmaker-spec §15, 2026-12-15)', () => {
    for (const item of ['Rejoin your game after a disconnect', 'Reload keeps your seat']) {
      expect(UPDATES[LAUNCHER].next).not.toContain(item)
      expect(UPDATES[LAUNCHER].new.find((e) => e.date === '2026-12-15')?.items).toContain(item)
    }
  })

  it('ships the Sounds page for the launcher (matchmaker-spec §16, 2026-12-19)', () => {
    expect(UPDATES[LAUNCHER].next).not.toContain('Sounds page to hear and review')
    expect(UPDATES[LAUNCHER].new.find((e) => e.date === '2026-12-19')?.items).toContain('Sounds page to hear and review')
    expect(UPDATES[LAUNCHER].next).not.toContain('Sounds page: a menu per game')
    expect(UPDATES[LAUNCHER].new.find((e) => e.date === '2026-12-19')?.items).toContain('Sounds page: a menu per game')
  })

  it('ships Een for the launcher and the game (een-design plan v1 step 7, 2026-12-19)', () => {
    expect(UPDATES[LAUNCHER].next).not.toContain('New game: Een')
    expect(UPDATES[LAUNCHER].new.find((e) => e.date === '2026-12-19')?.items).toContain('New game: Een')
    const all = (g: string) => [...UPDATES[g].next, ...UPDATES[g].new.flatMap((e) => e.items)] // planned or shipped
    expect(all('Een')).toContain('Results say once that nobody won')
    expect(all('Een')).toContain('Reloading brings you back to your seat')
    expect(all(LAUNCHER)).toContain('One click back into your game')
    expect(all(LAUNCHER)).toContain('Arcade games start with browser storage blocked')
    expect(UPDATES.Een.new.find((e) => e.date === '2026-12-25')?.items).toContain('Een! called out in Dutch')
    expect(UPDATES.Een.new.find((e) => e.date === '2026-12-19')?.items).toEqual(['Colour-matching cards, 2-4 players', 'Stack draw-twos, shout Een!'])
  })

  it('lists the known issues Een shipped with in its What\'s next (owner 2026-12-20)', () => {
    expect(UPDATES.Een.next.filter((b) => b.startsWith('Known issue:'))).toEqual([
      'Known issue: played card slides under others',
      'Known issue: phone hint text cut off',
      'Known issue: deal starts face-up on deck',
    ])
  })

  it('keeps the Of Fire and Fang step 7 lines in the 2026-12-18 entry (lost in the 7-word merge)', () => {
    const items = UPDATES['Of Fire and Fang'].new.find((e) => e.date === '2026-12-18')?.items
    expect(items).toContain('Fog: last seen, towers, bells, reports')
    expect(items).toContain('Build: rotate, repeat; walk-in nests')
  })

  it('ships the town plans with the next step in the status box, and orders that beat the bots (Fang step 28, item 11)', () => {
    const u = UPDATES['Of Fire and Fang']
    expect(u.new.find((e) => e.date === '2026-12-26')?.items).toEqual(expect.arrayContaining(['Vote for town plans; next step shown', "Your orders beat bots'; phones: buttons, clock"]))
    expect(u.next.join()).not.toMatch(/targets/)
    expect(u.next.join()).not.toMatch(/Town plans/)
  })

  it('tells in an entry of its own that vampire bots come every night, and that is no known issue any more (Fang VB4)', () => {
    const u = UPDATES['Of Fire and Fang']
    expect(u.new.find((e) => e.date === '2026-12-28')).toEqual({ date: '2026-12-28', items: ['Vampire bots come every night', 'Vampire bots no longer starve near home',
      'Vampire bots get home before sunrise'] })
    expect(u.next).toEqual(['An easier first match for new players', 'Your hero wears a crimson cloak', 'Dogs that track down missing villagers',
      'Trained refugees arrive; can you trust them?'])
    expect(u.next.join()).not.toMatch(/ease off/)
  })

  it('has one entry for 2026-12-27, with the torch shadows (Fang light and shadow)', () => {
    const u = UPDATES['Of Fire and Fang'], days = u.new.filter((e) => e.date === '2026-12-27')
    expect(days).toEqual([{ date: '2026-12-27', items: ['Torch shadows hide, burnt nests expose vampires', 'Unseen deaths stay secret; dawn names shadows',
      'Village targets: say how many you want', 'Bots finish walls, even round your buildings', 'Build menu fits phones; crowded villages smoother'] }])
    expect(u.next.join()).not.toMatch(/shadows|walls/)
  })

  it('ships the Nexin Nebula steering option, and keeps what the shortened lines said (2026-12-25)', () => {
    const u = UPDATES['Nexin Nebula'], items = u.new.find((e) => e.date === '2026-12-25')?.items
    expect(u.next.join()).not.toMatch(/Options|ships/)
    expect(items).toContain('Five ships with own guns; gold upgrades')
    expect(items).toContain('Bots never fly your ship; matches wait') // 'Matches wait until you are ready' and the new rule in one
    expect(items).toContain('Options: choose how your ship steers')
    expect(items).toContain('Fairer three-team matches; losers earn extra gold')
    expect(u.new).toContainEqual({ date: '2026-12-26', items: ['Your first key press always counts'] })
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
    render(<UpdatesPanel name="Nexin" />)
    const next = screen.getByRole('region', { name: "What's next" })
    const news = screen.getByRole('region', { name: "What's new" })
    expect(next.compareDocumentPosition(news) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    const data = updatesFor('Nexin') // expected from the data: a new date never breaks this test
    expect(within(next).getByText(data.next[0])).toBeTruthy()
    const entries = within(news).getAllByTestId('update-entry')
    expect(entries).toHaveLength(data.new.length)
    const newest = [...data.new].sort((a, b) => b.date.localeCompare(a.date))
    entries.forEach((el, i) => {
      expect(el.textContent).toContain(formatDate(newest[i].date))
      expect(el.textContent).toContain(newest[i].items[0])
    })
  })

  it('says so when nothing is planned', () => {
    render(<UpdatesPanel name="Checkers" />)
    expect(screen.getByText('Nothing planned right now.')).toBeTruthy()
  })
})

const accepted = (target: string, headline: string, name = 'Ann'): FeedbackUpdate =>
  ({ target, headline, name, status: 'accepted', shipped_on: null })
const shipped = (target: string, headline: string, date: string, name = 'Ann'): FeedbackUpdate =>
  ({ target, headline, name, status: 'shipped', shipped_on: date })

describe('player suggestions (docs/matchmaker-spec.md §12)', () => {
  it('accepted goes after the static What\'s next, with the credit', () => {
    const u = mergeFeedback(updatesFor(LAUNCHER), LAUNCHER, [accepted(LAUNCHER, 'Dark mode')])
    expect(u.next).toEqual([...UPDATES[LAUNCHER].next, 'Dark mode (suggested by Ann)'])
  })

  it('shipped joins the existing entry of the same date', () => {
    const date = updatesFor(LAUNCHER).new[0].date
    const u = mergeFeedback(updatesFor(LAUNCHER), LAUNCHER, [shipped(LAUNCHER, 'Undo button', date)])
    expect(u.new).toHaveLength(updatesFor(LAUNCHER).new.length)
    expect(u.new[0].items).toEqual([...updatesFor(LAUNCHER).new[0].items, 'Undo button (suggested by Ann)'])
  })

  it('shipped on a new date makes a new entry, newest first', () => {
    const u = mergeFeedback(updatesFor('Checkers'), 'Checkers',
      [shipped('Checkers', 'Old idea', '2020-01-02'), shipped('Checkers', 'Flying kings', '2099-01-01')])
    expect(u.new[0]).toEqual({ date: '2099-01-01', items: ['Flying kings (suggested by Ann)'] })
    expect(u.new[u.new.length - 1]).toEqual({ date: '2020-01-02', items: ['Old idea (suggested by Ann)'] })
    const dates = u.new.map((e) => e.date)
    expect(dates).toEqual([...dates].sort().reverse())
  })

  it('other games are unaffected', () => {
    const items = [accepted('Checkers', 'Flying kings'), shipped(LAUNCHER, 'Dark mode', '2099-01-01')]
    expect(mergeFeedback(updatesFor('Tower Defense'), 'Tower Defense', items)).toEqual(updatesFor('Tower Defense'))
    expect(mergeFeedback(updatesFor('Checkers'), 'Checkers', items).next).toEqual(['Flying kings (suggested by Ann)'])
  })

  it('the credit does not count toward the 7 words', () => {
    const b = credited({ headline: 'one two three four five six seven', name: 'Somebody With Long Name' })
    expect(b.replace(/ \(suggested by .*\)$/, '').split(/\s+/).length).toBeLessThanOrEqual(MAX_WORDS)
  })

  it('live check 98b7ec50: a headline shipped several times is listed once; shipped never stays in What\'s next', () => {
    const items = [shipped('Checkers', 'Map back to its normal size', '2099-01-01'), shipped('Checkers', 'Map back to its normal size', '2099-01-01', 'Bo'),
      accepted('Checkers', 'Map back to its normal size'), accepted('Checkers', 'Dark mode'), accepted('Checkers', 'dark mode ', 'Bo')]
    const u = mergeFeedback({ next: ['Map back to its normal size'], new: [] }, 'Checkers', items)
    expect(u.next).toEqual(['Dark mode (suggested by Ann)'])
    expect(u.new).toEqual([{ date: '2099-01-01', items: ['Map back to its normal size (suggested by Ann)'] }])
  })

  it('no static What\'s next line is also under What\'s new, for any game', () => {
    for (const [game, u] of Object.entries(UPDATES)) {
      const shipped = new Set(u.new.flatMap((e) => e.items.map((s) => s.toLowerCase())))
      for (const n of u.next) expect(shipped.has(n.toLowerCase()), `${game}: "${n}"`).toBe(false)
    }
    expect(UPDATES[LAUNCHER].next.join(' ')).not.toContain('Of Fire and Fang') // it shipped (12-17)
    expect(UPDATES['Chonk Sticks'].next.slice(0, 1)).toEqual(['Meaty catch, snack and shop sounds']) // owner 2026-12-20; step 10 sounds planned (hook feedback e35ee13e queued after)
    expect(UPDATES['Chonk Sticks'].new.flatMap((e) => e.items)).toContain('Announcer voice says HEADSHOT') // shipped 12-25
  })

  it('drops malformed items', () => {
    expect(feedbackUpdates({ not: 'a list' })).toEqual([])
    expect(feedbackUpdates([null, 3, { target: 'Nexin' }, { ...accepted('Nexin', ' '), headline: ' ' },
      { ...shipped('Nexin', 'x', 'tomorrow') }, { ...accepted('Nexin', 'x'), status: 'pending' },
      accepted('Nexin', 'Kept')])).toEqual([accepted('Nexin', 'Kept')])
  })
})

describe('UpdatesPanel with player suggestions', () => {
  it('shows static lists at once, then merges the fetched suggestions; fetched once', async () => {
    served = [accepted('Checkers', 'Flying kings'), shipped('Checkers', 'Undo button', '2099-01-01', 'Bo')]
    render(<UpdatesPanel name="Checkers" />)
    expect(screen.getByText('Nothing planned right now.')).toBeTruthy()
    const next = screen.getByRole('region', { name: "What's next" })
    expect(await within(next).findByText('Flying kings (suggested by Ann)')).toBeTruthy()
    const news = screen.getByRole('region', { name: "What's new" })
    const first = within(news).getAllByTestId('update-entry')[0]
    expect(first.textContent).toContain('Jan 1, 2099')
    expect(first.textContent).toContain('Undo button (suggested by Bo)')
    expect(fetches).toBe(1)
  })

  it.each([['network error', new Error('offline')], ['server error', 500], ['garbage', 'nope']])(
    'keeps the static lists on %s', async (_label, what) => {
      served = what
      render(<UpdatesPanel name="Castle Squabble" />)
      await waitFor(() => expect(fetches).toBe(1))
      expect(screen.getByText('Harpies get a scary shriek')).toBeTruthy()
      expect(screen.queryByText(/suggested by/)).toBeNull()
    })

  it('renders hostile names and headlines as text', async () => {
    const HOSTILE = '<img src=x onerror=alert(1)>'
    served = [accepted('Checkers', HOSTILE, HOSTILE + '\u202e')]
    const { container } = render(<UpdatesPanel name="Checkers" />)
    expect(await screen.findByText(`${HOSTILE} (suggested by ${HOSTILE}\u202e)`)).toBeTruthy()
    expect(container.querySelector('img')).toBeNull()
  })
})
