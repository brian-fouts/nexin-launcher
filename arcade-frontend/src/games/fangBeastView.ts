// Of Fire and Fang step 8 (verify round 1): the bear, boar and wolf rows drawn with the artist's procedural-animals
// bakes (public/models/fang/fang-<kind>.animal, looks in art/fangBeasts.ts). They are never loaded as private-art .glb
// files (those don't exist): `beastUrl` is the only address a creature asks for.
import * as THREE from "three";
import { Beast, type BeastKind, type BeastLook } from "../art/fangBeasts";
import { AnimFsm } from "../art/animGraph";
import { GRAPHS, STEP, animStep, beastWant } from "./fangAnim";
import { OwnLights } from "./fangOwnLights";
import { STATE, isBody, isDrained, toScene, yawOf, type UnitRow } from "./fangLogic";

const NO_GAPS = new Uint8Array(GRAPHS.beast.n);

const KIND_BEAST: Record<number, BeastKind> = { 7: "bear", 8: "boar", 9: "wolf" };
/** The bake a creature row wears (null: not a creature). */
export const beastOf = (kind: number): BeastKind | null => KIND_BEAST[kind] ?? null;
/** The look a creature row shows: a drained carcass, enchanted (the view's "en", K2) or plain. */
export const beastLook = (u: UnitRow, en: ReadonlySet<number>): BeastLook => isDrained(u.state) ? "drained" : en.has(u.uid) ? "enchanted" : "plain";

/** AS4: what a creature's FSM state asks of its Beast this frame (art 8.2): die once (at once to the end pose when it
 *  snapped there: first seen as a body), hook / swipe again each time the last attack ends (melee range: the clips stay
 *  in place), else nothing (the library picks stand / the gait from the velocity). A body never stands up again: a row
 *  alive after dead is a new life (the view re-makes the creature, a snap). Pure (tests). */
export function beastCall(state: string, changed: boolean, snapped: boolean, dead: boolean, action: string | null): "die" | "die-now" | "attack" | null {
  if (state === "death") return dead ? null : snapped ? "die-now" : "die";
  return state === "attack" && (changed || !action) ? "attack" : null;
}

/** cto RV4 (F1): a creature is animated only inside the camera frustum + this margin (NDC), ... */
export const VIEW_MARGIN = 1.1;
/** ... and at FAR_HZ past FAR_M from the player (the follow camera's look point). */
export const FAR_M = 60;
export const FAR_HZ = 15;

/** Animate this frame? `ndc`: the creature's projected position; `far2`: squared metres from the look point; `acc`: the
 *  seconds since its last update (with this frame's dt). Pure: the vitest pins the frustum + 10% and the 15 Hz rule. */
export function animateNow(ndc: THREE.Vector3, far2: number, acc: number): "off" | "wait" | "go" {
  if (Math.abs(ndc.x) > VIEW_MARGIN || Math.abs(ndc.y) > VIEW_MARGIN || ndc.z < -1 || ndc.z > 1) return "off";
  return far2 > FAR_M * FAR_M && acc < 1 / FAR_HZ - 1e-6 ? "wait" : "go";
}

/** Its own copy of the point lights (LS-R13): here, not in art/fangBeasts.ts, which the Menagerie shares. */
function ownLights(b: Beast): OwnLights {
  const base = b.animal.object.getObjectByName("base") as THREE.Mesh;
  return new OwnLights(base, base.material as THREE.ShaderMaterial);
}

/** A creature's own vectors (made once with it, never per frame: cto RV4 / A1). */
type One = { kind: BeastKind; beast: Beast | null; own?: OwnLights; last: THREE.Vector3; at: THREE.Vector3; v: THREE.Vector3; acc: number; seen: boolean; dead: boolean; fsm: AnimFsm; n: number };
const NDC = new THREE.Vector3();
const ZERO = new THREE.Vector3();
const SCENE_XZ: [number, number] = [0, 0];

export class FangBeastView {
  readonly group = new THREE.Group();
  private ones = new Map<number, One>();
  private dead = false;

  constructor(private ground: (x: number, y: number) => number) {}

  /** Every creature row this frame: made on first sight (async), moved, its look set; gone rows are dropped. With a
   *  camera, only those in its frustum + 10% animate (the rest hide), at 15 Hz past 60 m from `focus` (RV4). `cut`: does a
   *  building stand between point light i (of `lights`) and the map spot (x, y)? */
  update(units: readonly UnitRow[], dt: number, en: ReadonlySet<number>, camera?: THREE.Camera, focus?: THREE.Vector3,
    cut?: (i: number, x: number, y: number) => boolean, lights = 0) {
    for (const o of this.ones.values()) o.seen = false;
    for (const u of units) {
      const kind = beastOf(u.kind);
      if (!kind) continue;
      let o = this.ones.get(u.uid);
      if (!o || o.kind !== kind || (o.dead && !isBody(u.state))) { if (o) this.drop(u.uid); o = this.make(u, kind); } // AS4: no dead -> stand edge
      o.seen = true;
      const b = o.beast;
      if (!b) continue;
      const sp = toScene(u.x, u.y, SCENE_XZ); // A1: scratch pair
      const at = o.at.set(sp[0], this.ground(u.x, u.y), sp[1]);
      const look = beastLook(u, en);
      if (b.look !== look) b.set(look);
      if (cut && lights) {
        const first = !o.own;
        (o.own ??= ownLights(b)).step(cut, u.x, u.y, lights, first ? 0 : dt);
      }
      o.acc += dt;
      if (camera) {
        const when = animateNow(NDC.copy(at).project(camera), focus ? at.distanceToSquared(focus) : 0, o.acc);
        b.animal.object.visible = when !== "off";
        if (when === "off") { o.last.copy(at); o.acc = 0; o.fsm.forget(); continue; } // out of view: no mixer, no FSM (F1: snaps on re-entry)
        if (when === "wait") continue;
      }
      // AS4: the row is the goal on the beast graph (a death never waits; first sight snaps: K1)
      const action = b.animal.state.action;
      const s = animStep(o.fsm, NO_GAPS, o.n++, beastWant(isBody(u.state), u.state === STATE.attacking, u.state === STATE.moving),
        performance.now() / 1000, 1, u.state === STATE.moving, 0, !action);
      const call = beastCall(GRAPHS.beast.names[s], o.fsm.changed, STEP.snapped, o.dead, action);
      if (call === "die" || call === "die-now") { o.dead = true; b.die(call === "die-now"); }
      else if (call === "attack") void b.animal.play("attack");
      const step = o.acc;
      o.acc = 0;
      const v = isBody(u.state) ? o.v.copy(ZERO) : o.v.copy(at).sub(o.last).divideScalar(Math.max(step, 1e-3));
      o.last.copy(at);
      b.animal.follow(at, v, { heading: yawOf(u.a) });
      b.update(step);
      b.animal.update(step);
    }
    for (const [uid, o] of this.ones) if (!o.seen) this.drop(uid);
  }

  private make(u: UnitRow, kind: BeastKind): One {
    const [sx, sz] = toScene(u.x, u.y);
    const o: One = { kind, beast: null, last: new THREE.Vector3(sx, this.ground(u.x, u.y), sz), at: new THREE.Vector3(), v: new THREE.Vector3(), acc: 0, seen: true, dead: false, fsm: new AnimFsm(GRAPHS.beast), n: 0 };
    this.ones.set(u.uid, o);
    Beast.create(kind, { position: o.last.clone(), heading: yawOf(u.a), ground: (x, z) => this.ground(x, -z) }).then((b) => {
      if (this.dead || this.ones.get(u.uid) !== o) { b.dispose(); return; }
      b.animal.object.traverse((m) => { if ((m as THREE.Mesh).isMesh) { m.castShadow = true; m.receiveShadow = true; } });
      o.beast = b;
      this.group.add(b.animal.object);
    }).catch(() => { /* not drawn rather than a stand-in (art rule: never a grey box) */ });
    return o;
  }

  private drop(uid: number) {
    const o = this.ones.get(uid);
    if (!o) return;
    if (o.beast) { o.beast.animal.object.removeFromParent(); o.beast.dispose(); }
    this.ones.delete(uid);
  }

  dispose() {
    this.dead = true;
    for (const uid of [...this.ones.keys()]) this.drop(uid);
  }
}
