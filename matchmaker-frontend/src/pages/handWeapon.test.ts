import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { DAGGER, attachToHand, gripFrame, makeDagger } from './handWeapon'

// a right hand at the origin, palm facing down, fingers along +x (index toward -z, pinky toward +z), in model units
function hand(prefix = 'mixamorig:') {
  const root = new THREE.Group()
  const wrist = new THREE.Bone(); wrist.name = prefix + 'RightHand'; wrist.position.set(10, 20, 0); wrist.scale.setScalar(1)
  root.add(wrist)
  const at = (n: string, x: number, z: number) => { const b = new THREE.Bone(); b.name = prefix + 'Right' + n; b.position.set(x, 0, z); wrist.add(b); return b }
  at('HandIndex1', 8, -3); at('HandMiddle1', 9, 0); at('HandPinky1', 7, 3)
  return { root, wrist }
}

describe('a weapon in the fist (owner: the goblin should have a weapon in its stabbing hand)', () => {
  it('rides on the hand bone, gripped in the palm, sized to the model (units per metre)', () => {
    for (const prefix of ['mixamorig:', 'mixamorig', '']) {
      const { root, wrist } = hand(prefix)
      const dagger = makeDagger()
      expect(attachToHand(root, 'Right', dagger, 100)).toBe(true)
      expect(dagger.parent).toBe(wrist)
      root.updateMatrixWorld(true)
      const p = (n: string) => root.getObjectByName(prefix + 'Right' + n)!.getWorldPosition(new THREE.Vector3())
      const f = gripFrame(p('Hand'), p('HandIndex1'), p('HandMiddle1'), p('HandPinky1'))
      const pos = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3()
      dagger.matrixWorld.decompose(pos, q, s)
      expect(pos.distanceTo(f.origin)).toBeLessThan(1e-6)
      expect(s.x).toBeCloseTo(100)
      // the blade comes out of the top of the fist (the index side: -z here), 30 cm = 30 units at 100 per metre
      const tip = new THREE.Vector3(0, DAGGER.grip / 2 + DAGGER.blade, 0).applyMatrix4(dagger.matrixWorld)
      expect(tip.z - pos.z).toBeLessThan(-35)
      // and it moves with the hand
      wrist.rotation.y = 1; root.updateMatrixWorld(true)
      expect(dagger.getWorldPosition(new THREE.Vector3()).distanceTo(pos)).toBeGreaterThan(1)
    }
  })

  it('a rig without that hand gets no weapon', () => {
    expect(attachToHand(new THREE.Group(), 'Right', makeDagger(), 1)).toBe(false)
  })
})
