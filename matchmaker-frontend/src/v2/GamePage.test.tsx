// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import GamePage from './GamePage'

const game = {
  game_id: 'g1', name: 'Checkers', mode: 'creatable', players: { min: 2, max: 2 }, watchers: { max: 10 },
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

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/games/g1']}>
        <Routes><Route path="/games/:gameId" element={<GamePage />} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const signedIn: Handler = (path) => {
  if (path === '/identity/me') return { status: 200, body: { identity_id: 'a', name: 'A', kind: 'alias' } }
  if (path === '/games/g1') return { status: 200, body: game }
  if (path === '/games/g1/sessions') return { status: 201, body: { session_id: 's3', url: 'https://game.loki-console.com/checkers?ticket=t' } }
  if (path.endsWith('/tickets')) return { status: 200, body: { url: 'https://game.loki-console.com/checkers?ticket=j' } }
  return { status: 404 }
}

describe('GamePage', () => {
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
    expect(settingsSummary([{ key: 'seats', label: 'Seats (players pick a side)' }], { seats: 4 })).toEqual(['Seats: 4'])
  })
})
