// @vitest-environment jsdom
// @ts-ignore: a Node builtin (vitest runs in Node)
import { readFileSync } from 'node:fs'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'

let user: { username: string } | null = null
vi.mock('./contexts/AuthContext', () => ({ useAuth: () => ({ user, logout: () => {} }) }))
vi.mock('./preload', () => ({ startPreloading: () => () => {} }))

// vitest runs from matchmaker-frontend/ (import.meta.url isn't a file path under jsdom; CSS imports are stubbed)
// @ts-ignore: Node global
const css: string = readFileSync(`${process.cwd()}/src/index.css`, 'utf8')
const MENUS = ['Games', 'Art', 'Nexin']
const ITEMS: Record<string, string[]> = {
  Games: ['All games', 'LFG'],
  Art: ['Menagerie', 'Stronghold', 'Terrain', 'Effects', 'Sounds', 'Credits'],
  Nexin: ['About Nexin', "What's next", 'Feedback', 'API Health'],
}

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 404 })))
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  user = null
})

function renderApp(at = '/nowhere') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={qc}><MemoryRouter initialEntries={[at]}><App /></MemoryRouter></QueryClientProvider>)
}

describe('App shell: top menu bar, no sidebar (owner 2026-12-19)', () => {
  it('has no left sidebar and no Play button', () => {
    const { container } = renderApp()
    expect(container.querySelector('aside')).toBeNull()
    expect(container.querySelector('.nexin-sidebar')).toBeNull()
    expect(screen.queryByRole('link', { name: /^\W*Play$/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /^\W*Play$/ })).toBeNull()
  })

  it('puts the menus inside the header, styled by class (a media query can win)', () => {
    const { container } = renderApp()
    const header = container.querySelector('header.nexin-header') as HTMLElement
    const nav = header.querySelector('nav.nexin-topnav') as HTMLElement
    expect(nav).not.toBeNull()
    const buttons = [...nav.querySelectorAll('button.nexin-menu-button')].map((b) => b.textContent?.replace(/[▲▼]/g, '').trim())
    expect(buttons).toEqual(MENUS)
    const main = container.querySelector('main.nexin-main') as HTMLElement
    for (const el of [header, main, container.querySelector('.nexin-shell') as HTMLElement])
      for (const key of ['width', 'padding', 'flexDirection', 'display', 'flex'] as const) expect(el.style[key]).toBe('')
    expect(container.querySelector('.nexin-status')?.getAttribute('style')).toBeNull()
  })

  it('each menu opens a dropdown with its pages; one open at a time; Escape and picking a page close it', () => {
    renderApp()
    for (const m of MENUS) {
      fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${m}`) }))
      const menus = screen.getAllByRole('menu')
      expect(menus).toHaveLength(1)
      const labels = screen.getAllByRole('menuitem').map((a) => a.textContent)
      expect(labels).toEqual(ITEMS[m])
    }
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('menu')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /^Art/ }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Credits' }))
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('My RSVPs only when signed in; the version sits in the Nexin menu', () => {
    user = { username: 'ann' }
    renderApp()
    fireEvent.click(screen.getByRole('button', { name: /^Games/ }))
    expect(screen.getAllByRole('menuitem').map((a) => a.textContent)).toEqual([...ITEMS.Games, 'My RSVPs'])
    fireEvent.click(screen.getByRole('button', { name: /^Nexin/ }))
    expect(screen.getByRole('menu').textContent).toMatch(/Nexin v/)
  })

  it('highlights the menu of the current page', () => {
    renderApp('/stronghold/bank')
    expect(screen.getByRole('button', { name: /^Art/ }).className).toMatch(/is-active/)
    expect(screen.getByRole('button', { name: /^Games/ }).className).not.toMatch(/is-active/)
  })

  it('index.css: desktop header padding, phone puts the menus on their own row', () => {
    const rule = (sel: string, src = css) => (src.match(new RegExp(`\\${sel} \\{([^}]*)\\}`)) ?? [])[1] ?? ''
    expect(css).not.toMatch(/nexin-sidebar/)
    expect(rule('.nexin-main')).toMatch(/padding: 2.5rem/)
    expect(rule('.nexin-header')).toMatch(/padding: 1rem 2rem/)
    expect(rule('.nexin-dropdown')).toMatch(/position: absolute/)
    expect(rule('.nexin-menu-button')).toMatch(/min-height: 40px/)
    const phone = css.slice(css.indexOf('@media (max-width: 640px)'))
    expect(rule('.nexin-header', phone)).toMatch(/flex-wrap: wrap/)
    expect(rule('.nexin-topnav', phone)).toMatch(/width: 100%/)
    expect(rule('.nexin-main', phone)).toMatch(/padding: 1rem/)
  })
})

describe('no gesture navigation (feedback ec8f6c14, CTO L1)', () => {
  it('html and body switch off overscroll (back-swipe, pull-to-refresh)', () => {
    const rule = css.match(/html,\s*body\s*\{([^}]*)\}/)
    expect(rule).not.toBeNull()
    expect(rule![1]).toMatch(/overscroll-behavior:\s*none/)
  })

  it('touch-action is never switched off on the launcher (menus and text inputs keep their gestures)', () => {
    expect(css).not.toMatch(/touch-action:\s*none/)
  })
})
