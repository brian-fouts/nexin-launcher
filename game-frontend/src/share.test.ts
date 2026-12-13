import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { InviteButton, Matchup } from './InviteButton'
import { inviteUrl, isTouchDevice, shareLink } from './share'

const ID = '3f2b8c1e-9a4d-4e6f-8b1a-2c3d4e5f6a7b'
const LAUNCHER = 'https://matchmaker.loki-console.com/'

describe('inviteUrl', () => {
  it('builds the launcher join link from the session id', () => {
    expect(inviteUrl(ID, LAUNCHER)).toBe(`${LAUNCHER}join/${ID}`)
    expect(inviteUrl(ID.toUpperCase(), LAUNCHER)).toBe(`${LAUNCHER}join/${ID.toUpperCase()}`)
  })

  it('keeps the launcher origin whatever the id', () => {
    expect(new URL(inviteUrl(ID, 'https://matchmaker.loki-console.com')!).origin).toBe('https://matchmaker.loki-console.com')
  })

  it.each([
    null, undefined, '', 'abc', ID.replace(/-/g, ''), ID + 'x', ' ' + ID, '//evil.com', `../${ID}`,
    'https://evil.com/', `${ID}/../../x`, `${ID}?next=//evil.com`,
  ])('hides the button for non-UUID id %s', (id) => {
    expect(inviteUrl(id as string | null, LAUNCHER)).toBeNull()
  })
})

const pointer = (coarse: boolean) =>
  vi.stubGlobal('matchMedia', (m: string) => ({ matches: coarse && m === '(pointer: coarse)' }))

describe('shareLink', () => {
  afterEach(() => vi.unstubAllGlobals())
  beforeEach(() => pointer(true))

  it('desktop (fine pointer) copies even though the browser has a share sheet', async () => {
    pointer(false)
    const share = vi.fn().mockResolvedValue(undefined)
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { share, clipboard: { writeText } })
    expect(await shareLink('u', 't')).toBe('copied')
    expect(writeText).toHaveBeenCalledWith('u')
    expect(share).not.toHaveBeenCalled()
    vi.stubGlobal('navigator', { share })
    expect(await shareLink('u', 't')).toBe('manual')
    expect(share).not.toHaveBeenCalled()
  })

  it('isTouchDevice follows the coarse-pointer media query; no matchMedia means desktop', () => {
    expect(isTouchDevice()).toBe(true)
    pointer(false)
    expect(isTouchDevice()).toBe(false)
    vi.stubGlobal('matchMedia', undefined)
    expect(isTouchDevice()).toBe(false)
  })

  it('uses the share sheet when there is one', async () => {
    const share = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { share })
    expect(await shareLink('u', 't')).toBe('shared')
    expect(share).toHaveBeenCalledWith({ title: 't', url: 'u' })
  })

  it('treats a cancelled share sheet as no error', async () => {
    vi.stubGlobal('navigator', { share: vi.fn().mockRejectedValue(Object.assign(new Error('x'), { name: 'AbortError' })) })
    expect(await shareLink('u', 't')).toBe('cancelled')
  })

  it('falls back to the clipboard', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { share: vi.fn().mockRejectedValue(new Error('NotAllowed')), clipboard: { writeText } })
    expect(await shareLink('u', 't')).toBe('copied')
    expect(writeText).toHaveBeenCalledWith('u')
  })

  it('falls back to the copy box when the clipboard is blocked', async () => {
    vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn().mockRejectedValue(new Error('blocked')) } })
    expect(await shareLink('u', 't')).toBe('manual')
    vi.stubGlobal('navigator', {})
    expect(await shareLink('u', 't')).toBe('manual')
  })
})

describe('rendering', () => {
  const hostile = '<img src=x onerror=alert(1)>'

  it('renders player names as text', () => {
    const html = renderToStaticMarkup(createElement(Matchup, { black: hostile, red: null, watchers: 0 }))
    expect(html).not.toContain('<img')
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;')
  })

  it('renders the Invite button', () => {
    const html = renderToStaticMarkup(createElement(InviteButton, { url: `${LAUNCHER}join/${ID}`, title: hostile }))
    expect(html).toContain('Invite friends')
    expect(html).not.toContain('<img')
  })
})
