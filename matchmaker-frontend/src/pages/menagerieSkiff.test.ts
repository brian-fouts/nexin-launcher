import { describe, expect, it } from 'vitest'
import { ALL, SKIFF_DYES, VEHICLES, buttons, reviewView } from './menagerieLogic'
import { SKIFF_LOOK } from '../skimmer/skiffGenLogic'
import {
  ACTION_TIME, BOLT_TIMES, CHASM_X, CLOSE_ZOOM, FALL, GAME_ZOOM, SKIFF_ACTIONS, SKIFF_GAITS, SKIFF_LABELS, newMoment, skiffView, stageMoment,
} from './menagerieSkiffLogic'
// @ts-ignore: a Node builtin (vitest runs in Node)
import { readFileSync } from 'node:fs'

describe('Menagerie: the rune skiff (Skimmer Skirmish step 4)', () => {
  it('is a flagged Vehicles entry drawn by the skiff stage', () => {
    const c = ALL.find((x) => x.id === 'rune-skiff')!
    expect(VEHICLES).toContain(c)
    expect(c).toMatchObject({ vehicle: 'skiff', name: 'Rune skiff' })
    expect(c.review).toBeTruthy()
  })
  it('has the game zoom (37.5 px hull) and 3x close up; ?review=game / close pick them', () => {
    expect(SKIFF_LOOK.hull.length * GAME_ZOOM).toBeCloseTo(37.5)
    expect(CLOSE_ZOOM).toBeCloseTo(3 * GAME_ZOOM)
    expect(skiffView('game')).toBe('game')
    expect(skiffView('close')).toBe('close')
    expect(skiffView(null)).toBe('close')
    expect(reviewView('?review=close')).not.toBeNull() // window.menagerie is set for art-motion.py
  })
  it('its dye picker is the game\'s four team dyes', () => {
    expect(SKIFF_DYES.map(([c]) => c)).toEqual(SKIFF_LOOK.dyes)
    expect(SKIFF_DYES.map(([, n]) => n)).toEqual(SKIFF_LOOK.dyeNames)
  })
  it('buttons: Move first, Stand still (idle), the actions with Die last; every verb has a label', () => {
    const b = buttons(SKIFF_GAITS.filter((g) => g !== 'idle'), [...SKIFF_ACTIONS], SKIFF_LABELS)
    expect(b[0]).toMatchObject({ kind: 'gait', verb: 'move' })
    expect(b.some((x) => x.kind === 'still')).toBe(true)
    expect(b[b.length - 1]).toMatchObject({ kind: 'action', label: 'Die' })
    for (const v of [...SKIFF_GAITS, ...SKIFF_ACTIONS]) expect(SKIFF_LABELS[v]).toBeTruthy()
  })
  it('move loops on the figure eight; idle holds still but bobs (sail phase runs)', () => {
    const m = newMoment()
    stageMoment('move', 1, null, 0, 0, m)
    const x1 = m.x
    stageMoment('move', 2, null, 0, 0, m)
    expect(Math.abs(m.x - x1) + Math.abs(m.y)).toBeGreaterThan(5)
    stageMoment('idle', 3, null, 0, 0, m)
    expect([m.x, m.y, m.st.vx, m.st.vy]).toEqual([0, 0, 0, 0])
    expect(m.st.sailPhase).toBeGreaterThan(0)
    stageMoment('carry', 1, null, 0, 0, m)
    expect(m.st.carry).toBe(true)
  })
  it('attack sweeps the crystal off the bow and back, bolts inside the action', () => {
    const m = newMoment()
    stageMoment('move', 1, 'attack', ACTION_TIME.attack / 4, 0, m)
    expect(Math.abs(m.st.aim - m.st.heading)).toBeGreaterThan(0.5)
    stageMoment('move', 1, 'attack', ACTION_TIME.attack, 0, m)
    expect(Math.abs(m.st.aim - m.st.heading)).toBeLessThan(1e-6)
    for (const t of BOLT_TIMES) expect(t).toBeLessThan(ACTION_TIME.attack)
  })
  it('hit, shield: drive the pose\'s hit age and ward timer', () => {
    const m = newMoment()
    stageMoment('move', 1, 'hit', 0.2, 0, m)
    expect(m.st.hitAge).toBeCloseTo(0.1)
    stageMoment('move', 1, 'shield', 1, 0, m)
    expect(m.st.shield).toBeCloseTo(SKIFF_LOOK.motion.shieldTime - 1)
    expect(ACTION_TIME.shield).toBeGreaterThan(SKIFF_LOOK.motion.shieldTime)
  })
  it('fall: slides over the chasm edge, drops, vanishes, then rises in its ward at the start', () => {
    const m = newMoment()
    stageMoment('move', 1, 'fall', FALL.slide, 0, m)
    expect(m.x).toBeGreaterThanOrEqual(CHASM_X)
    stageMoment('move', 1, 'fall', FALL.slide + FALL.drop / 2, 0, m)
    expect(m.st.fallT).toBeGreaterThan(0)
    expect(m.hidden).toBe(false)
    stageMoment('move', 1, 'fall', FALL.slide + FALL.drop + FALL.wait / 2, 0, m)
    expect(m.hidden).toBe(true)
    stageMoment('move', 1, 'fall', ACTION_TIME.fall, 0, m)
    expect([m.x, m.y, m.rise, m.hidden]).toEqual([0, 0, 1, false])
    expect(m.st.shield).toBeGreaterThan(0)
    expect(FALL.slide + FALL.drop + FALL.wait + FALL.rise).toBeLessThanOrEqual(ACTION_TIME.fall)
  })
  it('die: the skiff gives way to its wreck', () => {
    const m = newMoment()
    stageMoment('move', 1, 'die', 0.5, 0, m)
    expect(m.hidden).toBe(true)
    expect(m.wreckT).toBeCloseTo(0.5)
  })
  it('the stage draws one canvas into the view and the 3D view steps aside (art-motion.py films `.mng-view canvas`)', () => {
    const scene = readFileSync(new URL('./menagerieScene.ts', import.meta.url), 'utf8')
    expect(scene).toContain('this.renderer.domElement.remove()')
    expect(scene).toContain('this.host.prepend(this.renderer.domElement)')
  })
})
