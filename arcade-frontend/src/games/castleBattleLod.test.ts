import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { battleMask } from "./castleVat";
import { battleUrl } from "./castleUnits";
import { battleOf } from "../td/render/horde";

// OW13-14 battle LODs (docs/art/castle-squabble.md step 10): one merged mesh per kind, its per-vertex _MASK
// (x armour, y team paint, z metalness, w roughness) and the finished-character marker loadCharacter trusts.
describe("battle LOD mask", () => {
  const mesh = (vals: number[] | null, n = 3) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    if (vals) g.setAttribute("_mask", new THREE.BufferAttribute(new Float32Array(vals), 4));
    return new THREE.Mesh(g);
  };
  it("splits _MASK into armour, paint, metalness and roughness, in mesh order", () => {
    const a = mesh([1, 0, 0.5, 0.25, 0, 1, 0, 1, 0, 0, 1, 0.5]), b = mesh([1, 1, 1, 1], 1);
    const m = battleMask([a, b])!;
    expect(Array.from(m.x)).toEqual([1, 0, 0, 1]);
    expect(Array.from(m.y)).toEqual([0, 1, 0, 1]);
    expect(Array.from(m.z)).toEqual([0.5, 0, 1, 1]);
    expect(Array.from(m.w)).toEqual([0.25, 1, 0.5, 1]);
  });
  it("is absent unless every mesh has one (a game LOD: castleVat's own armour mask)", () => {
    expect(battleMask([mesh(null)])).toBeNull();
    expect(battleMask([mesh([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]), mesh(null)])).toBeNull();
    expect(battleMask([])).toBeNull();
  });
});

describe("battle LOD files", () => {
  it("live next to the characters, one per model", () => {
    expect(battleUrl("warrok")).toBe("/art/characters/battle/warrok-battle.glb");
  });
  it("are recognised by the root's battle extras (unit height kept)", () => {
    const scene = new THREE.Group(), inner = new THREE.Group();
    scene.add(inner);
    expect(battleOf(scene)).toBeNull();
    inner.userData.battle = { unit: 237.7, model: "warrok", kind: "footman" };
    expect(battleOf(scene)).toEqual({ unit: 237.7 });
    inner.userData.battle = { unit: 0 };
    expect(battleOf(scene)).toBeNull();
  });
});
