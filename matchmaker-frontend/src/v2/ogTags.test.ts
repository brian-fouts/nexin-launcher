// @vitest-environment node
// Link previews (S7): the built index.html carries static Open Graph tags and the committed og:image fits the rules.
// @ts-ignore: a Node builtin (vitest runs in Node)
import { readFileSync, statSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { build, type Rollup } from 'vite'
import { escapeAttr, gamePage, ogCatalog, ogPages, SITE } from '../build/ogPages'
import { LISTING } from './listingData'
import { SYNOPSIS } from './synopsisData'

const root = decodeURIComponent(new URL('../..', import.meta.url).pathname)

/** Production build of index.html only: the app entry is stubbed so this stays fast. With the og pages plugin. */
async function builtOutput(): Promise<Rollup.RollupOutput['output']> {
  const out = (await build({
    root,
    configFile: false,
    logLevel: 'silent',
    publicDir: false,
    plugins: [{
      name: 'stub-app-entry',
      enforce: 'pre',
      resolveId: (id) => (id.endsWith('/src/main.tsx') ? '\0stub-main' : null),
      load: (id) => (id === '\0stub-main' ? 'export {}' : null),
    }, ogPages({ publicDir: `${root}/public` })],
    build: { write: false },
  })) as Rollup.RollupOutput
  return out.output
}

async function builtIndexHtml(): Promise<string> {
  const out = (await build({
    root,
    configFile: false,
    logLevel: 'silent',
    publicDir: false,
    plugins: [{
      name: 'stub-app-entry',
      enforce: 'pre',
      resolveId: (id) => (id.endsWith('/src/main.tsx') ? '\0stub-main' : null),
      load: (id) => (id === '\0stub-main' ? 'export {}' : null),
    }],
    build: { write: false },
  })) as Rollup.RollupOutput
  const html = out.output.find((o) => o.fileName === 'index.html')
  if (!html || html.type !== 'asset') throw new Error('no index.html in the build')
  return String(html.source)
}

describe('Open Graph tags (S7)', () => {
  it('built index.html has the static tags and no template leftovers', async () => {
    const html = await builtIndexHtml()
    const meta = (attr: string, key: string) =>
      html.match(new RegExp(`<meta ${attr}="${key}" content="([^"]*)"`))?.[1]
    expect(meta('property', 'og:title')).toBe('Nexin')
    expect(meta('property', 'og:description')).toBe('Come play with me')
    expect(meta('property', 'og:type')).toBe('website')
    expect(meta('property', 'og:url')).toBe('https://matchmaker.loki-console.com/')
    expect(meta('property', 'og:image')).toBe('https://matchmaker.loki-console.com/og-image.png')
    expect(meta('name', 'twitter:card')).toBe('summary_large_image')
    for (const leftover of ['{{', '${', '%VITE']) expect(html).not.toContain(leftover)
  }, 60_000)

  it('og-image.png is a 1200x630 PNG of at most 300 KB', () => {
    const file = new URL('../../public/og-image.png', import.meta.url)
    expect(statSync(file).size).toBeLessThanOrEqual(300 * 1024)
    const png = readFileSync(file)
    expect(png.subarray(1, 4).toString('latin1')).toBe('PNG')
    expect(png.readUInt32BE(16)).toBe(1200)
    expect(png.readUInt32BE(20)).toBe(630)
  })
})

// Per-game link previews (feedback a454b089, S7 as amended, CTO L5)
const metaOf = (html: string) => (attr: string, key: string) =>
  html.match(new RegExp(`<meta ${attr}="${key}" content="([^"]*)"`))?.[1]
const unescape = (s: string) => s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')

describe('per-game link preview pages (S7 amended)', () => {
  it('every catalog game has dist/g/<slug>/index.html with its own tags and nothing else changed', async () => {
    const output = await builtOutput()
    const files = new Map(output.filter((o) => o.type === 'asset').map((o) => [o.fileName, String((o as Rollup.OutputAsset).source)]))
    const index = files.get('index.html')!
    const games = ogCatalog()
    expect(games.map((g) => g.name).sort()).toEqual(Object.keys(LISTING).sort())
    for (const g of games) {
      const html = files.get(`g/${g.slug}/index.html`)
      expect(html, g.slug).toBeTruthy()
      const meta = metaOf(html!)
      expect(unescape(meta('property', 'og:title')!)).toBe(`${g.name} on Nexin`)
      expect(unescape(meta('property', 'og:description')!)).toBe(SYNOPSIS[g.name])
      expect(meta('property', 'og:url')).toBe(`${SITE}/g/${g.slug}`)
      expect(meta('property', 'og:image')).toBe(`${SITE}/og/${g.slug}.png`)
      expect(meta('name', 'twitter:image')).toBe(`${SITE}/og/${g.slug}.png`)
      expect(meta('property', 'og:image:width')).toBe('1200')
      expect(meta('name', 'twitter:card')).toBe('summary_large_image')
      expect(unescape(html!.match(/<title>([^<]*)<\/title>/)![1])).toBe(`${g.name} on Nexin`)
      for (const leftover of ['{{', '${', '%VITE']) expect(html).not.toContain(leftover)
      // the only scripts are the bundle's own (the same tags as index.html)
      expect(html!.match(/<script[^>]*>/g)).toEqual(index.match(/<script[^>]*>/g))
      // only the title and the preview tags differ from index.html
      const strip = (h: string) => h.replace(/<title>[^<]*<\/title>/, '').replace(/<meta (?:name|property)="(?:description|og:[a-z:]+|twitter:[a-z]+)" content="[^"]*" \/>/g, '')
      expect(strip(html!)).toBe(strip(index))
    }
  }, 60_000)

  it('names with "<>&\' are escaped; slugs off the rule fail the build', () => {
    const html = '<title>Nexin</title>' + ['name="description"', 'property="og:title"', 'property="og:description"',
      'property="og:url"', 'property="og:image"', 'property="og:image:alt"', 'name="twitter:title"',
      'name="twitter:description"', 'name="twitter:image"'].map((k) => `<meta ${k} content="x" />`).join('')
    const bad = `A"B<img src=x onerror=alert(1)>&'`
    const page = gamePage(html, { name: bad, slug: 'a-b', description: bad, alt: bad })
    expect(page).not.toContain('<img')
    expect(page).not.toMatch(/content="[^"]*"[^ />]/)
    expect(page).toContain(escapeAttr(`${bad} on Nexin`))
    expect(escapeAttr(`"<>&'`)).toBe('&quot;&lt;&gt;&amp;&#39;')
    for (const slug of ['A', 'a/b', '../x', '', 'a_b', 'x'.repeat(65), 'a b']) {
      expect(() => gamePage(html, { name: 'x', slug, description: 'x', alt: 'x' }), slug).toThrow(/bad slug/)
    }
    expect(() => gamePage('<title>x</title>', { name: 'x', slug: 'x', description: 'x', alt: 'x' })).toThrow(/no description tag/)
  })

  it('og/<slug>.png per game: a 1200x630 PNG of at most 300 KB', () => {
    for (const g of ogCatalog()) {
      const file = new URL(`../../public/og/${g.slug}.png`, import.meta.url)
      expect(statSync(file).size, g.slug).toBeLessThanOrEqual(300 * 1024)
      const png = readFileSync(file)
      expect(png.subarray(1, 4).toString('latin1')).toBe('PNG')
      expect([png.readUInt32BE(16), png.readUInt32BE(20)], g.slug).toEqual([1200, 630])
    }
  })
})
