// Nexin Nebula's page, with the real HUD and only the 3D scene stood in for.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { miniDom, MiniEl, type MiniDom } from "./miniDom.fixture";
// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readFileSync } from "node:fs";
import rules from "./nebulaRules.json";
import { diff } from "./nebulaWrap";
import { STORE_KEY } from "./nebulaOptions";

const S = vi.hoisted(() => ({ fail: 0, loads: 0, drawn: [] as any[], docks: [] as any[], played: [] as string[], map: null as any, sound: false, voices: [] as { clip: string; vol: number }[] }));
vi.mock("./nebulaHud", async (real) => { const m = await real<typeof import("./nebulaHud")>(); return { ...m, NebulaHud: class extends m.NebulaHud { view(...a: Parameters<InstanceType<typeof m.NebulaHud>["view"]>) { S.map = { ...a[4], ships: a[4].ships.map((x: any) => ({ ...x })) }; return super.view(...a); } } }; });
vi.mock("../audio", () => ({ play: (c: string) => { S.played.push(c); }, audioCtx: () => (S.sound ? {} : null), loopVoice: (clip: string) => { const v = { clip, vol: 0, set(x: number) { v.vol = x; }, stop() { v.vol = 0; } }; S.voices.push(v); return v; }, loadClips: async () => {} }));
vi.mock("./nebulaScene", () => ({
  NebulaScene: { load: async (_c: any, _t: any, docks: any[]) => {
    S.loads++; S.docks = docks; if (S.fail-- > 0) throw new Error("missing file");
    return { calls: { draw: 0, triangles: 0 }, size() {}, follow() {}, destroy() {}, muzzle: (_i: number, _s: number, x: number, y: number, a: number, o: any) => { o.x = x + Math.cos(a) * 20; o.y = y + Math.sin(a) * 20; o.a = a; return o; },
      draw: (f: any) => { S.drawn.push({ cx: f.cx, cy: f.cy, w: f.w, h: f.h, me: f.me, ships: f.ships.map((s: any) => ({ ...s })), shots: f.shots.length }); } };
  } },
}));

Object.defineProperty(MiniEl.prototype, "parentElement", { get(this: MiniEl) { return this.parent; }, configurable: true });
Object.defineProperty(MiniEl.prototype, "dataset", { get(this: any) { return (this.data ??= {}); }, configurable: true });

const stat = (n = 2) => ({ ...rules, nteams: n, perTeam: 12 / n, killLimit: 100, minutes: 30 }) as any;
let dom: MiniDom, client: any, sent: any[], now: number, t: number;
const row = (i: number, x: number, y: number, vx = 0, vy = 0, f = 0) => [i, x, y, vx, vy, null, 6, 1, f];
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
  (dom.window as any).localStorage = { getItem: (k: string) => (k === STORE_KEY ? '{"steering":"screen"}' : null), setItem() {} }; // with the ship: nebulaOptions.test.ts
  sent = []; now = 1000; t = 0; S.fail = 0; S.loads = 0; S.drawn.length = 0; S.played.length = 0; S.sound = false; S.voices.length = 0; await start();
  vi.stubGlobal("performance", { now: () => now });
});
afterEach(() => { client.destroy(); vi.useRealTimers(); vi.unstubAllGlobals(); });
const begin = async (n = 2) => { client.state(view({ board }), [], stat(n), now); await settle(); };

describe("Nexin Nebula client", () => {
  it("a file that fails to load keeps the loading screen, and is asked for again", async () => {
    S.fail = 1; await begin(); expect(client.busy()).toBe(true); client.frame(now); expect(S.drawn).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(2100); await settle(); expect(S.loads).toBe(2); expect(client.busy()).toBe(false);
  });
  it("dropping in: the loading card stays until the files are in, and says so when they won't come", async () => {
    const said = vi.spyOn(console, "error").mockImplementation(() => {}); S.fail = 5;
    expect(client.loadNote()).toBe(""); await begin(); expect(client.loadNote()).toBe(""); expect(said).not.toHaveBeenCalled();
    for (const [wait, loads] of [[2000, 2], [4000, 3], [8000, 4], [15000, 5], [15000, 6]]) {
      expect(client.loadNote()).not.toBeNull(); await vi.advanceTimersByTimeAsync(wait - 1); expect(S.loads).toBe(loads - 1);
      await vi.advanceTimersByTimeAsync(1); await settle(); expect(S.loads).toBe(loads);
      if (loads < 6) expect(client.loadNote()).toMatch(/files aren't loading.*keeps trying/);
    }
    expect(client.loadNote()).not.toBeNull(); step(view()); expect(client.loadNote()).toBeNull(); expect(said).toHaveBeenCalledTimes(1); said.mockRestore();
  });
  it("the engine and the repair bot fall silent when the match stops moving or the page is hidden, and come back with it", async () => {
    S.sound = true; await begin(); const fly = () => step(view({ ships: [row(0, 3000, 1000, 0, 0, 4)] })), heard = () => S.voices.filter((v) => v.vol > 0.0005).map((v) => v.clip).sort(), both = ["neb_engine", "neb_weld"];
    dom.dispatch(dom.canvas, "keydown", { code: "KeyD", key: "d" }); const play = () => { for (let i = 0; i < 20; i++) fly(); }; play(); expect(heard()).toEqual(both);
    for (const stop of ["results", "lost connection"]) { // the results screen still gets the last view again and again; a lost connection gets nothing
      const last = view({ ships: [row(0, 3000, 1000, 0, 0, 4)] }), end = now; last.t = t - 4 / 60; while (now - end < 1000) { if (stop === "results") client.state(last, [], undefined, now); client.frame(now); now += 1000 / 60; }
      expect(heard(), stop).toEqual([]); play(); expect(heard(), stop).toEqual(both);
    }
    const page = dom.document as any; page.hidden = true; dom.dispatch(page, "visibilitychange"); expect(heard()).toEqual([]); // at once: a hidden page draws no frames
    fly(); expect(heard()).toEqual([]); page.hidden = false; dom.dispatch(page, "visibilitychange"); play(); expect(heard()).toEqual(both);
  });
  it("keys and clicks send nothing until you can see your ship", async () => {
    S.fail = 1; await begin();
    dom.dispatch(dom.canvas, "keydown", { code: "KeyD", key: "d" }); dom.dispatch(dom.canvas, "pointerdown", { clientX: 640, clientY: 600 }); client.frame(now += 500); expect(sent).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(2100); await settle(); step(view()); expect(sent[0]).toMatchObject({ mx: 1, fire: 0 });
  });
  it("the minimap shows an enemy only while it is on your screen, teammates always (V3)", async () => {
    await begin();
    const half = () => (dom.window as any).__nebula.view.h / 2, on = () => S.map.ships.map((m: any) => m.team).sort(); step(view());
    for (const [x, y] of [[3000, 1000], [0, 3], [5998, 5990]]) for (const s of [1, -1]) {
      const at = (off: number) => { const d = (half() + off) * s; return ((y + d) % 6000 + 6000) % 6000; }, m = { x, y, life: x + 2 };
      step(view({ ships: [row(0, x, y), row(7, x, at(60))] }, m)); expect(on()).toEqual([]);
      step(view({ ships: [row(0, x, y), row(7, x, at(-10))] }, m)); expect(on()).toEqual([1]);
      step(view({ ships: [row(0, x, y), row(1, x, at(60))], mates: [[2, 100, 4000]] }, m)); expect(on()).toEqual([0, 0]);
    }
  });
  it("with three teams the docks and the minimap show each team where this match put it", async () => {
    const st = stat(3), dealt = [st.dock.at[3][2], st.dock.at[3][0], st.dock.at[3][1]]; st.dock = { ...st.dock, at: { ...st.dock.at, 3: dealt } };
    client.state(view({ board }), [], st, now); await settle(); step(view());
    expect(S.map.docks).toEqual(dealt.map(([x, y]: number[], team: number) => ({ x, y, team })));
    S.docks.forEach((d, i) => { expect([d.x, d.y]).toEqual(dealt[i]); expect(d.a).toBeCloseTo(Math.atan2(diff(d.y, 3000), diff(d.x, 3000)), 6); }); // each open towards the station
  });
  it("a watcher's minimap shows the ships on the screen, whoever they are", async () => {
    client.destroy(); await start("watcher"); const C = rules.station.y, v = (ships: any[]) => ({ ...view({ ships }), me: undefined });
    client.state({ ...v([]), board }, [], stat(), now); await settle(); client.frame(now); const h = (dom.window as any).__nebula.view.h / 2;
    step(v([row(0, 3000, C + h + 60), row(7, 3000, C - h - 60), row(1, 3000, C + h - 10)])); expect(S.map.ships.map((m: any) => m.team)).toEqual([0]);
  });
  it("your gun is silent when the match stands still: the connection is gone, or it is over", async () => {
    await begin(); step(view()); step(view()); dom.dispatch(dom.window as any, "pointermove", { clientX: 640, clientY: 600 }); dom.dispatch(dom.canvas, "pointerdown", { clientX: 640, clientY: 600 });
    const shots = () => S.played.filter((c) => /shot|gun|light/i.test(c)).length, played = () => S.played.length;
    for (let i = 0; i < 20; i++) client.frame(now += 16); expect(shots()).toBeGreaterThan(0);
    for (let i = 0; i < 20; i++) client.frame(now += 16); const n = played();
    for (let i = 0; i < 120; i++) client.frame(now += 16); expect(played()).toBe(n);
    t += 2.2; for (let i = 0; i < 20; i++) step(view()); expect(played()).toBeGreaterThan(n);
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
    const keys = new Set(sent.flatMap((m) => Object.keys(m))); expect([...keys].sort()).toEqual(["aspect", "fire", "go", "life", "mx", "my", "press", "seq"]);
    dom.dispatch(dom.window as any, "pointermove", { clientX: 640, clientY: 600 }); now += 60; client.frame(now); expect(Object.keys(sent[sent.length - 1]).sort()).toEqual(["aim", "aspect", "dist", "fire", "go", "life", "mx", "my", "press", "seq"]);
  });
  it("until the mouse first moves the ship keeps the server's heading: docked, launched, after a respawn and on a page that came back", async () => {
    const last = () => sent[sent.length - 1], mine = () => { const f = S.drawn[S.drawn.length - 1]; return { a: f.ships[0].a, x: f.cx, y: f.cy }; }, key = (type: string) => dom.dispatch(dom.canvas, type, { code: "KeyW", key: "w" });
    await begin(); let life = 1;
    for (const aim of [Math.PI, -2.4, 1.2]) { // a dock on the right, one below, one above
      life++; const dock = { st: "docked", life, aim }; step(view({}, dock)); now += 500; step(view({}, dock)); expect(mine().a).toBe(aim); expect(last()).not.toHaveProperty("aim"); expect(last()).not.toHaveProperty("dist");
      key("keydown"); const n = last().seq, from = now; expect(last()).toMatchObject({ my: -1 }); expect(last()).not.toHaveProperty("aim");
      const at = mine(); for (let i = 0; i < 3; i++) step(view({}, { ...dock, seq: n - 1, at: Math.round(((now - from) / 1000) * 30) + 1 }));
      const to = Math.atan2(diff(at.y, mine().y), diff(at.x, mine().x)); expect(Math.abs(Math.atan2(Math.sin(to - aim), Math.cos(to - aim)))).toBeLessThan(0.15); // off the way it points
      key("keyup"); step(view({ ships: [] }, { st: "dead", back: 5, life, aim })); now += 60;
    }
    step(view({}, { life: 9, aim: 0.7 })); expect(mine().a).toBe(0.7); // in flight, on a page that came back
    dom.dispatch(dom.window as any, "pointermove", { clientX: 640, clientY: 600 }); now += 60; step(view({}, { life: 9, aim: 0.7 })); expect(last()).toMatchObject({ aim: 1.5708 }); expect(mine().a).toBeCloseTo(1.5708, 4);
  });
  it("a key you still hold when your new ship docks doesn't launch it: let go and press again", async () => {
    await begin(); step(view()); const last = () => sent[sent.length - 1], key = (type: string, code: string) => dom.dispatch(dom.canvas, type, { code, key: code }), dock = { st: "docked", life: 2 }; let from = 0; const at = () => Math.round(((now - from) / 1000) * 30) + 1;
    key("keydown", "KeyW"); from = now; expect(last()).toMatchObject({ my: -1, life: 1 }); const held = last().seq;
    step(view({ ships: [] }, { st: "dead", back: 5, seq: held, at: at() }));
    for (let i = 0; i < 40; i++) { step(view({}, { ...dock, seq: held, at: at(), wait: 1 })); key("keydown", "KeyW"); expect(S.played).not.toContain("neb_launch"); }
    expect(S.drawn[S.drawn.length - 1].cy).toBe(1000); expect(last()).toMatchObject({ mx: 0, my: 0, life: 2 }); // it says so to the server too
    key("keyup", "KeyW"); now += 60; key("keydown", "KeyW"); expect(last()).toMatchObject({ my: -1, life: 2 }); step(view({}, { ...dock, seq: held, at: at() })); step(view({}, { ...dock, seq: held, at: at() }));
    expect(S.drawn[S.drawn.length - 1].cy).not.toBe(1000); // away at once on this screen
  });
  it("a key still down when you come back to the window is no new press, docked or in flight", async () => {
    await begin(); step(view()); const last = () => sent[sent.length - 1], key = (type: string, code: string, o = {}) => dom.dispatch(dom.canvas, type, { code, key: code, ...o });
    for (const m of [{ st: "docked", life: 2 }, { st: "flying", life: 3 }]) {
      key("keydown", "KeyW"); step(view({}, m)); dom.dispatch(dom.window as any, "blur", {}); now += 500; step(view({}, m)); expect(last()).toMatchObject({ mx: 0, my: 0 });
      for (let i = 0; i < 20; i++) { key("keydown", "KeyW", { repeat: true }); now += 33; step(view({}, m)); expect(last()).toMatchObject({ mx: 0, my: 0 }); }
      key("keyup", "KeyW"); now += 60; key("keydown", "KeyW"); expect(last()).toMatchObject({ my: -1 }); key("keydown", "KeyW", { repeat: true }); expect(last()).toMatchObject({ my: -1 }); key("keyup", "KeyW"); now += 60;
    }
  });
  it("another key launches while the old one is still down, and in flight both count", async () => {
    await begin(); step(view()); const last = () => sent[sent.length - 1], key = (type: string, code: string) => dom.dispatch(dom.canvas, type, { code, key: code });
    key("keydown", "KeyW"); step(view({}, { st: "docked", life: 2 })); expect(last()).toMatchObject({ mx: 0, my: 0 }); now += 60;
    key("keydown", "KeyD"); expect(last()).toMatchObject({ mx: 1, my: 0 }); const n = last().seq, from = now; for (let i = 0; i < 4; i++) step(view({}, { st: "docked", life: 2, seq: n, at: Math.round(((now - from) / 1000) * 30) + 1 }));
    expect(last()).toMatchObject({ mx: 0.707, my: -0.707 });
  });
  it("a press the server takes for an old one counts as let go here too", async () => {
    await begin(); step(view({}, { st: "docked" })); const last = () => sent[sent.length - 1]; now += 60;
    dom.dispatch(dom.canvas, "keydown", { code: "KeyW", key: "w" }); expect(last()).toMatchObject({ my: -1 });
    step(view({}, { st: "docked", seq: last().seq - 1, wait: 1 })); expect(last()).toMatchObject({ my: -1 }); // it hasn't seen the press yet
    step(view({}, { st: "docked", seq: last().seq, wait: 1 })); expect(last()).toMatchObject({ mx: 0, my: 0 });
  });
  it("while the docks are shut the HUD says so, nothing launches, and a key you hold launches you when they open", async () => {
    await begin(); const wait = { st: "docked", wait: 1 }, says = () => words((dom.hud as any)), my = () => S.drawn[S.drawn.length - 1];
    const pane = words(dom.canvas as any); step(view({ docks: [60, 2, 0] }, wait)); step(view({ docks: [60, 2, 0] }, wait)); expect(says()).toMatch(/Docks open in 60 s\. Ready\?/);
    dom.dispatch(dom.canvas, "keydown", { code: "KeyD", key: "d" }); const n = sent[sent.length - 1].seq; expect(sent[sent.length - 1]).toMatchObject({ mx: 1 });
    for (let i = 1; i < 60; i++) { step(view({ docks: [15, 1, 1], held: t }, { ...wait, seq: Math.max(n, sent[sent.length - 1].seq - 1), at: i })); expect(my().cx).toBeCloseTo(3000); }
    expect(says()).toMatch(/You're ready, waiting for 1 more\. Docks open in 15 s/); expect(sent[sent.length - 1]).toMatchObject({ mx: 1 }); expect(S.played).not.toContain("neb_launch"); expect(words(dom.canvas as any)).toBe(pane);
    const held = t; expect(says()).toMatch(/30:00/); // the match's clock hasn't started
    for (let i = 0; i < 10; i++) step(view({ held }, { st: "flying", x: 3000 + i * 20, vx: 300, seq: sent[sent.length - 1].seq, at: 60 + i * 2 })); expect(my().cx).toBeGreaterThan(3100); expect(says()).not.toMatch(/Docks/); expect(says()).toMatch(/29:59|30:00/);
  });
  it("alone your press launches you at once, and one the server doesn't count is let go", async () => {
    await begin(); const alone = { docks: [60, 1, 0] }; step(view(alone, { st: "docked" })); step(view(alone, { st: "docked" }));
    dom.dispatch(dom.canvas, "keydown", { code: "KeyD", key: "d" }); const seq = sent[sent.length - 1].seq; step(view(alone, { st: "docked", seq: seq - 1 })); step(view(alone, { st: "docked", seq: seq - 1 })); expect((dom.window as any).__nebula).toBeTruthy(); expect(S.drawn[S.drawn.length - 1].cx).toBeGreaterThan(3000);
    step(view(alone, { st: "docked", wait: 1, seq })); expect(sent[sent.length - 1]).toMatchObject({ mx: 0 });
  });
  it("a press counts whenever it came: before the first view, while the files load, held or let go again", async () => {
    const key = (type: string, o = {}) => dom.dispatch(dom.canvas, type, { code: "KeyW", key: "w", ...o }), last = () => sent[sent.length - 1];
    for (const [when, tap] of [["view", false], ["view", true], ["files", false], ["files", true]] as const) {
      client.destroy(); dom.hud.children.length = 0; sent.length = 0; await start(); const press = () => { key("keydown"); if (tap) key("keyup"); }, first = view({ board, docks: [60, 1, 0] }, { st: "docked", life: 2, seq: -1 });
      if (when === "view") press();
      client.state(first, [], stat(), now); if (when === "files") press(); await settle(); client.frame(now += 16);
      expect(last(), `${when} ${tap}`).toMatchObject({ my: tap ? 0 : -1, go: 1, life: 2 });
      for (let i = 0; i < 30; i++) step(view({ docks: [60, 1, 0] }, { st: "docked", life: 2, seq: -1 })); // the server hasn't had it yet
      expect(last(), `${when} ${tap}, later`).toMatchObject({ my: tap ? 0 : -1, go: 1 }); if (!tap) key("keyup");
    }
  });
  it("presses count for one ship: the next one starts at none, and a key held on doesn't add any", async () => {
    await begin(); step(view()); const last = () => sent[sent.length - 1], key = (type: string, o = {}) => dom.dispatch(dom.canvas, type, { code: "KeyW", key: "w", ...o });
    key("keydown"); key("keydown", { repeat: true }); key("keyup"); now += 60; key("keydown"); expect(last()).toMatchObject({ go: 2, life: 1 });
    step(view({ ships: [] }, { st: "dead", back: 5 })); step(view({}, { st: "docked", life: 2 })); expect(last()).toMatchObject({ go: 0, my: 0, life: 2 });
    for (let i = 0; i < 20; i++) { key("keydown", { repeat: true }); step(view({}, { st: "docked", life: 2 })); } expect(last()).toMatchObject({ go: 0, my: 0 });
    key("keyup"); now += 60; key("keydown"); expect(last()).toMatchObject({ go: 1, my: -1, life: 2 });
  });
  it("a key down since before the page (a rematch) counts while the docks are shut, not in a running match", async () => {
    const hold = () => dom.dispatch(dom.canvas, "keydown", { code: "KeyW", key: "w", repeat: true }), last = () => sent[sent.length - 1];
    await begin(); step(view({}, { st: "docked" })); hold(); step(view({}, { st: "docked" })); expect(last()).toMatchObject({ my: 0, go: 0 });
    step(view({ docks: [60, 1, 0] }, { st: "docked" })); hold(); expect(last()).toMatchObject({ my: -1, go: 1 });
  });
  it("two quick deaths put when to go home in the message box, and a minute's flight takes it away", async () => {
    await begin(); const says = () => words(dom.hud as any), die = (life: number) => { step(view({}, { life })); step(view({ ships: [] }, { st: "dead", back: 5, life })); };
    die(2); expect(says()).not.toMatch(/Break off/); now += 10000; die(3); expect(says()).toMatch(/Back in 5 s\. Low hull\? Break off and dock to repair\./);
    step(view({}, { life: 4 })); step(view({}, { life: 4 })); expect(says()).toMatch(/Break off/); now += 61000; t += 61; step(view({}, { life: 4 })); step(view({}, { life: 4 })); expect(says()).not.toMatch(/Break off/);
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
  it("the death tip says you left the station only when you flew off it while it was yours", async () => {
    await begin(); const C = rules.station, bar = dom.hud.all("cmdbar")[0], TIP = /Stay on your station/, ours = { o: 0, a: [10, 10, 10, 10], b: 10, c: [-1, 0, 0] }, open = { o: -1, a: [0, 0, 0, 0], b: 0, c: [-1, 0, 0] };
    const on = { x: C.x + 40, y: C.y }, off = { x: C.x + C.deck + 60, y: C.y }, dead = { ...on, st: "dead", back: 5, by: [7, "light"] };
    step(view({ st: ours }, on)); step(view({ st: open }, on)); now += 2800; step(view({ st: open }, on)); step(view({ st: open, ships: [] }, dead)); expect(words(bar)).toMatch(/Back in 5 s/); expect(words(bar)).not.toMatch(TIP);
    now += 31000; step(view({ st: ours }, { ...on, life: 2 })); step(view({ st: ours }, { ...off, life: 2 })); now += 1000; step(view({ st: ours, ships: [] }, { ...dead, ...off, life: 2 })); expect(words(bar)).toMatch(TIP);
  });
  it("the HUD keeps its size and is left alone while nothing changes (F8)", async () => {
    await begin(); step(view()); step(view()); const { __nebula } = dom.window as any, before = __nebula.writes, bar = dom.hud.all("cmdbar")[0], css = bar.style.height;
    const t0 = t; for (let i = 0; i < 100; i++) { const v = view(); v.t = t0 + i / 1000; step(v); }
    expect(__nebula.writes - before).toBe(0); step(view({ ships: [] }, { st: "dead", back: 5, by: [7, "light"] })); expect(bar.style.height).toBe(css);
  });
  it("a match without the garage names nothing of it: no gold, shop, bounty or other ships", async () => {
    for (const n of [2, 3, 4]) { await begin(n); step(view({ sc: new Array(n).fill(0) }), [{ k: "kill", v: 0, by: 7, tm: 1, w: "light" }]); }
    step(view({ ships: [] }, { st: "dead", back: 5, by: [7, "light"] }));
    expect(words(dom.hud)).not.toMatch(/gold|shop|buy|bount|upgrade|garage/i);
    dom.dispatch(dom.canvas, "keydown", { code: "KeyB", key: "b" }); expect(dom.hud.all("shop")).toHaveLength(0);
    expect(dom.hud.all("neb-meter")).toHaveLength(0); expect(dom.hud.all("neb-rack")[0].style.display).toBe("none");
  });
  it("with the garage: gold, hull and shield, the parts you carry; the panel keeps its size and is left alone while nothing changes", async () => {
    const has = (o: any = {}) => ({ gold: 150, sh: 0, shMax: 0, parts: [0, 0, 0], ...o });
    await begin(); step(view()); const { __nebula } = dom.window as any, bar = dom.hud.all("cmdbar")[0], css = bar.style.height;
    step(view({}, has())); expect(words(dom.hud)).toMatch(/150/); expect(dom.hud.all("neb-meter")).toHaveLength(2); expect(words(dom.hud.all("shield")[0])).toMatch(/none/);
    expect(dom.hud.all("neb-part").map((e) => e.title)).toEqual(["Engine: none yet", "Shield: none yet", "Repair bot: none yet"]);
    step(view({}, has({ gold: 40, hp: 90, sh: 31, shMax: 45, gun: "needle", parts: [2, 1, 0] }))); expect(words(dom.hud.all("shield")[0])).toMatch(/31 \/ 45/); expect(words(dom.hud.all("neb-meter")[0])).toMatch(/90 \/ 150/);
    expect(dom.hud.all("neb-part").map((e) => e.title)).toEqual(["Engine: step 2 of 3", "Shield: step 1 of 3", "Repair bot: none yet"]);
    await settle(); step(view({}, has({ gold: 40, hp: 90, sh: 31, shMax: 45, gun: "needle", parts: [2, 1, 0] }))); const before = __nebula.writes;
    step(view({}, has({ gold: 40, hp: 90, sh: 31, shMax: 45, gun: "needle", parts: [2, 1, 0] }))); expect(__nebula.writes).toBe(before); expect(bar.style.height).toBe(css);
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
