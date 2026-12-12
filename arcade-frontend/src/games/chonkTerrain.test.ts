import { describe, expect, it } from "vitest";
import { BEYOND_DARK, BEYOND_DESAT, fogKey, kerbOutline, kerbStones, LIP_T, terrainKey, viewWorld, type View } from "./chonkTerrain";
import { edgeNoise, foamPieces, mudEdge, riverMud, rockShadow, waterEdge } from "./chonkArt";
import { chonkFit, playArea } from "./chonkFitLogic";

const MAP = { w: 1628, h: 612, river: [540, 1088] as [number, number], rocks: [[400, 0, 46, 129]] as [number, number, number, number][] };
const V: View = { cw: 1280, ch: 435.25, s: 0.711, ox: 61, oy: 0, dpr: 2 };

describe("chonk cached layers (tech C25: no per-frame full-map rebuild)", () => {
  it("rebuilds the terrain only when the map, its density or the textures change", () => {
    const k = terrainKey(MAP, V, true);
    expect(terrainKey({ ...MAP }, { ...V }, true)).toBe(k); // a new snapshot of the same map: reuse
    expect(terrainKey(MAP, { ...V, cw: 1920, s: 1.18 }, true)).not.toBe(k); // window resized
    expect(terrainKey(MAP, V, false)).not.toBe(k); // textures not in yet
    expect(terrainKey({ ...MAP, rocks: [] }, V, true)).not.toBe(k);
  });

  it("reuses the fog until the eye moves a few units", () => {
    const e: [number, number] = [400, 300];
    const k = fogKey(e, 4, [830, 1360], 630, 1);
    expect(fogKey([401, 300.5], 4, [830, 1360], 630, 1)).toBe(k);
    expect(fogKey([412, 300], 4, [830, 1360], 630, 1)).not.toBe(k);
  });
});

describe("chonk art scales with the map (docs/art/chonk-sticks.md)", () => {
  it("the scenery covers the whole canvas round the map (review 1: every pixel is game world)", () => {
    for (const [ww, wh] of [[1280, 720], [1920, 1080]]) {
      const [cw, ch] = playArea(ww, wh), f = chonkFit(cw, ch, MAP.w, MAP.h);
      const [x0, y0, x1, y1] = viewWorld({ cw, ch, s: f.s, ox: f.ox, oy: f.oy, dpr: 1 });
      expect(x0).toBeLessThanOrEqual(0); expect(y0).toBeLessThanOrEqual(0);
      expect(x1).toBeGreaterThanOrEqual(MAP.w - 1e-6); expect(y1).toBeGreaterThanOrEqual(MAP.h - 1e-6);
      // 720: scenery behind the stalls (> the lip); 1080: past top and bottom
      if (ww === 1280) expect(-x0).toBeGreaterThan(2 * LIP_T); else expect(-y0).toBeGreaterThan(LIP_T);
    }
  });

  it("the rock kerb sits outside the play area, mixed sizes and gaps, and stops at the water (art review 2)", () => {
    const water: [number, number] = [waterEdge(MAP.river, 0, 0), waterEdge(MAP.river, 1, 0)];
    const st = kerbStones(MAP.w, MAP.h, LIP_T, water);
    for (const k of st) for (const [x, y] of kerbOutline(k)) expect(x < 0 || y < 0 || x > MAP.w || y > MAP.h).toBe(true);
    const top = st.filter((k) => k.y < 0).sort((p, q) => p.x - q.x);
    expect(top.some((k) => k.x > water[0] && k.x < water[1])).toBe(false); // no stones across the flowing water
    expect(top.length).toBeGreaterThan((MAP.w - (water[1] - water[0])) / LIP_T / 2); // still a kerb on both banks
    const sizes = top.map((k) => k.a), gaps = top.slice(1).map((k, i) => k.x - k.a - (top[i].x + top[i].a));
    expect(Math.max(...sizes) / Math.min(...sizes)).toBeGreaterThan(2);
    expect(Math.max(...gaps.filter((g) => g < 100)) - Math.min(...gaps)).toBeGreaterThan(LIP_T * 0.4);
    expect(st.filter((k) => k.x < 0).length).toBeGreaterThan(MAP.h / LIP_T / 3); // behind the stall too
  });

  it("the world past the kerb is ~30% darker and ~20% greyer", () => {
    expect(BEYOND_DARK).toBeGreaterThanOrEqual(0.25); expect(BEYOND_DARK).toBeLessThanOrEqual(0.35);
    expect(BEYOND_DESAT).toBeGreaterThanOrEqual(0.15); expect(BEYOND_DESAT).toBeLessThanOrEqual(0.25);
  });

  it("river edges are ragged noise, not one sine (art review 1)", () => {
    const xs = Array.from({ length: 200 }, (_, i) => waterEdge(MAP.river, 0, i * 3));
    const steps = xs.slice(1).map((x, i) => x - xs[i]);
    const turns = steps.slice(1).filter((d, i) => Math.sign(d) !== Math.sign(steps[i])).length;
    expect(turns).toBeGreaterThan(8); // wiggles at several scales
    const mud = riverMud(MAP.river[1] - MAP.river[0]);
    for (const x of xs) { expect(x).toBeGreaterThan(MAP.river[0] + 0.3 * mud); expect(x).toBeLessThan(MAP.river[0] + 1.05 * mud); }
    for (let y = 0; y < 600; y += 7) expect(mudEdge(MAP.river, 0, y)).toBeLessThan(waterEdge(MAP.river, 0, y)); // mud between
    expect(waterEdge(MAP.river, 0, 100) - MAP.river[0]).not.toBeCloseTo(MAP.river[1] - waterEdge(MAP.river, 1, 100), 1); // sides differ
    for (let t = 0; t < 50; t += 0.37) expect(Math.abs(edgeNoise(t, 5))).toBeLessThanOrEqual(1);
  });

  it("foam is broken pieces of uneven length, gap and alpha (art review 1)", () => {
    const p = foamPieces(0, 600, 33);
    const lens = p.map((q) => q[1]), gaps = p.slice(1).map((q, i) => q[0] - p[i][0] - p[i][1]), al = p.map((q) => q[2]);
    expect(p.length).toBeGreaterThan(8);
    expect(Math.max(...lens) / Math.min(...lens)).toBeGreaterThan(2);
    expect(Math.max(...gaps) / Math.min(...gaps)).toBeGreaterThan(2);
    expect(Math.max(...al) - Math.min(...al)).toBeGreaterThan(0.15);
  });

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

describe("chonk mud at true world scale (art review 1)", () => {
  it("one mud tile spans MUD_TILE_M metres of world, so pebbles are centimetres", async () => {
    const { MUD_TILE_M } = await import("./chonkArt");
    const { M } = await import("./chonkOrcsLogic");
    expect(MUD_TILE_M * M).toBeGreaterThan(60); // > an orc's shoulder width, < a quarter of the river
    expect(MUD_TILE_M * M).toBeLessThan(548 / 4);
    expect((3.8 / 256) * MUD_TILE_M * 100).toBeLessThan(5); // the biggest pebble (3.8 px of 256) in cm
  });
});
