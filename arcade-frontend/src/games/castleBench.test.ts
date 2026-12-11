import { describe, expect, it } from "vitest";
import { BENCH_HZ, BENCH_KINDS, benchScene, benchStatic, benchTick, CASTLE_HP, H, W } from "./castleBench";
import { ORDER } from "./castleBar";
import { castleBurning, castleStage } from "./castleLook";
import { percentile, Rolling } from "./castlePerf";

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

  it("has 312 buildings (12 x 13 a side), every kind and every colour", () => {
    expect(g.b).toHaveLength(312);
    expect(new Set(g.b.map((b: any[]) => b[1]))).toEqual(new Set(ORDER));
    expect(new Set(g.b.map((b: any[]) => b[3]))).toEqual(new Set([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]));
    expect(g.b.filter((b: any[]) => b[2] === 0)).toHaveLength(156);
    expect(new Set(g.b.map((b: any[]) => `${b[4]},${b[5]}`)).size).toBe(312); // one per slot
    for (const b of g.b) { // inside its side's area (castle.py zone_x0, ZONE_Y)
      const x0 = b[2] === 0 ? 30 : W - 30 - 900;
      expect(b[4]).toBeGreaterThan(x0); expect(b[4]).toBeLessThan(x0 + 900);
      expect(b[5]).toBeGreaterThan(37.5); expect(b[5]).toBeLessThan(37.5 + 975);
    }
    expect(g.board).toHaveLength(10);
  });

  it("both castles are burning, at the last damage stage", () => {
    for (const c of g.castle) {
      expect(castleBurning(c / CASTLE_HP)).toBe(true);
      expect(castleStage(c / CASTLE_HP)).toBe(4);
    }
    expect(g.vw).toBe(W); // the whole map
    expect(benchTick(sc, 50, "game").g.vw).toBe(2600);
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
