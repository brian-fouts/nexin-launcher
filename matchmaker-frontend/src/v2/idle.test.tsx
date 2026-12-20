// @vitest-environment jsdom
// Games page polls stop after IDLE_MS without input (CTO review, CloudFront budget) and resume, fetching at once, on
// input or when the tab shows again.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, render } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import GamesPage, { MY_GAMES_MS, REFRESH_MS } from './GamesPage'
import { IDLE_INPUT_EVENTS, IDLE_MS } from './idle'
import { OPEN_POLL_MS } from './logic'

const uuid = (i: number) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`
const counts: Record<string, number> = {}
const n = (path: string) => counts[path] ?? 0
const snapshot = () => ({ games: n('/games'), open: n('/sessions/open'), mine: n('/me/sessions') })

beforeEach(() => {
  vi.useFakeTimers()
  for (const k of Object.keys(counts)) delete counts[k]
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const path = url.replace(/^.*\/api\/v2/, '').replace(/\?.*$/, '')
    counts[path] = n(path) + 1
    const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 })
    if (path === '/sessions/open') return json({ sessions: [] })
    if (path === '/games') return json([{ game_id: '7', slug: 'checkers', name: 'Checkers', mode: 'creatable',
      players: { min: 2, max: 2 }, watchers: { max: 2 }, active_sessions: 0, active_users: 0 }])
    if (path === '/identity/me') return json({ identity_id: 'a', name: 'A', kind: 'alias' })
    if (path === '/me/sessions') return json({ sessions: [{ game_id: '7', game_name: 'Checkers', session_id: uuid(1),
      state: 'in_progress', you_are_in: true }] })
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

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={qc}><MemoryRouter><GamesPage /></MemoryRouter></QueryClientProvider>)
}
const tick = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms))

/** Run to the idle point: polls are live until then. */
async function goIdle() {
  renderPage()
  await tick()
  await tick()
  await tick(IDLE_MS + 1000)
}

describe('games page polls stop when the user is idle', () => {
  it('idle is 10 minutes; inputs are pointer, key, touch and scroll', () => {
    expect(IDLE_MS).toBe(600_000)
    expect([...IDLE_INPUT_EVENTS]).toEqual(['pointerdown', 'pointermove', 'keydown', 'touchstart', 'wheel', 'scroll'])
  })

  it('polls while active, then none of the three for another 10 minutes of no input', async () => {
    renderPage()
    await tick()
    await tick()
    const start = snapshot()
    await tick(60_000)
    const minute = snapshot()
    expect(minute.games - start.games).toBeGreaterThanOrEqual(60_000 / REFRESH_MS - 2)
    expect(minute.open - start.open).toBeGreaterThanOrEqual(60_000 / OPEN_POLL_MS - 2)
    expect(minute.mine - start.mine).toBeGreaterThanOrEqual(60_000 / MY_GAMES_MS - 1)
    await tick(IDLE_MS) // now idle (no input since mount)
    const idleAt = snapshot()
    await tick(IDLE_MS)
    expect(snapshot()).toEqual(idleAt)
  })

  it.each(IDLE_INPUT_EVENTS)('%s resumes all three at once, then they poll again', async (type) => {
    await goIdle()
    const before = snapshot()
    await tick(60_000)
    expect(snapshot()).toEqual(before)
    await act(async () => { window.dispatchEvent(new Event(type)) })
    await tick()
    const resumed = snapshot()
    expect(resumed.games).toBeGreaterThan(before.games)
    expect(resumed.open).toBeGreaterThan(before.open)
    expect(resumed.mine).toBeGreaterThan(before.mine)
    await tick(30_000)
    const later = snapshot()
    expect(later.games).toBeGreaterThan(resumed.games)
    expect(later.open).toBeGreaterThan(resumed.open)
    expect(later.mine).toBeGreaterThan(resumed.mine)
  })

  it('the tab becoming visible again resumes at once', async () => {
    await goIdle()
    setHidden(true)
    await tick(60_000)
    const before = snapshot()
    await act(async () => setHidden(false))
    await tick()
    const resumed = snapshot()
    expect(resumed.games).toBeGreaterThan(before.games)
    expect(resumed.open).toBeGreaterThan(before.open)
    expect(resumed.mine).toBeGreaterThan(before.mine)
  })

  it('steady input keeps the polls going past 10 minutes', async () => {
    renderPage()
    await tick()
    for (let i = 0; i < 15; i++) {
      await tick(60_000)
      await act(async () => { window.dispatchEvent(new Event('pointermove')) })
    }
    const at = snapshot()
    await tick(30_000)
    expect(snapshot().open).toBeGreaterThan(at.open)
    expect(snapshot().games).toBeGreaterThan(at.games)
  })

  it('listeners are removed when the page goes away', async () => {
    const add = vi.spyOn(window, 'addEventListener'), remove = vi.spyOn(window, 'removeEventListener')
    const { unmount } = renderPage()
    await tick()
    unmount()
    for (const t of IDLE_INPUT_EVENTS) {
      expect(add.mock.calls.filter(([e]) => e === t).length).toBe(remove.mock.calls.filter(([e]) => e === t).length)
    }
  })
})
