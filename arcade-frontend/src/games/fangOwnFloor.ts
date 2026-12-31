import * as THREE from "three";
import { withLook } from "../art/fangBodyShader";
import type { LightKey } from "../art/fangLogic";
import { NV, SCREEN, VAMP_FLOOR, lightAt, onScreen } from "./fangLogic";

/**
 * Own-unit light floor (art 17 step B): your own unit never renders darker than the shaded ground around it plus a
 * small step. A lighting rule, not an indicator: the unit's own sky light (indirect diffuse, which every surface in
 * shade gets) is the floor, raised by `ownFloor(key)` so that the body in shade reads VAMP_FLOOR.sep above the
 * ground's shade on screen (the same maths as the vampire's floor, fangLogic.hideDarken). Where the sun or a torch
 * already lights it more, nothing changes. Only the colour of the mesh's own pixels changes: nothing past the
 * silhouette. Applied to the local player's own unit only, so another player's view of it is unchanged.
 */
export const OWN_FLOOR = { albedo: SCREEN.vampAlbedo, max: 6 };

/** The factor on the unit's own sky light so its body in shade sits VAMP_FLOOR.sep above the shaded ground (>= 1). */
export function ownFloor(k: LightKey): number {
  const g = onScreen(lightAt(k, 0).shade);
  if (g <= 0) return OWN_FLOOR.max;
  // body = onScreen(shade x s) x albedo / groundAlbedo = g x s^gamma x albedo / groundAlbedo >= g + sep
  const s = (((g + VAMP_FLOOR.sep) / g) * (SCREEN.groundAlbedo / OWN_FLOOR.albedo)) ** (1 / NV.screenGamma);
  return Math.min(OWN_FLOOR.max, Math.max(1, s));
}

export type OwnFloorU = { uOwnFloor: { value: number } };

/** A copy of `m` with the floor (keeps the material's own patches: pools, scorch, night vision, hidden look). */
export function ownFloorMaterial(m: THREE.Material, u: OwnFloorU): THREE.Material {
  const own = withLook(m, u);
  if (own) return own;
  const t = m.clone(), prev = m.onBeforeCompile.bind(m);
  t.onBeforeCompile = (sh, r) => { prev(sh, r); sh.uniforms.uOwnFloor = u.uOwnFloor; ownFloorShader(sh); };
  t.customProgramCacheKey = () => `fang-own-${m.name}-${m.customProgramCacheKey?.() ?? ""}`;
  return t;
}
export function ownFloorShader(sh: { fragmentShader: string }) {
  sh.fragmentShader = sh.fragmentShader
    .replace("#include <common>", "#include <common>\nuniform float uOwnFloor;")
    .replace("#include <aomap_fragment>", `{ // own-unit light floor (art 17 B): never below its own sky light x uOwnFloor
    vec3 fangSky = reflectedLight.indirectDiffuse * uOwnFloor;
    reflectedLight.indirectDiffuse += max(fangSky - reflectedLight.indirectDiffuse - reflectedLight.directDiffuse, vec3(0.0)); }
#include <aomap_fragment>`);
}

/** Swaps the floor into every material of `root` (once per material; `made` collects the copies to dispose). */
export function applyOwnFloor(root: THREE.Object3D, u: OwnFloorU, made: THREE.Material[]) {
  const done = new Map<THREE.Material, THREE.Material>();
  const one = (x: THREE.Material) => { let t = done.get(x); if (!t) { t = ownFloorMaterial(x, u); done.set(x, t); made.push(t); } return t; };
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.material = Array.isArray(m.material) ? m.material.map(one) : one(m.material);
  });
}
