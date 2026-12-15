// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { fromAddress, pathFor, showInAddress, slugify, slugOf, type Named } from './shareLink'
import { ALL, FIRST, startCreature } from './menagerieLogic'
import { FRAMES, TERRAIN_ENTRIES, initialTerrain } from './terrainFrames'
import { PIECES } from './terrainLogic'
import { BUILDINGS, startBuilding } from './strongholdLogic'

describe('shareLink', () => {
  afterEach(() => window.history.replaceState(null, '', '/'))

  it('slugs read like the name', () => {
    expect(slugify('Frost Giant')).toBe('frost-giant')
    expect(slugify("Ogre's Hut (lvl 2)")).toBe('ogres-hut-lvl-2')
    expect(slugify('Élan  ')).toBe('elan')
  })

  it('falls back to the id when two names give the same slug', () => {
    const list = [{ id: 'a', name: 'Tree' }, { id: 'b', name: 'tree' }, { id: 'c', name: 'Rock' }]
    expect(slugOf(list, list[0])).toBe('a')
    expect(slugOf(list, list[2])).toBe('rock')
  })

  it('/menagerie/vampire opens the creature named Vampire (not the Bloodreaver, whose id is vampire)', () => {
    expect(startCreature('', '/menagerie/vampire').name).toBe('Vampire')
    expect(startCreature('', '/menagerie/Vampire/').name).toBe('Vampire')
    expect(startCreature('', '/menagerie/bloodreaver').id).toBe('vampire')
  })

  it('old links still work: ids in the path and ?pick=<id>', () => {
    expect(startCreature('', '/menagerie/vampire-demon').name).toBe('Vampire')
    expect(startCreature('?pick=harpy', '/menagerie').id).toBe('harpy')
    expect(startBuilding(`?pick=${BUILDINGS[1].id}`).id).toBe(BUILDINGS[1].id)
    expect(startCreature('', '/menagerie/no-such-thing')).toBe(FIRST)
    expect(startCreature('', '/menagerie/%E0%A4%A')).toBe(FIRST) // bad escape
  })

  const pages: [string, readonly Named[], (search: string, pathname: string) => Named][] = [
    ['menagerie', ALL, startCreature],
    ['terrain', TERRAIN_ENTRIES, (s, p) => { const t = initialTerrain(s, p); return t.frame ?? t.piece }],
    ['stronghold', BUILDINGS, startBuilding],
  ]
  for (const [page, list, start] of pages) {
    it(`every ${page} item has its own readable link that opens it`, () => {
      const paths = list.map((x) => pathFor(page, list, x))
      expect(new Set(paths).size).toBe(list.length)
      for (const [i, x] of list.entries()) {
        expect(paths[i]).toMatch(new RegExp(`^/${page}/[a-z0-9-]+$`))
        expect(start('', paths[i]).id).toBe(x.id)
        expect(fromAddress(list, page, paths[i], '')?.id).toBe(x.id)
      }
    })
  }

  it('terrain links open game-drawn frames and 3D pieces; a bare /terrain opens on the flagged frame as before', () => {
    const f = FRAMES[0], p = PIECES[PIECES.length - 1]
    expect(initialTerrain('', pathFor('terrain', TERRAIN_ENTRIES, f)).frame?.id).toBe(f.id)
    const t = initialTerrain('', pathFor('terrain', TERRAIN_ENTRIES, p))
    expect(t.frame).toBeNull()
    expect(t.piece.id).toBe(p.id)
    expect(initialTerrain('', '/terrain').frame).toBe(FRAMES.find((x) => x.review) ?? null)
  })

  it('picking puts the readable link in the address bar, drops ?pick and keeps other params', () => {
    window.history.replaceState(null, '', '/menagerie?pick=harpy&detail=low')
    const v = ALL.find((c) => c.name === 'Vampire')!
    showInAddress('menagerie', ALL, v)
    expect(window.location.pathname).toBe('/menagerie/vampire')
    expect(window.location.search).toBe('?detail=low')
  })
})
