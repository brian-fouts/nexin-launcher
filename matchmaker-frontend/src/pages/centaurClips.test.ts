import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { GAITS, HIT, REAR, centaurClips, hitWeights, isCentaurRig, legAngles } from './centaurClips'

// a small CAT-style centaur facing +z: pelvis hub, spine to the chest hub, legs hanging straight down
function rig() {
  const root = new THREE.Group()
  const bone = (name: string, parent: THREE.Object3D, x: number, y: number, z: number) => {
    const b = new THREE.Bone(); b.name = name; b.position.set(x, y, z); parent.add(b); return b
  }
  const pelvis = bone('CATRigHub001_01', root, 0, 10, 0)
  let tail: THREE.Object3D = pelvis
  for (let i = 1; i <= 3; i++) tail = bone(`CATRigTail${i}_t${i}`, tail, 0, i === 1 ? 0 : -1.5, i === 1 ? -1 : 0) // back, then hanging
  const spine = bone('CATRigSpine1_02', pelvis, 0, 0, 5)
  const chest = bone('CATRigHub002_07', spine, 0, 0, 5)
  const torso = bone('CATRigSpine1_08', chest, 0, 2, 0)
  const neck = bone('CATRigSpine2_09', torso, 0, 3, 0)
  bone('Cabeza_052', neck, 0, 2, 0)
  for (const [hub, s, tag] of [[chest, 'L', 'f'], [chest, 'R', 'f'], [pelvis, 'L', 'h'], [pelvis, 'R', 'h']] as const) {
    const x = s === 'L' ? 2 : -2
    const a = bone(`CATRig${s}Leg1_${tag}1`, hub, x, 0, 0)
    const b = bone(`CATRig${s}Leg2_${tag}2`, a, 0, -5, 0)
    const c = bone(`CATRig${s}LegAnkle_${tag}3`, b, 0, -4, 0)
    bone(`CATRig${s}LegDigit12_${tag}4`, c, 0, -1, 0)
  }
  return root
}

const at = (root: THREE.Object3D, clip: THREE.AnimationClip, t: number, name: string) => {
  const m = new THREE.AnimationMixer(root)
  m.clipAction(clip).play()
  m.setTime(t)
  root.updateMatrixWorld(true)
  return root.getObjectByName(name)!.getWorldPosition(new THREE.Vector3())
}

describe('centaur clips (owner: centaurs gallop; the model came with only an idle)', () => {
  it('recognises the rig and makes walk, run, attack, die and hit', () => {
    const r = rig()
    expect(isCentaurRig(r)).toBe(true)
    expect(centaurClips(r).map((c) => c.name)).toEqual(['walk', 'run', 'attack', 'die', 'hit'])
  })

  it('swings each hoof forward and back through the stride', () => {
    const r = rig(), [walk] = centaurClips(r)
    const rest = r.getObjectByName('CATRigLLegDigit12_h4')!.getWorldPosition(new THREE.Vector3())
    const fwd = at(r, walk, GAITS.walk.cycle * 0.25, 'CATRigLLegDigit12_h4') // left hind at full forward swing
    const back = at(rig(), walk, GAITS.walk.cycle * 0.75, 'CATRigLLegDigit12_h4')
    expect(fwd.z).toBeGreaterThan(rest.z + 1)
    expect(back.z).toBeLessThan(rest.z - 1)
  })

  it('lifts a leg only while it swings forward (planted while it pushes back)', () => {
    expect(legAngles(0.5, 0.3, 1, false)[1]).toBeCloseTo(0) // pushing back: straight
    expect(legAngles(0, 0.3, 1, false)[1]).toBeLessThan(-0.5) // swinging forward: folded
  })

  it('rears up on its hind legs to attack, and sinks when it dies', () => {
    const r = rig(), [, , attack, die] = centaurClips(r)
    const chest0 = r.getObjectByName('CATRigHub002_07')!.getWorldPosition(new THREE.Vector3()).y
    expect(at(r, attack, 0.8, 'CATRigHub002_07').y).toBeGreaterThan(chest0 + 3)
    expect(at(rig(), die, die.duration - 0.01, 'CATRigHub001_01').y).toBeLessThan(10 * 0.5)
  })

  it('hit: a startle, 0.6-0.75 s, in fast, peak pitch 0.15-0.25 rad (at most a third of the rear: art brief 2026-12-11)', () => {
    expect(HIT.length).toBeGreaterThanOrEqual(0.6)
    expect(HIT.length).toBeLessThanOrEqual(0.75)
    expect(HIT.in).toBeGreaterThanOrEqual(0.08)
    expect(HIT.in).toBeLessThanOrEqual(0.12)
    expect(HIT.pitch).toBeGreaterThanOrEqual(0.15)
    expect(HIT.pitch).toBeLessThanOrEqual(Math.min(0.25, REAR.pitch / 3))
    expect(HIT.torso).toBeGreaterThanOrEqual(0.2)
    expect(HIT.torso).toBeLessThanOrEqual(0.3)
    const hit = centaurClips(rig()).find((c) => c.name === 'hit')!
    expect(hit.duration).toBe(HIT.length)
    expect(hitWeights(HIT.in).r).toBeCloseTo(1)
    // the leg snaps up once and stamps once: its weight rises to a single peak, then only falls, down before the body settles
    const ts = Array.from({ length: 71 }, (_, i) => i / 100)
    const leg = ts.map((t) => hitWeights(t).leg)
    const peak = leg.indexOf(Math.max(...leg))
    expect(leg.slice(0, peak + 1).every((v, i, a) => i === 0 || v >= a[i - 1])).toBe(true)
    expect(leg.slice(peak).every((v, i, a) => i === 0 || v <= a[i - 1])).toBe(true)
    expect(hitWeights(0.35).leg).toBeLessThan(0.01)
  })

  it('hit: the chest jolts up, one front hoof lifts above the other, the hind hooves stay planted, the torso goes back', () => {
    const r = rig(), hit = centaurClips(r).find((c) => c.name === 'hit')!
    const names = ['CATRigLLegDigit12_h4', 'CATRigRLegDigit12_h4', 'CATRigLLegAnkle_f3', 'CATRigRLegAnkle_f3', 'CATRigHub002_07', 'Cabeza_052', 'CATRigTail3_t3']
    const rest = names.map((n) => r.getObjectByName(n)!.getWorldPosition(new THREE.Vector3()))
    const peak = names.map((n) => at(rig(), hit, HIT.in + 0.03, n))
    expect(peak[4].y).toBeGreaterThan(rest[4].y + 1) // the forehand jolts up
    expect(peak[2].y).toBeGreaterThan(peak[3].y + 1) // the left fore snapped up, the right only rose with the chest
    expect(peak[5].z).toBeLessThan(rest[5].z - 0.3) // the head recoils back (the rig faces +z)
    expect(Math.abs(peak[6].x - rest[6].x)).toBeGreaterThan(0.3) // the tail flicks sideways
    for (const i of [0, 1]) for (const t of [0.05, 0.1, 0.2, 0.3, 0.5]) {
      const p = at(rig(), hit, t, names[i])
      expect(p.distanceTo(rest[i])).toBeLessThan(0.1) // planted: no slide
      expect(p.y).toBeGreaterThanOrEqual(rest[i].y - 0.05) // nothing through the floor
    }
  })

  it('hit: first and last frame are the rest pose (no pop into or out of idle)', () => {
    const r = rig(), hit = centaurClips(r).find((c) => c.name === 'hit')!
    const all: string[] = []
    r.traverse((o) => { if (o.name) all.push(o.name) })
    const rest = all.map((n) => r.getObjectByName(n)!.getWorldPosition(new THREE.Vector3()))
    for (const t of [0, hit.duration - 1e-3]) { // (t = duration would wrap to 0 in a looping mixer)
      const r2 = rig()
      all.forEach((n, i) => expect(at(r2, hit, t, n).distanceTo(rest[i])).toBeLessThan(1e-3))
    }
  })
})
