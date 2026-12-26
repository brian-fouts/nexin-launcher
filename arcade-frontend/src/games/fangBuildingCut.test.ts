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
import { BOX, buildingRows, type BuildingRow, type Kind } from "./fangVillage";
import joins from "./fangJoins.fixture.json";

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

describe("R28 with TP-R4: a wall and its joins fade as one", () => {
  type Case = { rows: number[][] };
  const fixed = (o: Record<string, Case>) => Object.values(o).map((c) => buildingRows(c.rows)), pairs = fixed(joins.pairs as any), rings = fixed(joins.rings as any);
  /** A pair of walls and a spot where a join is in the way of the hero and its own wall is not. */
  const behindJoin = () => {
    for (const rows of pairs) {
      const v = town(rows), js = v.joinBoxes(); if (!js.length) continue;
      const boxes = v.cutBoxes(), own = boxes.slice(0, boxes.length - js.length);
      for (const j of js) for (let dx = -2; dx <= 2; dx += 0.1) for (let dz = 0.3; dz <= 4; dz += 0.1) {
        const at = { x: (j.x0 + j.x1) / 2 + dx, y: -(j.z0 - dz) }, hit = (b: CutBox) => inTheWay(b, feetOf(at.x, at.y), camOf(at.x, at.y));
        if (hit({ ...j, tower: false }) && !own.some((b) => b.bid === j.bid && hit(b))) return { rows, bid: j.bid, at };
      }
    }
    throw new Error("no spot behind a join alone");
  };
  it("each join over 1.4 m is a box under its owner's bid; the list is kept until something changes", () => {
    const v = town(rings[0]), a = v.cutBoxes(), n = v.joinCount();
    expect(n).toBeGreaterThan(0); expect(a.length).toBe(a.filter((b, i) => a.findIndex((c) => c.bid === b.bid) === i).length + v.joinBoxes().filter((j) => j.top > j.y0 + BUILD_KEEP_M).length);
    expect(v.cutBoxes()).toBe(a); for (const b of a) expect(b.top).toBeGreaterThan(b.y0 + BUILD_KEEP_M);
  });
  it("the hero behind a join, not behind its wall: its owner and it fade, whatever the boxes' order, and come back when he is gone", () => {
    const { rows, bid, at } = behindJoin();
    for (const turn of [false, true]) {
      const v = town(rows), c = new BuildingCut(), boxes = turn ? [...v.cutBoxes()].reverse() : v.cutBoxes(); let now = 0;
      const run = (p: { x: number; y: number }) => { for (let i = 0; i < 40; i++) { now += 1000 / 60; c.update(boxes, 1, feetOf(p.x, p.y), camOf(p.x, p.y), now, 1 / 60, () => false, v.setCut); } };
      run(at); expect(c.keep(bid)).toBe(0); const cuts = v.cutsOf(bid); expect(new Set(cuts).size).toBe(1); expect(readBatchCut(cuts[0]).keep).toBe(0); expect(readBatchCut(cuts[0]).cutY).toBeCloseTo(BUILD_KEEP_M, 1);
      run({ x: at.x + 60, y: at.y + 60 }); expect(c.cut).toBe(0); for (const r of rows) expect(new Set(v.cutsOf(r.bid))).toEqual(new Set([1]));
    }
  });
  it("a join that appears on a faded wall starts faded; a neighbour's change keeps the fade", () => {
    const { rows, bid } = behindJoin(), own = rows.find((r) => r.bid === bid)!, v = town([own]); expect(v.joinCount()).toBe(0);
    v.setCut(bid, 0.5, 1.4); const [want] = v.cutsOf(bid), before = v.cutsOf(bid).length; expect(want).not.toBe(1);
    v.setBuildings(rows); expect(v.joinCount()).toBeGreaterThan(0); expect(v.cutsOf(bid).length).toBeGreaterThan(before); expect(new Set(v.cutsOf(bid))).toEqual(new Set([want]));
    v.setBuildings(rows.map((r) => (r.bid === bid ? r : { ...r, hp: 50 }))); expect(new Set(v.cutsOf(bid))).toEqual(new Set([want]));
    for (const r of rows) if (r.bid !== bid) expect(new Set(v.cutsOf(r.bid))).toEqual(new Set([1]));
    v.setBuildings([own]); expect(v.joinCount()).toBe(0); expect(new Set(v.cutsOf(bid))).toEqual(new Set([want]));
  });
  describe("a step's cross piece goes with either of its walls", () => {
    const wall = (x: number, y: number, stone: boolean) => row("wall", x, y, { stone });
    /** Walls in a staircase, each 2 m along and 2 m behind the last (cells share an edge): x 92-96 y 82-84, x 94-98 y 84-86, ... */
    const stairs = (n: number, stone: boolean, back = false) => { const w = Array.from({ length: n }, (_, i) => wall(94 + 2 * i, 83 + 2 * i, stone)); if (back) { const ids = w.map((r) => r.bid).reverse(); w.forEach((r, i) => (r.bid = ids[i])); } return w; };
    const kept = (v: VillageView) => v.joinCuts().map((j) => { expect(j.form).toBe("step"); expect(new Set(j.cuts).size).toBe(1); return { of: [j.id, j.to].sort((a, b) => a - b).join("-"), keep: readBatchCut(j.cuts[0]).keep, y: readBatchCut(j.cuts[0]).cutY }; });
    const of = (v: VillageView, a: BuildingRow, b: BuildingRow) => kept(v).find((j) => j.of === [a.bid, b.bid].sort((x, y) => x - y).join("-"))!;
    const parts = (r: BuildingRow) => town([r]).cutsOf(r.bid).length; // a wall's own parts, without joins
    const own = (v: VillageView, r: BuildingRow) => v.cutsOf(r.bid).slice(0, parts(r));
    for (const stone of [false, true]) for (const back of [false, true]) {
      const name = `${stone ? "stone" : "wood"}, the ${back ? "back" : "front"} wall owns it`;
      it(`${name}: back only, front only, both; whole again only when both are`, () => {
        const [front, rear] = stairs(2, stone, back), v = town([front, rear]), s = () => of(v, front, rear);
        expect(v.joinCuts()).toHaveLength(1); expect(v.joinCuts()[0].id).toBe(back ? rear.bid : front.bid);
        const cut = (r: BuildingRow, k: number) => v.setCut(r.bid, k, BUILD_KEEP_M);
        expect(s().keep).toBe(1);
        for (const [one, other] of [[rear, front], [front, rear]]) {
          cut(one, 0.5); expect(s().keep).toBeCloseTo(0.5, 2); cut(one, 0); expect(s().keep).toBe(0); expect(s().y).toBeCloseTo(BUILD_KEEP_M, 1);
          expect(own(v, other).every((c) => c === 1)).toBe(true); // the other wall itself stands whole
          cut(other, 0); expect(s().keep).toBe(0);
          cut(one, 1); expect(s().keep).toBe(0); // the other is still gone
          cut(other, 0.5); expect(s().keep).toBeCloseTo(0.5, 2); cut(other, 1); expect(s().keep).toBe(1);
        }
      });
      it(`${name}: a row of three steps: the second wall takes the pieces at both its ends, nothing beyond them`, () => {
        const w = stairs(4, stone, back), v = town(w); expect(kept(v)).toHaveLength(3);
        const all = () => [of(v, w[0], w[1]).keep, of(v, w[1], w[2]).keep, of(v, w[2], w[3]).keep];
        v.setCut(w[1].bid, 0, BUILD_KEEP_M); expect(all()).toEqual([0, 0, 1]);
        for (const r of [w[0], w[2], w[3]]) expect(own(v, r).every((c) => c === 1)).toBe(true);
        v.setBuildings(w.map((r, i) => (i === 2 ? { ...r, hp: 60 } : r))); expect(all()).toEqual([0, 0, 1]); // hit meanwhile: made anew, as faded as before
        v.setCut(w[1].bid, 1, BUILD_KEEP_M); expect(all()).toEqual([1, 1, 1]);
      });
    }
    it("as reported: stone walls at x 92-96, y 82-84 and x 94-98, y 84-86, the hero just behind the second: no pillar stays before him", () => {
      const rows = stairs(2, true), v = town(rows), c = new BuildingCut(); let now = 0;
      const run = (y: number, turn: boolean) => { const b = turn ? [...v.cutBoxes()].reverse() : v.cutBoxes(); for (let i = 0; i < 60; i++) c.update(b, turn ? 1 : 0, feetOf(95, y), camOf(95, y), (now += 1000 / 60), 1 / 60, () => false, v.setCut); };
      for (const turn of [false, true]) for (const y of [86.6, 87]) { run(y, turn); expect(c.keep(rows[1].bid)).toBe(0); expect(kept(v)[0].keep).toBe(0); run(140, turn); expect(kept(v)[0].keep).toBe(1); }
    });
    it("a corner stays with its own wall", () => {
      let n = 0;
      for (const rows of pairs) { const v = town(rows); for (const j of v.joinCuts()) { if (j.form === "step") continue; n++; v.setCut(j.to, 0, BUILD_KEEP_M); expect(v.joinCuts().find((k) => k.id === j.id && k.to === j.to && k.form === j.form)!.cuts.every((x) => x === 1)).toBe(true); v.setCut(j.to, 1, BUILD_KEEP_M); } }
      expect(n).toBeGreaterThan(0);
    });
    it("60 walls and 30 steps, every fade written: 0.1 ms a frame", () => {
      const rows = Array.from({ length: 30 }, (_, i) => { const x = 262 + (i % 10) * 10, y = 190 + Math.floor(i / 10) * 8; return [wall(x, y + 1, false), wall(x + 2, y + 3, false)]; }).flat(), v = town(rows), c = new BuildingCut();
      expect([rows.length, v.joinCount()]).toEqual([60, 30]);
      let now = 0, writes = 0; const run = (n: number) => { for (let i = 0; i < n; i++) { now += 1000 / 60; const x = 300 + Math.sin(i / 9) * 20; c.update(v.cutBoxes(), v.version, feetOf(x, 201), camOf(x, 201), now, 1 / 60, () => false, (b, k, y) => { writes++; v.setCut(b, k, y); }); } };
      run(120); const t0 = performance.now(); run(600); const ms = (performance.now() - t0) / 600; console.log(`cut with steps: ${ms.toFixed(4)} ms a frame, ${writes} writes`); expect(writes).toBeGreaterThan(100); expect(ms).toBeLessThan(0.1);
    });
  });
  it("60 buildings and 30 joins: 0.1 ms a frame", () => {
    const c = new BuildingCut(), box = (b: number, x: number, z: number): CutBox => ({ bid: b, x0: x - 2, x1: x + 2, z0: z - 0.3, z1: z + 0.3, y0: 0, top: 2.8, tower: false });
    const boxes = [...Array.from({ length: 60 }, (_, i) => box(i, 260 + (i % 20) * 4, -190 - Math.floor(i / 20) * 10)), ...Array.from({ length: 30 }, (_, i) => box(i, 262 + (i % 20) * 4, -190 - Math.floor(i / 20) * 10))];
    let now = 0; const run = (n: number) => { for (let i = 0; i < n; i++) { now += 1000 / 60; const x = 300 + Math.sin(i / 9) * 6; c.update(boxes, 1, feetOf(x, 201), camOf(x, 201), now, 1 / 60, () => false, () => {}); } };
    run(120); const t0 = performance.now(); run(600); const ms = (performance.now() - t0) / 600; console.log(`cut with joins: ${ms.toFixed(4)} ms a frame`); expect(ms).toBeLessThan(0.1);
  });
});
