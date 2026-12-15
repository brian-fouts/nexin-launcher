// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { GAME_ORIGINS, HOP_GUARD_MS, hopAllowed, recordHop, safeGameUrl } from './rejoin'

const SID = '0b6f2a52-6d1e-4c43-9a51-3c2f1e0d9a7b'

describe('safeGameUrl (R5)', () => {
  it('accepts our game origins over https', () => {
    for (const o of GAME_ORIGINS) expect(safeGameUrl(`${o}/castle?ticket=t&session_id=${SID}`)).toContain(o)
  })
  it.each([
    'https://evil.com/?ticket=t',
    'http://arcade.loki-console.com/x',
    'https://arcade.loki-console.com.evil.com/x',
    'https://evil.com@arcade.loki-console.com/x',
    'https://user:pw@arcade.loki-console.com/x',
    'javascript:alert(1)',
    '//arcade.loki-console.com/x',
    '/games/checkers',
    'https://matchmaker.loki-console.com/',
    '',
  ])('refuses %s', (url) => {
    expect(safeGameUrl(url)).toBeNull()
  })
  it('refuses non-strings', () => {
    expect(safeGameUrl(undefined)).toBeNull()
    expect(safeGameUrl({ url: 'https://arcade.loki-console.com' })).toBeNull()
  })
})

describe('hop guard: one automatic hop per 30 s per tab', () => {
  beforeEach(() => sessionStorage.clear())
  it('allows the first hop, blocks a second within 30 s, allows it after', () => {
    expect(hopAllowed(SID, 1000)).toBe(true)
    recordHop(SID, 1000)
    expect(hopAllowed(SID, 1000 + HOP_GUARD_MS - 1)).toBe(false)
    expect(hopAllowed(SID.toUpperCase(), 2000)).toBe(false)
    expect(hopAllowed(SID, 1000 + HOP_GUARD_MS)).toBe(true)
    expect(sessionStorage.getItem(`rejoin:${SID}`)).toBe('1000')
  })
  it('is per session', () => {
    recordHop(SID, 1000)
    expect(hopAllowed('11111111-2222-4333-8444-555555555555', 1000)).toBe(true)
  })
})
