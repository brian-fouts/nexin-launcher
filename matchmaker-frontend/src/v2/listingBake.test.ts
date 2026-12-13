// @ts-ignore: Node builtins (vitest runs in Node)
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// The listing picture bake (tools/listing-bake, docs/tech/game-listing-pictures.md L3/P3): only code and spec JSON live
// there; models, textures, HDRIs and raw renders stay where they are (private art, the bake's env, /tmp).
const TOOL = new URL('../../tools/listing-bake/', import.meta.url).pathname
const CODE = /\.(ts|py|sh|html|json)$/

function files(dir: string, rel = ''): string[] {
  return (readdirSync(dir + rel) as string[]).filter((f) => f !== '__pycache__').flatMap((f) => // (gitignored)
    statSync(dir + rel + f).isDirectory() ? files(dir, `${rel}${f}/`) : [rel + f])
}

describe('listing bake tool', () => {
  it('holds only code and spec JSON (no models, textures, HDRIs or renders)', () => {
    const all = files(TOOL)
    expect(all).toContain('bake.ts')
    expect(all.filter((f) => !CODE.test(f))).toEqual([])
    for (const f of all) expect(statSync(TOOL + f).size, f).toBeLessThan(64 * 1024)
  })

  it('bakes every mapped game from the spec, with the same alt text', async () => {
    const spec = JSON.parse(readFileSync(TOOL + 'specs/pictures.json', 'utf8') as string) as
      { pictures: Record<string, { game: string; alt: string; seed: number }> }
    const { LISTING } = await import('./listingArt')
    for (const [slug, p] of Object.entries(spec.pictures)) {
      expect(Number.isInteger(p.seed), slug).toBe(true) // fixed seeds: a rebake gives the same picture (P3)
      if (LISTING[p.game]) expect(LISTING[p.game], slug).toEqual({ file: slug, alt: p.alt })
    }
  })

  it('the bake page is not a build input (vite builds only the app index.html)', () => {
    const cfg = readFileSync(new URL('../../vite.config.ts', import.meta.url).pathname, 'utf8') as string
    expect(cfg).not.toMatch(/listing-bake/)
    expect(cfg).not.toMatch(/rollupOptions[\s\S]*input/)
  })
})
