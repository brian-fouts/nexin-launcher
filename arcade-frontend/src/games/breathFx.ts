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
