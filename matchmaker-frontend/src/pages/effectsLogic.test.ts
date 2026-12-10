import { describe, expect, it } from 'vitest'
import { EFFECTS, KICK, RAMPS, arc, bolt, effectFromQuery, phase, rampAt, recoil } from './effectsLogic'

describe('effects', () => {
  it('lists the owner\'s effects, each once', () => {
    const ids = EFFECTS.map((e) => e.id)
    for (const want of ['arrows', 'fire', 'frost', 'water', 'oil', 'poison', 'plague', 'missile', 'laser', 'beam', 'smoke']) expect(ids).toContain(want)
    expect(new Set(ids).size).toBe(ids.length)
    for (const e of EFFECTS) expect(e.period).toBeGreaterThan(1)
  })
  it('colour ramps hit their stops and stay in range', () => {
    expect(rampAt(RAMPS.fire, 0)).toEqual([1, 0.95, 0.75])
    expect(rampAt(RAMPS.fire, 2)).toEqual([0.2, 0.18, 0.17])
    for (const ramp of Object.values(RAMPS)) for (let t = 0; t <= 1; t += 0.1) for (const c of rampAt(ramp, t)) { expect(c).toBeGreaterThanOrEqual(0); expect(c).toBeLessThanOrEqual(1) }
  })
  it('arcs start and end where asked and peak in the middle', () => {
    expect(arc([0, 1, 0], [10, 1, 0], 3, 0)).toEqual([0, 1, 0])
    expect(arc([0, 1, 0], [10, 1, 0], 3, 1)).toEqual([10, 1, 0])
    expect(arc([0, 1, 0], [10, 1, 0], 3, 0.5)[1]).toBeCloseTo(4)
  })
  it('lightning keeps its ends and is deterministic', () => {
    const p = bolt([0, 0, 0], [0, 10, 0], 8, 1, 7)
    expect(p[0]).toEqual([0, 0, 0]); expect(p[8]).toEqual([0, 10, 0]); expect(p).toHaveLength(9)
    expect(bolt([0, 0, 0], [0, 10, 0], 8, 1, 7)).toEqual(p)
  })
  it('has the Blunderbuss shot (plan 18c), and ?fx=<id> links open an effect', () => {
    const b = EFFECTS.find((e) => e.id === 'blunderbuss')!
    expect(b.name).toBe('Blunderbuss shot'); expect(b.period).toBeGreaterThanOrEqual(2.5)
    expect(effectFromQuery('?fx=blunderbuss')).toBe(b)
    expect(effectFromQuery('?debug&fx=smoke')!.id).toBe('smoke')
    expect(effectFromQuery('?fx=nope')).toBeNull(); expect(effectFromQuery('')).toBeNull()
  })
  it('blunderbuss recoil kicks fast, peaks at 1 and settles back to rest before the next shot', () => {
    expect(recoil(-0.1)).toBe(0); expect(recoil(0)).toBe(0)
    expect(recoil(KICK.rise)).toBeCloseTo(1)
    expect(recoil(0.3)).toBeLessThan(0.1)
    expect(recoil(1)).toBeLessThan(0.001); expect(recoil(2)).toBe(0)
    for (let t = 0; t < 1.6; t += 0.01) { expect(recoil(t)).toBeGreaterThanOrEqual(0); expect(recoil(t)).toBeLessThanOrEqual(1) }
    expect(KICK.back).toBeLessThanOrEqual(0.1) // a kick, not a jump
  })
  it('loops', () => {
    expect(phase(5, 4)).toBeCloseTo(0.25)
    expect(phase(-1, 4)).toBeCloseTo(0.75)
  })
})
