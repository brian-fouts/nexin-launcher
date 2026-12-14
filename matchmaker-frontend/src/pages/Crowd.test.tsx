// @vitest-environment jsdom
// The Crowd page's ?only=<id> filter (OW16): only that kind is built; an unknown or hostile id builds the full crowd
// and never shows the param on the page.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Creature } from './menagerieLogic'

const built: { count: number; cast: readonly Creature[] }[] = []
const scenes: { fire: boolean }[] = []
vi.mock('./crowdScene', () => ({
  CrowdScene: class {
    fire = false
    onStats: (s: unknown) => void = () => {}
    constructor() { scenes.push(this) }
    async build(count: number, _d: string, _s: boolean, _p: unknown, cast: readonly Creature[]) { built.push({ count, cast }); return true }
    dispose() {}
  },
}))
import Crowd from './Crowd'
import { crowdRoster } from './crowdLogic'
import { CHARACTERS } from './menagerieLogic'

const ROSTER = crowdRoster(CHARACTERS)

async function open(search: string) {
  window.history.replaceState(null, '', '/crowd' + search)
  built.length = 0; scenes.length = 0
  const r = render(<Crowd />)
  await act(async () => { await new Promise((res) => setTimeout(res, 0)) })
  await vi.waitFor(() => expect(built.length).toBeGreaterThan(0))
  return r
}

describe('Crowd ?only=<id> (OW16)', () => {
  afterEach(() => cleanup())

  it('builds 100 of only that kind and shows its roster name in the picker', async () => {
    await open('?only=gunner')
    expect(built[0].count).toBe(100)
    expect(built[0].cast.map((c) => c.id)).toEqual(['gunner'])
    const sel = screen.getByTestId('crowd-only') as HTMLSelectElement
    expect(sel.value).toBe('gunner')
    expect(sel.selectedOptions[0].textContent).toBe('Gunner')
  })

  it('an unknown id builds the full crowd', async () => {
    await open('?only=nobody')
    expect(built[0].cast.map((c) => c.id)).toEqual(ROSTER.map((c) => c.id))
    expect((screen.getByTestId('crowd-only') as HTMLSelectElement).value).toBe('')
  })

  it('a hostile id builds the full crowd and is never put on the page', async () => {
    const evil = '<img src=x onerror="window.__pwned=1">'
    const { container } = await open('?only=' + encodeURIComponent(evil))
    expect(built[0].cast).toHaveLength(ROSTER.length)
    expect(container.querySelector('img')).toBeNull()
    expect(document.body.innerHTML).not.toContain('onerror')
    expect(document.body.textContent).not.toContain('pwned')
  })

  it('the picker rebuilds with one kind and writes it to the address; Everyone goes back', async () => {
    await open('')
    expect(built[0].cast).toHaveLength(ROSTER.length)
    await act(async () => { fireEvent.change(screen.getByTestId('crowd-only'), { target: { value: 'gunner' } }) })
    expect(built[built.length - 1].cast.map((c) => c.id)).toEqual(['gunner'])
    expect(window.location.search).toBe('?only=gunner')
    await act(async () => { fireEvent.change(screen.getByTestId('crowd-only'), { target: { value: '' } }) })
    expect(built[built.length - 1].cast).toHaveLength(ROSTER.length)
    expect(window.location.search).toBe('')
  })

  it('"All attack" sets the crowd firing without a rebuild; ?moves=attack opens with it on', async () => {
    await open('?only=gunner&moves=attack')
    expect(scenes[0].fire).toBe(true)
    const n = built.length
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Now and then' })) })
    expect(scenes[0].fire).toBe(false)
    expect(built.length).toBe(n)
  })
})
