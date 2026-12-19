// The bear's held rear in the Menagerie (feedback 2026-12-19 ce5f1713, step 3; art brief 12.1; cto FB8): Stand up holds
// at full height until another button, breathing and swaying (never frozen), hind feet planted, the drop starting from
// the held pose with no step, nothing allocated per frame. On the real bear bake, as fangTransitions.test.ts loads it.
import { describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
// @ts-ignore: Node builtins (vitest runs in Node)
import { readFileSync } from 'node:fs'
import { Beast } from './fangBeasts'
import { VIA } from './fangBeastClips'
import { BEAR_SWAY_DEG, BEAR_SWAY_S, BREATH_IN, HEAD_COUNTER, BREATH_S, HELD_S, breathAt, installRear, swayAt } from './menagerieRear'

const made = vi.hoisted(() => ({ n: 0, counting: false }))
vi.mock('three', async (importOriginal) => {
  const T = await importOriginal<typeof import('three')>()
  const counted = <C extends new (...a: any[]) => object>(Base: C) => class extends Base {
    constructor(...a: any[]) { super(...a); if (made.counting) made.n++ }
  }
  return { ...T, Vector3: counted(T.Vector3), Quaternion: counted(T.Quaternion), Matrix4: counted(T.Matrix4), Euler: counted(T.Euler) }
})

const bake = () => { const b = readFileSync(new URL('../../public/models/fang/fang-bear.animal', import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }
const DT = 1 / 60
type Sk = { byName: Record<string, THREE.Bone> }
const by = (b: Beast) => (b.animal as unknown as { motion: { sk: Sk } }).motion.sk.byName
const at = (b: Beast, n: string) => new THREE.Vector3().setFromMatrixPosition(by(b)[n].matrixWorld)
const render = (b: Beast) => (b.animal as unknown as { render: { update(): void } }).render.update()
/** The spine's direction (pelvis to chest): the body's lean. */
const spine = (b: Beast) => at(b, 'chest').sub(at(b, 'pelvis')).normalize()
const deg = (a: THREE.Vector3, c: THREE.Vector3) => a.angleTo(c) * 180 / Math.PI

async function reared(life = true) {
  const b = await Beast.create('bear', { baked: bake(), position: new THREE.Vector3(1, 0, -2), heading: 0.4, ground: () => 0 })
  const st = life ? installRear(b.animal)! : { t: 0, w: 0, held: false, side: 0, fore: 0 }
  for (let i = 0; i < 30; i++) b.animal.update(1 / 30)
  void b.animal.play('standup', { duration: HELD_S }) // as the Menagerie plays it
  const step = () => { b.animal.update(DT); render(b) }
  for (let t = 0; t < 4; t += DT) step() // up, and the life eased in
  return { b, st, step }
}

describe('the held rear (BEAR_SWAY_S, BEAR_SWAY_DEG; breath)', () => {
  it('the numbers are the brief\'s: sway 2.5 deg over 5.2 s; breath 3.4 s, out longer than in', () => {
    expect([BEAR_SWAY_S, BEAR_SWAY_DEG, BREATH_S]).toEqual([5.2, 2.5, 3.4])
    expect(BREATH_IN).toBeLessThan(0.5)
    expect(breathAt(0)).toBeCloseTo(0, 9)
    expect(breathAt(BREATH_S * BREATH_IN)).toBeCloseTo(1, 9)
    expect(breathAt(BREATH_S)).toBeCloseTo(0, 6)
    const s = { side: 0, fore: 0 }
    let side = 0, fore = 0
    for (let t = 0; t < BEAR_SWAY_S; t += 0.01) { swayAt(t, s); side = Math.max(side, Math.abs(s.side)); fore = Math.max(fore, Math.abs(s.fore)) }
    expect(side * 180 / Math.PI).toBeCloseTo(2.5, 2)
    expect(fore).toBeLessThan(side) // mostly side to side
    expect(HEAD_COUNTER).toBe(0.5) // the head turns back about half the sway (the library's own head look plays on)
  })

  it('stays up for 20 s at full height, alive: the chest differs between t and t + 2 s, hind feet planted <= 1 cm', async () => {
    const { b, st, step } = await reared()
    const up = at(b, 'chest').y
    expect(up).toBeGreaterThan(1.25)
    expect(st.w).toBeCloseTo(1, 6)
    const h0 = ['hpawL', 'hpawR'].map((n) => at(b, n))
    let slide = 0, low = Infinity, moved = Infinity
    for (let t = 0; t < 20; t += DT) {
      const c0 = at(b, 'chest')
      if (Math.abs(t % 2.5) < DT) { // every 2.5 s: two seconds on, the chest is elsewhere (never frozen)
        for (let k = 0; k < 120; k++) step()
        moved = Math.min(moved, at(b, 'chest').distanceTo(c0))
        t += 2
      }
      step()
      low = Math.min(low, at(b, 'chest').y)
      ;['hpawL', 'hpawR'].forEach((n, i) => { slide = Math.max(slide, at(b, n).distanceTo(h0[i])) })
    }
    expect(low).toBeGreaterThan(up - 0.08) // no timed fall back
    expect(moved).toBeGreaterThan(0.003)
    expect(slide).toBeLessThanOrEqual(0.01)
    b.dispose()
  }, 60000)

  it('the sway leans the spine about the hips by ~2.5 deg, mostly side to side', async () => {
    // the library's held rear alone is frozen still (the owner's ask), so the lean is measured from its mean over a sway
    const { b, step } = await reared()
    const spines: THREE.Vector3[] = []
    for (let t = 0; t < BEAR_SWAY_S; t += DT) { step(); spines.push(spine(b));  }
    const mean = (v: THREE.Vector3[]) => v.reduce((m, x) => m.add(x), new THREE.Vector3()).normalize()
    const ms = mean(spines)
    const lean = Math.max(...spines.map((x) => deg(x, ms)))
    const lat = new THREE.Vector3(Math.cos(0.4), 0, -Math.sin(0.4)) // across his facing (heading 0.4)
    const side = Math.max(...spines.map((x) => Math.abs(x.clone().sub(ms).dot(lat))))
    expect(lean).toBeGreaterThan(BEAR_SWAY_DEG * 0.85)
    expect(lean).toBeLessThan(BEAR_SWAY_DEG * 1.25) // with the fore-aft share
    expect(side / (lean * Math.PI / 180)).toBeGreaterThan(0.8) // mostly side to side
    b.dispose()
  }, 60000)

  it('Drop from the held rear starts from it (the first frames move < 2 deg) and moves no faster than the drop itself', async () => {
    const { b, st, step } = await reared(), still = await reared(false)
    for (let t = 0; t < 1.3; t += DT) { step(); still.step() } // mid-sway
    let prev = spine(b), prevS = spine(still.b), worst = 0, own = 0, first = 0
    void b.animal.play(VIA.drop); void still.b.animal.play(VIA.drop)
    for (let i = 0; i < 60; i++) {
      step(); still.step()
      const s = spine(b), ss = spine(still.b), d = deg(s, prev)
      if (i < 3) first = Math.max(first, d)
      worst = Math.max(worst, d); own = Math.max(own, deg(ss, prevS))
      prev = s; prevS = ss
    }
    expect(first).toBeLessThan(2)
    expect(worst).toBeLessThanOrEqual(own + 0.5)
    for (let t = 0; t < 1; t += DT) step()
    expect(st.w).toBe(0)
    expect(st.held).toBe(false)
    b.dispose(); still.b.dispose()
  }, 60000)

  it('allocates nothing per frame held (its update and render steps)', async () => {
    const { b, step } = await reared()
    made.n = 0; made.counting = true
    for (let i = 0; i < 300; i++) step()
    made.counting = false
    expect(made.n).toBe(0)
    made.counting = true; new THREE.Matrix4(); made.counting = false
    expect(made.n).toBe(1) // the counter works
    b.dispose()
  }, 60000)

  it('a creature that does not rear gets nothing', async () => {
    const wolf = await Beast.create('wolf', { baked: (() => { const x = readFileSync(new URL('../../public/models/fang/fang-wolf.animal', import.meta.url)); return x.buffer.slice(x.byteOffset, x.byteOffset + x.byteLength) })(), heading: 0 })
    expect(installRear(wolf.animal)).toBe(null)
    wolf.dispose()
  }, 60000)
})
