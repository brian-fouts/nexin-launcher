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
  return new Rig(figure(true), [], { model: 'test-figure', height: 1.72, buttons: { ...BUTTONS, 'hide-release': 'drop', ...extra } }, d)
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

/** A skinned stick figure (Mixamo bone names, a box per bone, each rigidly on its bone), standing 1.72 m facing +z at
 *  rest, with a 'die' clip that lays it on its back (the lying body's pose): the step 6 round 2 pose blend's tests. */
/** `sack`: a bulge on its front the dragged bake (bakedDrag) leaves out, as the real worker's bake lacks his. */
export function skinnedFigure(sack = false): { root: THREE.Group; clips: THREE.AnimationClip[] } {
  const root = new THREE.Group(), bones: THREE.Bone[] = []
  const bone = (name: string, parent: THREE.Object3D | null, p: [number, number, number]) => {
    const b = new THREE.Bone(); b.name = `mixamorig${name}`; b.position.set(...p); (parent ?? root).add(b); bones.push(b); return b
  }
  const hips = bone('Hips', null, [0, 0.97, 0])
  const sp = bone('Spine', hips, [0, 0.15, 0]), sp1 = bone('Spine1', sp, [0, 0.15, 0]), sp2 = bone('Spine2', sp1, [0, 0.15, 0])
  const neck = bone('Neck', sp2, [0, 0.15, 0]), head = bone('Head', neck, [0, 0.1, 0]); bone('HeadTop_End', head, [0, 0.05, 0])
  for (const [s, n] of [[1, 'Left'], [-1, 'Right']] as const) {
    const sh = bone(`${n}Shoulder`, sp2, [0.08 * s, 0.1, 0]), arm = bone(`${n}Arm`, sh, [0.12 * s, 0, 0])
    const fa = bone(`${n}ForeArm`, arm, [0.28 * s, 0, 0]), hand = bone(`${n}Hand`, fa, [0.25 * s, 0, 0]); bone(`${n}HandMiddle1`, hand, [0.08 * s, 0, 0])
    const ul = bone(`${n}UpLeg`, hips, [0.1 * s, -0.05, 0]), leg = bone(`${n}Leg`, ul, [0, -0.45, 0]), foot = bone(`${n}Foot`, leg, [0, -0.42, 0])
    const toe = bone(`${n}ToeBase`, foot, [0, -0.05, 0.12]); bone(`${n}Toe_End`, toe, [0, 0, 0.08])
  }
  root.updateMatrixWorld(true)
  const pos: number[] = [], si: number[] = [], sw: number[] = [], idx: number[] = []
  const box = (b: THREE.Bone, to: THREE.Vector3, half: number) => {
    const from = b.getWorldPosition(new THREE.Vector3()), len = from.distanceTo(to)
    const g = new THREE.BoxGeometry(half * 2, len, half * 2, 2, 6, 2).translate(0, len / 2, 0)
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize())).translate(from.x, from.y, from.z)
    const base = pos.length / 3, p = g.getAttribute('position'), k = bones.indexOf(b)
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); si.push(k, 0, 0, 0); sw.push(1, 0, 0, 0) }
    for (const i of g.getIndex()!.array) idx.push(base + i)
  }
  for (const b of bones) {
    const c = b.children.find((x) => (x as THREE.Bone).isBone && !/Shoulder|UpLeg/.test(x.name))
    if (c) box(b, c.getWorldPosition(new THREE.Vector3()), /Spine|Hips/.test(b.name) ? 0.12 : 0.05)
  }
  box(head, head.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0, 0.12)), 0.03) // the nose: face up or down
  if (sack) { const s1 = bones[2], at = s1.getWorldPosition(new THREE.Vector3()); box(s1, at.clone().add(new THREE.Vector3(0, 0.02, 0.5)), 0.16) }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4))
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4))
  geo.setIndex(idx)
  const mesh = new THREE.SkinnedMesh(geo, new THREE.MeshStandardMaterial())
  mesh.add(hips) // as a GLB: the skeleton under the mesh's parent; here the mesh's own child is fine
  root.add(mesh)
  root.updateMatrixWorld(true)
  mesh.bind(new THREE.Skeleton(bones))
  // die: on its back (hips turned -90 deg about x: the head toward -z, the face up), hips at 0.12, knees a little up
  const back = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2).toArray()
  const knee = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.4).toArray()
  const die = new THREE.AnimationClip('die', 1, [
    new THREE.QuaternionKeyframeTrack('mixamorigHips.quaternion', [0, 1], [0, 0, 0, 1, ...back]),
    new THREE.VectorKeyframeTrack('mixamorigHips.position', [0, 1], [0, 0.97, 0, 0, 0.12, 0]),
    new THREE.QuaternionKeyframeTrack('mixamorigLeftUpLeg.quaternion', [0, 1], [0, 0, 0, 1, ...knee]),
  ])
  return { root, clips: [die] }
}

/** The skinned figure baked into a static dragged pose (A2 frame: the grip at the origin, +X toward the feet, the
 *  trunk 35 deg up toward the grip, arms straight over the head): `rig.dragged`'s mesh for the pose-blend tests. */
/** `thick` > 1: the trunk baked that much thicker than the skin can be (about its spine), as the real worker's bake
 *  sags onto the ground under his back (round 3: fitted to it, the skin floated over the ground). */
export function bakedDrag(thick = 1): THREE.Mesh {
  const { root } = skinnedFigure()
  const get = (n: string) => root.getObjectByName(`mixamorig${n}`)!
  const X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1)
  get('Hips').quaternion.setFromAxisAngle(Z, Math.PI / 2 - THREE.MathUtils.degToRad(35)) // the head end up toward -X.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2))
  for (const [n, s] of [['Left', 1], ['Right', -1]] as const) get(`${n}Arm`).quaternion.setFromAxisAngle(Z, s * 1.4)
  get('Head').quaternion.setFromAxisAngle(X, -0.5)
  get('RightUpLeg').quaternion.setFromAxisAngle(X, 0.5); get('RightLeg').quaternion.setFromAxisAngle(X, -0.8)
  root.updateMatrixWorld(true)
  const grip = get('LeftHand').getWorldPosition(new THREE.Vector3()).add(get('RightHand').getWorldPosition(new THREE.Vector3())).multiplyScalar(0.5)
  const mesh = root.children.find((c) => (c as THREE.SkinnedMesh).isSkinnedMesh) as THREE.SkinnedMesh
  const p = mesh.geometry.getAttribute('position'), out: number[] = [], v = new THREE.Vector3()
  const si = mesh.geometry.getAttribute('skinIndex'), bones = mesh.skeleton.bones, ax = new THREE.Vector3(), o = new THREE.Vector3()
  for (let i = 0; i < p.count; i++) {
    mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld)
    const b = bones[si.getX(i)]
    if (thick !== 1 && /(Hips|Spine\d?)$/.test(b.name)) { // out from the bone's axis
      b.getWorldPosition(o); ax.set(0, 1, 0).applyQuaternion(b.getWorldQuaternion(new THREE.Quaternion()))
      const d = v.clone().sub(o), along = ax.clone().multiplyScalar(d.dot(ax))
      v.copy(o).add(along).addScaledVector(d.sub(along), thick)
    }
    v.sub(grip); out.push(v.x, v.y, v.z)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3))
  g.setIndex([...mesh.geometry.getIndex()!.array])
  const out3 = new THREE.Mesh(g, new THREE.MeshStandardMaterial())
  out3.userData.hips = get('Hips').getWorldPosition(new THREE.Vector3()).sub(grip) // where the fit should put the hips
  return out3
}

/** A rig whose lying body is the skinned figure and whose dragged pose is bakedDrag (its skeleton fits it). */
export function makeSkinnedRig(extra: Record<string, string> = {}, thick = 1): VictimRig {
  const Rig = VictimRig as unknown as new (s: THREE.Object3D, c: THREE.AnimationClip[], spec: unknown, d?: THREE.Object3D) => VictimRig
  const { root, clips } = skinnedFigure()
  const box = new THREE.Box3().setFromObject(root, true) // its own height: scaled by 1, as the dragged pose was baked
  return new Rig(root, clips, { model: 'test-figure', height: box.max.y - box.min.y, buttons: { ...BUTTONS, 'hide-release': 'drop', ...extra }, fitAtLoad: true }, bakedDrag(thick))
}
