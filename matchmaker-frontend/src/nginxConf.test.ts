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
