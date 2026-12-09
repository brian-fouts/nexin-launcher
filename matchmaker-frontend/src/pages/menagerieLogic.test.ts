import { describe, expect, it } from 'vitest'
import { ALL, CHARACTERS, FIRST, MONSTERS, buttons, defaultGait, label, startDetail } from './menagerieLogic'

describe('menagerie', () => {
  it('the Tower Defense monsters are real animals; the list is one A-Z list that opens on the giant spider', () => {
    expect(MONSTERS.map((m) => m.id)).toEqual(['grunt', 'runner', 'swarm', 'brute'])
    expect(MONSTERS.map((m) => m.species)).toEqual(['spider', 'wolf', 'rat', 'bear'])
    expect(ALL.map((c) => c.name)).toEqual([...ALL.map((c) => c.name)].sort((a, b) => a.localeCompare(b)))
    for (const m of MONSTERS) expect(ALL).toContain(m)
    expect(FIRST.species).toBe('spider')
  })
  it('has unique ids', () => {
    expect(new Set(ALL.map((c) => c.id)).size).toBe(ALL.length)
  })
  it('walk comes first and is the default; Die is last and called Die', () => {
    const b = buttons(['trot', 'walk', 'gallop'], ['idle', 'jump', 'death', 'attack', 'howl'])
    expect(b[0]).toEqual({ kind: 'gait', verb: 'walk', label: 'Walk' })
    expect(b.find((x) => x.kind === 'still')).toBeTruthy()
    expect(b[b.length - 1]).toEqual({ kind: 'action', verb: 'death', label: 'Die' })
    expect(b.map((x) => x.verb)).not.toContain('idle')
    expect(b.map((x) => x.label)).toContain('Howl')
    expect(defaultGait(['trot', 'walk'])).toBe('walk')
    expect(defaultGait(['crawl', 'hop'])).toBe('crawl')
  })
  it('names verbs for people', () => {
    expect(label('standup')).toBe('Stand up (hind legs)')
    expect(label('eat')).toBe('Eat')
  })
  it('detail comes from the address, high by default', () => {
    expect(startDetail('')).toBe('high')
    expect(startDetail('?detail=low')).toBe('low')
    expect(startDetail('?detail=ultra')).toBe('high')
  })
  it('only beasts the owner allows (each has an attack animation)', () => {
    for (const c of ALL) if (!c.model) expect(['rat', 'spider', 'wolf', 'bear', 'snake']).toContain(c.species)
  })
  it('characters: walk and run are gaits, idle is Stand still, Die last', () => {
    const b = buttons(['walk', 'run'], ['cast', 'die', 'hit'])
    expect(b.map((x) => x.label)).toEqual(['Walk', 'Run', 'Stand still', 'Cast spell', 'Hit', 'Die'])
  })
  it('characters name their own moves', () => {
    expect(buttons([], ['attack', 'cast'], { attack: 'Bite', cast: 'Life drain' }).map((b) => b.label)).toEqual(['Stand still', 'Bite', 'Life drain'])
  })
  it('at most two guns among all characters (owner)', () => {
    expect(ALL.filter((c) => c.prop?.kind === 'pistol').length).toBeLessThanOrEqual(2)
  })
})

describe('character detail (owner: full detail for cutscenes, a light version in play)', () => {
  it('hero is the full model, game the light one', async () => {
    const { characterUrl, characterDetail } = await import('./menagerieLogic')
    expect(characterUrl('knight', 'hero')).toBe('/art/characters/knight.glb')
    expect(characterUrl('knight', 'game')).toBe('/art/characters/game/knight.glb')
    expect(characterDetail('low')).toBe('game')
    expect(characterDetail('high')).toBe('hero')
  })
})

describe('dragons (owner: fire and ice dragons at least)', () => {
  it('both are in the list, big, with their own breath', async () => {
    const { CHARACTERS, buttons } = await import('./menagerieLogic')
    const fire = CHARACTERS.find((c) => c.id === 'fire-dragon')!, ice = CHARACTERS.find((c) => c.id === 'ice-dragon')!
    expect(fire.breath).toBe('fire'); expect(ice.breath).toBe('frost')
    expect(fire.height).toBeGreaterThan(2.5)
    expect(fire.flies && ice.flies).toBe(true) // owner: never land, attack from the air
    expect(fire.moves?.breath.clip).toBe('fly')
    const labels = buttons(['walk', 'run', 'fly'], ['breath', 'sit'], fire.labels).map((b) => b.label)
    expect(labels).toContain('Fire breath'); expect(labels).toContain('Fly')
  })
})

describe('the harpy (Castle Squabble, owner 2026-12-10: "harpy would be my preference")', () => {
  it('flies, with fly, claw swipe, hit and die buttons', async () => {
    const { CHARACTERS, buttons } = await import('./menagerieLogic')
    const h = CHARACTERS.find((c) => c.id === 'harpy')!
    expect(h).toMatchObject({ model: 'harpy', flies: true })
    // its GLB's clips: fly (= walk = idle), attack, hit, die; a flier shows only the fly gait
    const labels = buttons(['fly'], ['attack', 'hit', 'die'], h.labels).map((b) => b.label)
    expect(labels).toEqual(expect.arrayContaining(['Fly', 'Claw swipe']))
  })
})

describe('ice monsters', () => {
  it('has an arctic wolf (the wolf library\'s pale, arctic-type coat)', async () => {
    const { ALL } = await import('./menagerieLogic')
    const w = ALL.find((c) => c.id === 'wolf-pale')
    expect(w).toMatchObject({ species: 'wolf', variant: 'pale', name: 'Arctic wolf' })
  })
})

describe('camera focus', () => {
  it('follows a beast by its own position and a character by its object', async () => {
    const { focusOf } = await import('./menagerieLogic')
    const beast = { position: 'walking', object: { position: 'origin' } }
    expect(focusOf(beast, false)).toBe('walking')
    expect(focusOf(beast, true)).toBe('origin')
  })
})

describe('the new creatures are in the Menagerie for review', () => {
  it('wendigo and frost giant', () => {
    const ids = CHARACTERS.map((c) => c.id)
    for (const id of ['wendigo', 'frost-giant']) expect(ids).toContain(id)
  })
  it('the flying fae sorceress is gone (owner: flies, mech arm, not a fae)', () => {
    expect(ALL.map((c) => c.id)).not.toContain('fae')
    expect(ALL.some((c) => /sorceress/i.test(c.name))).toBe(false)
  })
})
