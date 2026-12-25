// Owner 2026-12-11: "the shop simply can't open automatically in the middle of a game. ever." (plan
// docs/arcade/flintlock-flags.md "Owner feedback: shop, keys, armory, spawn grace" step 1, tech F1). Drives the real
// flintlock client through respawn -> enter base -> fire in base -> die -> respawn screen -> respawn in base, with the
// three.js scene, HUD and shop popover stubbed, and asserts the popover never opens unless the player asks (B, the
// HUD Shop tile; no sign over the base: the play area stays clear).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Fn = ReturnType<typeof vi.fn>;
const shops: { open: Fn; close: Fn; toggle: Fn; update: Fn; fit: Fn; isOpen: boolean }[] = [];
let tiles: { key: string; onClick?: () => void }[] = [];

/** Anything: every property and call returns another stub (the HUD shell's many paint calls). */
const any = (): any => new Proxy(function () {}, {
  get: (_t, k) => (k === "then" ? undefined : k === Symbol.toPrimitive ? () => 0 : any()),
  apply: () => any(),
});

vi.mock("../audio", () => ({ play: () => {}, loadClips: () => {} }));
vi.mock("./flintlock.css", () => ({}));
vi.mock("./shop", () => ({
  Shop: class {
    isOpen = false;
    open = vi.fn(() => { this.isOpen = true; });
    close = vi.fn(() => { this.isOpen = false; });
    toggle = vi.fn(() => { this.isOpen = !this.isOpen; });
    update = vi.fn();
    fit = vi.fn();
    frame() {}
    covers() { return false; }
    destroy() {}
    constructor() { shops.push(this as any); }
  },
}));
vi.mock("./hud", () => ({
  Hud: class {
    bar = { update: () => {}, relabel: () => {}, tileEl: () => undefined };
    bottomH = 120;
    setTiles(list: { key: string; onClick?: () => void }[]) { tiles = list; }
    resources() {} scoreboard() {} select() {} afford() {} fit() {} board() {} teams() {} log() {} hold() {} goal() {} hint() {} message() {} clearMessage() {} destroy() {}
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
  swap_lock: 5, jump_cd: 2,
};
const me = (o: Record<string, unknown>) => ({
  id: "me", tm: 0, alive: true, base: false, coins: 80, inv: { bomb: 1 }, gun: "musket", hp: 100, k: 0, d: 0, st: 0,
  rs: 0, jump: 0, fl: null, bf: {}, wd: 0, heal: false, cd: 0, lock: 0, burst: 0, rl: 1.6, sh: false, ...o,
});
const view = (m: ReturnType<typeof me>) => ({
  me: m, score: [0, 0], t: 300, sd: false,
  board: [{ id: "me", n: "Me", tm: 0, k: m.k, d: m.d, st: 0, c: 0 }],
  p: m.alive ? [{ id: "me", n: "Me", tm: 0, x: 40, y: 40, a: 0, hp: m.hp, st: 0, wd: 0, f: 0, fl: null, sh: m.sh }] : [],
  pr: [],
});

let client: any;
let sent: Record<string, any>[] = [];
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
  sent = [];
  for (const k of Object.keys(win)) delete win[k];
  for (const k of Object.keys(cvs)) delete cvs[k];
  const el = () => ({ className: "", innerHTML: "", textContent: "", classList: { toggle: () => {} } });
  vi.stubGlobal("document", { createElement: el });
  vi.stubGlobal("window", { ...on(win), devicePixelRatio: 1 });
  vi.useFakeTimers();
  const flintlock = (await import("./flintlock")).default;
  const canvas = { ...on(cvs), clientWidth: 1280, clientHeight: 720, width: 1280, height: 720,
    getBoundingClientRect: () => ({ left: 0, top: 0 }) };
  client = flintlock({ canvas, g2: any(), hud: { append: () => {} }, send: (m: any) => sent.push(m), meId: "me", role: "player",
    toast: () => {} } as any);
});
afterEach(() => { client.destroy(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("Flintlock: the shop never opens by itself (F1)", () => {
  it("respawn -> enter base -> fire in base -> die -> respawn screen -> respawn in base: no popover opens", () => {
    expect(shops).toHaveLength(2); // Supplies, the Armory
    const [shop, armory] = shops;
    step(me({ sh: true }), [], ST); // respawned, outside the base, shielded
    step(me({ base: true, sh: true })); // walks into the base
    // fires in the base: the left button goes down on the canvas
    fire(cvs, "pointerdown", { button: 0, clientX: 100, clientY: 650 });
    step(me({ base: true, cd: 1.2 }), [{ k: "shot", pid: "me", gun: "musket", x: 40, y: 40 }]);
    fire(win, "pointerup", { button: 0 });
    step(me({ base: true, hp: 40 }), [{ k: "hit", x: 40, y: 40 }]); // takes a hit in the base
    step(me({ base: true, alive: false, hp: 0, d: 1, rs: 5 }), [{ k: "kill", vid: "me", kid: "x", by: "Bot", b: 0, pay: 5, x: 40, y: 40 }]);
    step(me({ base: false, alive: false, hp: 0, d: 1, rs: 3 })); // respawn screen
    step(me({ base: true, sh: true, d: 1 })); // back in the base
    step(me({ base: true, d: 1, coins: 500 })); // rich enough to buy everything
    for (const s of [shop, armory]) {
      expect(s.open).not.toHaveBeenCalled();
      expect(s.toggle).not.toHaveBeenCalled();
      expect(s.isOpen).toBe(false);
    }
  });

  it("opens only on request (B, the Shop tile) and closes by itself when you leave or die", () => {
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
    fire(cvs, "pointerdown", { button: 0, clientX: 640, clientY: 295 }); // where the old "B: shop" sign was: just a shot
    expect(shop.isOpen).toBe(false);
    expect(shop.open).toHaveBeenCalledTimes(2);
  });

  it("B opens Supplies, C the Armory, one at a time; both on the respawn screen (me.shop); Esc closes", () => {
    const [shop, armory] = shops;
    step(me({ base: false, shop: false }), [], ST);
    const key = (k: string) => fire(win, "keydown", { key: k, repeat: false, target: {} });
    key("b"); key("c");
    expect([shop.isOpen, armory.isOpen]).toEqual([false, false]);
    step(me({ base: true, shop: true }));
    key("b");
    expect([shop.isOpen, armory.isOpen]).toEqual([true, false]);
    key("c"); // opening one closes the other
    expect([shop.isOpen, armory.isOpen]).toEqual([false, true]);
    key("escape");
    expect([shop.isOpen, armory.isOpen]).toEqual([false, false]);
    step(me({ base: false, alive: false, rs: 4, shop: true })); // dead: both available
    key("c");
    expect(armory.isOpen).toBe(true);
    tiles.find((t) => t.key === "shop")!.onClick!();
    expect([shop.isOpen, armory.isOpen]).toEqual([true, false]);
    tiles.find((t) => t.key === "armory")!.onClick!();
    expect([shop.isOpen, armory.isOpen]).toEqual([false, true]);
  });

  it("both close by themselves when me.shop goes false, and never reopen", () => {
    const [shop, armory] = shops;
    step(me({ base: true, shop: true }), [], ST);
    fire(win, "keydown", { key: "c", repeat: false, target: {} });
    step(me({ base: false, shop: false }));
    expect(armory.isOpen).toBe(false);
    fire(win, "keydown", { key: "b", repeat: false, target: {} });
    expect(shop.isOpen).toBe(false);
    step(me({ base: true, shop: true }));
    expect([shop.isOpen, armory.isOpen]).toEqual([false, false]);
  });

  it("only the open popover is repainted or refitted; a closed one gets no DOM writes", () => {
    const [shop, armory] = shops;
    step(me({ base: true, shop: true }), [], ST);
    step(me({ base: true, shop: true, coins: 90 }));
    expect(shop.update).not.toHaveBeenCalled();
    expect(armory.update).not.toHaveBeenCalled();
    expect(shop.fit).not.toHaveBeenCalled();
    expect(armory.fit).not.toHaveBeenCalled();
    fire(win, "keydown", { key: "b", repeat: false, target: {} });
    step(me({ base: true, shop: true, coins: 95 }));
    expect(shop.update.mock.calls.length).toBeGreaterThan(1);
    expect(shop.fit.mock.calls.length).toBeGreaterThan(1);
    expect(armory.update).not.toHaveBeenCalled();
    expect(armory.fit).not.toHaveBeenCalled();
  });

  it("6-0 and z x c v send no buy and no gun swap (C only opens the Armory)", () => {
    step(me({ base: true, shop: true }), [], ST);
    for (const k of ["6", "7", "8", "9", "0", "z", "x", "c", "v"]) fire(win, "keydown", { key: k, repeat: false, target: {} });
    expect(sent.filter((m) => m.act === "buy" || m.act === "gun")).toEqual([]);
    expect(shops[1].isOpen).toBe(true);
  });
});

describe("Capture the Flag: gadget keys around WASD by position (step 4, F5; slots: feedback d0cc4645)", () => {
  const kd = (o: Record<string, unknown>) => fire(win, "keydown", { repeat: false, target: {}, ...o });
  const uses = () => sent.filter((m) => m.act === "use").map((m) => m.item);

  it("Q uses a bomb and E a tonic once per press, holding a key uses one, digits and combos use nothing", () => {
    step(me({ inv: { bomb: 1, tonic: 1 } }), [], ST); // bought in that order: Q and E
    kd({ key: "q", code: "KeyQ" });
    kd({ key: "q", code: "KeyQ", repeat: true });
    kd({ key: "q", code: "KeyQ", repeat: true });
    kd({ key: "e", code: "KeyE" });
    for (let d = 0; d < 10; d++) kd({ key: String(d), code: `Digit${d}` });
    kd({ key: "q", code: "KeyQ", ctrlKey: true });
    kd({ key: "Q", code: "KeyQ", shiftKey: true });
    expect(uses()).toEqual(["bomb", "tonic"]);
  });

  it("AZERTY: physical Z/Q (W/A positions) move, physical A (Q position) throws the bomb and does not move", () => {
    step(me({}), [], ST);
    kd({ key: "z", code: "KeyW" });
    kd({ key: "a", code: "KeyQ" });
    const use = sent.find((m) => m.act === "use")!;
    expect([use.item, use.mx, use.my]).toEqual(["bomb", 0, -1]); // moving forward, not left
    fire(win, "keyup", { key: "z", code: "KeyW" });
    fire(win, "keyup", { key: "a", code: "KeyQ" });
    kd({ key: "q", code: "KeyA" }); // AZERTY's Q sits where A is: moves left, uses nothing
    vi.advanceTimersByTime(60);
    expect(uses()).toEqual(["bomb"]);
    expect([sent.at(-1)!.mx, sent.at(-1)!.my]).toEqual([-1, 0]);
  });

  it("B and C still open Supplies and the Armory by position; the bar's slot tiles read Q E R F G V", () => {
    step(me({ base: true, shop: true }), [], ST);
    kd({ key: "b", code: "KeyB" });
    expect(shops[0].isOpen).toBe(true);
    kd({ key: "c", code: "KeyC" });
    expect(shops[1].isOpen).toBe(true);
    expect(uses()).toEqual([]);
    const hot = (tiles as any[]).filter((t: any) => t.key.startsWith("slot-")).map((t: any) => t.hot);
    expect(hot.join(" ")).toBe("Q E R F G V");
  });

  it("the bar always has the same 6 slot tiles whatever the server sells (the HUD never resizes)", () => {
    const g = (name: string) => ({ name, desc: "", cost: 20 });
    step(me({}), [], { ...ST, gadgets: { bomb: g("Powder bomb"), tar: g("Tar pot"), keg: g("Keg"), mantlet: g("Mantlet"), tonic: g("Tonic") } });
    const slots = (tiles as any[]).filter((t: any) => t.key.startsWith("slot-"));
    expect(slots.map((t: any) => t.key)).toEqual(["slot-0", "slot-1", "slot-2", "slot-3", "slot-4", "slot-5"]);
    expect((tiles as any[]).some((t: any) => t.key.startsWith("use-"))).toBe(false);
  });
});
