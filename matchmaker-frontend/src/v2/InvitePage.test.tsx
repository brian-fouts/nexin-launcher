// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import InvitePage from './InvitePage'

const SID = '0b6f2a52-6d1e-4c43-9a51-3c2f1e0d9a7b'
const HOSTILE = '<img src=x onerror=alert(1)>'

function invite(over: Record<string, unknown> = {}, actions: Record<string, boolean> = {}) {
  return {
    game_id: 'g1', game_slug: 'checkers', game_name: 'Checkers', mode: 'creatable',
    session: {
      session_id: SID, state: 'waiting', settings: { board: '8x8' }, players: { count: 1, max: 2 },
      roster: [{ name: 'Hosty', host: true }], watchers: { count: 0, max: 10 }, watchers_allowed: true,
      actions: { resume: false, join: true, watch: true, full: false, ...actions },
      ...over,
    },
  }
}

type Reply = { status: number; body?: unknown }
let identity: unknown
let sessionReply: () => Reply
const calls: { path: string; method: string; body?: unknown }[] = []
const assign = vi.fn()
const sessionGets = () => calls.filter((c) => c.path === `/sessions/${SID}` && c.method === 'GET').length

beforeEach(() => {
  calls.length = 0
  assign.mockReset()
  identity = { identity_id: 'a', name: 'A', kind: 'alias' }
  sessionReply = () => ({ status: 200, body: invite() })
  Object.defineProperty(window, 'location', { value: { ...window.location, assign, pathname: `/join/${SID}` }, writable: true })
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const path = url.replace(/^.*\/api\/v2/, '')
    const method = init?.method ?? 'GET'
    const body = init?.body ? JSON.parse(String(init.body)) : undefined
    calls.push({ path, method, body })
    let r: Reply = { status: 404 }
    if (path === '/identity/me') r = identity ? { status: 200, body: identity } : { status: 204 }
    else if (path === '/identity/alias') {
      identity = { identity_id: 'b', name: body.name, kind: 'alias' }
      r = { status: 200, body: identity }
    } else if (path === `/sessions/${SID}`) r = sessionReply()
    else if (path === `/sessions/${SID}/tickets`) r = { status: 200, body: { url: 'https://game.loki-console.com/checkers?ticket=j' } }
    return new Response(r.status === 204 ? null : JSON.stringify(r.body ?? {}), { status: r.status })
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
  window.dispatchEvent(new Event('visibilitychange'))
  document.dispatchEvent(new Event('visibilitychange'))
}

function renderPage(id = SID, refreshMs?: number) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[`/join/${id}`]}>
        <Routes><Route path="/join/:sessionId" element={<InvitePage refreshMs={refreshMs} />} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms))

describe('InvitePage', () => {
  it("shows the host's game, roster and settings, and never joins by itself", async () => {
    renderPage()
    expect((await screen.findByTestId('invite-title')).textContent).toBe("Hosty's Checkers")
    expect(screen.getByTestId('roster').textContent).toContain('Hosty')
    expect(screen.getByTestId('roster').textContent).toContain('board: 8x8')
    await pause(50)
    expect(calls.some((c) => c.path.endsWith('/tickets'))).toBe(false)
    expect(assign).not.toHaveBeenCalled()
  })

  it('Join asks for a player ticket and follows it', async () => {
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Join' }))
    await waitFor(() => expect(assign).toHaveBeenCalledWith('https://game.loki-console.com/checkers?ticket=j'))
    expect(calls.find((c) => c.path.endsWith('/tickets'))?.body).toEqual({ role: 'player' })
  })

  it('a full match shows (full) and Watch, no Join; Watch asks for a watcher ticket', async () => {
    sessionReply = () => ({ status: 200, body: invite({ players: { count: 2, max: 2 } }, { join: false, full: true }) })
    renderPage()
    const row = await screen.findByTestId('session')
    expect(row.textContent).toContain('(full)')
    expect(screen.queryByRole('button', { name: 'Join' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Watch' }))
    await waitFor(() => expect(calls.find((c) => c.path.endsWith('/tickets'))?.body).toEqual({ role: 'watcher' }))
  })

  it("a rostered player sees You're in this game + Rejoin, which asks only for their own seat", async () => {
    sessionReply = () => ({ status: 200, body: invite({ state: 'in_progress', you_are_in: true }, { rejoin: true, resume: true, join: false }) })
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Rejoin' }))
    expect(screen.getByTestId('you-are-in').textContent).toBe("You're in this game")
    await waitFor(() => expect(calls.find((c) => c.path.endsWith('/tickets'))?.body).toEqual({ role: 'player', intent: 'rejoin' }))
  })

  it('a rostered player with the game open sees the chip and no Rejoin', async () => {
    sessionReply = () => ({ status: 200, body: invite({ state: 'in_progress', you_are_in: true, connected: true },
      { rejoin: false, resume: false, join: false }) })
    renderPage()
    expect((await screen.findByTestId('you-are-in')).textContent).toBe("You're in this game")
    expect(screen.queryByRole('button', { name: 'Rejoin' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Join' })).toBeNull()
  })

  it("others see no chip and no Rejoin", async () => {
    renderPage()
    await screen.findByRole('button', { name: 'Join' })
    expect(screen.queryByTestId('you-are-in')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Rejoin' })).toBeNull()
  })

  it('a live match links to its game by friendly name', async () => {
    sessionReply = () => ({ status: 200, body: invite() })
    renderPage()
    const link = await screen.findByRole('link', { name: 'See all Checkers games' })
    expect(link.getAttribute('href')).toBe('/games/checkers')
  })

  it('an ended match says so, with links to All games and the game', async () => {
    sessionReply = () => ({ status: 404, body: { error: 'This game has ended.', game_id: 'g1', game_slug: 'checkers' } })
    renderPage()
    expect((await screen.findByTestId('ended')).textContent).toContain('This game has ended')
    const hrefs = screen.getAllByRole('link').map((a) => a.getAttribute('href'))
    expect(hrefs).toContain('/')
    expect(hrefs).toContain('/games/checkers')
  })

  it('an unknown match links only to All games', async () => {
    sessionReply = () => ({ status: 404, body: { error: 'This game has ended.' } })
    renderPage()
    await screen.findByTestId('ended')
    expect(screen.getAllByRole('link').map((a) => a.getAttribute('href'))).not.toContain('/games/checkers')
  })

  it('a non-UUID id is ended without asking the server', async () => {
    renderPage('not-a-uuid')
    await screen.findByTestId('ended')
    await pause(30)
    expect(calls.some((c) => c.path.startsWith('/sessions/'))).toBe(false)
  })

  it('without a name: the name prompt shows inline, Join waits for it, then works', async () => {
    identity = null
    renderPage()
    const join = await screen.findByRole('button', { name: 'Join' })
    await waitFor(() => expect(screen.getByRole('form', { name: 'Pick a name' })).toBeTruthy())
    expect((join as HTMLButtonElement).disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Bee' } })
    fireEvent.click(screen.getByRole('button', { name: 'Play as this name' }))
    await waitFor(() => expect((screen.getByRole('button', { name: 'Join' }) as HTMLButtonElement).disabled).toBe(false))
    expect(screen.queryByRole('form', { name: 'Pick a name' })).toBeNull()
    expect(assign).not.toHaveBeenCalled()
  })

  it('the Discord link remembers this invite page', async () => {
    identity = null
    sessionStorage.clear()
    renderPage()
    const discord = await screen.findByText('or sign in with Discord')
    discord.addEventListener('click', (e) => e.preventDefault())
    fireEvent.click(discord)
    expect(sessionStorage.getItem('nexin.returnTo')).toBe(`/join/${SID}`)
  })

  it('hostile names and settings render as text (S8)', async () => {
    sessionReply = () => ({
      status: 200,
      body: { ...invite({ roster: [{ name: HOSTILE, host: true }], settings: { [HOSTILE]: HOSTILE } }), game_name: HOSTILE },
    })
    const { container } = renderPage()
    expect((await screen.findByTestId('invite-title')).textContent).toBe(`${HOSTILE}'s ${HOSTILE}`)
    expect(screen.getByTestId('roster').textContent).toContain(HOSTILE)
    expect(container.querySelector('img')).toBeNull()
  })

  it('refreshes while visible, pauses while hidden, resumes when shown', async () => {
    renderPage(SID, 40)
    await screen.findByTestId('session')
    await waitFor(() => expect(sessionGets()).toBeGreaterThanOrEqual(3))
    setHidden(true)
    await pause(60)
    const paused = sessionGets()
    await pause(200)
    expect(sessionGets()).toBe(paused)
    setHidden(false)
    await waitFor(() => expect(sessionGets()).toBeGreaterThan(paused))
  })

  it('stops refreshing after Join', async () => {
    renderPage(SID, 40)
    fireEvent.click(await screen.findByRole('button', { name: 'Join' }))
    await waitFor(() => expect(assign).toHaveBeenCalled())
    const after = sessionGets()
    await pause(200)
    expect(sessionGets()).toBe(after)
  })

  it('stops refreshing once the match has ended', async () => {
    sessionReply = () => ({ status: 404, body: { error: 'This game has ended.' } })
    renderPage(SID, 40)
    await screen.findByTestId('ended')
    await pause(200)
    expect(sessionGets()).toBe(1)
  })

  it('the default refresh is no faster than every 5 s', async () => {
    const { INVITE_REFRESH_MS } = await import('./InvitePage')
    expect(INVITE_REFRESH_MS).toBeGreaterThanOrEqual(5000)
  })
})
