// Nexin Nebula's page with the hulls switched on: their guns, blasts and beams, and what stays hidden without finished art.
// The real page, HUD and shop; only the 3D scene and the shop's pictures are stood in for.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { miniDom, MiniEl, type MiniDom } from "./miniDom.fixture";
import full from "./nebulaFullRules.json";
import { garageDef } from "./nebulaGarage";
import { groupFrames } from "./shopLogic";

const S = vi.hoisted(() => ({ art: new Set<string>(), pics: [] as string[], drawn: [] as any[], played: [] as string[] }));
vi.mock("../audio", () => ({ play: (c: string) => { S.played.push(c); }, audioCtx: () => null, loopVoice: () => null, loadClips: async () => {} }));
vi.mock("../art/nebulaModels", async (real) => ({ ...(await real<object>()), HULL_ART: S.art }));
vi.mock("../art/nebulaHudArt", async (real) => ({ ...(await real<object>()), NEBULA_SHOP_KEYS: S.pics }));
vi.mock("./nebulaScene", () => ({ NebulaScene: { load: async () => ({ calls: { draw: 0, triangles: 0 }, size() {}, follow() {}, destroy() {},
  muzzle: (_i: number, _s: number, x: number, y: number, a: number, o: any) => Object.assign(o, { x: x + Math.cos(a) * 20, y: y + Math.sin(a) * 20, a }),
  draw: (f: any) => { S.drawn.push({ ships: f.ships.map((s: any) => ({ ...s })), shots: f.shots.filter((s: any) => !s.done).map((s: any) => s.w), bursts: f.bursts.filter((b: any) => b.on).map((b: any) => ({ ...b })), beams: f.beams.filter((b: any) => b.on).map((b: any) => ({ ...b })), booms: f.booms.filter((b: any) => b.on).map((b: any) => ({ ...b })), sparks: f.sparks.filter((b: any) => b.on).length, flashes: f.flashes.filter((b: any) => b.on).length }); } }) } }));
Object.defineProperty(MiniEl.prototype, "parentElement", { get(this: MiniEl) { return this.parent; }, configurable: true });
Object.defineProperty(MiniEl.prototype, "dataset", { get(this: any) { return (this.data ??= {}); }, configurable: true });

const F = full as any, IDS = Object.keys(F.classes), W = F.weapons, stat = { ...F, nteams: 2, perTeam: 6, killLimit: 100, minutes: 30 };
let dom: MiniDom, client: any, sent: any[], now: number, t: number, mine: string, better: number;
const row = (i: number, x: number, y: number, cls = "scout", o: any = {}) => [i, x, y, o.vx ?? 0, 0, null, 12, 1, 0, IDS.indexOf(cls), 0, 0, 0, o.up ?? 0, o.ch ?? 0];
const me = (o: any = {}) => ({ id: 0, st: "flying", x: 3000, y: 1000, vx: 0, vy: 0, th: 140, top: 205, hp: 100, max: 616, life: 1, gun: F.classes[mine].guns[better], seq: 0, at: 0, cd: 0, gold: 9000, sh: 0, shMax: 0, cls: mine, own: ["scout", mine], up: better ? [mine] : [], parts: [0, 0, 0], shop: false, ...o });
const board = Array.from({ length: 12 }, (_, i) => [i, `P${i}`, 0, 0, 0, 0]);
const view = (o: any = {}, m: any = {}) => { const q = me(m); return { t, sc: [0, 0], shots: [], st: { o: -1, a: [0, 0, 0, 0], b: 0, c: [-1, 0, 0] }, me: q, mates: [], bv: 1, board, ...o, ships: [row(0, q.x, q.y, mine, { up: better }), ...(o.ships ?? [])] }; };
const settle = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
/** One view of the server and the four frames until the next. */
const step = (o: any = {}, fx: any[] = [], m: any = {}) => { client.state(view(o, m), fx, undefined, now); for (let i = 0; i < 4; i++) { client.frame(now); now += 1000 / 60; } t += 4 / 60; };
const last = () => S.drawn[S.drawn.length - 1];
const mouse = (dx: number, dy: number) => dom.dispatch(dom.window, "pointermove", { clientX: size().w / 2 + dx * size().k, clientY: size().h / 2 + dy * size().k });
const size = () => { const v = (globalThis as any).window.__nebula.view; return { k: v.k, w: v.w * v.k, h: v.h * v.k }; };
const down = () => dom.dispatch(dom.canvas, "pointerdown", { button: 0, clientX: at.x, clientY: at.y }), up = () => dom.dispatch(dom.window, "pointerup", { button: 0 });
const at = { x: 0, y: 0 }, aimAt = (dx: number, dy: number) => { at.x = size().w / 2 + dx * size().k; at.y = size().h / 2 + dy * size().k; mouse(dx, dy); };
/** The server's row of your one shot, fired at `from` (its seconds), along x. */
const shell = (from: number, foes: any[] = []) => ({ ships: foes, shots: [[9, "siege", 0, 3000 + W.siege.speed * Math.max(0, t - from), 1000, 0, W.siege.speed, 0, sent.find((m) => m.fire)?.seq ?? 0]] });
async function begin(hull: string, big = 0, m: any = {}) {
  mine = hull; better = big; const make = (await import("./nebula")).default;
  client = make({ canvas: dom.canvas, g2: null, hud: dom.hud, send: (x: any) => sent.push(x), meId: "ann", role: "player", toast: () => {} } as any);
  client.state(view({}, m), [], stat, now); await settle(); step({}, [], m); step({}, [], m); S.drawn.length = 0; S.played.length = 0; sent.length = 0;
}
beforeEach(() => {
  dom = miniDom(); vi.stubGlobal("document", dom.document); vi.stubGlobal("window", dom.window); vi.useFakeTimers(); sent = []; now = 1000; t = 0; S.drawn.length = 0;
  S.art.clear(); for (const c of IDS) S.art.add(c); S.pics.length = 0; S.pics.push(...IDS, ...IDS.map((c) => F.classes[c].guns[1]), ...["engine", "shield", "repair"].flatMap((k) => [1, 2, 3].map((n) => k + n)));
  vi.stubGlobal("performance", { now: () => now });
  const keys = garageDef(stat).groups!.flatMap(groupFrames), frames = Object.fromEntries(keys.map((k, i) => [k, { x: (i % 6) * 160, y: Math.floor(i / 6) * 160, w: 160, h: 160 }]));
  vi.stubGlobal("fetch", async () => ({ ok: true, headers: { get: () => "application/json" }, json: async () => ({ image: "shop.webp", width: 960, height: 640, frames }) }));
});
afterEach(() => { client?.destroy(); client = null; vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("a hull whose art isn't finished", () => {
  it("is never drawn, nor its shots, blasts, beams or wreck", async () => {
    S.art.clear(); S.art.add("scout"); S.art.add("dreadnought"); await begin("dreadnought");
    const o = { ships: [row(6, 3100, 1000, "gunship"), row(7, 3000, 1100, "dreadnought"), row(8, 2900, 1000, "interceptor")], shots: [[5, "plasma", 1, 3080, 1000, Math.PI, 520], [6, "siege", 1, 3000, 1080, 0, 360]], beams: [[8, 2900, 1000, 2900, 1200, "laser", 1, 0]] };
    step(o, [{ k: "blast", x: 3050, y: 1200, w: "plasma", r: 50, tm: 1 }, { k: "boom", i: 6, x: 3100, y: 1000 }]);
    expect(last().ships.map((s: any) => s.on).slice(6, 9)).toEqual([false, true, false]); expect(last().shots).toEqual(["siege"]); expect(last().beams).toEqual([]); expect(last().bursts).toEqual([]); expect(last().booms).toEqual([]);
    step({ ships: [row(7, 3000, 1100, "dreadnought")] }, [{ k: "boom", i: 7, x: 3000, y: 1100 }]); expect(last().booms).toMatchObject([{ cls: "dreadnought" }]);
  });
});

describe("shells and blasts", () => {
  it("your shell bursts where you aim, before the server says so; its word only sets the place right", async () => {
    await begin("dreadnought"); aimAt(200, 0); const from = t + 0.05; down(); step(); up(); expect(last().shots).toEqual(["siege"]); expect(sent.find((m) => m.fire)).toMatchObject({ dist: 200 });
    let n = 0; while (!last().bursts.length && n++ < 20) step(shell(from)); const b = last().bursts[0];
    expect(b).toMatchObject({ w: "siege", team: 0, r: W.siege.blast }); expect(Math.abs(b.x - 3200)).toBeLessThan(3); expect(last().shots).toEqual([]);
    step({}, [{ k: "blast", x: 3204, y: 1001, w: "siege", r: 110, tm: 0 }]); expect(last().bursts).toHaveLength(1); expect(last().bursts[0]).toMatchObject({ x: 3204, y: 1001, t: b.t });
    step({}, [{ k: "blast", x: 3204, y: 1001, w: "siege", r: 110, tm: 0 }]); expect(last().bursts).toHaveLength(2); // the next one of this kind is another
  });
  it("somebody else's blast shows where the server says, at its true radius, and drops no spark", async () => {
    await begin("scout"); step({}, [{ k: "blast", x: 3100, y: 900, w: "shock", r: 125, tm: 1 }]); expect(last().bursts).toMatchObject([{ x: 3100, y: 900, r: 125, w: "shock", team: 1 }]); expect(last().sparks).toBe(0);
  });
  it("a shell that meets a big hull does so at that hull's own circle, and bursts there", async () => {
    await begin("dreadnought"); aimAt(400, 0); const from = t + 0.05, foes = [row(6, 3250, 1000, "dreadnought")]; down(); step({ ships: foes }); up();
    let n = 0; while (!last().bursts.length && n++ < 20) step(shell(from, foes)); expect(Math.abs(last().bursts[0].x - (3250 - 32 - W.siege.r))).toBeLessThan(2); expect(S.drawn.some((d) => d.ships[6].flash > 0)).toBe(true);
  });
  it("the aim's distance is sent when only that changes, for a shell alone", async () => {
    for (const [hull, more] of [["dreadnought", 1], ["scout", 0]] as const) { await begin(hull); aimAt(200, 0); now += 100; client.frame(now); sent.length = 0; now += 60; aimAt(300, 0); client.frame(now); expect(sent.length, hull).toBe(more); client.destroy(); }
  });
});

describe("charging", () => {
  it("holds, shows how full it is, and lets go of a shot that fits", async () => {
    await begin("gunship", 1); aimAt(300, 0); down(); for (let i = 0; i < 9; i++) step(); // 0.6 s of 1.2
    expect(last().shots).toEqual([]); const share = last().ships[0].charge; expect(share).toBeGreaterThan(0.4); expect(share).toBeLessThan(0.55);
    up(); step(); expect(last().shots).toEqual(["charged"]); const o = (globalThis as any).window.__nebula.frame.shots[0]; expect(o.r).toBeGreaterThan(W.plasma.r + 2); expect(o.r).toBeLessThan(W.charged.r - 2);
    step(); expect(last().ships[0].charge).toBe(0);
  });
  it("a railgun let go too early fires nothing; full, it goes through one ship into the next", async () => {
    await begin("fighter", 1); aimAt(300, 0); down(); for (let i = 0; i < 6; i++) step(); up(); for (let i = 0; i < 3; i++) step(); expect(S.drawn.every((d) => !d.shots.length)).toBe(true);
    const two = { ships: [row(6, 3200, 1000), row(7, 3400, 1000, "gunship")] }; down(); for (let i = 0; i < 17; i++) step(two); up(); S.drawn.length = 0; for (let i = 0; i < 5; i++) step(two);
    expect(S.drawn.some((d) => d.ships[6].flash > 0)).toBe(true); expect(S.drawn.some((d) => d.ships[7].flash > 0)).toBe(true);
  });
  it("others show it in the server's quarters, evenly", async () => {
    await begin("scout"); const foe = (ch: number) => ({ ships: [row(6, 3200, 1000, "gunship", { up: 1, ch })] }); for (let i = 0; i < 4; i++) step(foe(2)); expect(last().ships[6]).toMatchObject({ charge: 0.5, up: 1, cls: "gunship" });
    step(foe(4)); expect(last().ships[6].charge).toBeGreaterThan(0.5); expect(last().ships[6].charge).toBeLessThan(1);
  });
});

describe("beams", () => {
  it("yours burns while you hold, from the muzzle to its range or to what stands there", async () => {
    await begin("interceptor"); aimAt(300, 0); down(); step(); expect(last().beams).toHaveLength(1); let b = last().beams[0]; expect(b).toMatchObject({ i: 0, w: "laser", team: 0, stopped: false, hit: -1 }); expect(b.x).toBeCloseTo(3020, 3); expect(b.x2).toBeCloseTo(3000 + W.laser.range, 3);
    step({ ships: [row(6, 3150, 1000, "frigate")] }); b = last().beams[0]; expect(b).toMatchObject({ stopped: true, hit: 6 }); expect(b.x2).toBeCloseTo(3150 - 26 - W.laser.r, 3); expect(last().shots).toEqual([]); expect(last().flashes).toBe(0);
    up(); step(); expect(last().beams).toEqual([]);
  });
  it("another's follows its ship and turns evenly, its nose with it; one from off the view is as sent", async () => {
    await begin("scout"); const o = (a: number) => ({ ships: [row(6, 3200, 1100, "interceptor")], beams: [[6, 3200, 1100, 3200 + Math.cos(a) * 260, 1100 + Math.sin(a) * 260, "laser", 1, 0], [-1, 3400, 700, 3300, 750, "focus", 1, 1]] });
    step(o(0)); expect(last().beams[1]).toMatchObject({ i: -1, x: 3400, x2: 3300, stopped: true }); S.drawn.length = 0; step(o(0.5));
    const a = S.drawn.map((d) => Math.atan2(d.beams[0].y2 - d.beams[0].y, d.beams[0].x2 - d.beams[0].x)); expect(a[0]).toBeGreaterThan(0.05); expect(a[0]).toBeLessThan(0.4); expect(a[3]).toBeCloseTo(0.5, 1); expect(last().ships[6].a).toBeCloseTo(a[3], 5);
    step({ ships: [row(6, 3200, 1100, "interceptor")] }); expect(last().beams).toEqual([]);
  });
});

it("a click sets your warhead off where it is instead of firing the next", async () => {
  await begin("frigate", 1); aimAt(600, 0); down(); step(); up(); for (let i = 0; i < 4; i++) step(); expect(last().shots).toEqual(["remote"]); const x = (globalThis as any).window.__nebula.frame.shots[0].px;
  down(); up(); step(); expect(last().shots).toEqual([]); expect(last().bursts).toMatchObject([{ w: "remote", r: W.remote.blast }]); expect(Math.abs(last().bursts[0].x - x)).toBeLessThan(40);
});
it("the crosshair turns hot over all of a big hull", async () => {
  await begin("scout"); const big = { ships: [row(6, 3200, 1000, "dreadnought")] }, small = { ships: [row(6, 3200, 1000)] }; aimAt(200, 30); step(small); const idle = dom.canvas.style.cursor; step(big); expect(dom.canvas.style.cursor).not.toBe(idle); step(small); expect(dom.canvas.style.cursor).toBe(idle);
});

describe("the shop's row of ships", () => {
  const cells = () => dom.hud.all("shop-cell") as any[], click = (i: number) => dom.dispatch(cells()[i], "pointerdown", { button: 0 });
  const shop = async (m: any) => { await begin("scout", 0, m); await vi.advanceTimersByTimeAsync(10); await settle(); step({}, [], m); dom.dispatch(dom.canvas, "keydown", { code: "KeyB", key: "b" }); step({}, [], m); sent.length = 0; };
  it("a click buys a ship or swaps to one you own; the one you fly does nothing", async () => {
    const m = { st: "docked", x: 1500, y: 3000, shop: true, own: ["scout", "fighter"] }; await shop(m); expect((dom.hud.all("shop")[0] as any).hidden).toBe(false); expect(cells()).toHaveLength(10);
    [0, 2, 5].forEach(click); expect(sent.filter((x) => x.act)).toEqual([{ act: "swap", cls: "fighter" }, { act: "buy", item: "dreadnought" }]);
  });
  it("only finished ships are there, and the popover stays one: no tile lands in the bottom panel", async () => {
    S.art.clear(); S.art.add("scout"); S.art.add("dreadnought"); await shop({ st: "docked", x: 1500, y: 3000, shop: true }); expect(cells()).toHaveLength(6); expect(dom.hud.all("cmdbar")[0].all("shop")).toHaveLength(0);
  });
  it("without the pictures there is no row, and the shop is the one of today", async () => {
    S.pics.splice(S.pics.indexOf("scout"), 1); await shop({ st: "docked", x: 1500, y: 3000, shop: true }); expect(cells()).toHaveLength(4);
  });
});

it("the gun tile shows this gun, or nothing while it has no picture: never another's; the panel keeps its size", async () => {
  const tile = () => dom.hud.all("neb-gun")[0] as any;
  await begin("dreadnought"); expect(tile().children[0].dataset.gun).toBe("0|siege"); expect(tile().style.visibility).not.toBe("hidden"); client.destroy(); dom.hud.children.length = 0;
  await begin("frigate"); expect(tile().children[0].dataset.gun).toBe("0|missile"); expect(tile().style.visibility).not.toBe("hidden"); // every gun has its picture now
});
