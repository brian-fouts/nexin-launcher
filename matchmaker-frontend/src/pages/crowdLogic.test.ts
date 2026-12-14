import { describe, expect, it } from 'vitest'
import { FpsMeter, cameraHeightFor, castOf, crowdRoster, groundInView, onlyFrom, onlySearch, scatter } from './crowdLogic'
import { CHARACTERS } from './menagerieLogic'

describe('crowd test maths', () => {
  it('puts the camera where a 1.8 m character is 75 px tall', () => {
    const h = cameraHeightFor(75, 700, 35)
    const [, depth] = groundInView(h, 35, 1)
    expect(700 / depth * 1.8).toBeCloseTo(75, 5)
  })
  it('scatters the asked number of points inside the field, spaced', () => {
    const pts = scatter(100, 24, 16, 3)
    expect(pts).toHaveLength(100)
    for (const [x, z] of pts) { expect(Math.abs(x)).toBeLessThanOrEqual(12); expect(Math.abs(z)).toBeLessThanOrEqual(8) }
    expect(scatter(100, 24, 16, 3)).toEqual(pts) // seeded
  })
  it('measures frames per second', () => {
    const m = new FpsMeter(1000)
    for (let t = 0; t <= 2000; t += 20) m.tick(t)
    expect(m.fps).toBeCloseTo(50, 0)
  })
})

describe('a crowd of one kind: ?only=<id> (OW16)', () => {
  const roster = crowdRoster(CHARACTERS)
  it('is the people-sized characters, Gunner included, no fire-breathing bosses', () => {
    expect(roster.map((c) => c.id)).toContain('gunner')
    expect(roster.every((c) => c.model && !c.breath)).toBe(true)
  })
  it('picks the one roster entry the id names, and 100 of it fill the crowd', () => {
    const g = onlyFrom('?only=gunner', roster)
    expect(g?.id).toBe('gunner')
    const cast = castOf(100, [g!])
    expect(cast).toHaveLength(100)
    expect(new Set(cast.map((c) => c.id))).toEqual(new Set(['gunner']))
  })
  it.each(['', '?only=', '?only=nobody', '?only=GUNNER', '?only=gun', '?only=gunner%20', '?only=%3Cimg%20src%3Dx%20onerror%3Dalert(1)%3E',
    '?only=__proto__', '?only=constructor'])('unknown or hostile %j gives the full crowd', (q) => {
    expect(onlyFrom(q, roster)).toBeNull()
  })
  it('the full crowd is the roster round robin', () => {
    expect(castOf(roster.length * 2, roster).slice(roster.length).map((c) => c.id)).toEqual(roster.map((c) => c.id))
    expect(castOf(5, [])).toEqual([])
  })
  it('writes the address for a crowd of one, keeping other params', () => {
    expect(onlySearch('?moves=attack', 'gunner')).toBe('?moves=attack&only=gunner')
    expect(onlySearch('?only=gunner&moves=attack', null)).toBe('?moves=attack')
    expect(onlySearch('?only=gunner', null)).toBe('')
  })
})
