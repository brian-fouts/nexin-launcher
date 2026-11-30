// A plague rat (owner: the plague tower is a building rats run out of). Used on the barn and as the plague "shot":
// it runs along the ground from the barn to its target, where the cloud bursts.
import * as THREE from "three";

const fur = new THREE.MeshStandardMaterial({ color: "#5d544a", roughness: 0.95, flatShading: true });
const pink = new THREE.MeshStandardMaterial({ color: "#d98f8f", roughness: 0.6, flatShading: true });
const eye = new THREE.MeshStandardMaterial({ color: "#a6f05a", emissive: "#a6f05a", emissiveIntensity: 2, toneMapped: false });

/** A rat facing +x, about 2 long at scale 1 (tail not counted), feet at y = 0. */
export function buildRat(): THREE.Group {
  const g = new THREE.Group();
  g.name = "rat";
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    g.add(m);
    return m;
  };
  add(new THREE.SphereGeometry(0.5, 10, 8), fur, 0, 0.45, 0).scale.set(1.5, 0.85, 0.9); // body
  const head = add(new THREE.ConeGeometry(0.32, 0.8, 8), fur, 0.95, 0.45, 0); // pointed snout
  head.rotation.z = -Math.PI / 2;
  add(new THREE.SphereGeometry(0.08, 6, 5), pink, 1.36, 0.45, 0); // nose
  for (const z of [-0.18, 0.18]) {
    add(new THREE.SphereGeometry(0.14, 6, 5), pink, 0.75, 0.72, z).scale.set(0.5, 1, 1); // ears
    add(new THREE.SphereGeometry(0.06, 5, 4), eye, 1.0, 0.58, z * 0.8); // glowing sick eyes
  }
  const tail = add(new THREE.TorusGeometry(0.7, 0.05, 4, 12, Math.PI * 0.8), pink, -0.85, 0.5, 0);
  tail.rotation.z = Math.PI * 0.6;
  return g;
}
