import { describe, expect, it } from 'vitest'
import conf from '../nginx.conf?raw'

// The served page names the deploy's hashed bundles. Without Cache-Control on it, browsers reused a cached copy after
// a deploy and showed the previous build (live review of the Fang Terrain Dusk light measured the old values).
const block = (loc: string) => conf.slice(conf.indexOf(`location ${loc} {`), conf.indexOf('}', conf.indexOf(`location ${loc} {`)))

describe('nginx.conf caching', () => {
  it('revalidates the page (index.html and the SPA fallback) on every load', () => {
    expect(block('/')).toMatch(/add_header Cache-Control "no-cache"/)
    expect(block('/')).toMatch(/try_files \$uri \$uri\/ \/index\.html/)
  })
  it('keeps hashed bundles immutable', () => {
    expect(block('/assets/')).toMatch(/max-age=31536000, immutable/)
  })
})

// Share links (feedback a454b089, CTO L5b): /g/<slug> serves the game's static preview page, else the generic page.
describe('nginx.conf share links /g/<slug>', () => {
  const start = conf.indexOf('location ~ "^/g/')
  const g = conf.slice(start, conf.indexOf('\n    }', start)) // the block's own closing brace, not the one in {1,64}
  const re = new RegExp(g.match(/location ~ "([^"]+)"/)![1])
  /** What nginx would try for a URI: the per-game file, else /index.html; null when the location doesn't match. */
  const tries = (uri: string) => {
    const m = uri.match(re)
    return m ? [`/g/${m[1]}/index.html`, '/index.html'] : null
  }
  it('has the location with the exact slug rule, no-cache, per-game file then /index.html', () => {
    expect(start).toBeGreaterThan(-1)
    expect(g).toContain('location ~ "^/g/([a-z0-9-]{1,64})(/.*)?$"')
    expect(g).toMatch(/add_header Cache-Control "no-cache"/)
    expect(g).toMatch(/try_files \/g\/\$1\/index\.html \/index\.html;/)
  })
  it('a known slug and its invite links get the game page', () => {
    expect(tries('/g/checkers')).toEqual(['/g/checkers/index.html', '/index.html'])
    expect(tries('/g/castle-squabble/join/0b6f2a52-6d1e-4c43-9a51-3c2f1e0d9a7b')).toEqual(['/g/castle-squabble/index.html', '/index.html'])
  })
  it('an unknown slug falls back to the generic page (try_files ends in /index.html, 200)', () => {
    expect(tries('/g/no-such-game')?.[1]).toBe('/index.html')
  })
  it('no traversal: /g/../etc, /g//evil.com and odd slugs never match the location', () => {
    for (const uri of ['/g/../etc', '/g/..%2Fetc', '/g//evil.com', '/g/A', '/g/a_b', `/g/${'a'.repeat(65)}`, '/g/']) {
      expect(tries(uri), uri).toBeNull()
    }
  })
  it('/assets/ rules unchanged: still no SPA fallback', () => {
    expect(block('/assets/')).toMatch(/try_files \$uri =404/)
  })
})
