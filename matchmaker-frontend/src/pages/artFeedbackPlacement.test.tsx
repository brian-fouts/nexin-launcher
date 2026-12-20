// @vitest-environment jsdom
// §12b: "Feedback on this" sits at the bottom of each art page's side column (Crowd: under its control row; Sounds: in
// the stage panel with the sound, owner 2026-12-20), open or
// closed, and never inside the view (owner rule: the play/view area stays clear).
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// the 3D scenes can't run in jsdom: the pages show their "Could not start 3D" line instead
const noScene = class { constructor() { throw new Error('no WebGL in jsdom') } }
vi.mock('./menagerieScene', () => ({ MenagerieScene: noScene }))
vi.mock('./crowdScene', () => ({ CrowdScene: noScene }))
vi.mock('./terrainScene', () => ({ TerrainScene: noScene }))
vi.mock('./strongholdScene', () => ({ StrongholdScene: noScene }))
vi.mock('./effectsScene', () => ({ EffectsScene: noScene }))
import Menagerie from './Menagerie'
import Crowd from './Crowd'
import Terrain from './Terrain'
import Stronghold from './Stronghold'
import Effects from './Effects'
import Sounds from './Sounds'
import { SOUNDS } from './soundsLogic'

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => url.endsWith('/identity/me')
    ? new Response(JSON.stringify({ identity_id: 'a1', name: 'Ann', kind: 'alias' }), { status: 200 })
    : new Response('{}', { status: 404 })))
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

async function show(Page: () => React.ReactElement, path: string) {
  window.history.replaceState(null, '', path)
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const r = render(<QueryClientProvider client={qc}><MemoryRouter><Page /></MemoryRouter></QueryClientProvider>)
  await act(async () => { await new Promise((res) => setTimeout(res, 0)) })
  return r
}

const SIDE_PAGES: [string, () => React.ReactElement, string][] = [
  ['Menagerie', Menagerie, '/menagerie/fang-soldier-pike'],
  ['Terrain', Terrain, '/terrain'],
  ['Stronghold', Stronghold, '/stronghold'],
  ['Effects', Effects, '/effects'],
]

describe('Feedback on this: where it sits', () => {
  for (const [name, Page, path] of SIDE_PAGES) {
    it(`${name}: last in the side column, after the list, never in the view (closed and open)`, async () => {
      const { container } = await show(Page, path)
      const check = () => {
        const block = screen.getByTestId('art-feedback')
        const side = block.parentElement!
        expect(side.matches('.mng-body > aside.mng-side')).toBe(true)
        expect(side.lastElementChild).toBe(block)
        expect(block.previousElementSibling?.classList.contains('mng-list')).toBe(true)
        expect(block.closest('.mng-view')).toBeNull()
        expect(container.querySelector('.mng-view [data-testid="art-feedback"], .mng-view form')).toBeNull()
      }
      check()
      fireEvent.click(screen.getByRole('button', { name: 'Feedback on this' }))
      await screen.findByLabelText('Feedback')
      check()
    })
  }

  it('Sounds: in the stage panel with the sound (owner 2026-12-20), never in the side list', async () => {
    // a small fixture: the full catalogue (~170 rows) is slow in jsdom and covered by Sounds.test.tsx
    const { container } = await show(() => <Sounds sounds={SOUNDS.slice(0, 6)} />, '/sounds')
    const block = screen.getByTestId('art-feedback')
    expect(block.closest('[data-testid="snd-panel"]')).toBeTruthy()
    expect(container.querySelector('.mng-side [data-testid="art-feedback"]')).toBeNull()
  })

  it('Crowd: right after its control row, outside the view', async () => {
    await show(Crowd, '/crowd')
    const block = screen.getByTestId('art-feedback')
    expect(block.previousElementSibling?.classList.contains('mng-detail')).toBe(true)
    expect(block.parentElement?.classList.contains('mng-stage')).toBe(true)
    expect(block.closest('.mng-view')).toBeNull()
  })
})
