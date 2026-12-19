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
    for (const tsx of [menagerie, terrain, stronghold, effects]) expect(tsx).toMatch(/<ReviewNote review=\{\w+\.review\} \/>/)
  })
  it('the Review flag comes first in the title line (the ellipsis cuts the stats, never the flag)', () => {
    for (const tsx of [menagerie, terrain, stronghold, effects]) {
      const i = tsx.indexOf('className="mng-title"'), line = tsx.slice(i, tsx.indexOf('</div>', i))
      expect(line.indexOf('mng-flag')).toBeGreaterThan(0)
      expect(line.indexOf('mng-flag')).toBeLessThan(line.indexOf('<b>'))
    }
  })
  it('no loading text over the view: the Crowd puts it in its stats line', () => {
    const v = crowd.indexOf('<div className="mng-view')
    expect(crowd.slice(v, crowd.indexOf('\n', v))).toMatch(/\/>$/) // the view holds only the canvas
    const t = crowd.indexOf('className="mng-title"')
    expect(crowd.slice(t, v)).toContain('{loading}')
  })
  it('the pages never overflow the window sideways (verifier 2026-12-19 at 1024 px)', () => {
    const rule = (sel: string) => { const i = css.indexOf(sel + ' {'); expect(i, sel).toBeGreaterThanOrEqual(0); return css.slice(i, css.indexOf('}', i)) }
    expect(rule('.nexin-main:has(> .mng), .nexin-main:has(.mng)')).toMatch(/min-width: 0/)
    expect(rule('.mng, .mng-head, .mng-body, .mng-title')).toMatch(/min-width: 0/)
    expect(rule('.mng-body > .mng-list')).toMatch(/flex: 0 0 230px/)
    expect(rule('.mng-pick, .mng-pick small')).toMatch(/overflow-wrap: anywhere/)
    expect(rule('.mng-head p')).toMatch(/overflow-wrap: anywhere/)
    expect(rule('.mng-detail')).toMatch(/flex-wrap: wrap/)
  })
  it('Terrain game-frame entries: the frame holds only the iframe; caption above, buttons, toggles and FPS below', () => {
    const f = terrain.indexOf('<div className="mng-frame">'), fEnd = terrain.indexOf('</div>', f)
    expect(terrain.slice(f, fEnd)).toMatch(/^<div className="mng-frame">\s*<iframe [^>]*\/>\s*$/)
    const view = terrain.indexOf('<div className="mng-view'), panel = terrain.indexOf('data-testid="frame-panel"')
    expect(panel).toBeGreaterThan(view)
    expect(terrain.slice(view, panel)).not.toMatch(/toggles\.map|view\.buttons|view\.fps/)
    expect(terrain.slice(panel)).toMatch(/view\.buttons\.map/)
    expect(terrain.slice(panel)).toMatch(/frame\.toggles\.map/)
    expect(terrain.slice(panel)).toMatch(/view\.fps/)
    const title = terrain.indexOf('className="mng-title"')
    expect(terrain.slice(title, view)).toContain('view.caption')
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
