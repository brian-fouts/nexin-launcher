// Weapons held in a Mixamo character's fist, shared by the Menagerie (menagerieProps.ts) and Tower Defense's monsters
// (a copy in tower-defense-frontend/src/art: scripts/tests/test_shared_art.sh keeps them identical). Weapons are
// modelled in metres in the fist's frame (gripFrame), grip at the origin, so none needs per-character calibration.
// Owner: the goblin "looks like it's supposed to have a weapon in its stabbing hand" (it stabs with its right).
import * as THREE from 'three'

export const steel = () => new THREE.MeshStandardMaterial({ color: '#b9bec4', roughness: 0.32, metalness: 0.65 })
export const darkSteel = () => new THREE.MeshStandardMaterial({ color: '#4a4d52', roughness: 0.45, metalness: 0.6 })
export const leather = () => new THREE.MeshStandardMaterial({ color: '#3a2618', roughness: 0.9 })
export const walnut = () => new THREE.MeshStandardMaterial({ color: '#5a3a22', roughness: 0.7 })

/**
 * The fist's frame from four hand bones (world positions): +y runs out of the top of the fist (pinky knuckle ->
 * index knuckle: the line a gripped handle follows), +z along the back of the hand (wrist -> knuckles: where a blade's
 * edge or a barrel points), origin in the palm. Weapons are modelled in this frame, so no per-weapon calibration.
 */
export function gripFrame(wrist: THREE.Vector3, index: THREE.Vector3, middle: THREE.Vector3, pinky: THREE.Vector3) {
  const y = index.clone().sub(pinky).normalize()
  const fwd = middle.clone().sub(wrist)
  const z = fwd.sub(y.clone().multiplyScalar(fwd.dot(y))).normalize()
  const x = new THREE.Vector3().crossVectors(y, z)
  const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z))
  const origin = wrist.clone().lerp(middle, 0.7).addScaledVector(index.clone().add(pinky).multiplyScalar(0.5).sub(middle), 0.3)
  return { origin, q }
}

/** A war axe: 85 cm ash haft, a bearded iron head with its bit facing +z. Grip a third of the way up. */
export function makeAxe(): THREE.Group {
  const g = new THREE.Group()
  const haft = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.021, 0.85, 10), walnut()); haft.position.y = 0.22
  const bit = new THREE.Shape()
  bit.moveTo(0, -0.035); bit.lineTo(0.06, -0.05); bit.quadraticCurveTo(0.17, -0.13, 0.19, -0.03)
  bit.quadraticCurveTo(0.2, 0.07, 0.17, 0.11); bit.quadraticCurveTo(0.1, 0.05, 0.05, 0.04); bit.lineTo(0, 0.04); bit.closePath()
  const head = new THREE.Mesh(new THREE.ExtrudeGeometry(bit, { depth: 0.018, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.003, bevelSegments: 1 })
    .translate(0, 0, -0.009).rotateY(-Math.PI / 2), darkSteel())
  head.position.y = 0.58
  const poll = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.07, 0.05), darkSteel()); poll.position.set(0, 0.58, -0.02)
  g.add(haft, head, poll)
  g.traverse((o) => { o.castShadow = true })
  return g
}

/** A goblin's crude stabbing knife: a 30 cm notched, rust-dark blade out of the top of the fist, rag-wrapped grip. */
export const DAGGER = { blade: 0.3, grip: 0.11 }
export function makeDagger(): THREE.Group {
  const g = new THREE.Group()
  const s = new THREE.Shape()
  const L = DAGGER.blade
  s.moveTo(-0.022, 0); s.lineTo(0.02, 0); s.lineTo(0.024, L * 0.45); s.lineTo(0.014, L * 0.5); s.lineTo(0.02, L * 0.62) // a notch
  s.lineTo(0, L); s.lineTo(-0.016, L * 0.7); s.lineTo(-0.022, L * 0.3); s.closePath()
  const blade = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.004, bevelEnabled: true, bevelThickness: 0.0015, bevelSize: 0.003, bevelSegments: 1 })
    .translate(0, 0, -0.002).rotateY(Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#8a8378', roughness: 0.55, metalness: 0.55 }))
  blade.position.y = DAGGER.grip / 2 + 0.012
  const guard = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.018, 0.08), darkSteel()); guard.position.y = DAGGER.grip / 2 + 0.005
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.017, DAGGER.grip, 8), leather())
  const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 6), darkSteel()); pommel.position.y = -DAGGER.grip / 2 - 0.01
  g.add(blade, guard, grip, pommel)
  g.traverse((o) => { o.castShadow = true })
  return g
}

/** The hand bones of `side` (Mixamo names, with or without the "mixamorig:" prefix). */
export function handBones(root: THREE.Object3D, side: 'Left' | 'Right') {
  const find = (n: string) => { let hit: THREE.Object3D | null = null; root.traverse((o) => { if (!hit && o.name.replace(/^mixamorig:?/, '') === side + n) hit = o }); return hit as THREE.Object3D | null }
  return { wrist: find('Hand'), index: find('HandIndex1'), middle: find('HandMiddle1'), pinky: find('HandPinky1') ?? find('HandRing1') }
}

/**
 * Puts `weapon` (modelled in metres) into the fist for good: parented to the hand bone, so it follows every clip for
 * free (and is copied with the character by SkeletonUtils.clone). `perMetre` = the model's units per metre. Call in
 * the rest pose. Returns false if the rig has no such hand.
 */
export function attachToHand(root: THREE.Object3D, side: 'Left' | 'Right', weapon: THREE.Object3D, perMetre: number): boolean {
  const b = handBones(root, side)
  if (!b.wrist || !b.index || !b.middle || !b.pinky) return false
  root.updateMatrixWorld(true)
  const p = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3())
  const f = gripFrame(p(b.wrist), p(b.index), p(b.middle), p(b.pinky))
  const want = new THREE.Matrix4().compose(f.origin, f.q, new THREE.Vector3().setScalar(perMetre))
  const local = b.wrist.matrixWorld.clone().invert().multiply(want)
  local.decompose(weapon.position, weapon.quaternion, weapon.scale)
  b.wrist.add(weapon)
  return true
}
