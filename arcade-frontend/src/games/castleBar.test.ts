import { describe, expect, it } from "vitest";
import { BUILD_SHOP, HOTKEYS, HUD_ACTIONS, ORDER, PICK_KEYS, buildItems, kindForKey, pickKeys } from "./castleBar";
import { HUD_BAR, playArea, shopLayout, tooltip } from "./shopLogic";
import { GAMES } from "../info";
import { barLayout } from "./commandBarLogic";
import castleSrc from "./castle.ts?raw";

describe("Castle Squabble command bar (brief \"The Troll returns\")", () => {
  it("13 building tiles, the Troll Quarry after the Minotaur Pen", () => {
    expect(ORDER).toHaveLength(13);
    expect(new Set(ORDER).size).toBe(13);
    expect(ORDER.indexOf("quarry")).toBe(ORDER.indexOf("stable") + 1);
    expect(castleSrc).toMatch(/from "\.\/castleBar"/); // the game uses this order and these keys
  });

  it("T picks the Troll Quarry; every other key is unchanged", () => {
    expect(kindForKey("T")).toBe("quarry");
    expect(kindForKey("t")).toBe("quarry");
    const before = { "1": "barracks", "2": "range", "3": "archery", "4": "kennel", "5": "stable", "6": "mage", "7": "workshop",
      "8": "roost", "9": "aerie", "0": "tower", "-": "shrine", "=": "bank" };
    for (const [key, kind] of Object.entries(before)) expect(kindForKey(key), key).toBe(kind);
    for (const taken of ["r", "R", "c", "C", "Escape", "ArrowLeft"]) expect(kindForKey(taken), taken).toBeNull();
    expect(Object.keys(HOTKEYS).sort()).toEqual([...ORDER].sort());
    expect(new Set(Object.values(HOTKEYS)).size).toBe(ORDER.length);
    expect(PICK_KEYS).toContain("T");
  });

  it("the key list is built from the bar, and the lobby's How to Play shows it", () => {
    expect(PICK_KEYS).toBe("1-9, 0, -, =, T");
    expect(pickKeys(["T", "=", "2", "1", "0"])).toBe("1, 2, 0, =, T");
    expect(pickKeys(["3", "1", "2", "5"])).toBe("1-3, 5");
    const castle = GAMES.find((g) => g.slug === "castle-squabble")!;
    expect(castle.controls[0]).toContain(`(${PICK_KEYS})`);
    expect(castle.controls[0]).not.toContain("(1-9, 0, -)");
  });

  it("the HUD bar fits one row on a 1920 px window", () => {
    expect(barLayout(HUD_ACTIONS.length, 1920).rows).toBe(1);
  });
});

// owner 2026-12-12: "the shop never lives in the hud on any game. ever. the shop is always a menu that you open. the hud
// has game actions. one of those actions should be to open the shop ... you may never, ever sell anything out of the hud"
describe("Castle Squabble: buildings are bought in the Build popover, never on the HUD", () => {
  const tiles = castleSrc.slice(castleSrc.indexOf("cmd.setTiles("), castleSrc.indexOf("]);", castleSrc.indexOf("cmd.setTiles(")));
  it("the HUD bar's tiles are actions only: Build and the Rescue Strike", () => {
    expect([...tiles.matchAll(/key: "(\w+)"/g)].map((m) => m[1])).toEqual(HUD_ACTIONS);
    expect(tiles).not.toMatch(/ORDER|cost/);
    expect(castleSrc).not.toMatch(/cmd\.update\((k|sel)\b/); // no building tile is ever painted on the bar
  });
  it("Build (B) opens the popover through toggleShop; no shop building, so it is always open-able", () => {
    expect(tiles).toMatch(/hot: BUILD_SHOP\.key\.toUpperCase\(\)[\s\S]*?onClick: \(\) => toggleShop\("build"\)/);
    expect(castleSrc).toMatch(/BUILD_SHOP\.key\) toggleShop\("build"\)/);
    expect(BUILD_SHOP.key).toBe("b");
    expect(kindForKey("b")).toBeNull();
  });
  it("every building is a cell with its hotkey, and all 13 fit at 1280 x 720 without scrolling", () => {
    expect(BUILD_SHOP.items.map((i) => i.key)).toEqual(ORDER);
    for (const i of BUILD_SHOP.items) expect(i.hot).toBe(HOTKEYS[i.key]);
    const a = playArea(1280, 720, HUD_BAR);
    expect(shopLayout(ORDER.length, a.w, a.h).fits).toBe(true);
  });
  it("a cell shows the price, how many you own, and what it does", () => {
    const kinds = Object.fromEntries(ORDER.map((k, n) => [k, { label: k, cost: 100 + n, desc: `${k} does things`, owned: n % 2 }]));
    const items = buildItems(kinds);
    expect(items.map((i) => i.key)).toEqual(ORDER);
    expect(items[1].badge).toBe("x1");
    expect(items[0].badge).toBe("");
    const t = tooltip(items[0], 50);
    expect(t.can).toBe(false);
    expect(t.lines.join(" ")).toContain("Cost: 100g");
    expect(t.lines).toContain("barracks does things");
  });
});
