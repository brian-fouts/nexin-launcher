import { describe, expect, it } from 'vitest'
import { DEATH, LUNGE, RECOIL, dragonPose, fallStep, lungeStep, neckOrder, recoilDrop, recoilWeight, recoilWingRate, recoilWingsUp, wingsUpTime } from './dragonPose'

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
    expect(dragonPose(0, null)).toEqual({ pitch: 0, roll: 0, stretch: 0, wingRate: 1, straight: 0, neckUp: 0, drop: 0, toss: 0, wingsUp: 0 })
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

describe('dragon hit (art brief 2026-12-11): knocked back in the air, then recovers', () => {
  const ts = Array.from({ length: 901 }, (_, i) => i / 1000) // every ms of the hit
  it('the recoil weight rises fast, peaks at 1 and is back to 0 by the end (no pop either side)', () => {
    expect(recoilWeight(null)).toBe(0)
    expect(recoilWeight(0)).toBe(0)
    expect(recoilWeight(RECOIL.length)).toBe(0)
    expect(recoilWeight(RECOIL.length - 0.01)).toBeLessThan(1e-6)
    expect(recoilWeight(0.005)).toBeLessThan(0.02)
    expect(RECOIL.in).toBeLessThanOrEqual(0.12)
    expect(recoilWeight(RECOIL.in)).toBeCloseTo(1)
    expect(Math.max(...ts.map(recoilWeight))).toBeCloseTo(1)
    expect(RECOIL.length).toBeGreaterThanOrEqual(0.8)
    expect(RECOIL.length).toBeLessThanOrEqual(1)
    // a snap, but eased: no frame-to-frame jump at 60 fps bigger than 0.3 of the swing (smoothstep over 0.1 s: 0.25)
    for (let t = 0; t < RECOIL.length; t += 1 / 60) expect(Math.abs(recoilWeight(t + 1 / 60) - recoilWeight(t))).toBeLessThan(0.3)
  })
  it('snaps the neck back and up, pitches nose up and rolls, within the brief', () => {
    const p = dragonPose(0, null, RECOIL.in + 0.05)
    expect(p.neckUp).toBeGreaterThanOrEqual(0.4) // motion review 19ccb9b: near the 0.45 cap
    expect(p.neckUp).toBeLessThanOrEqual(0.45)
    expect(p.toss).toBeGreaterThanOrEqual(0.25) // a sideways head toss, readable from the front
    expect(p.toss).toBeLessThanOrEqual(0.45)
    expect(p.pitch).toBeLessThan(0) // nose up (the breath's positive pitch is nose forward)
    expect(p.roll).toBeGreaterThanOrEqual(0.15)
    expect(p.roll).toBeLessThanOrEqual(0.25)
  })
  it('drops 0.3-0.6 m in the stall and is back at its hover height at the end', () => {
    const peak = Math.max(...ts.map(recoilDrop))
    expect(peak).toBeGreaterThanOrEqual(0.3)
    expect(peak).toBeLessThanOrEqual(0.6)
    expect(recoilDrop(0)).toBe(0)
    expect(recoilDrop(RECOIL.length - 0.05)).toBeLessThan(1e-6)
    expect(dragonPose(0, null, RECOIL.length).drop).toBe(0)
  })
  it('the wings stall to ~0.3 for ~0.2 s, beat 1.6-2x to catch it, then back to 1', () => {
    expect(recoilWingRate(0)).toBe(1)
    expect(recoilWingRate(null)).toBe(1)
    const stalled = ts.filter((t) => recoilWingRate(t) <= 0.35)
    expect(stalled.length / 1000).toBeGreaterThan(0.12)
    expect(stalled.length / 1000).toBeLessThan(0.28)
    const peak = Math.max(...ts.map(recoilWingRate))
    expect(peak).toBeGreaterThanOrEqual(1.6)
    expect(peak).toBeLessThanOrEqual(2)
    expect(recoilWingRate(RECOIL.length - 0.01)).toBeCloseTo(1, 3)
    expect(dragonPose(0, null, RECOIL.length).wingRate).toBe(1)
  })
  it('both ends equal the plain fly pose; the breath lunge is untouched; a dying dragon ignores it', () => {
    const fly = dragonPose(0, null)
    expect(dragonPose(0, null, 0)).toEqual(fly)
    expect(dragonPose(0, null, RECOIL.length)).toEqual(fly)
    expect(dragonPose(1, null, null)).toEqual({ ...dragonPose(1, null), neckUp: 0, drop: 0, toss: 0, wingsUp: 0 })
    expect(dragonPose(1, 0.5, 0.2)).toEqual(dragonPose(1, 0.5))
  })
  it('holds the snap ~0.2 s at full weight (motion review 19ccb9b: it must read, not twitch)', () => {
    const held = ts.filter((t) => recoilWeight(t) >= 0.95).length / 1000
    expect(held).toBeGreaterThanOrEqual(0.18)
    expect(held).toBeLessThan(0.4)
    expect(dragonPose(0, null, 0.2).toss).toBeCloseTo(RECOIL.toss, 2)
  })
  it('throws the wings up over the back while they stall (head clear from the side), then lets them beat', () => {
    expect(recoilWingsUp(0)).toBe(0)
    expect(recoilWingsUp(null)).toBe(0)
    expect(recoilWingsUp(RECOIL.length)).toBe(0)
    for (const t of [0.1, 0.15, 0.2, 0.25]) expect(recoilWingsUp(t)).toBeGreaterThan(0.95)
    expect(recoilWingsUp(0.4)).toBe(0) // released before the catching beats peak
    expect(Math.max(...ts.filter((t) => t > 0.45).map(recoilWingRate))).toBeGreaterThanOrEqual(1.6)
  })
  it('finds the wings-up frame of a wingbeat from sampled wing heights', () => {
    expect(wingsUpTime([0, 1, 3, 2, 0, -1], 3)).toBe(1)
    expect(wingsUpTime([5, 1, 0], 1.5)).toBe(0)
    expect(wingsUpTime([], 2)).toBe(0)
  })
})
