// @vitest-environment node
// Link previews (S7): the built index.html carries static Open Graph tags and the committed og:image fits the rules.
// @ts-ignore: a Node builtin (vitest runs in Node)
import { readFileSync, statSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { build, type Rollup } from 'vite'

const root = decodeURIComponent(new URL('../..', import.meta.url).pathname)

/** Production build of index.html only: the app entry is stubbed so this stays fast. */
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
