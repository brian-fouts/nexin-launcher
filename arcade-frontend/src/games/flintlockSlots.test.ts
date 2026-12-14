// Feedback d0cc4645 (plan docs/arcade/flintlock-flags.md "Player feedback d0cc4645" step 2, tech FS2-FS4): the real
// flintlock client in a tiny DOM (scene, shop and HUD shell stubbed; the bar's tiles are mini elements). The bar is 5
// fixed slots Q E R F G of owned gadgets, built once; buys land in the first empty (or saved) slot; dragging a tile
// onto another swaps them and is remembered; a drag never fires, walks or aims.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { miniDom, type MiniDom, type MiniEl } from "./miniDom.fixture";
import { PREFS_KEY } from "./flintlockLogic";

vi.mock("../audio", () => ({ play: () => {} }));
vi.mock("./flintlock.css", () => ({}));
vi.mock("./shop", () => ({
  Shop: class { isOpen = false; open() {} close() {} update() {} fit() {} frame() {} covers() { return false; } destroy() {} },
}));

let built: { key: string; label: string; hot: string }[][] = [];
let els = new Map<string, MiniEl>();
let labels = new Map<string, { icon: string; label: string }>();
let costs = new Map<string, string>();
let dom: MiniDom;

vi.mock("./hud", () => ({
  Hud: class {
    bottomH = 120;
    bar = {
      update: (k: string, s: { cost?: string }) => { if (s.cost !== undefined) costs.set(k, s.cost); },
      relabel: (k: string, s: { icon: string; label: string }) => { labels.set(k, { icon: s.icon, label: s.label }); },
      tileEl: (k: string) => els.get(k),
    };
    setTiles(list: { key: string; label: string; hot: string; onClick: () => void }[]) {
      built.push(list.map(({ key, label, hot }) => ({ key, label, hot })));
      els = new Map();
      list.forEach((t, i) => {
        const b = dom.document.createElement("button");
        b.onclick = t.onClick;
        // tiles side by side along the bottom: 60 px wide, y 660-720
        b.getBoundingClientRect = () => ({ left: i * 60, top: 660, width: 60, height: 60 });
        dom.hud.append(b);
        els.set(t.key, b);
      });
    }
    resources() {} scoreboard() {} select() {} afford() {} fit() {} board() {} hold() {} goal() {} hint() {} message() {} clearMessage() {} destroy() {}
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

const GADGETS = ["bomb", "tonic", "tar", "mantlet", "keg"];
const ST = {
  arena: "Quarry", blurb: "", tile: 80, lh: 40, wall_h: 110, grid: ["000", "000", "000"], w: 240, h: 240,
  bases: [[40, 40], [200, 200]], base_r: 320, capture_r: 60, view: 900, teams: ["red", "green"],
  guns: { musket: { name: "Long musket", desc: "", kind: "ball", reload: 1.6, range: 900 } },
  gadgets: Object.fromEntries(GADGETS.map((k) => [k, { name: `N-${k}`, desc: "", cost: 10 }])),
  swap_lock: 5, jump_cd: 2,
};
const me = (inv: Record<string, number>) => ({
  id: "me", tm: 0, alive: true, base: true, shop: true, coins: 500, inv, gun: "musket", hp: 100, k: 0, d: 0, st: 0,
  rs: 0, jump: 0, fl: null, bf: {}, wd: 0, heal: false, cd: 0, lock: 0, burst: 0, rl: 1.6,
});
const view = (m: ReturnType<typeof me>) => ({
  me: m, score: [0, 0], t: 300, sd: false, board: [{ id: "me", n: "Me", tm: 0, k: 0, d: 0, st: 0, c: 0 }],
  p: [{ id: "me", n: "Me", tm: 0, x: 40, y: 40, a: 0, hp: 100, st: 0, wd: 0, f: 0, fl: null }], pr: [],
});

let client: any;
let sent: Record<string, any>[];
let toasts: string[];
let stored: Record<string, string>;
let now = 1000;
const state = (inv: Record<string, number>, s?: unknown, events: unknown[] = []) => {
  now += 50; client.state(view(me(inv)), events, s, now); client.frame(now);
};
const start = async () => {
  const flintlock = (await import("./flintlock")).default;
  client = flintlock({ canvas: dom.canvas, g2: new Proxy({}, { get: () => () => ({}) }), hud: dom.hud,
    send: (m: any) => sent.push(m), meId: "me", role: "player", toast: (t: string) => toasts.push(t) } as any);
  state({}, ST);
  sent = [];
};
const slotLabels = () => [0, 1, 2, 3, 4].map((i) => labels.get(`slot-${i}`)?.label ?? "");
const key = (code: string) => dom.dispatch(dom.window, "keydown", { key: code.slice(3).toLowerCase(), code, repeat: false });
const tile = (i: number) => els.get(`slot-${i}`)!;
const mid = (i: number) => { const r = tile(i).getBoundingClientRect(); return [r.left + 30, r.top + 30] as const; };
/** A drag from slot `i` released at (x, y): down, move past the threshold, up (captured: the up lands on the tile). */
const drag = (i: number, x: number, y: number) => {
  const t = tile(i), r = t.getBoundingClientRect();
  dom.dispatch(t, "pointerdown", { button: 0, clientX: r.left + 30, clientY: r.top + 30, pointerId: 1 });
  dom.dispatch(t, "pointermove", { clientX: x, clientY: y, pointerId: 1 });
  dom.dispatch(t, "pointerup", { button: 0, clientX: x, clientY: y, pointerId: 1 });
  dom.dispatch(t, "click", { button: 0 }); // the browser's click after a captured release
};
const gameInput = () => sent.filter((m) => m.fire === 1 || "go" in m || "ax" in m || m.act);

beforeEach(async () => {
  dom = miniDom();
  stored = {};
  vi.stubGlobal("document", dom.document);
  vi.stubGlobal("window", Object.assign(dom.window, {
    localStorage: { getItem: (k: string) => stored[k] ?? null, setItem: (k: string, v: string) => { stored[k] = v; } },
  }));
  vi.stubGlobal("fetch", () => Promise.reject(new Error("no network in tests")));
  vi.useFakeTimers(); // the 50 ms input packet never runs: every send below comes from the input under test
  vi.stubGlobal("performance", { now: () => now });
  built = []; labels = new Map(); costs = new Map(); toasts = []; sent = [];
  await start();
});
afterEach(() => { client.destroy(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("the gadget slot bar", () => {
  it("is 5 blank slots Q E R F G at spawn, built once: the bar size is the same with 0 and 5 gadgets", () => {
    expect(built).toHaveLength(1);
    const keys = built[0].map((t) => t.key);
    expect(keys).toEqual(["fire", "jump", "slot-0", "slot-1", "slot-2", "slot-3", "slot-4", "shop", "armory"]);
    expect(built[0].filter((t) => t.key.startsWith("slot-")).map((t) => t.hot).join("")).toBe("QERFG");
    expect(slotLabels()).toEqual(["", "", "", "", ""]); // nothing you don't own
    state(Object.fromEntries(GADGETS.map((k) => [k, 1])));
    expect(built).toHaveLength(1);
    expect(slotLabels()).toEqual(GADGETS.map((k) => `N-${k}`));
  });

  it("a bomb goes in Q, a second shows x2 in the same slot, tar goes in the next empty slot; Q uses the bomb", () => {
    state({ bomb: 1 });
    expect(slotLabels()[0]).toBe("N-bomb");
    state({ bomb: 2 });
    expect(costs.get("slot-0")).toBe("x2");
    state({ bomb: 2, tar: 1 });
    expect(slotLabels()).toEqual(["N-bomb", "N-tar", "", "", ""]);
    key("KeyQ");
    expect(sent.at(-1)).toMatchObject({ act: "use", item: "bomb" });
    key("KeyE");
    expect(sent.at(-1)).toMatchObject({ act: "use", item: "tar" });
    sent = [];
    key("KeyR"); // an empty slot
    key("KeyW"); // WASD only moves
    expect(sent.filter((m) => m.act)).toEqual([]);
    state({ bomb: 0, tar: 1 }); // the last bomb used: Q empties
    expect(slotLabels()).toEqual(["", "N-tar", "", "", ""]);
    expect(JSON.parse(stored[PREFS_KEY])).toEqual({ bomb: 0, tar: 1 }); // first slots saved without a drag [GD5]
  });

  it("dragging tar onto Q swaps them, sends nothing, and the next match's buys land in the chosen slots", async () => {
    state({ bomb: 1, tar: 1 });
    sent = [];
    drag(1, ...mid(0)); // E's tile released over Q's
    expect(gameInput()).toEqual([]); // no fire, walk, aim or use from the drag or its click
    expect(slotLabels()).toEqual(["N-tar", "N-bomb", "", "", ""]);
    key("KeyQ");
    expect(sent.at(-1)).toMatchObject({ act: "use", item: "tar" });
    expect(JSON.parse(stored[PREFS_KEY])).toEqual({ bomb: 1, tar: 0 });
    // a reload (a new client): the bomb bought first still goes to E, its saved slot
    client.destroy();
    built = []; labels = new Map();
    await start();
    state({ bomb: 1 });
    expect(slotLabels()).toEqual(["", "N-bomb", "", "", ""]);
    state({ bomb: 1, tar: 1 });
    expect(slotLabels()).toEqual(["N-tar", "N-bomb", "", "", ""]);
  });

  it("a drag released on the arena does nothing; a plain click still uses the gadget", () => {
    state({ bomb: 1, tar: 1 });
    sent = [];
    drag(0, 600, 300); // over the arena
    expect(slotLabels()).toEqual(["N-bomb", "N-tar", "", "", ""]);
    expect(gameInput()).toEqual([]);
    const t = tile(1);
    const [x, y] = mid(1);
    dom.dispatch(t, "pointerdown", { button: 0, clientX: x, clientY: y, pointerId: 2 });
    dom.dispatch(t, "pointerup", { button: 0, clientX: x + 1, clientY: y, pointerId: 2 });
    dom.dispatch(t, "click", { button: 0 });
    expect(gameInput()).toEqual([expect.objectContaining({ act: "use", item: "tar" })]);
  });

  it("dragging an empty slot does nothing", () => {
    state({ bomb: 1 });
    sent = [];
    drag(3, ...mid(0));
    expect(slotLabels()[0]).toBe("N-bomb");
    expect(gameInput()).toEqual([]);
  });

  it("junk in storage is ignored; a refused buy (slots full) shows a fixed message", async () => {
    client.destroy();
    stored[PREFS_KEY] = '{"bomb": 9, "<b>x</b>": 0}';
    built = []; labels = new Map();
    await start();
    state({ bomb: 1 });
    expect(slotLabels()[0]).toBe("N-bomb");
    state({ bomb: 1 }, undefined, [{ k: "full", to: "me" }]);
    expect(toasts.at(-1)).toBe("All 5 gadget slots are full: use one up first");
  });
});
