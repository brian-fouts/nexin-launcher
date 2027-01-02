// A stick figure with the soldier's bones, clips and gun, for tests: the real model is private art.
import * as THREE from 'three'
import { CLIPS } from './siegeSoldierGraph'
import { CLIP_INFO } from './siegeSoldierMotion'
import { assembleSoldier, type SoldierArt } from './siegeSoldier'

/** name, parent, place: a plain figure with the soldier's bone names, arms forward */
const RIG: [string, string | null, [number, number, number]][] = [
  ['Hips', null, [0, 0.94, 0]], ['Spine', 'Hips', [0, 0.11, 0]], ['Spine1', 'Spine', [0, 0.127, 0]], ['Spine2', 'Spine1', [0, 0.146, 0]], ['Neck', 'Spine2', [0, 0.164, 0]], ['Head', 'Neck', [0, 0.061, 0.024]],
  ['pack', 'Spine2', [0, -0.03, -0.116]], ['gear_l', 'Spine2', [0.1, 0, -0.13]], ['gear_r', 'Spine2', [-0.1, 0, -0.13]],
  ['LeftShoulder', 'Spine2', [0.077, 0.14, 0]], ['LeftArm', 'LeftShoulder', [0.1, 0, 0.02]], ['LeftForeArm', 'LeftArm', [0.02, -0.16, 0.19]], ['LeftHand', 'LeftForeArm', [-0.12, 0.05, 0.21]],
  ['RightShoulder', 'Spine2', [-0.077, 0.14, 0]], ['RightArm', 'RightShoulder', [-0.1, 0, 0.02]], ['RightForeArm', 'RightArm', [-0.05, -0.22, 0.1]], ['RightHand', 'RightForeArm', [0.1, 0.1, 0.2]], ['weapon', 'RightHand', [0, 0.02, 0.08]],
  ['LeftUpLeg', 'Hips', [0.134, -0.06, 0]], ['LeftLeg', 'LeftUpLeg', [0, -0.41, 0.03]], ['LeftFoot', 'LeftLeg', [0, -0.36, -0.03]], ['LeftToeBase', 'LeftFoot', [0, -0.09, 0.14]],
  ['RightUpLeg', 'Hips', [-0.134, -0.06, 0]], ['RightLeg', 'RightUpLeg', [0, -0.41, 0.03]], ['RightFoot', 'RightLeg', [0, -0.36, -0.03]], ['RightToeBase', 'RightFoot', [0, -0.09, 0.14]],
]
export function stickArt(): SoldierArt {
  const scene = new THREE.Group(), by: Record<string, THREE.Bone> = {}
  for (const [n, p, at] of RIG) { const b = new THREE.Bone(); b.name = n; b.position.set(...at); by[n] = b; (p ? by[p] : scene).add(b) }
  scene.updateMatrixWorld(true)
  const bones = Object.values(by)
  for (const n of ['near', 'far']) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3)); g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(12), 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4))
    const m = new THREE.SkinnedMesh(g, new THREE.MeshStandardMaterial()); m.name = n; m.bind(new THREE.Skeleton(bones)); scene.add(m)
  }
  // clips: the chest and hips swing a few degrees, each clip its own way; gaits swing the legs with their ground
  const anims = CLIPS.map((name, k) => {
    const d = CLIP_INFO[name].dur, t = [0, d / 2, d], e = new THREE.Euler(), q = (x: number, y: number) => new THREE.Quaternion().setFromEuler(e.set(x, y, 0)).toArray()
    const sw = CLIP_INFO[name].loop && name !== 'idle' ? 0.45 : 0, turn = name.startsWith('die') ? -1.4 : 0
    return new THREE.AnimationClip(name, d, [
      new THREE.QuaternionKeyframeTrack('Spine2.quaternion', t, [...q(0, 0.1 * (k % 3)), ...q(0.05, 0.1 * (k % 3) + 0.15), ...q(0, 0.1 * (k % 3))]),
      new THREE.QuaternionKeyframeTrack('Hips.quaternion', t, [...q(0, 0), ...q(turn / 2, 0), ...q(turn, 0)]),
      new THREE.VectorKeyframeTrack('Hips.position', t, [0, 0.9, 0, 0, turn ? 0.5 : 0.88, 0, 0, turn ? 0.2 : 0.9, 0]),
      new THREE.QuaternionKeyframeTrack('LeftUpLeg.quaternion', t, [...q(-sw, 0), ...q(sw, 0), ...q(-sw, 0)]), new THREE.QuaternionKeyframeTrack('RightUpLeg.quaternion', t, [...q(sw, 0), ...q(-sw, 0), ...q(sw, 0)]),
    ])
  })
  const gun = new THREE.Group(), mesh = (n: string) => { const m = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()); m.name = n; gun.add(m); return m }, r = mesh('rifle'); mesh('rifle-far')
  for (const [n, z] of [['support', 0.35], ['muzzle', 0.8]] as const) { const o = new THREE.Object3D(); o.name = n; o.position.set(0, n === 'muzzle' ? 0.058 : 0, z); r.add(o) }
  return assembleSoldier(scene, anims, gun, new THREE.Texture())
}
