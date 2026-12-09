// Menagerie must fit the window: the action buttons may never need a page scroll to reach.
// The 3D scene can't run in jsdom, so this guards the layout rules that make it fit.
import { describe, expect, it } from 'vitest'
import css from './menagerie.css?raw'
import tsx from './Menagerie.tsx?raw'

const rule = (sel: string) => {
  const i = css.indexOf(sel + ' {')
  expect(i, `missing rule ${sel}`).toBeGreaterThanOrEqual(0)
  return css.slice(i, css.indexOf('}', i))
}

describe('Menagerie layout fits the viewport', () => {
  it('opts the page into the fit layout', () => {
    expect(tsx).toContain('className="mng mng-fit"')
  })
  it('locks the app shell to the viewport height while mounted', () => {
    expect(rule('.nexin-app:has(.mng-fit)')).toMatch(/height: 100dvh/)
    expect(rule('.nexin-app:has(.mng-fit)')).toMatch(/overflow: hidden/)
    expect(rule('.nexin-app:has(.mng-fit) main')).toMatch(/min-height: 0/)
  })
  it('lets the 3D view shrink instead of pushing the buttons off screen', () => {
    expect(rule('.mng-fit .mng-body')).toMatch(/min-height: 0/)
    expect(rule('.mng-fit .mng-view')).toMatch(/min-height: 200px/)
    // the canvas is taken out of flow so its pixel size can't hold the view tall
    expect(rule('.mng-fit .mng-view canvas')).toMatch(/position: absolute/)
  })
})
