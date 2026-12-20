// @vitest-environment jsdom
// @ts-ignore: a Node builtin (vitest runs in Node)
import { readFileSync } from 'node:fs'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { OpenSession } from './api'
import GamesPage from './GamesPage'
import { OPEN_BACKOFF_MS, OPEN_POLL_MS, openCard, openNextPollMs } from './logic'

const HOSTILE = '<img src=x onerror=alert(1)>'
const uuid = (i: number) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`

function lobbyRow(i: number, over: Partial<OpenSession> = {}): OpenSession {
  return { kind: 'lobby', lobby_id: uuid(i), state: 'open', settings: {}, players: { count: 1, max: 2 }, host: `Host ${i}`,
    game_id: '7', game_name: 'Checkers', slug: 'checkers', ...over } as OpenSession
}
function liveRow(i: number): OpenSession {
  return { kind: 'live', session_id: uuid(i), state: 'in_progress', settings: {}, players: { count: 3, max: 8 },
    roster: [{ name: 'Bo', host: true }, { name: 'Al', host: false }], watchers: { count: 0, max: 0 },
    watchers_allowed: false, actions: { resume: false, join: true, watch: false, full: false },
    game_id: '9', game_name: 'Bounty Hunters', slug: 'bounty-hunters' }
}

let open: () => { status: number; body: unknown; headers?: Record<string, string> }
let openCalls = 0
let pending: ((r: Response) => void)[] = []
let hold = false

beforeEach(() => {
  vi.useFakeTimers()
  openCalls = 0
  pending = []
  hold = false
  open = () => ({ status: 200, body: { sessions: [] } })
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const path = url.replace(/^.*\/api\/v2/, '')
    if (path === '/sessions/open') {
      openCalls++
      const r = open()
      const res = new Response(JSON.stringify(r.body), { status: r.status, headers: r.headers })
      if (hold) return new Promise<Response>((done) => pending.push(() => done(res)))
      return res
    }
    if (path === '/games') return new Response(JSON.stringify([{ game_id: '7', slug: 'checkers', name: 'Checkers',
      mode: 'creatable', players: { min: 2, max: 2 }, watchers: { max: 2 }, active_sessions: 0, active_users: 0 }]), { status: 200 })
    if (path === '/identity/me') return new Response(JSON.stringify({ identity_id: 'a', name: 'A', kind: 'alias' }), { status: 200 })
    if (path === '/me/sessions') return new Response(JSON.stringify({ sessions: [{ game_id: '7', game_name: 'Checkers',
      session_id: uuid(99), state: 'in_progress', you_are_in: true }] }), { status: 200 })
    return new Response('{}', { status: 404 })
  }))
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  setHidden(false)
})

function setHidden(hidden: boolean) {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (hidden ? 'hidden' : 'visible') })
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden })
  document.dispatchEvent(new Event('visibilitychange'))
}

function Where() {
  return <span data-testid="where">{useLocation().pathname}</span>
}

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}><MemoryRouter initialEntries={['/']}>
      <Routes><Route path="*" element={<><GamesPage /><Where /></>} /></Routes>
    </MemoryRouter></QueryClientProvider>,
  )
}
const tick = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms))

describe('logic: the strip cards and the poll cadence (tech L4e)', () => {
  it('a lobby card: its id, host and free seats; a live card: the roster host', () => {
    expect(openCard(lobbyRow(1))).toEqual({ id: uuid(1), host: 'Host 1', seatsLeft: 1 })
    expect(openCard(liveRow(2))).toEqual({ id: uuid(2), host: 'Bo', seatsLeft: 5 })
  })
  it('polls every 5 s, 30 s after a 429 (or a longer Retry-After)', () => {
    expect(openNextPollMs(false)).toBe(OPEN_POLL_MS)
    expect(OPEN_POLL_MS).toBeGreaterThanOrEqual(5000)
    expect(openNextPollMs(true)).toBe(OPEN_BACKOFF_MS)
    expect(OPEN_BACKOFF_MS).toBe(30000)
    expect(openNextPollMs(true, 45000)).toBe(45000)
  })
})

describe('"Join a game" strip on the games page (feedback 2fc052ee)', () => {
  it('renders above "Your games" and the games list; hidden when nothing is open', async () => {
    open = () => ({ status: 200, body: { sessions: [lobbyRow(1), liveRow(2)] } })
    const { container } = renderPage()
    await tick()
    await tick() // "Your games" mounts once the identity is known, then loads its own rows
    await tick()
    const strip = screen.getByTestId('open-strip')
    expect(container.querySelector('section[aria-label="Your games"]')).not.toBeNull()
    // the class chain tools/layout-check/games-page.mjs lays out in a real browser (no sideways scroll, page fills)
    const page = container.querySelector('.v2-page.v2-games-page')!
    expect(strip.parentElement).toBe(page)
    expect(strip.classList.contains('v2-open')).toBe(true)
    expect(strip.querySelectorAll(':scope > ul.v2-open-strip > li.v2-card.v2-open-card > span.v2-open-pic')).toHaveLength(2)
    expect(strip.querySelectorAll(':scope > ul.v2-open-strip > li > .v2-open-body > a.v2-open-join')).toHaveLength(2)
    expect(page.querySelector(':scope > ul.v2-list.v2-games-grid')).not.toBeNull()
    expect(page.querySelector(':scope > .v2-row button.v2-small')?.textContent).toBe('Forget me')
    const yours = container.querySelector('section[aria-label="Your games"]')!
    const list = container.querySelector('ul[aria-label="Games"]')!
    expect(strip.compareDocumentPosition(yours) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(strip.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    const cards = screen.getAllByTestId('open-session')
    expect(cards.map((c) => c.textContent)).toEqual([
      "CheckersHost 1's game1 seat leftJoin", "Bounty HuntersBo's game5 seats leftJoin"])
    cleanup()
    open = () => ({ status: 200, body: { sessions: [] } })
    renderPage()
    await tick()
    expect(screen.queryByTestId('open-strip')).toBeNull()
  })

  it('each card shows the game picture at 96 px; Join goes to /join/<id>', async () => {
    open = () => ({ status: 200, body: { sessions: [lobbyRow(1)] } })
    renderPage()
    await tick()
    const img = screen.getByTestId('open-session').querySelector('img')!
    expect([img.getAttribute('width'), img.getAttribute('height')]).toEqual(['96', '96'])
    expect(img.getAttribute('alt')).toBe('Checkers pieces on a 3x3 board')
    await act(async () => { screen.getByRole('button', { name: 'Join' }).click() })
    expect(screen.getByTestId('where').textContent).toBe(`/join/${uuid(1)}`)
  })

  it('20 sessions stay in one sideways row (CSS: no wrap, scrolls)', async () => {
    open = () => ({ status: 200, body: { sessions: Array.from({ length: 20 }, (_, i) => lobbyRow(i + 1)) } })
    renderPage()
    await tick()
    expect(screen.getAllByTestId('open-session')).toHaveLength(20)
    expect(screen.getByTestId('open-strip').querySelector('ul')!.className).toBe('v2-open-strip')
    // @ts-ignore: Node global
    const css: string = readFileSync(`${process.cwd()}/src/index.css`, 'utf8')
    const rule = css.match(/\.v2-open-strip \{([^}]*)\}/)![1]
    expect(rule).toMatch(/display: flex; flex-wrap: nowrap;/)
    expect(rule).toMatch(/overflow-x: auto;/)
    expect(css).toMatch(/\.v2-open-pic \{ flex: 0 0 auto; display: block; width: 96px; height: 96px;/)
    // a card never outgrows the strip (phones): Join shows without scrolling (tools/layout-check checks it in Chrome)
    expect(css).toMatch(/\.v2-open-strip > \.v2-open-card \{ flex: 0 0 min\(340px, 100%\); min-width: 0;/)
    expect(css).toMatch(/\.v2-open-body > span \{ min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; \}/)
  })

  it('host and game names render as text, never HTML (S8)', async () => {
    open = () => ({ status: 200, body: { sessions: [lobbyRow(1, { host: HOSTILE, game_name: HOSTILE } as Partial<OpenSession>)] } })
    renderPage()
    await tick()
    const card = screen.getByTestId('open-session')
    expect(card.textContent).toContain(HOSTILE)
    expect(card.querySelectorAll('img')).toHaveLength(0) // no listing picture for an unknown name, no injected tag
  })

  it('a row whose id is no uuid gets no card', async () => {
    open = () => ({ status: 200, body: { sessions: [lobbyRow(1, { lobby_id: '../../x' } as Partial<OpenSession>), lobbyRow(2)] } })
    renderPage()
    await tick()
    expect(screen.getAllByTestId('open-session')).toHaveLength(1)
  })

  it('polls every 5 s, never two requests in flight, paused while hidden', async () => {
    renderPage()
    await tick()
    expect(openCalls).toBe(1)
    await tick(OPEN_POLL_MS)
    expect(openCalls).toBe(2)
    setHidden(true)
    await tick(OPEN_POLL_MS * 6)
    expect(openCalls).toBe(2)
    setHidden(false)
    await tick()
    expect(openCalls).toBe(3)
    hold = true // a slow answer: no second request while it is out
    await tick(OPEN_POLL_MS)
    expect(openCalls).toBe(4)
    setHidden(true); setHidden(false) // a visibility flip must not start a parallel poll
    await tick(OPEN_POLL_MS * 3)
    expect(openCalls).toBe(4)
    await act(async () => { pending.forEach((p) => p(new Response())); await vi.advanceTimersByTimeAsync(0) })
    await tick(OPEN_POLL_MS)
    expect(openCalls).toBe(5)
  })

  it('backs off to 30 s after a 429', async () => {
    open = () => ({ status: 429, body: { detail: 'slow down' } })
    renderPage()
    await tick()
    expect(openCalls).toBe(1)
    await tick(OPEN_POLL_MS * 5)
    expect(openCalls).toBe(1)
    await tick(OPEN_BACKOFF_MS - OPEN_POLL_MS * 5)
    expect(openCalls).toBe(2)
  })
})
