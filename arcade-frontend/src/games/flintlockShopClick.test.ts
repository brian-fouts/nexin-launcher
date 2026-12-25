// Owner 2026-12-11: "buying from the shop should be left click to hit the button" (plan docs/arcade/flintlock-flags.md
// "Owner feedback: shop, keys, armory, spawn grace" step 2, tech F2). The real flintlock client with the real shop
// popovers (Supplies and the Armory, step 3) in a tiny DOM (scene and HUD shell stubbed): a pointerdown/up on a shop
// cell buys and never fires (`fire: 1`) or walks (`go`); out of your base neither popover opens.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { miniDom, type MiniDom } from "./miniDom.fixture";
import { SHOPS } from "./shopLogic";

vi.mock("../audio", () => ({ play: () => {}, loadClips: () => {} }));
vi.mock("./flintlock.css", () => ({}));
vi.mock("./hud", () => ({
  Hud: class {
    bar = { update: () => {}, relabel: () => {}, tileEl: () => undefined };
    bottomH = 120;
    tipShowing = false;
    setTiles() {} resources() {} scoreboard() {} select() {} afford() {} fit() {} board() {} teams() {} log() {} hold() {} goal() {} hint() {} message() {} clearMessage() {} hideTip() {} tipLift() {} destroy() {}
  },
}));
vi.mock("./flintlockScene", () => ({
  FlintScene: class {
    arenaStatus = "ready";
    renderer = { domElement: {} };
    arena() {} flash() {} shot() {} hit() {} puff() {} boom() {} splat() {} died() {} follow() {} resize() {} draw() {} destroy() {}
    pick() { return { x: 500, y: 500 }; }
    toScreen() { return { x: 640, y: 300, on: true }; }
    drawnGround() { return null; }
  },
}));

const ST = {
  arena: "Quarry", blurb: "", tile: 80, lh: 40, wall_h: 110, grid: ["000", "000", "000"], w: 240, h: 240,
  bases: [[40, 40], [200, 200]], base_r: 320, capture_r: 60, view: 900, teams: ["red", "green"],
  guns: { musket: { name: "Long musket", desc: "", kind: "ball", reload: 1.6, range: 900 },
    blunderbuss: { name: "Blunderbuss", desc: "", kind: "spread", reload: 1.2, range: 400 } },
  gadgets: { bomb: { name: "Powder bomb", desc: "", cost: 20 }, tonic: { name: "Tonic", desc: "", cost: 15 } },
  swap_lock: 5, jump_cd: 2,
};
const me = (o: Record<string, unknown>) => ({
  id: "me", tm: 0, alive: true, base: true, coins: 500, inv: {}, gun: "musket", hp: 100, k: 0, d: 0, st: 0,
  rs: 0, jump: 0, fl: null, bf: {}, wd: 0, heal: false, cd: 0, lock: 0, burst: 0, rl: 1.6, sh: false, ...o,
});
const view = (m: ReturnType<typeof me>) => ({
  me: m, score: [0, 0], t: 300, sd: false, board: [{ id: "me", n: "Me", tm: 0, k: 0, d: 0, st: 0, c: 0 }],
  p: [{ id: "me", n: "Me", tm: 0, x: 40, y: 40, a: 0, hp: m.hp, st: 0, wd: 0, f: 0, fl: null, sh: m.sh }], pr: [],
});

let dom: MiniDom;
let client: any;
let sent: Record<string, any>[];
let now = 1000;
let clock = 1000; // performance.now() (the shop's just-closed guard)
const state = (m: ReturnType<typeof me>, s?: unknown) => { now += 50; client.state(view(m), [], s, now); client.frame(now); };

beforeEach(async () => {
  dom = miniDom();
  vi.stubGlobal("document", dom.document);
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("fetch", () => Promise.reject(new Error("no network in tests")));
  vi.useFakeTimers(); // the 50 ms input packet never runs: every send below comes from the click
  clock = 1000;
  vi.stubGlobal("performance", { now: () => clock });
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
    expect(popovers().map((p) => p.hidden)).toEqual([true, true]); // owner 2026-12-13: a pick closes the Armory at once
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
    expect(popovers().map((p) => p.hidden)).toEqual([true, true]); // closed at once, dead or alive
  });

  it("a gadget buy in Supplies keeps Supplies open (only a gun pick closes its popover)", () => {
    press("b");
    dom.dispatch(cellOf("bomb"), "pointerdown", { button: 0 });
    expect(popovers().map((p) => p.hidden)).toEqual([false, true]);
  });

  it("the same click on the canvas still fires and walks (the cell, not the game, stops it)", () => {
    dom.dispatch(dom.canvas, "pointerdown", { button: 0, clientX: 100, clientY: 650 });
    dom.dispatch(dom.canvas, "pointerdown", { button: 2, clientX: 100, clientY: 650 });
    expect(sent.some((m) => m.fire === 1)).toBe(true);
    expect(sent.some((m) => "go" in m)).toBe(true);
  });
});

// Live verifier, 0-3 FPS headless Chrome: a run that started dead, a left click on a Supplies cell sent `fire: 1`. The
// player respawned (me.shop false: alive, outside the base), the popover closed by itself, and the click that was
// aimed at the cell it still showed landed on the canvas. A click never both targets a shop and plays.
describe("Capture the Flag: a click on a popover that just closed never fires or walks", () => {
  const BOX = { left: 400, top: 300, width: 480, height: 300 };
  const onBox = { clientX: 500, clientY: 400 }, offBox = { clientX: 100, clientY: 650 };
  beforeEach(() => { for (const p of popovers()) p.getBoundingClientRect = () => BOX; });
  const shots = () => sent.filter((m) => m.fire === 1 || "go" in m);

  it("respawn closes Supplies under the cursor: the click on its old box (same frame) sends no fire and no go", () => {
    state(me({ base: false, alive: false, shop: true, rs: 1 }));
    press("b");
    expect(popovers()[0].hidden).toBe(false);
    client.state(view(me({ base: false, shop: false })), [], undefined, now += 50); // respawned: closes, no frame drawn yet
    expect(popovers()[0].hidden).toBe(true);
    sent = [];
    for (const button of [0, 2]) {
      dom.dispatch(dom.canvas, "pointerdown", { button, ...onBox });
      dom.dispatch(dom.window, "pointerup", { button, ...onBox });
    }
    expect(shots()).toEqual([]);
    expect(sent.filter((m) => m.act === "buy")).toEqual([]); // and it buys nothing: the server would refuse anyway
    dom.dispatch(dom.canvas, "pointerdown", { button: 0, ...offBox }); // off the box: a normal shot
    expect(shots()).toHaveLength(1);
  });

  it("slow frames: still swallowed until two frames have drawn it gone and CLOSE_GRACE_MS passed; then it fires", () => {
    state(me({ base: true, shop: true }));
    press("c");
    state(me({ base: false, shop: false })); // walks out: the Armory closes; one frame drawn
    clock += 2000;
    sent = [];
    dom.dispatch(dom.canvas, "pointerdown", { button: 0, ...onBox });
    expect(shots()).toEqual([]);
    dom.dispatch(dom.window, "pointerup", { button: 0 });
    state(me({ base: false, shop: false })); // a second frame shows it closed
    dom.dispatch(dom.canvas, "pointerdown", { button: 0, ...onBox });
    expect(sent.filter((m) => m.fire === 1)).toHaveLength(1);
  });

  it("Esc closes it the same way: the next click on the box is the shop's, not a shot", () => {
    state(me({ base: true, shop: true }));
    press("b");
    press("Escape");
    sent = [];
    dom.dispatch(dom.canvas, "pointerdown", { button: 0, ...onBox });
    expect(shots()).toEqual([]);
  });

  it("an open popover owns its box even if a click reaches the canvas there", () => {
    state(me({ base: true, shop: true }));
    press("b");
    sent = [];
    dom.dispatch(dom.canvas, "pointerdown", { button: 0, ...onBox });
    expect(shots()).toEqual([]);
    dom.dispatch(dom.canvas, "pointerdown", { button: 0, ...offBox });
    expect(shots()).toHaveLength(1);
  });

  it("dead: pick a gun in the Armory (it closes), then B opens Supplies; it stays open while dead", () => {
    state(me({ base: false, alive: false, shop: true, rs: 6 }));
    press("c");
    dom.dispatch(cellOf("blunderbuss"), "pointerdown", { button: 0 });
    dom.dispatch(dom.window, "pointerup", { button: 0 });
    state(me({ base: false, alive: false, shop: true, rs: 5.9, gun: "blunderbuss" })); // the server's next view
    press("b");
    expect(popovers().map((p) => p.hidden)).toEqual([false, true]);
    for (let i = 0; i < 5; i++) state(me({ base: false, alive: false, shop: true, rs: 5 - i, gun: "blunderbuss" }));
    expect(popovers().map((p) => p.hidden)).toEqual([false, true]);
    state(me({ base: false, shop: false, gun: "blunderbuss" })); // respawned out of the base: closes (by design)
    expect(popovers().map((p) => p.hidden)).toEqual([true, true]);
  });
});

// Open work 2026-12-14 step 2 (OW3): the server's shop reach (shop_r) covers every spawn, so on the first snapshot
// after a respawn me.shop is true even where the spawn lies past BASE_R (me.base false); B opens Supplies right away.
describe("Capture the Flag: Supplies open at every spawn", () => {
  it("B on the first snapshot after a spawn opens Supplies (me.shop true, me.base false)", () => {
    state(me({ base: false, alive: false, shop: true, rs: 0.1 }));
    state(me({ base: false, alive: true, shop: true, sh: true })); // respawned past BASE_R, inside shop_r
    press("b");
    expect(popovers().map((p) => p.hidden)).toEqual([false, true]);
    dom.dispatch(cellOf("bomb"), "pointerdown", { button: 0 });
    expect(sent.filter((m) => m.act === "buy").map((m) => m.item)).toEqual(["bomb"]);
  });
});

describe("Capture the Flag: the popovers' empty tooltips", () => {
  const text = (e: any): string => e.textContent + e.children.map(text).join(" ");
  it("Supplies: click an item to buy it; the Armory (free guns): click a gun to take it", () => {
    const [sup, arm] = popovers();
    press("b");
    expect(text(sup)).toContain("Click an item to buy it");
    press("c");
    expect(text(arm)).toContain("Click a gun to take it");
    expect(text(arm)).not.toContain("buy");
  });
});
