// Feedback d0cc4645 (plan docs/arcade/flintlock-flags.md "Player feedback d0cc4645" step 2, tech FS2-FS4): the real
// flintlock client in a tiny DOM (scene, shop and HUD shell stubbed; the bar's tiles are mini elements). The bar is 5
// fixed slots Q E R F G of owned gadgets, built once; buys land in the first empty (or saved) slot; dragging a tile
// onto another swaps them and is remembered; a drag never fires, walks or aims.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { miniDom, type MiniDom, type MiniEl } from "./miniDom.fixture";
import { PREFS_KEY } from "./flintlockLogic";

vi.mock("../audio", () => ({ play: () => {}, loadClips: () => {} }));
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
    resources() {} scoreboard() {} afford() {} fit() {} board() {} teams() {} hold() {}
    select(x: any) { selected.push(x); }
    log(t: string, k?: string) { logged.push([t, k ?? ""]); }
    message(t: string) { messages.push(t); } goal() {} hint() {} clearMessage() {} destroy() {}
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
let logged: [string, string][] = [];
let messages: string[] = [];
let selected: any[] = [];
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
const slotLabels = () => [0, 1, 2, 3, 4, 5].map((i) => labels.get(`slot-${i}`)?.label ?? "");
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
  built = []; labels = new Map(); costs = new Map(); toasts = []; sent = []; logged = []; messages = []; selected = [];
  await start();
});
afterEach(() => { client.destroy(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("the gadget slot bar", () => {
  it("is the 2x2 actions then 6 blank slots Q E R / F G V at spawn, built once: the bar size is the same with 0 and 5 gadgets", () => {
    expect(built).toHaveLength(1);
    const keys = built[0].map((t) => t.key);
    // da285863: Fire, Jump / Supplies, Armory (the lead 2x2), then the 3x2 inventory in grid order
    expect(keys).toEqual(["fire", "jump", "shop", "armory", "slot-0", "slot-1", "slot-2", "slot-3", "slot-4", "slot-5"]);
    expect(built[0].filter((t) => t.key.startsWith("slot-")).map((t) => t.hot).join("")).toBe("QERFGV");
    expect(slotLabels()).toEqual(["", "", "", "", "", ""]); // nothing you don't own
    state(Object.fromEntries(GADGETS.map((k) => [k, 1])));
    expect(built).toHaveLength(1);
    expect(slotLabels()).toEqual([...GADGETS.map((k) => `N-${k}`), ""]);
  });

  it("V uses the 6th slot (F2)", () => {
    const inv = Object.fromEntries(GADGETS.map((k) => [k, 1]));
    state(inv);
    sent = [];
    key("KeyV");
    expect(sent.filter((m) => m.act)).toEqual([]); // empty 6th slot
    drag(4, ...mid(5)); // G's gadget onto V
    expect(slotLabels()[5]).toBe(`N-${GADGETS[4]}`);
    key("KeyV");
    expect(sent.at(-1)).toMatchObject({ act: "use", item: GADGETS[4] });
  });

  it("a bomb goes in Q, a second shows x2 in the same slot, tar goes in the next empty slot; Q uses the bomb", () => {
    state({ bomb: 1 });
    expect(slotLabels()[0]).toBe("N-bomb");
    state({ bomb: 2 });
    expect(costs.get("slot-0")).toBe("x2");
    state({ bomb: 2, tar: 1 });
    expect(slotLabels()).toEqual(["N-bomb", "N-tar", "", "", "", ""]);
    key("KeyQ");
    expect(sent.at(-1)).toMatchObject({ act: "use", item: "bomb" });
    key("KeyE");
    expect(sent.at(-1)).toMatchObject({ act: "use", item: "tar" });
    sent = [];
    key("KeyR"); // an empty slot
    key("KeyW"); // WASD only moves
    expect(sent.filter((m) => m.act)).toEqual([]);
    state({ bomb: 0, tar: 1 }); // the last bomb used: Q empties
    expect(slotLabels()).toEqual(["", "N-tar", "", "", "", ""]);
    expect(JSON.parse(stored[PREFS_KEY])).toEqual({ bomb: 0, tar: 1 }); // first slots saved without a drag [GD5]
  });

  it("dragging tar onto Q swaps them, sends nothing, and the next match's buys land in the chosen slots", async () => {
    state({ bomb: 1, tar: 1 });
    sent = [];
    drag(1, ...mid(0)); // E's tile released over Q's
    expect(gameInput()).toEqual([]); // no fire, walk, aim or use from the drag or its click
    expect(slotLabels()).toEqual(["N-tar", "N-bomb", "", "", "", ""]);
    key("KeyQ");
    expect(sent.at(-1)).toMatchObject({ act: "use", item: "tar" });
    expect(JSON.parse(stored[PREFS_KEY])).toEqual({ bomb: 1, tar: 0 });
    // a reload (a new client): the bomb bought first still goes to E, its saved slot
    client.destroy();
    built = []; labels = new Map();
    await start();
    state({ bomb: 1 });
    expect(slotLabels()).toEqual(["", "N-bomb", "", "", "", ""]);
    state({ bomb: 1, tar: 1 });
    expect(slotLabels()).toEqual(["N-tar", "N-bomb", "", "", "", ""]);
  });

  it("a drag released on the arena does nothing; a plain click still uses the gadget", () => {
    state({ bomb: 1, tar: 1 });
    sent = [];
    drag(0, 600, 300); // over the arena
    expect(slotLabels()).toEqual(["N-bomb", "N-tar", "", "", "", ""]);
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
    expect(toasts.at(-1)).toBe("All 6 gadget slots are full: use one up first");
  });
});

describe("kill and flag lines go to the bottom-panel log (D9), never the top line", () => {
  it("'<killer> killed <victim> with <weapon>': yours brass, your death rust, others bone", () => {
    const kill = (by: string | null, kid: string | null, v: string, vid: string, gun: string) =>
      ({ k: "kill", by, kid, kt: 0, v, vid, vt: 1, b: 0, pay: 5, gun, x: 0, y: 0 });
    state({}, undefined, [kill("Me", "me", "Bo", "bo", "musket"), kill("Bo", "bo", "Me", "me", "bomb"), kill("Ann", "ann", "Bo", "bo", "volley")]);
    expect(logged.slice(-3)).toEqual([["Me killed Bo with musket", "good"], ["Bo killed Me with powder bomb", "warn"],
      ["Ann killed Bo with volley gun", "normal"]]);
    state({}, undefined, [{ k: "flag", e: "captured", tm: 1, who: "Me", by: 0 }]);
    expect(logged.at(-1)).toEqual(["Me CAPTURED the Green flag!", "good"]);
    expect(messages.some((m) => /killed|CAPTURED/.test(m))).toBe(false);
    expect(toasts.some((m) => /killed|got you/.test(m))).toBe(false);
  });
});

describe("the respawn countdown is a state in the status strip under the log, never the top line", () => {
  it("dead: 'Respawn' + whole seconds in the status, no banner; alive again: gone", () => {
    now += 50; client.state({ ...view(me({})), me: { ...me({}), alive: false, base: false, rs: 3.2 } }, [], undefined, now); client.frame(now);
    expect(selected.at(-1)).toMatchObject({ title: "Down", respawn: "4 s", banner: undefined });
    expect(messages.some((m) => /respawn/i.test(m))).toBe(false);
    expect(toasts.some((m) => /respawn in/i.test(m))).toBe(false);
    state({});
    expect(selected.at(-1).respawn).toBeUndefined();
  });
});

describe("the log never cuts a line: every CTF log line in rows of <= 46 characters (live review 8025b456)", () => {
  const BLURB = "Cliffs and ramps around a sunken quarry floor; sniper nests over each flag and a mesa in the middle.";
  it("the arena hint at the start, a long kill line and a long flag line: split at words, nothing lost", async () => {
    now += 50; client.state(view(me({})), [], { ...ST, blurb: BLURB }, now); client.frame(now);
    const name = "Maximilian_the_Great_Admiral";
    state({}, undefined, [{ k: "kill", by: name, kid: "x", kt: 1, v: name, vid: "y", vt: 0, b: 0, pay: 5, gun: "barrel", x: 0, y: 0 },
      { k: "flag", e: "captured", tm: 1, who: name, by: 0 }]);
    const rows = logged.map(([t]) => t);
    for (const r of rows) expect(r.length, r).toBeLessThanOrEqual(46);
    const all = rows.join(" ");
    expect(all).toContain(`Quarry: ${BLURB}`);
    expect(all).toContain("killed Maximilian_t… with powder barrel");
    expect(all).toContain(`${name} CAPTURED the Green flag!`);
  });
});
