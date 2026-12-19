import { describe, expect, it } from 'vitest'
import { PauseClock, framePairs, parseFrameLink, pauseIcon, pauseRow } from './menageriePause'
import { ART_VIEW_MAX, artView } from '../feedback/artRef'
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
  it('the button is an icon (a18a52d6): two bars while playing, a triangle while paused; its label says what it will do', () => {
    expect(pauseIcon(false)).toEqual({ icon: 'bars', label: 'Pause' })
    expect(pauseIcon(true)).toEqual({ icon: 'triangle', label: 'Play' })
  })
  it('sits in the top row: the Detail row, else the first row the creature has, else the clip buttons', () => {
    const none = { detail: false, levels: false, colors: false, look: false, victims: false, guns: false, team: false }
    expect(pauseRow({ ...none, detail: true, colors: true, guns: true })).toBe('detail')
    expect(pauseRow({ ...none, colors: true, team: true })).toBe('colors') // a skimmer with rows
    expect(pauseRow({ ...none, team: true })).toBe('team')
    expect(pauseRow(none)).toBe('buttons')
  })
})

describe('report a paused frame (owner 2026-12-19)', () => {
  const f = { clip: 'Run Fast', t: 0.53349, cam: [1.234, 0.9, -2.106, 0, 0.8, 0.0001] }
  it('names the clip, its time and the camera, rounded', () => {
    expect(framePairs(f)).toEqual([['frame', 'RunFast:0.533'], ['cam', '1.23,0.9,-2.11,0,0.8,0']])
  })
  it('fits the feedback line ahead of the page pairs', () => {
    const line = artView([...framePairs({ clip: 'x'.repeat(60), t: 12.3456, cam: [-123.45, -123.45, -123.45, -123.45, -123.45, -123.45] }), ['gait', 'run']])
    expect(line.length).toBeLessThanOrEqual(ART_VIEW_MAX)
    expect(line).toMatch(/^frame=x{32}:12\.346 cam=(-123\.45,){5}-123\.45 gait=run$/)
  })
  it('a creature without clips reports only the camera', () => {
    expect(framePairs({ clip: null, t: 0, cam: [1, 2, 3, 0, 1, 0] })).toEqual([['cam', '1,2,3,0,1,0']])
  })
  it('a link built from the report reopens the same frame (feedback.sh show builds it)', () => {
    const q = new URLSearchParams(framePairs(f))
    expect(parseFrameLink('?' + q.toString())).toEqual({ clip: 'RunFast', t: 0.533, cam: [1.23, 0.9, -2.11, 0, 0.8, 0] })
  })
  it('a clip name with a colon still parses (last colon splits)', () => {
    expect(parseFrameLink('?frame=a:b:1.5&cam=1,2,3,4,5,6')?.clip).toBe('ab')
  })
  it('rejects bad links', () => {
    for (const s of ['?frame=run:1', '?cam=1,2,3,4,5,6', '?frame=run&cam=1,2,3,4,5,6', '?frame=run:-1&cam=1,2,3,4,5,6',
      '?frame=run:x&cam=1,2,3,4,5,6', '?frame=run:1&cam=1,2,3', '?frame=run:1&cam=1,2,3,4,5,NaN', '?frame=run:1&cam=1,2,3,4,5,9999',
      '?frame=%3C%3E:1&cam=1,2,3,4,5,6']) expect(parseFrameLink(s), s).toBeNull()
  })
})
