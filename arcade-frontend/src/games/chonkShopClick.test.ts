// Owner 2026-12-11: "buying from the shop should be left click to hit the button" (plan docs/arcade/flintlock-flags.md
// "Owner feedback: shop, keys, armory, spawn grace" step 2, tech F2; the shop is shared by every arcade game). The real
// chonk client with the real shop popover in a tiny DOM (orcs, art and HUD shell stubbed): a pointerdown/up on a shop
// cell buys and never throws the hook or sends a move (gx/gy); a disabled cell (away from your stall) sends nothing.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { miniDom, type MiniDom } from "./miniDom.fixture";
import { SHOP } from "./chonkShopLogic";

vi.mock("../audio", () => ({ play: () => {} }));
vi.mock("./hud", () => ({
  TOP_H: 40, // the kill feed sits under the top bar and the score header (chonk.ts toastTop)
  Hud: class {
    bar = { update: () => {} };
    bottomH = 120;
    tipShowing = false;
    setTiles() {} resources() {} scoreboard() {} select() {} afford() {} fit() {} board() {} hold() {} goal() {} hint() {} message() {} clearMessage() {} hideTip() {} tipLift() {} destroy() {}
  },
}));
vi.mock("./chonkOrcs", () => ({
  ChonkOrcs: class { thrown() {} died() {} dispose() {} draw() {} ready() { return false; } },
}));

const levels = Array.from({ length: 21 }, (_, lv) => `lv ${lv}`);
const STAT = { shops: [[0, 420, 36, 60], [444, 420, 36, 60]], price: 100, max: 20,
  stats: Object.fromEntries(SHOP.items.map((i) => [i.key, { label: i.key, levels }])) };
const view = (near: boolean) => ({
  w: 480, h: 480, river: [], rocks: [], chonks: [], hooks: [], snacks: [], score: [0, 0], t: 300,
  me: { id: "me", tm: 0, shop: near, gold: 1000, up: {}, alive: true },
});

let dom: MiniDom;
let client: any;
let sent: Record<string, any>[];
let now = 1000;
const state = (near: boolean, s?: unknown) => { now += 50; client.state(view(near), [], s, now); };

beforeEach(async () => {
  dom = miniDom();
  vi.stubGlobal("document", dom.document);
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("fetch", () => Promise.reject(new Error("no network in tests")));
  vi.useFakeTimers(); // arenaInput's 50 ms packet never runs: every send below comes from the click
  sent = [];
  const chonk = (await import("./chonk")).default;
  client = chonk({ canvas: dom.canvas, g2: {}, hud: dom.hud, send: (m: any) => sent.push(m), meId: "me", role: "player",
    toast: () => {} } as any);
  state(true, STAT);
  sent = [];
});
afterEach(() => { client.destroy(); vi.useRealTimers(); vi.unstubAllGlobals(); });

const cell = (i: number) => dom.hud.all("shop-cell")[i];
const gameInput = () => sent.filter((m) => m.act === "hook" || "gx" in m || (m.act && m.act !== "buy"));

describe("Chonk: a click on a shop cell buys and never throws or moves (F2)", () => {
  it("left and right click buy; no hook throw, no move", () => {
    for (const button of [0, 2]) {
      dom.dispatch(cell(0), "pointerdown", { button });
      dom.dispatch(cell(0), "pointerup", { button });
    }
    expect(sent.filter((m) => m.act === "buy").map((m) => m.slot)).toEqual([SHOP.items[0].key, SHOP.items[0].key]);
    expect(gameInput()).toEqual([]);
  });

  it("away from your stall the cells are disabled: a click sends nothing at all", () => {
    state(false);
    sent = [];
    for (const button of [0, 1, 2]) {
      dom.dispatch(cell(1), "pointerdown", { button });
      dom.dispatch(cell(1), "pointerup", { button });
    }
    expect(sent).toEqual([]);
  });

  it("the same click on the canvas still throws and moves (the cell, not the game, stops it)", () => {
    dom.dispatch(dom.canvas, "pointerdown", { button: 0, clientX: 300, clientY: 100 });
    dom.dispatch(dom.canvas, "pointerdown", { button: 2, clientX: 300, clientY: 100 });
    expect(sent.some((m) => m.act === "hook")).toBe(true);
    expect(sent.some((m) => "gx" in m)).toBe(true);
  });

  it("live check 98b7ec50: Q (mines) never throws the hook or moves", () => {
    client.state({ ...view(false), me: { ...view(false).me, inv: [["mines", 3, 0]] } }, [], undefined, (now += 50));
    sent = [];
    dom.dispatch(dom.canvas, "pointermove", { clientX: 470, clientY: 20 });
    dom.dispatch(dom.window as any, "keydown", { key: "q", code: "KeyQ" });
    dom.dispatch(dom.window as any, "keyup", { key: "q", code: "KeyQ" });
    // (no frame drawn here, so no cursor: the use itself is covered server side in test_chonk_1219.py; Q alone must
    // never reach the hook: only Space and a left click on the play view throw it)
    expect(sent.filter((m) => m.act === "hook" || "gx" in m)).toEqual([]);
  });
});
