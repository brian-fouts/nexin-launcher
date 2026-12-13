// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const exchange = vi.fn()
vi.mock('../api/client', () => ({ api: { auth: { discordExchange: (c: string, s: string) => exchange(c, s) } } }))
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ setUserFromResponse: () => {} }) }))
import DiscordCallback from './DiscordCallback'

const SID = '0b6f2a52-6d1e-4c43-9a51-3c2f1e0d9a7b'

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>
}

function renderCallback() {
  window.history.replaceState(null, '', '/discord-callback?code=c&state=s')
  return render(
    <MemoryRouter initialEntries={['/discord-callback?code=c&state=s']}>
      <Routes>
        <Route path="/discord-callback" element={<DiscordCallback />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('DiscordCallback return-to (S6)', () => {
  beforeEach(() => {
    sessionStorage.clear()
    exchange.mockReset().mockResolvedValue({ user: {} })
  })
  afterEach(cleanup)

  it('goes back to the remembered invite page, then forgets it', async () => {
    sessionStorage.setItem('nexin.returnTo', `/join/${SID}`)
    renderCallback()
    expect((await screen.findByTestId('where')).textContent).toBe(`/join/${SID}`)
    expect(sessionStorage.getItem('nexin.returnTo')).toBeNull()
    expect(exchange).toHaveBeenCalledWith('c', 's')
  })

  it('goes back to a game page', async () => {
    sessionStorage.setItem('nexin.returnTo', '/games/g1')
    renderCallback()
    expect((await screen.findByTestId('where')).textContent).toBe('/games/g1')
  })

  it('ignores a tampered value and lands on /', async () => {
    sessionStorage.setItem('nexin.returnTo', '//evil.com')
    renderCallback()
    expect((await screen.findByTestId('where')).textContent).toBe('/')
    expect(sessionStorage.getItem('nexin.returnTo')).toBeNull()
  })
})
