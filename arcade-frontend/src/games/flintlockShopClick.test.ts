// Owner 2026-12-11: "buying from the shop should be left click to hit the button" (plan docs/arcade/flintlock-flags.md
// "Owner feedback: shop, keys, armory, spawn grace" step 2, tech F2). The real flintlock client with the real shop
// popovers (Supplies and the Armory, step 3) in a tiny DOM (scene and HUD shell stubbed): a pointerdown/up on a shop
// cell buys and never fires (`fire: 1`) or walks (`go`); out of your base neither popover opens.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { miniDom, type MiniDom } from "./miniDom.fixture";
import { SHOPS } from "./shopLogic";

vi.mock("../audio", () => ({ play: () => {} }));
vi.mock("./flintlock.css", () => ({}));
vi.mock("./hud", () => ({
  Hud: class {
    bar = { update: () => {} };
    bottomH = 120;
    tipShowing = false;
    setTiles() {} resources() {} scoreboard() {} select() {} afford() {} fit() {} hideTip() {} tipLift() {} destroy() {}
  },
}));
vi.mock("./flintlockScene", () => ({
  FlintScene: class {
    arenaStatus = "ready";
    renderer = { domElement: {} };
    arena() {} flash() {} shot() {} hit() {} puff() {} boom() {} splat() {} died() {} follow() {} resize() {} draw() {} destroy() {}
    pick() { return { x: 500, y: 500 }; }
    toScreen() { return { x: 640, y: 300, on: true }; }
  },
}));

const ST = {
  arena: "Quarry", blurb: "", tile: 80, lh: 40, wall_h: 110, grid: ["000", "000", "000"], w: 240, h: 240,
  bases: [[40, 40], [200, 200]], base_r: 320, capture_r: 60, view: 900, teams: ["red", "green"],
  guns: { musket: { name: "Long musket", desc: "", kind: "ball", reload: 1.6, range: 900 },
    blunderbuss: { name: "Blunderbuss", desc: "", kind: "spread", reload: 1.2, range: 400 } },
  gadgets: { bomb: { name: "Powder bomb", desc: "", cost: 20 }, tonic: { name: "Tonic", desc: "", cost: 15 } },
  swap_lock: 5, roll_cd: 3,
};
const me = (o: Record<string, unknown>) => ({
  id: "me", tm: 0, alive: true, base: true, coins: 500, inv: {}, gun: "musket", hp: 100, k: 0, d: 0, st: 0,
  rs: 0, roll: 0, fl: null, bf: {}, wd: 0, heal: false, cd: 0, lock: 0, burst: 0, rl: 1.6, sh: false, ...o,
});
const view = (m: ReturnType<typeof me>) => ({
  me: m, score: [0, 0], t: 300, sd: false, board: [{ id: "me", n: "Me", tm: 0, k: 0, d: 0, st: 0, c: 0 }],
  p: [{ id: "me", n: "Me", tm: 0, x: 40, y: 40, a: 0, hp: m.hp, st: 0, wd: 0, f: 0, rl: 0, fl: null, sh: m.sh }], pr: [],
});

let dom: MiniDom;
let client: any;
let sent: Record<string, any>[];
let now = 1000;
const state = (m: ReturnType<typeof me>, s?: unknown) => { now += 50; client.state(view(m), [], s, now); client.frame(now); };

beforeEach(async () => {
  dom = miniDom();
  vi.stubGlobal("document", dom.document);
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("fetch", () => Promise.reject(new Error("no network in tests")));
  vi.useFakeTimers(); // the 50 ms input packet never runs: every send below comes from the click
  sent = [];
  const g2 = new Proxy({}, { get: () => () => ({}) });
  const flintlock = (await import("./flintlock")).default;
  client = flintlock({ canvas: dom.canvas, g2, hud: dom.hud, send: (m: any) => sent.push(m), meId: "me", role: "player",
    toast: () => {} } as any);
  state(me({}), ST);
  sent = [];
});
afterEach(() => { client.destroy(); vi.useRealTimers(); vi.unstubAllGlobals(); });

/** A cell of Supplies (built first) or the Armory (built second): the hud's cells in that order. */
const cellOf = (key: string) => {
  const sup = SHOPS["capture-the-flag"].items, arm = SHOPS["capture-the-flag-armory"].items;
  const i = sup.findIndex((it) => it.key === key);
  return dom.hud.all("shop-cell")[i >= 0 ? i : sup.length + arm.findIndex((it) => it.key === key)];
};
const press = (key: string) => dom.dispatch(dom.window, "keydown", { key, repeat: false });
const popovers = () => dom.hud.all("shop");
const gameInput = () => sent.filter((m) => m.fire === 1 || "go" in m || (m.act && m.act !== "buy" && m.act !== "gun"));

describe("Flintlock: a click on a shop cell buys and never fires or walks (F2)", () => {
  it("left and right click on a gadget buy it; no fire: 1, no go", () => {
    press("b");
    expect(popovers().map((p) => p.hidden)).toEqual([false, true]);
    for (const button of [0, 2]) {
      dom.dispatch(cellOf("bomb"), "pointerdown", { button });
      dom.dispatch(cellOf("bomb"), "pointerup", { button });
    }
    expect(sent.filter((m) => m.act === "buy").map((m) => m.item)).toEqual(["bomb", "bomb"]);
    expect(gameInput()).toEqual([]);
  });

  it("a left click on a gun in the Armory (C) swaps to it without firing", () => {
    press("c");
    expect(popovers().map((p) => p.hidden)).toEqual([true, false]);
    dom.dispatch(cellOf("blunderbuss"), "pointerdown", { button: 0 });
    dom.dispatch(cellOf("blunderbuss"), "pointerup", { button: 0 });
    expect(sent.filter((m) => m.act === "gun").map((m) => m.gun)).toEqual(["blunderbuss"]);
    expect(gameInput()).toEqual([]);
  });

  it("out of your base (me.shop false) B and C open nothing and send nothing", () => {
    state(me({ base: false, shop: false }));
    sent = [];
    press("b");
    press("c");
    expect(popovers().map((p) => p.hidden)).toEqual([true, true]);
    expect(sent.filter((m) => m.act || m.fire === 1 || "go" in m)).toEqual([]);
  });

  it("while dead (me.shop true) the Armory opens and a click picks next life's gun", () => {
    state(me({ base: false, alive: false, shop: true }));
    press("c");
    expect(popovers().map((p) => p.hidden)).toEqual([true, false]);
    dom.dispatch(cellOf("blunderbuss"), "pointerdown", { button: 0 });
    expect(sent.filter((m) => m.act === "gun").map((m) => m.gun)).toEqual(["blunderbuss"]);
    expect(cellOf("blunderbuss").classList.contains("off")).toBe(false);
  });

  it("the same click on the canvas still fires and walks (the cell, not the game, stops it)", () => {
    dom.dispatch(dom.canvas, "pointerdown", { button: 0, clientX: 100, clientY: 650 });
    dom.dispatch(dom.canvas, "pointerdown", { button: 2, clientX: 100, clientY: 650 });
    expect(sent.some((m) => m.fire === 1)).toBe(true);
    expect(sent.some((m) => "go" in m)).toBe(true);
  });
});
