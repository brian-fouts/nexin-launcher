import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
// @ts-ignore: a Node builtin (vitest runs in Node)
import { readFileSync } from 'node:fs'
import { Beast, DIE_S, type BeastKind } from './fangBeasts'
import { ATTACKS, ATTACK_S, CURL, JAW_SHUT, LIE_HIP, LIP_MAT, MARK_DECL, MARK_NOSE_Z, MOUTH_MATS, PAW_SWING, VIA, WRIST, installWrists, patchMouth, trackAt, wristCurves } from './fangBeastClips'
import { BEAR_SWAY_DEG, BEAR_SWAY_S, HELD_S, installRear } from './menagerieRear'

const bake = (k: BeastKind) => { const b = readFileSync(new URL(`../../public/models/fang/fang-${k}.animal`, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }
const KINDS: BeastKind[] = ['bear', 'boar', 'wolf']

type Sk = { bones: THREE.Bone[]; inverses: THREE.Matrix4[]; byName: Record<string, THREE.Bone> }
const skOf = (b: Beast) => (b.animal as unknown as { motion: { sk: Sk } }).motion.sk

/** The skinned body on the CPU (linear blend of the bones the GPU gets), each vertex tagged with its main bone. */
function skinned(b: Beast) {
  const sk = skOf(b), g = (b.animal.object.getObjectByName('base') as THREE.Mesh).geometry
  const P = g.attributes.position, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight
  const mats = sk.bones.map((x, i) => new THREE.Matrix4().multiplyMatrices(x.matrixWorld, sk.inverses[i]))
  const out: { p: THREE.Vector3; bone: string }[] = []
  const v = new THREE.Vector3(), t = new THREE.Vector3()
  for (let i = 0; i < P.count; i++) {
    v.fromBufferAttribute(P, i)
    const p = new THREE.Vector3()
    let best = 0, bi = 0
    for (let k = 0; k < 4; k++) {
      const w = SW.getComponent(i, k)
      if (!w) continue
      if (w > best) { best = w; bi = SI.getComponent(i, k) }
      p.addScaledVector(t.copy(v).applyMatrix4(mats[SI.getComponent(i, k)]), w)
    }
    out.push({ p, bone: sk.bones[bi].name })
  }
  return out
}

const at = (b: Beast, n: string) => skOf(b).byName[n].getWorldPosition(new THREE.Vector3())
const minY = (vs: { p: THREE.Vector3 }[]) => Math.min(...vs.map((v) => v.p.y))
const LEG = /^(humerus|radius|metacarpus|fpaw|femur|tibia|metatarsus|hpaw)/

/** The carcass: the die clip played to its end on flat ground at height `g`. */
async function carcass(k: BeastKind, g = 0) {
  const b = await Beast.create(k, { baked: bake(k), position: new THREE.Vector3(2, g, -1), heading: 0.7, ground: () => g })
  for (let i = 0; i < 20; i++) b.animal.update(1 / 30)
  b.die()
  for (let i = 0; i < DIE_S * 30 + 30; i++) b.animal.update(1 / 30)
  return b
}

describe('Of Fire and Fang die clip and carcass pose (art 8.2, 8.4; owner 2026-12-18 "floating in a wall sit")', () => {
  it.each(KINDS)('%s: the carcass lies on the ground, torso and head resting on it, nothing under it', async (k) => {
    const b = await carcass(k, 0.5)
    const vs = skinned(b)
    const torso = vs.filter((v) => /^(pelvis|spine|chest)/.test(v.bone)), head = vs.filter((v) => /^(head|jaw|neck)/.test(v.bone))
    expect(minY(vs) - 0.5).toBeGreaterThan(-0.03) // no ground clipping
    expect(minY(torso) - 0.5).toBeLessThan(0.04) // the flank rests on the ground
    expect(minY(head) - 0.5).toBeLessThan(0.05) // so does the head
    b.dispose()
  }, 30000)

  it.each(KINDS)('%s: the spine lies roughly level, the body on its side (side axis vertical)', async (k) => {
    const b = await carcass(k)
    const f = at(b, 'chest').sub(at(b, 'pelvis')).normalize()
    expect(Math.asin(Math.abs(f.y)) * 180 / Math.PI).toBeLessThan(12)
    const lat = new THREE.Vector3(), y = new THREE.Vector3(), z = new THREE.Vector3()
    skOf(b).byName.spine2.matrixWorld.extractBasis(lat, y, z)
    expect(Math.abs(lat.normalize().y)).toBeGreaterThan(0.85)
    b.dispose()
  }, 30000)

  it.each(KINDS)('%s: the legs are slack and lie down: every paw rests near the ground, none held up in the air, each leg bent', async (k) => {
    const b = await carcass(k)
    const legs = skinned(b).filter((v) => LEG.test(v.bone))
    expect(minY(legs)).toBeGreaterThan(-0.03)
    // each leg rests on the ground (its lowest point within 5 cm of it)
    for (const s of ['L', 'R']) for (const re of [/^(radius|metacarpus|fpaw)/, /^(tibia|metatarsus|hpaw)/]) {
      expect(minY(legs.filter((v) => re.test(v.bone) && v.bone.endsWith(s)))).toBeLessThan(0.05)
    }
    // the leg mesh's top stays low: the upper legs drape down, not held out level with the top of the body
    const top = Math.max(...skinned(b).filter((v) => /^(spine|chest)/.test(v.bone)).map((v) => v.p.y))
    for (const s of ['L', 'R']) {
      for (const [a, m, c] of [['humerus', 'radius', 'metacarpus'], ['femur', 'tibia', 'metatarsus']]) {
        const A = at(b, a + s), M = at(b, m + s), C = at(b, c + s)
        const bend = A.clone().sub(M).angleTo(C.clone().sub(M)) * 180 / Math.PI
        expect(bend).toBeGreaterThan(120) // relaxed, not folded
        expect(bend).toBeLessThan(174) // and not locked straight
      }
      expect(at(b, 'radius' + s).y).toBeLessThan(top * 0.85)
    }
    b.dispose()
  }, 30000)

  it.each(KINDS)('%s: the end pose holds still (no drift frame to frame) and goes back to standing', async (k) => {
    const b = await carcass(k)
    const p0 = skinned(b).map((v) => v.p)
    for (let i = 0; i < 30; i++) b.animal.update(1 / 30)
    const p1 = skinned(b).map((v) => v.p)
    expect(Math.max(...p0.map((p, i) => p.distanceTo(p1[i])))).toBeLessThan(0.01)
    void b.animal.play('stand')
    for (let i = 0; i < 150; i++) b.animal.update(1 / 30)
    expect(at(b, 'chest').y).toBeGreaterThan(0.4)
    b.dispose()
  }, 30000)
})

/** The snout's direction: the head's bone turned from its bind pose (the model's level, forward-facing head). */
function snout(b: Beast) {
  const sk = skOf(b), i = sk.bones.indexOf(sk.byName.head)
  const m = new THREE.Matrix4().multiplyMatrices(sk.bones[i].matrixWorld, sk.inverses[i])
  return new THREE.Vector3(0, 0, 1).transformDirection(m)
}
const mouth = (b: Beast) => b.animal.object.getObjectByName('mouth')!.getWorldPosition(new THREE.Vector3())

type Frame = { t: number; loop: number; elev: number; yaw: number; mouth: THREE.Vector3; head: THREE.Vector3; chest: THREE.Vector3; paws: THREE.Vector3[]; pos: THREE.Vector3 }

/** Attacks looped as the game view does (a new attack whenever the last one ends), heading 0 (facing +z), 60 fps. */
async function attackLoops(k: BeastKind, loops = 4) {
  const b = await Beast.create(k, { baked: bake(k), heading: 0 })
  const a = b.animal
  for (let i = 0; i < 30; i++) a.update(1 / 60)
  const fr: Frame[] = []
  let loop = -1, t0 = 0, now = 0
  const starts: number[] = []
  while (loop < loops) {
    if (!a.state.action) { if (++loop >= loops) break; void a.play('attack'); starts.push(now); t0 = now }
    a.update(1 / 60); now += 1 / 60
    const s = snout(b)
    fr.push({
      t: now - t0, loop,
      elev: (Math.asin(s.y) * 180) / Math.PI, yaw: (Math.atan2(s.x, s.z) * 180) / Math.PI,
      mouth: mouth(b), head: at(b, 'head'), chest: at(b, 'chest'), pos: new THREE.Vector3(a.state.position.x, 0, a.state.position.z),
      paws: ['fpawL', 'fpawR', 'hpawL', 'hpawR'].map((n) => at(b, n)),
    })
  }
  b.dispose()
  return { fr, starts, rest: fr[0] }
}
const near = (fr: Frame[], loop: number, t: number) => fr.filter((f) => f.loop === loop).reduce((p, f) => (Math.abs(f.t - t) < Math.abs(p.t - t) ? f : p))
const span = (xs: number[]) => Math.max(...xs) - Math.min(...xs)

/** Each torso bone's lowest rendered (skinned) point above the ground, and the lowest point of the whole body. */
function torsoGaps(b: Beast, g: number) {
  const vs = skinned(b), out: Record<string, number> = {}
  for (const n of ['pelvis', 'spine1', 'spine2', 'spine3', 'chest']) out[n] = minY(vs.filter((v) => v.bone === n)) - g
  return { out, min: minY(vs) - g }
}

/** Lie's most gap (m) under the chest, the belly (its lowest) and the hips. */
const LIE_GAP: Partial<Record<BeastKind, { chest: number; belly: number; hips: number }>> = {
  boar: { chest: 0.02, belly: 0.02, hips: 0.02 },
  bear: { chest: 0.025, belly: 0.025, hips: 0.025 },
}

describe('lying down: the whole torso rests on the ground (owner 2026-12-18: "the torso needs to be on the ground")', () => {
  const lying = async (k: BeastKind, how: 'die' | 'lie' | 'sleep', g: number) => {
    if (how === 'die') return carcass(k, g)
    const b = await Beast.create(k, { baked: bake(k), position: new THREE.Vector3(2, g, -1), heading: 0.7, ground: () => g })
    for (let i = 0; i < 20; i++) b.animal.update(1 / 30)
    void b.animal.play(how)
    for (let i = 0; i < 120; i++) b.animal.update(1 / 30)
    return b
  }
  for (const how of ['die', 'lie', 'sleep'] as const) it.each(KINDS)(`%s ${how}: ${how === 'lie' ? 'belly down: chest, belly and hips on the ground (boar 2 cm; the wolf on one hip)' : 'chest, belly and hips within 2.5 cm of the ground'}, nothing sinks over 3 cm`, async (k) => {
    const b = await lying(k, how, 0.4)
    if (how === 'sleep') for (let i = 0; i < 60; i++) b.animal.update(1 / 30) // (sinks belly down, then rolls)
    ;(b.animal as unknown as { render: { update(): void } }).render.update()
    const { out, min } = torsoGaps(b, 0.4)
    // Lie: belly down with chest, belly and hips on the ground (art-director round 1, 2026-12-19: boar within 2 cm; the bear
    // not crouched on folded legs). Hips: the rump or the thighs under it
    const lim = LIE_GAP[k]
    if (how === 'lie' && lim) {
      const vs = skinned(b), hips = Math.min(out.pelvis, out.spine1, minY(vs.filter((v) => v.bone.startsWith('femur'))) - 0.4)
      const belly = Math.min(out.spine2, out.spine3)
      expect(out.chest, 'chest').toBeLessThan(lim.chest); expect(belly, 'belly').toBeLessThan(lim.belly); expect(hips, 'hips').toBeLessThan(lim.hips)
    }
    // the wolf's Lie (sphinx on one hip) and its curled Sleep rest on the folded legs (owner 2026-12-19)
    else if (how === 'lie' || (how === 'sleep' && CURL[k])) { expect(Math.min(...Object.values(out))).toBeLessThan(0.045); for (const [n, gap] of Object.entries(out)) expect(gap, n).toBeLessThan(0.14) }
    else for (const [n, gap] of Object.entries(out)) expect(gap, n).toBeLessThan(0.025)
    expect(min).toBeGreaterThan(-0.03)
    if (how !== 'die') {
      expect(b.animal.state.posture).toBe(how)
      // and it gets up again
      void b.animal.play('stand'); for (let i = 0; i < 90; i++) b.animal.update(1 / 30)
      expect(at(b, 'chest').y - 0.4).toBeGreaterThan(0.4)
    }
    b.dispose()
  }, 30000)
})

/** The snout's direction: from the head bone to the head skin furthest forward at rest (`nose`: those vertices). */
function noseOf(b: Beast) {
  const f = new THREE.Vector3(Math.sin(0.7), 0, Math.cos(0.7))
  const hv = skinned(b).map((v, i) => ({ i, v })).filter((x) => x.v.bone === 'head').sort((a, c) => c.v.p.dot(f) - a.v.p.dot(f))
  return hv.slice(0, Math.max(5, hv.length / 30 | 0)).map((x) => x.i)
}
function snoutAngles(b: Beast, nose: number[]) {
  const vs = skinned(b), n = new THREE.Vector3()
  for (const i of nose) n.add(vs[i].p)
  const d = n.divideScalar(nose.length).sub(at(b, 'head')).normalize(), sp = at(b, 'chest').sub(at(b, 'pelvis'))
  const flat = (v: THREE.Vector3) => new THREE.Vector3(v.x, 0, v.z).normalize()
  return { pitch: Math.asin(d.y) / RAD, yaw: Math.acos(Math.min(1, flat(d).dot(flat(sp)))) / RAD }
}
const RAD = Math.PI / 180
const sideAxisY = (b: Beast) => { const lat = new THREE.Vector3(); skOf(b).byName.spine2.matrixWorld.extractBasis(lat, new THREE.Vector3(), new THREE.Vector3()); return Math.abs(lat.normalize().y) }

describe('lying alive (round 4 ruling: sleeping heads, open mouths, popping up)', () => {
  const lieDown = async (k: BeastKind, how: 'lie' | 'sleep') => {
    const b = await Beast.create(k, { baked: bake(k), position: new THREE.Vector3(2, 0, -1), heading: 0.7, ground: () => 0 })
    for (let i = 0; i < 20; i++) b.animal.update(1 / 30)
    const nose = noseOf(b), stand = at(b, 'chest').y
    void b.animal.play(how)
    let down = 0
    for (let i = 0; i < 180; i++) { b.animal.update(1 / 30); if (!down && sideAxisY(b) > 0.9) down = (i + 1) / 30 }
    return { b, nose, stand, down }
  }
  for (const how of ['lie', 'sleep'] as const) it.each(KINDS)(`%s ${how}: the head lies along the body, snout at most 10 deg up, at most 45 deg from the spine (curled in a ring: the snout round toward the hind feet)`, async (k) => {
    const { b, nose } = await lieDown(k, how)
    for (let i = 0; i < 90; i++) { // the whole loop
      b.animal.update(1 / 30)
      if (i % 15) continue
      const a = snoutAngles(b, nose)
      expect(a.pitch).toBeLessThan(10)
      if (how === 'sleep' && CURL[k]) expect(a.yaw).toBeGreaterThan(100) // (art-director d04d50f2: a ring, not an S)
      else expect(a.yaw).toBeLessThan(45)
    }
    b.dispose()
  }, 30000)

  it.each(KINDS)('%s lie: the mouth is shut like the carcass (jaw at rest on the head, the wolf\'s gums shaded)', async (k) => {
    const { b } = await lieDown(k, 'lie')
    const sk = skOf(b), hi = sk.bones.indexOf(sk.byName.head)
    const rest = sk.inverses[hi].clone().multiply(sk.inverses[sk.bones.indexOf(sk.byName.jaw)].clone().invert()).multiply(new THREE.Matrix4().makeRotationX(JAW_SHUT[k]))
    ;(b.animal as unknown as { render: { update(): void } }).render.update()
    const got = sk.byName.head.matrixWorld.clone().invert().multiply(sk.byName.jaw.matrixWorld)
    for (let i = 0; i < 16; i++) expect(Math.abs(got.elements[i] - rest.elements[i])).toBeLessThan(1e-3)
    const u = ((b.animal.object.getObjectByName('base') as THREE.Mesh).material as THREE.ShaderMaterial).uniforms
    expect(u.uFangMouth.value).toBe(k === 'boar' ? 0 : 2) // 2: shaded in the kind's lying mouth colour (not the boar: tusks)
    ;(b.animal as unknown as { move(o: object): void }).move({ speed: 1.3, heading: 0.7, gait: 'walk' })
    for (let i = 0; i < 90; i++) b.animal.update(1 / 30)
    expect(u.uFangMouth.value).toBe(0) // up again: the real mouth
    b.dispose()
  }, 30000)

  it.each(KINDS)('%s: lies down and gets up at its weight (bear >= 1.0 s down, >= 1.2 s up; others >= 0.8 s up), rolling upright before it pushes up', async (k) => {
    const { b, stand, down } = await lieDown(k, 'sleep') // (on its side: Lie stays belly down)
    if (k === 'bear') expect(down).toBeGreaterThanOrEqual(1.0)
    ;(b.animal as unknown as { move(o: object): void }).move({ speed: 1.3, heading: 0.7, gait: 'walk' })
    let up = 0, rolled = 0
    for (let i = 0; i < 120 && !up; i++) {
      b.animal.update(1 / 30)
      const h = at(b, 'chest').y / stand
      if (!rolled && sideAxisY(b) < 0.3) { rolled = (i + 1) / 30; expect(h).toBeLessThan(0.8) } // belly down, not yet up
      if (h > 0.9) up = (i + 1) / 30
    }
    expect(rolled).toBeGreaterThan(0)
    expect(up).toBeGreaterThanOrEqual(k === 'bear' ? 1.2 : 0.8)
    expect(up - rolled).toBeGreaterThanOrEqual(0.3) // the push up takes its time after the roll
    b.dispose()
  }, 30000)
})

const headRollDeg = (b: Beast) => { const x = new THREE.Vector3(); skOf(b).byName.head.matrixWorld.extractBasis(x, new THREE.Vector3(), new THREE.Vector3()); return Math.asin(Math.min(1, Math.abs(x.normalize().y))) / RAD }
const bodyRollDeg = (b: Beast) => Math.asin(Math.min(1, sideAxisY(b))) / RAD
const walkOn = (b: Beast) => (b.animal as unknown as { move(o: object): void }).move({ speed: 1.3, heading: 0.7, gait: 'walk' })

describe('lying transitions in the game\'s order (round 5 ruling: Lie then Sleep turned the face up)', () => {
  type Step = 'lie' | 'sleep' | 'walk'
  /** Plays the steps (each settled: 4 s lying, 2.4 s walking), calling `each` every frame with the step. */
  async function run(k: BeastKind, steps: Step[], each: (b: Beast, step: Step, t: number) => void = () => {}) {
    const b = await Beast.create(k, { baked: bake(k), position: new THREE.Vector3(2, 0, -1), heading: 0.7, ground: () => 0 })
    for (let i = 0; i < 20; i++) b.animal.update(1 / 30)
    const nose = noseOf(b)
    const r = (b.animal as unknown as { render: { update(): void } }).render
    for (const s of steps) {
      if (s === 'walk') walkOn(b); else void b.animal.play(s)
      for (let i = 0; i < (s === 'walk' ? 72 : 120); i++) { b.animal.update(1 / 30); r.update(); each(b, s, (i + 1) / 30) }
    }
    return { b, nose }
  }
  const settled = (b: Beast, nose: number[]) => ({ ...snoutAngles(b, nose), roll: headRollDeg(b) })
  it.each(KINDS)('%s: Lie then Sleep settles exactly as Sleep from standing (snout, head roll), jaw shut; Lie is another rest (owner 2026-12-19: "lie and sleep look identical")', async (k) => {
    const lie = await run(k, ['lie']), a = settled(lie.b, lie.nose)
    const ls = await run(k, ['lie', 'sleep']), b = settled(ls.b, ls.nose)
    const st = await run(k, ['sleep']), c = settled(st.b, st.nose)
    expect(Math.abs(b.pitch - c.pitch)).toBeLessThan(3)
    expect(Math.abs(b.yaw - c.yaw)).toBeLessThan(3)
    expect(Math.abs(b.roll - c.roll)).toBeLessThan(3)
    for (const x of [a, b, c]) expect(x.pitch).toBeLessThan(10)
    // Lie: belly down, head upright; Sleep: on its side with the head
    expect(bodyRollDeg(lie.b)).toBeLessThan(LIE_HIP[k] ? 15 : 10); expect(a.roll).toBeLessThan(10)
    // (curled on its flank, the wolf: rolled a little past Lie's hip, the head resting on its chin, not on its cheek)
    if (CURL[k]) { expect(bodyRollDeg(ls.b)).toBeGreaterThan(bodyRollDeg(lie.b) + 3); expect(b.roll).toBeLessThan(30) }
    else { expect(bodyRollDeg(ls.b)).toBeGreaterThan(70); expect(b.roll).toBeGreaterThan(65) }
    expect(at(lie.b, 'head').y - at(ls.b, 'head').y).toBeGreaterThan(0.08)
    const sk = skOf(ls.b), hi = sk.bones.indexOf(sk.byName.head)
    const rest = sk.inverses[hi].clone().multiply(sk.inverses[sk.bones.indexOf(sk.byName.jaw)].clone().invert()).multiply(new THREE.Matrix4().makeRotationX(JAW_SHUT[k]))
    const got = sk.byName.head.matrixWorld.clone().invert().multiply(sk.byName.jaw.matrixWorld)
    for (let i = 0; i < 16; i++) expect(Math.abs(got.elements[i] - rest.elements[i])).toBeLessThan(1e-3)
    for (const x of [lie, ls, st]) x.b.dispose()
  }, 60000)
  for (const steps of [['lie', 'walk'], ['lie', 'sleep', 'walk'], ['sleep', 'walk']] as Step[][]) it.each(KINDS)(`%s ${steps.join(' -> ')}: every frame the head rolls with the body (upright while belly down), the snout never cranes up`, async (k) => {
    let nose: number[] = [], worst = { roll: 0, pitch: -90 }
    const { b } = await run(k, steps, (bb, s, t) => {
      if (!nose.length) nose = noseOf(bb) // (first frame: still standing)
      if (s === 'sleep' && t > 1.5) return
      worst.roll = Math.max(worst.roll, headRollDeg(bb) - bodyRollDeg(bb))
      worst.pitch = Math.max(worst.pitch, snoutAngles(bb, nose).pitch)
    })
    expect(worst.roll).toBeLessThan(25) // the head never rolls more than 25 deg past the body (round 6: at most 21)
    expect(worst.pitch).toBeLessThan(10)
    b.dispose()
  }, 60000)
})

describe('dead mouth shut (ruling: the dead wolf showed teeth and red gums)', () => {
  it.each(KINDS)('%s: the carcass jaw is shut on the head and the face keeps its shape (no lips pulled off the gums)', async (k) => {
    const b = await carcass(k)
    const sk = skOf(b), hi = sk.bones.indexOf(sk.byName.head)
    const restOn = (n: string) => sk.inverses[hi].clone().multiply(sk.inverses[sk.bones.indexOf(sk.byName[n])].clone().invert())
    const onHead = (n: string) => sk.byName.head.matrixWorld.clone().invert().multiply(sk.byName[n].matrixWorld)
    const jaw = restOn('jaw').multiply(new THREE.Matrix4().makeRotationX(JAW_SHUT[k]))
    for (const [want, got] of [[jaw, onHead('jaw')], [restOn('neck2'), onHead('neck2')]]) for (let i = 0; i < 16; i++) expect(Math.abs(got.elements[i] - want.elements[i])).toBeLessThan(1e-3)
    // every head and jaw vertex sits where it does on the living head (the cheeks blend into the neck)
    const local = () => { const inv = sk.byName.head.matrixWorld.clone().invert(); return skinned(b).filter((v) => /^(head|jaw)$/.test(v.bone)).map((v) => v.p.clone().applyMatrix4(inv)) }
    const dead = local()
    b.animal.play('stand')
    for (let i = 0; i < 90; i++) b.animal.update(1 / 30)
    const alive = local()
    const moved = dead.filter((p, i) => p.distanceTo(alive[i]) > 0.02).length
    expect(moved / dead.length).toBeLessThan(k === 'wolf' ? 0.3 : 1) // the shut jaw itself moves on the wolf
    b.dispose()
  }, 30000)
})

/** A close-up of the head on the CPU: the skinned base mesh rasterised (orthographic, z-buffered) along `dir`, 0.5 m
 *  across, each pixel holding the library material id the GPU shades it with (`mouthShut`: uFangMouth's override). */
function headCloseup(b: Beast, dir: THREE.Vector3, mouthShut: boolean, px = 220, keep?: boolean[]) {
  const g = (b.animal.object.getObjectByName('base') as THREE.Mesh).geometry
  const vs = skinned(b), T = g.attributes.aTint, idx = g.index!
  const c = at(b, 'head').lerp(mouth(b), 0.5)
  const f = dir.clone().normalize(), u = Math.abs(f.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)
  const r = new THREE.Vector3().crossVectors(u, f).normalize(); u.crossVectors(f, r)
  const P = vs.map(({ p }) => { const d = p.clone().sub(c); return [(d.dot(r) / 0.5 + 0.5) * px, (d.dot(u) / 0.5 + 0.5) * px, -d.dot(f)] })
  const zb = new Float32Array(px * px).fill(Infinity), id = new Int8Array(px * px).fill(-1)
  for (let t = 0; t < idx.count; t += 3) {
    const [i0, i1, i2] = [idx.getX(t), idx.getX(t + 1), idx.getX(t + 2)]
    let m = Math.round(T.getW(i0))
    if (mouthShut && (MOUTH_MATS as readonly number[]).includes(m)) m = LIP_MAT
    if (keep && !keep[i0]) m = 0 // (other parts, e.g. a forepaw's claws beside the lying head, only hide what is behind them)
    const [a, bb, cc] = [P[i0], P[i1], P[i2]]
    const area = (bb[0] - a[0]) * (cc[1] - a[1]) - (bb[1] - a[1]) * (cc[0] - a[0])
    if (Math.abs(area) < 1e-9) continue
    for (let y = Math.max(0, Math.floor(Math.min(a[1], bb[1], cc[1]))); y <= Math.min(px - 1, Math.ceil(Math.max(a[1], bb[1], cc[1]))); y++)
      for (let x = Math.max(0, Math.floor(Math.min(a[0], bb[0], cc[0]))); x <= Math.min(px - 1, Math.ceil(Math.max(a[0], bb[0], cc[0]))); x++) {
        const w1 = ((x - a[0]) * (cc[1] - a[1]) - (y - a[1]) * (cc[0] - a[0])) / area, w2 = ((bb[0] - a[0]) * (y - a[1]) - (bb[1] - a[1]) * (x - a[0])) / area, w0 = 1 - w1 - w2
        if (w0 < 0 || w1 < 0 || w2 < 0) continue
        const z = w0 * a[2] + w1 * bb[2] + w2 * cc[2], k = y * px + x
        if (z < zb[k]) { zb[k] = z; id[k] = m }
      }
  }
  return id
}

describe('dead wolf mouth: no tooth or gum shows (round 2 ruling, lips drawn back)', () => {
  it('close-ups of the carcass head (front, both sides, top, under the chin) show no mouth, gum or tooth pixels', async () => {
    const b = await carcass('wolf')
    const sk = skOf(b), hm = sk.byName.head.matrixWorld
    const f = snout(b), side = new THREE.Vector3().setFromMatrixColumn(hm, 0).normalize()
    const down = new THREE.Vector3().crossVectors(f, side).normalize()
    const views = { front: f.clone().negate(), sideA: side, sideB: side.clone().negate(), top: new THREE.Vector3(0, -1, 0), chin: down }
    const bad = (shut: boolean) => Object.fromEntries(Object.entries(views).map(([n, d]) => [n, Array.from(headCloseup(b, d, shut)).filter((m) => (MOUTH_MATS as readonly number[]).includes(m)).length]))
    const open = bad(false), shut = bad(true)
    expect(Math.max(...Object.values(open))).toBeGreaterThan(3) // the close-up does see the mouth surfaces when not shaded shut
    expect(shut).toEqual(Object.fromEntries(Object.keys(views).map((n) => [n, 0])))
    const u = ((b.animal.object.getObjectByName('base') as THREE.Mesh).material as THREE.ShaderMaterial).uniforms
    expect(u.uFangMouth.value).toBe(1) // the GPU override is on for the carcass
    b.animal.play('stand'); for (let i = 0; i < 30; i++) b.animal.update(1 / 30)
    expect(u.uFangMouth.value).toBe(0) // alive again: the real mouth (bites show it)
    b.dispose()
  }, 30000)

  it('the shader override is wired: uFangMouth turns materials 3-5 into lip skin', () => {
    const src = 'float painted = 0.0;\nvoid main() {\n  if (painted > 0.5) mat = 2.0;\n  if (mat < 1.5) {\n    gF0 = vec3(0.05);\n  } else if (mat < 2.5) {\n  if (painted > 0.5) { alb = eyeAlb; }\n  }\n}'
    const out = patchMouth(src)
    expect(out).toContain('uniform float uFangMouth;')
    expect(out).toContain('if (uFangMouth > 0.5 && painted < 0.5 && mat > 1.5 && mat < 5.5 && (uFangHead.w <= 0.0 || length(vRest - uFangHead.xyz) < uFangHead.w)) { mat = 2.0; fangM = 1.0; }')
    expect(out).toMatch(/if \(fangM > 0\.5\) \{ alb = \(uFangMouth > 1\.5 \? uFangMouthC : vec3\(0\.090\)\) \* uFangGrade\.x;.*gWrap = uFangMouth > 1\.5 \? 1\.0 : 0\.0;/)
    // lying alive the nose and lip leather (1) on the head go dull: their wet glints along the lip line read as teeth
    expect(out).toContain('if (uFangMouth > 1.5 && painted < 0.5 && mat > 0.5 && mat < 1.5 && length(vRest - uFangHead.xyz) < uFangHead.w) fangM = -1.0;')
    expect(out).toContain('    if (fangM < -0.5) { gRough = 0.85; gF0 = vec3(0.02); gCoat = 0.0; }\n  } else if (mat < 2.5) {')
    expect(() => patchMouth('void main() {}')).toThrow()
  })
})

describe('lying bear mouth: lips over the teeth (round 6 ruling 78d073fa: the lips peeled open along the muzzle)', () => {
  it('settled Lie, and Lie then Sleep: close-ups of the head from both sides, the front, above and below show no tooth, gum or mouth-lining pixels; the claws keep their colour', async () => {
    for (const steps of [['lie'], ['lie', 'sleep']] as const) {
      const b = await Beast.create('bear', { baked: bake('bear'), position: new THREE.Vector3(2, 0, -1), heading: 0.7, ground: () => 0 })
      const r = (b.animal as unknown as { render: { update(): void } }).render
      for (let i = 0; i < 20; i++) { b.animal.update(1 / 30); r.update() }
      for (const s of steps) { void b.animal.play(s); for (let i = 0; i < 120; i++) { b.animal.update(1 / 30); r.update() } }
      const u = ((b.animal.object.getObjectByName('base') as THREE.Mesh).material as THREE.ShaderMaterial).uniforms
      expect(u.uFangMouth.value).toBe(2) // lying alive: the mouth shaded shut, in the bear's coat brown
      const sv = skinned(b), keep = sv.map((v) => /^(head|jaw)$/.test(v.bone))
      const side = new THREE.Vector3().setFromMatrixColumn(skOf(b).byName.head.matrixWorld, 0).normalize()
      const f = snout(b), down = new THREE.Vector3().crossVectors(f, side).normalize()
      const views = [side, side.clone().negate(), f.clone().negate(), down, down.clone().negate()]
      const count = (shut: boolean) => views.map((d) => Array.from(headCloseup(b, d, shut, 220, keep)).filter((m) => (MOUTH_MATS as readonly number[]).includes(m)).length)
      expect(Math.max(...count(false))).toBeGreaterThan(0) // unshaded, the close-ups do see the lip line's teeth (fewer with Lie's head turned 30 deg)
      expect(count(true)).toEqual([0, 0, 0, 0, 0])
      // the shading stays on the head: every claw (material 5 off the head) lies outside its sphere
      const g = (b.animal.object.getObjectByName('base') as THREE.Mesh).geometry, P = g.attributes.position, T = g.attributes.aTint
      const h = u.uFangHead.value as THREE.Vector4, c = new THREE.Vector3(h.x, h.y, h.z), v = new THREE.Vector3()
      let claws = 0
      for (let i = 0; i < P.count; i++) if (Math.round(T.getW(i)) === 5 && !keep[i]) { claws++; expect(v.fromBufferAttribute(P, i).distanceTo(c)).toBeGreaterThan(h.w) }
      expect(claws).toBeGreaterThan(0)
      b.dispose()
    }
  }, 60000)
})

describe('Of Fire and Fang attacks: one hit per 1.0 s game strike, in place (art-director die + attack ruling)', () => {
  it('every clip is 1.0 s and starts and ends on the stand pose (seamless loop)', () => {
    expect(ATTACK_S).toBe(1.0)
    for (const k of KINDS) for (const tr of Object.values(ATTACKS[k].tracks)) {
      expect(trackAt(tr, 0)).toBe(0)
      expect(trackAt(tr, ATTACK_S)).toBe(0)
    }
    expect(ATTACKS.bear.contact).toBeCloseTo(0.45, 2)
    expect(ATTACKS.boar.contact).toBeCloseTo(0.5, 2)
    expect(ATTACKS.wolf.contact).toBeCloseTo(0.5, 2)
  })

  it.each(KINDS)('%s: loops back to back every ~1.0 s, no travel, hind feet planted', async (k) => {
    const { fr, starts } = await attackLoops(k)
    const gaps = starts.slice(1).map((s, i) => s - starts[i])
    for (const g of gaps) { expect(g).toBeGreaterThan(0.95); expect(g).toBeLessThan(1.1) }
    expect(Math.max(...fr.map((f) => f.pos.length()))).toBeLessThan(0.05)
    for (const h of [2, 3]) {
      expect(span(fr.map((f) => f.paws[h].x)) + span(fr.map((f) => f.paws[h].z))).toBeLessThan(0.06)
      expect(span(fr.map((f) => f.paws[h].y))).toBeLessThan(0.05) // the heel may roll a little; the foot never leaves
    }
  }, 60000)

  it('bear: one forepaw lifts and rakes forward-down, contact ~0.45 s, the paw alternates each loop', async () => {
    const { fr, rest } = await attackLoops('bear')
    const lifted = [0, 1, 2, 3].map((l) => { const f = near(fr, l, 0.25); return f.paws[0].y > f.paws[1].y ? 0 : 1 })
    expect(lifted).toEqual([lifted[0], 1 - lifted[0], lifted[0], 1 - lifted[0]])
    for (let l = 0; l < 4; l++) {
      const p = lifted[l], up = near(fr, l, 0.25).paws[p], hit = near(fr, l, 0.45).paws[p]
      expect(up.y - rest.paws[p].y).toBeGreaterThan(0.2) // raised
      expect(hit.z - up.z).toBeGreaterThan(0.12) // raked forward
      expect(hit.y).toBeLessThan(up.y - 0.08) // and down
      expect(near(fr, l, 0.25).chest.y - rest.chest.y).toBeGreaterThan(0.05) // the shoulders rise
      expect(near(fr, l, 0.85).paws[p].y - rest.paws[p].y).toBeLessThan(0.05) // back down by 0.8 s
    }
  }, 60000)

  it('boar: wind-up head low and turned 25-30 deg, then an up-and-across tusk sweep, alternating sides', async () => {
    const { fr, rest } = await attackLoops('boar')
    const sides: number[] = []
    for (let l = 0; l < 4; l++) {
      const w = near(fr, l, 0.32), hit = near(fr, l, 0.5)
      expect(Math.abs(w.yaw)).toBeGreaterThan(24); expect(Math.abs(w.yaw)).toBeLessThan(32)
      expect(w.mouth.y).toBeLessThan(rest.mouth.y - 0.1) // head low
      expect(hit.elev).toBeGreaterThan(30) // snout above level
      const sweep = Math.hypot(hit.yaw - w.yaw, hit.elev - w.elev)
      expect(sweep).toBeGreaterThan(40)
      expect(Math.sign(hit.yaw)).toBe(-Math.sign(w.yaw)) // across
      sides.push(Math.sign(w.yaw))
      const lf = fr.filter((f) => f.loop === l)
      expect(Math.max(...lf.map((f) => f.chest.y)) - rest.chest.y).toBeGreaterThan(0.07) // forequarters rise
      expect(Math.max(...lf.map((f) => f.chest.z)) - Math.min(...lf.map((f) => f.chest.z))).toBeGreaterThan(0.2) // surge
      expect(Math.abs(lf[lf.length - 1].chest.z - rest.chest.z)).toBeLessThan(0.03) // and back
      // the snout's top-down path (what the game camera sees)
      let path = 0
      for (let i = 1; i < lf.length; i++) path += Math.hypot(lf[i].mouth.x - lf[i - 1].mouth.x, lf[i].mouth.z - lf[i - 1].mouth.z)
      expect(path).toBeGreaterThan(0.4)
    }
    expect(sides).toEqual([sides[0], -sides[0], sides[0], -sides[0]])
  }, 60000)

  it('wolf: the forelegs lift off and the bite reaches throat height (>= 1.0 m) at ~0.5 s, then drops back', async () => {
    const { fr, rest } = await attackLoops('wolf')
    for (let l = 0; l < 4; l++) {
      const lf = fr.filter((f) => f.loop === l)
      const top = lf.reduce((p, f) => (f.mouth.y > p.mouth.y ? f : p))
      expect(top.mouth.y).toBeGreaterThan(1.0)
      expect(top.t).toBeGreaterThan(0.4); expect(top.t).toBeLessThan(0.6)
      const hit = near(fr, l, 0.5)
      expect(Math.min(hit.paws[0].y, hit.paws[1].y) - rest.paws[0].y).toBeGreaterThan(0.15) // forelegs off the ground
      expect(near(fr, l, 0.9).mouth.y - rest.mouth.y).toBeLessThan(0.1) // dropped back
    }
  }, 60000)
})

describe('lying wolf jaw slots (step 11 task 7: the dark muzzle marks along the jaw hinge read as two black slots)', () => {
  it('patchMouth liftMarks: the mark colour becomes a per-fragment value, lifted in the head sphere behind the nose', () => {
    const src = `${MARK_DECL}\nfloat painted = 0.0;\nvoid main() {\n  vec3 m = uMarkColor;\n  if (painted > 0.5) mat = 2.0;\n  if (mat < 1.5) {\n  } else if (mat < 2.5) {\n  if (painted > 0.5) { alb = eyeAlb; }\n  }\n}`
    const out = patchMouth(src, true)
    expect(out).toContain('uniform float uFangMarks;')
    expect(out).toContain('#define uMarkColor fangMark')
    expect(out).toContain(`fangMark = uFangMarks > 0.0 && vRest.z < ${MARK_NOSE_Z.toFixed(3)}`)
    expect(out.indexOf('fangMark = uFangMarks')).toBeLessThan(out.indexOf('vec3 m = uMarkColor')) // set before the coat reads it
    expect(patchMouth(src)).not.toContain('fangMark') // other kinds: unchanged
    expect(() => patchMouth(src.replace(MARK_DECL, ''), true)).toThrow()
  })
  it('only the wolf gets it; its marks fade in as it lies down, stay lifted asleep, fade out as it gets up (no pop)', async () => {
    for (const k of ['bear', 'boar'] as const) {
      const b = await Beast.create(k, { baked: bake(k), position: new THREE.Vector3(), heading: 0, ground: () => 0 })
      expect(((b.animal.object.getObjectByName('base') as THREE.Mesh).material as THREE.ShaderMaterial).fragmentShader).not.toContain('fangMark')
      b.dispose()
    }
    const b = await Beast.create('wolf', { baked: bake('wolf'), position: new THREE.Vector3(2, 0, -1), heading: 0.7, ground: () => 0 })
    const m = (b.animal.object.getObjectByName('base') as THREE.Mesh).material as THREE.ShaderMaterial
    expect(m.fragmentShader).toContain('#define uMarkColor fangMark')
    const u = m.uniforms.uFangMarks
    for (let i = 0; i < 20; i++) b.animal.update(1 / 30)
    expect(u.value).toBe(0) // standing: its own marks
    let prev = 0, jump = 0
    const run = (n: number) => { for (let i = 0; i < n; i++) { b.animal.update(1 / 30); jump = Math.max(jump, Math.abs(u.value - prev)); prev = u.value } }
    void b.animal.play('lie'); run(180)
    expect(u.value).toBeCloseTo(1, 5)
    void b.animal.play('sleep'); run(90)
    expect(u.value).toBeCloseTo(1, 5)
    ;(b.animal as unknown as { move(o: object): void }).move({ speed: 1.3, heading: 0.7, gait: 'walk' }); run(120)
    expect(u.value).toBe(0)
    expect(jump).toBeLessThan(0.35) // spread over frames, never a switch
    b.dispose()
  }, 30000)
})

describe('reared bear wrists (owner 2026-12-19 022ffef2 "Bear wrists no longer flat standing"; art brief 12.3; FB13)', () => {
  const DT = 1 / 60
  const render = (b: Beast) => (b.animal as unknown as { render: { update(): void } }).render.update()
  const dir = (b: Beast, from: string, to: string) => at(b, to).sub(at(b, from)).normalize()
  /** The wrist's bend (deg): the metacarpus against the forearm. */
  const wrist = (b: Beast, s: string) => dir(b, 'radius' + s, 'metacarpus' + s).angleTo(dir(b, 'metacarpus' + s, 'fpaw' + s)) * 180 / Math.PI
  async function reared(life: boolean) {
    const b = await Beast.create('bear', { baked: bake('bear'), position: new THREE.Vector3(1, 0, -2), heading: 0.4, ground: () => 0 })
    if (life) installRear(b.animal)
    for (let i = 0; i < 30; i++) b.animal.update(1 / 30)
    void b.animal.play('standup', { duration: HELD_S }) // as the Menagerie holds it
    const step = () => { b.animal.update(DT); render(b) }
    for (let t = 0; t < 4; t += DT) step()
    return { b, step }
  }

  it('the numbers are the brief\'s: wrists 40-70 deg, paws swing 3-5 deg 0.3-0.5 s behind the sway', () => {
    expect(WRIST.flex).toBeGreaterThanOrEqual(40); expect(WRIST.flex).toBeLessThanOrEqual(70)
    expect(PAW_SWING.deg).toBeGreaterThanOrEqual(3); expect(PAW_SWING.deg).toBeLessThanOrEqual(5)
    expect(PAW_SWING.lagS).toBeGreaterThanOrEqual(0.3); expect(PAW_SWING.lagS).toBeLessThanOrEqual(0.5)
  })

  it.each([false, true])('held up (Menagerie life %s): both wrists bent 40-70 deg, paws and claws down, at 0, 10 and 20 s', async (life) => {
    const { b, step } = await reared(life)
    for (const t of [0, 10, 20]) {
      if (t) for (let i = 0; i < 600; i++) step()
      for (const s of ['L', 'R']) {
        const w = wrist(b, s)
        expect(w, `${s} at ${t} s`).toBeGreaterThanOrEqual(40)
        expect(w, `${s} at ${t} s`).toBeLessThanOrEqual(70)
        expect(dir(b, 'metacarpus' + s, 'fpaw' + s).y, `${s} paw points down`).toBeLessThan(-0.5)
        // the toes and claws (the paw bone's own axis) point down too, curled past the metacarpus (the library's rear
        // turned them up)
        const toes = new THREE.Vector3().setFromMatrixColumn(skOf(b).byName['fpaw' + s].matrixWorld, 1).normalize()
        expect(toes.y, `${s} claws point down`).toBeLessThan(-0.6)
        const curl = toes.angleTo(dir(b, 'metacarpus' + s, 'fpaw' + s)) * 180 / Math.PI
        expect(curl, `${s} toes curl`).toBeGreaterThan(10); expect(curl).toBeLessThan(30)
        // paws hang in front of the chest, above the hips (never on the ground, never level)
        expect(at(b, 'fpaw' + s).y).toBeGreaterThan(at(b, 'pelvis').y)
      }
      // about shoulder width apart (the wrists as far apart as the shoulder joints, +-25%), about chest height
      const apart = at(b, 'metacarpusL').distanceTo(at(b, 'metacarpusR')), shoulders = at(b, 'humerusL').distanceTo(at(b, 'humerusR'))
      expect(apart / shoulders, `wrists ${apart.toFixed(2)} m apart, shoulders ${shoulders.toFixed(2)} m`).toBeGreaterThan(0.75)
      expect(apart / shoulders).toBeLessThan(1.25)
      expect(Math.abs(at(b, 'metacarpusL').y - at(b, 'chest').y)).toBeLessThan(0.2)
    }
    b.dispose()
  }, 60000)

  it('on all fours the wrists are the library\'s own: no flex before the rise, none after the drop', async () => {
    const b = await Beast.create('bear', { baked: bake('bear'), heading: 0, ground: () => 0 })
    const st = installWrists(b.animal) // a second layer reads the same weight; installDrop already installed one
    for (let i = 0; i < 30; i++) b.animal.update(1 / 30)
    expect(st!.w).toBe(0)
    void b.animal.play('standup', { duration: HELD_S })
    for (let t = 0; t < 3; t += DT) b.animal.update(DT)
    expect(st!.w).toBeCloseTo(1, 3)
    void b.animal.play(VIA.drop)
    for (let t = 0; t < 1.5; t += DT) b.animal.update(DT)
    expect(st!.w).toBe(0)
    b.dispose()
  }, 60000)

  it.each([false, true])('drop (Menagerie life %s) starts from the same wrists (first frames move < 2 deg), lets go before the paws land', async (life) => {
    const { b, step } = await reared(life)
    for (let t = 0; t < 1.3; t += DT) step() // mid-sway
    const before = ['L', 'R'].map((s) => wrist(b, s))
    void b.animal.play(VIA.drop)
    step()
    ;['L', 'R'].forEach((s, i) => {
      const w = wrist(b, s)
      expect(Math.abs(w - before[i]), s).toBeLessThan(2)
      expect(w).toBeGreaterThanOrEqual(40)
    })
    // by the touch-down the flex is gone (the paw lands flat on its plant)
    expect(trackAt(wristCurves().drop, 0)).toBe(1)
    expect(trackAt(wristCurves().drop, 0.5)).toBe(0)
    b.dispose()
  }, 60000)

  it('the paws dangle with the sway: 3-5 deg side to side, 0.3-0.5 s behind the body', async () => {
    const { b, step } = await reared(true)
    const lat = at(b, 'femurL').sub(at(b, 'femurR')).setY(0).normalize(), up = new THREE.Vector3(0, 1, 0)
    const fwd = new THREE.Vector3().crossVectors(lat, up).normalize()
    // each bone's turn about the facing (deg) from where it was at the start: the side-to-side part of its rotation
    const q = (n: string) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(skOf(b).byName[n].matrixWorld))
    const ref: Record<string, THREE.Quaternion> = {}
    const side = (n: string) => {
      const r = q(n).multiply((ref[n] ??= q(n)).clone().invert())
      const ang = 2 * Math.acos(Math.min(1, Math.abs(r.w))), ax = new THREE.Vector3(r.x, r.y, r.z)
      return ax.lengthSq() < 1e-12 ? 0 : Math.sign(r.w) * ax.normalize().dot(fwd) * ang * 180 / Math.PI
    }
    const body: number[] = [], paws: number[][] = [[], []]
    for (let t = 0; t < 2 * BEAR_SWAY_S; t += DT) {
      step()
      body.push(side('chest'))
      ;['L', 'R'].forEach((s, i) => paws[i].push(side('metacarpus' + s)))
    }
    const centred = (x: number[]) => { const m = x.reduce((a, c) => a + c, 0) / x.length; return x.map((v) => v - m) }
    const amp = (x: number[]) => (Math.max(...x) - Math.min(...x)) / 2
    const bc = centred(body)
    expect(amp(bc)).toBeGreaterThan(BEAR_SWAY_DEG * 0.85)
    expect(amp(bc)).toBeLessThan(BEAR_SWAY_DEG * 1.15)
    for (const p of paws.map(centred)) {
      expect(amp(p)).toBeGreaterThanOrEqual(3)
      expect(amp(p)).toBeLessThanOrEqual(5)
      // the lag: the shift of the body's sway that best matches the paw's
      let best = -Infinity, lag = 0
      for (let k = 0; k <= 60; k++) {
        let c = 0
        for (let i = k; i < p.length; i++) c += p[i] * bc[i - k]
        if (c > best) { best = c; lag = k * DT }
      }
      expect(lag).toBeGreaterThanOrEqual(0.3)
      expect(lag).toBeLessThanOrEqual(0.5)
    }
    b.dispose()
  }, 60000)

  it('the curves are built once per page: every bear shares them (no per-actor rebuild)', async () => {
    const c = wristCurves()
    expect(wristCurves()).toBe(c)
    expect(Object.isFrozen(c)).toBe(true)
    const a = await Beast.create('bear', { baked: bake('bear'), heading: 0 }), b = await Beast.create('bear', { baked: bake('bear'), heading: 1 })
    expect(installWrists(a.animal)!.curves).toBe(c)
    expect(installWrists(b.animal)!.curves).toBe(c)
    a.dispose(); b.dispose()
  }, 60000)

  it('a creature that does not rear gets no wrist layer', async () => {
    const w = await Beast.create('wolf', { baked: bake('wolf'), heading: 0 })
    expect(installWrists(w.animal)).toBe(null)
    w.dispose()
  }, 60000)
})
