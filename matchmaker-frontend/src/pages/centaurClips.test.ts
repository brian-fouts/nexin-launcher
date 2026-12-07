import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { GAITS, centaurClips, isCentaurRig, legAngles } from './centaurClips'

// a small CAT-style centaur facing +z: pelvis hub, spine to the chest hub, legs hanging straight down
function rig() {
  const root = new THREE.Group()
  const bone = (name: string, parent: THREE.Object3D, x: number, y: number, z: number) => {
    const b = new THREE.Bone(); b.name = name; b.position.set(x, y, z); parent.add(b); return b
  }
  const pelvis = bone('CATRigHub001_01', root, 0, 10, 0)
  const spine = bone('CATRigSpine1_02', pelvis, 0, 0, 5)
  const chest = bone('CATRigHub002_07', spine, 0, 0, 5)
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
  it('recognises the rig and makes walk, run, attack and die', () => {
    const r = rig()
    expect(isCentaurRig(r)).toBe(true)
    expect(centaurClips(r).map((c) => c.name)).toEqual(['walk', 'run', 'attack', 'die'])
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
})
