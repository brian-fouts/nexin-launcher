// Chonk Sticks inventory step 8 (docs/arcade/chonk-sticks.md step 8; tech C42): each item on its own key (feedback 94dd9664),
// nothing on w a s d u space r, a held key's repeat ignored, AZERTY; each slot tile's look; Giant's Arm's two targets;
// the bar's layout (BAR_H unchanged); the shop with the Items group fits with no scrollbar; the Items group's cells.
import { describe, expect, it } from "vitest";
import { ARM_GRAB, ARM_THROW, ITEM_HOT, PASSIVE, SlotLooks, tileLabel, CHONK_GRID, armGrab, armLanding, flareText, itemKey, itemKeyUp, slotOf } from "./chonkInventoryLogic";
import { ITEM_KEYS, chonkItemShopItems, sellValue, type ItemCatalog, type InvRow } from "./chonkShopLogic";
import { BAR_H, GAP, PAD, ROW_H, TILE_W, barLayout, freeWidthGrid, gridLayout, leftWidth, nameFits, nameW } from "./commandBarLogic";
import { boardLayout } from "./hudLogic";
import { HUD_BAR, SHOPS, playArea, shopDefLayout, tooltip } from "./shopLogic";

const CAT: ItemCatalog = {
  flare: { name: "Flare", kind: "consumable", price: 50, charges: 1, cap: 3, cd: 1, text: "Throw at the cursor: lifts the fog." },
  wall: { name: "Wall", kind: "consumable", price: 85, charges: 1, cap: 1, cd: 1, text: "Plant a palisade." },
  totem: { name: "Healing totem", kind: "consumable", price: 30, charges: 1, cap: 2, cd: 1, text: "Heals." },
  backhook: { name: "Backhook", kind: "permanent", price: 400, charges: 1, cap: 1, cd: 0, text: "Catches." },
  bouncy: { name: "Bouncy hook", kind: "permanent", price: 350, charges: 1, cap: 1, cd: 0, text: "Grows." },
  grapple: { name: "Grappling hook", kind: "permanent", price: 450, charges: 1, cap: 1, cd: 25, text: "Pulls you." },
  arm: { name: "Giant's Arm", kind: "permanent", price: 400, charges: 1, cap: 1, cd: 25, text: "Lobs a chonk." },
  mines: { name: "Land mines", kind: "permanent", price: 400, charges: 3, cap: 3, cd: 1, text: "Up to 3 mines." },
  bloodletter: { name: "Bloodletter", kind: "permanent", price: 400, charges: 1, cap: 1, cd: 0, text: "Dragged foes bleed." },
};
const key = (code: string, k: string, o: Record<string, boolean> = {}) => ({ code, key: k, ...o });

describe("item keys (feedback 94dd9664; WASD is movement only)", () => {
  it("the owner's keys: flare F, throw Q, wall C, mine E, grapple X, the forgotten one Z", () => {
    expect(ITEM_HOT).toEqual({ flare: "F", arm: "Q", wall: "C", mines: "E", grapple: "X", totem: "Z" });
    for (const [item, hot] of Object.entries(ITEM_HOT)) expect(itemKey(key(`Key${hot}`, hot.toLowerCase()))).toBe(item);
  });
  it("every item of the catalog has a key or is always on, never both", () => {
    for (const item of Object.keys(CAT)) expect(item in ITEM_HOT, item).toBe(!PASSIVE.has(item));
  });
  it("the key finds its item in whatever slot it is", () => {
    expect(slotOf([["flare", 1, 0], 0, ["wall", 1, 0], 0, 0, 0], "wall")).toBe(2);
    expect(slotOf([["wall", 1, 0], ["flare", 1, 0], 0, 0, 0, 0], "wall")).toBe(0);
    expect(slotOf([0, 0, 0, 0, 0, 0], "wall")).toBe(-1);
  });
  it("nothing on w a s d u space r (or arrows, Esc, digits)", () => {
    for (const [c, k] of [["KeyW", "w"], ["KeyA", "a"], ["KeyS", "s"], ["KeyD", "d"], ["KeyU", "u"], ["Space", " "], ["KeyR", "r"],
      ["ArrowUp", "ArrowUp"], ["Escape", "Escape"], ["Digit1", "1"]]) expect(itemKey(key(c, k))).toBe(null);
  });
  it("a held key's repeat and modified keys are ignored", () => {
    expect(itemKey(key("KeyQ", "q", { repeat: true }))).toBe(null);
    for (const m of ["ctrlKey", "metaKey", "altKey", "shiftKey"]) expect(itemKey(key("KeyE", "e", { [m]: true }))).toBe(null);
    expect(itemKeyUp(key("KeyQ", "q", { repeat: true }))).toBe("arm"); // a release still ends the Arm's hold
  });
  it("by the key's label on AZERTY and QWERTZ, by its place on a layout without Latin letters", () => {
    expect(itemKey(key("KeyQ", "a"))).toBe(null); // AZERTY: walks left
    expect(itemKey(key("KeyA", "q"))).toBe("arm");
    expect(itemKey(key("KeyZ", "w"))).toBe(null); // AZERTY: walks up
    expect(itemKey(key("KeyW", "z"))).toBe("totem");
    expect(itemKey(key("KeyZ", "y"))).toBe(null); // QWERTZ
    expect(itemKey(key("KeyF", "\u0430"))).toBe("flare"); // Russian
  });
});

describe("slot tiles (A6, C42)", () => {
  it("empty, charges, cooldown sweep, passive, mines left + refill", () => {
    const L = new SlotLooks();
    const inv: InvRow[] = [0, ["flare", 2, 0], ["grapple", 1, 125], ["backhook", 1, 0], ["mines", 1, 0, 150], ["mines", 0, 0, 50]];
    const [e, fl, gr, bh, m1, m0] = L.looks(inv, CAT);
    expect(e).toMatchObject({ item: null, empty: true, cost: "", cool: 0 });
    expect(e.hot).toBe("");
    expect([fl.hot, gr.hot, bh.hot, m1.hot]).toEqual(["F", "X", "", "E"]);
    expect(fl).toMatchObject({ item: "flare", label: "Flare", cost: "2", cool: 0, passive: false, empty: false });
    expect(gr.cool).toBeCloseTo(12.5 / 25); // a 25 s cooldown half run
    expect(gr.cost).toBe("");
    expect(bh).toMatchObject({ passive: true, cool: 0, cost: "" });
    expect(PASSIVE.has("bouncy")).toBe(true);
    expect(m1).toMatchObject({ cost: "1", dim: false, fill: 0 }); // refill just started (the longest seen = full turn)
    expect(m0).toMatchObject({ cost: "0", dim: true });
    const later = L.looks([0, 0, 0, 0, ["mines", 1, 0, 75], 0], CAT)[4];
    expect(later.fill).toBeCloseTo(0.5);
  });
  it("a recast longer than the catalog cooldown (the Wall's 250 s) sweeps from full", () => {
    const L = new SlotLooks();
    expect(L.looks([["wall", 1, 2500], 0, 0, 0, 0, 0], CAT)[0].cool).toBe(1);
    expect(L.looks([["wall", 1, 1250], 0, 0, 0, 0, 0], CAT)[0].cool).toBeCloseTo(0.5);
  });
  it("Hook, six slots, Shop, Stop + a blank: a 5 x 2 grid of 70 px tiles that fills the content row; BAR_H unchanged", () => {
    expect(CHONK_GRID).toEqual({ cols: 5, rows: 2, tile: 70 });
    const L = gridLayout(CHONK_GRID);
    expect(L).toMatchObject({ cols: 5, rows: 2, height: BAR_H, tileW: 70, tileH: 70 });
    expect(2 * 70 + GAP).toBe(ROW_H);
    expect(BAR_H).toBe(HUD_BAR);
    expect(barLayout(9, 1280).height).toBe(BAR_H);
    expect(TILE_W).toBe(84); // the other games keep 84
  });
  it("beside the 340 / 400 px log column the board fits 3 columns at 1280 (all 10 players) and 6 at 1920", () => {
    const at = (w: number) => boardLayout(freeWidthGrid(w, leftWidth(true, w), CHONK_GRID), ROW_H);
    expect(at(1280)).toMatchObject({ cols: 3, rows: 5 });
    expect(at(1280).capacity).toBeGreaterThanOrEqual(10);
    expect(at(1920).cols).toBe(6);
    // tiles x 360..734 at 1280 (layout brief)
    expect(PAD + leftWidth(true, 1280) + PAD + 5 * 70 + 4 * GAP).toBe(734);
  });
  it("every item's tile label fits a 70 px tile (Grappling hook -> Grapple, Bloodletter -> Bleed)", () => {
    // arcade-backend chonk.py ITEMS names
    for (const n of ["Flare", "Wall", "Healing totem", "Backhook", "Bouncy hook", "Grappling hook", "Giant's Arm", "Land mines", "Bloodletter", "Empty"])
      expect(nameFits(tileLabel(n), 6.8, nameW(70)), n).toBe(true);
    expect(nameFits("Grappling hook", 6.8, nameW(70))).toBe(false);
    expect(tileLabel("Bloodletter")).toBe("Bleed");
  });
});

describe("shop: the seven stats + the Items group, no scrollbar", () => {
  it("fits at 1280 x 720 (16 cells, a heading row)", () => {
    const { w, h } = playArea(1280, 720, HUD_BAR);
    const def = SHOPS["chonk-sticks"];
    const L = shopDefLayout(def, w, h);
    expect(def.items.length + (def.groups?.[0].items.length ?? 0)).toBe(16); // 7 stats + 9 items (Bloodletter, 2026-12-17)
    expect(L.fits).toBe(true);
    expect(L.width).toBeLessThanOrEqual(w);
    expect(L.height).toBeLessThanOrEqual(h);
    expect(L.rows).toBe(2); // 7 stats in a row, 9 items in a row
  });
  it("the Items group holds every item of the catalog, with no buy hotkeys (1-7 stay the stats')", () => {
    expect([...ITEM_KEYS].sort()).toEqual(Object.keys(CAT).sort());
    expect(SHOPS["chonk-sticks"].items.map((i) => i.hot)).toEqual(["1", "2", "3", "4", "5", "6", "7"]);
  });
  it("cells: price, owned count, Inventory full / stack full / yours, sell value (C34)", () => {
    const free = chonkItemShopItems(CAT, [["flare", 2, 0], 0, 0, 0, 0, 0]);
    const fl = free.find((i) => i.key === "flare")!;
    expect(fl).toMatchObject({ label: "Flare", cost: 50, badge: "x2", full: false, sell: 50 }); // the whole slot: 2 x 25
    expect(tooltip(fl, 1000).lines[0]).toBe("Cost: 50g · 1 charge a buy, up to 3 · sells for 50g");
    expect(tooltip(fl, 1000).lines[1]).toBe(CAT.flare.text);
    expect(free.find((i) => i.key === "wall")).toMatchObject({ full: false, sell: undefined });
    const fullInv: InvRow[] = [["flare", 3, 0], ["wall", 1, 0], ["totem", 2, 0], ["backhook", 1, 0], ["arm", 1, 0], ["mines", 3, 0]];
    const items = chonkItemShopItems(CAT, fullInv);
    expect(items.find((i) => i.key === "grapple")).toMatchObject({ full: true, fullText: "Inventory full" });
    expect(items.find((i) => i.key === "flare")).toMatchObject({ full: true, fullText: "Stack full (3)", sell: 75 });
    expect(items.find((i) => i.key === "arm")).toMatchObject({ full: true, fullText: "Yours", badge: "owned", sell: 200 });
    expect(tooltip(items.find((i) => i.key === "grapple")!, 0).lines[0]).toMatch(/^Inventory full · Cost: 450g/);
    expect(sellValue(CAT.mines, 0)).toBe(200); // a permanent sells for half its price whatever it has ready
  });
  it("before the catalog arrives every item cell is greyed (nothing to buy blind)", () => {
    expect(chonkItemShopItems(null, [0, 0, 0, 0, 0, 0]).every((i) => i.full)).toBe(true);
  });
});

describe("Giant's Arm: the grab target, then the landing target (as the server picks them)", () => {
  const me = { id: "me", x: 0, y: 0, r: 20, tm: 0 };
  const near = { id: "ally", x: 60, y: 0, r: 20, tm: 0 }, shielded = { id: "s", x: 0, y: 60, r: 20, tm: 1, sh: 2 };
  const far = { id: "foe", x: 500, y: 0, r: 20, tm: 1 }, out = { id: "x", x: ARM_THROW + 10, y: 0, r: 20, tm: 1 };
  it("grabs within reach (body edge to body edge), never a shielded enemy", () => {
    expect(armGrab(me, [me, near, shielded, far], 0, 60)?.id).toBe("ally");
    expect(armGrab(me, [me, far], 500, 0)).toBe(null);
    expect(armGrab(me, [me, { ...near, x: 20 + 20 + ARM_GRAB }], 0, 0)?.id).toBe("ally");
  });
  it("lands on the chonk nearest the cursor within throw range, never the grabbed one", () => {
    expect(armLanding(me, "ally", [me, near, far, out], 700, 0)?.id).toBe("foe");
    expect(armLanding(me, "ally", [me, near], 0, 0)).toBe(null);
  });
});

it("Flare feedback text (HUD message line)", () => {
  expect(flareText(1)).toBe("Flare: revealed 1 chonk");
  expect(flareText(0)).toBe("Flare: revealed 0 chonks");
});
