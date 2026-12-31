// Of Fire and Fang step 5's client logic: the Build popover (buy only there), the orders' keys (never WASD), the stock
// counters, the first-match hints, the server's building rows and its footprint snap (the ghost stands where the
// server will build).
import { describe, expect, it } from "vitest";
import { HUD_BAR, TILE, playArea, rectsOverlap, shopDefLayout, shopLayout, tileRects, tooltip, costText } from "./shopLogic";
import {
  BOX, BUILD_SHOP, KINDS, ORDERS, ORDER_KEYS, LOCK_KEY, lockLine, lockShown, lockTile, PICK_KEYS, boxOn, buildItems, buildingRows, firstHint, footprint, nearest, stockCounters,
  villageOf, villageRows,
  darkFollowersLine, duskDarkLine, sentOutLine, followAct, villagerAt, villageRows as vRows,
} from "./fangVillage";
import { tileRefusal } from "./fangBuildMode";
import mapData from "./fangMap.json";

const ST = {
  cost: { wall: { wood: 10 }, gate: { wood: 25 }, tower: { wood: 30, stone: 10 }, torch: { wood: 3 }, brazier: { wood: 8, stone: 4 },
    bell: { wood: 15, stone: 5 }, storehouse: { wood: 20 } },
  upgrade: { wall: [15, 900], gate: [30, 1200] }, settler: { food: 20, water: 10 }, command_r: 30,
};
const V = (food = 50, water = 50, wood = 200, stone = 20, alive = 8, cap = 20, settlers = 0, hungry = 0, people = 9) =>
  villageOf([food, water, wood, stone, alive, cap, settlers, hungry, people])!;

describe("the Build popover (owner: buying lives in a popover, never the command bar)", () => {
  it("every building, a settler and the stone upgrade, in one grid that fits 1280 x 720 without scrolling", () => {
    expect(BUILD_SHOP.items.map((i) => i.key)).toEqual([...KINDS.filter((k) => k !== "forge"), "settler", "upgrade", "forge"]);
    const { w, h } = playArea(1280, 720, HUD_BAR);
    expect(shopLayout(BUILD_SHOP.items.length, w, h).fits).toBe(true);
    expect(BUILD_SHOP.key).toBe("b");
  });
  it("prices are in goods ('30 wood + 10 stone'); a cell you can't pay is poor, and the tooltip says so", () => {
    const items = buildItems(ST, V(50, 50, 25, 5));
    const tower = items.find((i) => i.key === "tower")!, wall = items.find((i) => i.key === "wall")!;
    expect(costText(tower)).toBe("30 wood + 10 stone");
    expect(tower.poor).toBe(true);
    expect(wall.poor).toBe(false);
    expect(tooltip(tower, 0).lines[0]).toBe("Cost: 30 wood + 10 stone");
    expect(tooltip(tower, 0).can).toBe(false);
    expect(tooltip(wall, 0).can).toBe(true);
    expect(costText(items.find((i) => i.key === "settler")!)).toBe("20 food + 10 water");
    expect(costText(items.find((i) => i.key === "upgrade")!)).toBe("15 stone");
  });
  it("tile layout (verifier 5-local #1): slot number, price and icon never overlap, two-good prices included", () => {
    const items = buildItems(ST, V());
    expect(items.find((i) => i.key === "tower")!.parts).toEqual([{ n: 30, key: "fang-wood" }, { n: 10, key: "fang-stone" }]);
    expect(items.find((i) => i.key === "settler")!.parts).toEqual([{ n: 20, key: "food" }, { n: 10, key: "water" }]);
    for (const [W, H] of [[1280, 720], [1920, 1080], [1024, 640]]) {
      const { w, h } = playArea(W, H, HUD_BAR);
      const { cell, fits } = shopLayout(BUILD_SHOP.items.length, w, h);
      expect(fits).toBe(true);
      for (const it of items) {
        const r = tileRects(cell, it.hot ?? "", it, BUILD_SHOP.bigPics);
        expect(r.pic.x1 - r.pic.x0, `${it.key}: the picture ~70% (DM14)`).toBeGreaterThanOrEqual(0.66 * cell);
        const where = `${it.key} @${W}x${H} cell ${cell}`;
        expect(rectsOverlap(r.hot, r.cost), `${where}: number/price`).toBe(false);
        expect(rectsOverlap(r.pic, r.cost), `${where}: icon/price`).toBe(false);
        expect(rectsOverlap(r.hot, r.pic), `${where}: number/icon`).toBe(false);
        for (const q of [r.hot, r.pic, r.cost]) { // inside the tile
          expect(q.x0, where).toBeGreaterThanOrEqual(0); expect(q.x1, where).toBeLessThanOrEqual(cell);
          expect(q.y0, where).toBeGreaterThanOrEqual(0); expect(q.y1, where).toBeLessThanOrEqual(cell);
        }
      }
    }
  });
  it("the tile model matches hud.css (one-line price, parts in the bottom row, 12 px icons)", async () => {
    // @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
    const { readFileSync } = await import("node:fs");
    const css: string = readFileSync(new URL("./hud.css", import.meta.url), "utf8");
    expect(css).toContain(`.shop-cell .cost .ic[title="water"] { filter: brightness(1.6); }`); // the small bucket on every price
    expect(css).toMatch(/\.shop-cell \.cost \{[^}]*white-space: nowrap;[^}]*line-height: 12px;/);
    expect(css).toMatch(/\.shop-cell \.cost\.parts \{[^}]*bottom: 2px;/);
    expect(css).toMatch(new RegExp(`\\.shop\\.big \\.shop-cell \\.pic \\{[^}]*top: ${TILE.bigTop}px;`));
    expect(css).toMatch(/\.shop\.big \.shop-cell \.cost, \.shop\.big \.shop-cell \.cost\.parts \{[^}]*bottom: 2px;/);
    // the real check is scripts/fang-shop-check.mjs: the rendered boxes in Chrome, zero overlap (live r2)
    expect(css).toMatch(new RegExp(`\\.shop-cell \\.cost \\.ic \\{[^}]*width: ${TILE.icon}px; height: ${TILE.icon}px;`));
    expect(css).toMatch(/\.shop-cell \.hot \{[^}]*left: 4px; top: 2px; font-size: 10px;/);
  });
  it("a full village greys the settler out", () => {
    const s = buildItems(ST, V(99, 99, 99, 99, 19, 20, 1)).find((i) => i.key === "settler")!;
    expect(s.full).toBe(true);
    expect(tooltip(s, 0).can).toBe(false);
  });
});

describe("the Settler tile shows the price now (SD: cheaper below the starting size)", () => {
  const tile = (r: number[]) => buildItems(ST, villageOf(r)).find((i) => i.key === "settler")!;
  const BASE = [50, 50, 200, 20, 8, 20, 0, 0, 9];
  const ABOUT = "A new worker arrives at the next dawn.";
  it("at the starting size: the base price, the plain tooltip", () => {
    const s = tile([...BASE, 20, 10]);
    expect(costText(s)).toBe("20 food + 10 water");
    expect(s.about).toBe(ABOUT);
  });
  it("below it: the view's price on the tile and in the tooltip, which says why; the line fits the tip strip", () => {
    const s = tile([...BASE, 13, 7]);
    expect(s.parts).toEqual([{ n: 13, key: "food" }, { n: 7, key: "water" }]);
    expect(tooltip(s, 0).lines).toEqual(["Cost: 13 food + 7 water", `${ABOUT} Cheaper while the village is below its starting size.`, "Click to get it"]);
    for (const [W, H] of [[1280, 720], [1920, 1080]]) {
      const { w, h } = playArea(W, H, HUD_BAR);
      expect(s.about!.length * TILE.charW).toBeLessThan(shopDefLayout(BUILD_SHOP, w, h).width - 48); // one line, no "..."
    }
  });
  it("short of the price now: greyed, and the shortfall and refusal are counted from it", () => {
    const s = tile([14, 5, 0, 0, 6, 20, 0, 0, 7, 15, 8]);
    expect(s.poor).toBe(true);
    expect(s.parts).toEqual([{ n: -1, key: "food" }, { n: -3, key: "water" }]);
    expect(tileRefusal("settler", [s])).toBe("Not enough food (1 more) and water (3 more)");
    expect(tile([15, 8, 0, 0, 6, 20, 0, 0, 7, 15, 8]).poor).toBe(false); // the base price would refuse it
  });
  it("an older server's 9 entries (or broken ones): the static's base price", () => {
    for (const r of [BASE, [...BASE, 13], [...BASE, 0, 0], [...BASE, NaN, 7], [...BASE, null as any, null as any]]) {
      expect(villageOf(r)!.price).toBeUndefined();
      expect(costText(tile(r))).toBe("20 food + 10 water");
      expect(tile(r).about).toBe(ABOUT);
    }
    expect(villageOf(BASE.slice(0, 8))).toBeNull();
    expect(costText(buildItems(ST, null).find((i) => i.key === "settler")!)).toBe("20 food + 10 water");
  });
  it("the tile stays the same while neither the price nor the stock changes (SD-R8)", () => {
    const more = [...BASE, 13, 7];
    more[7] = 3; more[8] = 8; // hungry, people
    expect(tile(more)).toEqual(tile([...BASE, 13, 7]));
  });
});

describe("orders on the command bar (WASD is movement only)", () => {
  it("follow, gather, build sites, hunt, hold, ring: keys clear of WASD, B (Build), R (turn), C and the build digits", () => {
    expect(ORDERS.map((o) => o.key)).toEqual(["follow", "gather", "build", "hunt", "guard", "repair", "teardown", "hold", "ring", "burn"]); // step 9: Guard; RP: Repair
    expect(ORDER_KEYS.v).toBe("repair");
    expect(ORDER_KEYS.i).toBe("burn"); // step 9 (N9)
    expect(ORDER_KEYS.t).toBe("hunt");
    const taken = ["w", "a", "s", "d", "b", "r", "c", "escape", ...Object.keys(PICK_KEYS)];
    for (const k of Object.keys(ORDER_KEYS)) expect(taken).not.toContain(k);
    expect(new Set(Object.keys(ORDER_KEYS)).size).toBe(ORDERS.length);
  });
});

describe("lock the gates (owner 2026-12-31: \"lock the door at night\")", () => {
  const gate = (stage: number) => [{ kind: "gate", stage }], wall = [{ kind: "wall", stage: 3 }];
  it("its tile shows at dusk and night with a finished gate, and says what a press does", () => {
    for (const p of ["dusk", "night"]) expect(lockShown(p, gate(3)), p).toBe(true);
    for (const p of ["day", "dawn"]) expect(lockShown(p, gate(3)), p).toBe(false);
    expect(lockShown("night", gate(2)) || lockShown("night", wall)).toBe(false);
    expect([lockTile(false).label, lockTile(true).label]).toEqual(["Lock gates", "Open gates"]);
    expect(lockLine(true)).not.toBe(lockLine(false));
  });
  it("its key is free: no movement key, no other order's", () => {
    for (const k of ["w", "a", "s", "d", "b", "r", ...Object.keys(ORDER_KEYS), ...Object.keys(PICK_KEYS)]) expect(k).not.toBe(LOCK_KEY);
  });
});

describe("stock in the top bar, villagers in the status box", () => {
  it("food, water, wood, stone in that order; the hungry show in the status rows", () => {
    const v = V(12, 34, 56, 7, 8, 20, 2, 3);
    expect(stockCounters(v).map((r) => r.value)).toEqual([12, 34, 56, 7]);
    expect(villageRows(v)).toEqual([["Villagers", "8/20 (+2 at dawn)"], ["Hungry", "3: feed them by dawn or they starve"]]);
    expect(villageRows({ ...v, rep: 3 })[0]).toEqual(["Villagers", "8/20 (+2 at dawn), 3 to repair"]); // RP item 7
    expect(villageRows({ ...v, rep: 3, mend: 1 })[0][1]).toBe("8/20 (+2 at dawn), 3 to repair, 1 on it");
    expect(villageOf([1, 2, 3])).toBe(null);
  });
});

describe("first-match hints (HUD hint slot)", () => {
  const h = (o: Partial<Parameters<typeof firstHint>[0]>) => firstHint({ day: 1, phase: "day", v: V(), built: {}, litTorches: 8, ...o });
  it("day 1: water, then food, then wood, then a wall; then quiet", () => {
    expect(h({ v: V(50, 4) })).toContain("river");
    expect(h({ v: V(4, 50) })).toContain("berries");
    expect(h({ v: V(4, 50) })).toContain("hunt deer (T by a herd)");
    expect(h({ v: V(50, 50, 20) })).toContain("chop wood");
    expect(h({})).toContain("build a wall");
    expect(h({ built: { wall: 1 } })).toContain("build a torch at the wall"); // first 10 minutes: the chain goes on
  });
  it("first 10 minutes H5-H8 after the wall, in order, a built step skipped; the ring until the dusk warning", () => {
    const after = (built: Record<string, number>, o: object = {}) => h({ built: { wall: 1, torch: 4, ...built }, torch0: 4, ringN: 8, ...o });
    expect(after({})).toBe("Light the night: build a torch at the wall (B, 4). Inside the light your archers see vampires");
    expect(after({ torch: 5 })).toBe("A watchtower (B, 5) puts a soldier's bow 8 m up: 30 m range. Needs 10 stone (G at the quarry)");
    expect(after({ torch: 5, tower: 1 })).toBe("An alarm bell (B, 6) calls everyone when a vampire is seen");
    expect(after({ tower: 1 })).toContain("build a torch"); // H5 first even with a tower built
    expect(after({ torch: 5, bell: 1 })).toContain("A watchtower"); // H6 before the bell's skip shows
    expect(after({ torch: 5, tower: 1, bell: 1, gate: 1 })).toBe("Close the ring: 2 of 8 walls. Gaps let beasts in");
    expect(after({ torch: 5, tower: 1, bell: 1, wall: 7, gate: 1 })).toBe(null); // closed
    expect(after({ torch: 5, tower: 1, bell: 1 }, { dusk60: true })).toBe(null); // the dusk warning takes over
    expect(after({ torch: 5, tower: 1, bell: 1 }, { ringN: undefined })).toBe(null); // ring unknown: skipped
    expect(after({}, { day: 2 })).toBe(null); // day 1 only
  });
  it("dusk: torches; night: the bell; day 2: nothing", () => {
    expect(h({ phase: "dusk" })).toContain("torches");
    expect(h({ phase: "night" })).toContain("alarm bell");
    expect(h({ phase: "night", built: { bell: 1 } })).toContain("Q by the bell");
    expect(h({ day: 2, phase: "day" })).toBe(null);
  });
});

describe("building rows and the server's snap (fang_village.footprint)", () => {
  it("rows parse; unknown kinds are dropped", () => {
    const r = buildingRows([[7, 2, 298, 212, 302, 216, 0, 3, 100], [8, 99, 0, 0, 1, 1, 0, 0, 0]]);
    expect(r).toEqual([{ bid: 7, kind: "tower", x0: 298, y0: 212, x1: 302, y1: 216, stone: false, stage: 3, hp: 100, f: 0, owner: 0, solid: true }]);
    // step 6b rows: f, the owner's hero uid, solid
    expect(buildingRows([[9, 0, 300, 212, 302, 216, 0, 0, 10, 3, 42, 0]])[0]).toMatchObject({ f: 3, owner: 42, solid: false });
    expect(nearest(r, 300, 214, ["tower"])?.bid).toBe(7);
    expect(nearest(r, 300, 214, ["wall"])).toBe(null);
  });
  it("the same rect as the server's (Python round, half to even), turned with R", () => {
    const m = mapData as any;
    // step 5: the 90 m map (old spots moved by -210, -142: whole 2 m cells, the same snaps)
    expect(footprint("wall", 90, 73, true, m)).toEqual({ x0: 88, y0: 72, x1: 92, y1: 74 });
    expect(footprint("wall", 91, 73, false, m)).toEqual({ x0: 90, y0: 70, x1: 92, y1: 74 });
    expect(footprint("tower", 90.9, 72.2, true, m)).toEqual({ x0: 88, y0: 70, x1: 92, y1: 74 });
    expect(footprint("storehouse", 123, 108, true, m)).toEqual({ x0: 120, y0: 106, x1: 126, y1: 110 });
    expect(footprint("gate", 89, 73, true, m)).toEqual({ x0: 86, y0: 72, x1: 90, y1: 74 });
  });
  it("shade boxes are the art spec's, centred and turned with the footprint; torch, brazier, bell cast none", () => {
    expect(boxOn("wall", { x0: 298, y0: 214, x1: 302, y1: 216 })!.map((v) => +v.toFixed(2))).toEqual([298, 214.7, 302, 215.3, 2.8]);
    const g = boxOn("gate", { x0: 300, y0: 212, x1: 302, y1: 216 })!;
    expect([g[2] - g[0], g[3] - g[1], g[4]].map((v) => +v.toFixed(2))).toEqual([0.6, 4, 2.8]);
    expect(BOX.tower).toEqual([3, 3, 8.2]);
    expect(BOX.storehouse).toEqual([6, 4, 3.5]);
    expect([BOX.torch, BOX.brazier, BOX.bell]).toEqual([null, null, null]);
  });
});

describe("step 6c followers (cto FO1)", () => {
  const units = [{ uid: 5, kind: 2, x: 10, y: 10 }, { uid: 6, kind: 6, x: 11, y: 10 }, { uid: 7, kind: 1, x: 10.2, y: 10 }, { uid: 8, kind: 0, x: 10, y: 10.1 }];
  it("F names the worker or soldier under the cursor (never a hero or a vampire), else none", () => {
    expect(villagerAt(units, 10.1, 10)).toBe(5);
    expect(villagerAt(units, 11.1, 10)).toBe(6);
    expect(villagerAt(units, 20, 20)).toBe(null);
    expect(villagerAt([units[2], units[3]], 10, 10)).toBe(null);
  });
  it("F4 (cto): a chopper drawn at its trunk is picked where it is drawn, not at its server spot", () => {
    const chopper = [{ uid: 9, kind: 2, x: 30, y: 30 }];
    const drawn = (uid: number) => (uid === 9 ? { ox: 1.4, oy: 0 } : null);
    expect(villagerAt(chopper, 31.4, 30, 1.5, drawn)).toBe(9);
    expect(villagerAt(chopper, 28.5, 30, 1.5, drawn)).toBe(null); // 1.5 m behind the server spot: 2.9 m from the drawn one
    expect(villagerAt(chopper, 28.5, 30)).toBe(9); // without the offset the old (server-spot) pick
  });
  it("F sends the id, and nothing with nobody under the cursor; Shift+F sends `all`", () => {
    expect(followAct(false, 5)).toEqual({ t: "order", o: "follow", v: 5 });
    expect(followAct(false, null)).toBe(null);
    expect(followAct(true, 5)).toEqual({ t: "order", o: "follow", all: true });
  });
  it("the status rows count your followers; the dusk line counts them", () => {
    const v = { stock: { food: 0, water: 0, wood: 0, stone: 0 }, alive: 8, cap: 20, settlers: 0, hungry: 0, people: 9 };
    expect(vRows(v, 2)).toContainEqual(["Following you", "2"]);
    expect(vRows(v).some((r) => r[0] === "Following you")).toBe(false);
    expect(darkFollowersLine(1)).toBe("1 of your followers is outside the light");
    expect(darkFollowersLine(4)).toBe("4 of your followers are outside the light");
    expect(sentOutLine(1)).toBe("1 sent out at night is outside the light"); // step 11 item 7
    expect(sentOutLine(2)).toBe("2 sent out at night are outside the light");
    expect(duskDarkLine(2, 1)).toBe("2 of your followers are outside the light; 1 sent out at night is outside the light");
    expect(duskDarkLine(0, 3)).toBe("3 sent out at night are outside the light");
    expect(duskDarkLine(1, 0)).toBe("1 of your followers is outside the light");
    expect(duskDarkLine(0, 0)).toBeNull();
  });
});
