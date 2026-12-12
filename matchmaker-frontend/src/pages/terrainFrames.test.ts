import { describe, expect, it } from 'vitest'
import { FRAMES, frameUrl, gameOrigin, initialFrame, toggleState } from './terrainFrames'

const LIVE = { protocol: 'https:', hostname: 'matchmaker.loki-console.com' }

describe('Terrain frames (game-drawn 2D terrain in a frame)', () => {
  const bank = FRAMES.find((f) => f.id === 'chonk-bank')!
  it('the Chonk bank entry is listed and flagged for the owner\'s review', () => {
    expect(bank.review).toBeTruthy()
    expect(bank.toggles.map((t) => t.key)).toEqual(['fog', 'ally', 'hook', 'flare', 'old'])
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
