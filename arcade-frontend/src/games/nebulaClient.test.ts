// Nexin Nebula's page, with the real HUD and only the 3D scene stood in for.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { miniDom, MiniEl, type MiniDom } from "./miniDom.fixture";
// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readFileSync } from "node:fs";
import rules from "./nebulaRules.json";
import { diff } from "./nebulaWrap";

const S = vi.hoisted(() => ({ fail: 0, loads: 0, drawn: [] as any[], played: [] as string[] }));
vi.mock("../audio", () => ({ play: (c: string) => { S.played.push(c); }, audioCtx: () => null, loadClips: async () => {} }));
vi.mock("./nebulaScene", () => ({
  NebulaScene: { load: async () => {
    S.loads++; if (S.fail-- > 0) throw new Error("missing file");
    return { calls: { draw: 0, triangles: 0 }, size() {}, follow() {}, destroy() {}, muzzle: (_i: number, _s: number, x: number, y: number, a: number, o: any) => { o.x = x + Math.cos(a) * 20; o.y = y + Math.sin(a) * 20; o.a = a; return o; },
      draw: (f: any) => { S.drawn.push({ cx: f.cx, cy: f.cy, w: f.w, h: f.h, me: f.me, ships: f.ships.map((s: any) => ({ ...s })), shots: f.shots.length }); } };
  } },
}));

Object.defineProperty(MiniEl.prototype, "parentElement", { get(this: MiniEl) { return this.parent; }, configurable: true });
Object.defineProperty(MiniEl.prototype, "dataset", { get(this: any) { return (this.data ??= {}); }, configurable: true });

const stat = (n = 2) => ({ ...rules, nteams: n, perTeam: 12 / n, killLimit: 100, minutes: 30 }) as any;
let dom: MiniDom, client: any, sent: any[], now: number, t: number;
const row = (i: number, x: number, y: number, vx = 0, vy = 0, f = 0) => [i, x, y, vx, vy, null, 4, 1, f];
const me = (o: any = {}) => ({ id: 0, st: "flying", x: 3000, y: 1000, vx: 0, vy: 0, th: 400, top: 300, hp: 150, max: 150, life: 1, gun: "light", seq: 0, at: 0, cd: 0, ...o });
const board = Array.from({ length: 12 }, (_, i) => [i, i ? `B${i}` : "Ann", i ? 1 : 0, 0, 0]);
const view = (o: any = {}, m: any = {}) => ({ t, sc: [0, 0], ships: [row(0, m.x ?? 3000, m.y ?? 1000)], shots: [], st: { o: -1, a: [0, 0, 0, 0], b: 0, c: [-1, 0, 0] }, me: me(m), mates: [], bv: 1, ...o });
const settle = async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); };
const step = (v: any, fx: any[] = []) => { client.state(v, fx, undefined, now); for (let i = 0; i < 4; i++) { client.frame(now); now += 1000 / 60; } t += 4 / 60; };
const words = (e: any): string => [e.textContent, ...e.children.map(words)].filter(Boolean).join(" ");

async function start(role = "player") {
  const make = (await import("./nebula")).default;
  client = make({ canvas: dom.canvas, g2: null, hud: dom.hud, send: (m: any) => sent.push(m), meId: "ann", role, toast: () => {} } as any);
}
beforeEach(async () => {
  dom = miniDom(); vi.stubGlobal("document", dom.document); vi.stubGlobal("window", dom.window); vi.useFakeTimers();
  sent = []; now = 1000; t = 0; S.fail = 0; S.loads = 0; S.drawn.length = 0; S.played.length = 0; await start();
  vi.stubGlobal("performance", { now: () => now });
});
afterEach(() => { client.destroy(); vi.useRealTimers(); vi.unstubAllGlobals(); });
const begin = async (n = 2) => { client.state(view({ board }), [], stat(n), now); await settle(); };

describe("Nexin Nebula client", () => {
  it("a file that fails to load keeps the loading screen, and is asked for again", async () => {
    S.fail = 1; await begin(); expect(client.busy()).toBe(true); client.frame(now); expect(S.drawn).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(2100); await settle(); expect(S.loads).toBe(2); expect(client.busy()).toBe(false);
  });
  it("your ship is in the middle everywhere, also over the map's edges", async () => {
    await begin();
    for (const [x, y] of [[3000, 1000], [2, 3000], [5999, 5998], [0, 0]]) {
      step(view({ ships: [row(0, x, y)] }, { x, y, life: x + 2 })); const f = S.drawn[S.drawn.length - 1];
      expect(Math.hypot(diff(f.cx, x), diff(f.cy, y))).toBeLessThan(1); expect(f.ships[0].x).toBe(f.cx); expect(f.ships[0].y).toBe(f.cy);
    }
  });
  it("WASD moves and nothing else does; other keys send nothing", async () => {
    await begin(); step(view()); sent.length = 0;
    for (const code of ["KeyQ", "KeyE", "KeyB", "Space", "Digit1", "ArrowUp"]) { dom.dispatch(dom.canvas, "keydown", { code, key: code }); now += 60; }
    expect(sent.filter((m) => m.mx || m.my || m.fire)).toHaveLength(0);
    dom.dispatch(dom.canvas, "keydown", { code: "KeyD", key: "d" }); expect(sent[sent.length - 1]).toMatchObject({ mx: 1, my: 0, fire: 0 });
    const keys = new Set(sent.flatMap((m) => Object.keys(m))); expect([...keys].sort()).toEqual(["aim", "aspect", "dist", "fire", "mx", "my", "press", "seq"]);
  });
  it("aims at the mouse from the middle of the view, and a click fires at once on this screen", async () => {
    await begin(); step(view()); step(view());
    dom.dispatch(dom.window as any, "pointermove", { clientX: 640, clientY: 600 }); now += 60; dom.dispatch(dom.canvas, "pointerdown", { clientX: 640, clientY: 600 });
    expect(sent[sent.length - 1]).toMatchObject({ fire: 1, aim: 1.5708 }); client.frame(now += 16); client.frame(now += 16); expect(S.drawn[S.drawn.length - 1].shots).toBe(1);
  });
  it("every message lands in the HUD, none over the play view", async () => {
    await begin(); const kids = dom.stage.children.length;
    step(view({ st: { o: 1, a: [10, 10, 10, 10], b: 10, c: [-1, 0, 0] } }), [{ k: "take", x: 3000, y: 3000, o: 1 }, { k: "arm", x: 3100, y: 3100, n: 0, o: 1 }, { k: "kill", v: 3, by: 0, tm: 0, w: "light" }]);
    step(view({ ships: [], st: { o: 1, a: [0, 10, 10, 10], b: 10, c: [-1, 0, 0] } }, { st: "dead", back: 5, by: [7, "light"] }));
    const bar = dom.hud.all("cmdbar")[0], said = words(bar);
    for (const m of ["Orange took the station", "Orange lost a station arm", "Ann", "Back in 5 s", "B7's light guns got you", "Orange holds it"]) expect(said).toContain(m);
    expect(dom.stage.children).toHaveLength(kids);
    for (const e of dom.hud.children) if (e !== bar) expect(words(e)).not.toMatch(/Back in|took the|lost a/);
  });
  it("the HUD keeps its size and is left alone while nothing changes (F8)", async () => {
    await begin(); step(view()); step(view()); const { __nebula } = dom.window as any, before = __nebula.writes, bar = dom.hud.all("cmdbar")[0], css = bar.style.height;
    const t0 = t; for (let i = 0; i < 100; i++) { const v = view(); v.t = t0 + i / 1000; step(v); }
    expect(__nebula.writes - before).toBe(0); step(view({ ships: [] }, { st: "dead", back: 5, by: [7, "light"] })); expect(bar.style.height).toBe(css);
  });
  it("nothing of what comes later is named or drawn: no gold, shop, bounty or other ships", async () => {
    for (const n of [2, 3, 4]) { await begin(n); step(view({ sc: new Array(n).fill(0) }), [{ k: "kill", v: 0, by: 7, tm: 1, w: "light" }]); }
    step(view({ ships: [] }, { st: "dead", back: 5, by: [7, "light"] }));
    expect(words(dom.hud)).not.toMatch(/gold|shop|buy|bount|upgrade|garage/i);
    for (const f of ["nebula.ts", "nebulaHud.ts"]) expect(readFileSync(`src/games/${f}`, "utf8").replace(/\/\/.*|\/\*[\s\S]*?\*\//g, "")).not.toMatch(/gold|\bshop|bount/i);
  });
  it("a ship that leaves the view is gone, one that comes back is not slid across the map", async () => {
    await begin(); step(view({ ships: [row(0, 3000, 1000), row(7, 3200, 1000)] })); step(view({ ships: [row(0, 3000, 1000), row(7, 3200, 1000)] })); expect(S.drawn[S.drawn.length - 1].ships[7].on).toBe(true);
    step(view()); expect(S.drawn[S.drawn.length - 1].ships[7].on).toBe(false);
    S.drawn.length = 0; step(view({ ships: [row(0, 3000, 1000), row(7, 2700, 900)] })); for (const f of S.drawn) expect(Math.hypot(f.ships[7].x - 2700, f.ships[7].y - 900)).toBeLessThan(3);
  });
  it("a watcher sends nothing and sees the station in the middle", async () => {
    client.destroy(); await start("watcher"); client.state({ ...view({ board }), me: undefined }, [], stat(), now); await settle();
    client.frame(now); dom.dispatch(dom.canvas, "keydown", { code: "KeyD", key: "d" }); client.frame(now += 500); expect(sent).toHaveLength(0);
    const f = S.drawn[S.drawn.length - 1]; expect([f.cx, f.cy, f.me]).toEqual([rules.station.x, rules.station.y, -1]);
  });
});
