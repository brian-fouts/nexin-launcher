import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { gameUrl, inviteUrl, isTouchDevice, shareLink } from './share'

afterEach(() => vi.unstubAllGlobals())

describe('links', () => {
  it('game link is the launcher game page', () => {
    expect(gameUrl('https://matchmaker.loki-console.com', 'castle-squabble')).toBe('https://matchmaker.loki-console.com/games/castle-squabble')
  })
  it('invite link is /join/<session_id>', () => {
    const id = '0b9c6a52-3f7e-4c1a-9d2e-6f1a2b3c4d5e'
    expect(inviteUrl('https://matchmaker.loki-console.com', id)).toBe(`https://matchmaker.loki-console.com/join/${id}`)
  })
  it('ids cannot change the path', () => {
    expect(inviteUrl('https://m.example', '../x?y=//evil.com')).toBe('https://m.example/join/..%2Fx%3Fy%3D%2F%2Fevil.com')
    expect(gameUrl('https://m.example', 'a/b')).toBe('https://m.example/games/a%2Fb')
  })
})

const pointer = (coarse: boolean) =>
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: coarse && q === '(pointer: coarse)' }))

describe('shareLink', () => {
  beforeEach(() => pointer(true))
  it('uses the share sheet when there is one, with a plain-string title', async () => {
    const share = vi.fn(async () => {})
    const writeText = vi.fn(async () => {})
    vi.stubGlobal('navigator', { share, clipboard: { writeText } })
    expect(await shareLink('https://x/games/g1', '<img src=x onerror=alert(1)>')).toBe('shared')
    expect(share).toHaveBeenCalledWith({ title: '<img src=x onerror=alert(1)>', url: 'https://x/games/g1' })
    expect(writeText).not.toHaveBeenCalled()
  })
  it('cancelling the share sheet is silent: no clipboard, no copy box', async () => {
    const writeText = vi.fn(async () => {})
    vi.stubGlobal('navigator', {
      share: vi.fn(async () => { throw new DOMException('cancel', 'AbortError') }),
      clipboard: { writeText },
    })
    expect(await shareLink('https://x', 't')).toBe('cancelled')
    expect(writeText).not.toHaveBeenCalled()
  })
  it('a refused share sheet falls back to the clipboard', async () => {
    const writeText = vi.fn(async () => {})
    vi.stubGlobal('navigator', {
      share: vi.fn(async () => { throw new DOMException('no', 'NotAllowedError') }),
      clipboard: { writeText },
    })
    expect(await shareLink('https://x/join/s1', 't')).toBe('copied')
    expect(writeText).toHaveBeenCalledWith('https://x/join/s1')
  })
  it('no share sheet: copies to the clipboard', async () => {
    const writeText = vi.fn(async () => {})
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    expect(await shareLink('https://x', 't')).toBe('copied')
  })
  it('clipboard blocked: manual copy box', async () => {
    vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn(async () => { throw new Error('denied') }) } })
    expect(await shareLink('https://x', 't')).toBe('manual')
  })
  it('neither API: manual copy box', async () => {
    vi.stubGlobal('navigator', {})
    expect(await shareLink('https://x', 't')).toBe('manual')
  })
  it('desktop (fine pointer) copies even though the browser has a share sheet', async () => {
    pointer(false)
    const share = vi.fn(async () => {})
    const writeText = vi.fn(async () => {})
    vi.stubGlobal('navigator', { share, clipboard: { writeText } })
    expect(await shareLink('https://x/games/g1', 't')).toBe('copied')
    expect(writeText).toHaveBeenCalledWith('https://x/games/g1')
    expect(share).not.toHaveBeenCalled()
  })
  it('desktop with the clipboard blocked: copy box, never the share sheet', async () => {
    pointer(false)
    const share = vi.fn(async () => {})
    vi.stubGlobal('navigator', { share })
    expect(await shareLink('https://x', 't')).toBe('manual')
    expect(share).not.toHaveBeenCalled()
  })
  it('isTouchDevice follows the coarse-pointer media query; no matchMedia means desktop', () => {
    expect(isTouchDevice()).toBe(true)
    pointer(false)
    expect(isTouchDevice()).toBe(false)
    vi.stubGlobal('matchMedia', undefined)
    expect(isTouchDevice()).toBe(false)
  })
})
