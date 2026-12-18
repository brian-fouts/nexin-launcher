// Of Fire and Fang step 6b, build mode (docs/arcade/of-fire-and-fang.md step 6b; cto RO1/RO3): the facing cycle on R
// and the wheel (+-100 accumulation, live only while picked), sticky placement, right-click cancel / drop, greyed tiles.
import { describe, expect, it } from "vitest";
import { BuildMode, TURN_HINT, WHEEL_STEP, buildHint, ownSiteAt, tileAction } from "./fangBuildMode";
import { KINDS, buildItems, villageOf, type BuildingRow } from "./fangVillage";

const ST = {
  cost: { wall: { wood: 10 }, gate: { wood: 25 }, tower: { wood: 30, stone: 10 }, torch: { wood: 3 }, brazier: { wood: 8, stone: 4 },
    bell: { wood: 15, stone: 5 }, storehouse: { wood: 20 } },
  upgrade: { wall: [15, 900], gate: [30, 1200] }, settler: { food: 20, water: 10 }, command_r: 30,
};
const V = (wood: number, stone = 20, food = 50, water = 50) => villageOf([food, water, wood, stone, 8, 20, 0, 0, 9])!;
const site = (o: Partial<BuildingRow>): BuildingRow =>
  ({ bid: 5, kind: "wall", x0: 298, y0: 214, x1: 302, y1: 216, stone: false, stage: 0, hp: 10, f: 0, owner: 7, solid: false, ...o });

describe("build mode: facing (RO1/RO3)", () => {
  it("R turns the picked piece through f 0-3 and back; nothing turns with nothing picked", () => {
    const b = new BuildMode();
    expect(b.turn()).toBe(false);
    b.pick("storehouse");
    const seen = [b.f];
    for (let i = 0; i < 4; i++) { b.turn(); seen.push(b.f); }
    expect(seen).toEqual([0, 1, 2, 3, 0]);
  });
  it("the wheel turns one step per +-100 of accumulated deltaY (a trackpad's small deltas don't spin it)", () => {
    const b = new BuildMode();
    expect(b.wheelLive).toBe(false); // no listener with nothing picked
    expect(b.wheel(300)).toBe(0);
    b.pick("tower");
    expect(b.wheelLive).toBe(true);
    for (let i = 0; i < 9; i++) expect(b.wheel(10)).toBe(0); // 90 so far
    expect(b.f).toBe(0);
    expect(b.wheel(10)).toBe(1); // 100: one notch
    expect(b.f).toBe(1);
    expect(b.wheel(WHEEL_STEP)).toBe(1);
    expect(b.f).toBe(2);
    expect(b.wheel(-WHEEL_STEP)).toBe(1);
    expect(b.wheel(-WHEEL_STEP)).toBe(1);
    expect(b.wheel(-WHEEL_STEP)).toBe(1);
    expect(b.f).toBe(3); // backwards wraps
    expect(b.wheel(NaN)).toBe(0);
    b.drop();
    expect(b.wheelLive).toBe(false);
  });
});

describe("build mode: sticky placement, cancel, drop", () => {
  it("the pick and facing survive a place click: three clicks, three place acts with f", () => {
    const b = new BuildMode();
    b.pick("wall"); b.turn();
    const acts = [b.place(300, 215), b.place(304.04, 215), b.place(308, 215)];
    expect(acts).toEqual([
      { t: "place", k: "wall", f: 1, x: 300, y: 215 }, { t: "place", k: "wall", f: 1, x: 304, y: 215 }, { t: "place", k: "wall", f: 1, x: 308, y: 215 },
    ]);
    expect(b.picked).toBe("wall");
    expect(acts.every((a) => !("r" in a!))).toBe(true); // RO1: the old field is gone
  });
  it("a right-click on your own queued site cancels it and keeps the pick; off your sites it drops the pick", () => {
    const rows = [site({}), site({ bid: 6, x0: 310, x1: 314, owner: 9 }), site({ bid: 8, x0: 320, x1: 324, stage: 3 })];
    const b = new BuildMode();
    b.pick("wall");
    expect(b.rightClick(ownSiteAt(rows, 300, 215, 7))).toBe(5);
    expect(b.picked).toBe("wall");
    expect(ownSiteAt(rows, 312, 215, 7)).toBeNull(); // another player's site
    expect(ownSiteAt(rows, 322, 215, 7)).toBeNull(); // built, not queued
    expect(b.rightClick(ownSiteAt(rows, 312, 215, 7))).toBeNull();
    expect(b.picked).toBeNull();
    expect(b.rightClick(ownSiteAt(rows, 300, 215, 7))).toBe(5); // with no pick too
  });
  it("Esc (drop) clears the pick", () => {
    const b = new BuildMode();
    b.pick("gate");
    b.drop();
    expect(b.picked).toBeNull();
    expect(b.place(1, 1)).toBeNull();
  });
  it("the hint slot names the keys while a piece is picked; a refusal note comes first", () => {
    expect(buildHint(null, "wall", "Day 1: ...")).toBe(TURN_HINT);
    expect(TURN_HINT).toBe("R / wheel: turn, Esc: drop");
    expect(buildHint("Can't build there: Not enough wood", "wall", null)).toContain("Not enough");
    expect(buildHint(null, null, "Day 1: ...")).toBe("Day 1: ...");
  });
});

describe("build mode: grey out", () => {
  it("a tile the stock can't pay does nothing (popover stays, nothing picked), shows the shortfall per kind, re-greys live", () => {
    let items = buildItems(ST, V(7, 2));
    const wall = items.find((i) => i.key === "wall")!, tower = items.find((i) => i.key === "tower")!;
    expect(wall.poor).toBe(true);
    expect(wall.parts).toEqual([{ n: -3, key: "fang-wood" }]); // the price strip: the shortfall
    expect(wall.price).toBe("10 wood"); // the tooltip: the whole cost
    expect(tower.parts).toEqual([{ n: -23, key: "fang-wood" }, { n: -8, key: "fang-stone" }]);
    expect(items.find((i) => i.key === "torch")!.poor).toBe(false);
    expect(items.find((i) => i.key === "upgrade")!.parts).toEqual([{ n: -13, key: "fang-stone" }]); // settler / upgrade follow the rule
    expect(tileAction("wall", items, KINDS)).toBe("none");
    expect(tileAction("upgrade", items, KINDS)).toBe("none");
    expect(tileAction("torch", items, KINDS)).toBe("pick");
    items = buildItems(ST, V(10, 20)); // the stock changed: re-greyed on the next view
    expect(items.find((i) => i.key === "wall")!.poor).toBe(false);
    expect(items.find((i) => i.key === "wall")!.parts).toEqual([{ n: 10, key: "fang-wood" }]);
    expect(tileAction("wall", items, KINDS)).toBe("pick");
    expect(tileAction("settler", items, KINDS)).toBe("buy");
  });
});
