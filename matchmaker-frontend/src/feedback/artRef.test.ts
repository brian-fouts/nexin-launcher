// What an art feedback says it is about (§12b, AF3): the server's shapes, defaults left out, one artRef per page.
import { describe, expect, it } from 'vitest'
import { ART_PAGES, ART_VIEW_MAX, artItem, artView } from './artRef'
import { feedbackInput } from './feedbackLogic'
import { ALL, PLAYER_COLORS, artRef as menagerieRef } from '../pages/menagerieLogic'
import { CHARACTERS } from '../pages/menagerieLogic'
import { artRef as crowdRef, crowdRoster } from '../pages/crowdLogic'
import { PIECES } from '../pages/terrainLogic'
import { FRAMES, artRef as terrainRef } from '../pages/terrainFrames'
import { BUILDINGS, artRef as strongholdRef } from '../pages/strongholdLogic'
import { EFFECTS, artRef as effectsRef } from '../pages/effectsLogic'
import { SOUNDS, artRef as soundsRef } from '../pages/soundsLogic'

// the server's checks (tech/player-feedback.md AF3)
const ITEM = /^[a-z0-9][a-z0-9._:-]{0,63}$/
const VIEW = /^([a-z0-9_]{1,16}=[A-Za-z0-9._:,+-]{1,48}( [a-z0-9_]{1,16}=[A-Za-z0-9._:,+-]{1,48})*)?$/
const ok = (r: { item: string; view: string }) => {
  expect(r.item).toMatch(ITEM)
  expect(r.item).not.toContain('..')
  expect(r.view).toMatch(VIEW)
  expect(r.view.length).toBeLessThanOrEqual(ART_VIEW_MAX)
}

const pike = ALL.find((c) => c.id === 'fang-soldier-pike')!
const menagerieStart = { creature: pike, clip: null, gait: 'walk', detail: 'high' as const, color: null, look: null, gun: null, victim: null, levels: false }

describe('artItem / artView', () => {
  it('items keep the server charset', () => {
    expect(artItem('fang-soldier-pike')).toBe('fang-soldier-pike')
    expect(artItem('A b')).toBe('a-b')
    expect(artItem('../x')).toBe('x')
    expect(artItem('pike\n')).toMatch(ITEM)
    expect(artItem('')).toBe('unknown')
    expect(artItem('x'.repeat(100))).toHaveLength(64)
  })
  it('only non-default pairs, values reduced to the charset', () => {
    expect(artView([['clip', 'pike-thrust'], ['detail', 'high', 'high'], ['colour', '#2f6fdf', '#d62828'], ['gun', null], ['levels', true, false]]))
      .toBe('clip=pike-thrust colour=2f6fdf levels=on')
    expect(artView([['bad key!', '<b>\u202e x'], ['empty', '#']])).toBe('badkey=bx')
    expect(artView([])).toBe('')
  })
  it('cut at whole pairs to 160 characters', () => {
    const v = artView(Array.from({ length: 20 }, (_, i) => [`k${i}`, 'v'.repeat(48)] as [string, string]))
    expect(v.length).toBeLessThanOrEqual(ART_VIEW_MAX)
    expect(v).toMatch(VIEW)
    expect(v.split(' ')).toHaveLength(3)
  })
})

describe('artRef per page', () => {
  it('Menagerie: the pike after Pike thrust', () => {
    expect(menagerieRef({ ...menagerieStart, clip: 'Pike thrust' })).toEqual({ page: 'menagerie', item: 'fang-soldier-pike', view: 'clip=pike-thrust' })
  })
  it('Menagerie: defaults left out, every set control in', () => {
    expect(menagerieRef(menagerieStart).view).toBe('')
    expect(menagerieRef({ ...menagerieStart, color: PLAYER_COLORS[0], look: 'plain' }).view).toBe('')
    const r = menagerieRef({ creature: pike, clip: 'Jog', gait: 'run', detail: 'low', color: PLAYER_COLORS[1], look: 'drained', gun: 'musket', victim: 'man', levels: true })
    expect(r.view).toBe('clip=jog gait=run detail=low colour=2f6fdf look=drained gun=musket victim=man levels=on')
    ok(r)
  })
  it('Menagerie: a reported paused frame leads the line (owner 2026-12-19)', () => {
    const r = menagerieRef({ ...menagerieStart, clip: 'Pike thrust', frame: { clip: 'thrust', t: 0.4, cam: [2, 1.5, 3, 0, 1, 0] } })
    expect(r.view).toBe('frame=thrust:0.4 cam=2,1.5,3,0,1,0 clip=pike-thrust')
    ok(r)
  })
  it('Crowd: who (or everyone) and the changed controls', () => {
    expect(crowdRef({ only: null, count: 100, detail: 'game', fire: false, shadows: false })).toEqual({ page: 'crowd', item: 'everyone', view: '' })
    expect(crowdRef({ only: { id: 'gunner' }, count: 200, detail: 'hero', fire: true, shadows: true }))
      .toEqual({ page: 'crowd', item: 'gunner', view: 'count=200 detail=hero moves=attack shadows=on' })
  })
  it('Terrain: a piece with its light, a game-drawn entry with its changed toggles', () => {
    const fang = PIECES.find((p) => p.fang)!, plain = PIECES.find((p) => !p.fang)!
    expect(terrainRef({ frame: null, piece: fang, time: 'noon', toggles: {} })).toEqual({ page: 'terrain', item: fang.id, view: '' })
    expect(terrainRef({ frame: null, piece: fang, time: 'night', toggles: {} }).view).toBe('time=night')
    expect(terrainRef({ frame: null, piece: plain, time: 'night', toggles: {} }).view).toBe('')
    const f = FRAMES.find((x) => x.toggles.length)!
    const t = f.toggles[0]
    const r = terrainRef({ frame: f, piece: plain, time: 'night', toggles: { [t.key]: !t.on } })
    expect(r.item).toBe(f.id)
    expect(r.view).toBe(`${t.key.toLowerCase().replace(/[^a-z0-9_]/g, '')}=${t.on ? 'off' : 'on'}`)
  })
  it('Stronghold: only the controls the building has', () => {
    const base = { level: 1, stage: 0, burning: false, firing: false, gameCam: false, fang: { tier: 'wood', state: 'built', time: 'noon', gameCam: false }, fill: -1 }
    const tower = BUILDINGS.find((b) => b.kind === 'tower')!, castle = BUILDINGS.find((b) => b.kind === 'castle')!
    const fang = BUILDINGS.find((b) => b.kind === 'fang')!
    expect(strongholdRef({ ...base, b: tower })).toEqual({ page: 'stronghold', item: tower.id, view: '' })
    expect(strongholdRef({ ...base, b: tower, level: 7, firing: true }).view).toBe('level=7 fire=on')
    expect(strongholdRef({ ...base, b: castle, stage: 3, burning: true }).view).toBe('stage=3 fire=on')
    expect(strongholdRef({ ...base, b: fang, fang: { tier: 'stone', state: 'damaged', time: 'night', gameCam: true } }).view)
      .toBe('tier=stone state=damaged light=night cam=game')
  })
  it('Effects: the effect id', () => {
    expect(effectsRef(EFFECTS[0])).toEqual({ page: 'effects', item: EFFECTS[0].id, view: '' })
  })
  it('Sounds: page sounds (an accepted art page), the sound id as the item (M4)', () => {
    expect(ART_PAGES).toContain('sounds')
    expect(soundsRef(SOUNDS[0])).toEqual({ page: 'sounds', item: SOUNDS[0].id, view: '' })
    const r = soundsRef(SOUNDS[0])
    expect(feedbackInput('art', 'too loud', 'T', 'G', r)).toMatchObject({ kind: 'art', art_page: 'sounds', art_item: SOUNDS[0].id })
  })
  it('every item id on the art pages is sent as is (already in the server charset)', () => {
    for (const x of [...ALL, ...crowdRoster(CHARACTERS), ...PIECES, ...FRAMES, ...BUILDINGS, ...EFFECTS, ...SOUNDS]) {
      expect(artItem(x.id), x.id).toBe(x.id)
    }
  })
})

describe('feedbackInput keys (server: a present key counts as sent)', () => {
  const ref = { page: 'effects' as const, item: 'fire', view: '' }
  it('art sends only kind, body and the three art keys', () => {
    expect(feedbackInput('art', ' hot ', 'T', 'G', ref)).toEqual({ kind: 'art', body: 'hot', art_page: 'effects', art_item: 'fire', art_view: '' })
  })
  it('other kinds never carry an art key, even when one is passed', () => {
    for (const k of ['platform', 'game', 'pitch'] as const) expect(Object.keys(feedbackInput(k, 'x', 'T', 'G', ref)).filter((x) => x.startsWith('art_'))).toEqual([])
  })
})
