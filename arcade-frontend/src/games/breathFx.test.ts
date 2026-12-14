import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { MouthSnap } from "./breathFx";

// art-director, L5 round 2: the jet must leave the head this very frame, wherever the clip has just put it
describe("MouthSnap reads the mouth bone as posed this frame", () => {
  function dragon() {
    const root = new THREE.Group(); root.position.set(100, 40, 200);
    const neck = new THREE.Bone(); neck.name = "DEF-neck004_012"; neck.position.set(0, 50, 0); root.add(neck);
    const teeth = new THREE.Bone(); teeth.name = "DEF-Teeth_Top_013"; teeth.position.set(10, 20, 0); neck.add(teeth);
    root.updateMatrixWorld(true);
    return { root, neck };
  }
  const breath = () => ({ id: 1, x: 123, z: 200, y: 170, x2: 100, z2: 296, frost: false, p: 0.5, r: 40 });

  it("puts the breath on the teeth bone", () => {
    const { root } = dragon(), b = breath();
    new MouthSnap().snap([b], [root]);
    expect([b.x, b.y, b.z]).toEqual([110, 110, 200]);
  });

  it("after the mixer moved the bones (no updateMatrixWorld yet), it reads the new pose, not last frame's", () => {
    const { root, neck } = dragon(), snap = new MouthSnap(), b0 = breath();
    snap.snap([b0], [root]); // caches the bone
    neck.position.set(0, 20, 0); neck.rotation.z = Math.PI / 2; // what a mixer update does: local transforms only
    const b = breath();
    snap.snap([b], [root]);
    expect(b.x).toBeCloseTo(100 - 20);
    expect(b.y).toBeCloseTo(40 + 20 + 10);
  });

  it("breaths without a mouth height (Castle Squabble's) and far dragons are left alone", () => {
    const { root } = dragon(), b = { ...breath(), y: undefined }, far = { ...breath(), x: 900 };
    new MouthSnap().snap([b, far], [root]);
    expect(b.x).toBe(123);
    expect(far.x).toBe(900);
  });
});
