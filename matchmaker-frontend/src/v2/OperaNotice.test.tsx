// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
// @ts-ignore: a Node builtin (vitest runs in Node)
import { readFileSync } from 'node:fs'

const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36'
const as = (userAgent: string) => vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(userAgent)
/** A page load: the module's own memory starts empty. */
async function load() {
  vi.resetModules()
  const { default: OperaNotice } = await import('./OperaNotice')
  return render(<OperaNotice />)
}
const notice = () => screen.queryByTestId('opera-notice')

beforeEach(() => localStorage.clear())
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('OperaNotice (feedback ec8f6c14)', () => {
  it('names the two settings, in Opera', async () => {
    as(`${CHROME} OPR/115.0.0.0`)
    await load()
    const text = notice()!.textContent!
    expect(text).toContain("Opera's mouse gestures can interrupt a match")
    expect(text).toContain('Settings > Features > Shortcuts > Enable mouse gestures')
    expect(text).toContain('Settings > Advanced > Browser > Shortcuts > Enable rocker gestures')
  })

  it.each([
    ['Chrome', CHROME],
    ['Edge', `${CHROME} Edg/130.0.0.0`],
    ['Firefox', 'Mozilla/5.0 (Windows NT 10.0; rv:132.0) Gecko/20100101 Firefox/132.0'],
    ['Opera on a phone (no mouse gestures there)', 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/130.0.0.0 Mobile Safari/537.36 OPR/86.0.0.0'],
  ])('not in %s', async (_n, ua) => {
    as(ua)
    await load()
    expect(notice()).toBeNull()
  })

  it('Got it closes it, for later visits too', async () => {
    as(`${CHROME} OPR/115.0.0.0`)
    await load()
    fireEvent.click(screen.getByRole('button', { name: 'Got it' }))
    expect(notice()).toBeNull()
    cleanup()
    await load()
    expect(notice()).toBeNull()
  })

  it('with storage blocked it shows, and Got it holds from page to page', async () => {
    as(`${CHROME} OPR/115.0.0.0`)
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('blocked') } })
    vi.resetModules()
    const { default: OperaNotice } = await import('./OperaNotice')
    render(<OperaNotice />)
    fireEvent.click(screen.getByRole('button', { name: 'Got it' }))
    expect(notice()).toBeNull()
    cleanup()
    render(<OperaNotice />)
    expect(notice()).toBeNull()
  })

  it('stands on every page a game is started or joined from', () => {
    for (const page of ['GamesPage', 'GamePage', 'LobbyPage', 'InvitePage', 'RejoinPage']) {
      // @ts-ignore: Node's process
      const src = readFileSync(`${process.cwd()}/src/v2/${page}.tsx`, 'utf8') as string
      expect(src.match(/<OperaNotice \/>/g)?.length, page).toBe(1)
    }
  })
})
