import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { LongGun, palmInto, templateOf } from './longGuns'
import { CHARACTERS } from './menagerieLogic'
import HANDS from './gunnerHands.json'

// The Gunner's hand bones (world positions, metres) sampled from his GLB (private art, characters/gunner.glb, 18d) with
// three's AnimationMixer: idle at 0.5 s (where the Menagerie calibrates the hold), aim / attack / kneel every 1/15 s.
// The gun is the shipped blunderbuss's anchor layout (longGuns.test.ts SHIPPED). Re-sample when the clips change.
type Frame = { t: number; p: number[][] }
const clips = HANDS.clips as Record<string, { duration: number; frames: Frame[] }>
const SHIPPED = { grip: [0, 0, 0], support: [0, 0, 0.31], muzzle: [0, 0, 0.68], butt: [0, -0.0419, -0.3222] }

function setup() {
  const scene = new THREE.Scene(), bones: Record<string, THREE.Object3D> = {}
  for (const n of HANDS.bones) { const b = new THREE.Bone(); b.name = 'mixamorig' + n; scene.add(b); bones[n] = b }
  const pose = (f: Frame) => { HANDS.bones.forEach((n, i) => bones[n].position.fromArray(f.p[i])); scene.updateMatrixWorld(true) }
  const gunObj = new THREE.Group()
  for (const [name, p] of Object.entries(SHIPPED)) { const o = new THREE.Object3D(); o.name = name; o.position.fromArray(p); gunObj.add(o) }
  const gun = new LongGun({ bone: (n) => bones[n] ?? null, world: () => scene })
  pose(clips.idle.frames[0]); gun.calibrate(); gun.setGun(templateOf('blunderbuss', gunObj, 'spread'))
  const leftPalm = () => palmInto(new THREE.Vector3(), ...(['LeftHand', 'LeftHandIndex1', 'LeftHandMiddle1', 'LeftHandPinky1'].map((n) => bones[n].getWorldPosition(new THREE.Vector3())) as [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3]))
  const support = () => new THREE.Vector3().fromArray(SHIPPED.support).applyQuaternion(gun.quaternion).add(gun.position)
  return { gun, pose, leftPalm, support }
}

describe('the Gunner holds the blunderbuss in both hands (plan 18d)', () => {
  it('is the Menagerie entry these hands belong to', () => {
    expect(CHARACTERS.find((c) => c.id === 'gunner')?.prop).toMatchObject({ kind: 'longgun', gun: 'blunderbuss' })
  })

  for (const clip of ['aim', 'attack']) {
    it(`${clip}: the left palm stays within 8 cm of the support anchor in every frame`, () => {
      const { gun, pose, leftPalm, support } = setup()
      let worst = 0
      for (const f of clips[clip].frames) {
        pose(f)
        for (let k = 0; k < 12; k++) gun.update(1 / 60, { name: clip, button: clip, time: f.t, duration: clips[clip].duration }) // past the 0.15 s blend
        worst = Math.max(worst, leftPalm().distanceTo(support()))
      }
      expect(clips[clip].frames.length).toBeGreaterThan(10)
      expect(worst).toBeLessThan(0.08)
    })
  }

  it('the barrel points forward (+z, the facing) within 10 deg at the Fire shot', () => {
    const { gun, pose } = setup()
    const shot = CHARACTERS.find((c) => c.id === 'gunner')!.prop!.shots!.attack[0]
    const f = clips.attack.frames.reduce((a, b) => (Math.abs(b.t - shot) < Math.abs(a.t - shot) ? b : a))
    pose(f)
    for (let k = 0; k < 12; k++) gun.update(1 / 60, { name: 'attack', button: 'attack', time: f.t, duration: clips.attack.duration })
    const dir = new THREE.Vector3(0, 0, 1).applyQuaternion(gun.quaternion), flat = new THREE.Vector3(dir.x, 0, dir.z).normalize()
    expect(THREE.MathUtils.radToDeg(flat.angleTo(new THREE.Vector3(0, 0, 1)))).toBeLessThan(10)
  })
})
