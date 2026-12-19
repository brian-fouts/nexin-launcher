import { describe, expect, it } from 'vitest'
import { PauseClock, pauseLabel } from './menageriePause'
import { frameDt } from './menagerieLogic'

describe('menagerie pause/play (owner 2026-12-19)', () => {
  it('starts playing and follows wall time', () => {
    let t = 1000
    const c = new PauseClock(() => t)
    expect(c.paused).toBe(false)
    t = 1500
    expect(c.ms()).toBe(1500)
    expect(c.sec()).toBe(1.5)
  })
  it('stands still while paused and resumes without a jump', () => {
    let t = 1000
    const c = new PauseClock(() => t)
    expect(c.toggle()).toBe(true)
    t = 9000
    expect(c.ms()).toBe(1000) // frozen
    expect(c.toggle()).toBe(false)
    expect(c.ms()).toBe(1000) // no jump on Play
    t = 9250
    expect(c.ms()).toBe(1250)
  })
  it('adds up several pauses', () => {
    let t = 0
    const c = new PauseClock(() => t)
    c.toggle(); t = 100; c.toggle() // 100 ms paused
    t = 200; c.toggle(); t = 500; c.toggle() // 300 ms paused
    t = 600
    expect(c.ms()).toBe(200)
  })
  it('a frame after a long pause steps only as far as the paused clock moved', () => {
    let t = 0
    const c = new PauseClock(() => t)
    const last = c.ms()
    c.toggle(); t = 60_000; c.toggle(); t = 60_016
    expect(frameDt(c.ms(), last)).toBeCloseTo(0.016)
  })
  it('the button says what it will do', () => {
    expect(pauseLabel(false)).toContain('Pause')
    expect(pauseLabel(true)).toContain('Play')
  })
})
