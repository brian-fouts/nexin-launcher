// Of Fire and Fang UD1 (UD-R2): on a view wider than the server's shape (a phone, a 32:9 screen) a townsperson can lose its
// row while its figure is still on screen. The figure then goes within LEAVE_S through a screen door, never at once. Its
// materials learn the door when the figure is made, so the copies a leaving one wears need no new shader program. One that
// comes into view gets the same door the other way round (a body at the edge of a phone's view no longer pops in whole).
import * as THREE from "three";
import { withLook } from "../art/fangBodyShader";

/** Seconds a figure takes to go once its row is gone. */
export const LEAVE_S = 0.2;
export type LeaveU = { uLeave: { value: number } };
const SOLID: LeaveU = { uLeave: { value: 0 } };

/** Teaches `m` the door (once): uLeave 0 solid .. 1 gone. Keeps the material's own onBeforeCompile. */
export function addLeave(m: THREE.Material): THREE.Material {
  if (m.userData.fangLeave) return m;
  m.userData.fangLeave = true;
  const prev = m.onBeforeCompile.bind(m), key = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (sh, r) => { prev(sh, r); Object.assign(sh.uniforms, SOLID); leaveShader(sh); };
  m.customProgramCacheKey = () => key() + "|fang-leave";
  m.needsUpdate = true;
  return m;
}

export function leaveShader(sh: { fragmentShader: string }) {
  sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uLeave;").replace("#include <clipping_planes_fragment>", `#include <clipping_planes_fragment>
  if (uLeave > 0.004) {
    const float leaveDoor[16] = float[16](0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0);
    int leaveI = int(mod(gl_FragCoord.x, 4.0)) + 4 * int(mod(gl_FragCoord.y, 4.0));
    if ((leaveDoor[leaveI] + 0.5) / 16.0 >= 1.0 - uLeave) discard;
  }`);
}

/** A copy of `m` with its own door `u`: the same program, so it never compiles on a frame. */
export function leavingMaterial(m: THREE.Material, u: LeaveU): THREE.Material {
  const own = withLook(m, u);
  if (own) return own;
  const t = m.clone();
  t.onBeforeCompile = (sh, r) => { m.onBeforeCompile.call(m, sh, r); Object.assign(sh.uniforms, u); };
  t.customProgramCacheKey = () => m.customProgramCacheKey();
  return t;
}

type Worn = THREE.Material | THREE.Material[];
/** One figure's way out, or in (`in`): the copies it wears meanwhile (made once, again only when it wears something else by then). */
export interface Leaving { u: LeaveU; on: boolean; in: boolean; worn: { mesh: THREE.Mesh; own: Worn; copy: Worn }[] }
interface Faded { root: THREE.Object3D; leave?: Leaving; enter?: number; mats: THREE.Material[] }

const list = (m: Worn) => (Array.isArray(m) ? m : [m]);

/** Puts its copies on, the door at `from`. */
function wear(a: Faded, from: number): Leaving {
  let l = a.leave;
  const meshes: THREE.Mesh[] = [];
  a.root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && list(m.material).every((x) => x.userData.fangLeave)) meshes.push(m); });
  if (!l || l.worn.length !== meshes.length || !l.worn.every((w, i) => w.mesh === meshes[i] && w.own === meshes[i].material)) {
    const u: LeaveU = { uLeave: { value: 0 } }, done = new Map<THREE.Material, THREE.Material>();
    const one = (x: THREE.Material) => { let c = done.get(x); if (!c) { c = leavingMaterial(x, u); done.set(x, c); a.mats.push(c); } return c; };
    l = a.leave = { u, on: false, in: false, worn: meshes.map((mesh) => ({ mesh, own: mesh.material, copy: Array.isArray(mesh.material) ? mesh.material.map(one) : one(mesh.material) })) };
  }
  l.on = true;
  l.u.uLeave.value = from;
  for (const w of l.worn) w.mesh.material = w.copy;
  return l;
}
/** The next frame of a figure without a row: true while it is still drawn. Copies go in `mats` (its owner frees them). */
export function leaveStep(a: Faded, dt: number): boolean {
  const at = a.leave?.on ? a.leave.u.uLeave.value : 0; // gone again on its way in: from there
  if (a.leave?.on && !a.leave.worn.every((w) => w.mesh.material === w.copy)) leaveEnd(a); // a body got its drained materials meanwhile
  const l = a.leave?.on ? a.leave : wear(a, at);
  l.in = false;
  l.u.uLeave.value = Math.min(1, l.u.uLeave.value + dt / LEAVE_S);
  if (l.u.uLeave.value < 1) return true;
  leaveEnd(a);
  return false;
}

/** A figure with a row, before anything looks at its materials: in its own ones (a body's drained set is made from what it
 *  wears). `arrives`: it comes into view (Arrivals), from nothing or from where it was on its way out. */
export function enterStart(a: Faded, arrives: boolean): void {
  const l = a.leave;
  a.enter = l?.on ? (arrives || l.in ? l.u.uLeave.value : 0) : arrives ? 1 : 0;
  leaveEnd(a);
}

/** The same figure, once its frame is set: only how much of it is drawn, never where. */
export function enterStep(a: Faded, dt: number): void {
  if (!a.enter) return;
  a.enter = Math.max(0, a.enter - dt / LEAVE_S);
  if (a.enter > 0) wear(a, a.enter).in = true;
}

/** It is gone, or just there again: its own materials (or what it was given meanwhile). */
export function leaveEnd(a: { leave?: Leaving }): void {
  if (!a.leave?.on) return;
  a.leave.on = a.leave.in = false;
  for (const w of a.leave.worn) if (w.mesh.material === w.copy) w.mesh.material = w.own;
}

/** After the first view, a pause or a jump of the camera, whoever is new is just there for this long (ms). */
export const CALM_MS = 300;
const PAUSE_MS = 500, JUMP_M = 2, CROWD = 6;

/** Which townspeople came into view this frame. The first view (a match's start, a reload), a pause, a jump of the camera
 *  and more than CROWD at once are no coming into view: they are just there. A model that loads later isn't one either. */
export class Arrivals {
  private last = new Map<number, number>();
  private fresh = new Set<number>();
  private frame = 0;
  private at = NaN;
  private x = NaN;
  private z = NaN;
  private calm = Infinity;
  /** Once a frame, before the figures. `is`: whom it is for; `x`, `z`: what the camera looks at. */
  begin(units: readonly { uid: number; kind: number }[], is: (kind: number) => boolean, now: number, x: number, z: number) {
    this.frame++;
    this.fresh.clear();
    if (!units.length) { this.at = NaN; return; }
    if (!(now - this.at <= PAUSE_MS) || !(Math.hypot(x - this.x, z - this.z) <= JUMP_M)) this.calm = now + CALM_MS;
    this.at = now; this.x = x; this.z = z;
    for (const u of units) {
      if (!is(u.kind)) continue;
      if (this.last.get(u.uid) !== this.frame - 1) this.fresh.add(u.uid);
      this.last.set(u.uid, this.frame);
    }
    if (now < this.calm || this.fresh.size > CROWD) this.fresh.clear();
  }
  has(uid: number) { return this.fresh.has(uid); }
}
