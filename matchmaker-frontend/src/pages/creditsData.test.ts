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
  it('attribution licenses name their author', () => {
    for (const c of all.filter((x) => x.license.includes('BY'))) expect(c.by.length).toBeGreaterThan(3)
  })
})
