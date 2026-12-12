import { describe, expect, it } from "vitest";
import { Pool, UnitLists, type UnitDraw } from "./castleUnitLists";
import { RowBlender } from "../util";
import castleSrc from "./castle.ts?raw";
import unitsSrc from "./castleUnits.ts?raw";
import vatSrc from "./castleVat.ts?raw";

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

describe("art step 9: a shrieking Harpy reaches the VAT horde as `shrieking`", () => {
  it("passes shriek through, apart from fight, and clears it next frame", () => {
    const l = new UnitLists(["wyrm"]);
    l.build([{ ...u(1, "wyrm", 0), shriek: true }], 1 / 60);
    const d = l.byKind.get("wyrm")!.items[0];
    expect(d.shrieking).toBe(true);
    expect(d.attacking).toBe(false);
    l.build([u(1, "wyrm", 1)], 1 / 60);
    expect(l.byKind.get("wyrm")!.items[0].shrieking).toBe(false);
  });

  it("castleVat plays the SHRIEK row while shrieking, the attack clip without one", () => {
    expect(vatSrc).toMatch(/if \(shriek\) startClip\(u, SHRIEK, 0, 1\)/);
    expect(vatSrc).toMatch(/!!d\.shrieking\) && this\.hasAtk/);
  });
});

describe("forward only: a fighting unit faces its target inside its cone", () => {
  it("passes the aim to the heading only while fighting", () => {
    const L = new UnitLists(["footman"]);
    L.build([u(1, "footman", 100, 100)], 1);
    L.build([{ ...u(1, "footman", 100, 100, true), ax: 130, ay: 115 }], 1);
    expect(L.byKind.get("footman")!.items[0].heading).toBeCloseTo(Math.atan2(15, 30));
    L.build([{ ...u(1, "footman", 100, 100, true), ax: 50, ay: 300 }], 1); // behind and to the side: the cone edge
    expect(L.byKind.get("footman")!.items[0].heading).toBeCloseTo(Math.PI / 3);
    L.build([{ ...u(1, "footman", 100, 100), ax: 130, ay: 100 }], 1); // not fighting: the aim is ignored, it stands
    expect(L.byKind.get("footman")!.items[0].heading).toBeCloseTo(Math.PI / 3);
  });
});

describe("M8: a unit at march speed (~100-174 u a snapshot) blends, it never teleports", () => {
  it("at 1740 u/s, 10 snapshots a second, 60 frames a second: each frame moves 1740/60, the speed settles there", () => {
    const blend = new RowBlender(), L = new UnitLists(["raider"]);
    const v = 1740, hz = 10, fps = 60;
    const snap = (k: number) => [[7, "raider", 0, 1000 + v * k / hz, 525, 1, 0, 1, 0]];
    let prev = NaN, speed = 0;
    for (let frame = 0; frame < 2 * fps; frame++) {
      const t = frame / fps, k = Math.floor(t * hz), f = t * hz - k;
      const rows = blend.blend(snap(k), snap(k + 1), f, 3, 4);
      const x = rows[0][3] as number;
      expect(x).toBeCloseTo(1000 + v * t, 6); // on the line, no error at all (<= 1 step)
      if (prev === prev) expect(x - prev).toBeCloseTo(v / fps, 6); // no jump, no pop
      prev = x;
      L.build([u(7, "raider", x)], 1 / fps);
      speed = L.byKind.get("raider")!.items[0].speed;
    }
    expect(Math.abs(speed - v) / v).toBeLessThan(0.01);
  });
});

// art step 3 review r1: the server brakes a march at once; the gait follows `pace` (barely smoothed), the smoothed
// `speed` (beat, wagon) lags. Positions every 20 Hz tick, drawn interpolated, as castle.ts draws snapshots.
describe("pace: a walker's speed with ~2 frames of smoothing", () => {
  it("follows an instant brake within 0.1 s; speed still lags", async () => {
    const { UnitLists, PACE_RATE } = await import("./castleUnitLists");
    expect(PACE_RATE).toBe(30);
    const L = new UnitLists(["footman"]), DT = 1 / 60;
    const v = (t: number) => (t < 1 ? 1250 : 62);
    let x = 0, out = { speed: 0, pace: 0 };
    for (let t = 0; t < 1.1; t += DT) {
      x += v(t) * DT;
      L.build([{ id: 1, kind: "footman", tm: 0, x, y: 0, fight: false }], DT);
      const d = L.byKind.get("footman")!.items[0];
      out = { speed: d.speed, pace: d.pace ?? NaN };
      if (t > 0.9 && t < 0.99) expect(d.pace).toBeGreaterThan(1200);
    }
    expect(out.pace).toBeLessThan(62 * 1.5); // 0.1 s after the brake
    expect(out.speed).toBeGreaterThan(400); // the smoothed speed is still coming down
  });
});
describe("castleVat picks and times the gait on pace (review r1)", () => {
  it("marching() and the gait rate read pace, not the smoothed speed", () => {
    expect(vatSrc).toMatch(/const pace = d\.pace \?\? d\.speed;/);
    expect(vatSrc).toMatch(/marching\(this\.kind, pace, u\.marching\)/);
    expect(vatSrc).toMatch(/castleGaitRate\(pace, /);
  });
});
