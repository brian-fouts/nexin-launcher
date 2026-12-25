// Owner 2026-12-11: "buying from the shop should be left click to hit the button" (plan docs/arcade/flintlock-flags.md
// "Owner feedback: shop, keys, armory, spawn grace" step 2, tech F2). The real shared Shop (shop.ts) in a tiny DOM:
// a left or right click on a cell buys, the middle button doesn't, a disabled / maxed cell buys nothing, and no cell
// click ever reaches a listener on the window or document (where a game's fire / walk / move input could be).
// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readFileSync, readdirSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { miniDom, type MiniDom, type MiniEl } from "./miniDom.fixture";
import { SHOPS, type ShopItem } from "./shopLogic";

let dom: MiniDom;
beforeEach(() => {
  dom = miniDom();
  vi.stubGlobal("document", dom.document);
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("fetch", () => Promise.reject(new Error("no network in tests")));
});
afterEach(() => { vi.unstubAllGlobals(); });

const DEF = SHOPS["bling-my-grunt"];
const items = (max: string[] = []): ShopItem[] => DEF.items.map((i) => ({ key: i.key, label: i.key, level: max.includes(i.key) ? 20 : 1,
  max: 20, cost: 10 }));

async function mount() {
  const { Shop } = await import("./shop");
  const bought: string[] = [];
  const shop = new Shop(dom.hud as any, DEF, "bling-my-grunt", (k) => bought.push(k));
  shop.open();
  const cells = dom.hud.all("shop-cell");
  const reached: string[] = []; // anything a game could hear: the window and the document
  for (const t of ["pointerdown", "pointerup", "click", "mousedown"]) {
    dom.window.addEventListener(t, () => reached.push(`window ${t}`));
    dom.document.addEventListener(t, () => reached.push(`document ${t}`));
  }
  return { shop, cells, bought, reached };
}
const click = (cell: MiniEl, button: number, pointerType = "mouse") => {
  const down = dom.dispatch(cell, "pointerdown", { button, pointerType });
  dom.dispatch(cell, "pointerup", { button, pointerType });
  return down;
};

describe("shop cells: a left or right click buys, nothing leaks to the game (F2)", () => {
  it("left click buys, right click buys, a tap buys, the middle button does nothing", async () => {
    const { shop, cells, bought } = await mount();
    shop.update(items(), 1000);
    click(cells[0], 0);
    click(cells[1], 2);
    click(cells[2], 0, "touch");
    click(cells[3], 1);
    expect(bought).toEqual([DEF.items[0].key, DEF.items[1].key, DEF.items[2].key]);
  });

  it("every pointerdown on a cell calls preventDefault and stops there: the window and document never see it", async () => {
    const { shop, cells, reached } = await mount();
    shop.update(items(), 1000);
    for (const b of [0, 1, 2]) {
      const e = dom.dispatch(cells[0], "pointerdown", { button: b });
      expect(e.defaultPrevented, `button ${b}`).toBe(true);
    }
    expect(reached).toEqual([]);
  });

  it("a disabled cell (away from the shop) and a maxed cell buy nothing, on either button", async () => {
    const { shop, cells, bought, reached } = await mount();
    shop.update(items(), 1000, true); // all cells off
    for (const b of [0, 2]) dom.dispatch(cells[0], "pointerdown", { button: b });
    shop.update(items([DEF.items[1].key]), 1000); // in reach again; item 1 is at its cap
    for (const b of [0, 2]) dom.dispatch(cells[1], "pointerdown", { button: b });
    expect(bought).toEqual([]);
    expect(reached).toEqual([]);
  });

  it("the tooltip says a click buys (no 'right-click' left in the shop's words)", async () => {
    const { shop, cells } = await mount();
    shop.update(items(), 1000);
    const text = (e: MiniEl): string => e.textContent + e.children.map(text).join(" ");
    expect(text(shop.el as any)).toContain("Click an item to buy it");
    dom.dispatch(cells[0], "pointerenter");
    expect(text(shop.el as any)).toContain("Click to buy");
    expect(text(shop.el as any).toLowerCase()).not.toContain("right-click");
  });
});

// The shop popover lives in the HUD layer, a sibling of the canvas (main.ts), so a cell click can only reach a game's
// listeners on the window or document, and the cell stops it there. Grep every shop game: any pointer / mouse / click
// listener on the window or document must be one the per-game tests drive (flintlockShopClick, chonkShopClick).
// @ts-ignore
const dir = new URL("./", import.meta.url);
const games: { f: string; src: string }[] = (readdirSync(dir) as string[])
  .filter((f: string) => f.endsWith(".ts") && !f.includes(".test.") && !f.includes(".fixture."))
  .map((f: string) => ({ f, src: readFileSync(new URL(f, dir), "utf8") as string }))
  .filter(({ src }: { src: string }) => src.includes("new Shop("));
const COVERED: Record<string, string[]> = { "flintlock.ts": ["window pointerup"], "castle.ts": ["window pointerup"],
  "fang.ts": ["window pointerup"] }; // fang: the step 9 box select (fangShopClick.test.ts)

describe("shop games' window / document pointer listeners are all covered by a cell-click test (F2)", () => {
  it("finds the shop games", () => {
    expect(games.map((g) => g.f).sort()).toEqual(["bling.ts", "castle.ts", "chonk.ts", "fang.ts", "flintlock.ts", "nebulaGarage.ts"]); // Nebula: nebula.ts listens, nebulaGarage.test.ts clicks
  });
  for (const { f, src } of games) {
    it(`${f}: no unchecked pointer/mouse/click listener on window or document`, () => {
      const found = [...src.matchAll(/\b(window|document)\.addEventListener\("((?:pointer|mouse)\w*|click|dblclick|contextmenu)"/g)]
        .map((m) => `${m[1]} ${m[2]}`);
      expect(found).toEqual(COVERED[f] ?? []);
    });
  }
});
