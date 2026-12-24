// @vitest-environment jsdom
// Approve on flagged art (owner 2026-12-20): for every visitor (the site has no authentication), only on a flagged
// item, in the name line above the view (never in it). A press notes exactly the item showing and never claims the
// flag is cleared: the owner decides in session.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../v2/api'
import ApproveButton, { approveError } from './ApproveButton'

const noScene = class { constructor() { throw new Error('no WebGL in jsdom') } }
vi.mock('../pages/menagerieScene', () => ({ MenagerieScene: noScene }))
vi.mock('../pages/terrainScene', () => ({ TerrainScene: noScene }))
vi.mock('../pages/strongholdScene', () => ({ StrongholdScene: noScene }))
vi.mock('../pages/effectsScene', () => ({ EffectsScene: noScene }))
import Menagerie from '../pages/Menagerie'
import Terrain from '../pages/Terrain'
import Stronghold from '../pages/Stronghold'
import Effects from '../pages/Effects'

let fetchSpy: ReturnType<typeof vi.fn>
let named = true
let approveStatus = 201
beforeEach(() => {
  named = true
  approveStatus = 201
  fetchSpy = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith('/identity/me')) return named
      ? new Response(JSON.stringify({ identity_id: 'alias-1', name: 'Ann', kind: 'alias' }), { status: 200 })
      : new Response(null, { status: 204 })
    if (url.endsWith('/art/approve') && init?.method === 'POST') {
      return new Response(JSON.stringify(approveStatus < 300 ? { id: 'x', created: true } : { detail: 'Pick a name first.' }), { status: approveStatus })
    }
    return new Response('{}', { status: 404 })
  })
  vi.stubGlobal('fetch', fetchSpy)
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

const tick = () => act(async () => { await new Promise((res) => setTimeout(res, 0)) })
async function show(el: React.ReactElement, path = '/') {
  window.history.replaceState(null, '', path)
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  const r = render(<QueryClientProvider client={qc}><MemoryRouter>{el}</MemoryRouter></QueryClientProvider>)
  await tick()
  await tick()
  return { ...r, qc }
}
const posted = () => fetchSpy.mock.calls.filter(([u, i]) => String(u).endsWith('/art/approve') && i?.method === 'POST')
  .map(([, i]) => JSON.parse(i.body))

describe('ApproveButton', () => {
  it('any visitor + flagged: "Approve", a press sends page and item, then "Approved — noted"', async () => {
    await show(<ApproveButton page="menagerie" item="Fang-Vampire" flagged />)
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }))
    await tick()
    expect(posted()).toEqual([{ art_page: 'menagerie', art_item: 'fang-vampire' }])
    const done = screen.getByRole('button', { name: '✓ Approved — noted' })
    expect(done).toHaveProperty('disabled', true)
    expect(done.getAttribute('title')).not.toMatch(/clears|cleared|goes with/i)
  })

  it('not flagged: no button; never reads an approvals list', async () => {
    await show(<ApproveButton page="effects" item="burn" flagged={false} />)
    expect(screen.queryByTestId('approve')).toBeNull()
    cleanup()
    await show(<ApproveButton page="effects" item="burn" flagged />)
    expect(screen.getByTestId('approve')).toBeTruthy()
    expect(fetchSpy.mock.calls.some(([u]) => String(u).includes('/art/approvals'))).toBe(false)
  })

  it('a visitor with no name sees the button; a press says to pick a name first', async () => {
    named = false
    approveStatus = 401
    await show(<ApproveButton page="terrain" item="fang-woods" flagged />)
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }))
    await tick()
    expect(screen.getByRole('status').textContent).toBe('Pick a name in Feedback first')
    expect(screen.getByRole('button', { name: 'Approve' })).toHaveProperty('disabled', false)
  })

  it('a different item showing in the same slot starts fresh', async () => {
    const { rerender, qc } = await show(<ApproveButton page="menagerie" item="fang-vampire" flagged />)
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }))
    await tick()
    expect(screen.getByRole('button', { name: '✓ Approved — noted' })).toBeTruthy()
    rerender(<QueryClientProvider client={qc}><MemoryRouter><ApproveButton page="menagerie" item="fang-wraith" flagged /></MemoryRouter></QueryClientProvider>)
    expect(screen.getByRole('button', { name: 'Approve' })).toBeTruthy()
  })

  it('approveError words', () => {
    expect(approveError(new ApiError(401, 'x'))).toBe('Pick a name in Feedback first')
    expect(approveError(new ApiError(429, 'x'))).toBe('Too many, try again in a minute')
    expect(approveError(new Error('x'))).toBe('Could not send')
  })
})

describe('Approve on the art pages: in the name line above the view, for the flagged item showing, any visitor', () => {
  const PAGES: [string, () => React.ReactElement, string][] = [
    ['Menagerie', Menagerie, '/menagerie'], ['Terrain', Terrain, '/terrain'],
    ['Stronghold', Stronghold, '/stronghold'], ['Effects', Effects, '/effects'],
  ]
  for (const [name, Page, path] of PAGES) {
    it(name, async () => {
      const { container } = await show(<Page />, path)
      const title = screen.getByTestId('mng-title')
      const flagged = !!title.querySelector('.mng-flag')
      expect(!!title.querySelector('[data-testid="approve"]'), `${name} flagged=${flagged}`).toBe(flagged)
      expect(container.querySelector('.mng-view [data-testid="approve"]')).toBeNull()
      if (flagged) {
        fireEvent.click(screen.getByRole('button', { name: 'Approve' }))
        await tick()
        expect(posted()[0].art_page).toBe(name.toLowerCase())
      }
    })
  }
})
