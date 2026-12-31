// Tech F2 (shop games): every window / document pointer listener is driven by a per-game cell-click test. Fang's is
// the step 9 box select's window pointerup: the real fang client with the real Build popover in a tiny DOM (the 3D
// scene and the sounds stubbed). A click on a Build cell never starts or ends a box select and never issues a
// villager command; the same click on the canvas does select (the cell, not the game, stops it).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { miniDom, type MiniDom } from "./miniDom.fixture";

vi.mock("../audio", () => ({ play: () => {} }));
const VILLAGE = { x: 320, y: 205 };
vi.mock("./fangScene", () => {
  const noop = () => undefined;
  class FangScene {
    constructor() {
      const base: Record<string, unknown> = {
        scene: { add: noop, remove: noop }, status: "ready", renderer: { domElement: {} },
        village: new Proxy({}, { get: () => noop }),
        // every click lands on the villager standing at the village centre + (2, 0)
        pick: () => [VILLAGE.x + 2, VILLAGE.y],
        screenOf: () => [100, 100], onScreen: () => true, drawnOffset: () => null, heroModel: () => "ready", info: () => ({}),
        drags: new Map(), modelStates: () => ({}),
      };
      return new Proxy(base, { get: (t, k) => (k in t ? t[k as string] : noop) }) as any;
    }
  }
  return { FangScene, MAP: { village: VILLAGE, nest_areas: [] }, ground: () => 0 };
});
vi.mock("./fangSound", () => ({ FangSound: class { constructor() { return new Proxy({}, { get: () => () => undefined }); } } }));

const HERO = 1, WORKER = 2;
const row = (uid: number, code: number, x: number, y: number) => [uid, code, Math.round(x * 10), Math.round(y * 10), 0, 0, 100];
const R = [100, 100, 100, 100, 6, 20, 0, 0, 0];
let stock: number[] = R;
const view = () => ({
  phase: "day", clock: 100, speed: "normal",
  me: { id: "me", u: HERO, side: 0, hp: 80, max: 80, alive: true, fol: 0, fw: 0, fl: [] },
  r: stock,
  u: [...row(HERO, 0, VILLAGE.x, VILLAGE.y), ...row(WORKER, 2, VILLAGE.x + 2, VILLAGE.y)],
});
const STAT = { teams: ["Humans", "Vampires"], speed: "normal", players: [[HERO, "Me", 0, 0]], lights: [], buildings: [], nodes: [],
  kinds: ["wall", "gate", "tower", "torch", "brazier", "bell", "storehouse"], cost: { wall: { wood: 10 } }, upgrade: { wall: [15, 900] },
  arms: {}, settler: { food: 10 }, command_r: 25 };

let dom: MiniDom;
let client: any;
let sent: Record<string, any>[];
let now = 1000;
const tick = () => { now += 100; client.state(view(), [], undefined, now); client.frame(now); };

beforeEach(async () => {
  dom = miniDom();
  (dom.document as any).querySelector = () => null;
  (dom.canvas as any).parentElement = dom.stage;
  vi.stubGlobal("document", dom.document);
  vi.stubGlobal("window", Object.assign(dom.window, { localStorage: undefined, innerWidth: 1280, devicePixelRatio: 1 }));
  vi.stubGlobal("fetch", () => Promise.reject(new Error("no network in tests")));
  sent = [];
  stock = R;
  const fang = (await import("./fang")).default;
  const g2 = new Proxy({}, { get: () => () => undefined });
  client = fang({ canvas: dom.canvas, g2, hud: dom.hud, send: (m: any) => sent.push(m), meId: "me", role: "player", toast: () => {} } as any);
  now += 100;
  client.state(view(), [], STAT, now);
  client.frame(now);
  tick();
  sent = [];
});
afterEach(() => { client.destroy(); vi.unstubAllGlobals(); vi.resetModules(); });

const key = (k: string) => { dom.dispatch(dom.window as any, "keydown", { key: k }); dom.dispatch(dom.window as any, "keyup", { key: k }); };
const cells = () => dom.hud.all("shop-cell");
const clickCell = (i: number, button = 0) => {
  dom.dispatch(cells()[i], "pointerdown", { button, clientX: 5, clientY: 5 });
  dom.dispatch(cells()[i], "pointerup", { button, clientX: 5, clientY: 5 });
};
const clickCanvas = () => {
  dom.dispatch(dom.canvas, "pointerdown", { button: 0, clientX: 300, clientY: 100 });
  dom.dispatch(dom.window as any, "pointerup", { button: 0, clientX: 300, clientY: 100 });
};
const commands = () => sent.filter((m) => m.t === "cmd" || m.t === "follow" || m.t === "unfollow");

describe("Fang: a Build cell click never starts or ends a box select, nor commands villagers (F2)", () => {
  it("the canvas click selects the villager under it (F then follows exactly that one)", () => {
    clickCanvas();
    key("f");
    expect(sent.filter((m) => m.t === "follow")).toEqual([{ t: "follow", v: [WORKER] }]);
  });

  it("a cell click selects nobody: F afterwards commands nobody (owner 2026-12-31: a command to a chosen unit)", () => {
    key("b");
    expect(cells().length).toBeGreaterThan(0);
    for (const b of [0, 2]) clickCell(cells().length - 1, b); // the last cells are Arm / upgrade (no pick)
    expect(commands()).toEqual([]);
    key("Escape");
    key("Escape");
    sent = [];
    key("f");
    expect(commands()).toEqual([]);
    expect(sent.some((m) => m.t === "order")).toBe(false);
  });

  it("with villagers selected and a command waiting for its target, a cell click sends no command", () => {
    clickCanvas();
    key("g"); // Gather: waiting for the target click
    key("b");
    for (const b of [0, 2]) clickCell(cells().length - 1, b);
    expect(commands()).toEqual([]);
    expect((dom.stage.children.find((e: any) => e.className === "fang-select-box") as any)?.style.display ?? "none").toBe("none");
  });
});

describe("Fang: the open Build popover follows the settler price of the human view (SD)", () => {
  it("repaints the tile when the price changes, not when only the head count does", () => {
    key("b");
    const cost = () => cells()[7].all("cost")[0];
    expect(cost().textContent).toBe("10"); // the static's price: this view has none
    stock = [...R, 13, 7];
    tick();
    expect(cost().textContent).toBe("13+7");
    cost().textContent = "untouched";
    stock = [100, 100, 100, 100, 6, 20, 0, 2, 7, 13, 7];
    tick();
    expect(cost().textContent).toBe("untouched");
    stock = [100, 100, 100, 100, 5, 20, 0, 0, 6, 10, 5];
    tick();
    expect(cost().textContent).toBe("10+5");
    clickCell(7);
    expect(sent.filter((m) => m.t === "settler")).toEqual([{ t: "settler" }]); // no price in the act
  });
});
