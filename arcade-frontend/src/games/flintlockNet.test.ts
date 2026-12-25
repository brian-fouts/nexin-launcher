// CTO ruling 2026-12-13: the Flintlock client sent ~21 msgs/s idle and up to 29/s, against the arcade backend's
// 30/s limit (arcade-backend/arcade/ratelimit.py, drops over it). Drives the real client (scene/HUD/shop stubbed) and
// counts what it sends: ≤ 20 in any 1 s window while mashing, ≤ 12/s idle with a keepalive well inside the server's
// INPUT_STALE (0.35 s), and every one-off action (jump, use, buy, gun) arrives exactly once, in order.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Fn = ReturnType<typeof vi.fn>;
const shops: { open: Fn; close: Fn; toggle: Fn; update: Fn; fit: Fn; isOpen: boolean }[] = [];
const buyers: ((k: string) => void)[] = [];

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
    constructor(...a: any[]) { shops.push(this as any); buyers.push(a[3]); }
  },
}));
vi.mock("./hud", () => ({
  Hud: class {
    bar = { update: () => {}, relabel: () => {}, tileEl: () => undefined };
    bottomH = 120;
    setTiles() {}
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

import { BURST, KEEPALIVE, RATE } from "./flintlockNet";

let client: any;
let sent: { t: number; m: Record<string, any> }[] = [];
const PING_PER_S = 1; // fpsMeter's ping rides the same socket outside the client (PING_EVERY 1 s)

beforeEach(async () => {
  shops.length = 0; buyers.length = 0;
  sent = [];
  for (const k of Object.keys(win)) delete win[k];
  for (const k of Object.keys(cvs)) delete cvs[k];
  const el = () => ({ className: "", innerHTML: "", textContent: "", classList: { toggle: () => {} } });
  vi.stubGlobal("document", { createElement: el });
  vi.stubGlobal("window", { ...on(win), devicePixelRatio: 1 });
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date", "performance"] });
  const flintlock = (await import("./flintlock")).default;
  const canvas = { ...on(cvs), clientWidth: 1280, clientHeight: 720, width: 1280, height: 720,
    getBoundingClientRect: () => ({ left: 0, top: 0 }) };
  client = flintlock({ canvas, g2: any(), hud: { append: () => {} }, send: (m: any) => sent.push({ t: performance.now(), m }),
    meId: "me", role: "player", toast: () => {} } as any);
  client.state(view(me({ base: true })), [], ST, performance.now());
  client.frame(performance.now());
});
afterEach(() => { client.destroy(); vi.useRealTimers(); vi.unstubAllGlobals(); });

const maxPerSecond = (from: number, to: number) => {
  let most = 0;
  for (let w = from; w + 1000 <= to; w += 10) most = Math.max(most, sent.filter((s) => s.t >= w && s.t < w + 1000).length);
  return most;
};
const acts = () => sent.filter((s) => s.m.act).map((s) => `${s.m.act}:${s.m.item ?? s.m.gun ?? ""}`);

describe("Flintlock input pacing (CTO 2026-12-13: under the backend's 30/s limit, nothing lost)", () => {
  it("held right-click + WASD mashing + fire mashing + actions for 5 s: ≤ 20 in any 1 s, every action once, in order", () => {
    const t0 = performance.now(), want: string[] = [];
    fire(cvs, "pointerdown", { button: 2, clientX: 600, clientY: 300 }); // right button held the whole time
    const wasd = ["w", "a", "s", "d"];
    let fires = 0, fireMsgsAfterPress = 0;
    for (let ms = 0; ms < 5000; ms += 10) {
      fire(cvs, "pointermove", { clientX: 600 + (ms % 300), clientY: 300 + ((ms * 7) % 200) });
      if (ms % 30 === 0) { // mash a move key: down now, up 20 ms later
        const k = wasd[(ms / 30) % 4];
        fire(win, "keydown", { key: k, code: `Key${k.toUpperCase()}`, repeat: false, target: {} });
      }
      if (ms % 30 === 20) fire(win, "keyup", { key: wasd[((ms - 20) / 30) % 4] });
      if (ms % 40 === 0) { fire(cvs, "pointerdown", { button: 0, clientX: 300, clientY: 300 }); fires++; }
      if (ms % 40 === 10) fire(win, "pointerup", { button: 0 });
      if (ms % 250 === 5) { fire(win, "keydown", { key: " ", code: "Space", repeat: false, target: {}, preventDefault() {} }); want.push("jump:"); }
      if (ms % 400 === 15) { fire(win, "keydown", { key: "q", code: "KeyQ", repeat: false, target: {} }); fire(win, "keyup", { key: "q" }); want.push("use:bomb"); }
      if (ms % 700 === 25) { buyers[0]("tonic"); want.push("buy:tonic"); }
      if (ms % 900 === 35) { buyers[1]("blunderbuss"); want.push("gun:blunderbuss"); }
      vi.advanceTimersByTime(10);
    }
    vi.advanceTimersByTime(1000); // let queued actions drain
    const end = performance.now();
    console.log(`input msgs: max ${maxPerSecond(t0, end)} in 1 s while mashing (+${PING_PER_S} ping)`);
    expect(maxPerSecond(t0, end) + PING_PER_S).toBeLessThanOrEqual(20);
    expect(acts()).toEqual(want); // none dropped, none duplicated, in order
    expect(fires).toBeGreaterThan(100);
    fireMsgsAfterPress = sent.filter((s) => s.m.fire === 1).length;
    expect(fireMsgsAfterPress).toBeGreaterThan(5000 / 200); // mashed fire keeps reaching the server
    // right button held: the walk target goes out (keys pressed take over on the server, as before)
    expect(sent.filter((s) => Array.isArray(s.m.go)).length).toBeGreaterThan(20);
    expect(RATE + BURST + PING_PER_S).toBeLessThanOrEqual(20);
  });

  it("idle: ≤ 12 messages a second with ping, never a gap the server reads as stale (INPUT_STALE 0.35 s)", () => {
    const t0 = performance.now();
    vi.advanceTimersByTime(5000);
    const n = sent.filter((s) => s.t >= t0).length;
    console.log(`input msgs idle: ${n / 5}/s (+${PING_PER_S} ping)`);
    expect(n / 5 + PING_PER_S).toBeLessThanOrEqual(12);
    expect(n / 5).toBeGreaterThanOrEqual(5);
    for (let i = 1; i < sent.length; i++) expect(sent[i].t - sent[i - 1].t).toBeLessThanOrEqual(KEEPALIVE + 50);
  });

  it("a fire tap and a right-click tap let go before the next message still reach the server", () => {
    vi.advanceTimersByTime(500);
    for (let i = 0; i < BURST + 2; i++) fire(win, "keydown", { key: " ", code: "Space", repeat: false, target: {}, preventDefault() {} });
    const before = sent.length;
    fire(cvs, "pointerdown", { button: 0, clientX: 300, clientY: 300 });
    fire(cvs, "pointerdown", { button: 2, clientX: 600, clientY: 300 });
    expect(sent.length).toBe(before); // the bucket is empty: nothing went out yet
    vi.advanceTimersByTime(5);
    fire(win, "pointerup", { button: 0 });
    fire(win, "pointerup", { button: 2 });
    const t = performance.now();
    vi.advanceTimersByTime(300);
    const after = sent.filter((s) => s.t >= t - 10);
    expect(after.some((s) => s.m.fire === 1)).toBe(true);
    expect(after.some((s) => Array.isArray(s.m.go))).toBe(true);
    expect(after.at(-1)!.m.fire).toBe(0); // and let go afterwards
    expect(sent.filter((x) => x.m.act === "jump")).toHaveLength(BURST + 2); // the queued jumps all went too
  });
});
