// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { LobbyInfo, LobbySeat } from './api'
import LobbyPage from './LobbyPage'

const LID = '5d0c3f0e-1b7a-4d2e-9c3a-7e1f2a3b4c5d'
const SID = '0b6f2a52-6d1e-4c43-9a51-3c2f1e0d9a7b'
const NEW_LID = '9f1e2d3c-4b5a-4968-8776-655443322110'
const HOSTILE = '<img src=x onerror=alert(1)>'

const seat = (team: number, i: number, over: Partial<LobbySeat> = {}): LobbySeat =>
  ({ team, seat: i, name: null, host: false, bot: false, you: false, ...over })
const ME = { name: 'A', host: true, you: true }

/** Checkers-like: 2 sides x 1, open seats become bots at Start. */
function lobby(over: Partial<LobbyInfo> = {}, layout: Partial<LobbyInfo['layout']> = {}): LobbyInfo {
  return {
    lobby_id: LID, game_id: 'g1', game_name: 'Checkers', state: 'open', settings: { board: '8x8' },
    watchers_allowed: true,
    layout: { teams: ['Black', 'Red'], per_team: [1, 1], seats: 2, bots: 'fill_on_start', bots_max: 1, min_humans: 1,
      even_teams: false, fill_button: false, auto_start_when_full: false, ...layout },
    seats: [[seat(0, 0, ME)], [seat(1, 0)]], standing: [], bots: 0, bots_limit: 0, host: 'A',
    you: { host: true, seated: true }, start_in: 0, refusal: null, fill: false, full: false, message: null,
    session_id: null, watch: false, go: null, ...over,
  }
}
const grid = (teams: string[], per: number, fill: (t: number, i: number) => Partial<LobbySeat> = () => ({})) =>
  teams.map((_, t) => Array.from({ length: per }, (_, i) => seat(t, i, fill(t, i))))

type Reply = { status: number; body?: unknown; headers?: Record<string, string> }
let identity: unknown
let lobbyReply: () => Reply
let actionReply: (action: string, body: unknown) => Reply
let createReply: () => Reply
let gameReply: () => Reply
const calls: { path: string; method: string; body?: unknown }[] = []
const assign = vi.fn()
const lobbyGets = () => calls.filter((c) => c.path === `/lobbies/${LID}` && c.method === 'GET').length

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  calls.length = 0
  assign.mockReset()
  identity = { identity_id: 'a', name: 'A', kind: 'alias' }
  lobbyReply = () => ({ status: 200, body: lobby() })
  actionReply = () => ({ status: 200, body: lobby() })
  createReply = () => ({ status: 201, body: { lobby_id: NEW_LID } })
  gameReply = () => ({ status: 200, body: { game_id: 'g1', name: 'Checkers', settings_schema: [] } })
  Object.defineProperty(window, 'location', { value: { ...window.location, assign, origin: 'https://matchmaker.loki-console.com' }, writable: true })
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const path = url.replace(/^.*\/api\/v2/, '')
    const method = init?.method ?? 'GET'
    const body = init?.body ? JSON.parse(String(init.body)) : undefined
    calls.push({ path, method, body })
    let r: Reply = { status: 404, body: { error: 'This lobby closed.' } }
    const m = path.match(/^\/lobbies\/([^/]+)\/(\w+)$/)
    if (path === '/identity/me') r = identity ? { status: 200, body: identity } : { status: 204 }
    else if (path === `/lobbies/${LID}`) r = lobbyReply()
    else if (m && m[1] === LID) r = actionReply(m[2], body)
    else if (path === '/games/g1/sessions') r = createReply()
    else if (path === '/games/g1') r = gameReply()
    else if (path === `/sessions/${SID}`) r = { status: 404, body: { error: 'ended' } }
    else if (path === `/sessions/${SID}/tickets`) r = { status: 200, body: { url: 'https://game.loki-console.com/checkers?ticket=w' } }
    return new Response(r.status === 204 ? null : JSON.stringify(r.body ?? {}), { status: r.status, headers: r.headers })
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

function renderPage(id = LID, path = `/join/${id}`) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/join/:sessionId" element={<><LobbyPage /><Where /></>} />
          <Route path="/g/:slug/join/:sessionId" element={<><LobbyPage /><Where /></>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

/** Let fetches resolve and React render, moving the fake clock by `ms`. */
const tick = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms))
const startBtn = () => screen.getByTestId('start') as HTMLButtonElement
const seatTexts = () => screen.getAllByTestId('seat').map((s) => s.textContent)

describe('LobbyPage', () => {
  it('host sees the seats, Invite and Start; a non-host waits for the host', async () => {
    renderPage()
    await tick()
    expect(screen.getByTestId('lobby-title').textContent).toBe("A's Checkers")
    expect(screen.getByRole('list', { name: 'Black seats' }).textContent).toContain('👑 A (you)')
    expect(screen.getByRole('list', { name: 'Red seats' }).textContent).toContain('Open seat')
    expect(screen.getByRole('button', { name: 'Invite' })).toBeTruthy()
    expect(startBtn().disabled).toBe(false)
    cleanup()
    lobbyReply = () => ({ status: 200, body: lobby({ you: { host: false, seated: false },
      seats: [[seat(0, 0, { name: 'Hosty', host: true })], [seat(1, 0)]], host: 'Hosty' }) })
    renderPage()
    await tick()
    expect(screen.queryByTestId('start')).toBeNull()
    expect(screen.getByText('Waiting for Hosty to start…')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Add bot' })).toBeNull()
  })

  it('Sit here and Stand up post the seat as JSON', async () => {
    lobbyReply = () => ({ status: 200, body: lobby({ you: { host: false, seated: false },
      seats: [[seat(0, 0, { name: 'Hosty', host: true })], [seat(1, 0)]], host: 'Hosty' }) })
    actionReply = () => ({ status: 200, body: lobby({ you: { host: false, seated: true }, host: 'Hosty',
      seats: [[seat(0, 0, { name: 'Hosty', host: true })], [seat(1, 0, { name: 'A', you: true })]] }) })
    renderPage()
    await tick()
    fireEvent.click(screen.getByRole('button', { name: 'Sit here' }))
    await tick()
    expect(calls.find((c) => c.path === `/lobbies/${LID}/sit`)).toMatchObject({ method: 'POST', body: { team: 1, seat: 0 } })
    fireEvent.click(screen.getByRole('button', { name: 'Stand up' }))
    await tick()
    expect(calls.find((c) => c.path === `/lobbies/${LID}/stand`)).toMatchObject({ method: 'POST', body: {} })
  })

  it('open seat: the first Start click asks "Start with 1 bot?", the second starts', async () => {
    renderPage()
    await tick()
    expect(startBtn().textContent).toBe('Start')
    fireEvent.click(startBtn())
    await tick()
    expect(startBtn().textContent).toBe('Start with 1 bot?')
    expect(calls.some((c) => c.path.endsWith('/start'))).toBe(false)
    fireEvent.click(startBtn())
    await tick()
    expect(calls.filter((c) => c.path === `/lobbies/${LID}/start`)).toHaveLength(1)
  })

  it('Start is greyed during the host grace', async () => {
    lobbyReply = () => ({ status: 200, body: lobby({ start_in: 2.2 }) })
    renderPage()
    await tick()
    expect(startBtn().disabled).toBe(true)
    expect(startBtn().textContent).toBe('Start (3)')
  })

  it('start failure shows the message and the lobby stays open', async () => {
    actionReply = (a) => (a === 'start' ? { status: 503, body: { detail: "Couldn't start, try again." } } : { status: 200, body: lobby() })
    renderPage()
    await tick()
    fireEvent.click(startBtn())
    fireEvent.click(startBtn())
    await tick()
    expect(screen.getByRole('alert').textContent).toBe("Couldn't start, try again.")
    expect(startBtn().disabled).toBe(false)
    // the lobby's own message (a failed auto-start) shows too
    cleanup()
    lobbyReply = () => ({ status: 200, body: lobby({ message: "Couldn't start, try again." }) })
    renderPage()
    await tick()
    expect(screen.getByRole('alert').textContent).toBe("Couldn't start, try again.")
  })

  it('a third live game is refused: the 409 message shows and the lobby stays open', async () => {
    const msg = 'You already have 2 games running. Finish or leave one, then start another.'
    actionReply = (a) => (a === 'start' ? { status: 409, body: { detail: msg } } : { status: 200, body: lobby() })
    renderPage()
    await tick()
    fireEvent.click(startBtn())
    fireEvent.click(startBtn())
    await tick()
    expect(screen.getByRole('alert').textContent).toBe(msg)
    expect(startBtn().disabled).toBe(false)
  })

  it('redirects into the game on this viewer\'s go and stops polling', async () => {
    lobbyReply = () => ({ status: 200, body: lobby({ state: 'launched', session_id: SID, go: 'https://game.loki-console.com/checkers?ticket=mine' }) })
    renderPage()
    await tick()
    expect(assign).toHaveBeenCalledWith('https://game.loki-console.com/checkers?ticket=mine')
    const n = lobbyGets()
    await tick(20_000)
    expect(lobbyGets()).toBe(n)
  })

  it('a launched lobby offers Watch to others', async () => {
    lobbyReply = () => ({ status: 200, body: lobby({ state: 'launched', session_id: SID, watch: true, you: { host: false, seated: false } }) })
    renderPage()
    await tick()
    fireEvent.click(screen.getByRole('button', { name: 'Watch' }))
    await tick()
    expect(calls.find((c) => c.path === `/sessions/${SID}/tickets`)?.body).toEqual({ role: 'watcher' })
    expect(assign).toHaveBeenCalledWith('https://game.loki-console.com/checkers?ticket=w')
  })

  it('Bounty Hunters: one list of 8 Hunters with the host\'s bots count; after Start a drop-in gets Join', async () => {
    const hunters = { teams: ['Hunters'], per_team: [8], seats: 8, bots: 'count' as const, bots_max: 7 }
    lobbyReply = () => ({ status: 200, body: lobby({ game_name: 'Bounty Hunters',
      seats: grid(['Hunters'], 8, (_, i) => (i === 0 ? ME : {})), bots: 3, bots_limit: 7 }, hunters) })
    renderPage()
    await tick()
    expect(screen.getAllByTestId('seat')).toHaveLength(8)
    expect(screen.getByLabelText('Bots count').textContent).toBe('3')
    expect(screen.getByTestId('start')).toBeTruthy()
    cleanup()
    lobbyReply = () => ({ status: 200, body: lobby({ game_name: 'Bounty Hunters', state: 'launched', session_id: SID,
      watch: true, drop_in: true, you: { host: false, seated: false } }, hunters) })
    renderPage()
    await tick()
    fireEvent.click(screen.getByTestId('drop-in'))
    await tick()
    expect(calls.find((c) => c.path === `/sessions/${SID}/tickets`)?.body).toEqual({ role: 'player' })
    expect(assign).toHaveBeenCalledWith('https://game.loki-console.com/checkers?ticket=w')
  })

  it('a launched roster-locked lobby offers no Join to outsiders', async () => {
    lobbyReply = () => ({ status: 200, body: lobby({ state: 'launched', session_id: SID, watch: true, drop_in: false, you: { host: false, seated: false } }) })
    renderPage()
    await tick()
    expect(screen.queryByTestId('drop-in')).toBeNull()
    expect(screen.getByRole('button', { name: 'Watch' })).toBeTruthy()
  })

  it('Watch bots: the standing creator starts a bot-only match and is taken to it as a watcher (once)', async () => {
    const standing = { seats: [[seat(0, 0)], [seat(1, 0)]], standing: ['A'], you: { host: true, seated: false }, watch_bots: true }
    lobbyReply = () => ({ status: 200, body: lobby(standing, { watch_bots: true }) })
    actionReply = () => ({ status: 200, body: lobby({ ...standing, state: 'launched', session_id: SID, watch: true }, { watch_bots: true }) })
    renderPage()
    await tick()
    const start = screen.getByTestId('start')
    expect(start.textContent).toBe('Watch bots')
    expect(screen.getByTestId('start-note').textContent).toBe('Nobody is seated: every seat is a bot and you watch.')
    fireEvent.click(start)
    await tick()
    expect(calls.some((c) => c.path === `/lobbies/${LID}/start` && c.method === 'POST')).toBe(true)
    lobbyReply = () => actionReply('start', {})
    await tick(3000)
    expect(calls.filter((c) => c.path === `/sessions/${SID}/tickets`).map((c) => c.body)).toEqual([{ role: 'watcher' }])
    expect(assign).toHaveBeenCalledWith('https://game.loki-console.com/checkers?ticket=w')
  })

  it('a launched ordinary lobby does not auto-watch (Watch stays a button)', async () => {
    lobbyReply = () => ({ status: 200, body: lobby({ state: 'launched', session_id: SID, watch: true, you: { host: true, seated: false } }) })
    renderPage()
    await tick(3000)
    expect(calls.some((c) => c.path === `/sessions/${SID}/tickets`)).toBe(false)
  })

  it('polls every 1.5 s while visible and 5 s while hidden, and never stops', async () => {
    renderPage()
    await tick()
    expect(lobbyGets()).toBe(1)
    await tick(1500)
    expect(lobbyGets()).toBe(2)
    await tick(1500)
    expect(lobbyGets()).toBe(3)
    setHidden(true)
    await tick(4900)
    expect(lobbyGets()).toBe(3)
    await tick(100)
    expect(lobbyGets()).toBe(4)
    await tick(5000 * 10)
    expect(lobbyGets()).toBe(14)
    setHidden(false)
    await tick(1500)
    expect(lobbyGets()).toBe(15)
    // a failed poll keeps polling
    lobbyReply = () => ({ status: 500, body: {} })
    await tick(1500)
    expect(screen.getByRole('alert').textContent).toContain('Trying again')
    await tick(1500)
    expect(lobbyGets()).toBe(17)
  })

  it('network errors and 5xx back off 1.5 s, 3 s, 6 s, capped at 10 s, and a success resets it', async () => {
    renderPage()
    await tick()
    const fetchMock = vi.mocked(fetch)
    const real = fetchMock.getMockImplementation()!
    let down = true
    fetchMock.mockImplementation(async (url, init) => {
      if (down && String(url).endsWith(`/lobbies/${LID}`)) {
        calls.push({ path: `/lobbies/${LID}`, method: 'GET' })
        throw new TypeError('Failed to fetch')
      }
      return real(url as string, init)
    })
    // poll 2 at +1.5 s fails; then waits 1.5, 3, 6, 10, 10 s
    const gaps = [1500, 1500, 3000, 6000, 10000, 10000]
    let n = 1
    for (const gap of gaps) {
      await tick(gap - 1)
      expect(lobbyGets()).toBe(n)
      await tick(1)
      expect(lobbyGets()).toBe(++n)
    }
    expect(screen.getByRole('alert').textContent).toContain('Trying again')
    lobbyReply = () => ({ status: 503, body: {} })
    down = false
    await tick(10000)
    expect(lobbyGets()).toBe(++n) // 5xx counts as a failure too: still 10 s
    lobbyReply = () => ({ status: 200, body: lobby() })
    await tick(10000)
    expect(lobbyGets()).toBe(++n)
    expect(screen.queryByRole('alert')).toBeNull()
    await tick(1500) // reset after the success: back to 1.5 s
    expect(lobbyGets()).toBe(++n)
    lobbyReply = () => ({ status: 502, body: {} })
    await tick(1500)
    await tick(1500) // first failure after a reset waits 1.5 s again
    expect(lobbyGets()).toBe(n + 2)
  })

  it('a 429 waits out Retry-After, even across a visibility change', async () => {
    renderPage()
    await tick()
    lobbyReply = () => ({ status: 429, body: { detail: 'Slow down.' }, headers: { 'Retry-After': '7' } })
    await tick(1500)
    expect(lobbyGets()).toBe(2)
    lobbyReply = () => ({ status: 200, body: lobby() })
    setHidden(true)
    setHidden(false) // re-schedules, but not before the Retry-After
    await tick(6999)
    expect(lobbyGets()).toBe(2)
    await tick(1)
    expect(lobbyGets()).toBe(3)
    await tick(1500) // success: normal cadence
    expect(lobbyGets()).toBe(4)
  })

  it('backs off no faster than the hidden 5 s cadence', async () => {
    setHidden(true)
    renderPage()
    await tick()
    lobbyReply = () => ({ status: 500, body: {} })
    for (const gap of [5000, 5000, 5000, 6000, 10000]) {
      const before = lobbyGets()
      await tick(gap - 1)
      expect(lobbyGets()).toBe(before)
      await tick(1)
      expect(lobbyGets()).toBe(before + 1)
    }
  })

  it('a closed lobby offers Create again with the same game and settings', async () => {
    renderPage()
    await tick()
    lobbyReply = () => ({ status: 404, body: { error: 'This lobby closed.' } })
    await tick(1500)
    expect(screen.getByTestId('lobby-closed').textContent).toContain('This lobby closed')
    const n = lobbyGets()
    await tick(10_000)
    expect(lobbyGets()).toBe(n) // stopped
    fireEvent.click(screen.getByRole('button', { name: 'Create again' }))
    await tick()
    expect(calls.find((c) => c.path === '/games/g1/sessions')?.body).toEqual({ settings: { board: '8x8' }, watchers_allowed: true })
    expect(screen.getByTestId('where').textContent).toBe(`/join/${NEW_LID}`)
  })

  it('a closed lobby after a reload still offers Create again (remembered); old-flow create goes to the game', async () => {
    renderPage()
    await tick()
    cleanup()
    lobbyReply = () => ({ status: 404, body: { error: 'This lobby closed.' } })
    createReply = () => ({ status: 201, body: { session_id: SID, url: 'https://game.loki-console.com/checkers?ticket=n' } })
    renderPage()
    await tick()
    fireEvent.click(screen.getByRole('button', { name: 'Create again' }))
    await tick()
    expect(assign).toHaveBeenCalledWith('https://game.loki-console.com/checkers?ticket=n')
  })

  it('an id that is no lobby is an invite link to a match (ended/unknown text kept)', async () => {
    renderPage(SID)
    await tick()
    await tick()
    expect(screen.getByTestId('ended').textContent).toContain('This game has ended')
    expect(calls.some((c) => c.path === `/sessions/${SID}`)).toBe(true)
  })

  it('a live match link makes no failing request: the lobby lookup says "not a lobby", the invite page shows', async () => {
    const fetchMock = vi.mocked(fetch)
    const real = fetchMock.getMockImplementation()!
    const statuses: number[] = []
    const session = { session_id: SID, state: 'waiting', settings: {}, players: { count: 1, max: 2 },
      roster: [{ name: 'Ann', host: true }], watchers: { count: 0, max: 4 }, watchers_allowed: true,
      actions: { resume: false, join: true, watch: true, full: false } }
    fetchMock.mockImplementation(async (url, init) => {
      const path = String(url).replace(/^.*\/api\/v2/, '')
      let res: Response
      if (path === `/lobbies/${SID}`) {
        calls.push({ path, method: 'GET' })
        res = new Response(JSON.stringify({ not_lobby: true }), { status: 200 })
      } else if (path === `/sessions/${SID}`) {
        calls.push({ path, method: 'GET' })
        res = new Response(JSON.stringify({ game_id: 'g1', game_slug: 'checkers', game_name: 'Checkers',
          mode: 'creatable', session }), { status: 200 })
      } else res = await real(url as string, init)
      statuses.push(res.status)
      return res
    })
    renderPage(SID)
    await tick()
    await tick()
    expect(screen.getByRole('button', { name: /Join/ })).toBeTruthy()
    expect(screen.queryByTestId('ended')).toBeNull()
    await tick(10000)
    expect(calls.filter((c) => c.path === `/lobbies/${SID}`)).toHaveLength(1) // no lobby polling after
    expect(statuses.every((st) => st < 400)).toBe(true)
  })

  it('an expired launched lobby leads to its match', async () => {
    lobbyReply = () => ({ status: 200, body: lobby({ state: 'launched', session_id: SID, you: { host: false, seated: false } }) })
    renderPage()
    await tick()
    lobbyReply = () => ({ status: 404, body: {} })
    await tick(1500)
    await tick()
    expect(screen.getByTestId('where').textContent).toBe(`/join/${SID}`)
  })

  it('Chonk uneven teams: Start disabled with "Teams must be even: add a bot to X"', async () => {
    const refusal = 'Teams must be even: add a bot to Red.'
    lobbyReply = () => ({ status: 200, body: lobby({ game_name: 'Chonk Sticks', refusal,
      seats: grid(['Blue', 'Red'], 5, (t, i) => (t === 0 && i === 0 ? ME : t === 0 && i === 1 ? { name: 'B' } : {})),
    }, { teams: ['Blue', 'Red'], per_team: [5, 5], seats: 10, bots: 'seat', bots_max: 9, even_teams: true }) })
    renderPage()
    await tick()
    expect(startBtn().disabled).toBe(true)
    expect(screen.getByTestId('start-note').textContent).toBe(refusal)
    expect(screen.getAllByRole('button', { name: 'Add bot' })).toHaveLength(8)
  })

  it('host seats and removes bots in seat layouts', async () => {
    lobbyReply = () => ({ status: 200, body: lobby({ seats: [[seat(0, 0, ME)], [seat(1, 0, { name: 'Bot', bot: true })]], bots: 1 },
      { bots: 'seat', bots_max: 4 }) })
    renderPage()
    await tick()
    fireEvent.click(screen.getByRole('button', { name: 'Remove bot' }))
    await tick()
    expect(calls.find((c) => c.path === `/lobbies/${LID}/bot`)?.body).toEqual({ team: 1, seat: 0, on: false })
  })

  it('CTF uneven teams: Start reads "Fill with bots"; the team hint is non-blocking', async () => {
    lobbyReply = () => ({ status: 200, body: lobby({ game_name: 'Capture the Flag', fill: true,
      seats: grid(['Blue', 'Red'], 6, (t, i) => (t === 0 && i < 3 ? (i === 0 ? ME : { name: `P${i}` }) : t === 1 && i === 0 ? { name: 'Q' } : {})),
    }, { teams: ['Blue', 'Red'], per_team: [6, 6], seats: 12, bots: 'seat', bots_max: 11, even_teams: true, fill_button: true }) })
    renderPage()
    await tick()
    expect(startBtn().textContent).toBe('Fill with bots')
    expect(startBtn().disabled).toBe(false)
    fireEvent.click(startBtn())
    await tick()
    expect(calls.filter((c) => c.path === `/lobbies/${LID}/start`)).toHaveLength(1)
    cleanup()
    // even teams with bots, different humans: a hint, Start still enabled
    lobbyReply = () => ({ status: 200, body: lobby({
      seats: grid(['Blue', 'Red'], 3, (t, i) => (t === 0 ? (i === 0 ? ME : { name: `P${i}` }) : { name: 'Bot', bot: true })),
    }, { teams: ['Blue', 'Red'], per_team: [3, 3], seats: 6, bots: 'seat', bots_max: 5, even_teams: true, fill_button: true }) })
    renderPage()
    await tick()
    expect(screen.getByTestId('team-hint').textContent).toBe("3 humans vs 3 bots: the bots' side is weaker.")
    expect(startBtn().disabled).toBe(false)
  })

  it('Of Fire and Fang: a vampire seat against bot humans at Normal gets the turtle hint in the lobby text', async () => {
    lobbyReply = () => ({ status: 200, body: lobby({ game_id: '14', game_name: 'Of Fire and Fang', settings: { speed: 'fast', bot_skill: 'normal' },
      seats: grid(['Humans', 'Vampires'], 6, (t, i) => (t === 1 && i === 0 ? ME : t === 0 && i === 0 ? { name: 'Bot', bot: true } : {})),
    }, { teams: ['Humans', 'Vampires'], per_team: [6, 6], seats: 12, bots: 'seat', bots_max: 11 }) })
    renderPage()
    await tick()
    expect(screen.getByTestId('game-hint').textContent).toBe('Bots turtle: try Easy, or wait for creatures.')
    expect(screen.getByTestId('game-hint').tagName).toBe('P')
  })

  it('Skimmer deathmatch is one list of 12 with a bots count', async () => {
    lobbyReply = () => ({ status: 200, body: lobby({ game_name: 'Skimmer Skirmish', seats: grid(['Players'], 12, (_, i) => (i === 0 ? ME : {})),
      bots: 4, bots_limit: 11 }, { teams: ['Players'], per_team: [12], seats: 12, bots: 'count', bots_max: 11 }) })
    renderPage()
    await tick()
    expect(screen.getAllByRole('list')).toHaveLength(1)
    expect(screen.getByRole('list', { name: 'Seats' }).querySelectorAll('[data-testid=seat]')).toHaveLength(12)
    expect(screen.queryByRole('heading', { level: 2 })).toBeNull()
    expect(screen.getByLabelText('Bots count').textContent).toBe('4')
  })

  it('Bling bots stepper: max = 8 - seated humans', async () => {
    const humans = 5
    lobbyReply = () => ({ status: 200, body: lobby({ game_name: 'Bling My Grunt',
      seats: grid(['Players'], 8, (_, i) => (i === 0 ? ME : i < humans ? { name: `P${i}` } : {})), bots: 3, bots_limit: 8 - humans,
    }, { teams: ['Players'], per_team: [8], seats: 8, bots: 'count', bots_max: 8 }) })
    actionReply = (_a, body) => ({ status: 200, body: lobby({ bots: (body as { count: number }).count }) })
    renderPage()
    await tick()
    expect((screen.getByRole('button', { name: 'More bots' }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText('at most 3')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Fewer bots' }))
    await tick()
    expect(calls.find((c) => c.path === `/lobbies/${LID}/bots`)?.body).toEqual({ count: 2 })
  })

  it('Hold\'em auto-start note; no bot controls when the game has no bots', async () => {
    lobbyReply = () => ({ status: 200, body: lobby({ game_name: "Hold'em", seats: grid(['Players'], 3, (_, i) => (i === 0 ? ME : {})),
      refusal: 'Needs at least 2 players.' }, { teams: ['Players'], per_team: [3], seats: 3, bots: 'none', bots_max: 0, min_humans: 2, auto_start_when_full: true }) })
    renderPage()
    await tick()
    expect(screen.getByText('The game starts by itself when every seat is taken.')).toBeTruthy()
    expect(startBtn().disabled).toBe(true)
    expect(screen.queryByRole('button', { name: 'Add bot' })).toBeNull()
    expect(screen.queryByTestId('bots')).toBeNull()
  })

  it('hostile names and settings stay text', async () => {
    lobbyReply = () => ({ status: 200, body: lobby({ host: HOSTILE, game_name: HOSTILE, standing: [HOSTILE], settings: { board: HOSTILE },
      seats: [[seat(0, 0, { name: HOSTILE, host: true })], [seat(1, 0, ME)]], you: { host: false, seated: true } }) })
    renderPage()
    await tick()
    expect(document.querySelector('img')).toBeNull()
    expect(screen.getByTestId('lobby-title').textContent).toBe(`${HOSTILE}'s ${HOSTILE}`)
    expect(seatTexts()[0]).toContain(HOSTILE)
    expect(screen.getByTestId('standing').textContent).toContain(HOSTILE)
  })

  it('a visitor without a name sees the lobby and a name prompt, Sit here disabled', async () => {
    identity = null
    lobbyReply = () => ({ status: 200, body: lobby({ you: null, seats: [[seat(0, 0, { name: 'Hosty', host: true })], [seat(1, 0)]], host: 'Hosty' }) })
    renderPage()
    await tick()
    expect((screen.getByRole('button', { name: 'Sit here' }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByRole('form', { name: 'Pick a name' })).toBeTruthy()
  })

  it('Checkers 1v1 against an open seat (bot at Start) shows no "weaker side" hint', async () => {
    renderPage()
    await tick()
    expect(screen.queryByTestId('team-hint')).toBeNull()
    expect(screen.queryByText(/weaker/)).toBeNull()
  })

  it("settings read with the create form's labels, not raw keys (Hold'em)", async () => {
    const holdem = { max_players: '3', tease_after_seconds: 5 }
    lobbyReply = () => ({ status: 200, body: lobby({ game_name: "Hold'em", settings: holdem }) })
    gameReply = () => ({ status: 200, body: { game_id: 'g1', name: "Hold'em", settings_schema: [
      { key: 'max_players', type: 'choice', label: 'Max players', choices: ['2', '3'], default: '3' },
      { key: 'tease_after_seconds', type: 'number', label: 'Tease after (seconds, 0 = no teasing)', default: 5 },
    ] } })
    renderPage()
    await tick()
    await tick() // the schema loads after the lobby
    const text = screen.getByTestId('lobby-settings').textContent ?? ''
    expect(text).toBe('Max players: 3 · Tease after: 5')
    expect(text).not.toMatch(/max players|tease after seconds/)
    cleanup()
    gameReply = () => ({ status: 500, body: {} }) // schema unavailable: raw keys rather than nothing
    renderPage()
    await tick()
    await tick()
    expect(screen.getByTestId('lobby-settings').textContent).toBe('max players: 3 · tease after seconds: 5')
  })
})

describe('LobbyPage: no gesture navigation (feedback ec8f6c14, CTO L1)', () => {
  it('the right button does nothing anywhere on the page while a lobby shows, and only then', async () => {
    renderPage()
    await tick()
    const view = screen.getByTestId('lobby-view')
    const title = screen.getByTestId('lobby-title')
    expect(fireEvent.contextMenu(title)).toBe(false)
    expect(fireEvent.mouseDown(title, { button: 2 })).toBe(false)
    // the left button still clicks
    expect(fireEvent.mouseDown(title, { button: 0 })).toBe(true)
    // a text field keeps its own menu (paste)
    const input = document.createElement('input')
    view.appendChild(input)
    expect(fireEvent.contextMenu(input)).toBe(true)
    expect(fireEvent.mouseDown(input, { button: 2 })).toBe(true)
    // outside the lobby view too (the launcher's top bar)
    expect(fireEvent.mouseDown(document.body, { button: 2 })).toBe(false)
    cleanup()
    expect(fireEvent.mouseDown(document.body, { button: 2 })).toBe(true)
  })
})

describe('LobbyPage: share links /g/<slug>/join/<id> (feedback a454b089, L5c)', () => {
  it('the path slug is cosmetic: a wrong slug opens the lobby\'s real game', async () => {
    renderPage(LID, `/g/tower-defense/join/${LID}`)
    await tick()
    expect(screen.getByTestId('lobby-title').textContent).toBe("A's Checkers")
    expect(calls.some((c) => c.path === `/lobbies/${LID}`)).toBe(true)
  })

  it('the old /join/<id> link still opens the lobby', async () => {
    renderPage(LID)
    await tick()
    expect(screen.getByTestId('lobby-title').textContent).toBe("A's Checkers")
  })

  it('Invite hands over /g/<game slug>/join/<lobby id>', async () => {
    const writeText = vi.fn(async () => {})
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    renderPage()
    await tick()
    fireEvent.click(screen.getByRole('button', { name: 'Invite' }))
    await tick()
    expect(writeText).toHaveBeenCalledWith(`https://matchmaker.loki-console.com/g/checkers/join/${LID}`)
  })
})
