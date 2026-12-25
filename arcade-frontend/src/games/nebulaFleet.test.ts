// Nexin Nebula's page with the hulls switched on: their guns, blasts and beams, and what stays hidden without finished art.
// The real page, HUD and shop; only the 3D scene and the shop's pictures are stood in for.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { miniDom, MiniEl, type MiniDom } from "./miniDom.fixture";
import full from "./nebulaFullRules.json";
import { garageDef } from "./nebulaGarage";
import { STORE_KEY } from "./nebulaOptions";
import { NEBULA_LOOPS } from "./nebulaSounds";
import { groupFrames } from "./shopLogic";

const S = vi.hoisted(() => ({ art: new Set<string>(), pics: [] as string[], drawn: [] as any[], played: [] as string[], cut: [] as string[], voices: [] as { clip: string; vol: number }[], sound: false }));
vi.mock("../audio", () => ({ play: (c: string) => { S.played.push(c); }, stopGroup: (g: string) => { S.cut.push(g); }, audioCtx: () => (S.sound ? {} : null), loadClips: async () => {},
  loopVoice: (clip: string) => { const v = { clip, vol: 0, set(x: number) { v.vol = x; }, stop() { v.vol = 0; } }; S.voices.push(v); return v; } }));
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
  dom = miniDom(); vi.stubGlobal("document", dom.document); vi.stubGlobal("window", dom.window); vi.useFakeTimers(); sent = []; now = 1000; t = 0; S.drawn.length = 0; S.cut.length = 0; S.voices.length = 0; S.sound = false;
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
  it("yours doesn't blink when the server's views come early or late", async () => {
    await begin("interceptor"); aimAt(300, 0); down(); step(); S.drawn.length = 0; let lit = 0;
    for (let i = 0; i < 40; i++) { client.state(view(), [], undefined, now); for (let k = 0; k < 3 + (i % 3); k++) { client.frame(now); now += 1000 / 60; } t += 4 / 60; } for (const d of S.drawn) if (d.beams.length) lit++; expect(lit).toBe(S.drawn.length);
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

describe("the Fighter's and the Missile frigate's shots", () => {
  const sparks = () => (globalThis as any).window.__nebula.frame.sparks.filter((q: any) => q.on), foe = { ships: [row(6, 3150, 1000, "dreadnought")] };
  it("a cannon shell knocks chips off, a rail shot leaves its hole in each ship it went through, and others leave the ordinary spark", async () => {
    for (const [hull, big, gun, ship] of [["fighter", 0, "cannon", -1], ["fighter", 1, "rail", 6], ["scout", 0, "light", -1], ["scout", 1, "needle", 6]] as const) {
      await begin(hull, big); aimAt(300, 0); down(); for (let i = 0; i < (gun === "rail" ? 17 : 1); i++) step(foe); up(); for (let i = 0; i < 6 && !sparks().length; i++) step(foe);
      const [q] = sparks(); expect(q, gun).toMatchObject({ w: gun, ship }); if (gun === "cannon") expect(Math.cos(q.a)).toBeCloseTo(-1, 5); client.destroy(); dom.hud.children.length = 0;
    }
  });
  it("a cannon hit seen only through the server's word points away from the ship; a small gun's leaves the ordinary spark", async () => {
    await begin("scout"); step(foe); step(foe, [{ k: "hit", x: 3118, y: 1000, w: "cannon" }]); expect(sparks()).toMatchObject([{ w: "cannon", ship: -1 }]); expect(Math.abs(sparks()[0].a)).toBeCloseTo(Math.PI, 2);
    for (let i = 0; i < 60; i++) step(foe, i % 2 ? [{ k: "hit", x: 3118, y: 1000 + (i % 7) * 40, w: "light" }] : []); expect(sparks().length).toBeGreaterThan(3); expect(sparks().filter((q: any) => q.w !== "")).toHaveLength(1); // (the stand-in scene never puts a spark out)
  });
  it("the gun tile shows the blast while your warhead can be set off, and the gun again after", async () => {
    const tile = () => (dom.hud.all("neb-gun")[0] as any).children[0].dataset.gun; await begin("frigate", 1); aimAt(600, 0); expect(tile()).toBe("0|remote");
    down(); step(); up(); for (let i = 0; i < 4; i++) step(); expect(tile()).toBe("0|burst"); down(); up(); step(); step(); expect(tile()).toBe("0|remote");
  });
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

const key = (code: string, type = "keydown") => dom.dispatch(dom.canvas, type, { code, key: code.replace("Key", "").toLowerCase() });
const steerBy = (mode: string) => { (dom.window as any).localStorage = { getItem: (k: string) => (k === STORE_KEY ? JSON.stringify({ steering: mode }) : null), setItem() {} }; };
describe("every hull in both steerings", () => {
  const AIM = 2.2, at200 = () => aimAt(200 * Math.cos(AIM), 200 * Math.sin(AIM)), hulls = IDS.flatMap((c) => [[c, 0], [c, 1]] as const);
  for (const mode of ["ship", "screen"]) it(`${mode}: W pushes it the way it should, at its own thrust, and its gun follows the mouse`, async () => {
    const to = mode === "ship" ? AIM : -Math.PI / 2;
    for (const [hull, big] of hulls) {
      const w = F.classes[hull].guns[big], what = `${hull} ${w}`; steerBy(mode); await begin(hull, big, { th: F.classes[hull].thrust, top: F.classes[hull].top }); at200(); client.frame(now);
      const seen = () => ({ x: last().ships[0].x, y: last().ships[0].y }), from = seen(), n = 8; key("KeyW"); down();
      expect(sent[sent.length - 1], what).toMatchObject({ fire: 1 }); const m = sent[sent.length - 1]; expect(m.mx, what).toBeCloseTo(Math.cos(to), 2); expect(m.my, what).toBeCloseTo(Math.sin(to), 2); expect(m.aim, what).toBeCloseTo(AIM, 3);
      for (let i = 0; i < n * 3; i++) { client.frame(now); now += 1000 / 60; } // this page alone, before the server says anything of it
      const p = seen(), far = Math.hypot(p.x - from.x, p.y - from.y), T = F.classes[hull].thrust; expect(Math.atan2(p.y - from.y, p.x - from.x), what).toBeCloseTo(to, 1); expect(far, what).toBeGreaterThan(T * 0.03); expect(far, what).toBeLessThan((T * 0.45 ** 2) / 2);
      if (F.weapons[w].kind === "beam") { const b = last().beams[0]; expect(Math.atan2(b.y2 - b.y, b.x2 - b.x), what).toBeCloseTo(AIM, 2); }
      up(); client.frame(now); if (F.weapons[w].kind !== "beam" && !F.weapons[w].full_only) { const o = (globalThis as any).window.__nebula.frame.shots.find((q: any) => q.mine); expect(o, what).toBeTruthy(); expect(o.a, what).toBeCloseTo(AIM, 2); }
      client.destroy(); dom.hud.children.length = 0;
    }
  });
});

describe("a bot flies your idle ship", () => {
  const ray = (a: number) => ({ beams: [[0, 3000, 1000, 3000 + Math.cos(a) * 260, 1000 + Math.sin(a) * 260, "laser", 0, 0]] });
  it("its beam is drawn from your ship, whose nose follows it; once you fly yourself only your own mouse draws one", async () => {
    await begin("interceptor", 0, { auto: 1 }); for (let i = 0; i < 12; i++) step(ray(1), [], { auto: 1 });
    const b = last().beams[0]; expect(last().beams).toHaveLength(1); expect(b).toMatchObject({ i: 0, w: "laser", team: 0 }); expect(Math.atan2(b.y2 - b.y, b.x2 - b.x)).toBeCloseTo(1, 1); expect(last().ships[0].a).toBeCloseTo(1, 1);
    step({}, [], { auto: 1 }); expect(last().beams).toEqual([]); // it stopped
    step(ray(1), [], { auto: 1 }); step(ray(1)); expect(last().beams).toEqual([]); // you are back: the server's word on your beam isn't drawn
    aimAt(300, 0); down(); step(ray(1)); expect(last().beams).toHaveLength(1); expect(last().beams[0].y2).toBeCloseTo(last().beams[0].y, 0);
  });
});

describe("the beams' and the charge's sounds", () => {
  const vol = (k: "laser" | "focus") => { const v = S.voices.filter((q) => q.clip === NEBULA_LOOPS[k].clip); return v.length ? v[v.length - 1].vol / NEBULA_LOOPS[k].vol : 0; };
  const run = (n: number, o: any = {}, m: any = {}) => { for (let i = 0; i < n; i++) step(typeof o === "function" ? o() : o, [], m); };
  const still = (ms: number, again: boolean) => { const v = view(); v.t = t - 4 / 60; for (const end = now + ms; now < end; now += 1000 / 60) { if (again) client.state(v, [], undefined, now); client.frame(now); } };
  const hidden = (on: boolean) => { (dom.document as any).hidden = on; dom.dispatch(dom.document as any, "visibilitychange"); };
  const charges = () => S.played.filter((c) => c === "neb_charge").length;
  it("your laser hums while it burns: not at the results, on a lost connection, in a hidden tab or once you are dead", async () => {
    S.sound = true; await begin("interceptor"); aimAt(300, 0); run(10); expect(vol("laser")).toBe(0); down(); run(10); expect(vol("laser")).toBe(1); expect(vol("focus")).toBe(0);
    for (const again of [true, false]) { still(1000, again); expect(vol("laser")).toBe(0); t += 1; run(10); expect(vol("laser")).toBe(1); }
    hidden(true); expect(vol("laser")).toBe(0); step(); expect(vol("laser")).toBe(0); hidden(false); run(10); expect(vol("laser")).toBe(1);
    run(10, () => ({ ships: [] }), { st: "dead", back: 5 }); expect(vol("laser")).toBe(0); client.destroy(); expect(S.voices.every((v) => !v.vol)).toBe(true);
    await begin("interceptor"); aimAt(300, 0); down(); run(10); up(); run(10); expect(vol("laser")).toBe(0);
  });
  it("the focusing beam swells with its heat, and another's is softer the further off it is", async () => {
    S.sound = true; await begin("interceptor", 1); aimAt(300, 0); down(); run(10); expect(vol("focus")).toBeCloseTo(0.5, 2);
    client.destroy(); await begin("scout"); const foe = (x: number, ch: number) => () => ({ ships: [row(6, x, 1000, "interceptor", { up: 1, ch })], beams: [[6, x, 1000, x + 200, 1000, "focus", 1, 0]] });
    run(20, foe(3050, 4)); const near = vol("focus"); expect(near).toBeGreaterThan(0.9); expect(near).toBeLessThan(1); run(20, foe(3500, 4)); expect(vol("focus")).toBeLessThan(near - 0.1); run(20, foe(3050, 0)); expect(vol("focus")).toBeLessThan(0.55); run(10); expect(vol("focus")).toBe(0);
  });
  it("the plasma gun's charge swells once, is cut when let go early, and runs out by itself when full", async () => {
    await begin("gunship", 1); aimAt(300, 0); down(); run(6); expect(charges()).toBe(1); expect(S.cut).toEqual([]); up(); step(); expect(S.cut).toEqual(["neb_charge"]); expect(S.played).toContain("neb_charged"); run(30);
    down(); run(40); expect(charges()).toBe(2); expect(S.cut).toHaveLength(1); up(); step(); expect(S.cut).toHaveLength(2); run(5); expect(charges()).toBe(2);
    client.destroy(); await begin("fighter", 1); aimAt(300, 0); down(); run(6); expect(charges()).toBe(0); expect(S.played.filter((c) => c === "neb_rail_charge")).toHaveLength(1); S.cut.length = 0; up(); step(); expect(S.cut).toEqual(["neb_charge"]); // the railgun has its own swell
  });
  it("the charge falls silent at the results, on a lost connection, in a hidden tab, when you die and when you leave", async () => {
    const ends: Record<string, () => void> = { results: () => still(700, true), lost: () => still(700, false), hidden: () => hidden(true), dead: () => step({ ships: [] }, [], { st: "dead", back: 5 }), left: () => client.destroy() };
    for (const [how, end] of Object.entries(ends)) {
      await begin("gunship", 1); aimAt(300, 0); down(); run(3); S.cut.length = 0; expect(charges(), how).toBe(1); end(); expect(S.cut, how).toEqual(["neb_charge"]); expect(charges(), how).toBe(1); hidden(false); up(); client.destroy(); dom.hud.children.length = 0;
    }
  });
  it("what you charged when the tab was hidden doesn't go off again on the way back", async () => {
    await begin("gunship", 1); aimAt(300, 0); down(); run(6); hidden(true); dom.dispatch(dom.window, "blur", {}); now += 3000; t += 3; hidden(false); S.drawn.length = 0; run(5); expect(S.drawn.every((d) => !d.shots.length)).toBe(true);
  });
});
