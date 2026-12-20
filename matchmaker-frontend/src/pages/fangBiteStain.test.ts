// Of Fire and Fang 12.7 (owner e0169739): the bite stain the artist hands to the code. fangBiteStain.json holds, per
// victim, the bite point and a 3 x 11 strip on the neck (Neck bone local space, the fed-on pose); bite_stain.png is
// the stain (RGB the two README blood colours, A the reveal order: alpha test 1 - growth). Same files in arcade.
import { describe, expect, it } from 'vitest'
import STAIN from './fangBiteStain.json'

type Entry = { neck: string; bite: number[]; metresPerUnit: number; rows: number; cols: number; positions: number[]; normals: number[]; ground?: number[]; groundDir?: number[]; groundUp?: number[] }
const S = STAIN as Record<string, Entry>
const VICTIMS = ['fang-worker', 'fang-worker-girl', 'fang-soldier', 'fang-hero', 'red-deer-hind', 'red-deer']

// node's fs and zlib without @types/node (the build's tsc has none): imported by a name vite leaves alone
type Node = { readFileSync(p: URL): Uint8Array; inflateSync(b: Uint8Array): Uint8Array }
const node = async (m: string) => (await import(/* @vite-ignore */ ['node', m].join(':'))) as Node

/** The RGBA pixels of an 8-bit RGBA PNG written with filter 0 on every row (as the stain is). */
async function png(file: URL) {
  const b = (await node('fs')).readFileSync(file), dv = new DataView(b.buffer, b.byteOffset, b.byteLength)
  let at = 8, w = 0, h = 0
  const idat: Uint8Array[] = []
  while (at < b.length) {
    const len = dv.getUint32(at), type = String.fromCharCode(...b.subarray(at + 4, at + 8)), d = b.subarray(at + 8, at + 8 + len)
    if (type === 'IHDR') { w = dv.getUint32(at + 8); h = dv.getUint32(at + 12); expect([d[8], d[9]]).toEqual([8, 6]) }
    if (type === 'IDAT') idat.push(d)
    at += 12 + len
  }
  const all = new Uint8Array(idat.reduce((n, x) => n + x.length, 0))
  idat.reduce((o, x) => (all.set(x, o), o + x.length), 0)
  const raw = (await node('zlib')).inflateSync(all), px = new Uint8Array(w * h * 4)
  for (let j = 0; j < h; j++) { expect(raw[j * (w * 4 + 1)]).toBe(0); px.set(raw.subarray(j * (w * 4 + 1) + 1, (j + 1) * (w * 4 + 1)), j * w * 4) }
  return { w, h, px }
}

describe('fang bite stain', () => {
  it('has a strip and bite point for every victim, <= 40 tris, near the neck', () => {
    for (const v of VICTIMS) {
      const e = S[v]
      expect(e, v).toBeTruthy()
      expect(e.positions.length).toBe(e.rows * e.cols * 3)
      expect(e.normals.length).toBe(e.positions.length)
      expect((e.rows - 1) * (e.cols - 1) * 2).toBeLessThanOrEqual(40)
      expect(e.bite.length).toBe(3)
      // the bite within 25 cm of the neck bone (a deer's within 50 cm: its throat near the head, on the low end of a long
      // neck bowed to the ground, where his snout reaches); the strip within 50 cm (it runs down to the collar and ground)
      expect(Math.hypot(...e.bite) * e.metresPerUnit, v).toBeLessThan(/deer/.test(v) ? 0.5 : 0.25)
      for (let i = 0; i < e.positions.length; i += 3) expect(Math.hypot(...e.positions.slice(i, i + 3)) * e.metresPerUnit).toBeLessThan(0.5)
      for (let i = 0; i < e.normals.length; i += 3) expect(Math.hypot(...e.normals.slice(i, i + 3))).toBeCloseTo(1, 2)
    }
  })

  it('humans: a ground stain beside the outer side of the neck, <= 20 cm out from the bite, flat on the ground', async () => {
    for (const v of VICTIMS.slice(0, 4)) {
      const e = S[v]
      expect(e.ground && e.groundDir && e.groundUp, v).toBeTruthy()
      const d = Math.hypot(...e.ground!.map((x, k) => x - e.bite[k])) * e.metresPerUnit
      expect(d, v).toBeLessThanOrEqual(0.45) // includes the drop from the neck to the ground (the soldier lies highest)
      const up = e.groundUp!, dir = e.groundDir!, g = e.ground!.map((x, k) => x - e.bite[k])
      const along = g.reduce((a, x, k) => a + x * dir[k], 0) * e.metresPerUnit
      expect(along, v).toBeLessThanOrEqual(0.2) // out from under the neck on the open side, seen past both bodies
      expect(Math.abs(dir.reduce((a, x, k) => a + x * up[k], 0))).toBeLessThan(1e-3) // flat
    }
    const { w, h, px } = await png(new URL('../../public/art-textures/fang/bite_ground.png', import.meta.url))
    expect([w, h]).toEqual([128, 128])
    let shown = 0
    for (let i = 0; i < w * h; i++) { const a = px[i * 4 + 3]; expect(a).toBeLessThan(255); if (a) shown++ }
    expect(shown / (w * h)).toBeLessThan(0.35) // a small stain on 15 x 15 cm, never a pool
  })

  it('is in the two README blood colours only, hidden at no growth, and grows from the bite', async () => {
    const { w, h, px } = await png(new URL('../../public/art-textures/fang/bite_stain.png', import.meta.url))
    const FRESH = [0x6e, 0x0f, 0x12], DRY = [0x3e, 0x0a, 0x0c]
    let shown = 0, first = -1
    for (let i = 0; i < w * h; i++) {
      const a = px[i * 4 + 3]
      expect(a).toBeLessThan(255) // alpha test 1.0 (no growth) shows nothing
      if (!a) continue
      shown++
      // every shown texel lies between fresh and dried (a mix of the two colours, never brighter)
      for (let c = 0; c < 3; c++) { expect(px[i * 4 + c]).toBeGreaterThanOrEqual(DRY[c]); expect(px[i * 4 + c]).toBeLessThanOrEqual(FRESH[c]) }
      if (first < 0 || a > px[first * 4 + 3]) first = i
    }
    expect(shown).toBeGreaterThan(200)
    // the first texel to show is at the bite: 3 cm below the top, middle of the strip (0.08 x 0.28 m)
    const x = ((first % w) + 0.5) / w * 0.08, y = (Math.floor(first / w) + 0.5) / h * 0.28
    expect(Math.hypot(x - 0.04, y - 0.03)).toBeLessThan(0.01)
  })
})

describe('fed-on is a pose, not a button', () => {
  it('a victim with a fed-on clip gets no Fed-on button', async () => {
    const { buttons } = await import('./menagerieLogic')
    expect(buttons(['walk'], ['die', 'fed-on', 'hit']).map((b) => b.verb)).not.toContain('fed-on')
  })
})
