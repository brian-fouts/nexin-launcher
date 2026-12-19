import { describe, expect, it } from "vitest";
import { BENCH_HZ, BENCH_KINDS, benchScene, benchStatic, benchTick, CASTLE_HP, H, PUFFS_PER_S, UNIT_LEVELS, W } from "./castleBench";
import { decodeUnits } from "./castleSnap";
import { rowLevel } from "./castleLevel";
import { ORDER } from "./castleBar";
import { castleBurning, castleStage } from "./castleLook";
import { percentile, Rolling } from "./castlePerf";
import benchScript from "../../scripts/castle-bench.mjs?raw";

describe("castle bench scene (P1)", () => {
  const sc = benchScene(7);
  const { g } = benchTick(sc, 50);

  it("has 400 units, 40 of every kind, half fighting, both sides", () => {
    expect(g.u).toHaveLength(400);
    for (const k of BENCH_KINDS) {
      const of = g.u.filter((u: any[]) => u[1] === k);
      expect(of).toHaveLength(40);
      expect(of.filter((u: any[]) => u[6]).length).toBe(20);
      expect(of.filter((u: any[]) => u[2] === 0).length).toBe(20);
    }
    expect(BENCH_KINDS).toContain("catapult");
    for (const u of g.u) {
      expect(u[3]).toBeGreaterThanOrEqual(0); expect(u[3]).toBeLessThanOrEqual(W);
      expect(u[4]).toBeGreaterThanOrEqual(0); expect(u[4]).toBeLessThanOrEqual(H);
    }
    expect(new Set(g.u.map((u: any[]) => u[0])).size).toBe(400);
  });

  it("has 360 buildings (13 x 14 a side but the castle cells), every kind and every colour", () => {
    expect(g.b).toHaveLength(360);
    expect(new Set(g.b.map((b: any[]) => b[1]))).toEqual(new Set(ORDER));
    expect(new Set(g.b.map((b: any[]) => b[3]))).toEqual(new Set([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]));
    expect(g.b.filter((b: any[]) => b[2] === 0)).toHaveLength(180);
    expect(new Set(g.b.map((b: any[]) => `${b[4]},${b[5]}`)).size).toBe(360); // one per slot
    for (const b of g.b) { // inside its side's area (castle.py zone_x0, ZONE_Y)
      const x0 = b[2] === 0 ? 0 : W - 975;
      expect(b[4]).toBeGreaterThan(x0); expect(b[4]).toBeLessThan(x0 + 975);
      expect(b[5]).toBeGreaterThan(0); expect(b[5]).toBeLessThan(1050);
      expect(Math.hypot(b[4] - (b[2] === 0 ? 1005 : 4045), b[5] - 525)).toBeGreaterThan(60); // never on the castle
    }
    expect(g.board).toHaveLength(10);
  });

  it("both castles are burning, at the last damage stage", () => {
    for (const c of g.castle) {
      expect(castleBurning(c / CASTLE_HP)).toBe(true);
      expect(castleStage(c / CASTLE_HP)).toBe(4);
    }
    expect(g.vw).toBe(W); // the whole map
    expect(benchTick(sc, 50, "game").g.vw).toBe(2457); // castle.py SCREEN_W
  });

  it("over 10 s: ~6 deaths a second (~30 corpses), ~5 breaths and ~4 boulders a second", () => {
    const n = 10 * BENCH_HZ;
    let die = 0, fire = 0, siege = 0;
    for (let k = 1; k <= n; k++) for (const e of benchTick(sc, k).events) {
      if (e.k === "die") die++;
      else if (e.a === "fire") fire++;
      else if (e.a === "siege") siege++;
    }
    expect(die).toBeGreaterThanOrEqual(55); expect(die).toBeLessThanOrEqual(65);
    expect(fire).toBe(50);
    expect(siege).toBe(40);
  });

  it("a dying unit's id leaves the next snapshot and a new id takes its place", () => {
    for (let k = 1; k < 60; k++) {
      const a = benchTick(sc, k - 1).g, b = benchTick(sc, k);
      for (const e of b.events.filter((e) => e.k === "die")) {
        expect(a.u.some((u: any[]) => u[0] === e.id)).toBe(true);
        expect(b.g.u.some((u: any[]) => u[0] === e.id)).toBe(false);
      }
    }
  });

  it("levels (CTO L5): every building kind at L1-L10, L1/L4/L7/L10 on both sides; level only sent past 1", () => {
    for (const k of ORDER) {
      const of = g.b.filter((b: any[]) => b[1] === k);
      expect(new Set(of.map(rowLevel))).toEqual(new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]));
      for (const tm of [0, 1]) {
        const lv = new Set(of.filter((b: any[]) => b[2] === tm).map(rowLevel));
        for (const l of [1, 4, 7, 10]) expect(lv.has(l)).toBe(true);
      }
    }
    for (const b of g.b) expect(b.length === 8 || (b.length === 9 && b[8] > 1)).toBe(true); // castle.py view
  });

  it("units at L1/L4/L7/L10 per kind, each tier on both sides, fighting and marching", () => {
    expect(UNIT_LEVELS).toEqual([1, 4, 7, 10]);
    const rows = decodeUnits(g.u, undefined); // already rows: pass through, as castle.ts reads them
    for (const k of BENCH_KINDS) for (const l of UNIT_LEVELS) {
      const of = rows.filter((u: any[]) => u[1] === k && u[7] === l);
      expect(of.length).toBeGreaterThanOrEqual(8);
      expect(new Set(of.map((u: any[]) => `${u[2]}${u[6]}`))).toEqual(new Set(["00", "01", "10", "11"]));
    }
    for (const u of rows) { expect(u).toHaveLength(9); expect(u[8]).toBe(0); }
  });

  it("2 level-up puffs a second, on upgraded buildings, at their level", () => {
    const n = 10 * BENCH_HZ, ups: any[] = [];
    for (let k = 1; k <= n; k++) ups.push(...benchTick(sc, k).events.filter((e) => e.k === "upgrade"));
    expect(ups).toHaveLength(10 * PUFFS_PER_S);
    for (const e of ups) {
      const b = g.b.find((r: any[]) => r[4] === e.x && r[5] === e.y)!;
      expect(b[1]).toBe(e.kind);
      expect(e.lvl).toBe(rowLevel(b));
      expect(e.lvl).toBeGreaterThan(1);
    }
    expect(new Set(ups.map((e) => e.kind)).size).toBeGreaterThan(5); // spread over kinds
  });

  it("is deterministic per seed", () => {
    expect(JSON.stringify(benchTick(benchScene(7), 33))).toBe(JSON.stringify(benchTick(benchScene(7), 33)));
    expect(JSON.stringify(benchTick(benchScene(8), 33).g.u)).not.toBe(JSON.stringify(benchTick(benchScene(7), 33).g.u));
  });

  it("static covers every building on the bar", () => {
    const s = benchStatic();
    for (const k of ORDER) expect(s.buildings[k]).toBeTruthy();
  });
});

describe("perf counters", () => {
  it("rolling mean over the last n", () => {
    const r = new Rolling(3);
    [1, 2, 3, 10].forEach((v) => r.push(v));
    expect(r.mean).toBe(5);
    expect(r.count).toBe(3);
  });
  it("percentile (nearest rank)", () => {
    const xs = Array.from({ length: 100 }, (_, i) => i + 1);
    expect(percentile(xs, 95)).toBe(95);
    expect(percentile([], 95)).toBe(0);
  });
});

describe("castle-bench.mjs viewport (CTO CQ3: 1280x720)", () => {
  it("--height sizes both the Chrome window and the emulated viewport, and the result names it", () => {
    const src = benchScript;
    expect(src).toContain('height = Number(arg("height", 800))');
    expect(src).toContain("`--window-size=1280,${height}`");
    expect(src).toContain("{ width: 1280, height, deviceScaleFactor: dpr");
    expect(src).toContain("viewport: `1280x${height}`");
    expect(src).not.toMatch(/1280,800|height: 800/);
  });
});
