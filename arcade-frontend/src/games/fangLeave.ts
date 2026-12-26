// Of Fire and Fang UD1 (UD-R2): on a view wider than the server's shape (a phone, a 32:9 screen) a townsperson can lose its
// row while its figure is still on screen. The figure then goes within LEAVE_S through a screen door, never at once. Its
// materials learn the door when the figure is made, so the copies a leaving one wears need no new shader program.
import * as THREE from "three";

/** Seconds a figure takes to go once its row is gone. */
export const LEAVE_S = 0.2;
export type LeaveU = { uLeave: { value: number } };
const SOLID: LeaveU = { uLeave: { value: 0 } };

/** Teaches `m` the door (once): uLeave 0 solid .. 1 gone. Keeps the material's own onBeforeCompile. */
export function addLeave(m: THREE.Material): THREE.Material {
  if (m.userData.fangLeave) return m;
  m.userData.fangLeave = true;
  const prev = m.onBeforeCompile.bind(m), key = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (sh, r) => {
    prev(sh, r);
    Object.assign(sh.uniforms, SOLID);
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uLeave;").replace("#include <clipping_planes_fragment>", `#include <clipping_planes_fragment>
  if (uLeave > 0.004) {
    const float leaveDoor[16] = float[16](0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0);
    int leaveI = int(mod(gl_FragCoord.x, 4.0)) + 4 * int(mod(gl_FragCoord.y, 4.0));
    if ((leaveDoor[leaveI] + 0.5) / 16.0 >= 1.0 - uLeave) discard;
  }`);
  };
  m.customProgramCacheKey = () => key() + "|fang-leave";
  m.needsUpdate = true;
  return m;
}

/** A copy of `m` with its own door `u`: the same program, so it never compiles on a frame. */
export function leavingMaterial(m: THREE.Material, u: LeaveU): THREE.Material {
  const t = m.clone();
  t.onBeforeCompile = (sh, r) => { m.onBeforeCompile.call(m, sh, r); Object.assign(sh.uniforms, u); };
  t.customProgramCacheKey = () => m.customProgramCacheKey();
  return t;
}

type Worn = THREE.Material | THREE.Material[];
/** One figure's way out: the copies it wears meanwhile (made once, again only when it wears something else by then). */
export interface Leaving { u: LeaveU; on: boolean; worn: { mesh: THREE.Mesh; own: Worn; copy: Worn }[] }

const list = (m: Worn) => (Array.isArray(m) ? m : [m]);

/** The next frame of a figure without a row: true while it is still drawn. Copies go in `mats` (its owner frees them). */
export function leaveStep(a: { root: THREE.Object3D; leave?: Leaving; mats: THREE.Material[] }, dt: number): boolean {
  let l = a.leave;
  if (!l?.on) {
    let same = !!l;
    const meshes: THREE.Mesh[] = [];
    a.root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && list(m.material).every((x) => x.userData.fangLeave)) meshes.push(m); });
    if (l) same = l.worn.length === meshes.length && l.worn.every((w, i) => w.mesh === meshes[i] && w.own === meshes[i].material);
    if (!l || !same) {
      const u: LeaveU = { uLeave: { value: 0 } }, done = new Map<THREE.Material, THREE.Material>();
      const one = (x: THREE.Material) => { let c = done.get(x); if (!c) { c = leavingMaterial(x, u); done.set(x, c); a.mats.push(c); } return c; };
      l = a.leave = { u, on: false, worn: meshes.map((mesh) => ({ mesh, own: mesh.material, copy: Array.isArray(mesh.material) ? mesh.material.map(one) : one(mesh.material) })) };
    }
    l.on = true;
    l.u.uLeave.value = 0;
    for (const w of l.worn) w.mesh.material = w.copy;
  }
  l.u.uLeave.value = Math.min(1, l.u.uLeave.value + dt / LEAVE_S);
  if (l.u.uLeave.value < 1) return true;
  leaveEnd(a);
  return false;
}

/** It is gone, or its row is back: its own materials again. */
export function leaveEnd(a: { leave?: Leaving }): void {
  if (!a.leave?.on) return;
  a.leave.on = false;
  for (const w of a.leave.worn) w.mesh.material = w.own;
}
