// @ts-ignore: a Node builtin (vitest runs in Node)
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { LISTING, LISTING_SRC, listingPicture } from './listingArt'

const HERE = new URL('.', import.meta.url).pathname
const DIR = `${HERE}listing/`
const KB = 1024
const read = (path: string): Uint8Array => new Uint8Array(readFileSync(path))
const onDisk: string[] = existsSync(DIR) ? (readdirSync(DIR) as string[]).filter((f) => f.endsWith('.webp')).sort() : []
const mapped = Object.values(LISTING).map((e) => `${e.file}.webp`)

type WebpInfo = { width: number; height: number; chunks: string[] }
const ascii = (b: Uint8Array, at: number, n: number) => String.fromCharCode(...b.subarray(at, at + n))

/** Minimal WebP header reader (no dependency): canvas size from VP8X / VP8 / VP8L, plus the chunk list. */
function readWebp(b: Uint8Array): WebpInfo {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  const u24 = (at: number) => b[at] | (b[at + 1] << 8) | (b[at + 2] << 16)
  if (b.length < 30 || ascii(b, 0, 4) !== 'RIFF' || ascii(b, 8, 4) !== 'WEBP') throw new Error('not RIFF/WEBP')
  if (v.getUint32(4, true) + 8 !== b.length) throw new Error('RIFF size mismatch')
  const chunks: string[] = []
  let width = 0, height = 0
  for (let off = 12; off + 8 <= b.length;) {
    const id = ascii(b, off, 4)
    const size = v.getUint32(off + 4, true)
    const d = off + 8
    chunks.push(id)
    if (id === 'VP8X') {
      width = u24(d + 4) + 1
      height = u24(d + 7) + 1
    } else if (id === 'VP8 ' && !width) {
      if (b[d + 3] !== 0x9d || b[d + 4] !== 0x01 || b[d + 5] !== 0x2a) throw new Error('bad VP8 start code')
      width = v.getUint16(d + 6, true) & 0x3fff
      height = v.getUint16(d + 8, true) & 0x3fff
    } else if (id === 'VP8L' && !width) {
      if (b[d] !== 0x2f) throw new Error('bad VP8L signature')
      const bits = v.getUint32(d + 1, true)
      width = (bits & 0x3fff) + 1
      height = ((bits >>> 14) & 0x3fff) + 1
    }
    off = d + size + (size & 1)
  }
  if (!width) throw new Error('no image chunk')
  return { width, height, chunks }
}

const cat = (parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) { out.set(p, at); at += p.length }
  return out
}
const tag = (id: string, n: number) => {
  const h = new Uint8Array(8)
  h.set([...id].map((c) => c.charCodeAt(0)))
  new DataView(h.buffer).setUint32(4, n, true)
  return h
}
function riff(...chunks: [string, Uint8Array][]): Uint8Array {
  const body = cat(chunks.flatMap(([id, data]) => [tag(id, data.length), data, new Uint8Array(data.length & 1)]))
  const h = tag('RIFF', body.length + 4)
  return cat([h, new Uint8Array([...'WEBP'].map((c) => c.charCodeAt(0))), body])
}
const vp8 = (w: number, h: number) => {
  const d = new Uint8Array(20); d.set([0, 0, 0, 0x9d, 0x01, 0x2a])
  const v = new DataView(d.buffer); v.setUint16(6, w, true); v.setUint16(8, h, true); return d
}
const vp8l = (w: number, h: number) => {
  const d = new Uint8Array(20); d[0] = 0x2f
  new DataView(d.buffer).setUint32(1, ((w - 1) | ((h - 1) << 14)) >>> 0, true); return d
}
const vp8x = (w: number, h: number) => {
  const d = new Uint8Array(10)
  d.set([(w - 1) & 255, ((w - 1) >> 8) & 255, (w - 1) >> 16, (h - 1) & 255, ((h - 1) >> 8) & 255, (h - 1) >> 16], 4); return d
}

describe('WebP header reader', () => {
  it('reads VP8, VP8L and VP8X sizes and lists metadata chunks', () => {
    expect(readWebp(riff(['VP8 ', vp8(256, 256)]))).toMatchObject({ width: 256, height: 256 })
    expect(readWebp(riff(['VP8L', vp8l(256, 200)]))).toMatchObject({ width: 256, height: 200 })
    const x = readWebp(riff(['VP8X', vp8x(300, 256)], ['VP8 ', vp8(300, 256)], ['EXIF', new Uint8Array(3)]))
    expect(x).toMatchObject({ width: 300, height: 256 })
    expect(x.chunks).toContain('EXIF')
  })
  it('rejects non-WebP files', () => {
    expect(() => readWebp(new Uint8Array([0x89, 0x50, 0x4e, 0x47, ...new Array(40).fill(0)]))).toThrow()
  })
})

describe('listing pictures', () => {
  it('maps every committed picture and every map entry has a file', () => {
    expect(onDisk).toEqual([...mapped].sort())
    for (const e of Object.values(LISTING)) {
      expect(LISTING_SRC[e.file], e.file).toBeTruthy()
      expect(e.alt.trim().length, e.file).toBeGreaterThan(0)
    }
  })

  it('each picture is a 256x256 WebP, 4-40 KB, without EXIF/XMP/ICC chunks; the set is <= 400 KB', () => {
    let total = 0
    for (const f of onDisk) {
      const b = read(DIR + f)
      total += b.length
      expect(b.length, f).toBeLessThanOrEqual(40 * KB)
      expect(b.length, `${f} > 4 KB so Vite never inlines it`).toBeGreaterThan(4 * KB)
      const info = readWebp(b)
      expect([info.width, info.height], f).toEqual([256, 256])
      expect(info.chunks.filter((c) => c === 'EXIF' || c === 'XMP ' || c === 'ICCP'), f).toEqual([])
    }
    expect(total).toBeLessThanOrEqual(400 * KB)
  })

  it('Ice Shenanigans shows the baked goblin in the snowbank with its own alt text (icon plan step 3)', () => {
    expect(LISTING['Ice Shenanigans']).toEqual({ file: 'ice-shenanigans', alt: 'Goblin face-down in a snowbank' })
    expect(listingPicture('Ice Shenanigans')?.alt).toBe('Goblin face-down in a snowbank')
  })

  it('Of Fire and Fang shows the baked night scene with its own alt text (step 4b)', () => {
    expect(LISTING['Of Fire and Fang']).toEqual({ file: 'of-fire-and-fang', alt: 'Hero in torchlight, a vampire at the treeline' })
    expect(listingPicture('Of Fire and Fang')?.alt).toBe('Hero in torchlight, a vampire at the treeline')
  })

  it('CREDITS.txt names every mapped picture', () => {
    if (!mapped.length) return
    const credits = readFileSync(DIR + 'CREDITS.txt', 'utf8') as string
    for (const f of mapped) expect(credits, f).toContain(f)
  })

  it('looks up by exact own name only', () => {
    for (const n of ['constructor', '__proto__', 'toString', '<img src=x onerror=alert(1)>', '']) {
      expect(listingPicture(n), n).toBeUndefined()
    }
    for (const [name, e] of Object.entries(LISTING)) {
      expect(listingPicture(name)).toEqual({ src: LISTING_SRC[e.file], alt: e.alt })
      expect(listingPicture(name.toLowerCase() + ' ')).toBeUndefined()
    }
  })

  it('listingArt.ts imports only the .webp pictures (no three.js, game modules or tools)', () => {
    const src = readFileSync(HERE + 'listingArt.ts', 'utf8') as string
    // the catalog data lives in listingData.ts (pure, no imports) so the build's link preview pages can read it
    expect([...src.matchAll(/^\s*import\s.*$/gm)].map((m) => m[0])).toEqual(["import { LISTING, type ListingEntry } from './listingData'"])
    expect(readFileSync(HERE + 'listingData.ts', 'utf8') as string).not.toMatch(/^\s*import\s/m)
    expect([...src.matchAll(/import\.meta\.glob[^(]*\(\s*'([^']+)'/g)].map((m) => m[1])).toEqual(['./listing/*.webp'])
  })
})
