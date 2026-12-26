// @vitest-environment jsdom
// `/rejoin/:sessionId` (docs/matchmaker-spec.md §15 step 4, docs/tech/rejoin.md R5, R7).
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import RejoinPage from './RejoinPage'
import { CLICK_HASH, HOP_GUARD_MS, recordHop } from './rejoin'

const SID = '0b6f2a52-6d1e-4c43-9a51-3c2f1e0d9a7b'
const GAME_URL = `https://arcade.loki-console.com/castle?ticket=t&session_id=${SID}`

function match(mine: boolean, over: Record<string, unknown> = {}) {
  return {
    game_id: 'g1', game_slug: 'castle-squabble', game_name: 'Castle Squabble', mode: 'creatable',
    session: {
      session_id: SID, state: 'in_progress', settings: {}, players: { count: 2, max: 2 },
      roster: [{ name: 'Hosty', host: true }], watchers: { count: 0, max: 10 }, watchers_allowed: true,
      actions: { rejoin: mine, resume: mine, join: !mine, watch: true, full: false }, you_are_in: mine, ...over,
    },
  }
}

type Reply = { status: number; body?: unknown }
let sessionReply: Reply
let ticketReply: Reply
let ticketReplies: Reply[] // first these, then ticketReply
const calls: { path: string; method: string; body?: unknown }[] = []
const replace = vi.fn()
const assign = vi.fn()
const count = (method: string, end: string) => calls.filter((c) => c.method === method && c.path.endsWith(end)).length
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms))

beforeEach(() => {
  calls.length = 0
  replace.mockReset()
  assign.mockReset()
  sessionStorage.clear()
  sessionReply = { status: 200, body: match(true) }
  ticketReply = { status: 200, body: { url: GAME_URL } }
  ticketReplies = []
  Object.defineProperty(window, 'location', { value: { ...window.location, replace, assign }, writable: true })
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const path = url.replace(/^.*\/api\/v2/, '')
    const method = init?.method ?? 'GET'
    calls.push({ path, method, body: init?.body ? JSON.parse(String(init.body)) : undefined })
    let r: Reply = { status: 404, body: {} }
    if (path === '/identity/me') r = { status: 200, body: { identity_id: 'a', name: 'A', kind: 'alias' } }
    else if (path === `/sessions/${SID}`) r = sessionReply
    else if (path === `/sessions/${SID}/tickets`) r = ticketReplies.shift() ?? ticketReply
    return new Response(JSON.stringify(r.body ?? {}), { status: r.status })
  }))
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function renderPage(id = SID, hash = '') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[`/rejoin/${id}${hash}`]}>
        <Routes><Route path="/rejoin/:sessionId" element={<RejoinPage />} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('RejoinPage', () => {
  it('your seat: 1 GET + 1 POST intent=rejoin, then replace to the game, guard recorded', async () => {
    renderPage()
    await waitFor(() => expect(replace).toHaveBeenCalledWith(GAME_URL))
    expect(count('GET', `/sessions/${SID}`)).toBe(1)
    expect(count('POST', '/tickets')).toBe(1)
    expect(calls.find((c) => c.path.endsWith('/tickets'))?.body).toEqual({ role: 'player', intent: 'rejoin' })
    expect(Number(sessionStorage.getItem(`rejoin:${SID}`))).toBeGreaterThan(0)
    expect(assign).not.toHaveBeenCalled()
  })

  it('you were playing and the game freed your seat (Nexin Nebula): straight back in, like your seat', async () => {
    sessionReply = { status: 200, body: match(false, { may_return: true }) }
    renderPage()
    await waitFor(() => expect(replace).toHaveBeenCalledWith(GAME_URL))
    expect(calls.find((c) => c.path.endsWith('/tickets'))?.body).toEqual({ role: 'player', intent: 'rejoin' })
    expect(count('POST', '/tickets')).toBe(1)
  })

  it('not your game: shows the row with its normal buttons and never joins', async () => {
    sessionReply = { status: 200, body: match(false) }
    renderPage()
    expect(await screen.findByRole('button', { name: 'Join' })).toBeTruthy()
    await pause(50)
    expect(count('POST', '/tickets')).toBe(0)
    expect(replace).not.toHaveBeenCalled()
    expect(assign).not.toHaveBeenCalled()
    expect(screen.queryByTestId('you-are-in')).toBeNull()
  })

  it('not your game, and later you join it in another tab: this page still never moves by itself', async () => {
    sessionReply = { status: 200, body: match(false) }
    renderPage()
    await screen.findByRole('button', { name: /join/i })
    sessionReply = { status: 200, body: match(true) }
    act(() => { document.dispatchEvent(new Event('visibilitychange', { bubbles: true })) }) // you look at this tab again: the row is asked anew
    await screen.findByRole('button', { name: /rejoin/i })
    await pause(50)
    expect(count('POST', '/tickets')).toBe(0)
    expect(replace).not.toHaveBeenCalled()
  })

  it('409 from the server (roster changed): shows the row, never joins', async () => {
    ticketReply = { status: 409, body: { error: "You're not in this game." } }
    renderPage()
    expect(await screen.findByTestId('session')).toBeTruthy()
    await pause(50)
    expect(count('POST', '/tickets')).toBe(1)
    expect(replace).not.toHaveBeenCalled()
    expect(assign).not.toHaveBeenCalled()
  })

  it('an ended match says "This game has ended" with a link to the game', async () => {
    sessionReply = { status: 404, body: { error: 'This game has ended.', game_id: 'g1', game_slug: 'castle-squabble' } }
    renderPage()
    expect((await screen.findByTestId('ended')).textContent).toContain('This game has ended')
    expect(screen.getAllByRole('link').map((a) => a.getAttribute('href'))).toContain('/games/castle-squabble')
    await pause(50)
    expect(count('POST', '/tickets')).toBe(0)
  })

  it('old id after a rematch: the POST says ended -> "This game has ended", no join of the new match (R7)', async () => {
    ticketReply = { status: 404, body: { error: 'This game has ended.' } }
    renderPage()
    expect((await screen.findByTestId('ended')).textContent).toContain('This game has ended')
    await pause(50)
    expect(count('POST', '/tickets')).toBe(1)
    expect(replace).not.toHaveBeenCalled()
    expect(assign).not.toHaveBeenCalled()
  })

  it.each(['not-a-uuid', '<img src=x onerror=alert(1)>', SID.replace(/-/g, '')])('non-UUID %s: ended, no request, id not echoed', async (bad) => {
    const { container } = renderPage(encodeURIComponent(bad))
    await screen.findByTestId('ended')
    await pause(30)
    expect(calls.some((c) => c.path.startsWith('/sessions/'))).toBe(false)
    expect(container.textContent).not.toContain(bad)
  })

  it('a ticket URL off our game origins (https://evil.com) is refused: the row shows instead', async () => {
    ticketReply = { status: 200, body: { url: 'https://evil.com/?ticket=t' } }
    renderPage()
    expect(await screen.findByTestId('session')).toBeTruthy()
    expect(replace).not.toHaveBeenCalled()
    expect(assign).not.toHaveBeenCalled()
  })

  it('loop guard: a second automatic hop within 30 s shows the row with Rejoin instead', async () => {
    recordHop(SID)
    renderPage()
    const btn = await screen.findByRole('button', { name: 'Rejoin' })
    expect(count('POST', '/tickets')).toBe(0)
    expect(replace).not.toHaveBeenCalled()
    fireEvent.click(btn)  // a click is the player's choice: allowed
    await waitFor(() => expect(assign).toHaveBeenCalledWith(GAME_URL))
  })

  describe('a click on "Go back to your game" in a game page', () => {
    const at = (hash: string) => Object.defineProperty(window, 'location', {
      value: { ...window.location, pathname: `/rejoin/${SID}`, search: '', hash, replace, assign }, writable: true,
    })

    it('goes straight on within the 30 s of an automatic hop, also while the match still says Playing', async () => {
      recordHop(SID)
      sessionReply = { status: 200, body: match(true, { connected: true }) }
      at(CLICK_HASH)
      renderPage(SID, CLICK_HASH)
      await waitFor(() => expect(replace).toHaveBeenCalledWith(GAME_URL))
      expect(count('GET', `/sessions/${SID}`)).toBe(1)
      expect(count('POST', '/tickets')).toBe(1)
    })

    it('counts once: the mark leaves the address before anything else, so a reload or Back is automatic again', async () => {
      const put = vi.spyOn(window.history, 'replaceState')
      at(CLICK_HASH)
      renderPage(SID, CLICK_HASH)
      expect(put).toHaveBeenCalledWith(window.history.state, '', `/rejoin/${SID}`)
      expect(calls.some((c) => c.path.endsWith('/tickets'))).toBe(false)
      await waitFor(() => expect(replace).toHaveBeenCalledTimes(1))
      put.mockRestore()
      cleanup()
      at('')
      renderPage() // the reload
      await screen.findByText(/Try Rejoin/)
      await pause(50)
      expect(replace).toHaveBeenCalledTimes(1)
      expect(count('POST', '/tickets')).toBe(1)
    })

    it('storage blocked: the click still works, and its mark still goes', async () => {
      const put = vi.spyOn(window.history, 'replaceState')
      vi.stubGlobal('sessionStorage', { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('blocked') } })
      at(CLICK_HASH)
      renderPage(SID, CLICK_HASH)
      await waitFor(() => expect(replace).toHaveBeenCalledTimes(1))
      expect(put).toHaveBeenCalled()
      put.mockRestore()
    })

    it('waits a moment when the server can not give the seat back yet, then goes on', async () => {
      ticketReplies = [{ status: 409, body: { error: "You're not in this game." } }, { status: 429, body: {} }]
      at(CLICK_HASH)
      renderPage(SID, CLICK_HASH)
      await screen.findByText('Taking you back to your game…')
      await waitFor(() => expect(replace).toHaveBeenCalledWith(GAME_URL), { timeout: 5000 })
      expect(count('POST', '/tickets')).toBe(3)
    })

    it('gives up after a few seconds with the row, and never joins a match that is not yours', async () => {
      vi.useFakeTimers()
      try {
        ticketReply = { status: 409, body: { error: "You're not in this game." } }
        at(CLICK_HASH)
        renderPage(SID, CLICK_HASH)
        for (let i = 0; i < 40; i++) await act(() => vi.advanceTimersByTimeAsync(500))
        expect(count('POST', '/tickets')).toBeLessThanOrEqual(6)
        expect(screen.getByTestId('session')).toBeTruthy()
        cleanup()
        calls.length = 0
        sessionReply = { status: 200, body: match(false) }
        renderPage(SID, CLICK_HASH)
        await act(() => vi.advanceTimersByTimeAsync(5000))
        expect(count('POST', '/tickets')).toBe(0)
        expect(replace).not.toHaveBeenCalled()
      } finally {
        vi.useRealTimers()
      }
    })
  })

  it('a held automatic hop on a match that still says Playing: Rejoin follows by itself, within the limits', async () => {
    vi.useFakeTimers()
    try {
      recordHop(SID)
      sessionReply = { status: 200, body: match(true, { connected: true }) }
      renderPage()
      const tick = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
      await tick(10)
      await tick(10)
      expect(screen.queryByRole('button', { name: 'Rejoin' })).toBeNull()
      await tick(3000)
      sessionReply = { status: 200, body: match(true, { connected: false }) }
      await tick(1600)
      expect(screen.getByRole('button', { name: 'Rejoin' })).toBeTruthy()
      const n = count('GET', `/sessions/${SID}`)
      await tick(HOP_GUARD_MS * 2)
      expect(count('GET', `/sessions/${SID}`) - n).toBeLessThanOrEqual(7)
      expect(count('POST', '/tickets')).toBe(0) // and nothing goes on by itself, however long the page stays open
    } finally {
      vi.useRealTimers()
    }
  })

  it('a match that would not load (too many requests) loads a little later and goes on', async () => {
    vi.useFakeTimers()
    try {
      sessionReply = { status: 429, body: {} }
      renderPage(SID, CLICK_HASH)
      await act(() => vi.advanceTimersByTimeAsync(100))
      expect(screen.getByRole('alert').textContent).toContain('Trying again')
      sessionReply = { status: 200, body: match(true) }
      await act(() => vi.advanceTimersByTimeAsync(6000))
      expect(replace).toHaveBeenCalledWith(GAME_URL)
    } finally {
      vi.useRealTimers()
    }
  })

  it('leaving the page while it waits: nothing pulls you into the game', async () => {
    ticketReplies = [{ status: 409, body: {} }]
    renderPage(SID, CLICK_HASH)
    await waitFor(() => expect(count('POST', '/tickets')).toBe(1))
    cleanup()
    await pause(1700)
    expect(replace).not.toHaveBeenCalled()
  })
})
