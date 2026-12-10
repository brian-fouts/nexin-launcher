import { describe, expect, it } from 'vitest'
import { CREDITS } from './creditsData'

const all = CREDITS.flatMap((s) => s.items)

describe('credits', () => {
  it('every entry says what, who, where from, license and where it is used', () => {
    for (const c of all) {
      expect(c.what && c.by && c.license && c.usedIn).toBeTruthy()
      expect(c.url).toMatch(/^https:\/\//)
    }
  })
  it('credits the sources the art backlog relies on', () => {
    const by = all.map((c) => c.by + ' ' + c.url).join('\n')
    for (const s of ['mixamo.com', 'threejs-procedural-animals', 'ez-tree', 'polyhaven.com', 'ambientcg.com', 'Kenney'])
      expect(by).toContain(s)
  })
  it('credits the fae\'s source model, its author, CC-BY and what we changed (plan 15c)', () => {
    const f = all.find((c) => c.url.includes('leshy-foggy-faun-710f985f55f845b98c350bfd10a858cf'))!
    expect(f.by).toContain('viky.zhohova')
    expect(f.license).toContain('BY')
    expect(f.what).toMatch(/fae/); expect(f.what).toMatch(/Mixamo/); expect(f.what).toMatch(/LOD/)
    expect(f.usedIn).toContain('Menagerie')
  })
  it('credits the Vampire\'s source model, its author, CC-BY and what we changed (plan 17c)', () => {
    const v = all.find((c) => c.url.includes('albine-vampire-96dc3c5227f746ab988e8fcbdb3f611b'))!
    expect(v.by).toContain('Pebegou'); expect(v.license).toContain('BY')
    expect(v.what).toMatch(/Vampire/); expect(v.what).toMatch(/Mixamo/); expect(v.what).toMatch(/LOD/)
    expect(v.usedIn).toContain('Menagerie')
  })
  it('attribution licenses name their author', () => {
    for (const c of all.filter((x) => x.license.includes('BY'))) expect(c.by.length).toBeGreaterThan(3)
  })
})
