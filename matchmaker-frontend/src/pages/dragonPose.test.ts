import { describe, expect, it } from 'vitest'
import { DEATH, LUNGE, dragonPose, fallStep, lungeStep, neckOrder } from './dragonPose'

describe('dragon breath lunge', () => {
  it('eases in while breathing and back out after', () => {
    let k = 0
    for (let i = 0; i < 60; i++) k = lungeStep(k, true, 1 / 30)
    expect(k).toBeGreaterThan(0.95)
    for (let i = 0; i < 90; i++) k = lungeStep(k, false, 1 / 30)
    expect(k).toBeLessThan(0.05)
  })
  it('is frame-rate independent', () => {
    let a = 0, b = 0
    for (let i = 0; i < 30; i++) a = lungeStep(a, true, 1 / 30)
    for (let i = 0; i < 120; i++) b = lungeStep(b, true, 1 / 120)
    expect(a).toBeCloseTo(b, 6)
  })
  it('levels the body and stretches the neck at full lunge', () => {
    expect(dragonPose(0, null)).toEqual({ pitch: 0, roll: 0, stretch: 0, wingRate: 1, straight: 0 })
    const p = dragonPose(1, null)
    expect(p.pitch).toBe(LUNGE.pitch)
    expect(p.stretch).toBe(LUNGE.stretch)
    expect(p.wingRate).toBe(1)
  })
})

describe('dragon death', () => {
  it('stalls the wings and rolls onto its side', () => {
    const start = dragonPose(1, 0)
    expect(start.wingRate).toBe(1)
    expect(start.roll).toBe(0)
    const end = dragonPose(1, DEATH.roll + 1)
    expect(end.wingRate).toBe(0)
    expect(end.roll).toBeCloseTo(Math.PI / 2)
    expect(end.stretch).toBe(0)
  })
  it('falls to the ground and stays there', () => {
    let s: [number, number] = [3.5, 0]
    let t = 0
    while (s[0] > 0 && t < 5) { s = fallStep(s[0], s[1], 1 / 60); t += 1 / 60 }
    expect(s).toEqual([0, 0])
    expect(t).toBeGreaterThan(0.7) // sqrt(2 * 3.5 / 9.8) = 0.85 s
    expect(t).toBeLessThan(1)
    expect(fallStep(0, 0, 1 / 60)).toEqual([0, 0])
  })
})

describe('dragon neck (owner: the neck must straighten, not just the whole dragon rotating)', () => {
  it('finds the neck bones under the names the loader gives them, base to head', () => {
    const names = ['DEF-neck003_011', 'DEF-Spine005_07', 'DEF-neck_08', 'DEF-neck004_012', 'DEF-neck001_09', 'DEF-neck002_010', 'DEF-jaw_013']
    expect(neckOrder(names)).toEqual(['DEF-neck_08', 'DEF-neck001_09', 'DEF-neck002_010', 'DEF-neck003_011', 'DEF-neck004_012'])
  })
  it('straightens while breathing and goes limp as it dies', () => {
    expect(dragonPose(1, null).straight).toBeCloseTo(LUNGE.straight)
    expect(dragonPose(0, null).straight).toBe(0)
    expect(dragonPose(1, DEATH.roll + 1).straight).toBe(0)
  })
})
