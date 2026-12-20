// @vitest-environment jsdom
// Approve on flagged art (owner 2026-12-20): only for staff, only on a flagged item, in the name line above the view
// (never in it), and a press approves exactly the item showing.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ApproveButton, { isApproved } from './ApproveButton'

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
let staff = true
let waiting: { art_page: string; art_item: string }[] = []
beforeEach(() => {
  staff = true
  waiting = []
  fetchSpy = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith('/identity/me')) return new Response(JSON.stringify({ identity_id: 'alias-1', name: 'Owner', kind: 'alias', ...(staff ? { staff: true } : {}) }), { status: 200 })
    if (url.endsWith('/art/approvals')) return new Response(JSON.stringify(waiting), { status: 200 })
    if (url.endsWith('/art/approve') && init?.method === 'POST') return new Response(JSON.stringify({ id: 'x', created: true }), { status: 201 })
    return new Response('{}', { status: 404 })
  })
  vi.stubGlobal('fetch', fetchSpy)
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

async function show(el: React.ReactElement, path = '/') {
  window.history.replaceState(null, '', path)
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const r = render(<QueryClientProvider client={qc}><MemoryRouter>{el}</MemoryRouter></QueryClientProvider>)
  await act(async () => { await new Promise((res) => setTimeout(res, 0)) })
  await act(async () => { await new Promise((res) => setTimeout(res, 0)) })
  return r
}
const posted = () => fetchSpy.mock.calls.filter(([u, i]) => String(u).endsWith('/art/approve') && i?.method === 'POST')
  .map(([, i]) => JSON.parse(i.body))

describe('ApproveButton', () => {
  it('staff + flagged: "Approve", a press sends page and item, then "Approved"', async () => {
    await show(<ApproveButton page="menagerie" item="Fang-Vampire" flagged />)
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }))
    await act(async () => { await new Promise((res) => setTimeout(res, 0)) })
    expect(posted()).toEqual([{ art_page: 'menagerie', art_item: 'fang-vampire' }])
    expect(screen.getByRole('button', { name: '✓ Approved' })).toHaveProperty('disabled', true)
  })

  it('not flagged, or not staff: no button', async () => {
    await show(<ApproveButton page="effects" item="burn" flagged={false} />)
    expect(screen.queryByTestId('approve')).toBeNull()
    cleanup()
    staff = false
    await show(<ApproveButton page="effects" item="burn" flagged />)
    expect(screen.queryByTestId('approve')).toBeNull()
    expect(fetchSpy.mock.calls.some(([u]) => String(u).endsWith('/art/approvals'))).toBe(false)
  })

  it('already waiting on the server: shows Approved without a press', async () => {
    waiting = [{ art_page: 'sounds', art_item: 'arcade.anvil' }]
    await show(<ApproveButton page="sounds" item="arcade.anvil" flagged />)
    expect(await screen.findByRole('button', { name: '✓ Approved' })).toBeTruthy()
  })

  it('isApproved matches page and the server-charset item', () => {
    const list = [{ art_page: 'terrain', art_item: 'fang-woods' }]
    expect(isApproved(list, 'terrain', 'Fang Woods')).toBe(true)
    expect(isApproved(list, 'stronghold', 'fang-woods')).toBe(false)
    expect(isApproved(undefined, 'terrain', 'fang-woods')).toBe(false)
  })
})

describe('Approve on the art pages: in the name line above the view, for the flagged item showing', () => {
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
        await act(async () => { await new Promise((res) => setTimeout(res, 0)) })
        expect(posted()[0].art_page).toBe(name.toLowerCase())
      }
    })
  }
})
