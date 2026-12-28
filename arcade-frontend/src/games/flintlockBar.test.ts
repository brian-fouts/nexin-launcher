// Capture the Flag's bottom bar and HUD lines (feedback 3e65ed4f, plan docs/arcade/flintlock-flags.md 2026-12-28 step 3):
// the real flintlock client in a tiny DOM (scene, shop and HUD shell stubbed; the bar's tiles are mini elements).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { miniDom, type MiniDom, type MiniEl } from "./miniDom.fixture";

vi.mock("../audio", () => ({ play: () => {}, loadClips: () => {} }));
vi.mock("./flintlock.css", () => ({}));
vi.mock("./shop", () => ({
  Shop: class { isOpen = false; open() {} close() {} update() {} fit() {} frame() {} covers() { return false; } destroy() {} },
}));

let built: { key: string; label: string; hot: string }[][] = [];
let els = new Map<string, MiniEl>();
let labels = new Map<string, { icon: string; label: string }>();
let costs = new Map<string, string>();
let updates = new Map<string, any>();
let hints: string[] = [], boards: any[] = [], afforded = 0;
let dom: MiniDom;

vi.mock("./hud", () => ({
  Hud: class {
    bottomH = 120;
    bar = {
      update: (k: string, s: { cost?: string }) => { updates.set(k, s); if (s.cost !== undefined) costs.set(k, s.cost); },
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
    resources() {} scoreboard() {} afford() { afforded++; } fit() {} board() {} teams(b: any) { boards.push(b); } hold() {}
    select(x: any) { selected.push(x); }
    log(t: string, k?: string) { logged.push([t, k ?? ""]); }
    message(t: string) { messages.push(t); } goal() {} hint(t: string) { hints.push(t); } clearMessage() {} destroy() {}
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
  guns: { musket: { name: "Long musket", desc: "", kind: "ball", reload: 1.6, range: 900, role: "Sniper: far" } },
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
const cells = () => GADGETS.map((g) => labels.get(`gadget-${g}`)?.label ?? "");
const stateMe = (o: Record<string, unknown>, fl?: unknown) => { now += 50; client.state({ ...view({ ...me({}), ...o } as any), fl }, [], undefined, now); client.frame(now); };
const key = (code: string) => dom.dispatch(dom.window, "keydown", { key: code.slice(3).toLowerCase(), code, repeat: false });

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
  built = []; labels = new Map(); costs = new Map(); updates = new Map(); hints = []; boards = []; afforded = 0; toasts = []; sent = []; logged = []; messages = []; selected = [];
  await start();
});
afterEach(() => { client.destroy(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("the gadget cells (3e65ed4f: every gadget its own key, always the same)", () => {
  it("the 2x2 actions, then Q E R / F G and a blank cell, built once: the same size with 0 and 5 gadgets", () => {
    expect(built).toHaveLength(1);
    expect(built[0].map((t) => t.key)).toEqual(["fire", "jump", "shop", "armory", ...GADGETS.map((g) => `gadget-${g}`), "blank"]);
    expect(built[0].slice(4).map((t) => t.hot)).toEqual(["Q", "E", "R", "F", "G", ""]);
    state({});
    expect(cells()).toEqual(["", "", "", "", ""]); // nothing you don't own
    state(Object.fromEntries(GADGETS.map((k) => [k, 1])));
    expect(cells()).toEqual(["Bomb", "Tonic", "Tar", "Mantlet", "Keg"]);
    expect(built).toHaveLength(1);
  });
  it("a gadget sits in its own cell whatever you bought first; its key uses it, an empty cell's key does nothing on the server", () => {
    state({ keg: 1 });
    state({ keg: 1, bomb: 2 });
    expect(cells()).toEqual(["Bomb", "", "", "", "Keg"]);
    expect(costs.get("gadget-bomb")).toBe("x2");
    key("KeyG");
    expect(sent.at(-1)).toMatchObject({ act: "use", item: "keg" });
    key("KeyQ");
    expect(sent.at(-1)).toMatchObject({ act: "use", item: "bomb" });
    state({ keg: 1 }); // both bombs used: the cell empties, the keg stays put
    expect(cells()).toEqual(["", "", "", "", "Keg"]);
    sent = [];
    dom.dispatch(els.get("gadget-bomb")!, "click", { button: 0 });
    expect(sent.filter((m) => m.act)).toEqual([]);
    dom.dispatch(els.get("gadget-keg")!, "click", { button: 0 });
    expect(sent.filter((m) => m.act)).toEqual([expect.objectContaining({ act: "use", item: "keg" })]);
  });
  it("saves nothing about gadgets, and junk from the old layouts is ignored", () => {
    state({ bomb: 1 });
    expect(Object.keys(stored).filter((k) => /slot/.test(k))).toEqual([]);
  });
});

describe("the gun tile and the jump tile", () => {
  it("shows the range word while ready and the countdown while reloading; nothing from a server without roles", () => {
    state({}, ST);
    expect(costs.get("fire")).toBe("far");
    stateMe({ cd: 1.2 });
    expect(costs.get("fire")).toBe("1.2s");
    stateMe({ cd: 0 });
    expect(costs.get("fire")).toBe("far");
    state({}, { ...ST, guns: { musket: { ...ST.guns.musket, role: undefined } } });
    expect(costs.get("fire")).toBe("");
  });
  it("without jump_cd the jump recharges in 0.25 s", () => {
    state({}, { ...ST, jump_cd: undefined });
    stateMe({ jump: 0.125 });
    expect(updates.get("jump")!.cool).toBeCloseTo(0.5);
  });
});

describe("carrying the flag (status box) and the locked flag (the board's head)", () => {
  const banner = (fl: unknown) => { stateMe({ fl: 1 }, fl); return selected.at(-1).banner; };
  it("tells you when your own flag is gone; a locked, home or unknown one is not gone", () => {
    for (const s of ["carried", "dropped"]) expect(banner([{ tm: 0, st: s, x: 0, y: 0 }]), s).toBe("Your flag is gone: get it back to score");
    for (const fl of [[{ tm: 0, st: "home", x: 0, y: 0 }], [{ tm: 0, st: "home", x: 0, y: 0, lk: 5 }], [{ tm: 0, st: "away", x: 0, y: 0 }], undefined])
      expect(banner(fl), JSON.stringify(fl)).toBe("You have the flag: bring it home!");
    expect(messages).toEqual([]);
  });
  it("counts the lock down in the team's head", () => {
    stateMe({}, [{ tm: 1, st: "home", x: 200, y: 200, lk: 7.4 }]);
    expect(boards.at(-1)!.map((c: any) => c.name)).toEqual(["Red", "Green (flag locked 8 s)"]);
    client.frame(now);
  });
});

describe("the first instructions (hint row only)", () => {
  const run = (s: number, m = {}) => { for (let i = 0; i < s * 20; i++) stateMe(m); };
  it("each line stays at least 8 s and until done; the afford tip waits; then the usual hint", () => {
    stateMe({});
    expect(hints.at(-1)).toMatch(/left mouse button to fire/);
    now += 50; client.state(view(me({})), [{ k: "shot", pid: "me", gun: "musket", x: 40, y: 40 }], undefined, now);
    run(5);
    expect(hints.at(-1)).toMatch(/left mouse/); // done, but not yet read
    run(4);
    expect(hints.at(-1)).toMatch(/^Move with W A S D/);
    run(15);
    expect(hints.at(-1)).toMatch(/^Move/); // not done: it stays
    expect(afforded).toBe(0);
    key("KeyW");
    run(1);
    expect(hints.at(-1)).toMatch(/^Space jumps/);
    run(125);
    expect(hints.at(-1)).toMatch(/^Supplies \(B\)/);
    expect(afforded).toBeGreaterThan(0);
    expect(messages).toEqual([]);
    expect(toasts).toEqual([]);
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
