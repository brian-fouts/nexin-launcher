// @vitest-environment jsdom
// @ts-ignore: a Node builtin (vitest runs in Node)
import { readFileSync } from 'node:fs'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'

let user: { username: string } | null = null
vi.mock('./contexts/AuthContext', () => ({ useAuth: () => ({ user, logout: () => {} }) }))
vi.mock('./preload', () => ({ startPreloading: () => () => {} }))

// vitest runs from matchmaker-frontend/ (import.meta.url isn't a file path under jsdom; CSS imports are stubbed)
// @ts-ignore: Node global
const css: string = readFileSync(`${process.cwd()}/src/index.css`, 'utf8')
const LABELS = ['Games', 'API Health', 'Menagerie', 'Stronghold', 'Terrain', 'Effects', 'Sounds', 'Credits', 'LFG', "What's next", 'Feedback']

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 404 })))
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  user = null
})

function renderApp() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={qc}><MemoryRouter initialEntries={['/nowhere']}><App /></MemoryRouter></QueryClientProvider>)
}

describe('App shell layout (matchmaker-spec §14 step 3)', () => {
  it('styles the shell, sidebar, main and header by class, not inline (a media query can win)', () => {
    const { container } = renderApp()
    const els = {
      shell: container.querySelector('.nexin-shell') as HTMLElement,
      sidebar: container.querySelector('aside.nexin-sidebar') as HTMLElement,
      main: container.querySelector('main.nexin-main') as HTMLElement,
      header: container.querySelector('header.nexin-header') as HTMLElement,
    }
    for (const [name, el] of Object.entries(els)) {
      expect(el, name).not.toBeNull()
      for (const key of ['width', 'padding', 'flexDirection', 'display', 'flex'] as const) expect(el.style[key], `${name}.${key}`).toBe('')
    }
    expect(els.shell.contains(els.sidebar) && els.shell.contains(els.main)).toBe(true)
    for (const a of container.querySelectorAll('a.nexin-nav-link')) {
      const s = (a as HTMLElement).style
      expect([s.width, s.padding]).toEqual(['', ''])
    }
  })

  it('still renders every nav link (My RSVPs only when signed in)', () => {
    renderApp()
    for (const l of LABELS) expect(screen.getByRole('link', { name: new RegExp(l) })).toBeTruthy()
    expect(screen.queryByRole('link', { name: /My RSVPs/ })).toBeNull()
    cleanup()
    user = { username: 'ann' }
    renderApp()
    for (const l of [...LABELS, 'My RSVPs']) expect(screen.getByRole('link', { name: new RegExp(l) })).toBeTruthy()
  })

  it('index.css keeps desktop values and stacks the shell at <= 640 px', () => {
    const rule = (sel: string, src = css) => (src.match(new RegExp(`\\${sel} \\{([^}]*)\\}`)) ?? [])[1] ?? ''
    expect(rule('.nexin-sidebar')).toMatch(/width: 256px/)
    expect(rule('.nexin-sidebar')).toMatch(/padding: 2rem 1rem/)
    expect(rule('.nexin-main')).toMatch(/padding: 2.5rem/)
    expect(rule('.nexin-header')).toMatch(/padding: 1rem 2rem/)
    const phone = css.slice(css.indexOf('@media (max-width: 640px)'))
    expect(phone.length).toBeGreaterThan(30)
    expect(rule('.nexin-shell', phone)).toMatch(/flex-direction: column/)
    expect(rule('.nexin-sidebar', phone)).toMatch(/width: auto/)
    expect(rule('.nexin-sidebar', phone)).toMatch(/flex-wrap: wrap/)
    expect(rule('.nexin-sidebar', phone)).toMatch(/border-right: none/)
    expect(rule('.nexin-nav-link', phone)).toMatch(/min-height: 40px/)
    expect(rule('.nexin-main', phone)).toMatch(/padding: 1rem/)
    expect(rule('.nexin-header', phone)).toMatch(/padding: 0.75rem 1rem/)
  })
})
