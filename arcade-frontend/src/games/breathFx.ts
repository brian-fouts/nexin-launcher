// Dragon breath with Tower Defense's own fire (owner: "the dragon fire in castle fight is awful. it should look more
// like it does in tower defense ... the fire on the castle looks good"): TD's flame jet from the dragon to where it
// lands (its frost variant for ice dragons) and TD's burning-ground tongues (the castle's fire) on the spot it hits.
import * as THREE from "three";
import { FlameJets, PuddleFires } from "../td/render/flame";
import { breathJets, type Breath } from "./breathFxLogic";

export class BreathFx {
  readonly group = new THREE.Group();
  private jets = new FlameJets();
  private fires = new PuddleFires(240);

  constructor() { this.group.add(this.jets.group, this.fires.mesh); }

  /** This frame's breaths (world x/z); `t` seconds of clock, `dt` the frame time. */
  update(list: Breath[], t: number, dt: number) {
    const { jets, fires } = breathJets(list);
    this.jets.update(jets, t, dt);
    this.fires.update(fires, t);
  }
}

/** The fire dragon's upper teeth (European Dragon rig; ThroatGlows' mouth bone). */
const MOUTH = /^DEF-?Teeth_?Top/;

/** Puts flying dragons' breaths (those with a mouth height `y`) on the real mouth bone of the dragon drawn nearest
 *  (within `near` world units), so the jet leaves its jaws as it flaps; others keep their estimate (DRAGON_MOUTH). */
export class MouthSnap {
  private bones = new WeakMap<THREE.Object3D, THREE.Object3D | null>();
  private v = new THREE.Vector3();

  constructor(private readonly near = 80) {}

  snap(list: Breath[], dragons: THREE.Object3D[]) {
    for (const b of list) {
      if (b.y === undefined) continue;
      let root: THREE.Object3D | null = null, best = this.near;
      for (const r of dragons) {
        const d = Math.hypot(r.position.x - b.x, r.position.z - b.z);
        if (r.visible && d < best) { best = d; root = r; }
      }
      if (!root) continue;
      let bone = this.bones.get(root);
      if (bone === undefined) {
        bone = null;
        root.traverse((o) => { if (!bone && MOUTH.test(o.name)) bone = o; });
        this.bones.set(root, bone);
      }
      if (!bone) continue;
      bone.getWorldPosition(this.v); // brings just its chain up to date
      b.x = this.v.x; b.y = this.v.y; b.z = this.v.z;
    }
  }
}
