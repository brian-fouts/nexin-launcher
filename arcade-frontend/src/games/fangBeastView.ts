// Of Fire and Fang step 8 (verify round 1): the bear, boar and wolf rows drawn with the artist's procedural-animals
// bakes (public/models/fang/fang-<kind>.animal, looks in art/fangBeasts.ts). They are never loaded as private-art .glb
// files (those don't exist): `beastUrl` is the only address a creature asks for.
import * as THREE from "three";
import { Beast, type BeastKind, type BeastLook } from "../art/fangBeasts";
import { isBody, isDrained, toScene, yawOf, type UnitRow } from "./fangLogic";

const KIND_BEAST: Record<number, BeastKind> = { 7: "bear", 8: "boar", 9: "wolf" };
/** The bake a creature row wears (null: not a creature). */
export const beastOf = (kind: number): BeastKind | null => KIND_BEAST[kind] ?? null;
/** The look a creature row shows: a drained carcass, enchanted (the view's "en", K2) or plain. */
export const beastLook = (u: UnitRow, en: ReadonlySet<number>): BeastLook => isDrained(u.state) ? "drained" : en.has(u.uid) ? "enchanted" : "plain";

type One = { kind: BeastKind; beast: Beast | null; last: THREE.Vector3; seen: boolean };

export class FangBeastView {
  readonly group = new THREE.Group();
  private ones = new Map<number, One>();
  private dead = false;

  constructor(private ground: (x: number, y: number) => number) {}

  /** Every creature row this frame: made on first sight (async), moved, its look set; gone rows are dropped. */
  update(units: readonly UnitRow[], dt: number, en: ReadonlySet<number>) {
    for (const o of this.ones.values()) o.seen = false;
    for (const u of units) {
      const kind = beastOf(u.kind);
      if (!kind) continue;
      let o = this.ones.get(u.uid);
      if (!o || o.kind !== kind) { if (o) this.drop(u.uid); o = this.make(u, kind); }
      o.seen = true;
      const b = o.beast;
      if (!b) continue;
      const [sx, sz] = toScene(u.x, u.y);
      const at = new THREE.Vector3(sx, this.ground(u.x, u.y), sz);
      const v = isBody(u.state) ? new THREE.Vector3() : at.clone().sub(o.last).divideScalar(Math.max(dt, 1e-3));
      o.last.copy(at);
      b.animal.follow(at, v, { heading: yawOf(u.a) });
      const look = beastLook(u, en);
      if (b.look !== look) b.set(look);
      b.update(dt);
      b.animal.update(dt);
    }
    for (const [uid, o] of this.ones) if (!o.seen) this.drop(uid);
  }

  private make(u: UnitRow, kind: BeastKind): One {
    const [sx, sz] = toScene(u.x, u.y);
    const o: One = { kind, beast: null, last: new THREE.Vector3(sx, this.ground(u.x, u.y), sz), seen: true };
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
