// @ts-ignore: a Node builtin (vitest runs in Node)
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { LAUNCHER, UPDATES } from '../updates/updatesData'
import { SYNOPSIS, synopsis } from './synopsis'

const HERE = new URL('.', import.meta.url).pathname
const src = (rel: string): string => readFileSync(`${HERE}${rel}`, 'utf8')
const games = Object.keys(UPDATES).filter((k) => k !== LAUNCHER)
/** Numbers allowed in a synopsis: facts of the game, not tuned values (board size, seat range). */
const ALLOWED_NUMBERS = ['8x8', '2 to 9']

describe('synopsis map', () => {
  it('has a synopsis for every game in What\'s new (not the launcher)', () => {
    expect(games.filter((g) => !synopsis(g))).toEqual([])
  })

  it('has only keys that are games in What\'s new (renames move the key)', () => {
    expect(Object.keys(SYNOPSIS).filter((k) => !games.includes(k))).toEqual([])
  })

  it.each(Object.entries(SYNOPSIS))('%s: 60-130 chars, 1-2+ plain sentences ending in a full stop', (_name, text) => {
    expect(text.length).toBeGreaterThanOrEqual(60)
    expect(text.length).toBeLessThanOrEqual(130)
    expect(text.endsWith('.')).toBe(true)
    expect(text).not.toMatch(/[<>{}\n]/)
  })

  it.each(Object.entries(SYNOPSIS))('%s: no tuned numbers (only allow-listed ones)', (_name, text) => {
    const rest = ALLOWED_NUMBERS.reduce((t, n) => t.split(n).join(''), text)
    expect(rest).not.toMatch(/\d/)
  })

  it('Skimmer Skirmish names all three modes (open-work 2026-12-14 step 7: Switches)', () => {
    expect(synopsis('Skimmer Skirmish')).toMatch(/flag/)
    expect(synopsis('Skimmer Skirmish')).toMatch(/switches/)
    expect(synopsis('Skimmer Skirmish')).toMatch(/deathmatch/)
    expect(synopsis('Skimmer Skirmish')).toMatch(/two to four teams/) // step 9: 3-4 team matches
  })

  it('Nexin Nebula names the station and the gold, and no ship you cannot fly yet', () => {
    expect(synopsis('Nexin Nebula')).toMatch(/station/)
    expect(synopsis('Nexin Nebula')).toMatch(/gold/)
    expect(synopsis('Nexin Nebula')).not.toMatch(/fighter|frigate|gunship|dreadnought|interceptor/i)
  })

  it('returns undefined for prototype keys and unknown names', () => {
    for (const k of ['constructor', '__proto__', 'toString', 'hasOwnProperty', 'Nope', '']) expect(synopsis(k)).toBeUndefined()
  })

  it('is static text: no dangerouslySetInnerHTML where it is rendered (S1)', () => {
    for (const f of ['synopsis.ts', 'GamesPage.tsx', 'GamePage.tsx']) expect(src(f)).not.toContain('dangerouslySetInnerHTML')
  })

  it('is never clamped or clipped in CSS (L2)', () => {
    const css = src('../index.css')
    const rules = [...css.matchAll(/([^{}]*\.v2-synopsis[^{}]*)\{([^}]*)\}/g)]
    expect(rules.length).toBeGreaterThan(0)
    for (const [, , body] of rules) {
      expect(body).not.toMatch(/line-clamp|text-overflow|overflow\s*:\s*hidden|overflow-y\s*:\s*hidden|(^|[;\s])(max-)?height\s*:/)
      expect(body).toMatch(/flex-basis\s*:\s*100%/)
    }
  })

  it('stays small (B1: <= 3 KB)', () => {
    expect(new TextEncoder().encode(src('synopsis.ts')).length).toBeLessThanOrEqual(3 * 1024)
  })
})
