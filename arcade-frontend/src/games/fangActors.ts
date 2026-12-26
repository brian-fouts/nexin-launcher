// Of Fire and Fang actor pool and dye cache (cto R4 / A1 / A2). A unit that leaves sight keeps its clone, hidden
// (visible = false: it neither draws nor casts); coming back shows the same clone again. Dyed materials are made once
// per colour (<= 12 seats + the villagers' dye) and shared by every actor wearing it; they live as long as the scene.
// No WebGL here: fangActors.test.ts drives it with plain three objects.
import * as THREE from "three";
import { dyeMaterials } from "../art/characterDye";

/** One material set per dye colour: the template material -> its dyed clone. */
export class DyeCache {
  private byColour = new Map<string, Map<THREE.Material, THREE.Material>>();
  /** Dyes `root` (a clone of a template model: its materials are the template's) in `css`, sharing the clones. */
  apply(root: THREE.Object3D, css: string) {
    let done = this.byColour.get(css);
    if (!done) { done = new Map(); this.byColour.set(css, done); }
    dyeMaterials(root, css, done);
  }
  /** Every dyed material made so far (tests; the scene disposes them at the end). */
  materials(): THREE.Material[] { return [...this.byColour.values()].flatMap((m) => [...m.values()]); }
  dispose() { this.materials().forEach((m) => m.dispose()); this.byColour.clear(); }
}

export interface Pooled { root: THREE.Object3D; seen: number }

/** Actors by unit id, made once and kept: `sweep(frame)` hides those not seen this frame and reports whether any
 *  actor changed visibility (a shadow caster change). */
export class ActorPool<A extends Pooled> {
  readonly all = new Map<number, A>();
  made = 0;
  get(uid: number, make: () => A | null): A | null {
    let a = this.all.get(uid);
    if (!a) {
      a = make() ?? undefined;
      if (!a) return null;
      this.made++;
      this.all.set(uid, a);
    }
    return a;
  }
  /** Marks `a` seen in `frame` and shows it; true when it was hidden. */
  show(a: A, frame: number): boolean {
    a.seen = frame;
    if (a.root.visible) return false;
    a.root.visible = true;
    return true;
  }
  /** `leaving`: true while an unseen one is still on its way out (fangLeave): it is hidden once that is over. */
  sweep(frame: number, leaving?: (uid: number, a: A) => boolean): boolean {
    let changed = false;
    for (const [uid, a] of this.all) if (a.seen !== frame && a.root.visible && !leaving?.(uid, a)) { a.root.visible = false; changed = true; }
    return changed;
  }
  /** Drops one actor for good (a hero whose seat colour changed: re-made next frame). */
  drop(uid: number, onDrop: (a: A) => void) {
    const a = this.all.get(uid);
    if (!a) return;
    onDrop(a);
    this.all.delete(uid);
  }
}
