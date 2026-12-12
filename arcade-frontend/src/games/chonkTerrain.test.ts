import { describe, expect, it } from "vitest";
import { fogKey, terrainKey } from "./chonkTerrain";
import { riverMud, rockShadow } from "./chonkArt";

const MAP = { w: 1360, h: 630, river: [530, 830] as [number, number], rocks: [[387, 0, 50, 132]] as [number, number, number, number][] };

describe("chonk cached layers (tech C25: no per-frame full-map rebuild)", () => {
  it("rebuilds the terrain only when the map, its density or the textures change", () => {
    const k = terrainKey(MAP, 1.26, true);
    expect(terrainKey({ ...MAP }, 1.26, true)).toBe(k); // a new snapshot of the same map: reuse
    expect(terrainKey(MAP, 0.69, true)).not.toBe(k); // window resized
    expect(terrainKey(MAP, 1.26, false)).not.toBe(k); // textures not in yet
    expect(terrainKey({ ...MAP, rocks: [] }, 1.26, true)).not.toBe(k);
  });

  it("reuses the fog until the eye moves a few units", () => {
    const e: [number, number] = [400, 300];
    const k = fogKey(e, 4, [830, 1360], 630, 1);
    expect(fogKey([401, 300.5], 4, [830, 1360], 630, 1)).toBe(k);
    expect(fogKey([412, 300], 4, [830, 1360], 630, 1)).not.toBe(k);
  });
});

describe("chonk art scales with the map (docs/art/chonk-sticks.md)", () => {
  it("mud edges are ~0.2 x the river width, no fixed cap", () => {
    expect(riverMud(300)).toBeCloseTo(60);
    expect(riverMud(120)).toBeCloseTo(24);
  });

  it("rock shadows scale with the rock, same down-right sun", () => {
    const [ax, ay] = rockShadow(60, 70), [bx] = rockShadow(120, 140);
    expect(bx / ax).toBeCloseTo(2);
    expect(ax / ay).toBeCloseTo(7 / 9, 1);
    expect(ay).toBeGreaterThan(7); // a ~60 u rock casts about the old [7, 9]
  });
});

describe("chonk metre constant (art brief: Scale)", () => {
  it("is set once from the orc and keeps the river a real obstacle", async () => {
    const { M, BASE_R, orcHeight } = await import("./chonkOrcsLogic");
    expect(orcHeight(BASE_R) / M).toBeCloseTo(2.2);
    expect(M).toBeCloseTo(45);
    expect(300).toBeGreaterThan(3 * 2 * BASE_R); // RIVER_W wider than three chonk-0 orcs side by side
    expect(256 / M).toBeGreaterThan(4); // the grass repeat (GRASS 256 u) in metres: ~5.7 m, recorded for art review
  });
});
