import { describe, expect, it } from 'vitest'
import { FRAMES, frameUrl, gameOrigin, initialFrame, toggleState } from './terrainFrames'

const LIVE = { protocol: 'https:', hostname: 'matchmaker.loki-console.com' }

describe('Terrain frames (game-drawn 2D terrain in a frame)', () => {
  const bank = FRAMES.find((f) => f.id === 'chonk-bank')!
  it('the Chonk bank entry is listed; approved, so not flagged for review (owner 2026-12-13)', () => {
    expect(bank.review).toBeUndefined()
    expect(bank.toggles.map((t) => t.key)).toEqual(['fog', 'ally', 'hook', 'flare', 'old'])
  })
  it('the Chonk fountain entry is listed (approved, not flagged) and carries its toggles (close-up and outline off at first)', () => {
    const f = FRAMES.find((x) => x.id === 'chonk-fountain')!
    expect(f.review).toBeUndefined()
    expect(f.query).toEqual({ preview: 'fountain' })
    expect(frameUrl(f, toggleState(f), LIVE)).toBe('https://arcade.loki-console.com/chonk-sticks?preview=fountain&hook=1&grapple=1&wade=1&zoom=0&debug=0')
    expect(initialFrame('?pick=chonk-fountain')?.id).toBe('chonk-fountain')
  })
  it('the Chonk wading entry is listed (approved, not flagged) and carries its toggles (close-up and before off at first)', () => {
    const f = FRAMES.find((x) => x.id === 'chonk-wading')!
    expect(f.review).toBeUndefined()
    expect(f.query).toEqual({ preview: 'wade' })
    expect(frameUrl(f, toggleState(f), LIVE)).toBe('https://arcade.loki-console.com/chonk-sticks?preview=wade&wade=1&drag=1&throw=1&zoom=0')
    expect(initialFrame('?pick=chonk-wading')?.id).toBe('chonk-wading')
  })
  it('points at the arcade sibling host on the live site, the local arcade dev server otherwise', () => {
    expect(gameOrigin('arcade', LIVE)).toBe('https://arcade.loki-console.com')
    expect(gameOrigin('arcade', { protocol: 'http:', hostname: 'localhost' })).toBe('http://localhost:5300')
  })
  it('carries the toggles in the frame address (the before view only when asked)', () => {
    const on = toggleState(bank)
    expect(frameUrl(bank, on, LIVE)).toBe('https://arcade.loki-console.com/chonk-sticks?preview=bank&fog=1&ally=1&hook=1&flare=1')
    expect(frameUrl(bank, { ...on, fog: false, old: true }, LIVE)).toContain('fog=0')
    expect(frameUrl(bank, { ...on, old: true }, LIVE)).toContain('old=1')
  })
  it('opens on ?pick=<id>, else the first entry waiting for review; a 3D piece pick leaves the frame closed', () => {
    expect(initialFrame('?pick=chonk-bank')?.id).toBe('chonk-bank')
    expect(initialFrame('')?.id).toBe(FRAMES.find((f) => f.review)?.id)
    expect(initialFrame('?pick=pine')).toBeNull()
  })
})

describe('Capture the Flag arena frames', () => {
  it('open the arcade arena preview on each arena, flagged for review, Quarry first', () => {
    const live = { protocol: 'https:', hostname: 'matchmaker.loki-console.com' }
    const q = FRAMES.find((f) => f.id === 'ctf-quarry')!, fort = FRAMES.find((f) => f.id === 'ctf-old-fort')!
    expect(frameUrl(q, toggleState(q), live)).toBe('https://arcade.loki-console.com/capture-the-flag?preview=arena&arena=quarry&gunners=1&watcher=0&close=0')
    expect(frameUrl(fort, toggleState(fort), live)).toBe('https://arcade.loki-console.com/capture-the-flag?preview=arena&arena=fort&gunners=1&watcher=0&close=0')
    expect(q.review && fort.review).toBeTruthy()
    expect(initialFrame('')?.id).toBe('ctf-quarry')
  })
})
