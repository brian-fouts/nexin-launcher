// AS5 transitions (docs/art/of-fire-and-fang.md "### AS transitions"; plan "Animation state graphs"; cto AG2, AG6): the
// graph's `via` clips on the beasts' own rigs (`drop`, `getup`) and the deer's cut `graze-up`. Each checks the brief's
// numbers on the real bakes: lengths, contact times, planted paws, the roll / push order, no leg in the ground.
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
// @ts-ignore: Node builtins (vitest runs in Node)
import { readFileSync } from 'node:fs'
import { Beast, type BeastKind } from './fangBeasts'
import { CURL, CUT_CLIPS, DROP_S, DROP_TOUCH, GETUP_BELLY_S, GETUP_PAUSE_S, GETUP_PUSH_SPLIT, GETUP_ROLL_S, GETUP_S, getupPause, getupRoll, LEG_CLEAR, LIE_HIP, VIA, getupAt, withCutClips } from './fangBeastClips'

const bake = (k: BeastKind) => { const b = readFileSync(new URL(`../../public/models/fang/fang-${k}.animal`, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }
const KINDS: BeastKind[] = ['bear', 'boar', 'wolf']
const DT = 1 / 60
type Sk = { byName: Record<string, THREE.Bone> }
const sk = (b: Beast) => (b.animal as unknown as { motion: { sk: Sk } }).motion.sk
const at = (b: Beast, n: string) => sk(b).byName[n].getWorldPosition(new THREE.Vector3())
const render = (b: Beast) => (b.animal as unknown as { render: { update(): void } }).render.update()
const sideY = (b: Beast) => { const lat = new THREE.Vector3(); sk(b).byName.spine2.matrixWorld.extractBasis(lat, new THREE.Vector3(), new THREE.Vector3()); return Math.abs(lat.normalize().y) }
const oneshots = (b: Beast) => (b.animal as unknown as { motion: { actionsLayer: { oneshots: { name: string }[] } } }).motion.actionsLayer.oneshots
const LEG_JOINTS = ['radius', 'metacarpus', 'fpaw', 'tibia', 'metatarsus', 'hpaw'].flatMap((n) => [n + 'L', n + 'R'])

async function make(k: BeastKind) {
  const b = await Beast.create(k, { baked: bake(k), position: new THREE.Vector3(1, 0, -2), heading: 0.4, ground: () => 0 })
  for (let i = 0; i < 30; i++) b.animal.update(1 / 30)
  return b
}

describe('T1 drop: from the rear onto all fours (owner: "stand up on hind legs to gallop.. this isn\'t how bears walk")', () => {
  async function reared() {
    const b = await make('bear')
    const stand = at(b, 'chest').y
    void b.animal.play('standup')
    for (let i = 0; i < 90; i++) b.animal.update(1 / 30) // upright (its own rise takes 1.1 s)
    return { b, stand }
  }
  it('is installed on the species that rear (the bear) and lasts 0.9 s', async () => {
    const { b } = await reared()
    expect(at(b, 'chest').y).toBeGreaterThan(1.25) // upright
    let r = ''
    void b.animal.play(VIA.drop).then((x) => { r = x })
    let t = 0
    while (oneshots(b).some((o) => o.name === VIA.drop) && t < 3) { b.animal.update(DT); t += DT }
    expect(t).toBeGreaterThan(DROP_S * 0.9)
    expect(t).toBeLessThan(DROP_S * 1.1 + 0.1)
    await Promise.resolve()
    expect(r).toBe('done')
    expect(oneshots(b).some((o) => o.name === 'standup')).toBe(false) // the rear is over, not fading under it
    b.dispose()
  }, 30000)

  it('forepaws touch at ~0.55 s (lead) and ~0.65 s, the chest dips 5-8 cm and comes back, hind paws stay planted', async () => {
    const { b, stand } = await reared()
    void b.animal.play(VIA.drop)
    const touch: number[] = [NaN, NaN]
    let minChest = Infinity
    const h0 = ['hpawL', 'hpawR'].map((n) => { render(b); return at(b, n) })
    let slide = 0
    const rest = 0.07 // the paw bone's height resting on the ground (standing 0.04, + the reach's last 3 cm)
    for (let t = 0; t <= DROP_S + 0.3; t += DT) {
      render(b)
      ;['fpawL', 'fpawR'].forEach((n, i) => { if (Number.isNaN(touch[i]) && at(b, n).y < rest) touch[i] = t })
      if (t > DROP_TOUCH[0]) minChest = Math.min(minChest, at(b, 'chest').y)
      ;['hpawL', 'hpawR'].forEach((n, i) => { const p = at(b, n); slide = Math.max(slide, Math.hypot(p.x - h0[i].x, p.z - h0[i].z)) })
      b.animal.update(DT)
    }
    const [lead, other] = touch[0] < touch[1] ? touch : [touch[1], touch[0]]
    expect(lead).toBeGreaterThan(DROP_TOUCH[0] - 0.08)
    expect(lead).toBeLessThan(DROP_TOUCH[0] + 0.06)
    expect(other).toBeGreaterThan(lead + 0.04)
    expect(other).toBeLessThan(DROP_TOUCH[1] + 0.06)
    const dip = stand - minChest
    expect(dip).toBeGreaterThan(0.05)
    expect(dip).toBeLessThan(0.09)
    // (the hind paw bone lowers as the heels settle from the rear's flat foot to the stance: its contact stays; the bone
    // itself moves back < 3 cm)
    expect(slide).toBeLessThan(0.03)
    for (let i = 0; i < 30; i++) b.animal.update(DT)
    render(b)
    expect(Math.abs(at(b, 'chest').y - stand)).toBeLessThan(0.02) // standing on all fours
    b.dispose()
  }, 30000)

  it('never shows the rear over a gait: a gait asked during the drop waits for it (the body stays on its planted feet)', async () => {
    const { b } = await reared()
    void b.animal.play(VIA.drop)
    const x0 = b.animal.position.clone()
    for (let t = 0; t < DROP_S * 0.5; t += DT) b.animal.update(DT)
    expect(b.animal.position.distanceTo(x0)).toBeLessThan(0.05)
    b.dispose()
  }, 30000)

  it('not rearing, it is over at once (nothing to drop from)', async () => {
    const b = await make('bear')
    void b.animal.play(VIA.drop)
    b.animal.update(DT); b.animal.update(DT)
    expect(oneshots(b).filter((o) => o.name === VIA.drop).every((o) => (o as unknown as { stopping: boolean }).stopping)).toBe(true)
    b.dispose()
  }, 30000)

  it('the boar and wolf do not rear: no drop on them', async () => {
    for (const k of ['boar', 'wolf'] as BeastKind[]) {
      const b = await make(k)
      const defs = (b.animal as unknown as { motion: { actionsLayer: { oneshotDefs: Record<string, unknown> } } }).motion.actionsLayer.oneshotDefs
      expect(defs[VIA.drop]).toBeUndefined()
      expect(defs[VIA.getup]).toBeDefined()
      b.dispose()
    }
  }, 30000)
})

describe('T2 getup: roll to belly down, forelegs push, then the hind legs (replaces the posture fade)', () => {
  it('the curve: rolls to belly down over GETUP_ROLL_S, fronts up, hinds last, ends standing', () => {
    const a = getupRoll('wolf'), b = a + (1 - a) * GETUP_PUSH_SPLIT
    const g = getupAt(0, 1, undefined, a)
    expect(g.w).toBeCloseTo(1); expect(g.kF).toBe(1); expect(g.kH).toBe(1)
    getupAt(a, 1, g, a)
    expect(g.w).toBeCloseTo(0.5); expect(g.kF).toBeCloseTo(1); expect(g.kH).toBeCloseTo(1)
    getupAt(b, 1, g, a)
    expect(g.kF).toBeCloseTo(0); expect(g.kH).toBeGreaterThan(0.9)
    getupAt(1, 1, g, a)
    expect(g.w).toBe(0); expect(g.kF).toBe(0); expect(g.kH).toBe(0)
    // the head leads the roll
    getupAt(a * 0.5, 1, g, a)
    expect(g.headW).toBeLessThan(g.w)
    // the roll is the same seconds for every kind; the push follows in each kind's own time
    for (const k of KINDS) expect(getupRoll(k) * GETUP_S[k]).toBeCloseTo(GETUP_ROLL_S)
    expect(GETUP_ROLL_S).toBeGreaterThanOrEqual(0.7)
  })

  it('from its side: rolls to belly down, rests there GETUP_PAUSE_S, then pushes up (art-director round 1, 2026-12-19)', () => {
    for (const k of KINDS) {
      const a = getupRoll(k), p = getupPause(k), g = getupAt(0, 1, undefined, a, p)
      expect(p * GETUP_S[k]).toBeCloseTo(GETUP_PAUSE_S)
      expect(GETUP_PAUSE_S).toBeGreaterThanOrEqual(0.2)
      for (const u of [a, a + p * 0.5, a + p]) {
        getupAt(u, 1, g, a, p)
        expect(g.w).toBeCloseTo(0.5); expect(g.kF).toBeCloseTo(1); expect(g.kH).toBeCloseTo(1)
      }
      getupAt(a + p + 0.05, 1, g, a, p)
      expect(g.kF).toBeLessThan(1)
    }
  })

  for (const how of ['lie', 'sleep'] as const) it.each(KINDS)(`%s ${how} -> getup: its length, (from Sleep) side to belly over >= 0.6 s, no flip between 1/15 s frames, fronts before hinds, no leg in the ground, ends standing`, async (k) => {
    const b = await make(k)
    render(b)
    const stand = { chest: at(b, 'chest').y, pelvis: at(b, 'pelvis').y }
    void b.animal.play(how)
    for (let i = 0; i < 150; i++) b.animal.update(1 / 30)
    render(b)
    // Sleep on its side; Lie belly down (brief 10): it pushes straight up, no roll, in GETUP_BELLY_S
    // (the wolf sleeps curled on its flank, owner 2026-12-19: its roll runs from there to Lie's hip, 10 % to 90 % of the way)
    const C = CURL[k], hip = Math.sin(LIE_HIP[k]?.roll ?? 0), s0 = sideY(b)
    if (how === 'sleep') expect(s0).toBeGreaterThan(C ? Math.sin(0.8 * C.roll) : 0.9); else expect(s0).toBeLessThan(0.3)
    const [turnY, rolledY] = C && how === 'sleep' ? [s0 - 0.1 * (s0 - hip), s0 - 0.9 * (s0 - hip)] : [0.9, 0.1]
    void b.animal.play(VIA.getup)
    const S = how === 'lie' ? GETUP_BELLY_S[k] : GETUP_S[k]
    let t = 0, prevSide = sideY(b), maxFlip = 0, rolledAt = NaN, turnAt = NaN, prevChest = at(b, 'chest').y, maxRise = 0, frontAt = NaN, hindAt = NaN, lowest = Infinity, f = 0
    while (t < S + 0.6) {
      b.animal.update(DT); t += DT; render(b)
      if (++f % 4 === 0) { const s = sideY(b); maxFlip = Math.max(maxFlip, prevSide - s); prevSide = s } // 1/15 s frames
      if (f % 3 === 0) { const c = at(b, 'chest').y; maxRise = Math.max(maxRise, c - prevChest); prevChest = c } // 1/20 s frames
      if (Number.isNaN(turnAt) && sideY(b) < turnY) turnAt = t
      if (Number.isNaN(rolledAt) && sideY(b) < rolledY) rolledAt = t
      if (Number.isNaN(frontAt) && at(b, 'chest').y > 0.8 * stand.chest) frontAt = t
      if (Number.isNaN(hindAt) && at(b, 'pelvis').y > 0.8 * stand.pelvis) hindAt = t
      for (const n of LEG_JOINTS) lowest = Math.min(lowest, at(b, n).y)
    }
    if (how === 'sleep') {
      // side (0.9) to belly (0.1; curled: flank to hip) over >= 0.6 s (art-director d3f64cb0: faster read as a flip; round 1
      // 2026-12-19: 0.6 s or more), done in the roll's time
      expect(rolledAt - turnAt).toBeGreaterThan(0.6)
      expect(rolledAt).toBeLessThan(GETUP_ROLL_S + 0.1)
      console.log(`${k} roll side 0.9 -> 0.1: ${(rolledAt - turnAt).toFixed(2)} s (${turnAt.toFixed(2)}-${rolledAt.toFixed(2)})`)
    }
    expect(maxFlip).toBeLessThan(how === 'sleep' ? 0.2 : 0.45) // no side -> belly jump between two 1/15 s frames
    expect(maxRise).toBeLessThan(0.06) // no pop up between two 1/20 s frames (the settle's contact jumped, d3f64cb0)
    expect(frontAt).toBeLessThan(hindAt) // forelegs push before the hinds
    expect(hindAt).toBeLessThan(S + 0.15)
    expect(lowest).toBeGreaterThan(LEG_CLEAR[k] - 0.012) // no joint of a leg into the ground
    expect(b.animal.state.posture).toBe('stand')
    expect(Math.abs(at(b, 'chest').y - stand.chest)).toBeLessThan(0.03)
    b.dispose()
  }, 60000)

  it.each(KINDS)('%s: standing, getup is over at once', async (k) => {
    const b = await make(k)
    void b.animal.play(VIA.getup)
    b.animal.update(DT); b.animal.update(DT)
    expect(b.animal.state.posture).toBe('stand')
    expect(oneshots(b).filter((o) => o.name === VIA.getup).every((o) => (o as unknown as { stopping: boolean }).stopping)).toBe(true)
    b.dispose()
  }, 30000)

  it('a sleeper opens its eyes first, a dead creature refuses', async () => {
    const b = await make('wolf')
    void b.animal.play('sleep')
    for (let i = 0; i < 150; i++) b.animal.update(1 / 30)
    const P = (b.animal as unknown as { motion: { P: { eyelid: number } } }).motion.P
    expect(P.eyelid).toBeGreaterThan(0.8)
    void b.animal.play(VIA.getup)
    for (let t = 0; t < 0.35; t += DT) b.animal.update(DT)
    expect(P.eyelid).toBeLessThan(0.1)
    const d = await make('bear')
    d.die(true)
    expect(await d.animal.play(VIA.getup)).toBe('refused')
    b.dispose(); d.dispose()
  }, 30000)
})

describe('T6 graze-up: the deer\'s own graze head lift, cut at load (no new source, no file growth)', () => {
  const track = new THREE.NumberKeyframeTrack('.x', Array.from({ length: 321 }, (_, i) => i / 30), Array.from({ length: 321 }, (_, i) => i))
  const graze = new THREE.AnimationClip('graze', 320 / 30, [track])
  it('adds a 0.6 s graze-up cut from graze 6.4-7.0 s for both deer, once, leaving the source as it is', () => {
    for (const m of ['red-deer', 'red-deer-hind']) {
      const out = withCutClips(m, [graze])
      const up = out.find((c) => c.name === VIA.grazeUp)!
      expect(up).toBeDefined()
      expect(up.duration).toBeCloseTo(0.6, 2)
      const v = up.tracks[0].values
      expect(v[0]).toBe(192) // frame 6.4 s
      expect(v[v.length - 1]).toBe(210) // frame 7.0 s
      expect(out.find((c) => c.name === 'graze')).toBe(graze)
      expect(graze.duration).toBeCloseTo(320 / 30)
      expect(withCutClips(m, out)).toHaveLength(out.length) // not twice
    }
    expect(Object.keys(CUT_CLIPS).sort()).toEqual(['red-deer', 'red-deer-hind'])
  })
  it('other models, or a deer without its graze, are left alone', () => {
    const clips = [graze]
    expect(withCutClips('fang-vampire', clips)).toBe(clips)
    expect(withCutClips('red-deer', [])).toEqual([])
  })
})

describe('AG2: the transitions allocate nothing per frame (source check: no object, array, closure or `new` in their frame paths)', () => {
  const src = readFileSync(new URL('./fangBeastClips.ts', import.meta.url), 'utf8') as string
  const body = (name: string) => {
    const i = src.indexOf(name)
    expect(i, name).toBeGreaterThan(-1)
    let d = 0, j = src.indexOf('{', i)
    const s = j
    for (; j < src.length; j++) { if (src[j] === '{') d++; else if (src[j] === '}' && --d === 0) break }
    return src.slice(s, j + 1)
  }
  it.each(['function driveGetup(', 'function groundLegs(', 'export function getupAt('])('%s', (name) => {
    const b = body(name).replace(/\/\/.*$/gm, '')
    expect(b).not.toMatch(/\bnew\s/)
    expect(b).not.toMatch(/=>/)
    expect(b).not.toMatch(/[=(,]\s*[[{]/) // an array or object literal
  })
  it('drop\'s apply', () => {
    const d = body('export function dropDef(')
    const a = d.slice(d.indexOf('apply('))
    const b = a.slice(0, a.indexOf('\n    },')).replace(/\/\/.*$/gm, '')
    expect(b).not.toMatch(/\bnew\s/)
    expect(b).not.toMatch(/[=(,]\s*[[{]/)
  })
})

describe('the Menagerie lists the transitions', () => {
  it('reads the model id from a character url (the deer get their graze-up at load)', async () => {
    const { modelOf } = await import('./menagerieCharacter')
    expect(modelOf('/art/characters/high/red-deer.glb?v=3')).toBe('red-deer')
    expect(modelOf('/art/characters/game/red-deer-hind.glb')).toBe('red-deer-hind')
  })
  it('drop on the bear, getup on all three, as buttons', async () => {
    for (const k of KINDS) {
      const b = await make(k)
      expect(b.animal.actions).toContain(VIA.getup)
      expect(b.animal.actions.includes(VIA.drop)).toBe(k === 'bear')
      b.dispose()
    }
  }, 30000)
})
