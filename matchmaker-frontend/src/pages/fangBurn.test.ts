import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { BURN, BURN_ANCHOR, SunBurnFx, burnStrength, emitCount, scorchStep } from './fangBurn'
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
  it('reads as smoke, not steam: grey-white #c9c5bd at alpha 0.45, not blue-white (step 11 task 4)', () => {
    const c = new THREE.Color(BURN.smokeColor)
    expect(BURN.smokeColor).toBe('#c9c5bd'); expect(BURN.smokeAlpha).toBeCloseTo(0.45)
    expect(c.b).toBeLessThanOrEqual(c.r) // warm grey: blue never above red
  })
  it('puffs grow 1.6x over life and drift 0.2-0.4 m/s sideways, so the column widens and leans (task 4)', () => {
    expect(BURN.size[1] / BURN.size[0]).toBeCloseTo(1.6, 2)
    const fx = new SunBurnFx(), at = [new THREE.Vector3(0, 1.5, 0)]
    fx.emit(1, at, 3, 1); // 46 puffs at once (+ embers)
    const pos = fx.points.geometry.getAttribute('position'), kind = fx.points.geometry.getAttribute('aKind')
    const x0: number[] = []
    for (let i = 0; i < pos.count; i++) x0.push(pos.getX(i))
    for (let f = 0; f < 120; f++) fx.update(1 / 60) // 2 s
    const v: number[] = []
    for (let i = 0; i < pos.count; i++) if (kind.getX(i) < 0.5 && pos.getY(i) > 1.5) v.push((pos.getX(i) - x0[i]) / 2)
    expect(v.length).toBeGreaterThan(30)
    const mean = v.reduce((a, b) => a + b, 0) / v.length
    expect(mean).toBeGreaterThanOrEqual(0.2); expect(mean).toBeLessThanOrEqual(0.4)
  })
  it('embers are 3-6 px at 1280x720 from the game camera (CAM up 17, back 15, fov 42), no light (task 4)', () => {
    const scale = 720 / (2 * Math.tan((42 * Math.PI) / 360)), dist = Math.hypot(17 - 1.5, 15)
    expect((BURN.emberSize[0] * (1 - BURN.emberShrink) * scale) / dist).toBeGreaterThanOrEqual(3)
    expect((BURN.emberSize[1] * scale) / dist).toBeLessThanOrEqual(6)
  })
  it('rises from 8 bones: head, chest, shoulders, forearms and hands (task 4: more emitters)', () => {
    const rig = ['mixamorigHead', 'mixamorigSpine2', 'mixamorigLeftShoulder', 'mixamorigRightShoulder', 'mixamorigLeftForeArm',
      'mixamorigRightForeArm', 'mixamorigLeftHand', 'mixamorigRightHand', 'mixamorigLeftArm', 'mixamorigSpine', 'mixamorigNeck', 'mixamorigLeftHandIndex1']
    expect(rig.filter((n) => BURN_ANCHOR.test(n)).length).toBe(8)
  })
  it('the column widens with height: puffs 2 m up spread wider than those 0.5 m up (task 4)', () => {
    const fx = new SunBurnFx(), at = [new THREE.Vector3(0, 1.5, 0)]
    for (let i = 0; i < 240; i++) { fx.emit(1, at, 3 + i / 60, 1 / 60); fx.update(1 / 60) }
    const pos = fx.points.geometry.getAttribute('position'), kind = fx.points.geometry.getAttribute('aKind'), al = fx.points.geometry.getAttribute('aAlpha')
    const band = (lo: number, hi: number) => {
      const z: number[] = []
      for (let i = 0; i < pos.count; i++) { const h = pos.getY(i) - 1.5; if (kind.getX(i) < 0.5 && al.getX(i) > 0.05 && h >= lo && h < hi) z.push(pos.getZ(i)) }
      const m = z.reduce((a, b) => a + b, 0) / z.length
      return Math.sqrt(z.reduce((a, b) => a + (b - m) ** 2, 0) / z.length)
    }
    expect(band(2, 3)).toBeGreaterThan(1.5 * band(0, 1))
  })
  it('a few embers ride up with the smoke: 0.5-1 m above where they started (art review of task 4)', () => {
    const rise = (v: number, life: number) => { let y = 0, u = v; for (let t = 0; t < life; t += 1 / 120) { u -= 0.4 / 120; y += u / 120 } return y }
    expect(BURN.emberLoft).toBeGreaterThan(0); expect(BURN.emberLoft).toBeLessThanOrEqual(0.35) // a few, not all
    expect(rise(BURN.loftRise[0], BURN.loftLife[0])).toBeGreaterThanOrEqual(0.45)
    expect(rise(BURN.loftRise[1], BURN.loftLife[1])).toBeLessThanOrEqual(1.0)
    const fx = new SunBurnFx(), at = [new THREE.Vector3(0, 1.5, 0)]
    let top = 0
    for (let i = 0; i < 300; i++) {
      fx.emit(1, at, 3 + i / 60, 1 / 60); fx.update(1 / 60)
      const pos = fx.points.geometry.getAttribute('position'), kind = fx.points.geometry.getAttribute('aKind'), al = fx.points.geometry.getAttribute('aAlpha')
      for (let j = 0; j < pos.count; j++) if (kind.getX(j) > 0.5 && al.getX(j) > 0) top = Math.max(top, pos.getY(j) - 1.5)
    }
    expect(top).toBeGreaterThan(0.5)
    expect(top).toBeLessThan(1.25)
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
