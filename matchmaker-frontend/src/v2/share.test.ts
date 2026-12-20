import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { gamePath, gameUrl, inviteUrl, isTouchDevice, shareLink } from './share'
import { SLUG_RE, shareSlug, slugify } from './slug'

afterEach(() => vi.unstubAllGlobals())

describe('links', () => {
  it('game link is /g/<slug> (its own link preview, a454b089)', () => {
    expect(gameUrl('https://matchmaker.loki-console.com', 'castle-squabble')).toBe('https://matchmaker.loki-console.com/g/castle-squabble')
  })
  it('invite link is /g/<slug>/join/<session_id>', () => {
    const id = '0b9c6a52-3f7e-4c1a-9d2e-6f1a2b3c4d5e'
    expect(inviteUrl('https://matchmaker.loki-console.com', id, 'checkers')).toBe(`https://matchmaker.loki-console.com/g/checkers/join/${id}`)
  })
  it('ids and slugs cannot change the path', () => {
    expect(inviteUrl('https://m.example', '../x?y=//evil.com', 'a')).toBe('https://m.example/g/a/join/..%2Fx%3Fy%3D%2F%2Fevil.com')
    expect(gameUrl('https://m.example', 'a/b')).toBe('https://m.example/g/a%2Fb')
    expect(inviteUrl('https://m.example', 'x', '../y')).toBe('https://m.example/g/..%2Fy/join/x')
  })
  it('game page path stays /games/<slug> in the app', () => {
    expect(gamePath('checkers')).toBe('/games/checkers')
  })
})

describe('share slugs', () => {
  it('match the matchmaker\'s slugify', () => {
    expect(slugify('Castle Squabble')).toBe('castle-squabble')
    expect(slugify("Texas Hold'em")).toBe('texas-hold-em')
    expect(slugify('  ')).toBe('game')
    expect(slugify('0b9c6a52-3f7e-4c1a-9d2e-6f1a2b3c4d5e')).toBe('game-0b9c6a52-3f7e-4c1a-9d2e-6f1a2b3c4d5e')
    expect(slugify('x'.repeat(80))).toHaveLength(64)
  })
  it('use the API slug when it fits the rule, else one from the name', () => {
    expect(shareSlug('checkers-2', 'Checkers')).toBe('checkers-2')
    expect(shareSlug('Bad/Slug', 'Checkers')).toBe('checkers')
    expect(shareSlug(undefined, '<img src=x>')).toBe('img-src-x')
    for (const n of ['a"b', "Texas Hold'em", '<script>']) expect(SLUG_RE.test(shareSlug(null, n))).toBe(true)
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
