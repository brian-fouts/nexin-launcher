import { describe, expect, it } from 'vitest'
import { ALL, GAME_ROLES, roleFor } from './menagerieLogic'
import gameRoles from './gameRoles.json'

// Every role label comes from the games' unit tables (gameRoles.json, kept equal to the games' files by
// scripts/tests/test_game_roles.mjs), so a label can't drift from what the games draw (plan feedback-2026-12-08 item 19).
describe('Menagerie role labels', () => {
  const byId = (id: string) => ALL.find((c) => c.id === id)!

  it('every creature\'s label is the one its game table entries give (none set by hand)', () => {
    for (const c of ALL) expect(c.role, c.id).toBe(roleFor(c.id))
  })
  it('every game unit is a Menagerie creature, and every roster file has entries', () => {
    const ids = new Set(ALL.map((c) => c.id))
    for (const r of GAME_ROLES) expect(ids.has(r.creature), `${r.games.join(', ')} ${r.unit} -> ${r.creature}`).toBe(true)
    for (const f of gameRoles.rosterFiles) expect(GAME_ROLES.some((r) => r.file === f), f).toBe(true)
  })
  it('the centaur is Tower Defense\'s runner, Castle Squabble\'s `archer` unit and Ice Shenanigans\' charger', () => {
    const units = GAME_ROLES.filter((r) => r.creature === 'centaur').map((r) => `${r.games[0]}/${r.unit}`)
    expect(units).toEqual(['Tower Defense/runner', 'Castle Squabble/archer', 'Ice Shenanigans/charge'])
    expect(byId('centaur').role).toBe('Tower Defense: Centaur · Castle Squabble: Centaur · Ice Shenanigans: Centaur')
  })
  it('the old Tower Defense beasts have no game role; Erika is Castle Squabble\'s Archer (bowman) and in Shroom World', () => {
    for (const id of ['grunt', 'runner', 'swarm', 'brute']) expect(byId(id).role, id).toBeUndefined()
    expect(byId('archer').role).toBe('Castle Squabble: Archer · Shroom World: Erika the archer')
    expect(byId('bear-polar').role).toBe('Polar Pickup: Polar bear')
    expect(byId('wolf-pale').role).toBe('Ice Shenanigans: Arctic wolf')
    expect(byId('warrok').role).toBe('Tower Defense: Orc · Castle Squabble: Orc Grunt · Bling My Grunt: Grunt · Chonk Sticks: Chonk')
  })
  it('roleFor groups by game, keeps order, no repeats; undefined when no game uses it', () => {
    const r = (games: string[], name: string, creature = 'x') => ({ games, unit: name, name, creature, file: '', match: '' })
    expect(roleFor('x', [r(['A'], 'One'), r(['B', 'A'], 'Two'), r(['A'], 'One'), r(['C'], 'Three', 'y')])).toBe('A: One / Two · B: Two')
    expect(roleFor('nobody')).toBeUndefined()
  })
})
