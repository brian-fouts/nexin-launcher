import { describe, expect, it } from 'vitest'
import coatSource from '../../node_modules/procedural-animals/src/species/bear/coat.js?raw'
import { addPolarCoat, isBearCoat, polarCoat, POLAR_BEAR } from './polarCoat'

describe('polar bear coat', () => {
  it('adds a polar entry to the real library tables', () => {
    const out = addPolarCoat(coatSource)
    expect(out).toMatch(/const COATS = \{\n {2}polar: \{ back: 0xe3dbc4,[^\n]*claw: 0x2a2622, ag: \{ back: 0, head: 0, leg: 0 \} \},/)
    expect(out).toContain('const FACE_DESAT = { polar: 0.3,')
    expect(out.length).toBeGreaterThan(coatSource.length)
  })

  it('the patched table still parses as JavaScript', () => {
    const out = addPolarCoat(coatSource)
    const start = out.indexOf('const COATS = {')
    const end = out.indexOf('\n};', start) + 3
    const COATS = new Function(out.slice(start, end) + '\nreturn COATS')()
    expect(Object.keys(COATS)).toContain('polar')
    expect(COATS.polar.back).toBe(0xe3dbc4)
    expect(COATS.grizzled).toBeDefined()
  })

  it('fails loudly if the library changed', () => {
    expect(() => addPolarCoat('export const x = 1')).toThrow(/no longer has/)
  })

  it('patches only the bear coat module', () => {
    expect(isBearCoat('/app/node_modules/procedural-animals/src/species/bear/coat.js')).toBe(true)
    expect(isBearCoat('C:\\app\\node_modules\\procedural-animals\\src\\species\\bear\\coat.js?worker_file')).toBe(true)
    expect(isBearCoat('/app/node_modules/procedural-animals/src/species/wolf/coat.js')).toBe(false)
    expect(isBearCoat('/app/node_modules/procedural-animals/src/species/bear/coat.js?raw')).toBe(false)
    const t = polarCoat().transform
    expect(t('x', '/a/b.js')).toBeNull()
  })

  it('asks for the polar coat with a polar build', () => {
    expect(POLAR_BEAR.coat).toBe('polar')
    expect(POLAR_BEAR.hump).toBeLessThan(0.5)
    expect(POLAR_BEAR.bleach).toBe(0)
  })
})
