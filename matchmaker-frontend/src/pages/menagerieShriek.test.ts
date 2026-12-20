// @ts-expect-error: node built-ins have no types in this browser tsconfig (the test runs in Node)
import { readFileSync } from 'node:fs'
import credits from '../../public/sfx/CREDITS.txt?raw'
import tsx from './Menagerie.tsx?raw'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SHRIEK_AT } from './airborne'
import { SHRIEK_GAP_MS, SHRIEK_MAX, SHRIEK_SOUND_URL, SHRIEK_VOL, ShriekGate, ShriekSound, hasShriekSound } from './menagerieShriek'

// sha256 of arcade-frontend/public/sfx/harpy_shriek.mp3: the Menagerie copy must be byte-identical (one recording)
const GAME_FILE_SHA256 = 'dad9fb1aca1a6993c8c03c2d4547c0b7bbe85f3dc0d358825f5ab878e66d177c' // pass B: owl pitched down over wing flaps

function fakes() {
  const started: number[] = []
  let decodes = 0, fetches = 0, t = 0
  const ctx = {
    currentTime: 10, state: 'running' as AudioContextState, destination: {} as AudioDestinationNode, resume: () => Promise.resolve(),
    createGain: () => ({ gain: { value: 1 }, connect: (x: unknown) => x }) as unknown as GainNode,
    createBufferSource: () => ({ buffer: null, connect: (x: unknown) => x, start: (w: number) => started.push(w) }) as unknown as AudioBufferSourceNode,
  }
  vi.stubGlobal('fetch', (u: string) => { fetches++; expect(u).toBe(SHRIEK_SOUND_URL); return Promise.resolve({ arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) }) })
  const s = new ShriekSound(() => ctx, () => ({ decodeAudioData: () => { decodes++; return Promise.resolve({} as AudioBuffer) } }), () => t)
  return { s, started, ctx, set: (ms: number) => { t = ms }, counts: () => ({ decodes, fetches }) }
}

afterEach(() => vi.unstubAllGlobals())

describe('Menagerie Harpy Shriek button sound (art step 11, OW15)', () => {
  it('only the Harpy\'s Shriek button has it (not its rake, not the Wendigo\'s roar-shriek)', () => {
    expect(hasShriekSound('harpy', 'shriek')).toBe(true)
    expect(hasShriekSound('harpy', 'attack')).toBe(false)
    expect(hasShriekSound('wendigo', 'roar')).toBe(false)
    expect(SHRIEK_VOL).toBeLessThanOrEqual(0.5)
  })

  it('one play per press, on the scream frame (SHRIEK_AT after the press), decoded once', async () => {
    const f = fakes()
    await f.s.preload()
    expect(await f.s.press()).toBe(true)
    expect(f.started).toEqual([10 + SHRIEK_AT])
    f.set(600); f.ctx.currentTime = 10.6
    expect(await f.s.press()).toBe(true)
    expect(f.started).toHaveLength(2)
    expect(f.counts()).toEqual({ decodes: 1, fetches: 1 })
  })

  it('spamming the button: ≤ 1 start per 0.5 s, ≤ 2 at once (fake clock)', async () => {
    const f = fakes()
    let ok = 0
    for (let t = 0; t < 3000; t += 50) { f.set(t); if (await f.s.press()) ok++ }
    expect(ok).toBe(3000 / SHRIEK_GAP_MS)
    const g = new ShriekGate()
    let max = 0
    for (let t = 0; t < 5000; t += 5) { g.allow(t, 0); max = Math.max(max, g.playing(t)) }
    expect(max).toBeLessThanOrEqual(SHRIEK_MAX)
  })

  it('the shipped file is the game\'s file, byte-identical, credited', async () => {
    const b: Uint8Array = readFileSync(new URL('../../public/sfx/harpy_shriek.mp3', import.meta.url))
    expect(b.length).toBeLessThanOrEqual(60 * 1024)
    const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(b)))
    expect(Array.from(h, (x) => x.toString(16).padStart(2, '0')).join('')).toBe(GAME_FILE_SHA256)
    expect(credits).toContain('https://freesound.org/people/Yacob_l/sounds/397690/')
  })

  it('Menagerie.tsx plays it on the press, before the clip is awaited, and preloads it with the Harpy', () => {
    const src = tsx
    expect(src).toMatch(/if \(hasShriekSound\(creature\.id, b\.verb\)\) void \(shriek\.current \?\?= new ShriekSound\(\)\)\.press\(\)[^\n]*\n(\s*const n = \+\+pressSeq\.current\n)?\s*const r = await (s\.act\(b\.verb\)|pressAction\(\(v\) => s\.act\(v\), b\.verb)/) // (pressAction: the button's lead-in, LEAD_IN)
    expect(src).toMatch(/\.preload\(\)/)
  })
})
