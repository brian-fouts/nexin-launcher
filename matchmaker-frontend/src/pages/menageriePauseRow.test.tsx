// @vitest-environment jsdom
// Feedback a18a52d6: the pause/play toggle is an icon only (two bars / a triangle), first in the Detail row, left of
// the "Detail:" label; click, Space and Enter toggle it and the same button node stays (docs/tech FB4).
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// the 3D scene can't run in jsdom: a stand-in that only keeps the paused flag (every other call is a no-op)
let toggles = 0
class FakeScene {
  paused = false
  togglePause() { toggles++; this.paused = !this.paused; return this.paused }
  show() { return new Promise(() => {}) } // stays "Building…": the rows render without a model
  constructor() {
    return new Proxy(this, { get: (t, k) => (k in t ? (t as never)[k] : () => undefined) })
  }
}
vi.mock('./menagerieScene', () => ({ MenagerieScene: FakeScene }))
import Menagerie from './Menagerie'

beforeEach(() => {
  toggles = 0
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 404 })))
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

async function show(path: string) {
  window.history.replaceState(null, '', path)
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const r = render(<QueryClientProvider client={qc}><MemoryRouter><Menagerie /></MemoryRouter></QueryClientProvider>)
  await act(async () => { await new Promise((res) => setTimeout(res, 0)) })
  return r
}

describe('Menagerie pause toggle (a18a52d6)', () => {
  it('is the Detail row\'s first child, before the "Detail:" label, and not among the clip buttons', async () => {
    const { container } = await show('/menagerie/fang-soldier-pike')
    const row = screen.getByTestId('mng-detail')
    const btn = screen.getByTestId('mng-pause')
    expect(row.firstChild).toBe(btn)
    expect(btn.nextSibling?.textContent?.trim()).toBe('Detail:')
    expect(container.querySelector('.mng-buttons [data-testid="mng-pause"]')).toBeNull()
    expect(container.querySelectorAll('[data-testid="mng-pause"]')).toHaveLength(1)
    // the top row under the view
    expect(row.previousElementSibling?.classList.contains('mng-view')).toBe(true)
  })

  it('shows only an icon: two bars while playing, a triangle while paused, no letters', async () => {
    await show('/menagerie/fang-soldier-pike')
    const btn = screen.getByTestId('mng-pause')
    expect(btn.textContent).toBe('')
    expect(btn.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true')
    expect(btn.querySelectorAll('svg rect')).toHaveLength(2)
    expect(btn.getAttribute('aria-label')).toBe('Pause')
    expect(btn.getAttribute('title')).toBe('Pause')
    expect(btn.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(btn)
    expect(btn.textContent).toBe('')
    expect(btn.querySelectorAll('svg rect')).toHaveLength(0)
    expect(btn.querySelectorAll('svg path')).toHaveLength(1)
    expect(btn.getAttribute('aria-label')).toBe('Play')
    expect(btn.getAttribute('aria-pressed')).toBe('true')
  })

  it('click, Space and Enter each toggle it once, and the same button node is reused', async () => {
    await show('/menagerie/fang-soldier-pike')
    const btn = screen.getByTestId('mng-pause')
    const pressed = () => screen.getByTestId('mng-pause').getAttribute('aria-pressed')
    fireEvent.click(btn)
    expect(pressed()).toBe('true')
    fireEvent.keyDown(btn, { key: ' ' }); fireEvent.keyUp(btn, { key: ' ' })
    expect(pressed()).toBe('false')
    fireEvent.keyDown(btn, { key: 'Enter' }); fireEvent.keyUp(btn, { key: 'Enter' })
    expect(pressed()).toBe('true')
    fireEvent.keyDown(btn, { key: 'Enter', repeat: true }) // a held key doesn't flicker it
    expect(pressed()).toBe('true')
    fireEvent.keyDown(btn, { key: 'a' })
    expect(pressed()).toBe('true')
    expect(toggles).toBe(3)
    expect(screen.getByTestId('mng-pause')).toBe(btn)
  })

  it('the skimmer (no Detail row) opens its first row with it, or the clip buttons when it has none', async () => {
    const geo = await show('/menagerie/skimmer-geo')
    expect(screen.queryByTestId('mng-detail')).toBeNull()
    const btn = screen.getByTestId('mng-pause')
    expect(btn.parentElement?.firstChild).toBe(btn)
    expect(btn.nextSibling?.textContent?.trim()).toBe('Team colour:')
    geo.unmount()
    const eye = await show('/menagerie/skimmer-eye')
    expect(eye.container.querySelector('.mng-buttons')?.firstChild).toBe(screen.getByTestId('mng-pause'))
  })

  it('Report this frame stays with the clip buttons while paused', async () => {
    const { container } = await show('/menagerie/fang-soldier-pike')
    fireEvent.click(screen.getByTestId('mng-pause'))
    expect(container.querySelector('.mng-buttons [data-testid="mng-report"]')).not.toBeNull()
  })
})
