// Owner 2026-12-11: "in ctf, the players do not "roll" - they jump. usually off a ledge to another platform" (plan
// docs/arcade/flintlock-flags.md "Owner feedback: jump, not roll" step 1). Drives the real flintlock client with the
// three.js scene, HUD and shop stubbed: Space and the Jump tile send `jump`, the G4 toast shows once per life, the
// scene gets each Gunner's jz blended between views, and no roll is left in the client.
// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readFileSync, readdirSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), "utf8") as string;
let tiles: { key: string; label: string; onClick?: () => void }[] = [];
let drawn: any[] = [];
const lifts: number[] = [];

const any = (): any => new Proxy(function () {}, {
  get: (_t, k) => (k === "then" ? undefined : k === Symbol.toPrimitive ? () => 0 : any()),
  apply: () => any(),
});

vi.mock("../audio", () => ({ play: () => {}, loadClips: () => {} }));
vi.mock("./flintlock.css", () => ({}));
vi.mock("./shop", () => ({
  Shop: class { isOpen = false; open() {} close() {} update() {} fit() {} frame() {} covers() { return false; } destroy() {} },
}));
vi.mock("./hud", () => ({
  Hud: class {
    bar = { update: () => {}, relabel: () => {}, tileEl: () => undefined };
    bottomH = 120;
    setTiles(list: { key: string; label: string; onClick?: () => void }[]) { tiles = list; }
    resources() {} scoreboard() {} select() {} afford() {} fit() {} board() {} teams() {} log() {} hold() {} goal() {} hint() {} message() {} clearMessage() {} destroy() {}
  },
}));
vi.mock("./flintlockScene", () => ({
  FlintScene: class {
    arenaStatus = "ready";
    renderer = { domElement: {} };
    arena() {} flash() {} shot() {} hit() {} puff() {} boom() {} splat() {} died() {} follow() {} resize() {} destroy() {}
    draw(_now: number, _dt: number, players: any[]) { drawn = players; }
    pick() { return { x: 500, y: 500 }; }
    toScreen(_x: number, _y: number, lift: number) { lifts.push(lift); return { x: 640, y: 300, on: true }; }
    drawnGround() { return null; }
  },
}));

type L = Record<string, ((e: any) => void)[]>;
const win: L = {}, cvs: L = {};
const fire = (l: L, k: string, e: any) => (l[k] ?? []).forEach((f) => f(e));
const on = (l: L) => ({
  addEventListener: (k: string, f: (e: any) => void) => { (l[k] ??= []).push(f); },
  removeEventListener: (k: string, f: (e: any) => void) => { l[k] = (l[k] ?? []).filter((x) => x !== f); },
});

const ST = {
  arena: "Quarry", blurb: "", tile: 80, lh: 40, wall_h: 110, grid: ["000", "000", "000"], w: 240, h: 240,
  bases: [[40, 40], [200, 200]], base_r: 320, capture_r: 60, view: 900, teams: ["red", "green"],
  guns: { musket: { name: "Long musket", desc: "", kind: "ball", reload: 1.6, range: 900 } },
  gadgets: { bomb: { name: "Powder bomb", desc: "", cost: 20 } },
  swap_lock: 5, jump_cd: 2,
};
const me = (o: Record<string, unknown> = {}) => ({
  id: "me", tm: 0, alive: true, base: false, coins: 80, inv: { bomb: 1 }, gun: "musket", hp: 100, k: 0, d: 0, st: 0,
  rs: 0, jump: 0, fl: null, bf: {}, wd: 0, heal: false, cd: 0, lock: 0, burst: 0, rl: 1.6, sh: false, ...o,
});
const view = (m: ReturnType<typeof me>, jz?: number) => ({
  me: m, score: [0, 0], t: 300, sd: false, board: [],
  p: m.alive ? [{ id: "me", n: "Me", tm: 0, x: 40, y: 40, a: 0, hp: m.hp, st: 0, wd: 0, f: 0, fl: null, sh: m.sh,
    ...(jz ? { jz } : {}) }] : [],
  pr: [],
});

let client: any;
let now = 1000;
const sent: any[] = [];
const toasts: string[] = [];

beforeEach(async () => {
  sent.length = 0;
  toasts.length = 0;
  for (const k of Object.keys(win)) delete win[k];
  for (const k of Object.keys(cvs)) delete cvs[k];
  const el = () => ({ className: "", innerHTML: "", textContent: "", classList: { toggle: () => {} } });
  vi.stubGlobal("document", { createElement: el });
  vi.stubGlobal("window", { ...on(win), devicePixelRatio: 1 });
  vi.stubGlobal("performance", { now: () => now });
  vi.useFakeTimers();
  const flintlock = (await import("./flintlock")).default;
  const canvas = { ...on(cvs), clientWidth: 1280, clientHeight: 720, width: 1280, height: 720,
    getBoundingClientRect: () => ({ left: 0, top: 0 }) };
  client = flintlock({ canvas, g2: any(), hud: { append: () => {} }, send: (m: any) => sent.push(m), meId: "me",
    role: "player", toast: (t: string) => toasts.push(t) } as any);
  client.state(view(me()), [], ST, now);
});
afterEach(() => { client.destroy(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("Flintlock: jump replaces roll (step 1)", () => {
  it("Space sends jump (never roll), and the bar has a Jump tile on Space that does the same", () => {
    fire(win, "keydown", { key: " ", repeat: false, target: {}, preventDefault: () => {} });
    expect(sent.filter((m) => m.act).map((m) => m.act)).toEqual(["jump"]);
    const t = tiles.find((x) => x.key === "jump")!;
    expect(t.label).toBe("Jump");
    expect(tiles.some((x) => /roll/i.test(x.key + x.label))).toBe(false);
    t.onClick!();
    expect(sent.filter((m) => m.act).map((m) => m.act)).toEqual(["jump", "jump"]);
  });

  it("G4: a jump stopped by a higher cliff shows 'Too high to jump up: take a ramp' once per life", () => {
    const cliff = [{ k: "cliff", pid: "me" }];
    client.state(view(me()), cliff, undefined, (now += 50));
    client.state(view(me()), cliff, undefined, (now += 50));
    client.state(view(me()), [{ k: "cliff", pid: "someone" }], undefined, (now += 50));
    expect(toasts.filter((t) => t.startsWith("Too high"))).toEqual(["Too high to jump up: take a ramp"]);
    client.state(view(me({ alive: false, rs: 5 })), [], undefined, (now += 50)); // died
    client.state(view(me()), cliff, undefined, (now += 50)); // next life: told again
    expect(toasts.filter((t) => t.startsWith("Too high"))).toHaveLength(2);
  });

  it("J8/J9: the scene gets jz blended between two views (a missing jz is 0)", () => {
    client.state(view(me()), [], undefined, (now += 50));
    client.state(view(me(), 40), [], undefined, (now += 50));
    client.frame(now + 110 - 25); // render time (now - 110 ms delay) halfway between the last two views
    const p = drawn.find((d) => d.id === "me");
    expect(p.jz).toBeGreaterThan(0);
    expect(p.jz).toBeLessThan(40);
    expect("rolling" in p).toBe(false);
  });

  it("art-director round 2: the name plate rides the jump (ground + jz + 92, the model's own feet)", () => {
    client.state(view(me()), [], undefined, (now += 50));
    client.state(view(me(), 40), [], undefined, (now += 50));
    lifts.length = 0;
    client.frame(now + 110 - 25);
    const p = drawn.find((d) => d.id === "me");
    expect(p.jz).toBeGreaterThan(0);
    expect(lifts).toContain(92 + p.jz); // the plate keeps its gap over the head mid-jump
    client.state(view(me()), [], undefined, (now += 50));
    client.state(view(me()), [], undefined, (now += 50));
    lifts.length = 0;
    client.frame(now + 110 - 25);
    expect(lifts).toContain(92); // landed: back on the ground lift
    expect(lifts.some((l) => l > 92 && l < 140)).toBe(false);
  });

  it("every overlay that rides a Gunner uses the drawn feet (ground + jz): plate, carried flag, grace ring", () => {
    expect(read("./flintlock.ts")).toMatch(/scene\.toScreen\(p\.x, p\.y, overFeet\(draw\[i\]\.jz, PLATE_LIFT\)/);
    expect(read("./flintlockProps.ts")).toMatch(/const gz = \(p\.id !== undefined \? drawn\?\.\(p\.id\) : null\) \?\? ground\(p\.x, p\.y\);/);
    expect(read("./flintlockProps.ts")).toMatch(/gz \+ overFeet\(p\.jz, FLAG_LIFT\)/);
    expect(read("./flintlock.ts")).toMatch(/PLATE_LIFT\), w, h, scene\.drawnGround\(p\.id\)\)/); // plate: the eased ground
    expect(read("./flintlockScene.ts")).toMatch(/this\.grace\.put\(p\.x, gunnerFeet\(gz, p\.jz\)/);
    expect(read("./flintlockScene.ts")).toMatch(/new THREE\.Vector3\(x, \(ground \?\? this\.ground\(x, y\)\) \+ lift, y\)/); // toScreen's ground
  });

  it("the scene puts a Gunner's feet at ground + jz (J1 on the client)", () => {
    const src = read("./flintlockScene.ts");
    expect(src).toMatch(/const gz = \(a\.gz = easeGround\(a\.gz, this\.ground\(p\.x, p\.y\), dt, p\.jz > 0, st \|\| a\.st\)\);/);
    expect(src).toMatch(/z: gunnerFeet\(gz, p\.jz\)/);
  });

  it("no roll is left in the flintlock client (grep)", () => {
    const files = (readdirSync(new URL(".", import.meta.url)) as string[])
      .filter((f: string) => /^flintlock.*\.ts$/.test(f) && !f.endsWith(".test.ts"));
    expect(files.length).toBeGreaterThan(5);
    for (const f of files) expect(read(`./${f}`), f).not.toMatch(/\broll|Roll\b/);
    const info = read("../info.ts");
    expect(info).not.toMatch(/Space roll/);
  });
});
