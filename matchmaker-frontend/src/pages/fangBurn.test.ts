import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { BURN, SunBurnFx, burnStrength, emitCount, scorchStep } from './fangBurn'
import { BODY, drainAt, sinkAt } from './fangBodies'

describe('sun burn (art 6.2)', () => {
  it('wisps at t = 0, the full column by 3 s', () => {
    expect(burnStrength(0)).toBeGreaterThan(0)
    expect(burnStrength(0)).toBeLessThan(0.2)
    expect(burnStrength(1.5)).toBeLessThan(1)
    expect(burnStrength(BURN.fullS)).toBe(1)
    expect(burnStrength(10)).toBe(1)
  })
  it('skin scorches to 50% by 3 s and recovers over 5 s in shade', () => {
    let s = 0
    for (let i = 0; i <= 30; i++) s = scorchStep(s, i / 10, 0.1)
    expect(s).toBeCloseTo(BURN.darkMax, 5)
    for (let i = 0; i < 25; i++) s = scorchStep(s, null, 0.1)
    expect(s).toBeCloseTo(BURN.darkMax / 2, 5)
    for (let i = 0; i < 30; i++) s = scorchStep(s, null, 0.1)
    expect(s).toBe(0)
  })
  it('fractional emission carries over frames', () => {
    const c = { v: 0 }
    let n = 0
    for (let i = 0; i < 60; i++) n += emitCount(5, 1 / 60, c)
    expect(n).toBe(5)
  })
  it('the full column reads >= 2.5 m above the anchors (6b live review: taller than the vampire)', () => {
    const fx = new SunBurnFx(), at = [new THREE.Vector3(0, 1.5, 0)]
    for (let i = 0; i < 240; i++) { fx.emit(1, at, i / 60, 1 / 60); fx.update(1 / 60) } // 4 s: the full column, steady
    const pos = fx.points.geometry.getAttribute('position'), al = fx.points.geometry.getAttribute('aAlpha')
    let top = 0
    for (let i = 0; i < pos.count; i++) if (al.getX(i) >= 0.15) top = Math.max(top, pos.getY(i) - 1.5)
    expect(top).toBeGreaterThanOrEqual(2.5)
  })
  it('never more than the pool live, and shade stops it within ~1 s', () => {
    const fx = new SunBurnFx(), at = [new THREE.Vector3(0, 1.5, 0)]
    for (let i = 0; i < 600; i++) { fx.emit(1, at, 3 + i / 60, 1 / 60); fx.emit(2, at, 3 + i / 60, 1 / 60); fx.emit(3, at, 3, 1 / 60); fx.update(1 / 60) }
    expect(fx.live()).toBeLessThanOrEqual(BURN.pool)
    expect(fx.live()).toBeGreaterThan(50)
    for (let i = 0; i < 70; i++) { for (const k of [1, 2, 3]) fx.emit(k, at, null, 1 / 60); fx.update(1 / 60) }
    expect(fx.live()).toBe(0)
  })
})

describe('bodies (art 6.3)', () => {
  it('pales over the feed', () => { expect(drainAt(0)).toBe(0); expect(drainAt(BODY.drainS / 2)).toBeCloseTo(0.5); expect(drainAt(99)).toBe(1); expect(drainAt(0.5, 1)).toBeCloseTo(0.5) })
  it('keeps the neck stain under 0.25 m across', () => { expect(BODY.stainSize).toBeLessThanOrEqual(0.25) })
  it('the neck stain is dried blood: #3e0a0c, matte (roughness >= 0.6, round 3)', () => { expect(BODY.stain).toBe('#3e0a0c'); expect(BODY.stainRough).toBeGreaterThanOrEqual(0.6) })
  it('sinks 0.4 m over the last 2 s of the cover only', () => {
    expect(sinkAt(0.5, 3)).toBe(0)
    expect(sinkAt(1, 3)).toBe(0)
    expect(sinkAt(2, 3)).toBeCloseTo(BODY.sink / 2)
    expect(sinkAt(3, 3)).toBeCloseTo(BODY.sink)
    expect(sinkAt(3, 3, 0.9)).toBeCloseTo(0.9) // a body taller than BODY.sink as it lies goes fully under
    expect(sinkAt(3, 3, 0.1)).toBeCloseTo(BODY.sink)
  })
})

describe('the Effects page entry (art 6.2)', () => {
  it('lists the sun burn, flagged for review', async () => {
    const { EFFECTS } = await import('./effectsLogic')
    const e = EFFECTS.find((x) => x.id === 'fang-burn')
    expect(e?.review).toBeTruthy()
    expect(e?.usedIn).toBe('Of Fire and Fang')
  })
})
