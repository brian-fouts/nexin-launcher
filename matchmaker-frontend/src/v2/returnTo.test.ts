// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { rememberReturnTo, safeReturnPath, takeReturnTo } from './returnTo'

const SID = '0b6f2a52-6d1e-4c43-9a51-3c2f1e0d9a7b'

describe('return-to allowlist (S6)', () => {
  beforeEach(() => sessionStorage.clear())

  it('accepts a game page and an invite page', () => {
    expect(safeReturnPath('/games/checkers_1-a')).toBe('/games/checkers_1-a')
    expect(safeReturnPath(`/join/${SID}`)).toBe(`/join/${SID}`)
    expect(safeReturnPath(`/join/${SID.toUpperCase()}`)).toBe(`/join/${SID.toUpperCase()}`)
  })

  it('accepts the share links /g/<slug> and /g/<slug>/join/<uuid> (a454b089, L5d)', () => {
    expect(safeReturnPath('/g/castle-squabble')).toBe('/g/castle-squabble')
    expect(safeReturnPath(`/g/checkers/join/${SID}`)).toBe(`/g/checkers/join/${SID}`)
    expect(safeReturnPath(`/g/${'a'.repeat(64)}/join/${SID}`)).toBe(`/g/${'a'.repeat(64)}/join/${SID}`)
  })

  it.each([
    '//evil.com', '/\\evil.com', 'https://evil.com', 'javascript:alert(1)', '/join/../../x', '%2F%2Fevil.com',
    '/games/x?next=//e', '/games/x#//e', '/games/', '/join/not-a-uuid', `/join/${SID}/x`, `/join/${SID.replace(/-/g, '')}`,
    `/games/${'a'.repeat(65)}`, '/games/x\n', ' /games/x', '/', '/account', '', null, undefined, 42,
    '/g//evil.com', '/g/x/join/not-a-uuid', '/g/', '/g/X', '/g/a_b', `/g/${'a'.repeat(65)}`, '/g/x/join/', '/g/../x',
    `/g/x/join/${SID}/y`, '/g/x?next=//e', `/g/x/watch/${SID}`,
  ])('rejects %j', (bad) => {
    expect(safeReturnPath(bad)).toBeNull()
  })

  it('is read once, then gone', () => {
    rememberReturnTo(`/join/${SID}`)
    expect(takeReturnTo()).toBe(`/join/${SID}`)
    expect(takeReturnTo()).toBe('/')
    expect(sessionStorage.length).toBe(0)
  })

  it('falls back to / for a tampered value and still removes it', () => {
    sessionStorage.setItem('nexin.returnTo', '//evil.com')
    expect(takeReturnTo()).toBe('/')
    expect(sessionStorage.getItem('nexin.returnTo')).toBeNull()
  })

  it('does not remember a page outside the allowlist', () => {
    rememberReturnTo('/games/a')
    rememberReturnTo('/account')
    expect(takeReturnTo()).toBe('/')
  })
})
