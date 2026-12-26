// @vitest-environment jsdom
// "Your games" on the landing page (docs/matchmaker-spec.md §15 step 4, docs/tech/rejoin.md P3, R5).
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import GamesPage, { MY_GAMES_MS } from './GamesPage'

const SID = '0b6f2a52-6d1e-4c43-9a51-3c2f1e0d9a7b'
const row = { game_id: 'g1', game_name: 'Castle Squabble', session_id: SID, state: 'in_progress', you_are_in: true }
let me: unknown
let mine: unknown[]
let ticketReply: { status: number; body: unknown }
const calls: { path: string; method: string; body?: unknown }[] = []
const assign = vi.fn()
const mineGets = () => calls.filter((c) => c.path === '/me/sessions').length
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms))

beforeEach(() => {
  calls.length = 0
  assign.mockReset()
  me = { identity_id: 'a', name: 'A', kind: 'alias' }
  mine = [row]
  ticketReply = { status: 200, body: { url: `https://arcade.loki-console.com/castle?ticket=t&session_id=${SID}` } }
  Object.defineProperty(window, 'location', { value: { ...window.location, assign }, writable: true })
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const path = url.replace(/^.*\/api\/v2/, '')
    calls.push({ path, method: init?.method ?? 'GET', body: init?.body ? JSON.parse(String(init.body)) : undefined })
    const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })
    if (path === '/identity/me') return me ? json(200, me) : new Response(null, { status: 204 })
    if (path === '/games') return json(200, [])
    if (path === '/me/sessions') return me ? json(200, { sessions: mine }) : json(401, { detail: 'Pick a name first.' })
    if (path.endsWith('/tickets')) return json(ticketReply.status, ticketReply.body)
    return json(404, {})
  }))
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  setHidden(false)
})

function setHidden(hidden: boolean) {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (hidden ? 'hidden' : 'visible') })
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden })
  document.dispatchEvent(new Event('visibilitychange'))
}

function renderPage(myGamesMs?: number) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return { qc, ...render(<QueryClientProvider client={qc}><MemoryRouter><GamesPage myGamesMs={myGamesMs} /></MemoryRouter></QueryClientProvider>) }
}

describe('Your games', () => {
  it("lists your matches with You're in this game + Rejoin", async () => {
    renderPage()
    const r = await screen.findByTestId('my-game')
    expect(r.textContent).toContain('Castle Squabble')
    expect(r.textContent).toContain("You're in this game")
    expect(r.textContent).toContain('In progress')
    expect(screen.getByRole('heading', { name: 'Your games' })).toBeTruthy()
  })

  it('a match you have open (connected) keeps the chip and shows Playing, no Rejoin', async () => {
    mine = [{ ...row, connected: true }]
    renderPage()
    const r = await screen.findByTestId('my-game')
    expect(r.textContent).toContain("You're in this game")
    expect(screen.getByTestId('playing').textContent).toBe('Playing')
    expect(screen.queryByRole('button', { name: 'Rejoin' })).toBeNull()
  })

  it('Rejoin asks for your own seat (intent rejoin) and goes to the allowlisted game URL', async () => {
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Rejoin' }))
    await waitFor(() => expect(assign).toHaveBeenCalledWith(`https://arcade.loki-console.com/castle?ticket=t&session_id=${SID}`))
    expect(calls.find((c) => c.path.endsWith('/tickets'))?.body).toEqual({ role: 'player', intent: 'rejoin' })
  })

  it('a ticket URL off our game origins is never followed (R5)', async () => {
    ticketReply = { status: 200, body: { url: 'https://evil.com/?ticket=t' } }
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Rejoin' }))
    await waitFor(() => expect(mineGets()).toBeGreaterThanOrEqual(2))
    expect(assign).not.toHaveBeenCalled()
  })

  it('an ended match refreshes the list instead of joining anything', async () => {
    ticketReply = { status: 404, body: { error: 'This game has ended.' } }
    renderPage()
    const btn = await screen.findByRole('button', { name: 'Rejoin' })
    mine = []
    fireEvent.click(btn)
    await waitFor(() => expect(screen.queryByTestId('my-game')).toBeNull())
    expect(assign).not.toHaveBeenCalled()
  })

  it('nothing when you hold no seat, and no request at all without a name', async () => {
    mine = []
    renderPage()
    await waitFor(() => expect(mineGets()).toBe(1))
    expect(screen.queryByRole('heading', { name: 'Your games' })).toBeNull()
    cleanup()
    calls.length = 0
    me = null
    renderPage()
    await screen.findByRole('form', { name: 'Pick a name' })
    await pause(50)
    expect(mineGets()).toBe(0)
  })

  it('polls every 10 s by default, paused while the tab is hidden, again when shown (P3)', async () => {
    expect(MY_GAMES_MS).toBe(10000)
    const { qc } = renderPage()
    await screen.findByTestId('my-game')
    const q = qc.getQueryCache().find({ queryKey: ['v2', 'me', 'sessions'] })!
    const every = () => (q.options as unknown as { refetchInterval: (x: typeof q) => unknown }).refetchInterval(q)
    expect(every()).toBe(10000)
    qc.setQueryData(['v2', 'me', 'sessions'], [{ ...row, connected: true }])
    expect(every()).toBe(1500)  // just come here, and it says Playing: asked again sooner
    const games = qc.getQueryCache().find({ queryKey: ['v2', 'games'] })!
    expect((games.options as { refetchIntervalInBackground?: unknown }).refetchIntervalInBackground).toBe(false)
  })

  it('coming back from your match: Rejoin shows as soon as the server knows, then 10 s again; staying in it costs 8 requests', async () => {
    vi.useFakeTimers()
    try {
      const tick = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
      mine = [{ ...row, connected: true }]
      renderPage()
      await tick(10)
      await tick(10)
      expect(screen.getByTestId('playing')).toBeTruthy()
      await tick(3000)
      mine = [{ ...row, connected: false }]
      await tick(1600)
      expect(screen.getByRole('button', { name: 'Rejoin' })).toBeTruthy()
      let n = mineGets()
      await tick(9000)
      expect(mineGets()).toBe(n) // nothing to wait for: the usual 10 s
      mine = [{ ...row, connected: true }] // playing in another tab
      setHidden(true)
      await tick(60_000)
      n = mineGets()
      setHidden(false)
      await tick(13_000)
      expect(mineGets() - n).toBeLessThanOrEqual(10)
      n = mineGets()
      await tick(60_000)
      expect(mineGets() - n).toBeLessThanOrEqual(7) // and no steady rise
    } finally {
      vi.useRealTimers()
    }
  })

  it('refreshes while visible and stops while hidden', async () => {
    renderPage(40)
    await screen.findByTestId('my-game')
    await waitFor(() => expect(mineGets()).toBeGreaterThanOrEqual(3))
    setHidden(true)
    await pause(60)
    const paused = mineGets()
    await pause(200)
    expect(mineGets()).toBe(paused)
    setHidden(false)
    await waitFor(() => expect(mineGets()).toBeGreaterThan(paused))
  })
})
