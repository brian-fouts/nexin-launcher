import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { battleBlue, battleMask } from "./castleVat";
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

describe("battle LOD material extras", () => {
  it("the normal atlas' blue is the roughness only when the file says so and it has a normal map", () => {
    const m = new THREE.MeshStandardMaterial();
    expect(battleBlue(m, true)).toBeNull();
    m.userData.battleRough = 1;
    expect(battleBlue(m, true)).toBe("rough");
    expect(battleBlue(m, false)).toBeNull();
  });
  it("a one-sided part of a two-sided merge carries a negative roughness (its back faces culled), still split per vertex", () => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(3), 3));
    g.setAttribute("_mask", new THREE.BufferAttribute(new Float32Array([0, 0, 0, -0.8]), 4));
    expect(battleMask([new THREE.Mesh(g)])!.w[0]).toBeCloseTo(-0.8);
  });
});

// OW13 (docs/tech/open-work-2026-12-14.md): the game draws the battle LODs; the A/B review pages ask for the game LODs
describe("which LOD the game draws", () => {
  it("battle LODs unless the page asks for lod=game", async () => {
    const { useBattleLods } = await import("./castleUnits");
    expect(useBattleLods("")).toBe(true);
    expect(useBattleLods("?bench=1&zoom=game")).toBe(true);
    expect(useBattleLods("?bench=1&lod=game")).toBe(false);
  });
});

// OW13: effects drawn through the units' renderer (wagon spin blur, dragon breath) count as fx, not units
describe("perfFx", () => {
  it("moves exactly the draws the tagged effects made from their group to fx", async () => {
    const g = globalThis as unknown as { window?: unknown };
    g.window ??= globalThis; // (node test environment: the counters publish on window)
    const perf = await import("./castlePerf");
    perf.perfOn(true);
    const info = { autoReset: true, render: { calls: 0, triangles: 0 }, reset() { this.render.calls = 0; } };
    const r = { info } as unknown as Parameters<typeof perf.perfRenderer>[0];
    perf.perfRenderer(r, "units");
    const fx = new THREE.Group(), blur = new THREE.InstancedMesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial(), 4), sparks = new THREE.Points();
    fx.add(blur, sparks);
    perf.perfFx(fx, "units");
    const draw = (o: THREE.Object3D, n: number) => { o.onBeforeRender(r as never, null as never, null as never, null as never, null as never, null as never); info.render.calls += n; o.onAfterRender(r as never, null as never, null as never, null as never, null as never, null as never); };
    info.render.calls = 7; // the unit kinds and the wagon
    draw(blur, 1); draw(sparks, 1);
    draw(blur, 0); // (an empty InstancedMesh: the callbacks, no draw)
    perf.perfFrame();
    const p = (window as unknown as { __castlePerf: { groupCalls: Record<string, number> } }).__castlePerf;
    expect(p.groupCalls.units).toBe(7);
    expect(p.groupCalls.fx).toBe(2);
    perf.perfFx(fx, "units"); // (tagging again does not count twice)
    draw(blur, 1); perf.perfFrame();
    perf.perfDropRenderer(r);
    perf.perfOn(false);
  });
});
