// Test kit for the Menagerie's victim rig (menagerieVictimLogic.test.ts, menagerieDragTravel.test.ts): a stick figure
// and a rig with a dragged pose. Not shipped (only tests import it).
import * as THREE from 'three'
import { VictimRig } from './menagerieVictim'

export const BUTTONS = { feed: 'feed', 'hide-drag': 'drag', 'hide-cover': 'cover' } as const

// a stick figure of named Mixamo bones (no meshes): lying along +x (feet at +x), or standing facing +z
export function figure(lying: boolean) {
  const root = new THREE.Group()
  const bone = (name: string, parent: THREE.Object3D, p: [number, number, number]) => {
    const b = new THREE.Bone(); b.name = name; b.position.set(...p); parent.add(b); return b
  }
  const L = (x: [number, number, number], s: [number, number, number]) => (lying ? x : s)
  const hips = bone('mixamorigHips', root, L([1, 0.1, 0], [0, 1, 0]))
  const spine = bone('mixamorigSpine', hips, L([-0.2, 0, 0], [0, 0.2, 0]))
  const spine2 = bone('mixamorigSpine2', spine, L([-0.2, 0, 0], [0, 0.2, 0]))
  const neck = bone('mixamorigNeck', spine2, L([-0.2, 0, 0], [0, 0.2, 0]))
  bone('mixamorigHead', neck, L([-0.15, 0, 0], [0, 0.15, 0]))
  for (const [s, n] of [[1, 'Left'], [-1, 'Right']] as const) {
    const arm = bone(`mixamorig${n}Arm`, spine2, L([-0.1, 0, 0.2 * s], [0.2 * s, 0.1, 0.1]))
    bone(`mixamorig${n}Hand`, arm, L([0.3, 0, 0.1 * s], [0, -0.1, 0.3])) // standing: hands out front
    const up = bone(`mixamorig${n}UpLeg`, hips, L([0.05, 0, 0.1 * s], [0.1 * s, -0.05, 0]))
    const leg = bone(`mixamorig${n}Leg`, up, L([0.45, 0, 0], [0, -0.45, 0.25])) // standing: knees forward
    bone(`mixamorig${n}Foot`, leg, L([0.45, 0, 0], [0, -0.45, 0]))
  }
  // a shape to measure (the rig scales the body to its height, lying or standing)
  const shape = new THREE.Mesh(new THREE.BoxGeometry(...L([1.7, 0.25, 0.4], [0.4, 1.7, 0.25])), new THREE.MeshStandardMaterial())
  shape.position.set(...L([0.85, 0.125, 0], [0, 0.85, 0]))
  root.add(shape)
  root.updateMatrixWorld(true)
  return root
}
/** A rig; `drag`: with a dragged pose (true: a 1.2 m box from the grip toward +X, the ground 0.94 m below; or the
 *  given one). */
export const makeRig = (drag: boolean | THREE.Object3D = false, extra: Record<string, string> = {}) => {
  const Rig = VictimRig as unknown as new (s: THREE.Object3D, c: THREE.AnimationClip[], spec: unknown, d?: THREE.Object3D) => VictimRig
  const d = drag === true ? new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.3, 0.4).translate(0.6, -0.6, 0), new THREE.MeshStandardMaterial()) : drag || undefined
  return new Rig(figure(true), [], { model: 'fang-worker', height: 1.72, buttons: { ...BUTTONS, 'hide-release': 'drop', ...extra } }, d)
}
/** The real dragged pose's underside as a mesh (menagerieLetGo.json: its side outline's lower hull, 40 cm wide). */
export function realDrag(underside: number[][]): THREE.Mesh {
  const pos: number[] = []
  for (const [x, y] of underside) pos.push(x, y, -0.2, x, y, 0.2)
  pos.push(underside[0][0], 0.15, 0, underside[underside.length - 1][0], 0.15, 0) // its top (the bounds' max y)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  return new THREE.Mesh(g, new THREE.MeshStandardMaterial())
}
/** Puts the figure's hands (both) on `at` (model space; the figure stands at the origin facing +z). */
export function handsAt(actor: THREE.Object3D, at: readonly number[]) {
  actor.updateMatrixWorld(true)
  for (const n of ['mixamorigLeftHand', 'mixamorigRightHand']) {
    const h = actor.getObjectByName(n)!
    h.position.copy(h.parent!.worldToLocal(new THREE.Vector3(at[0], at[1], at[2])))
  }
  actor.updateMatrixWorld(true)
}
