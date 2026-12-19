import { describe, expect, it } from 'vitest'
import listText from './sim-tests.txt?raw'
import { parseSimList, runsIn, simKey } from './simTests'

describe('heavy tests run before merge, not in CI (src/sim-tests.txt)', () => {
  it('a key is the file, each describe and the test name', () => {
    expect(simKey('src/a.test.ts', ['outer', 'inner', 'it'])).toBe('src/a.test.ts > outer > inner > it')
  })
  it('the list drops comments and blank lines', () => {
    expect([...parseSimList('# note\n\nsrc/a.test.ts > x\n  src/b.test.ts > y  \n')]).toEqual(['src/a.test.ts > x', 'src/b.test.ts > y'])
  })
  it('fast skips listed tests, sims runs only them, no mode runs everything', () => {
    expect([runsIn('fast', true), runsIn('fast', false)]).toEqual([false, true])
    expect([runsIn('sims', true), runsIn('sims', false)]).toEqual([true, false])
    expect([runsIn('', true), runsIn('', false)]).toEqual([true, true])
  })
  it('the list is not empty and never lists this file', () => {
    const list = parseSimList(listText)
    expect(list.size).toBeGreaterThan(20)
    expect([...list].some((k) => k.startsWith('src/simTests.test.ts'))).toBe(false)
  })
})
