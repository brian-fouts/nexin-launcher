// Of Fire and Fang soldier weapons (N17, plan WP3 for this session's part; cto WC1, WC2): the row's kind code carries
// the weapon (6 bow, 10 sword, 11 axe, 12 pike), the loader's per-weapon model hook, the Arm row in the Build popover
// (click only), and its lines in the HUD's hint slot (never over the view).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { miniDom, type MiniDom, type MiniEl } from "./miniDom.fixture";
import {
  KIND, MODELS, WEAPONS, WEAPON_CODE, WEAPON_MODEL, WEAPON_TIMING, actorSwap, isSoldier, modelName, unitRows, weaponOf, type Weapon,
} from "./fangLogic";
import { BUILD_SHOP, ORDER_KEYS, PICK_KEYS, armLine, armOf, buildItems, villageOf } from "./fangVillage";
import { FangHud } from "./fangHud";

describe("N17: the weapon rides in the row's kind code (cto WN1)", () => {
  it("weaponOf / isSoldier: 6 bow, 10 sword, 11 axe, 12 pike; the creature codes 7-9 and the rest are no soldier", () => {
    expect(WEAPONS.map((w) => WEAPON_CODE[w])).toEqual([6, 10, 11, 12]);
    expect([6, 10, 11, 12].map(weaponOf)).toEqual(["bow", "sword", "axe", "pike"]);
    for (const c of [0, 1, 2, 3, 4, 5, 7, 8, 9, 13]) { expect(weaponOf(c)).toBe(null); expect(isSoldier(c)).toBe(false); }
    expect([6, 10, 11, 12].every(isSoldier)).toBe(true);
  });

  it("unitRows: a soldier row is KIND.soldier whatever it carries, with its code and weapon; other rows unchanged", () => {
    const flat = [1, 12, 100, 200, 90, 0, 100, 2, 6, 0, 0, 0, 0, 50, 3, 7, 10, 10, 0, 0, 80, 4, 2, 5, 5, 0, 0, 100];
    const u = unitRows(flat);
    expect(u.map((r) => [r.kind, r.code, r.w])).toEqual([[KIND.soldier, 12, "pike"], [KIND.soldier, 6, "bow"],
      [KIND.bear, undefined, undefined], [KIND.villager, undefined, undefined]]);
    expect(u[0].x).toBe(10);
  });

  it("Done means 1: the client's blow timing equals the server's table (fang_village.WEAPONS, N17)", () => {
    // the numbers test_fang_balance.test_n17_weapon_constants_equal_the_table pins on the server
    expect(WEAPON_TIMING).toEqual({
      bow: { every: 2.0, first: 1.43, reach: 25.0, window: 2.07 },
      sword: { every: 1.0, first: 1.0, reach: 2.0, window: 0.6 },
      axe: { every: 2.0, first: 2.0, reach: 2.0, window: 1.2 },
      pike: { every: 1.0, first: 1.0, reach: 3.0, window: 0.6 },
    });
  });
});

describe("cto WC1: the soldier model per weapon (the F2b loader hook)", () => {
  it("every weapon's model loads at the load gate; until F2b every weapon wears the one soldier model", () => {
    for (const w of WEAPONS) expect(MODELS).toContain(WEAPON_MODEL[w]);
    expect(new Set(Object.values(WEAPON_MODEL))).toEqual(new Set(["fang-soldier"]));
    expect(modelName(KIND.soldier, 7, "pike")).toBe("fang-soldier");
    expect(modelName(KIND.soldier, 7)).toBe("fang-soldier");
    expect(modelName(KIND.villager, 7)).toBe("fang-worker-girl");
  });

  it("a code change 6 -> 12 -> 10 re-makes the actor only when the code changes and the model differs", () => {
    const row = (code: number) => unitRows([5, code, 0, 0, 0, 0, 100])[0];
    const a = { code: 6, model: "fang-soldier" };
    // today: one model for all, so a re-arm never re-makes (no new clone, no new draw call)
    for (const c of [6, 12, 10]) { expect(actorSwap(a, row(c))).toBe(false); a.code = c; }
    // with F2b's variants: a swap exactly on each code change, none while the code holds
    const keep = { ...WEAPON_MODEL };
    try {
      Object.assign(WEAPON_MODEL, { bow: "fang-soldier", pike: "fang-soldier-pike", sword: "fang-soldier-sword" } satisfies Partial<Record<Weapon, string>>);
      const b = { code: 6, model: "fang-soldier" };
      const swaps: boolean[] = [];
      for (const c of [6, 6, 12, 12, 10, 10]) {
        const u = row(c), s = actorSwap(b, u);
        swaps.push(s);
        if (s) { b.code = c; b.model = modelName(u.kind, u.uid, u.w); }
      }
      expect(swaps).toEqual([false, false, true, false, true, false]);
    } finally { Object.assign(WEAPON_MODEL, keep); }
  });
});

describe("N17 / cto WC2: the Arm row in the Build popover, click only", () => {
  const st = { cost: { wall: { wood: 10 } }, arms: { bow: { wood: 20 }, sword: { wood: 10, stone: 5 }, axe: { wood: 10, stone: 5 }, pike: { wood: 20 } } };

  it("a second row Arm with Bow / Sword / Axe / Pike, no hot key; the keys 1-9, the orders and WASD are unchanged", () => {
    const arm = BUILD_SHOP.groups!.find((g) => g.title.startsWith("Arm"))!;
    expect(arm.items.map((i) => armOf(i.key))).toEqual(["bow", "sword", "axe", "pike"]);
    expect(arm.items.every((i) => !("hot" in i))).toBe(true);
    expect(Object.keys(PICK_KEYS).sort()).toEqual(["1", "2", "3", "4", "5", "6", "7", "8", "9"]);
    expect(Object.values(PICK_KEYS).some((k) => k.startsWith("arm-"))).toBe(false);
    expect(Object.keys(ORDER_KEYS).some((k) => "wasdb".includes(k))).toBe(false);
    const glyph = /\p{Extended_Pictographic}/u;
    expect(arm.items.some((i) => glyph.test(i.placeholder))).toBe(false); // DM14: no emoji
  });

  it("price strips and tooltips; a tile the stock can't pay is greyed with the shortfall", () => {
    const v = villageOf([20, 20, 15, 2, 10, 20, 0, 0, 11])!;
    const items = buildItems(st, v).filter((i) => i.key.startsWith("arm-"));
    expect(items.map((i) => [i.key, i.price, i.poor])).toEqual([["arm-bow", "20 wood", true], ["arm-sword", "10 wood + 5 stone", true],
      ["arm-axe", "10 wood + 5 stone", true], ["arm-pike", "20 wood", true]]);
    expect(items[1].parts).toEqual([{ n: -3, key: "fang-stone" }]);
    expect(items.map((i) => i.about)).toEqual(["Bow: shoots 25 m, mans towers, weak up close", "Sword: all-round, takes less from claws",
      "Axe: big slow blows, best in long fights", "Pike: reach 3 m, double damage to beasts"]);
    const rich = buildItems(st, villageOf([20, 20, 100, 50, 10, 20, 0, 0, 11])!).filter((i) => i.key.startsWith("arm-"));
    expect(rich.every((i) => !i.poor)).toBe(true);
    expect(rich[0].parts).toEqual([{ n: 20, key: "fang-wood" }]);
  });

  it("the info lines: the order with its price, then the weapon", () => {
    expect(armLine({ n: "Ada", w: "pike", s: 0 }, st.arms)).toBe("Ada walks to the storehouse for a pike (20 wood)");
    expect(armLine({ n: "Ada", w: "pike", s: 1 }, st.arms)).toBe("Ada: pike");
    expect(armLine({ n: "Ada", w: "sword", s: 0 }, st.arms)).toBe("Ada walks to the storehouse for a sword (10 wood + 5 stone)");
    expect(armLine({}, st.arms)).toBe(null);
  });
});

describe("the Arm row's DOM and its lines (miniDom)", () => {
  let dom: MiniDom;
  beforeEach(() => {
    dom = miniDom();
    vi.stubGlobal("document", dom.document);
    vi.stubGlobal("window", Object.assign(dom.window, { localStorage: undefined, innerWidth: 1280, setTimeout: () => 1 }));
    vi.stubGlobal("fetch", () => Promise.reject(new Error("no network in tests")));
    vi.stubGlobal("performance", { now: () => 1000 });
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

  it("cto WC2: the cells are built once; updates touch no structure; a click on an Arm tile buys it, nothing leaks", async () => {
    const { Shop } = await import("./shop");
    const bought: string[] = [];
    const shop = new Shop(dom.hud as any, BUILD_SHOP, "of-fire-and-fang-build", (k) => bought.push(k));
    shop.open();
    const cells = dom.hud.all("shop-cell");
    expect(cells.length).toBe(BUILD_SHOP.items.length + 4);
    const st = { arms: { bow: { wood: 20 }, sword: { wood: 10, stone: 5 }, axe: { wood: 10, stone: 5 }, pike: { wood: 20 } } };
    for (const wood of [100, 5, 100]) shop.update(buildItems(st, villageOf([20, 20, wood, 50, 10, 20, 0, 0, 11])), 0);
    const after = dom.hud.all("shop-cell");
    expect(after.length).toBe(cells.length);
    expect(after.every((c, i) => c === cells[i])).toBe(true);
    const reached: string[] = [];
    for (const t of ["pointerdown", "click"]) {
      dom.window.addEventListener(t, () => reached.push(t));
      dom.document.addEventListener(t, () => reached.push(t));
    }
    const pike = cells[BUILD_SHOP.items.length + 3];
    dom.dispatch(pike, "pointerdown", { button: 0 });
    expect(bought).toEqual(["arm-pike"]);
    expect(reached).toEqual([]);
  });

  it("the arm lines and refusals land in the bottom panel's hint slot, never over the view", async () => {
    (dom.document as any).querySelector = () => null;
    (dom.canvas as any).parentElement = dom.stage;
    const { Hud } = await import("./hud");
    const hud = new Hud({ canvas: dom.canvas, g2: {} as any, hud: dom.hud, send: () => {}, meId: "p1", role: "player", toast: () => {} } as any, { game: "of-fire-and-fang" });
    hud.fit();
    const ui = new FangHud(hud);
    const within = (el: MiniEl, cls: string) => { for (let n: MiniEl | null = el; n; n = n.parent) if (n.classList.contains(cls)) return true; return false; };
    for (const t of ["Ada walks to the storehouse for a pike (20 wood)", "Ada: pike", "Only a bowman can man a tower",
      "No one is following you: F near a villager", "Ada already carries a pike"]) {
      ui.hint(t);
      const hint = dom.hud.all("hud-hint")[0];
      expect(hint.textContent).toBe(t);
      expect(within(hint, "hud-bottom")).toBe(true);
    }
    expect(dom.stage.children.filter((c: MiniEl) => c !== dom.canvas && /pike|bowman|following/i.test(c.textContent ?? "")).length).toBe(0);
    hud.destroy();
  });
});
