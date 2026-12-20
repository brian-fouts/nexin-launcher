import { describe, expect, it } from 'vitest'
import { NAV_MENUS, activeItemId, activeMenuId, visibleItems } from './navMenus'

describe('top menu bar data (owner 2026-12-19)', () => {
  it('every page is in exactly one menu', () => {
    const paths = NAV_MENUS.flatMap((m) => m.items.map((i) => i.path))
    expect(new Set(paths).size).toBe(paths.length)
    for (const p of ['/', '/lfg', '/lfg/my-rsvps', '/menagerie', '/stronghold', '/terrain', '/effects', '/sounds',
      '/credits', '/about', '/updates', '/feedback', '/health']) expect(paths).toContain(p)
  })

  it('My RSVPs is for signed-in players only', () => {
    const games = NAV_MENUS.find((m) => m.id === 'games')!
    expect(visibleItems(games, false).map((i) => i.id)).not.toContain('rsvps')
    expect(visibleItems(games, true).map((i) => i.id)).toContain('rsvps')
  })

  it('the longest path wins and sub-pages light their menu', () => {
    expect(activeItemId('/lfg/my-rsvps')).toBe('rsvps')
    expect(activeItemId('/lfg/12')).toBe('lfg')
    expect(activeItemId('/menagerie/wolf')).toBe('menagerie')
    expect(activeItemId('/')).toBe('launcher')
    expect(activeItemId('/account')).toBeNull()
    expect(activeMenuId('/games/abc')).toBe('games')
    expect(activeMenuId('/join/x')).toBe('games')
    expect(activeMenuId('/rejoin/x')).toBe('games')
    expect(activeMenuId('/sounds')).toBe('art')
    expect(activeMenuId('/health')).toBe('nexin')
    expect(activeMenuId('/about')).toBe('nexin')
    expect(activeMenuId('/account')).toBeNull()
  })
})
