import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { FX_TUNED_PX, castleBurning, castleNeedsRender, castleStage, fxPointScale, spriteSize, type CastleLook } from "./castleLook";
import { drawn, mergeStatic } from "./castleMerge";

describe("castle smoke and fire at every zoom (bug: dark square hiding the castle at the whole-map zoom)", () => {
  it("keeps the tuned scale at the game zoom and scales with the sprite", () => {
    expect(fxPointScale(FX_TUNED_PX)).toBe(600);
    expect(fxPointScale(148) / 148).toBeCloseTo(fxPointScale(283) / 283); // same size against the castle
    expect(fxPointScale(148)).toBeLessThan(320);
  });
});

describe("castle look", () => {
  it("crumbles in stages as health drops", () => {
    expect(castleStage(1)).toBe(0);
    expect(castleStage(0.7)).toBe(1);
    expect(castleStage(0.5)).toBe(2);
    expect(castleStage(0.3)).toBe(3);
    expect(castleStage(0.1)).toBe(4);
    expect(castleStage(0)).toBe(4);
    for (let f = 0; f < 1; f += 0.05) expect(castleStage(f)).toBeGreaterThanOrEqual(castleStage(f + 0.05));
  });
  it("burns near the end only", () => {
    expect(castleBurning(1)).toBe(false);
    expect(castleBurning(0.3)).toBe(false);
    expect(castleBurning(0.2)).toBe(true);
  });
  it("draws the castle a bit bigger than the old square (room for towers and smoke)", () => {
    expect(spriteSize(60)).toBeGreaterThan(120);
    expect(spriteSize(60)).toBeLessThan(300);
  });
});

describe("castle re-render (P3)", () => {
  const run = (look: Omit<CastleLook, "t">, frames: number, dt: number) => {
    let prev: CastleLook | null = null, n = 0;
    for (let i = 0; i < frames; i++) {
      const now = i * dt;
      if (castleNeedsRender(prev, look, now)) { n++; prev = { ...look, t: now }; }
    }
    return n;
  };
  it("an unchanged intact castle renders once in 60 frames", () => {
    expect(run({ stage: 0, burning: false, color: "#d62828", px: 256 }, 60, 1000 / 60)).toBe(1);
    expect(run({ stage: 1, burning: false, color: "#d62828", px: 256 }, 60, 1000 / 60)).toBe(1);
  });
  it("a burning castle renders at most 10 times a second", () => {
    const n = run({ stage: 4, burning: true, color: "#d62828", px: 256 }, 60, 1000 / 60);
    expect(n).toBeGreaterThanOrEqual(9);
    expect(n).toBeLessThanOrEqual(10);
    expect(run({ stage: 4, burning: true, color: "#d62828", px: 256 }, 240, 1000 / 240)).toBeLessThanOrEqual(10);
  });
  it("re-renders on a new stage, burning flag, colour or size", () => {
    const a = { stage: 0, burning: false, color: "#d62828", px: 256, t: 0 };
    expect(castleNeedsRender(a, { ...a }, 5)).toBe(false);
    expect(castleNeedsRender(a, { ...a, stage: 1 }, 5)).toBe(true);
    expect(castleNeedsRender(a, { ...a, burning: true }, 5)).toBe(true);
    expect(castleNeedsRender(a, { ...a, color: "#2f6fdf" }, 5)).toBe(true);
    expect(castleNeedsRender(a, { ...a, px: 384 }, 5)).toBe(true);
    expect(castleNeedsRender(null, a, 0)).toBe(true);
  });
});

describe("castle static merge (P3)", () => {
  it("one mesh per look, hidden pieces left out, world transforms baked in", () => {
    const stone = new THREE.MeshStandardMaterial({ color: "#b3aa98" }), stone2 = stone.clone(), dark = new THREE.MeshStandardMaterial({ color: "#8a8273" });
    const root = new THREE.Group();
    root.rotation.y = Math.PI / 2;
    const a = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), stone); a.position.set(5, 0, 0);
    const b = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), stone2);
    const c = new THREE.Mesh(new THREE.DodecahedronGeometry(1), dark);
    const hidden = new THREE.Group(); hidden.visible = false;
    hidden.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), stone));
    root.add(a, b, c, hidden, new THREE.InstancedMesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial(), 4));
    const { meshes, sources } = mergeStatic(root);
    expect(sources).toHaveLength(4); // not the instanced fire
    expect(meshes).toHaveLength(2); // stone (a + b: same look) and dark stone
    const st = meshes.find((m) => m.material === stone)!;
    expect(st.geometry.attributes.position.count).toBe(72); // two boxes, non-indexed
    st.geometry.computeBoundingBox();
    expect(st.geometry.boundingBox!.min.z).toBeLessThan(-4); // (5, 0, 0) turned a quarter round y: z = -5
    expect(st.geometry.attributes.aPaint).toBeTruthy();
  });
  it("kit pieces with their own copy of the same colour map merge into one", () => {
    const tex = () => { const t = new THREE.Texture({ width: 512, height: 512 } as any); t.name = "colormap"; return t; };
    const root = new THREE.Group();
    for (let i = 0; i < 5; i++) root.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ map: tex() })));
    const other = tex(); other.name = "rock";
    root.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ map: other })));
    expect(mergeStatic(root).meshes).toHaveLength(2);
  });
  it("a split kit piece keeps only its draw range", () => {
    const g = new THREE.BoxGeometry(1, 1, 1);
    g.setDrawRange(6, 12);
    expect(drawn(g).attributes.position.count).toBe(12);
  });
});
