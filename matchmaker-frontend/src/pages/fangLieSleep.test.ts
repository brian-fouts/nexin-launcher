// Lie vs Sleep for the bear, boar and wolf (owner 2026-12-19: "boar laying down tilts its head in a weird direction. lie
// and sleep look identical"; art brief docs/art/of-fire-and-fang.md "## 10. Lie vs Sleep, boar's lying head"; cto B1).
// Lie = belly down, head up and upright, eyes open, looking round; Sleep = on its side, head down along the spine,
// cheek on the ground, eyes shut, slower deeper breathing. Measured on the real bakes.
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
// @ts-ignore: a Node builtin (vitest runs in Node)
import { readFileSync } from 'node:fs'
import { Beast, type BeastKind } from './fangBeasts'
import { BREATH, BREATH_SWELL, CURL, LIE_HIP, LOOK, SLEEP_HEAD, SLEEP_ROLL_S, lookAround, lyingPath } from './fangBeastClips'

const bake = (k: BeastKind) => { const b = readFileSync(new URL(`../../public/models/fang/fang-${k}.animal`, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }
const KINDS: BeastKind[] = ['bear', 'boar', 'wolf']
const RAD = Math.PI / 180
const DT = 1 / 30
type Sk = { bones: THREE.Bone[]; inverses: THREE.Matrix4[]; byName: Record<string, THREE.Bone> }
const skOf = (b: Beast) => (b.animal as unknown as { motion: { sk: Sk } }).motion.sk
const at = (b: Beast, n: string) => skOf(b).byName[n].getWorldPosition(new THREE.Vector3())
const P = (b: Beast) => (b.animal as unknown as { motion: { P: Record<string, number> } }).motion.P
const step = (b: Beast, n: number, each: (i: number) => void = () => {}) => {
  const r = (b.animal as unknown as { render: { update(): void } }).render
  for (let i = 0; i < n; i++) { b.animal.update(DT); r.update(); each(i) }
}

/** Head and jaw skin on the CPU (linear blend), for the chin / cheek height and the snout. */
function headSkin(b: Beast) {
  const sk = skOf(b), g = (b.animal.object.getObjectByName('base') as THREE.Mesh).geometry
  const Pp = g.attributes.position, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight
  const ids = new Set([sk.bones.indexOf(sk.byName.head), sk.bones.indexOf(sk.byName.jaw)])
  const mats = sk.bones.map((x, i) => new THREE.Matrix4().multiplyMatrices(x.matrixWorld, sk.inverses[i]))
  const out: { i: number; p: THREE.Vector3 }[] = []
  const v = new THREE.Vector3(), t = new THREE.Vector3()
  for (let i = 0; i < Pp.count; i++) {
    let best = 0, bi = -1
    for (let k = 0; k < 4; k++) { const w = SW.getComponent(i, k); if (w > best) { best = w; bi = SI.getComponent(i, k) } }
    if (!ids.has(bi)) continue
    v.fromBufferAttribute(Pp, i)
    const p = new THREE.Vector3()
    for (let k = 0; k < 4; k++) { const w = SW.getComponent(i, k); if (w) p.addScaledVector(t.copy(v).applyMatrix4(mats[SI.getComponent(i, k)]), w) }
    out.push({ i, p })
  }
  return out
}

/** The beast standing, and its nose vertices (the head skin furthest forward). */
async function make(k: BeastKind) {
  const b = await Beast.create(k, { baked: bake(k), position: new THREE.Vector3(2, 0, -1), heading: 0.7, ground: () => 0 })
  step(b, 20)
  const f = new THREE.Vector3(Math.sin(0.7), 0, Math.cos(0.7))
  const hv = headSkin(b).sort((a, c) => c.p.dot(f) - a.p.dot(f))
  return { b, nose: new Set(hv.slice(0, Math.max(5, hv.length / 30 | 0)).map((x) => x.i)) }
}

/** The head in the body's frame (deg) and the world: roll of the head vs the body, the snout's nod (to the belly -) and
 *  turn (toward the body's side axis) from the spine, its world pitch and heading; the head skin's lowest point (m). */
function headPose(b: Beast, nose: Set<number>) {
  const hs = headSkin(b), n = new THREE.Vector3()
  let c = 0, low = Infinity
  for (const x of hs) { low = Math.min(low, x.p.y); if (nose.has(x.i)) { n.add(x.p); c++ } }
  const d = n.divideScalar(c).sub(at(b, 'head')).normalize()
  const f = at(b, 'chest').sub(at(b, 'pelvis')).normalize()
  const la = new THREE.Vector3(); skOf(b).byName.spine2.matrixWorld.extractBasis(la, new THREE.Vector3(), new THREE.Vector3())
  la.addScaledVector(f, -la.dot(f)).normalize()
  const v = new THREE.Vector3().crossVectors(f, la)
  const hx = new THREE.Vector3(); skOf(b).byName.head.matrixWorld.extractBasis(hx, new THREE.Vector3(), new THREE.Vector3())
  hx.normalize()
  return {
    bodyRoll: Math.asin(Math.min(1, Math.abs(la.y))) / RAD,
    headRollWorld: Math.asin(Math.min(1, Math.abs(hx.y))) / RAD,
    rollVsBody: Math.acos(Math.min(1, Math.abs(hx.dot(la)))) / RAD,
    nod: Math.atan2(d.dot(v), d.dot(f)) / RAD,
    turn: Math.atan2(d.dot(la), d.dot(f)) / RAD,
    pitch: Math.asin(d.y) / RAD,
    heading: Math.atan2(d.x, d.z) / RAD,
    low,
  }
}

/** How far the belly faces down (1 belly flat on the ground, 0 on its side, -1 belly up): the mid-spine bone's back
 *  axis (its -z on these rigs; +y runs along the spine) against world up. */
function bellyDown(b: Beast) {
  const back = new THREE.Vector3(); skOf(b).byName.spine2.matrixWorld.extractBasis(new THREE.Vector3(), new THREE.Vector3(), back)
  return -back.normalize().y
}
/** The paws: the highest (m) and the furthest out to either side of the spine line (m). */
function paws(b: Beast) {
  const pel = at(b, 'pelvis'), f = at(b, 'chest').sub(pel).setY(0).normalize(), lat = new THREE.Vector3(-f.z, 0, f.x)
  let high = 0, out = 0
  for (const n of ['fpawL', 'fpawR', 'hpawL', 'hpawR']) { const p = at(b, n); high = Math.max(high, p.y); out = Math.max(out, Math.abs(p.clone().sub(pel).dot(lat))) }
  return { high, out }
}

/** Chin height bands (m) while lying awake, per kind (brief 10). */
const CHIN: Record<BeastKind, [number, number]> = { boar: [0.10, 0.20], wolf: [0.15, 0.25], bear: [0.15, 0.30] }

describe('Lie vs Sleep: two rests told apart at a glance (owner 2026-12-19; brief 10)', () => {
  it('the lying path: Lie stops belly down, Sleep rolls on onto the side', () => {
    expect(lyingPath(0, 0)).toBe(0)
    expect(lyingPath(1, 0)).toBeCloseTo(0.5)
    expect(lyingPath(1, 1)).toBe(1)
    expect(lyingPath(0.5, 1)).toBeCloseTo(0.5)
    // the look-around (art-director d04d50f2: big enough to see from the game camera): about 30 deg each way, turns with
    // holds between (most of the time the head is still), continuous, uneven holds
    let lo = 0, hi = 0, still = 0, n = 0, jump = 0, prev = lookAround(0)
    for (let t = 0.05; t < 40; t += 0.05) {
      const y = lookAround(t); lo = Math.min(lo, y); hi = Math.max(hi, y)
      if (Math.abs(y - prev) / 0.05 < 0.05) still++
      jump = Math.max(jump, Math.abs(y - prev)); prev = y; n++
    }
    expect(hi / RAD).toBeGreaterThan(27); expect(hi / RAD).toBeLessThan(33); expect(lo / RAD).toBeLessThan(-27); expect(lo / RAD).toBeGreaterThan(-33)
    expect(still / n, 'holds').toBeGreaterThan(0.6)
    expect(jump / RAD, 'a turn, not a snap: at most 6 deg per 1/20 s').toBeLessThan(6)
    const holds = LOOK.keys.map((k, i) => (i + 1 < LOOK.keys.length ? LOOK.keys[i + 1][0] : LOOK.period) - k[0])
    expect(new Set(holds.map((h) => h.toFixed(1))).size).toBeGreaterThan(3) // no fixed rhythm
  })

  it.each(KINDS)('%s Lie: belly down, head up and upright, chin in its band, snout level to 15 deg down, eyes open, looks around, breathes', async (k) => {
    const { b, nose } = await make(k)
    void b.animal.play('lie')
    step(b, 120)
    let lo = Infinity, hi = -Infinity
    step(b, 240, (i) => {
      if (i % 6) return
      const h = headPose(b, nose)
      // (on one hip, the hind legs tucked to one side: the wolf, owner 2026-12-19)
      expect(h.bodyRoll, 'body').toBeLessThan(LIE_HIP[k] ? 15 : 10)
      if (LIE_HIP[k]) expect(h.bodyRoll, 'on one hip').toBeGreaterThan(5)
      expect(h.headRollWorld, 'head roll').toBeLessThan(10)
      expect(h.pitch, 'snout').toBeLessThan(3); expect(h.pitch, 'snout').toBeGreaterThan(-15)
      expect(h.low, 'chin').toBeGreaterThan(CHIN[k][0]); expect(h.low, 'chin').toBeLessThan(CHIN[k][1])
      expect(P(b).eyelid).toBeLessThan(0.2)
      lo = Math.min(lo, h.heading); hi = Math.max(hi, h.heading)
    })
    expect(hi - lo, 'look-around').toBeGreaterThan(45) // (the head bone follows it, d04d50f2)
    expect(P(b).breathRate).toBeCloseTo(BREATH.lie.rate, 2)
    b.dispose()
  }, 60000)

  it.each(KINDS.filter((k) => !CURL[k]))('%s Sleep: on its side, head down along the spine, cheek on the ground, roll with the body, eyes shut, slower deeper breathing', async (k) => {
    const { b, nose } = await make(k)
    void b.animal.play('sleep')
    step(b, 150)
    step(b, 90, (i) => {
      if (i % 10) return
      const h = headPose(b, nose)
      expect(h.bodyRoll, 'body').toBeGreaterThan(70)
      expect(h.rollVsBody, 'head roll vs body').toBeLessThan(15)
      expect(Math.abs(h.turn), 'snout off the spine line (up / down)').toBeLessThan(10)
      expect(Math.abs(h.nod), 'snout off the spine line (along the ground)').toBeLessThan(k === 'wolf' ? 30 : 20)
      expect(h.low, 'cheek').toBeGreaterThan(0); expect(h.low, 'cheek').toBeLessThan(0.015)
      expect(P(b).eyelid).toBeGreaterThan(0.8)
    })
    expect(P(b).breathRate).toBeLessThanOrEqual(0.6 * BREATH.lie.rate)
    expect(P(b).breathAmp).toBeGreaterThanOrEqual(1.5 * BREATH.lie.amp)
    expect(SLEEP_HEAD[k].turn).toBeLessThanOrEqual(10)
    b.dispose()
  }, 60000)

  // owner 2026-12-19: "the wolf looks dead when lying": from the game camera its flat side-lying sleep showed the whole
  // pale belly, legs splayed. It sleeps curled on its flank: grey back up, legs folded, tail round, head on the forepaws.
  it.each(KINDS.filter((k) => CURL[k]))('%s Sleep: curled on its flank (back up, belly down, legs folded under), in a ring, nose round to the hind end, tail tip by the nose, eyes shut, slower deeper breathing, ears twitch', async (k) => {
    const { b, nose } = await make(k)
    void b.animal.play('lie')
    step(b, 150)
    const lie = { belly: bellyDown(b), ...paws(b) }
    void b.animal.play('sleep')
    step(b, 150)
    const pel = at(b, 'pelvis'), f = at(b, 'chest').sub(pel).setY(0).normalize(), lat = new THREE.Vector3(-f.z, 0, f.x)
    step(b, 90, (i) => {
      if (i % 10) return
      const h = headPose(b, nose)
      expect(h.bodyRoll, 'body').toBeGreaterThan(12); expect(h.bodyRoll, 'body').toBeLessThan(30)
      expect(bellyDown(b), 'belly faces down').toBeGreaterThan(0.85)
      const p = paws(b)
      expect(p.high, 'paws on the ground, folded').toBeLessThan(lie.high + 0.05)
      expect(p.out, 'paws under the body, not splayed').toBeLessThan(0.35)
      expect(h.low, 'chin on the forepaws').toBeGreaterThan(0); expect(h.low, 'chin on the forepaws').toBeLessThan(0.06)
      expect(P(b).eyelid).toBeGreaterThan(0.8)
    })
    // the curl: the tail's tip round the hind feet on the inside (the forepaws' side), the head turned that way
    const side = (n: string) => at(b, n).sub(pel).dot(lat)
    const inside = Math.sign(side('fpawL') + side('fpawR'))
    expect(side('tail7') * inside).toBeGreaterThan(0.2)
    expect(side('head') * inside).toBeGreaterThan(0.05)
    // a ring (art-director d04d50f2: a mild curl read as a long S): the nose round by the hind end, the brush's tip by the nose
    const n = new THREE.Vector3(); let c = 0
    for (const x of headSkin(b)) if (nose.has(x.i)) { n.add(x.p); c++ }
    n.divideScalar(c)
    expect(n.clone().sub(pel).dot(f), 'nose back toward the hind end').toBeLessThan(0.4)
    expect(n.distanceTo(at(b, 'tail7')), 'tail tip by the nose').toBeLessThan(0.25)
    expect(P(b).breathRate).toBeLessThanOrEqual(0.6 * BREATH.lie.rate)
    expect(P(b).breathAmp).toBeGreaterThanOrEqual(1.5 * BREATH.lie.amp)
    expect(P(b).earTwitch, 'the ears twitch now and then').toBeGreaterThan(0.2)
    expect(lie.belly, 'Lie: belly down').toBeGreaterThan(0.95)
    b.dispose()
  }, 60000)

  it.each(KINDS)('%s Lie -> Sleep: the roll from belly down takes 1.0-1.5 s to see (curled: rolls on in time), eyes close as the cheek nears the ground', async (k) => {
    const { b, nose } = await make(k)
    void b.animal.play('lie')
    step(b, 120)
    const from = headPose(b, nose).bodyRoll, C = CURL[k]
    // (flat on the side: past 75 deg, half way at 40; curled: 90 % of the way from the hip to its roll, half way between)
    const full = C ? from + 0.9 * (C.roll / RAD - from) : 75, half = C ? (from + full) / 2 : 40
    const begin = C ? from + 0.1 * (C.roll / RAD - from) : 8
    void b.animal.play('sleep')
    let side = 0, start = 0, lidHalf = -1
    step(b, 90, (i) => {
      const h = headPose(b, nose)
      if (!start && h.bodyRoll > begin) start = (i + 1) * DT
      if (lidHalf < 0 && h.bodyRoll > half) lidHalf = P(b).eyelid
      if (!side && h.bodyRoll > full) side = (i + 1) * DT
    })
    // the roll you see (art-director round 1, 2026-12-19: ~0.8 s was too quick; 1.0-1.5 s; the wolf's curl rolls 17 deg)
    if (!C) { expect(side - start).toBeGreaterThanOrEqual(1.0); expect(side - start).toBeLessThanOrEqual(1.5) }
    else expect(side - start).toBeGreaterThan(0.5)
    expect(side).toBeLessThanOrEqual(SLEEP_ROLL_S[k] + 0.05)
    expect(lidHalf).toBeLessThan(0.3) // still open halfway over
    b.dispose()
  }, 60000)

  // art-director round 1 (2026-12-19): Sleep's breath showed about 1/6 of Lie's from the game camera. The top of the
  // ribcage (what the overhead camera sees rise and fall) over 12 s: asleep slower and at least 1.5x as deep, and seen
  it.each(KINDS)('%s breathing you can see: the ribcage rises and falls, asleep slower and deeper than lying', async (k) => {
    const rib = async (how: 'lie' | 'sleep') => {
      const { b } = await make(k)
      void b.animal.play(how)
      step(b, 150)
      const sk = skOf(b), g = (b.animal.object.getObjectByName('base') as THREE.Mesh).geometry
      const Pp = g.attributes.position, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight
      const ids = new Set(['chest', 'spine3'].map((n) => sk.bones.indexOf(sk.byName[n])))
      const vs: number[] = []
      for (let i = 0; i < Pp.count; i++) for (let q = 0; q < 4; q++) if (ids.has(SI.getComponent(i, q)) && SW.getComponent(i, q) > 0.9) vs.push(i)
      const v = new THREE.Vector3(), t = new THREE.Vector3(), ys: number[] = []
      step(b, 360, () => {
        const mats = sk.bones.map((x, i) => new THREE.Matrix4().multiplyMatrices(x.matrixWorld, sk.inverses[i]))
        let top = -Infinity
        for (const i of vs) {
          v.fromBufferAttribute(Pp, i); const p = new THREE.Vector3()
          for (let q = 0; q < 4; q++) { const w = SW.getComponent(i, q); if (w) p.addScaledVector(t.copy(v).applyMatrix4(mats[SI.getComponent(i, q)]), w) }
          top = Math.max(top, p.y)
        }
        ys.push(top)
      })
      // breaths: upward crossings of the mean
      const mean = ys.reduce((a, c) => a + c, 0) / ys.length
      let n = 0
      for (let i = 1; i < ys.length; i++) if (ys[i - 1] < mean && ys[i] >= mean) n++
      b.dispose()
      return { range: Math.max(...ys) - Math.min(...ys), breaths: n }
    }
    const lie = await rib('lie'), sleep = await rib('sleep')
    expect(lie.range).toBeGreaterThan(0.005)
    expect(sleep.range).toBeGreaterThan(Math.max(0.015, 1.5 * lie.range))
    expect(sleep.breaths).toBeLessThan(lie.breaths)
    expect(BREATH_SWELL.sleep.period).toBeGreaterThan(BREATH_SWELL.lie.period)
  }, 60000)

  // cto B1: the split costs nothing that matters per frame. The ceiling is relative, not milliseconds: the deploy's
  // test box (the home Pi runner, several service builds at once) ran 20x the Mac's figure and failed a fixed 1.5 ms
  // ceiling (deploy of 0a6671d1: 1.92 ms). So the same 30 beasts' cost lying (half Lie, half Sleep) is held against
  // 30 standing ones (8x: today ~3-4x) on the same box, rounds interleaved, each side's best of 5 (cto I2b: load only ever slows a round).
  it('B1: 30 lying beasts x 300 frames (half Lie, half Sleep) cost at most 8x as many standing ones (best of 5 rounds)', async () => {
    const make = async (clip: (i: number) => string) => {
      const bs: Beast[] = []
      for (let i = 0; i < 30; i++) {
        const k = KINDS[i % 3]
        const b = await Beast.create(k, { baked: bake(k), position: new THREE.Vector3(i, 0, 0), heading: 0.3 * i, ground: () => 0 })
        step(b, 5)
        void b.animal.play(clip(i))
        bs.push(b)
      }
      for (const b of bs) step(b, 60)
      return bs
    }
    const lying = await make((i) => (i % 2 ? 'sleep' : 'lie')), standing = await make(() => 'stand')
    const round = (bs: Beast[]) => {
      const t0 = performance.now()
      for (let f = 0; f < 60; f++) for (const b of bs) step(b, 1)
      return (performance.now() - t0) / (60 * bs.length)
    }
    let lie = Infinity, stand = Infinity
    round(lying); round(standing) // warm both paths before timing
    for (let r = 0; r < 5; r++) { // alternate which side goes first, so neither always pays for the other's garbage
      if (r % 2) { stand = Math.min(stand, round(standing)); lie = Math.min(lie, round(lying)) }
      else { lie = Math.min(lie, round(lying)); stand = Math.min(stand, round(standing)) }
    }
    console.log(`B1 after: ${lie.toFixed(4)} ms per lying beast per frame, ${stand.toFixed(4)} standing (library + layer, best of 5)`)
    expect(lie).toBeLessThan(8 * stand) // Lie/Sleep's layer on top of the library: ~3-4x a standing beast today
    for (const b of [...lying, ...standing]) b.dispose()
  }, 120000)
})
