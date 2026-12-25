// Nexin Nebula's options: both steerings, what the browser remembers and the popover, with the real page and HUD; only the 3D
// scene and the shop's picture sheet are stood in for. (nebulaClient.test.ts holds the page to the screen's axes.)
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { miniDom, MiniEl, type MiniDom } from "./miniDom.fixture";
import rules from "./nebulaGarageRules.json";
import { infoFor } from "../info";
import { thrustOf } from "./nebulaLogic";
import { loadSettings, OPTIONS, STORE_KEY, thrustFor, type Steering } from "./nebulaOptions";
import { fly, TICK } from "./nebulaPredict";
import { groupFrames, SHOPS } from "./shopLogic";

const S = vi.hoisted(() => ({ drawn: [] as any[], played: [] as string[] }));
vi.mock("../audio", () => ({ play: (c: string) => { S.played.push(c); }, audioCtx: () => null, loopVoice: () => null, loadClips: async () => {} }));
vi.mock("./shopLogic", async (real) => { const m = await real<typeof import("./shopLogic")>(); return { ...m, hasAtlas: () => true }; });
vi.mock("./nebulaScene", () => ({ NebulaScene: { load: async () => ({ calls: { draw: 0, triangles: 0 }, size() {}, follow() {}, destroy() {}, muzzle: (_i: number, _s: number, x: number, y: number, a: number, o: any) => Object.assign(o, { x, y, a }),
  draw: (f: any) => { S.drawn.push({ cx: f.cx, cy: f.cy, shots: f.shots.length, ...f.ships[0] }); } }) } }));
Object.defineProperty(MiniEl.prototype, "parentElement", { get(this: MiniEl) { return this.parent; }, configurable: true });
Object.defineProperty(MiniEl.prototype, "dataset", { get(this: any) { return (this.data ??= {}); }, configurable: true });

const atlas = { image: "shop.webp", width: 960, height: 640, frames: Object.fromEntries(SHOPS["nexin-nebula"].groups!.flatMap(groupFrames).map((k, i) => [k, { x: (i % 6) * 160, y: Math.floor(i / 6) * 160, w: 160, h: 160 }])) };
const stat = () => ({ ...rules, nteams: 2, perTeam: 6, killLimit: 100, minutes: 30 }) as any;
let dom: MiniDom, client: any, sent: any[], now: number, t: number, kept: Map<string, string>;
const me = (o: any = {}) => ({ id: 0, st: "flying", x: 3000, y: 1000, vx: 0, vy: 0, th: 400, top: 300, hp: 150, max: 150, life: 1, gun: "light", seq: 0, at: 0, cd: 0, aim: 0, gold: 260, sh: 0, shMax: 0, cls: "scout", own: ["scout"], up: [], parts: [0, 0, 0], shop: false, ...o });
const board = Array.from({ length: 12 }, (_, i) => [i, i ? `B${i}` : "Ann", i ? 1 : 0, 0, 0, 50]);
const view = (m: any = {}, o: any = {}) => ({ t, sc: [0, 0], ships: m.st === "dead" ? [] : [[0, m.x ?? 3000, m.y ?? 1000, 0, 0, null, 6, 1, 0, 0, 0, 0, 0, 0, 0]], shots: [], st: { o: -1, a: [0, 0, 0, 0], b: 0, c: [-1, 0, 0] }, me: me(m), mates: [], bv: 1, board, ...o });
const settle = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
const step = (v: any) => { client.state(v, [], undefined, now); for (let i = 0; i < 4; i++) { client.frame(now); now += 1000 / 60; } t += 4 / 60; };
const press = (code: string, o: any = {}) => dom.dispatch(dom.canvas, "keydown", { code, key: code.replace("Key", "").toLowerCase(), ...o }), lift = (code: string) => { dom.dispatch(dom.canvas, "keyup", { code }); now += 60; };
/** The mouse at `a` radians from your ship (the middle of the 1280 x 720 stage's canvas). */
const mouse = (a: number, type = "pointermove", on: any = null) => dom.dispatch(on ?? (dom.window as any), type, { clientX: dom.canvas.clientWidth / 2 + 200 * Math.cos(a), clientY: dom.canvas.clientHeight / 2 + 200 * Math.sin(a) });
const last = () => sent[sent.length - 1], drawn = () => S.drawn[S.drawn.length - 1];
const pop = () => dom.hud.all("neb-options")[0] as any, open = () => !!pop(), button = () => dom.hud.all("neb-options-btn")[0] as any, radio = (id: Steering) => dom.hud.all("neb-choice")[id === "ship" ? 0 : 1] as any;
const shop = () => dom.hud.all("neb-shop").some((e) => !e.hidden), chosen = () => dom.hud.all("neb-choice").map((e) => e.attrs["aria-checked"]);
const words = (e: any): string => [e.textContent, ...e.children.map(words)].filter(Boolean).join(" ");

async function begin(m: any = {}, role = "player") {
  const make = (await import("./nebula")).default;
  client = make({ canvas: dom.canvas, g2: null, hud: dom.hud, send: (x: any) => sent.push(x), meId: "ann", role, toast: () => {} } as any);
  client.state(view(m), [], stat(), now); await settle(); step(view(m)); step(view(m)); now += 60;
}
beforeEach(() => {
  dom = miniDom(); kept = new Map(); vi.stubGlobal("document", dom.document); vi.stubGlobal("window", dom.window); vi.useFakeTimers();
  (dom.window as any).localStorage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); } };
  sent = []; now = 1000; t = 0; S.drawn.length = 0; S.played.length = 0; vi.stubGlobal("performance", { now: () => now });
  vi.stubGlobal("fetch", async () => ({ ok: true, headers: { get: () => "application/json" }, json: async () => atlas }));
});
afterEach(() => { client?.destroy(); client = null; vi.useRealTimers(); vi.unstubAllGlobals(); });

// the eight ways to hold WASD: the angle to the ship's nose, clockwise on the screen (y runs down), and the screen's own angle
const EIGHT: [string, number, number][] = [["W", 0, -90], ["WD", 45, -45], ["D", 90, 0], ["SD", 135, 45], ["S", 180, 90], ["SA", 225, 135], ["A", 270, 180], ["WA", 315, 225]];
const HEADINGS = [0, 0.7, Math.PI / 2, 2.4, Math.PI, -2.1, -Math.PI / 2, -0.3], rad = (d: number) => (d * Math.PI) / 180;
const held = (k: string) => new Set([...k].map((c) => `Key${c}`)), push = (mode: Steering, k: string, aim: number) => thrustFor(mode, thrustOf(held(k), { x: 0, y: 0 }), aim, { x: 9, y: 9 });

describe("Nexin Nebula's two steerings", () => {
  it("with the ship: all eight ways turn with the nose, at full thrust, at every heading", () => {
    for (const aim of HEADINGS) for (const [k, off] of EIGHT) {
      const p = push("ship", k, aim); expect(p.x, `${k} at ${aim}`).toBeCloseTo(Math.cos(aim + rad(off)), 2); expect(p.y, `${k} at ${aim}`).toBeCloseTo(Math.sin(aim + rad(off)), 2); expect(Math.hypot(p.x, p.y)).toBeCloseTo(1, 2);
    }
    expect(push("ship", "W", -Math.PI / 2)).toEqual({ x: 0, y: -1 }); expect(push("ship", "D", -Math.PI / 2)).toEqual({ x: 1, y: 0 }); // nose up: both steerings are the same
  });
  it("with the screen: exactly what the keys said before, whatever the heading", () => {
    for (const aim of HEADINGS) for (const [k, , to] of EIGHT) {
      const p = push("screen", k, aim); expect(p).toEqual(thrustOf(held(k), { x: 0, y: 0 })); expect(p.x).toBeCloseTo(Math.cos(rad(to)), 2); expect(p.y).toBeCloseTo(Math.sin(rad(to)), 2);
    }
  });
  it("no keys, or keys against each other: no thrust", () => {
    for (const mode of ["ship", "screen"] as const) for (const k of ["", "WS", "AD", "WASD"]) for (const aim of HEADINGS) expect(push(mode, k, aim)).toEqual({ x: 0, y: 0 });
  });
});

describe("steering with the ship, on the page", () => {
  it("is how everybody starts: the keys send thrust along the aim that goes with it", async () => {
    await begin(); mouse(2.2);
    for (const [k, off] of EIGHT) { for (const c of k) press(`Key${c}`); const m = last(); expect(m.aim).toBeCloseTo(2.2, 3); expect(m.mx, k).toBeCloseTo(Math.cos(2.2 + rad(off)), 2); expect(m.my, k).toBeCloseTo(Math.sin(2.2 + rad(off)), 2); for (const c of k) lift(`Key${c}`); expect(last()).toMatchObject({ mx: 0, my: 0 }); }
  });
  it("follows the mouse while a key is held: every message's thrust fits its own aim, in no more messages than aiming takes", async () => {
    const run = async (mode: Steering, key: string | null) => {
      kept.set(STORE_KEY, JSON.stringify({ steering: mode })); sent = []; now = 1000; t = 0; await begin(); mouse(0); if (key) press(key); now += 60; client.frame(now); sent = [];
      const from = now, times: number[] = []; while (now - from < 4000) { mouse((now - from) / 500); const n = sent.length; client.frame(now); if (sent.length > n) times.push(now); now += 1000 / 60; }
      const all = sent; client.destroy(); return { all, most: Math.max(...times.map((x) => times.filter((y) => y >= x && y < x + 1000).length)) };
    };
    const ship = await run("ship", "KeyW"), screen = await run("screen", "KeyW"), still = await run("ship", null);
    expect(ship.all.length).toBeGreaterThan(50); for (const m of ship.all) { expect(m.mx).toBeCloseTo(Math.cos(m.aim), 2); expect(m.my).toBeCloseTo(Math.sin(m.aim), 2); }
    for (const m of screen.all) expect(m).toMatchObject({ mx: 0, my: -1 });
    expect(ship.all.length).toBe(screen.all.length); expect(ship.all.length).toBe(still.all.length); expect(ship.most).toBeLessThanOrEqual(20); // (that the ship is drawn without a jump: nebulaPredict.test.ts)
  });
  it("your own flames turn with the nose in every frame, not only when a message goes out", async () => {
    await begin(); mouse(0); press("KeyW"); step(view()); const n = sent.length;
    for (let i = 1; i <= 3; i++) { mouse(i * 0.2); client.frame(now += 5); expect(drawn().a).toBeCloseTo(i * 0.2, 4); expect(drawn().px).toBeCloseTo(Math.cos(i * 0.2), 2); expect(drawn().py).toBeCloseTo(Math.sin(i * 0.2), 2); }
    expect(sent.length - n).toBeLessThanOrEqual(1);
  });
  it("before the mouse has moved, forward is the heading the server gave: first launch, after a respawn, a late join, a reload", async () => {
    const along = (a: number) => { expect(last()).not.toHaveProperty("aim"); expect(last().mx).toBeCloseTo(Math.cos(a), 2); expect(last().my).toBeCloseTo(Math.sin(a), 2); };
    await begin({ st: "docked", aim: 2.5 }); press("KeyW"); along(2.5); lift("KeyW");
    step(view({ st: "dead", back: 5, aim: 2.5 })); for (const [life, aim] of [[2, -1.1], [3, Math.PI]]) { step(view({ st: "docked", life, aim })); now += 60; press("KeyW"); along(aim); lift("KeyW"); press("KeyS"); along(aim + Math.PI); lift("KeyS"); }
    client.destroy(); await begin({ life: 7, aim: 0.9, auto: 1, seq: 40 }); press("KeyW"); along(0.9); expect(last().seq).toBeGreaterThan(40); lift("KeyW"); // into a ship a bot flew for you
    press("KeyD"); along(0.9 + Math.PI / 2); mouse(-0.4); now += 60; client.frame(now); expect(last().aim).toBeCloseTo(-0.4, 3); expect(last().mx).toBeCloseTo(Math.cos(-0.4 + Math.PI / 2), 2);
  });
  it("a key held through death stays at rest while the mouse moves, until it is pressed again", async () => {
    await begin(); mouse(1); press("KeyW"); const seq = last().seq; step(view({ st: "dead", back: 5, seq }));
    for (let i = 0; i < 40; i++) { mouse(1 + i / 10); step(view({ st: "docked", life: 2, seq, at: i, wait: 1 })); press("KeyW", { repeat: true }); expect(last()).toMatchObject({ mx: 0, my: 0, life: 2 }); }
    expect(S.played).not.toContain("neb_launch"); expect([drawn().cx, drawn().cy]).toEqual([3000, 1000]);
    lift("KeyW"); mouse(0.5); press("KeyW"); expect(last().mx).toBeCloseTo(Math.cos(0.5), 2); expect(last().my).toBeCloseTo(Math.sin(0.5), 2);
  });
  it("losing the window stops the thrust, and the key's repeats on the way back are no new press", async () => {
    await begin(); mouse(1); press("KeyW"); expect(last().mx).not.toBe(0); dom.dispatch(dom.window as any, "blur", {}); expect(last()).toMatchObject({ mx: 0, my: 0 });
    for (let i = 0; i < 20; i++) { press("KeyW", { repeat: true }); mouse(1 + i / 5); step(view()); expect(last()).toMatchObject({ mx: 0, my: 0 }); }
    lift("KeyW"); press("KeyW"); expect(Math.hypot(last().mx, last().my)).toBeCloseTo(1, 2);
  });
});

describe("Nexin Nebula's options", () => {
  it("changing the steering counts at once; a key held meanwhile rests until it is pressed again, in flight and docked", async () => {
    for (const m of [{}, { st: "docked", life: 2 }]) {
      await begin(m); mouse(0); press("KeyW"); expect(last()).toMatchObject({ mx: 1, my: 0 }); now += 60; press("KeyO"); dom.dispatch(radio("screen"), "click", { detail: 1 });
      expect(last()).toMatchObject({ mx: 0, my: 0 }); for (let i = 0; i < 20; i++) { press("KeyW", { repeat: true }); mouse(i / 5); step(view({ ...m, seq: last().seq })); expect(last()).toMatchObject({ mx: 0, my: 0 }); }
      lift("KeyW"); mouse(0); press("KeyW"); expect(last()).toMatchObject({ mx: 0, my: -1 }); expect(last().aim).toBeCloseTo(0, 3); lift("KeyW");
      dom.dispatch(radio("ship"), "click", { detail: 1 }); press("KeyW"); expect(last()).toMatchObject({ mx: 1, my: 0 }); const n = sent.length; dom.dispatch(radio("ship"), "click", { detail: 1 }); expect(sent).toHaveLength(n); client.destroy(); // the one you have: nothing happens
    }
  });
  it("remembers the choice in this browser", async () => {
    await begin(); press("KeyO"); expect(chosen()).toEqual(["true", "false"]); expect(kept.size).toBe(0); dom.dispatch(radio("screen"), "click", { detail: 1 }); expect(chosen()).toEqual(["false", "true"]); expect(kept.get(STORE_KEY)).toBe('{"steering":"screen"}');
    client.destroy(); await begin(); mouse(0); press("KeyW"); expect(last()).toMatchObject({ mx: 0, my: -1 }); press("KeyO"); expect(chosen()).toEqual(["false", "true"]);
  });
  it("a store that is blocked, full, broken or from another time does no harm", async () => {
    for (const raw of ["", "{", "null", "7", '"screen"', "[]", "{}", '{"steering":"sideways"}', '{"steering":null}', '{"steering":{"id":"screen"}}', '{"__proto__":{"steering":"screen"},"steering":1}']) { kept.set(STORE_KEY, raw); expect(loadSettings(), raw).toEqual({ steering: "ship" }); }
    kept.set(STORE_KEY, '{"steering":"screen","later":3}'); expect(loadSettings()).toEqual({ steering: "screen" });
    const win = dom.window as any, no = () => { throw new Error("blocked"); };
    for (const block of [() => { win.localStorage = { getItem: (k: string) => (k === STORE_KEY ? no() : null), setItem: no }; }, () => { delete win.localStorage; }, () => { Object.defineProperty(win, "localStorage", { get: no, configurable: true }); }]) {
      block(); await begin(); press("KeyO"); expect(chosen()).toEqual(["true", "false"]); dom.dispatch(radio("screen"), "click", { detail: 1 }); expect(chosen()).toEqual(["false", "true"]); press("KeyW"); expect(last()).toMatchObject({ mx: 0, my: -1 }); client.destroy();
    }
  });
  it("opens by O or its button and never by itself; closes with O, Esc, its cross, its button and a click anywhere else", async () => {
    await begin(); for (let i = 0; i < 60; i++) step(view()); expect(open()).toBe(false); expect(dom.hud.all("shop").filter((e) => !e.hidden)).toHaveLength(0);
    for (const k of ["KeyW", "KeyA", "KeyS", "KeyD", "KeyB", "KeyP", "Space", "Enter", "Escape", "Digit0"]) press(k); expect(open()).toBe(false);
    press("KeyO", { repeat: true }); press("KeyO", { ctrlKey: true }); press("KeyO", { metaKey: true }); expect(open()).toBe(false);
    const click = (e: any) => { dom.dispatch(e, "pointerdown", { clientX: 5, clientY: 5 }); dom.dispatch(e, "click", { detail: 1 }); };
    const shuts: Record<string, () => void> = { O: () => press("KeyO"), Esc: () => press("Escape"), cross: () => click(pop().all("shop-close")[0]), button: () => click(button()), view: () => dom.dispatch(dom.canvas, "pointerdown", {}), hud: () => dom.dispatch(dom.hud.all("neb-station")[0], "pointerdown", {}) };
    for (const [how, shut] of Object.entries(shuts)) for (const by of [() => press("KeyO"), () => click(button())]) { by(); expect(open(), how).toBe(true); expect(button().attrs["aria-expanded"]).toBe("true"); shut(); expect(open(), how).toBe(false); expect(button().attrs["aria-expanded"]).toBe("false"); }
    press("KeyO"); for (let i = 0; i < 30; i++) step(view()); step(view({ st: "dead", back: 5 })); step(view({ st: "docked", life: 2 })); expect(open()).toBe(true); // the match goes on under it
  });
  it("no click on it, beside it or where it just was fires the gun, and opening it lets go of the trigger", async () => {
    await begin(); mouse(0); const shots = () => sent.filter((m) => m.fire).length; press("KeyO"); sent = [];
    for (const e of [pop(), radio("screen"), radio("ship"), pop().all("shop-close")[0]]) { dom.dispatch(e, "pointerdown", { clientX: 5, clientY: 5 }); dom.dispatch(e, "pointerup", {}); }
    expect(open()).toBe(true); dom.dispatch(dom.canvas, "pointerdown", { clientX: 700, clientY: 300 }); dom.dispatch(dom.canvas, "pointerup", {}); expect(open()).toBe(false);
    dom.dispatch(dom.canvas, "pointerdown", { clientX: 700, clientY: 300 }); expect(shots()).toBe(0); dom.dispatch(dom.canvas, "pointerup", {});
    now += 2000; for (let i = 0; i < 4; i++) step(view()); dom.dispatch(dom.canvas, "pointerdown", { clientX: 700, clientY: 300 }); expect(last().fire).toBe(1); now += 60; press("KeyO"); expect(last().fire).toBe(0);
  });
  it("one popover at a time: the shop puts it away and the other way round, and a shop that can't open leaves it", async () => {
    const dock = { st: "docked", shop: true }; await begin(dock); press("KeyB"); expect([shop(), open()]).toEqual([true, false]); press("KeyO"); expect([shop(), open()]).toEqual([false, true]);
    press("KeyB"); expect([shop(), open()]).toEqual([true, false]); press("Escape"); expect([shop(), open()]).toEqual([false, false]);
    dom.dispatch(dom.hud.all("neb-shop-hint")[0], "pointerdown", {}); dom.dispatch(dom.hud.all("neb-shop-hint")[0], "click", {}); expect(shop()).toBe(true); dom.dispatch(button(), "click", { detail: 1 }); expect([shop(), open()]).toEqual([false, true]);
    dom.dispatch(dom.hud.all("neb-shop-hint")[0], "click", { detail: 0 }); expect([shop(), open()]).toEqual([true, false]); // from the keyboard: no press outside came first
    dom.dispatch(button(), "click", { detail: 0 }); expect([shop(), open()]).toEqual([false, true]);
    step(view()); press("KeyB"); expect([shop(), open()]).toEqual([false, true]);
  });
  it("works from the keyboard: arrows choose, the names are said, and the keyboard returns to the button it came from", async () => {
    await begin(); let at: any = null; (MiniEl.prototype as any).focus = function () { at = this; };
    dom.dispatch(button(), "click", { detail: 0 }); expect(at).toBe(radio("ship")); expect(pop().attrs).toMatchObject({ role: "dialog", "aria-label": "Options" });
    const group = dom.hud.all("neb-option")[0]; expect(group.attrs).toMatchObject({ role: "radiogroup", "aria-label": "Steering" }); for (const r of dom.hud.all("neb-choice")) expect([r.tagName.toLowerCase(), r.attrs.role]).toEqual(["button", "radio"]);
    for (const [k, id] of [["ArrowDown", "screen"], ["ArrowDown", "ship"], ["ArrowUp", "screen"], ["ArrowLeft", "ship"], ["ArrowRight", "screen"]] as const) { expect(dom.dispatch(at, "keydown", { key: k, code: k }).defaultPrevented).toBe(true); expect(at).toBe(radio(id)); expect(dom.hud.all("neb-choice").map((r) => r.tabIndex)).toEqual(id === "ship" ? [0, -1] : [-1, 0]); expect(loadSettings().steering).toBe(id); }
    dom.dispatch(at, "keydown", { code: "KeyW", key: "w" }); expect(last()).toMatchObject({ my: -1 }); expect(open()).toBe(true); // you fly on with it open
    dom.dispatch(at, "keydown", { code: "Escape", key: "Escape" }); expect(open()).toBe(false); expect(at).toBe(button()); expect(button().attrs["aria-label"]).toBe("Options"); at = null; press("KeyO"); press("KeyO"); expect(at).not.toBe(button()); delete (MiniEl.prototype as any).focus;
  });
  it("the button is part of the bottom panel, the HUD keeps its size, and nothing is over the play view while it is closed", async () => {
    await begin(); const bar = dom.hud.all("cmdbar")[0], over = () => dom.hud.children.filter((e) => !e.hidden).map((e) => e.className), high = bar.style.height, was = over(), stage = dom.stage.children.length, writes = (dom.window as any).__nebula.writes;
    expect(button().parent).toBe(bar); expect(words(button())).toBe("Options O"); press("KeyO"); expect(over()).toHaveLength(was.length + 1); step(view()); expect(pop().style.bottom).toMatch(/^\d+px$/); expect(bar.style.height).toBe(high);
    press("KeyO"); step(view()); expect(over()).toEqual(was); expect(dom.stage.children).toHaveLength(stage); expect((dom.window as any).__nebula.writes).toBe(writes); expect(S.played.filter((c) => c !== "neb_start")).toEqual([]);
    client.destroy(); expect(open()).toBe(false); expect(button()).toBeUndefined(); client = null;
  });
  it("a watcher steers nothing, so gets no options", async () => { await begin({}, "watcher"); expect(button()).toBeUndefined(); press("KeyO"); expect(open()).toBe(false); });
  it("the texts say what the keys do in both", () => {
    const [o] = OPTIONS; expect(OPTIONS).toHaveLength(1); expect(o.choices.map((c) => `${c.name}: ${c.line}`)).toEqual(["Follow the ship: W flies towards your crosshair, S brakes and backs up, A and D slide sideways.", "Follow the screen: W always flies up, S down, A left and D right."]);
    const how = infoFor("nexin-nebula")!.controls.join(" "); expect(how).toMatch(/W flies towards your crosshair/); expect(how).toMatch(/O opens the options/); expect(how).toMatch(/W always flies up the screen/);
  });
  it("the arithmetic of a full reverse: S against a forward drift stops the ship and backs it up", () => {
    const b = { x: 0, y: 0, vx: 300 * Math.cos(2), vy: 300 * Math.sin(2) }, p = push("ship", "S", 2), along = () => b.vx * Math.cos(2) + b.vy * Math.sin(2); let was = along();
    for (let i = 0; i < 60; i++) { fly(b, p.x, p.y, 400, 300, rules.friction, TICK); expect(along()).toBeLessThanOrEqual(was + 1e-6); was = along(); } expect(was).toBeLessThan(-290);
  });
});
