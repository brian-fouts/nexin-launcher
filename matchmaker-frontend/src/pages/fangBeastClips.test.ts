import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
// @ts-ignore: a Node builtin (vitest runs in Node)
import { readFileSync } from 'node:fs'
import { Beast, DIE_S, type BeastKind } from './fangBeasts'
import { GORE_KEYS, GORE_S, goreAt } from './fangBeastClips'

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

describe('boar attack: an in-place gore that loops (owner 2026-12-18: "more of a charge")', () => {
  it('starts and ends on the stand pose, wind-up then the hook flicks the head up', () => {
    for (const c of ['dropF', 'headPitch', 'fwd', 'pitch'] as const) {
      expect(goreAt(0)[c]).toBe(0)
      expect(goreAt(GORE_S)[c]).toBe(0)
    }
    expect(goreAt(0.3).headPitch).toBeLessThan(-0.4) // head down
    expect(goreAt(0.3).dropF).toBeGreaterThan(0.3) // shoulders dropped
    expect(goreAt(0.52).headPitch).toBeGreaterThan(0.5) // tusks hooked up
    expect(GORE_KEYS.every((k) => Math.abs(k.fwd) <= 0.13)).toBe(true)
  })

  it.each(KINDS)('%s: repeated attacks stay in place (no run-up or charge), feet planted', async (k) => {
    const b = await Beast.create(k, { baked: bake(k) })
    const a = b.animal
    for (let i = 0; i < 20; i++) a.update(1 / 30)
    const p0 = new THREE.Vector3(a.state.position.x, 0, a.state.position.z)
    const paw0 = at(b, 'fpawL')
    let maxGo = 0, maxPaw = 0
    for (let n = 0; n < 3; n++) {
      let res = ''
      void a.play('attack').then((r) => { res = String(r) })
      for (let i = 0; i < (k === 'boar' ? 40 : 150); i++) {
        await Promise.resolve()
        a.update(1 / 30)
        maxGo = Math.max(maxGo, Math.hypot(a.state.position.x - p0.x, a.state.position.z - p0.z))
        if (k === 'boar') maxPaw = Math.max(maxPaw, at(b, 'fpawL').distanceTo(paw0))
      }
      await Promise.resolve()
      if (k === 'boar') expect(res).toBe('done') // 1.0 s + the fade: ready for the next hit
    }
    expect(maxGo).toBeLessThan(0.15)
    if (k === 'boar') expect(maxPaw).toBeLessThan(0.12)
    b.dispose()
  }, 60000)
})
