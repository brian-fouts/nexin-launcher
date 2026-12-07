// Builds a Bling My Grunt look (blingLook.ts) onto a Warrok model in three.js: axe size and metal, a burning head,
// a second axe, shoulder plates, a helmet, boots. Attached to the rig's bones, so they follow every clip.
import * as THREE from "three";
import { attachToHand, makeAxe } from "../td/art/handWeapon";
import type { Look } from "./blingLook";

const bone = (root: THREE.Object3D, name: string) => {
  let hit: THREE.Object3D | null = null;
  root.traverse((o) => { if (!hit && o.name.replace(/^mixamorig:?/, "") === name) hit = o; });
  return hit as THREE.Object3D | null;
};
const metal = (c: string, glow = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.45, metalness: 0.55,
  emissive: glow ? new THREE.Color("#ff6a00") : new THREE.Color(0), emissiveIntensity: glow * 2.2 });

/** Something sized in metres, stuck on a bone at the bone's current place (the rest pose), a little offset. */
function stick(root: THREE.Object3D, name: string, obj: THREE.Object3D, perMetre: number, offset: THREE.Vector3) {
  const b = bone(root, name);
  if (!b) return;
  root.updateMatrixWorld(true);
  const world = b.getWorldPosition(new THREE.Vector3()).add(offset.multiplyScalar(perMetre));
  obj.scale.multiplyScalar(perMetre);
  const local = b.worldToLocal(world.clone());
  obj.position.copy(local);
  const s = new THREE.Vector3();
  b.getWorldScale(s);
  obj.scale.divide(s);
  b.add(obj);
}

/** Dresses `model` (h model units tall, about 2 m) in `look`. Called once per look on the template. */
export function dress(model: THREE.Object3D, h: number, look: Look) {
  const perMetre = h / 2.1;
  // damage + splash: the axe, scaled, in the right metal, burning with splash
  model.traverse((o) => {
    if (o.userData.blingAxe) o.parent?.remove(o);
  });
  const axe = makeAxe();
  axe.scale.setScalar(look.axe.scale);
  axe.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && (m.material as THREE.MeshStandardMaterial).metalness > 0.3) m.material = metal(look.axe.metal, look.burn); });
  axe.userData.blingAxe = true;
  attachToHand(model, "Right", axe, perMetre);
  if (look.twin) { // attack speed 10+: a second axe
    const off = makeAxe();
    off.scale.setScalar(look.axe.scale * 0.85);
    off.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && (m.material as THREE.MeshStandardMaterial).metalness > 0.3) m.material = metal(look.axe.metal, look.burn); });
    attachToHand(model, "Left", off, perMetre);
  }
  if (look.plates) { // armour: domed shoulder plates with a rim, then a helmet
    for (const side of ["Left", "Right"]) {
      const p = new THREE.Mesh(new THREE.SphereGeometry(0.16 * look.plates, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), metal(look.armorMetal));
      stick(model, `${side}Arm`, p, perMetre, new THREE.Vector3(0, 0.06, 0));
    }
    if (look.helmet) {
      const helm = new THREE.Group();
      helm.add(new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 10, 0, Math.PI * 2, 0, Math.PI / 1.8), metal(look.armorMetal)));
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.14, 8), metal(look.armorMetal));
      spike.position.y = 0.17;
      helm.add(spike);
      stick(model, "Head", helm, perMetre, new THREE.Vector3(0, 0.11, 0));
    }
  }
  if (look.boots) { // move speed: armoured boots
    for (const side of ["Left", "Right"]) {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.075 * look.boots, 0.09 * look.boots, 0.16, 10), metal(look.bootMetal));
      stick(model, `${side}Foot`, b, perMetre, new THREE.Vector3(0, 0.02, 0));
    }
  }
}
