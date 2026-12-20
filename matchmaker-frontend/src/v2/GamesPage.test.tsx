// @vitest-environment jsdom
// @ts-ignore: a Node builtin (vitest runs in Node)
import { readFileSync } from 'node:fs'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import GamesPage from './GamesPage'
import { GAMES_GRID, gamesGridColumns } from './logic'
import { gamePath } from './share'
import { SYNOPSIS } from './synopsis'

// A fixed picture map so the page tests don't depend on which pictures are committed yet.
vi.mock('./listingArt', async (importOriginal) => {
  const real = await importOriginal<typeof import('./listingArt')>()
  const pics: Record<string, { src: string; alt: string }> = {}
  for (let i = 1; i <= 6; i++) pics[`Game ${i}`] = { src: `/assets/game-${i}-abc.webp`, alt: `Picture ${i}` }
  return { own: real.own, listingPicture: (name: string) => (Object.prototype.hasOwnProperty.call(pics, name) ? pics[name] : undefined) }
})

const card = (id: string, name: string) => ({
  game_id: id, slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), name, mode: 'creatable', players: { min: 2, max: 2 }, watchers: { max: 10 },
  active_sessions: 1, active_users: 2, settings_schema: [],
})
const HOSTILE = '<img src=x onerror=alert(1)>'
let games: unknown[]
let gameFetches = 0
let me: unknown

beforeEach(() => {
  gameFetches = 0
  me = { identity_id: 'a', name: 'A', kind: 'alias' }
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const path = url.replace(/^.*\/api\/v2/, '')
    if (path === '/games') { gameFetches++; return new Response(JSON.stringify(games), { status: 200 }) }
    if (path === '/identity/me') return me ? new Response(JSON.stringify(me), { status: 200 }) : new Response(null, { status: 204 })
    return new Response('{}', { status: 404 })
  }))
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const r = render(
    <QueryClientProvider client={qc}><MemoryRouter><GamesPage /></MemoryRouter></QueryClientProvider>,
  )
  return { qc, ...r }
}

describe('GamesPage links', () => {
  it('links each game by its friendly name, never its id (UUIDs are for sessions)', async () => {
    games = [{ ...card('7f0c1e2a-0000-4000-8000-000000000001', 'Castle Squabble'), slug: 'castle-squabble' }]
    renderPage()
    const link = await screen.findByRole('link', { name: 'Castle Squabble' })
    expect(link.getAttribute('href')).toBe('/games/castle-squabble')
  })
})

describe('GamesPage picture opens the game page (ca0e3cbb, SW20)', () => {
  it('clicking the picture navigates to the game page', async () => {
    games = [{ ...card('g1', 'Game 1'), slug: 'game-one' }]
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/']}>
          <Routes>
            <Route path="/" element={<GamesPage />} />
            <Route path="/games/:slug" element={<p>game page</p>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )
    fireEvent.click(await screen.findByAltText('Picture 1'))
    expect(await screen.findByText('game page')).toBeTruthy()
  })

  it('picture href equals gamePath(slug) and each card has one tab stop', async () => {
    games = [{ ...card('g1', 'Game 1'), slug: 'game-one' }, { ...card('g2', 'Game 2'), slug: 'game-two' }]
    const { container } = renderPage()
    await screen.findByAltText('Picture 2')
    const cards = container.querySelectorAll('li.v2-card')
    ;[['Game 1', 'game-one'], ['Game 2', 'game-two']].forEach(([name, slug], i) => {
      const anchors = Array.from(cards[i].querySelectorAll('a'))
      expect(anchors.map((a) => a.getAttribute('href'))).toEqual([gamePath(slug), gamePath(slug)])
      const pic = cards[i].querySelector('a.v2-pic') as HTMLElement
      expect(pic.getAttribute('tabindex')).toBe('-1')
      expect(pic.getAttribute('aria-hidden')).toBe('true')
      const focusable = cards[i].querySelectorAll('a:not([tabindex="-1"]), button, input, [tabindex]:not([tabindex="-1"])')
      expect(focusable).toHaveLength(1)
      expect(focusable[0].textContent).toBe(name)
      expect(screen.getAllByRole('link', { name })).toHaveLength(1) // the picture is not a second link to screen readers
    })
  })
})

describe('GamesPage listing pictures', () => {
  it('shows the picture with its alt and size for a mapped game, none for an unmapped one', async () => {
    games = [card('g1', 'Game 1'), card('g2', 'Unmapped')]
    const { container } = renderPage()
    await screen.findByText('Unmapped')
    const img = screen.getByAltText('Picture 1') as HTMLImageElement
    expect(img.getAttribute('src')).toBe('/assets/game-1-abc.webp')
    expect(img.getAttribute('width')).toBe('128')
    expect(img.getAttribute('height')).toBe('128')
    expect(img.getAttribute('decoding')).toBe('async')
    const cards = container.querySelectorAll('li.v2-card')
    expect(cards[0].querySelector('.v2-pic img')).toBe(img)
    expect(cards[1].querySelector('.v2-pic')).toBeNull() // no slot, no placeholder
    expect(container.querySelectorAll('img')).toHaveLength(1)
  })

  it('renders a hostile game name as text with no picture', async () => {
    games = [card('g1', HOSTILE), card('g2', 'constructor'), card('g3', '__proto__')]
    const { container } = renderPage()
    expect(await screen.findByText(HOSTILE)).toBeTruthy()
    expect(screen.getByText('constructor')).toBeTruthy()
    expect(container.querySelectorAll('img')).toHaveLength(0)
    expect(container.querySelectorAll('.v2-pic')).toHaveLength(0)
  })

  it('loads the first 4 cards eagerly and the rest lazily', async () => {
    games = [1, 2, 3, 4, 5, 6].map((i) => card(`g${i}`, `Game ${i}`))
    renderPage()
    await screen.findByAltText('Picture 6')
    const loading = [1, 2, 3, 4, 5, 6].map((i) => screen.getByAltText(`Picture ${i}`).getAttribute('loading'))
    expect(loading).toEqual(['eager', 'eager', 'eager', 'eager', 'lazy', 'lazy'])
  })

  it('keeps the slot when the picture fails to load', async () => {
    games = [card('g1', 'Game 1')]
    const { container } = renderPage()
    fireEvent.error(await screen.findByAltText('Picture 1'))
    expect(container.querySelector('img')).toBeNull()
    expect(container.querySelector('li.v2-card .v2-pic')).not.toBeNull()
  })

  it('does not remount or reload the picture when the list re-polls', async () => {
    games = [card('g1', 'Game 1'), card('g2', 'Game 2')]
    const { qc } = renderPage()
    const before = await screen.findByAltText('Picture 1')
    const fetchesBefore = gameFetches
    games = [card('g1', 'Game 1'), { ...card('g2', 'Game 2'), active_users: 5 }]
    await qc.refetchQueries({ queryKey: ['v2', 'games'] })
    await waitFor(() => expect(screen.getByText(/5 playing/)).toBeTruthy())
    expect(gameFetches).toBeGreaterThan(fetchesBefore)
    const after = screen.getByAltText('Picture 1')
    expect(after).toBe(before)
    expect(after.getAttribute('src')).toBe('/assets/game-1-abc.webp')
  })
})

describe('GamesPage synopsis', () => {
  it('shows the how-to-play line under a mapped game\'s name, none for an unmapped one', async () => {
    games = [card('g1', 'Checkers'), card('g2', 'Unmapped')]
    const { container } = renderPage()
    await screen.findByText('Unmapped')
    const cards = container.querySelectorAll('li.v2-card')
    const p = cards[0].querySelector('.v2-card-body > p.v2-synopsis') as HTMLElement
    expect(p.textContent).toBe(SYNOPSIS.Checkers)
    expect(p.previousElementSibling?.textContent).toMatch(/playing/) // under the name + counts line
    expect(cards[1].querySelector('.v2-synopsis')).toBeNull()
  })

  it('renders a hostile game name as text with no synopsis', async () => {
    games = [card('g1', HOSTILE), card('g2', 'constructor'), card('g3', 'toString')]
    const { container } = renderPage()
    expect(await screen.findByText(HOSTILE)).toBeTruthy()
    expect(container.querySelectorAll('.v2-synopsis')).toHaveLength(0)
    expect(container.querySelectorAll('img')).toHaveLength(0)
  })

  it('keeps the same <p> across the 3 s poll', async () => {
    games = [card('g1', 'Checkers')]
    const { qc } = renderPage()
    const before = await screen.findByText(SYNOPSIS.Checkers)
    games = [{ ...card('g1', 'Checkers'), active_users: 7 }]
    await qc.refetchQueries({ queryKey: ['v2', 'games'] })
    await waitFor(() => expect(screen.getByText(/7 playing/)).toBeTruthy())
    expect(screen.getByText(SYNOPSIS.Checkers)).toBe(before)
  })
})

describe('GamesPage pitch card', () => {
  it('sits last, after every game, and opens the pitch form', async () => {
    games = [card('g1', 'Game 1'), card('g2', 'Game 2')]
    const { container } = renderPage()
    await screen.findByText('Game 2')
    const page = container.querySelector('.v2-page') as HTMLElement
    const last = page.lastElementChild as HTMLElement
    expect(last.getAttribute('aria-label')).toBe('Pitch a new game')
    fireEvent.click(screen.getByRole('button', { name: 'Pitch a new game' }))
    expect(await screen.findByLabelText('Game name')).toBeTruthy()
    expect(screen.getByLabelText('Idea')).toBeTruthy()
  })

  it('shows even when no games are running', async () => {
    games = []
    renderPage()
    await screen.findByText('No games are running right now.')
    expect(screen.getByRole('button', { name: 'Pitch a new game' })).toBeTruthy()
  })
})

describe('GamesPage pitch card without a name', () => {
  it('shows only the page\'s own name prompt', async () => {
    me = null
    games = [card('g1', 'Game 1')]
    renderPage()
    await screen.findByText('Game 1')
    fireEvent.click(screen.getByRole('button', { name: 'Pitch a new game' }))
    expect(await screen.findByText('Pick a name above first, so we can credit you.')).toBeTruthy()
    expect(screen.getAllByRole('form', { name: 'Pick a name' })).toHaveLength(1)
  })
})

describe('games grid: 3-5 columns on wide screens (feedback c1d71611, CTO L3)', () => {
  // @ts-ignore: Node global (vitest runs from matchmaker-frontend/; CSS imports are stubbed under jsdom)
  const css: string = readFileSync(`${process.cwd()}/src/index.css`, 'utf8')
  const media = (w: number) => css.match(new RegExp(`@media \\(min-width: ${w}px\\) \\{([\\s\\S]*?)\\n?\\}\\n`))?.[1] ?? ''

  it('the list is the grid; pure CSS rules carry the column count (no resize listener)', async () => {
    games = [card('1', 'Game 1'), card('2', 'Game 2'), card('3', 'Game 3')]
    const add = vi.spyOn(window, 'addEventListener')
    const { container } = renderPage()
    await waitFor(() => expect(container.querySelectorAll('ul[aria-label="Games"] li.v2-card')).toHaveLength(3))
    const ul = container.querySelector('ul[aria-label="Games"]') as HTMLElement
    expect(ul.classList.contains('v2-games-grid')).toBe(true)
    expect(container.querySelector('.v2-page')!.classList.contains('v2-games-page')).toBe(true)
    expect(add.mock.calls.filter(([t]) => t === 'resize')).toHaveLength(0)
    add.mockRestore()
  })

  it('the stylesheet numbers are the ones gamesGridColumns mirrors', () => {
    const g = GAMES_GRID
    expect(css).toMatch(new RegExp(`\\.v2-page\\.v2-games-page \\{ max-width: ${g.pageMax}px; width: 100%; \\}`))
    expect(css).toMatch(/\.nexin-main \{[^}]*padding: 2\.5rem;/) // mainPad 40
    expect(css).toMatch(/@media \(max-width: 640px\) \{[\s\S]*?\.nexin-main \{ padding: 1rem; \}/) // mainPadPhone 16
    expect(css).toMatch(/\.v2-page \{ max-width: 860px; margin: 0 auto; padding: 1\.5rem;/) // 24 px padding
    expect(css).toMatch(/\.v2-games-grid \{ display: grid; grid-template-columns: minmax\(0, 1fr\);/)
    expect(media(g.twoAt)).toMatch(/\.v2-games-grid \{ grid-template-columns: repeat\(2, minmax\(0, 1fr\)\); \}/)
    expect(media(g.gridAt)).toContain(
      `grid-template-columns: repeat(auto-fill, minmax(max(${g.minCol}px, calc((100% - ${g.maxCols - 1} * 0.75rem) / ${g.maxCols} - 1px)), 1fr));`)
    expect(css).toMatch(/\.v2-list \{[^}]*gap: 0\.75rem;/) // 12 px gap
  })

  it('columns: 1 on a phone, 3 at 1100 and 1280, 5 at 1920 and 2560 (never more than 5, at least 3 from 1100)', () => {
    expect(gamesGridColumns(390)).toBe(1)
    expect(gamesGridColumns(1600)).toBe(4)
    expect(gamesGridColumns(1100)).toBe(3)
    expect(gamesGridColumns(1280)).toBe(3)
    expect(gamesGridColumns(1920)).toBe(5)
    expect(gamesGridColumns(2560)).toBe(5)
    for (let w = 1100; w <= 4000; w += 10) {
      const n = gamesGridColumns(w)
      expect(n).toBeGreaterThanOrEqual(3)
      expect(n).toBeLessThanOrEqual(5)
    }
  })

  it('the picture box stays at its 128 px spec (96 px on phones), never stretched by the wider grid', () => {
    expect(css).toMatch(/\.v2-pic \{ flex: 0 0 auto; display: block; width: 128px; height: 128px; aspect-ratio: 1;/)
    expect(css).toMatch(/@media \(max-width: 480px\) \{ \.v2-pic \{ width: 96px; height: 96px; \} \}/)
    expect(css).not.toMatch(/\.v2-games-grid[^{]*\.v2-pic/)
  })
})
