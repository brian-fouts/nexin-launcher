// Lie vs Sleep for the bear, boar and wolf (owner 2026-12-19: "boar laying down tilts its head in a weird direction. lie
// and sleep look identical"; art brief docs/art/of-fire-and-fang.md "## 10. Lie vs Sleep, boar's lying head"; cto B1).
// Lie = belly down, head up and upright, eyes open, looking round; Sleep = on its side, head down along the spine,
// cheek on the ground, eyes shut, slower deeper breathing. Measured on the real bakes.
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
// @ts-ignore: a Node builtin (vitest runs in Node)
import { readFileSync } from 'node:fs'
import { Beast, type BeastKind } from './fangBeasts'
import { BREATH, LOOK, SLEEP_HEAD, SLEEP_ROLL_S, lookAround, lyingPath } from './fangBeastClips'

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

/** Chin height bands (m) while lying awake, per kind (brief 10). */
const CHIN: Record<BeastKind, [number, number]> = { boar: [0.10, 0.20], wolf: [0.15, 0.25], bear: [0.15, 0.30] }

describe('Lie vs Sleep: two rests told apart at a glance (owner 2026-12-19; brief 10)', () => {
  it('the lying path: Lie stops belly down, Sleep rolls on onto the side', () => {
    expect(lyingPath(0, 0)).toBe(0)
    expect(lyingPath(1, 0)).toBeCloseTo(0.5)
    expect(lyingPath(1, 1)).toBe(1)
    expect(lyingPath(0.5, 1)).toBeCloseTo(0.5)
    // the look-around stays within about +-20 deg and never sits still
    let lo = 0, hi = 0
    for (let t = 0; t < 30; t += 0.1) { const y = lookAround(t); lo = Math.min(lo, y); hi = Math.max(hi, y) }
    expect(hi / RAD).toBeLessThan(22); expect(lo / RAD).toBeGreaterThan(-22); expect((hi - lo) / RAD).toBeGreaterThan(25)
    expect(LOOK.periods[0] / LOOK.periods[1] % 1).not.toBe(0) // two periods that do not line up: no fixed rhythm
  })

  it.each(KINDS)('%s Lie: belly down, head up and upright, chin in its band, snout level to 15 deg down, eyes open, looks around, breathes', async (k) => {
    const { b, nose } = await make(k)
    void b.animal.play('lie')
    step(b, 120)
    let lo = Infinity, hi = -Infinity
    step(b, 240, (i) => {
      if (i % 6) return
      const h = headPose(b, nose)
      expect(h.bodyRoll, 'body').toBeLessThan(10)
      expect(h.headRollWorld, 'head roll').toBeLessThan(10)
      expect(h.pitch, 'snout').toBeLessThan(3); expect(h.pitch, 'snout').toBeGreaterThan(-15)
      expect(h.low, 'chin').toBeGreaterThan(CHIN[k][0]); expect(h.low, 'chin').toBeLessThan(CHIN[k][1])
      expect(P(b).eyelid).toBeLessThan(0.2)
      lo = Math.min(lo, h.heading); hi = Math.max(hi, h.heading)
    })
    expect(hi - lo, 'look-around').toBeGreaterThan(20)
    expect(P(b).breathRate).toBeCloseTo(BREATH.lie.rate, 2)
    b.dispose()
  }, 60000)

  it.each(KINDS)('%s Sleep: on its side, head down along the spine, cheek on the ground, roll with the body, eyes shut, slower deeper breathing', async (k) => {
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

  it.each(KINDS)('%s Lie -> Sleep: rolls from belly down over 1.0-1.5 s, eyes close as the cheek nears the ground', async (k) => {
    const { b, nose } = await make(k)
    void b.animal.play('lie')
    step(b, 120)
    void b.animal.play('sleep')
    let side = 0, lidHalf = -1
    step(b, 90, (i) => {
      const h = headPose(b, nose)
      if (lidHalf < 0 && h.bodyRoll > 40) lidHalf = P(b).eyelid
      if (!side && h.bodyRoll > 75) side = (i + 1) * DT
    })
    expect(side).toBeGreaterThan(0.7 * SLEEP_ROLL_S[k]); expect(side).toBeLessThanOrEqual(SLEEP_ROLL_S[k] + 0.05)
    expect(SLEEP_ROLL_S[k]).toBeGreaterThanOrEqual(1.0); expect(SLEEP_ROLL_S[k]).toBeLessThanOrEqual(1.5)
    expect(lidHalf).toBeLessThan(0.3) // still open halfway over
    b.dispose()
  }, 60000)

  // cto B1: the split costs nothing that matters per frame. Before (origin/main 66ac7db7's lieOnSide, the same 30 x 300
  // run on the Mac): see the commit note; here the after-number against the 0.1 ms/beast/frame ceiling of the layer, with
  // the library's own update in the total (so the ceiling below is the total's, generous for a shared CI box).
  it('B1: 30 lying beasts x 300 frames (half Lie, half Sleep) stay cheap per beast per frame', async () => {
    const bs: Beast[] = []
    for (let i = 0; i < 30; i++) {
      const k = KINDS[i % 3]
      const b = await Beast.create(k, { baked: bake(k), position: new THREE.Vector3(i, 0, 0), heading: 0.3 * i, ground: () => 0 })
      step(b, 5)
      void b.animal.play(i % 2 ? 'sleep' : 'lie')
      bs.push(b)
    }
    for (const b of bs) step(b, 60)
    const t0 = performance.now()
    for (let f = 0; f < 300; f++) for (const b of bs) step(b, 1)
    const per = (performance.now() - t0) / (300 * 30)
    console.log(`B1 after: ${per.toFixed(4)} ms per beast per frame (library + layer)`)
    expect(per).toBeLessThan(1.5)
    for (const b of bs) b.dispose()
  }, 120000)
})
