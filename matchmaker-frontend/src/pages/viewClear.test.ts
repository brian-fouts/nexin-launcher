// Owner rule: nothing over the view. The art pages' name / stats line sits in a fixed line above the 3D view and the
// review note in the side list (the overlay caption covered the model, verifier 2026-12-19). The scenes can't run in
// jsdom, so this guards the markup and the stylesheet.
import { describe, expect, it } from 'vitest'
import css from './menagerie.css?raw'
import menagerie from './Menagerie.tsx?raw'
import crowd from './Crowd.tsx?raw'
import terrain from './Terrain.tsx?raw'
import stronghold from './Stronghold.tsx?raw'
import effects from './Effects.tsx?raw'

const PAGES = { Menagerie: menagerie, Crowd: crowd, Terrain: terrain, Stronghold: stronghold, Effects: effects }

describe('nothing over the view on the art pages', () => {
  for (const [name, tsx] of Object.entries(PAGES)) {
    it(`${name}: no overlay caption; the title line comes before the view; no review text inside it`, () => {
      expect(tsx).not.toContain('mng-caption')
      expect(tsx).not.toContain('mng-frame-caption')
      const title = tsx.indexOf('className="mng-title"'), view = tsx.indexOf('<div className="mng-view')
      expect(title).toBeGreaterThan(0)
      expect(title).toBeLessThan(view)
      // the view's own markup: up to the end of the stage's first child after it
      const inView = tsx.slice(view, tsx.indexOf('</section>', view))
      expect(inView).not.toMatch(/\.review\b/)
    })
  }
  it('the review notes are in the side lists', () => {
    for (const tsx of [menagerie, terrain, stronghold, effects]) expect(tsx).toMatch(/<small className="mng-review">/)
  })
  it('the title line is one fixed line (the view never resizes with the text) and no caption style is left', () => {
    const i = css.indexOf('.mng-title {')
    const rule = css.slice(i, css.indexOf('}', i))
    expect(rule).toMatch(/height: 1\.4rem/)
    expect(rule).toMatch(/white-space: nowrap/)
    expect(rule).not.toMatch(/position: absolute/)
    expect(css).not.toContain('.mng-caption')
  })
})
