import { describe, expect, it } from "vitest";
import { Pool, UnitLists, type UnitDraw } from "./castleUnitLists";
import castleSrc from "./castle.ts?raw";
import unitsSrc from "./castleUnits.ts?raw";

const u = (id: number, kind: string, x: number, y = 100, fight = false): UnitDraw => ({ id, kind, tm: 0, x, y, fight, hp: 1, col: "#f00" });

describe("P8: the units' per-frame lists are reused, not rebuilt", () => {
  it("Pool hands out the same objects frame after frame", () => {
    const p = new Pool(() => ({ v: 0 }));
    const a = p.next(), b = p.next();
    p.reset();
    expect(p.items.length).toBe(0);
    expect([p.next(), p.next()]).toEqual([a, b]);
    expect(p.next()).not.toBe(a);
  });

  it("two builds reuse the same arrays and draw objects", () => {
    const L = new UnitLists(["footman", "troll"]);
    L.build([u(1, "footman", 10), u(2, "troll", 20), u(3, "catapult", 30)], 0.1);
    const foot = L.byKind.get("footman")!.items, first = foot[0], wagons = L.wagons.items, w0 = wagons[0];
    L.build([u(1, "footman", 12), u(3, "catapult", 31)], 0.1);
    expect(L.byKind.get("footman")!.items).toBe(foot);
    expect(foot[0]).toBe(first);
    expect(L.wagons.items).toBe(wagons);
    expect(wagons[0]).toBe(w0);
    expect(L.byKind.get("troll")!.items.length).toBe(0);
    expect(first.x).toBe(12);
    expect(first.speed).toBeGreaterThan(0); // moved 2 in 0.1 s
    expect(first.heading).toBeCloseTo(0);
  });

  it("units gone are forgotten (a returning id starts fresh)", () => {
    const L = new UnitLists(["footman"]);
    L.build([u(1, "footman", 10)], 0.1);
    L.build([], 0.1);
    L.build([u(1, "footman", 50)], 0.1);
    expect(L.byKind.get("footman")!.items[0].speed).toBe(0);
  });

  it("the units' canvas is a DOM layer: no preserveDrawingBuffer, no per-frame copy, no per-frame filter/map", () => {
    expect(unitsSrc).toMatch(/preserveDrawingBuffer: false/);
    expect(unitsSrc).not.toMatch(/new Map<string, Parameters/);
    expect(castleSrc).not.toMatch(/g2\.drawImage\(img, rx - P/);
    expect(castleSrc).toMatch(/c\.canvas\.after\(layers\)/);
    expect(castleSrc).not.toMatch(/units\.filter\(/);
    expect(castleSrc).toMatch(/monsters\.render\(drawPool\.items/);
  });
});
