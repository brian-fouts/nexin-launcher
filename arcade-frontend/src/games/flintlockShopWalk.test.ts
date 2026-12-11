// Owner 2026-12-11: "the shop simply can't open automatically in the middle of a game. ever." (plan
// docs/arcade/flintlock-flags.md "Owner feedback: shop, keys, armory, spawn grace" step 1, tech F1). Drives the real
// flintlock client through respawn -> enter base -> fire in base -> die -> respawn screen -> respawn in base, with the
// three.js scene, HUD and shop popover stubbed, and asserts the popover never opens unless the player asks (B, the
// HUD Shop tile or the "B: shop" sign).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Fn = ReturnType<typeof vi.fn>;
const shops: { open: Fn; close: Fn; toggle: Fn; isOpen: boolean }[] = [];
let tiles: { key: string; onClick?: () => void }[] = [];

/** Anything: every property and call returns another stub (the HUD shell's many paint calls). */
const any = (): any => new Proxy(function () {}, {
  get: (_t, k) => (k === "then" ? undefined : k === Symbol.toPrimitive ? () => 0 : any()),
  apply: () => any(),
});

vi.mock("../audio", () => ({ play: () => {} }));
vi.mock("./flintlock.css", () => ({}));
vi.mock("./shop", () => ({
  Shop: class {
    isOpen = false;
    open = vi.fn(() => { this.isOpen = true; });
    close = vi.fn(() => { this.isOpen = false; });
    toggle = vi.fn(() => { this.isOpen = !this.isOpen; });
    update() {}
    fit() {}
    destroy() {}
    constructor() { shops.push(this as any); }
  },
}));
vi.mock("./hud", () => ({
  Hud: class {
    bar = { update: () => {} };
    bottomH = 120;
    setTiles(list: { key: string; onClick?: () => void }[]) { tiles = list; }
    resources() {} scoreboard() {} select() {} afford() {} fit() {} destroy() {}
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

type L = Record<string, ((e: any) => void)[]>;
const on = (l: L) => ({
  addEventListener: (k: string, f: (e: any) => void) => { (l[k] ??= []).push(f); },
  removeEventListener: (k: string, f: (e: any) => void) => { l[k] = (l[k] ?? []).filter((x) => x !== f); },
});
const win: L = {}, cvs: L = {};
const fire = (l: L, k: string, e: any) => (l[k] ?? []).forEach((f) => f(e));

const ST = {
  arena: "Quarry", blurb: "", tile: 80, lh: 40, wall_h: 110, grid: ["000", "000", "000"], w: 240, h: 240,
  bases: [[40, 40], [200, 200]], base_r: 320, capture_r: 60, view: 900, teams: ["red", "green"],
  guns: { musket: { name: "Long musket", desc: "", kind: "ball", reload: 1.6, range: 900 },
    blunderbuss: { name: "Blunderbuss", desc: "", kind: "spread", reload: 1.2, range: 400 } },
  gadgets: { bomb: { name: "Powder bomb", desc: "", cost: 20 }, tonic: { name: "Tonic", desc: "", cost: 15 } },
  swap_lock: 5, roll_cd: 3,
};
const me = (o: Record<string, unknown>) => ({
  id: "me", tm: 0, alive: true, base: false, coins: 80, inv: { bomb: 1 }, gun: "musket", hp: 100, k: 0, d: 0, st: 0,
  rs: 0, roll: 0, fl: null, bf: {}, wd: 0, heal: false, cd: 0, lock: 0, burst: 0, rl: 1.6, sh: false, ...o,
});
const view = (m: ReturnType<typeof me>) => ({
  me: m, score: [0, 0], t: 300, sd: false,
  board: [{ id: "me", n: "Me", tm: 0, k: m.k, d: m.d, st: 0, c: 0 }],
  p: m.alive ? [{ id: "me", n: "Me", tm: 0, x: 40, y: 40, a: 0, hp: m.hp, st: 0, wd: 0, f: 0, rl: 0, fl: null, sh: m.sh }] : [],
  pr: [],
});

let client: any;
let now = 1000;
const step = (m: ReturnType<typeof me>, events: any[] = [], s?: unknown) => {
  for (let i = 0; i < 6; i++) { // a few 50 ms server views + frames each
    now += 50;
    client.state(view(m), i === 0 ? events : [], i === 0 ? s : undefined, now);
    client.frame(now);
  }
};

beforeEach(async () => {
  shops.length = 0;
  for (const k of Object.keys(win)) delete win[k];
  for (const k of Object.keys(cvs)) delete cvs[k];
  const el = () => ({ className: "", innerHTML: "", textContent: "", classList: { toggle: () => {} } });
  vi.stubGlobal("document", { createElement: el });
  vi.stubGlobal("window", { ...on(win), devicePixelRatio: 1 });
  vi.useFakeTimers();
  const flintlock = (await import("./flintlock")).default;
  const canvas = { ...on(cvs), clientWidth: 1280, clientHeight: 720, width: 1280, height: 720,
    getBoundingClientRect: () => ({ left: 0, top: 0 }) };
  client = flintlock({ canvas, g2: any(), hud: { append: () => {} }, send: () => {}, meId: "me", role: "player",
    toast: () => {} } as any);
});
afterEach(() => { client.destroy(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("Flintlock: the shop never opens by itself (F1)", () => {
  it("respawn -> enter base -> fire in base -> die -> respawn screen -> respawn in base: no popover opens", () => {
    expect(shops).toHaveLength(1);
    const shop = shops[0];
    step(me({ sh: true }), [], ST); // respawned, outside the base, shielded
    step(me({ base: true, sh: true })); // walks into the base
    // fires in the base: the left button goes down on the canvas away from the "B: shop" sign
    fire(cvs, "pointerdown", { button: 0, clientX: 100, clientY: 650 });
    step(me({ base: true, cd: 1.2 }), [{ k: "shot", pid: "me", gun: "musket", x: 40, y: 40 }]);
    fire(win, "pointerup", { button: 0 });
    step(me({ base: true, hp: 40 }), [{ k: "hit", x: 40, y: 40 }]); // takes a hit in the base
    step(me({ base: true, alive: false, hp: 0, d: 1, rs: 5 }), [{ k: "kill", vid: "me", kid: "x", by: "Bot", b: 0, pay: 5, x: 40, y: 40 }]);
    step(me({ base: false, alive: false, hp: 0, d: 1, rs: 3 })); // respawn screen
    step(me({ base: true, sh: true, d: 1 })); // back in the base
    step(me({ base: true, d: 1, coins: 500 })); // rich enough to buy everything
    expect(shop.open).not.toHaveBeenCalled();
    expect(shop.toggle).not.toHaveBeenCalled();
    expect(shop.isOpen).toBe(false);
  });

  it("opens only on request (B, the Shop tile, the sign) and closes by itself when you leave or die", () => {
    const shop = shops[0];
    step(me({ base: true }), [], ST);
    fire(win, "keydown", { key: "b", repeat: false, target: {} });
    expect(shop.isOpen).toBe(true);
    step(me({ base: false })); // leaves the base: closes, never reopens on coming back
    expect(shop.isOpen).toBe(false);
    step(me({ base: true }));
    expect(shop.isOpen).toBe(false);
    tiles.find((t) => t.key === "shop")!.onClick!();
    expect(shop.isOpen).toBe(true);
    step(me({ base: true, alive: false, rs: 5 })); // dies in the base: closes
    expect(shop.isOpen).toBe(false);
    step(me({ base: true }));
    fire(cvs, "pointerdown", { button: 0, clientX: 640, clientY: 295 }); // the "B: shop" sign over the base
    expect(shop.isOpen).toBe(true);
    expect(shop.open).toHaveBeenCalledTimes(3);
  });
});
