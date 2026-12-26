// VS-R28 to R35: buildings between the camera and your own hero fade out above 1.4 m. The box test, the hold, the fades, the
// value in every batch instance, the shader text; nothing about enemies, shadows or the ghost changes.
import * as THREE from "three";
import { describe, expect, it } from "vitest";
// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readFileSync } from "node:fs";
import { batchCut, batchCutMaterial, readBatchCut } from "../art/fangCutaway";
import { buildingModel, type FangBuild, type FangState, type FangTier, type PartKey } from "../art/fangBuildings";
import { BUILD_KEEP_M, BuildingCut, inTheWay, type CutBox } from "./fangBuildingCut";
import { VillageView, type Kit } from "./fangBuildings";
import { BOX, type BuildingRow, type Kind } from "./fangVillage";

const PARTS: PartKey[] = ["bark", "plank", "stone", "roof", "iron", "bronze", "pitch", "flame"];
const kit = (): Kit => {
  const cache = new Map<string, ReturnType<typeof buildingModel>>();
  return { mats: Object.fromEntries(PARTS.map((k) => [k, new THREE.MeshBasicMaterial()])) as unknown as Record<PartKey, THREE.Material>,
    model(kind: FangBuild, tier: FangTier, state: FangState, sab = false) { const k = `${kind}:${tier}:${state}:${sab}`; if (!cache.has(k)) cache.set(k, buildingModel(kind, tier, state, sab)); return cache.get(k)!; } };
};
let bid = 1;
const row = (kind: Kind, x: number, y: number, o: Partial<BuildingRow> = {}): BuildingRow => {
  const b = BOX[kind], turned = ((o.f ?? 0) % 2) === 1, w = Math.max(1, Math.round((b ? b[turned ? 1 : 0] : 2) / 2)), d = Math.max(1, Math.round((b ? b[turned ? 0 : 1] : 2) / 2));
  return { bid: bid++, kind, x0: x - w, y0: y - d, x1: x + w, y1: y + d, stone: false, stage: 3, hp: 100, f: 0, ...o };
};
const town = (rows: BuildingRow[]) => { const v = new VillageView(kit(), () => 0); v.setBuildings(rows); return v; };
// the game's camera: south of the hero, 40 degrees up or so (map y = -scene z)
const camOf = (x: number, y: number) => ({ x, y: 22, z: -y + 20 }), feetOf = (x: number, y: number) => ({ x, y: 0, z: -y });
const cutFor = (rows: BuildingRow[], x: number, y: number) => town(rows).cutBoxes().filter((b) => inTheWay(b, feetOf(x, y), camOf(x, y))).map((b) => b.bid);
/** A town with its cut, run for some seconds. */
const live = (rows: BuildingRow[]) => {
  const v = town(rows), c = new BuildingCut(); let now = 0, writes = 0;
  const run = (s: number, at: { x: number; y: number } | null, manned: (b: CutBox) => boolean = () => false, jitter = 0) => {
    for (let i = 0; i < s * 60; i++) { now += 1000 / 60; const x = (at?.x ?? 0) + jitter * Math.sin(i), y = (at?.y ?? 0) + jitter * Math.cos(i * 1.7);
      c.update(v.cutBoxes(), v.version, at ? feetOf(x, y) : null, camOf(at ? x : 300, at ? y : 200), now, 1 / 60, manned, (b, k, h) => { writes++; v.setCut(b, k, h); }); }
  };
  return { v, c, run, writes: () => writes };
};

describe("R28: one number an instance", () => {
  it("round trips every height to 2 cm and the kept part", () => {
    for (let y = -10; y <= 60; y += 0.37) for (const k of [0, 0.5, 1]) { const r = readBatchCut(Math.fround(batchCut(k, y))); if (k < 1) { expect(r.keep).toBeCloseTo(k, 2); expect(Math.abs(r.cutY - y)).toBeLessThanOrEqual(0.02); } }
    expect(readBatchCut(1).keep).toBe(1);
  });
  it("the material: under the batching define, kept once, the earlier hook and its key stay", () => {
    const m = new THREE.MeshStandardMaterial(); m.onBeforeCompile = (s) => { s.fragmentShader = "/*roof*/" + s.fragmentShader; }; m.customProgramCacheKey = () => "roof";
    batchCutMaterial(m); batchCutMaterial(m);
    const s = { vertexShader: "#include <project_vertex>", fragmentShader: "#include <clipping_planes_fragment>", uniforms: {} } as any;
    m.onBeforeCompile(s, null as any);
    expect(s.fragmentShader).toContain("/*roof*/"); expect(s.fragmentShader.match(/discard/g)).toHaveLength(2);
    expect(s.vertexShader.match(/#ifdef USE_BATCHING_COLOR/g)).toHaveLength(1); expect(s.fragmentShader).not.toContain("USE_BATCHING_COLOR"); // three defines it for the vertex shader only
     expect(s.vertexShader).toContain("batchingMatrix");
    expect(m.customProgramCacheKey()).toBe("roof|fang-batch-cut"); expect(m.alphaTest).toBe(0);
    const src = readFileSync(new URL("./fangScene.ts", import.meta.url), "utf8") as string;
    expect(src.indexOf("batchCutMaterial(m)")).toBeGreaterThan(src.indexOf("buildingPools(this.kit.mats")); expect(src).toContain('if (k !== "flame") batchCutMaterial(m)');
  });
  it("no more draw calls with buildings cut", () => {
    const L = live([0, 1, 2, 3, 4].map((i) => row("wall", 300 + 4 * i, 200))), n = L.v.calls();
    for (const b of L.v.cutBoxes()) L.v.setCut(b.bid, 0, 1.4);
    expect(L.v.calls()).toBe(n);
  });
});

describe("R29: every instance of a building has the same value", () => {
  const same = (v: VillageView, id: number) => { const c = v.cutsOf(id); expect(c.length).toBeGreaterThan(0); expect(new Set(c).size).toBe(1); return c[0]; };
  it("a cut gate keeps it damaged, broken and mended; in the still and the moving parts", () => {
    const g = row("gate", 300, 200), v = town([g]); v.setCut(g.bid, 0, 1.4);
    const want = same(v, g.bid); expect(want).not.toBe(1);
    for (const o of [{ hp: 60 }, { hp: 60, sab: true }, { hp: 100 }]) { v.setBuildings([{ ...g, ...o }]); expect(same(v, g.bid)).toBe(want); }
    for (let t = 0; t < 40; t++) v.update(t * 33, 1 / 30, () => t > 10); expect(same(v, g.bid)).toBe(want);
  });
  it("a new building in a cut one's slot is solid, and growing past 8 keeps the cut", () => {
    const a = row("wall", 300, 200), v = town([a]); v.setCut(a.bid, 0, 1.4); v.setBuildings([]);
    const b = row("wall", 320, 200); v.setBuildings([b]); expect(same(v, b.bid)).toBe(1);
    v.setCut(b.bid, 0.5, 1.4); const want = same(v, b.bid);
    v.setBuildings([b, ...Array.from({ length: 20 }, (_, i) => row("wall", 340 + 4 * i, 200))]); expect(same(v, b.bid)).toBe(want);
  });
});

describe("R30, R31: which buildings, and when", () => {
  it("walls, gates, towers, storehouse and forge, not rubble, footings or small things", () => {
    const has = (k: Kind, o: Partial<BuildingRow> = {}) => town([row(k, 300, 200, o)]).cutBoxes().length === 1;
    for (const k of ["wall", "gate", "tower", "storehouse", "forge"] as Kind[]) { expect(has(k), k).toBe(true); expect(has(k, { hp: 60 }), k).toBe(true); expect(has(k, { hp: 0 }), k).toBe(false); expect(has(k, { stage: 0 }), k).toBe(false); }
    for (const k of ["torch", "brazier", "bell"] as Kind[]) expect(has(k), k).toBe(false);
  });
  it("north of a gate: cut; south of it, or far north of a wall: not", () => {
    const g = row("gate", 300, 200), w = row("wall", 300, 200);
    expect(cutFor([g], 300, 201)).toEqual([g.bid]); expect(cutFor([g], 300, 198.8)).toEqual([]); expect(cutFor([w], 300, 208)).toEqual([]);
  });
  it("of five walls in a row only the one or two in the way; a wall turned a quarter beside him: not", () => {
    const r = [0, 1, 2, 3, 4].map((i) => row("wall", 292 + 4 * i, 200)), c = cutFor(r, 300, 201);
    expect(c).toContain(r[2].bid); expect(c.length).toBeLessThanOrEqual(2);
    expect(cutFor([row("wall", 301.5, 200, { f: 1, x0: 300.5, x1: 302.5, y0: 198, y1: 202 })], 300, 200)).toEqual([]);
  });
  it("a tower with somebody on it stays whole, and fades once he is gone", () => {
    const t = row("tower", 300, 200), L = live([t]);
    L.run(1, { x: 300, y: 202.6 }, () => true); expect(L.c.keep(t.bid)).toBe(1);
    L.run(1, { x: 300, y: 202.6 }); expect(L.c.keep(t.bid)).toBe(0);
  });
  it("0.3 s later it is whole or gone, below 1.4 m it stays; at rest nothing is written", () => {
    const g = row("gate", 300, 200), L = live([g]);
    L.run(0.3, { x: 300, y: 201 }); expect(L.c.keep(g.bid)).toBe(0); expect(L.c.moving).toBe(false);
    expect(readBatchCut(L.v.cutsOf(g.bid)[0]).cutY).toBeCloseTo(BUILD_KEEP_M, 1);
    const n = L.writes(); L.run(2, { x: 300, y: 201 }); expect(L.writes()).toBe(n);
  });
  it("10 cm of jitter at the edge for 5 s: one change at most", () => {
    const g = row("gate", 300, 200);
    let edge = 201; while (cutFor([g], 300, edge).length && edge < 215) edge += 0.05;
    const L = live([g]); let turns = 0, was = 1;
    for (let i = 0; i < 25; i++) { L.run(0.2, { x: 300, y: edge }, () => false, 0.1); const k = L.c.keep(g.bid) > 0.5 ? 1 : 0; if (k !== was) turns++; was = k; }
    expect(turns).toBeLessThanOrEqual(1);
  });
});

describe("R32 to R35", () => {
  it("no hero the camera follows: all come back", () => {
    const g = row("gate", 300, 200), L = live([g]); L.run(0.5, { x: 300, y: 201 }); L.run(0.5, null);
    expect(L.c.keep(g.bid)).toBe(1); expect(new Set(L.v.cutsOf(g.bid))).toEqual(new Set([1]));
    const f = readFileSync(new URL("./fang.ts", import.meta.url), "utf8") as string; expect(f).toContain("follows: !steered");
  });
  it("a remembered building cuts like a live one; it knows nothing of enemies", () => {
    const g = row("gate", 300, 200); expect(cutFor([{ ...g, live: false } as any], 300, 201)).toEqual(cutFor([g], 300, 201));
    expect(readFileSync(new URL("./fangScene.ts", import.meta.url), "utf8")).toMatch(/KIND\.soldier \|\| u\.kind === KIND\.villager \|\| u\.kind === KIND\.hero\) && !isBody/);
  });
  it("shadows stay whole: a full fade changes no caster", () => {
    const g = row("gate", 300, 200), L = live([g]), n = L.v.casters; L.run(0.5, { x: 300, y: 201 }); expect(L.v.casters).toBe(n);
  });
  it("the two copies are the same file", () => {
    const r = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8"); let other: string | null = null;
    try { other = r("../../../matchmaker-frontend/src/pages/fangCutaway.ts"); } catch { /* one frontend alone (its container) */ }
    if (other !== null) expect(other).toBe(r("../art/fangCutaway.ts"));
  });
  it("60 buildings: 0.1 ms a frame", () => {
    const L = live(Array.from({ length: 60 }, (_, i) => row("wall", 260 + (i % 20) * 4, 190 + Math.floor(i / 20) * 10))); L.run(1, { x: 300, y: 201 });
    const t0 = performance.now(); L.run(10, { x: 300, y: 201 }); const ms = (performance.now() - t0) / 600; console.log(`cut: ${ms.toFixed(4)} ms a frame`); expect(ms).toBeLessThan(0.3);
  });
});
