// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
// @ts-ignore: a Node builtin (vitest runs in Node)
import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import GamePage from './GamePage'
import { SYNOPSIS } from './synopsis'

const game = {
  game_id: 'g1', slug: 'checkers', name: 'Checkers', mode: 'creatable', players: { min: 2, max: 2 }, watchers: { max: 10 },
  active_sessions: 2, active_users: 3, settings_schema: [],
  sessions: [
    { session_id: 's1', state: 'waiting', settings: {}, roster: [{ name: 'Hosty', host: true }], players: { count: 1, max: 2 }, watchers: { count: 0, max: 10 },
      watchers_allowed: true, actions: { resume: false, join: true, watch: true, full: false } },
    { session_id: 's2', state: 'in_progress', settings: {}, players: { count: 2, max: 2 }, watchers: { count: 1, max: 10 },
      watchers_allowed: true, actions: { resume: false, join: false, watch: true, full: true } },
  ],
}

type Handler = (path: string, init?: RequestInit) => { status: number; body?: unknown }
let handler: Handler
const calls: { path: string; body?: unknown }[] = []
const assign = vi.fn()

beforeEach(() => {
  calls.length = 0
  assign.mockReset()
  Object.defineProperty(window, 'location', { value: { ...window.location, assign }, writable: true })
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const path = url.replace(/^.*\/api\/v2/, '')
    calls.push({ path, body: init?.body ? JSON.parse(String(init.body)) : undefined })
    const { status, body } = handler(path, init)
    return new Response(status === 204 ? null : JSON.stringify(body ?? {}), { status })
  }))
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function Where() {
  return <span data-testid="where">{useLocation().pathname}</span>
}

function renderPageWithClient(at = '/games/checkers') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return { qc, ...renderWith(qc, at) }
}

function renderPage(at = '/games/checkers') {
  return renderWith(new QueryClient({ defaultOptions: { queries: { retry: false } } }), at)
}

function renderWith(qc: QueryClient, at: string) {
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[at]}>
        <Routes>
          <Route path="/games/:gameId" element={<><GamePage /><Where /></>} />
          <Route path="/g/:gameId" element={<><GamePage /><Where /></>} />
          <Route path="/join/:id" element={<Where />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const signedIn: Handler = (path) => {
  if (path === '/identity/me') return { status: 200, body: { identity_id: 'a', name: 'A', kind: 'alias' } }
  if (path === '/games/checkers') return { status: 200, body: game }
  if (path === '/games/g1/sessions') return { status: 201, body: { session_id: 's3', url: 'https://game.loki-console.com/checkers?ticket=t' } }
  if (path.endsWith('/tickets')) return { status: 200, body: { url: 'https://game.loki-console.com/checkers?ticket=j' } }
  return { status: 404 }
}

describe('GamePage', () => {
  it('shows the how-to-play line under the title', async () => {
    handler = signedIn
    renderPage()
    const h1 = await screen.findByRole('heading', { level: 1, name: 'Checkers' })
    const p = screen.getByText(SYNOPSIS.Checkers)
    expect(p.tagName).toBe('P')
    expect(p.className).toBe('v2-synopsis')
    expect(h1.parentElement?.nextElementSibling).toBe(p)
  })

  it('the URL names the game, not a UUID: old id links move to the friendly name', async () => {
    handler = (path, init) => (path === '/games/g1' ? { status: 200, body: game } : signedIn(path, init))
    renderPage('/games/g1')
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/games/checkers'))
    expect(await screen.findByRole('heading', { name: 'Checkers' })).toBeTruthy()
  })

  it('the share link /g/<slug> shows the game page and stays put (a454b089)', async () => {
    handler = signedIn
    renderPage('/g/checkers')
    expect(await screen.findByRole('heading', { level: 1, name: 'Checkers' })).toBeTruthy()
    expect(screen.getByTestId('where').textContent).toBe('/g/checkers')
  })

  it('order: header (name + Share icon far right) -> synopsis -> Create game -> match list', async () => {
    handler = signedIn
    renderPage()
    const h1 = await screen.findByRole('heading', { level: 1, name: 'Checkers' })
    const header = h1.parentElement!
    const share = screen.getByRole('button', { name: 'Share' })
    expect(share.getAttribute('title')).toBe('Share')
    expect(share.querySelector('svg[data-testid="share-icon"]')).toBeTruthy()
    expect(share.querySelectorAll('svg circle').length).toBe(3)
    expect(share.querySelectorAll('svg line').length).toBe(2)
    expect(share.textContent).toBe('')
    expect(share.className).toContain('v2-icon-btn')
    // the Share icon is the last control in the header row
    const controls = [...header.querySelectorAll('button')]
    expect(controls[controls.length - 1]).toBe(share)
    const create = screen.getByRole('button', { name: 'Create game' })
    expect(header.contains(create)).toBe(false)
    const synopsisP = screen.getByText(SYNOPSIS.Checkers)
    const list = screen.getByRole('list', { name: 'Sessions' })
    const before = (a: Node, b: Node) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)
    expect(before(header, synopsisP)).toBe(true)
    expect(before(synopsisP, create)).toBe(true)
    expect(before(create, list)).toBe(true)
    expect(synopsisP.nextElementSibling?.contains(create)).toBe(true)
  })

  it('the create form opens in the same spot, above the match list', async () => {
    handler = signedIn
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Create game' }))
    const form = await screen.findByRole('form', { name: 'Create game' })
    expect(screen.getByText(SYNOPSIS.Checkers).nextElementSibling).toBe(form)
    expect(!!(form.compareDocumentPosition(screen.getByRole('list', { name: 'Sessions' })) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true)
  })

  it('phone (360 px) CSS: actions stay on the name row, name wraps, icons >= 40 px, Give feedback compact < 480 px', () => {
    // @ts-ignore: Node global (vitest runs in Node)
    const css: string = readFileSync(`${process.cwd()}/src/index.css`, 'utf8')
    const rule = (sel: string, src = css) => src.match(new RegExp(`\\${sel}\\s*\\{([^}]*)\\}`))?.[1] ?? ''
    expect(rule('.v2-game-head')).toContain('flex-wrap: nowrap')
    expect(rule('.v2-game-name')).toMatch(/flex: 1 1 auto;.*min-width: 0;.*overflow-wrap: anywhere/s)
    expect(rule('.v2-head-actions')).toMatch(/flex-wrap: nowrap/)
    expect(rule('.v2-head-actions')).toMatch(/flex: 0 0 auto/)
    expect(rule('.v2-icon-btn')).toMatch(/min-width: 40px;.*min-height: 40px/s)
    expect(rule('.v2-share-pop')).toMatch(/position: absolute/)
    expect(rule('.v2-share-box')).toMatch(/max-width: calc\(100vw - 4rem\)/)
    expect(rule('.v2-share-box.v2-share-pop')).toMatch(/width: min\(22rem, calc\(100vw - 4rem\)\)/)
    expect(rule('.v2-fb-icon')).toMatch(/display: none/)
    const phone = css.slice(css.indexOf('@media (max-width: 480px) {\n  .v2-fb-text'))
    expect(phone.length).toBeGreaterThan(0)
    expect(rule('.v2-fb-text', phone)).toMatch(/display: none/)
    expect(rule('.v2-fb-icon', phone)).toMatch(/display: block/)
    expect(rule('.v2-fb-btn', phone)).toMatch(/min-width: 40px;.*min-height: 40px/s)
  })

  it('Give feedback keeps its name as aria-label/title and carries the phone icon; actions sit in the name row', async () => {
    handler = signedIn
    renderPage()
    const h1 = await screen.findByRole('heading', { level: 1, name: 'Checkers' })
    const fb = screen.getByRole('button', { name: 'Give feedback' })
    expect(fb.getAttribute('title')).toBe('Give feedback')
    expect(fb.querySelector('[data-testid="feedback-icon"]')).toBeTruthy()
    expect(h1.parentElement!.contains(fb)).toBe(true)
    expect(h1.parentElement!.contains(screen.getByRole('button', { name: 'Share' }))).toBe(true)
  })

  it('Give feedback opens the form for this game and sends game feedback', async () => {
    const base = signedIn
    handler = (path, init) => (path === '/feedback' ? { status: 201, body: { id: 'f1' } } : base(path, init))
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Give feedback' }))
    fireEvent.change(await screen.findByLabelText('Feedback'), { target: { value: 'Flying kings' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send feedback' }))
    expect(await screen.findByText('Thanks, A! We read every one. Send another?')).toBeTruthy()
    // The form stays open (feedback 86731e4c): empty textarea, Cancel still there.
    expect((screen.getByLabelText('Feedback') as HTMLTextAreaElement).value).toBe('')
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy()
    expect(calls.find((c) => c.path === '/feedback')?.body).toEqual({ kind: 'game', body: 'Flying kings', game_name: 'Checkers' })
  })

  it('Give feedback without a name shows one name prompt, then the form once a name is picked', async () => {
    let named = false
    handler = (path, init) => {
      if (path === '/identity/me') return named ? { status: 200, body: { identity_id: 'b', name: 'Bo', kind: 'alias' } } : { status: 204 }
      if (path === '/identity/alias') { named = true; return { status: 201, body: { identity_id: 'b', name: 'Bo', kind: 'alias' } } }
      return signedIn(path, init)
    }
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Give feedback' }))
    expect(await screen.findByText('Pick a name above first, so we can credit you.')).toBeTruthy()
    expect(screen.getAllByRole('form', { name: 'Pick a name' })).toHaveLength(1)
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Bo' } })
    fireEvent.click(screen.getByRole('button', { name: 'Play as this name' }))
    expect(await screen.findByLabelText('Feedback')).toBeTruthy()
    expect(screen.queryAllByRole('form', { name: 'Pick a name' })).toHaveLength(0)
  })

  it('shows Join on the open session and (Full) + Watch on the full one', async () => {
    handler = signedIn
    renderPage()
    const rows = await screen.findAllByTestId('session')
    expect(rows[0].textContent).toContain('Join')
    expect(rows[1].textContent).toContain('(Full)')
    expect(rows[1].textContent).not.toContain('Join')
    expect(rows[1].textContent).toContain('Watch')
  })

  it('Join asks for a player ticket and follows the connection URL', async () => {
    handler = signedIn
    renderPage()
    const rows = await screen.findAllByTestId('session')
    fireEvent.click(rows[0].querySelector('button')!)
    await waitFor(() => expect(assign).toHaveBeenCalledWith('https://game.loki-console.com/checkers?ticket=j'))
    expect(calls.find((c) => c.path === '/sessions/s1/tickets')?.body).toEqual({ role: 'player' })
  })

  it("your match (spec §15): You're in this game + Rejoin, asking only for your own seat; others get neither", async () => {
    const mine = { ...game.sessions[1], session_id: 's2', you_are_in: true,
      actions: { rejoin: true, resume: true, join: false, watch: true, full: true } }
    handler = (path, init) => path === '/games/checkers'
      ? { status: 200, body: { ...game, sessions: [game.sessions[0], mine] } } : signedIn(path, init)
    renderPage()
    const rows = await screen.findAllByTestId('session')
    expect(rows[0].querySelector('[data-testid="you-are-in"]')).toBeNull()
    expect(rows[0].textContent).not.toContain('Rejoin')
    expect(rows[1].querySelector('[data-testid="you-are-in"]')?.textContent).toBe("You're in this game")
    expect(rows[1].textContent).not.toContain('(Full)')
    const rejoin = rows[1].querySelector('button')!
    expect(rejoin.textContent).toBe('Rejoin')
    fireEvent.click(rejoin)
    await waitFor(() => expect(assign).toHaveBeenCalledWith('https://game.loki-console.com/checkers?ticket=j'))
    expect(calls.find((c) => c.path === '/sessions/s2/tickets')?.body).toEqual({ role: 'player', intent: 'rejoin' })
  })

  it('still playing in another tab (connected): the chip and "Playing", no Rejoin', async () => {
    const mine = { ...game.sessions[1], session_id: 's2', you_are_in: true, connected: true,
      actions: { rejoin: false, resume: false, join: false, watch: true, full: false } }
    handler = (path, init) => path === '/games/checkers'
      ? { status: 200, body: { ...game, sessions: [mine] } } : signedIn(path, init)
    renderPage()
    const row = await screen.findByTestId('session')
    expect(row.querySelector('[data-testid="you-are-in"]')?.textContent).toBe("You're in this game")
    expect(row.textContent).toContain('Playing')
    expect(screen.queryByRole('button', { name: 'Rejoin' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Join' })).toBeNull()
  })

  it('Rejoin refused (not yours any more) shows the reason', async () => {
    const mine = { ...game.sessions[1], you_are_in: true, actions: { rejoin: true, resume: true, join: false, watch: true, full: true } }
    handler = (path, init) => path === '/games/checkers' ? { status: 200, body: { ...game, sessions: [mine] } }
      : path.endsWith('/tickets') ? { status: 409, body: { error: "You're not in this game." } } : signedIn(path, init)
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Rejoin' }))
    expect((await screen.findByRole('alert')).textContent).toBe("You're not in this game.")
    expect(assign).not.toHaveBeenCalled()
  })

  it('the 3 s game poll pauses while the tab is hidden (P3)', async () => {
    handler = signedIn
    const { qc } = renderPageWithClient()
    await screen.findAllByTestId('session')
    const q = qc.getQueryCache().find({ queryKey: ['v2', 'game', 'checkers'] })!
    expect((q.options as { refetchInterval?: unknown }).refetchInterval).toBe(3000)
    expect((q.options as { refetchIntervalInBackground?: unknown }).refetchIntervalInBackground).toBe(false)
  })

  it('Create with Allow watchers unticked sends watchers_allowed false', async () => {
    handler = signedIn
    renderPage()
    fireEvent.click(await screen.findByText('Create game'))
    fireEvent.click(screen.getByLabelText('Allow watchers'))
    expect(screen.queryByText('Start')).toBeNull() // it opens a lobby; the game's host starts it there
    fireEvent.click(screen.getByText('Create'))
    await waitFor(() => expect(assign).toHaveBeenCalledWith('https://game.loki-console.com/checkers?ticket=t'))
    expect(calls.find((c) => c.path === '/games/g1/sessions')?.body).toEqual({ settings: {}, watchers_allowed: false })
  })

  it('without a name: alias prompt, Create and Join disabled, Watch allowed', async () => {
    handler = (path, init) => (path === '/identity/me' ? { status: 204 } : signedIn(path, init))
    renderPage()
    expect(await screen.findByText('Pick a name to play')).toBeTruthy()
    expect((screen.getByText('Create game') as HTMLButtonElement).disabled).toBe(true)
    const rows = await screen.findAllByTestId('session')
    const join = [...rows[0].querySelectorAll('button')].find((b) => b.textContent === 'Join')!
    expect(join.disabled).toBe(true)
    const watch = [...rows[0].querySelectorAll('button')].find((b) => b.textContent === 'Watch')!
    expect(watch.disabled).toBe(false)
  })

  it('shows the matchmaker refusal (race for the last seat)', async () => {
    handler = (path, init) => (path.endsWith('/tickets') ? { status: 409, body: { detail: 'This session is full.' } } : signedIn(path, init))
    renderPage()
    const rows = await screen.findAllByTestId('session')
    fireEvent.click(rows[0].querySelector('button')!)
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', 'This session is full.')
  })
})

describe('the roster', () => {
  it('shows who is in each session, so you can pick a specific game', async () => {
    handler = signedIn
    renderPage()
    const rows = await screen.findAllByTestId('session')
    expect(rows[0].querySelector('[data-testid="roster"]')?.textContent).toContain('Hosty')
  })
  it('summarises settings', async () => {
    const { settingsSummary } = await import('./GamePage')
    expect(settingsSummary([{ key: 'seats', type: 'number', label: 'Seats (players pick a side)' }], { seats: 4 })).toEqual(['Seats: 4'])
  })

  it("a value the label explains ('0 = ...') shows its meaning, not a bare 0 (Chonk kill limit)", async () => {
    const { settingsSummary } = await import('./GamePage')
    const schema = [{ key: 'kill_limit', type: 'number' as const, label: 'Team kills to win (0 = 10 + 10 per seat a side)' }]
    expect(settingsSummary(schema, { kill_limit: 0 })).toEqual(['Team kills to win: auto (10 + 10 per seat a side)'])
    expect(settingsSummary(schema, { kill_limit: 30 })).toEqual(['Team kills to win: 30'])
  })
})

describe('Share and Invite', () => {
  const writeText = vi.fn(async (_: string) => {})
  beforeEach(() => {
    writeText.mockClear()
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
  })
  afterEach(() => {
    delete (navigator as unknown as Record<string, unknown>).clipboard
    delete (navigator as unknown as Record<string, unknown>).share
  })
  const origin = () => window.location.origin

  it('Share next to the game name copies the game link, then says Link copied', async () => {
    handler = signedIn
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Share' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(`${origin()}/g/checkers`))
    expect((await screen.findByRole('status')).textContent).toBe('Link copied')
  })

  it('every waiting / in-progress row has Invite with its /join link; Join stays the first button', async () => {
    handler = signedIn
    renderPage()
    const rows = await screen.findAllByTestId('session')
    expect(rows[0].querySelector('button')?.textContent).toBe('Join')
    const invite = (row: HTMLElement) => [...row.querySelectorAll('button')].find((b) => b.textContent === 'Invite')
    expect(invite(rows[0])).toBeTruthy()
    expect(invite(rows[1])).toBeTruthy()
    fireEvent.click(invite(rows[1])!)
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(`${origin()}/g/checkers/join/s2`))
  })

  it('desktop (fine pointer) copies even though the browser has a share sheet', async () => {
    const share = vi.fn(async () => {})
    Object.defineProperty(navigator, 'share', { value: share, configurable: true })
    vi.stubGlobal('matchMedia', () => ({ matches: false }))
    handler = signedIn
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Share' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(`${origin()}/g/checkers`))
    expect((await screen.findByRole('status')).textContent).toBe('Link copied')
    expect(share).not.toHaveBeenCalled()
  })

  it('touch device: uses the share sheet, titled with the game name as plain text', async () => {
    const share = vi.fn(async () => {})
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === '(pointer: coarse)' }))
    Object.defineProperty(navigator, 'share', { value: share, configurable: true })
    handler = (path, init) =>
      path === '/games/checkers' ? { status: 200, body: { ...game, name: '<img src=x onerror=alert(1)>' } } : signedIn(path, init)
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Share' }))
    await waitFor(() => expect(share).toHaveBeenCalledWith({ title: 'Play <img src=x onerror=alert(1)> on Nexin', url: `${origin()}/g/checkers` }))
    expect(writeText).not.toHaveBeenCalled()
    expect(document.querySelector('img')).toBeNull()
  })

  it('clipboard blocked: shows the link in a box to copy by hand', async () => {
    writeText.mockRejectedValueOnce(new Error('denied'))
    handler = signedIn
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Share' }))
    expect(((await screen.findByLabelText('Share link')) as HTMLInputElement).value).toBe(`${origin()}/g/checkers`)
  })

  it('no Invite on singleton worlds or finished matches (Share still there)', async () => {
    handler = (path, init) =>
      path === '/games/checkers'
        ? { status: 200, body: { ...game, mode: 'singleton', sessions: [game.sessions[0]] } }
        : signedIn(path, init)
    renderPage()
    await screen.findAllByTestId('session')
    expect(screen.queryByRole('button', { name: 'Invite' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Share' })).toBeTruthy()
    cleanup()
    handler = (path, init) =>
      path === '/games/checkers'
        ? { status: 200, body: { ...game, sessions: [{ ...game.sessions[1], state: 'complete' }] } }
        : signedIn(path, init)
    renderPage()
    await screen.findAllByTestId('session')
    expect(screen.queryByRole('button', { name: 'Invite' })).toBeNull()
  })
  it('lobby-capable game: Create opens the launcher lobby, not the game', async () => {
    handler = (path, init) => (path === '/games/g1/sessions' ? { status: 201, body: { lobby_id: 'l-new' } } : signedIn(path, init))
    renderPage()
    fireEvent.click(await screen.findByText('Create game'))
    fireEvent.click(screen.getByText('Create'))
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/join/l-new'))
    expect(assign).not.toHaveBeenCalled()
  })

  it('lobbies show as "Lobby n/m" rows whose Join goes to the lobby; old games show none', async () => {
    const withLobby = { ...game, sessions: [], lobbies: [
      { lobby_id: 'l1', state: 'open', settings: {}, players: { count: 1, max: 2 }, host: 'Hosty' },
      { lobby_id: 'l2', state: 'starting', settings: {}, players: { count: 2, max: 2 }, host: 'Zed' },
    ] }
    handler = (path, init) => (path === '/games/checkers' ? { status: 200, body: withLobby } : signedIn(path, init))
    renderPage()
    const rows = await screen.findAllByTestId('lobby-row')
    expect(rows.map((r) => r.textContent)).toEqual(['Lobby 1/2👑 HostyJoin', 'Starting…👑 ZedJoin'])
    expect(screen.queryByText('No games yet. Create one!')).toBeNull()
    expect(rows[0].querySelector('[aria-label="Invite"]')).toBeNull()
    fireEvent.click([...rows[0].querySelectorAll('button')].find((b) => b.textContent === 'Join')!)
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/join/l1'))
    cleanup()
    handler = signedIn
    renderPage()
    await screen.findAllByTestId('session')
    expect(screen.queryByTestId('lobby-row')).toBeNull()
  })
})

describe('the create form is one table (feedback d22db96f, 5e88043a)', () => {
  const schema = [
    { key: 'mode', type: 'choice', label: 'Mode', choices: ['capture the flag', 'deathmatch'], default: 'capture the flag', help: 'Line one.\nLine two.' },
    { key: 'powerups', type: 'boolean', label: 'Power-ups', default: false, help: 'Boosts near the middle.' },
    { key: 'wait', type: 'number', label: 'Respawn wait', unit: 'seconds', min: 0, max: 30, default: 5 },
    { key: 'old', type: 'number', label: 'Time limit (minutes; then a draw)', min: 5, max: 60, default: 20 }, // an older release
  ]
  const open = async () => {
    handler = (path, init) => path === '/games/checkers'
      ? { status: 200, body: { ...game, settings_schema: schema } } : signedIn(path, init)
    renderPage()
    fireEvent.click(await screen.findByText('Create game'))
    return [...screen.getByRole('table').querySelectorAll('tr')]
  }

  it('label left, value right, on every row; no parenthesis anywhere', async () => {
    const rows = await open()
    expect(rows.map((r) => r.querySelector('th label')!.textContent))
      .toEqual(['Mode', 'Power-ups', 'Respawn wait', 'Time limit', 'Allow watchers'])
    for (const r of rows) {
      expect(r.children.length).toBe(2)
      expect(r.querySelector('td')!.querySelectorAll('input, select').length).toBe(1)
      expect(r.querySelector('th')!.querySelector('input, select')).toBeNull()
    }
    expect(screen.getByRole('table').textContent).not.toMatch(/[()]/)
    expect(rows[2].querySelector('td')!.textContent).toBe('seconds')
    expect(screen.getByRole('option', { name: 'Capture the flag' })).toHaveProperty('value', 'capture the flag')
  })

  it('explanations are tooltips, tied to their control', async () => {
    const rows = await open()
    const tips = rows.map((r) => r.querySelector('[role="tooltip"]')?.textContent)
    expect(tips).toEqual(['Line one.\nLine two.', 'Boosts near the middle.', undefined, 'Minutes; then a draw', undefined])
    expect(screen.getByLabelText('Mode').getAttribute('aria-describedby')).toBe(rows[0].querySelector('[role="tooltip"]')!.id)
    expect(screen.getByRole('button', { name: 'About Mode' }).getAttribute('type')).toBe('button') // never submits
  })

  it('Power-ups is a checkbox set before Create, and Create sends it', async () => {
    await open()
    const box = screen.getByLabelText('Power-ups') as HTMLInputElement
    expect([box.type, box.checked]).toEqual(['checkbox', false])
    fireEvent.click(box)
    fireEvent.click(screen.getByText('Create'))
    await waitFor(() => expect(calls.find((c) => c.path === '/games/g1/sessions')?.body).toEqual({
      settings: { mode: 'capture the flag', powerups: true, wait: 5, old: 20 }, watchers_allowed: true }))
  })

  it('the summary uses the same names, with units and what 0 means', async () => {
    const { settingsSummary } = await import('./GamePage')
    expect(settingsSummary([
      { key: 'a', type: 'number', label: 'Time limit', unit: 'minutes' },
      { key: 'b', type: 'number', label: 'Blinds go up every', unit: 'minutes', zero: 'never' },
      { key: 'c', type: 'choice', label: 'Bot skill' },
      { key: 'd', type: 'boolean', label: 'Power-ups' },
    ], { a: 20, b: 0, c: 'hard', d: true })).toEqual(['Time limit: 20 minutes', 'Blinds go up every: never', 'Bot skill: Hard', 'Power-ups: yes'])
  })
})
