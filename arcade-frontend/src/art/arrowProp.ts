// The arrow the Menagerie archer draws and looses (menagerieProps.ts) and the one stuck in Shroom World's ground
// (arcade-frontend src/art/arrowProp.ts is the shared copy: scripts/tests/test_shared_art.sh keeps them identical).
// Built in code: a wooden shaft, a steel head and three red fletchings.
import * as THREE from 'three'

/** A 75 cm arrow along +z: its nock at the origin, the head at +z. */
export function makeArrow(): THREE.Group {
  const g = new THREE.Group()
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.72, 6).rotateX(Math.PI / 2).translate(0, 0, 0.36),
    new THREE.MeshStandardMaterial({ color: '#a07a4e', roughness: 0.7 }))
  const head = new THREE.Mesh(new THREE.ConeGeometry(0.011, 0.05, 4).rotateX(Math.PI / 2).translate(0, 0, 0.745),
    new THREE.MeshStandardMaterial({ color: '#5d6166', roughness: 0.35, metalness: 0.8 }))
  const fletch = new THREE.MeshStandardMaterial({ color: '#7a1f1a', roughness: 0.9, side: THREE.DoubleSide })
  for (let k = 0; k < 3; k++) {
    // a feather along the shaft near the nock (z 0.05..0.15), standing out radially from it
    const vane = new THREE.Mesh(new THREE.PlaneGeometry(0.018, 0.1).translate(0.011, 0, 0).rotateX(Math.PI / 2).translate(0, 0, 0.1), fletch)
    vane.rotation.z = (k / 3) * Math.PI * 2
    g.add(vane)
  }
  g.add(shaft, head)
  g.traverse((o) => { o.castShadow = true })
  return g
}
