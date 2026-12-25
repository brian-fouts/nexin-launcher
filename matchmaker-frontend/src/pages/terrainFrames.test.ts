import { describe, expect, it } from 'vitest'
import { EMPTY_VIEW, FRAMES, frameUrl, gameOrigin, initialFrame, readPreview, toggleState } from './terrainFrames'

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
    expect(frameUrl(f, toggleState(f), LIVE)).toBe('https://arcade.loki-console.com/chonk-sticks?preview=fountain&hook=1&grapple=1&wade=1&zoom=0&debug=0&embed=1')
    expect(initialFrame('?pick=chonk-fountain')?.id).toBe('chonk-fountain')
  })
  it('the Chonk wading entry is listed (approved, not flagged) and carries its toggles (close-up and before off at first)', () => {
    const f = FRAMES.find((x) => x.id === 'chonk-wading')!
    expect(f.review).toBeUndefined()
    expect(f.query).toEqual({ preview: 'wade' })
    expect(frameUrl(f, toggleState(f), LIVE)).toBe('https://arcade.loki-console.com/chonk-sticks?preview=wade&wade=1&drag=1&throw=1&zoom=0&embed=1')
    expect(initialFrame('?pick=chonk-wading')?.id).toBe('chonk-wading')
  })
  it('the Chonk flare entry is listed, flagged for review, close-up / river / enemy view off at first', () => {
    const f = FRAMES.find((x) => x.id === 'chonk-flare')!
    expect(f.review).toBeTruthy()
    expect(frameUrl(f, toggleState(f), LIVE)).toBe('https://arcade.loki-console.com/chonk-sticks?preview=flare&zoom=0&follow=0&enemy=0&embed=1')
    expect(initialFrame('?pick=chonk-flare')?.id).toBe('chonk-flare')
  })
  it('the Chonk totem, mines and item icons entries are listed and flagged for review (step 7)', () => {
    for (const id of ['chonk-totem', 'chonk-mines', 'chonk-item-icons', 'chonk-giants-arm', 'chonk-grapple', 'chonk-backhook']) {
      const f = FRAMES.find((x) => x.id === id)!
      expect(f.review).toBeTruthy()
      expect(f.path).toBe('/chonk-sticks')
    }
    expect(FRAMES.find((x) => x.id === 'chonk-totem')!.query).toEqual({ preview: 'items' })
    expect(FRAMES.find((x) => x.id === 'chonk-item-icons')!.query).toEqual({ preview: 'itemicons' })
  })
  it('the Chonk wall entry is listed, flagged for review, close-up / river off at first', () => {
    const f = FRAMES.find((x) => x.id === 'chonk-wall')!
    expect(f.review).toBeTruthy()
    expect(frameUrl(f, toggleState(f), LIVE)).toBe('https://arcade.loki-console.com/chonk-sticks?preview=wall&zoom=0&follow=0&embed=1')
    expect(initialFrame('?pick=chonk-wall')?.id).toBe('chonk-wall')
  })
  it('the Nexin Nebula Scout, big hulls, station and dock are listed and flagged for review', () => {
    for (const kind of ['scout', 'dreadnought', 'interceptor', 'gunship', 'fighter', 'frigate', 'station', 'dock']) {
      const f = FRAMES.find((x) => x.id === `nebula-${kind}`)!
      expect(f.review).toBeTruthy()
      expect(frameUrl(f, toggleState(f), LIVE)).toBe(`https://arcade.loki-console.com/nexin-nebula?preview=${kind}&embed=1`)
    }
  })
  it('Nexin Nebula stands at the top of the page while it waits for review, and the page opens on it', () => {
    expect(FRAMES.slice(0, 3).map((f) => f.group)).toEqual(['Nexin Nebula', 'Nexin Nebula', 'Nexin Nebula'])
    expect(initialFrame('')?.id).toBe('nebula-scout')
  })
  it('points at the arcade sibling host on the live site, the local arcade dev server otherwise', () => {
    expect(gameOrigin('arcade', LIVE)).toBe('https://arcade.loki-console.com')
    expect(gameOrigin('arcade', { protocol: 'http:', hostname: 'localhost' })).toBe('http://localhost:5300')
  })
  it('carries the toggles in the frame address (the before view only when asked)', () => {
    const on = toggleState(bank)
    expect(frameUrl(bank, on, LIVE)).toBe('https://arcade.loki-console.com/chonk-sticks?preview=bank&fog=1&ally=1&hook=1&flare=1&embed=1')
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
  it('open the arcade arena preview on each arena (owner OK 2026-12-14: no longer flagged)', () => {
    const live = { protocol: 'https:', hostname: 'matchmaker.loki-console.com' }
    const q = FRAMES.find((f) => f.id === 'ctf-quarry')!, fort = FRAMES.find((f) => f.id === 'ctf-old-fort')!
    expect(frameUrl(q, toggleState(q), live)).toBe('https://arcade.loki-console.com/capture-the-flag?preview=arena&arena=quarry&gunners=1&watcher=0&close=0&embed=1')
    expect(frameUrl(fort, toggleState(fort), live)).toBe('https://arcade.loki-console.com/capture-the-flag?preview=arena&arena=fort&gunners=1&watcher=0&close=0&embed=1')
    expect(q.review).toBeUndefined()
    expect(fort.review).toBeUndefined()
  })
})

describe('Capture the Flag Gunner motion frame (flintlock-flags.md step 3, art AD6)', () => {
  it('opens the arcade motion preview with firing on, flagged for the step 4 motion review', () => {
    const live = { protocol: 'https:', hostname: 'matchmaker.loki-console.com' }
    const m = FRAMES.find((f) => f.id === 'ctf-gunner-motion')!
    expect(frameUrl(m, toggleState(m), live)).toBe('https://arcade.loki-console.com/capture-the-flag?preview=motion&fire=1&close=0&embed=1')
    expect(m.review!.join(' ')).toMatch(/legs stride/)
  })
})

describe('a framed preview draws nothing over the view (owner rule, verifier 2026-12-19)', () => {
  it('every game-drawn entry asks its preview to send its caption, buttons and framerate to the page', () => {
    for (const f of FRAMES) expect(new URL(frameUrl(f, toggleState(f), { protocol: 'https:', hostname: 'matchmaker.loki-console.com' })).searchParams.get('embed'), f.id).toBe('1')
  })
  it('reads the preview messages: caption, buttons, the one on, framerate', () => {
    let v = readPreview(EMPTY_VIEW, { source: 'nexin-preview', caption: 'Gunner motion: Run (forward), firing (game camera)' })!
    v = readPreview(v, { source: 'nexin-preview', buttons: [{ id: '', label: 'Cycle all' }, { id: 'run', label: 'Run (forward)' }] })!
    v = readPreview(v, { source: 'nexin-preview', on: 'run' })!
    v = readPreview(v, { source: 'nexin-preview', fps: 59.6 })!
    expect(v).toEqual({ caption: 'Gunner motion: Run (forward), firing (game camera)', buttons: [{ id: '', label: 'Cycle all' }, { id: 'run', label: 'Run (forward)' }], on: 'run', fps: 60 })
  })
  it('ignores other messages and anything not well formed', () => {
    expect(readPreview(EMPTY_VIEW, { caption: 'x' })).toBeNull()
    expect(readPreview(EMPTY_VIEW, 'nexin-preview')).toBeNull()
    const v = readPreview(EMPTY_VIEW, { source: 'nexin-preview', caption: 7, buttons: [{ id: 1, label: '<b>' }], fps: Infinity, on: {} })!
    expect(v).toEqual(EMPTY_VIEW)
  })
})
