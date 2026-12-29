// Skimmer Skirmish's art in the Menagerie (step 9): the entries, the buttons, the showcase deck.
import { describe, expect, it } from 'vitest'
import { ALL, VEHICLES, buttons } from './menagerieLogic'
import { ACTION_TIME, DECK_MAP, DECK_NEUTRAL, DECK_STANDS, GEO_TEAMS, HOME, SKIMMER_ACTIONS, SKIMMER_LABELS, TILE, FLIGHT, PADS, POWER_ACTIONS, POWER_LABELS, POWER_MAP, POWER_TIME, ZONE_AT, damageLevel, movePath, panPath, sightOver, solidAt, teamFromAddress, wallBars } from './menagerieSkimmerLogic'
import { TEAMS } from '../skimmer/art/ships'

const tileAt = (x: number, y: number) => DECK_MAP[Math.floor(y / TILE)][Math.floor(x / TILE)]

describe('Skimmer art in the Menagerie', () => {
  it('lists the eye ship, the geometric ship and the platform, approved, so none is flagged for review (owner 2026-12-13)', () => {
    for (const id of ['skimmer-eye', 'skimmer-geo', 'skimmer-platform']) {
      const c = ALL.find((x) => x.id === id)!
      expect(VEHICLES).toContain(c)
      expect(c.vehicle).toBe('skimmer')
      expect(c.review).toBeUndefined()
    }
  })
  it('the geometric ship picks red, blue or yellow (green is the eye)', () => {
    expect(GEO_TEAMS.map(([, , t]) => TEAMS[t].design)).toEqual(['geo', 'geo', 'geo'])
    expect(TEAMS[1].design).toBe('eye')
    expect(GEO_TEAMS.map(([css, , t]) => css === TEAMS[t].body)).toEqual([true, true, true])
  })
  it('every button has a label and a play time; no mines (owner rule 21)', () => {
    const b = buttons(['move'], [...SKIMMER_ACTIONS], SKIMMER_LABELS)
    for (const a of SKIMMER_ACTIONS) { expect(ACTION_TIME[a]).toBeGreaterThan(0); expect(b.find((x) => x.verb === a)?.label).toBe(SKIMMER_LABELS[a]) }
    expect(SKIMMER_ACTIONS as readonly string[]).not.toContain('mine')
    expect([0, 1.5, 2.5, 4.4].map(damageLevel)).toEqual([3, 2, 1, 0]) // the server's hull levels, worst last
    expect([teamFromAddress('?team=2'), teamFromAddress('?team=3'), teamFromAddress('?team=1'), teamFromAddress('')]).toEqual([2, 3, 0, 0])
  })
  it('the showcase deck is a valid map: equal rows, portals in pairs, ships and stands on open deck', () => {
    expect(new Set(DECK_MAP.map((r) => r.length)).size).toBe(1)
    const flat = DECK_MAP.join('')
    for (const p of 'pqrw') expect([0, 2]).toContain(flat.split(p).length - 1)
    for (let t = 0; t < 4; t += 0.05) { // the move path keeps the whole hull on open deck
      const p = movePath(t)
      for (const [dx, dy] of [[12, 0], [-12, 0], [0, 12], [0, -12]]) expect(tileAt(p.x + dx, p.y + dy)).toBe('.')
    }
    for (const [x, y] of [...DECK_STANDS, DECK_NEUTRAL, [HOME.x, HOME.y]]) expect(tileAt(x, y)).toBe('.')
  })
})

describe('Skimmer platform pan and blast walls', () => {
  it('the pan stays over the deck; walls are solid for shrapnel', () => {
    for (let t = 0; t < 12; t += 0.25) { const c = panPath(t); expect(c.x).toBeGreaterThan(2 * TILE); expect(c.x).toBeLessThan(16 * TILE); }
    expect(solidAt(11.5 * TILE, 4.5 * TILE)).toBe(true) // the bounce block
    expect(solidAt(HOME.x, HOME.y)).toBe(false)
  })
})

describe('Skimmer power-ups entry (docs/art/skimmer-skirmish.md "Power-ups")', () => {
  it('is listed and flagged for the owner\'s review; every button has a label and a time that covers its flight', () => {
    const c = ALL.find((x) => x.id === 'skimmer-power')!
    expect(c.skimmer).toBe('power')
    expect(c.review!.length).toBeGreaterThan(0)
    for (const a of POWER_ACTIONS) { expect(POWER_LABELS[a]).toBeTruthy(); expect(POWER_TIME[a]).toBeGreaterThan(FLIGHT + 2) }
  })
  it('six pads: five on open deck, one on a wall post; a wall and a one-way wall cut what lands, the open side is free', () => {
    expect(new Set(POWER_MAP.map((r) => r.length)).size).toBe(1)
    expect(PADS.map(([x, y]) => POWER_MAP[Math.floor(y / TILE)][Math.floor(x / TILE)]).sort().join('')).toBe('#.....')
    const see = sightOver(wallBars(POWER_MAP)), { x, y } = ZONE_AT
    expect(see(x, y, x + 80, y - 80)).toBeLessThan(1) // the wall, up right
    expect(see(x, y, x - 80, y + 20)).toBeCloseTo((64 - 3) / 80, 2) // the one-way wall's near face
    expect(see(x, y, x, y + 80)).toBe(1)
  })
})
