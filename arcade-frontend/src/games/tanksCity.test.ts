import { describe, expect, it } from "vitest";
import { canShow, doesLine, dropAt, housingIf, inTheWay, newsLine, noGun, offers, onGrid, opened, ownOf, planName, shareHouses, solidOf, Things, underWay, whyNot } from "./tanksCity";
import type { Site } from "./tanksDrive";

const stat: any = { kinds: ["centre", "house", "research", "factory", "hospital"], items: ["laser", "medkit", "dfg", "bomb", "orb", "rocket", "base", "plasma", "sleeper", "wall", "mine"],
  needs: { laser: null, medkit: "laser", base: "laser" }, cost: { house: 100, research: 300, factory: 300, hospital: 500 }, orbCost: { research: 1800, factory: 2700 }, limits: { house: 3 }, reach: 60, houses: 0.5, houseRange: 30 };
const city = (extra: number[][] = [], known: number[] = []) => ownOf({ inc: 10, known, off: [], asks: [], succ: 0, b: [[1, 0, -1, 73, 73, 1, 0], [2, 1, -1, 82, 73, 1, 0], ...extra] }, stat);
const open = { at: () => 0 }, site: Site = [76, 76];

describe("Nexin Tanks: what stands", () => {
  it("tells a bomb from a building, and leaves a factory's bay open", () => {
    const t = new Things([[0, 0, 1, 1]]);
    t.view([[7, "b", 3, 0, 90, 70, 0, 1, 4], [8, "b", 95, 80, 1], [12, "b", 1, -1, 100, 70, 0, 9, 0], [9, "t", 60, 60, 0, 1, 0, 0, 2], [10, "w", 50.5, 50.5, 0, 3, 1, 1], [11, "m", 40, 40, 0, 1]], undefined, stat);
    expect(t.buildings.get(7)).toMatchObject({ kind: "factory", item: "laser", housed: true, stock: 4, hurt: 0 });
    expect(t.buildings.get(12)).toMatchObject({ housed: true, done: false, hurt: 2 });
    expect(t.placed.get(8)!.kind).toBe("bomb");
    expect(t.placed.get(9)).toMatchObject({ type: 1, works: false, hurt: 2 });
    expect(solidOf(t.buildings.get(7)!)).toEqual([90, 70, 6, 4]);
    expect(t.around(50, 50, 3)).toEqual([[49, 50, 3, 1]]);
    expect(t.around(40, 40, 3)).toEqual([]); // a mine stops nobody
    t.view(undefined, [7, 10, 12], stat);
    expect(t.buildings.size).toBe(0); expect(t.around(50, 50, 3)).toEqual([]);
  });
  it("hands boxes out in the server's order: the cells' walls, then by number", () => {
    const t = new Things([[0, 0, 1, 1], [1, 0, 1, 1]]);
    t.view([[20, "w", 2.5, 0.5, 0, 1, 1, 0], [5, "w", 3.5, 0.5, 0, 1, 1, 0]], undefined, stat);
    expect(t.around(2, 0.5, 5).map((b) => b[0])).toEqual([0, 1, 3, 2]);
  });
});

describe("Nexin Tanks: building", () => {
  it("says why something can't be built", () => {
    const c = city();
    expect(whyNot(c, stat, 1000, "research", "laser")).toBe(null);
    expect(whyNot(c, stat, 299, "research", "laser")).toBe("coins");
    expect(whyNot(c, stat, 1000, "research", "medkit")).toBe("research");
    expect(whyNot(c, stat, 1000, "factory", "laser")).toBe("research");
    expect([whyNot(c, stat, 1000, "hospital", null), whyNot(c, stat, 499, "hospital", null), whyNot(city([[3, 4, -1, 90, 70, 1, 0]]), stat, 1000, "hospital", null)]).toEqual([null, "coins", null]); // no research, no limit
    expect(whyNot(city([[3, 2, 0, 90, 70, 1, 10]]), stat, 1000, "research", "laser")).toBe("have");
    expect(whyNot(city([[3, 1, -1, 0, 0, 1, 0], [4, 1, -1, 0, 9, 1, 0]]), stat, 1000, "house", null)).toBe("full");
  });
  it("shows only what can be built now, and what is merely too dear", () => {
    const shown = (c: ReturnType<typeof city>, coins: number) => (["research", "factory"] as const).flatMap((k) => ["laser", "base", "medkit"].filter((i) => canShow(whyNot(c, { ...stat, needs: { ...stat.needs, base: null } }, coins, k, i))).map((i) => `${k} ${i}`));
    expect(shown(city(), 0)).toEqual(["research laser", "research base"]);
    expect(shown(city([[3, 2, 0, 90, 70, 3, 10]], [0]), 1000)).toEqual(["research base", "research medkit", "factory laser"]);
    expect(shown(city([[3, 2, 0, 90, 70, 3, 10], [4, 3, 0, 90, 80, 1, 0]], [0]), 1000)).toEqual(["research base", "research medkit"]);
  });
  it("lists what can be built as rows, and says what each does", () => {
    const s = { ...stat, needs: { ...stat.needs, base: null }, items: ["laser", "medkit"], soon: [], upkeep: 0.5, earns: 4, orbable: 11 }, c = city([[3, 2, 0, 90, 70, 3, 10]], [0]);
    expect(offers(c, s, 0).map(planName)).toEqual(["House", "Hospital", "Medkit research", "Laser factory", "Tear down"]);
    expect(doesLine(c, s, null)).toMatch(/^Pick a building/); expect(doesLine(city([[3, 2, 0, 90, 70, 1, 4]]), s, null)).toBe("Laser research 40%");
    expect(doesLine(c, s, { kind: "factory", item: "laser" })).toContain("earns 4 coins a second"); expect(doesLine(c, s, { kind: "factory", item: "orb" })).toContain("Rivals can orb your city"); expect(doesLine(c, s, { kind: "research", item: "orb" })).not.toContain("Rivals");
    const ten = city(Array.from({ length: 9 }, (_, i) => [10 + i, 1, -1, 0, 9 * i, 1, 0])); expect(doesLine(ten, s, { kind: "house", item: null })).toContain("Rivals can orb your city"); // the eleventh, whatever it is
  });
  it("opens the list at the mouse, and keeps all of it on the play view", () => {
    const area = [4, 44, 996, 500];
    expect(dropAt(300, 100, 264, 300, area)).toEqual({ x: 300, y: 100 }); expect(dropAt(990, 490, 264, 300, area)).toEqual({ x: 732, y: 200 }); expect(dropAt(0, 700, 264, 600, area)).toEqual({ x: 4, y: 44 });
  });
  it("tells what runs in the labs, and what a finished research opens", () => {
    expect(underWay(city())).toBe(""); expect(underWay(city([[3, 2, 0, 90, 70, 1, 4], [4, 2, 6, 90, 80, 0, 0], [5, 2, 1, 90, 90, 3, 10]]))).toBe("Laser research 40% · Turret research waits for a house");
    expect(opened("laser", stat)).toEqual(["Laser factory can be built now", "New research: Medkit, Turret"]); expect(opened("medkit", stat)).toEqual(["Medkit factory can be built now"]); expect(opened("rocket", stat)).toEqual(["Bazooka factory can be built now"]);
  });
  it("tells somebody without a gun what comes next", () => {
    const lab = [3, 2, 0, 90, 70, 1, 4];
    expect([noGun(city(), false, true), noGun(city([lab]), false, true), noGun(city([lab], [0]), false, true), noGun(city(), true, true), noGun(null, false, false)])
      .toEqual(["Research lasers first (B)", "Laser research is running", "Build your laser factory (B)", "F takes a laser at your laser factory", "Your city needs a laser factory"]);
  });
  it("puts a building on the city's grid, lined up with the command centre", () => {
    expect(onGrid(site, 2, 76.4, 75.8)).toEqual({ x: 73, y: 73 }); expect(onGrid(site, 2, 85.9, 77.2)).toEqual({ x: 83, y: 75 });
    for (let k = 0; k < 40; k++) { const p = onGrid(site, 2, 60 + k * 0.73, 90 - k * 0.41); expect(Math.abs(p.x - 73) % 2 + Math.abs(p.y - 73) % 2).toBe(0); }
  });
  it("knows where there is room", () => {
    const c = city();
    expect(inTheWay(c, stat, open, site, [], 88, 73)).toBe(""); // wall to wall with the house
    expect(inTheWay(c, stat, open, site, [], 87, 73)).toBe("Another building is here");
    expect(inTheWay(c, stat, open, site, [["A tank is in the way", [90, 78, 1, 1]]], 88, 73)).toBe("A tank is in the way");
    expect(inTheWay(c, stat, open, site, [], 131, 73)).toBe("Too far from your centre");
    expect(inTheWay(c, stat, { at: (x) => (x > 93 ? 1 : 0) }, site, [], 88, 73)).toBe("Lava here");
  });
  it("shares houses like the server: closest first, and what can't be completed takes nothing", () => {
    const h = [{ id: 1, x: 0, y: 0 }], w = [{ id: 2, x: 6, y: 0 }, { id: 3, x: 12, y: 0 }, { id: 4, x: 18, y: 0 }];
    expect([...shareHouses(h, w, 0.5, 30)].sort()).toEqual([2, 3]);
    expect([...shareHouses(h, w, 1, 30)]).toEqual([2]);
    expect([...shareHouses(h, w, 2, 30)]).toEqual([]);
    expect([...shareHouses(h, w, 0.5, 10)]).toEqual([2]);
    expect([...shareHouses([...h, { id: 9, x: 24, y: 0 }], w, 2, 30)].length).toBe(1);
  });
  it("warns before a building takes the housing of others", () => {
    const c = city([[3, 2, 0, 100, 73, 1, 0], [4, 3, 0, 106, 73, 1, 0]]);
    expect(housingIf(c, stat, "research", 88, 73)).toEqual({ has: true, lose: [4] });
    expect(housingIf(c, stat, "research", 73, 130)).toEqual({ has: false, lose: [] });
    expect(housingIf(c, stat, "house", 88, 80)).toEqual({ has: true, lose: [] });
  });
  it("tells why you are in the main menu", () => {
    expect(newsLine(["wiped", "Bo"])).toContain("Bo"); expect(newsLine(null)).toBe("");
  });
});
