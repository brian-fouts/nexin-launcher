import { describe, expect, it } from 'vitest'
import { BUILDINGS } from './strongholdLogic'
import { FIRE, arc, dummyAt, fireOf, flight, shotsDue } from './strongholdFire'

describe('stronghold firing', () => {
  it('every tower has an attack', () => {
    for (const b of BUILDINGS.filter((b) => b.kind === 'tower')) expect(FIRE[b.type!], b.type).toBeDefined()
    expect(fireOf('nope')).toBe(FIRE.machine_gun)
  })
  it('fires at its rate, whatever the frame rate', () => {
    let n = 0
    for (let t = 1 / 60; t <= 10 + 1e-9; t += 1 / 60) n += shotsDue(t, 1 / 60, 1.3)
    expect(n).toBe(7)
    let m = 0
    for (let t = 1 / 20; t <= 10 + 1e-9; t += 1 / 20) m += shotsDue(t, 1 / 20, 1.3)
    expect(m).toBe(n)
    expect(shotsDue(5, 0.1, 0)).toBe(0) // continuous (beam, jet)
  })
  it('the dummy circles the tower and the aim faces it', () => {
    for (const t of [0, 3, 9]) {
      const d = dummyAt(t, 30)
      expect(Math.hypot(d.x, d.z)).toBeCloseTo(30)
      expect(Math.atan2(d.z, d.x)).toBeCloseTo(Math.atan2(Math.sin(d.aim), Math.cos(d.aim)))
    }
  })
  it('shots fly and land; arrows lob', () => {
    expect(flight(0, 40, 20)).toBe(0)
    expect(flight(0.5, 40, 20)).toBe(1)
    expect(arc(0, 10, 2, 5)).toBe(10)
    expect(arc(1, 10, 2, 5)).toBe(2)
    expect(arc(0.5, 10, 2, 5)).toBe(11)
  })
})
