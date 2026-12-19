// @vitest-environment node
// The Nexin logo in the browser tab (feedback 31da33db; docs/tech/feedback-2026-12-19.md FB2, FB3). The same test is in
// matchmaker-frontend/src/favicon.test.ts. The files come from matchmaker-frontend/tools/favicon/render.mjs.
// @ts-ignore: a Node builtin (vitest runs in Node)
import { readFileSync, statSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { build, type Rollup } from 'vite'
import conf from '../nginx.conf?raw'

const ENTRY = '/src/main.ts'
const root = decodeURIComponent(new URL('..', import.meta.url).pathname)
const pub = (name: string) => new URL(`../public/${name}`, import.meta.url)

/** Production build of index.html only (the app entry is stubbed so this stays fast). */
async function builtIndexHtml(): Promise<string> {
  const out = (await build({
    root, configFile: false, logLevel: 'silent', publicDir: false,
    plugins: [{
      name: 'stub-app-entry', enforce: 'pre',
      resolveId: (id) => (id.endsWith(ENTRY) ? '\0stub-main' : null),
      load: (id) => (id === '\0stub-main' ? 'export {}' : null),
    }],
    build: { write: false },
  })) as Rollup.RollupOutput
  const html = out.output.find((o) => o.fileName === 'index.html')
  if (!html || html.type !== 'asset') throw new Error('no index.html in the build')
  return String(html.source)
}

const ICONS = ['/favicon.svg', '/favicon-32.png', '/apple-touch-icon.png']

/** Width, height and byte size of a committed PNG, read from its IHDR header. */
function pngSize(name: string): [number, number, number] {
  const png = readFileSync(pub(name))
  expect(png.subarray(1, 4).toString('latin1')).toBe('PNG')
  expect(png.subarray(12, 16).toString('latin1')).toBe('IHDR')
  return [png.readUInt32BE(16), png.readUInt32BE(20), statSync(pub(name)).size]
}

describe('favicon: the Nexin logo in the tab (31da33db)', () => {
  it('the built page links the SVG icon, a PNG fallback and the touch icon, all files Vite copies to dist/', async () => {
    const html = await builtIndexHtml()
    const links = [...html.matchAll(/<link rel="(icon|apple-touch-icon)"([^>]*)>/g)]
    const href = (l: RegExpMatchArray) => l[2].match(/href="([^"]+)"/)?.[1]
    expect(links.map(href)).toEqual(ICONS)
    expect(links[0][2]).toContain('type="image/svg+xml"')
    expect(links[1][2]).toContain('sizes="32x32"')
    expect(links[2][2]).toContain('sizes="180x180"')
    // public/ is copied verbatim to the root of dist/, so each href is a file there
    for (const h of ICONS) expect(statSync(pub(h.slice(1))).isFile(), h).toBe(true)
  }, 60_000)

  it('favicon.svg is the red square with a white N: small, plain SVG, nothing active or external', () => {
    const svg = readFileSync(pub('favicon.svg'), 'utf8') as string
    expect(statSync(pub('favicon.svg')).size).toBeLessThanOrEqual(2048)
    expect(svg).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/)
    expect(svg).toContain('fill="#E8000E"')
    expect(svg).toContain('fill="#fff"')
    for (const banned of [/<script/i, /<foreignObject/i, /href=/i, /@font-face/i, /<text/i, /<style/i, /url\(/i, /\son\w+=/i])
      expect(svg, String(banned)).not.toMatch(banned)
  })

  it('favicon-32.png is 32x32 and at most 2 KB; apple-touch-icon.png is 180x180 and at most 20 KB', () => {
    const [w, h, bytes] = pngSize('favicon-32.png')
    expect([w, h]).toEqual([32, 32])
    expect(bytes).toBeLessThanOrEqual(2 * 1024)
    const [tw, th, tbytes] = pngSize('apple-touch-icon.png')
    expect([tw, th]).toEqual([180, 180])
    expect(tbytes).toBeLessThanOrEqual(20 * 1024)
  })

  it('nginx serves the icons from `location /` as files: no regex or /assets/ location (no @missing_asset)', () => {
    const regexes = [...conf.matchAll(/location ~\*? (\S+) \{/g)].map((m) => new RegExp(m[1]))
    expect(regexes.length).toBeGreaterThan(0)
    for (const icon of ICONS) {
      for (const re of regexes) expect(re.test(icon), `${icon} vs ${re}`).toBe(false)
      expect(icon.startsWith('/assets/')).toBe(false)
    }
    // the file is tried first, so an existing icon never falls back to index.html
    const i = conf.indexOf('location / {')
    expect(conf.slice(i, conf.indexOf('}', i))).toMatch(/try_files \$uri /)
  })
})
