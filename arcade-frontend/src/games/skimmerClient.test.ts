// Skimmer Skirmish's client (step 3): the camera hotkey is V, input packets carry an increasing seq, the death screen
// names the killer with textContent (S4), and a frame draws the arena chunks, skiffs and bolts without throwing.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { miniDom, type MiniDom } from "./miniDom.fixture";
import { cameraKeyOf } from "./hudLogic";

const hudOpts: any[] = [];
const selects: any[] = [];
const boards: any[] = [];
vi.mock("../audio", () => ({ play: () => {} }));
vi.mock("./hud", () => ({
  Hud: class {
    cameraMode = "follow";
    constructor(_c: unknown, opts: unknown) { hudOpts.push(opts); }
    resources() {} scoreboard(rows: unknown) { boards.push(rows); } select(s: unknown) { selects.push(s); } fit() {} cameraAvailable() {} showTip() {} destroy() {}
  },
}));

// a 2D context that accepts every call (and records drawImage)
const draws: number[] = [];
const ctx = (): any => new Proxy({}, {
  get: (t: any, k) => (k in t ? t[k] : k === "drawImage" ? () => draws.push(1) : k === "createLinearGradient" ? () => ({ addColorStop() {} }) : () => {}),
  set: (t: any, k, v) => { t[k] = v; return true; },
});

let dom: MiniDom;
let client: any;
let sent: any[];
const grid = ["########", "#s..o.t#", "#1....2#", "########"];
const stat = { arena: "Test", tile: 32, grid, w: 256, h: 128, stands: [[48, 80], [208, 80]], base_zone: 6, capture_r: 48,
  teams: ["Ember", "Verdigris"], mana_max: 100, bolt_mana: 10, hp: 100, respawn: 5, fall: 0.6,
  causes: { bolt: { name: "arcane bolt", counter: "Strafe across its line" }, chasm: { name: "chasm", counter: "Thrust away" } } };
const view = (me: any, ev: any[] = []) => ({ t: 590, sd: false, score: [1, 0], mercy: 3,
  s: [{ id: "me", tm: 0, x: 60, y: 60, vx: 0, vy: 0, hd: 0, a: 0, hp: 80 }, { id: "<b>bot</b>", tm: 1, x: 150, y: 60, vx: 0, vy: 0, hd: 3, a: 3, hp: 100, fl: 0 }],
  b: [[1, 100, 60, 600, 0, 0]], fl: [{ tm: 0, st: "carried", x: 0, y: 0, w: 0 }, { tm: 1, st: "home", x: 208, y: 80, w: 0 }],
  board: [{ id: "me", n: "Me", tm: 0, k: 1, d: 2, c: 1, bot: false }, { id: "<b>bot</b>", n: "<b>bot</b> (bot)", tm: 1, k: 0, d: 0, c: 0, bot: true }],
  ev, bv: 1, me });
const meAlive = { id: "me", tm: 0, alive: true, rs: 0, hp: 80, mana: 60, k: 1, d: 2, c: 1, fl: -1, seq: 3, vx: 0, vy: 0, x: 60, y: 60, base: true, shop: true, sh: 0 };

beforeEach(async () => {
  dom = miniDom();
  dom.document.createElement = ((tag: string) => { const e: any = new (dom.canvas.constructor as any)(tag.toUpperCase()); e.getContext = () => ctx(); return e; }) as any;
  vi.stubGlobal("document", dom.document);
  vi.stubGlobal("window", dom.window);
  vi.useFakeTimers();
  sent = []; hudOpts.length = 0; selects.length = 0; boards.length = 0; draws.length = 0;
  const skimmer = (await import("./skimmer")).default;
  client = skimmer({ canvas: dom.canvas, g2: ctx(), hud: dom.hud, send: (m: any) => sent.push(m), meId: "me", role: "player", toast: () => {} } as any);
});
afterEach(() => { client.destroy(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("Skimmer Skirmish client", () => {
  it("the HUD camera hotkey is V", () => {
    expect(hudOpts[0].cameraKey).toBe("v");
    expect(cameraKeyOf(hudOpts[0].cameraKey)).toBe("v");
  });

  it("sends input every 50 ms with an increasing seq, and at once on a WASD press", () => {
    vi.advanceTimersByTime(160);
    expect(sent.length).toBe(3);
    expect(sent.map((m) => m.seq)).toEqual([1, 2, 3]);
    dom.dispatch(dom.document.body, "keydown", { key: "d" });
    expect(sent[sent.length - 1]).toMatchObject({ mx: 1, my: 0, seq: 4 });
  });

  it("draws a frame: arena chunks, skiffs, bolts", () => {
    client.state(view(meAlive), [], stat, 0);
    client.state(view(meAlive), [], undefined, 100);
    client.frame(400);
    expect(draws.length).toBeGreaterThan(0);
  });

  it("the scoreboard shows a bot's name once tagged (the server's name already ends in \"(bot)\")", () => {
    client.state(view(meAlive), [], stat, 0);
    client.state(view(meAlive), [], undefined, 100);
    client.frame(400);
    const names = boards[boards.length - 1].map((r: any) => r.name);
    expect(names).toEqual(["Me", "<b>bot</b> (bot)"]);
  });

  it("the death screen names the killer and cause as text, never HTML", () => {
    const dead = { ...meAlive, alive: false, rs: 3.2, cause: { by: "<i>Ann</i>", bt: 1, w: "bolt" } };
    client.state(view(dead), [], stat, 0);
    client.state(view(dead), [], undefined, 100);
    client.frame(400);
    const texts: string[] = [];
    const walk = (n: any) => { texts.push(n.textContent); n.children.forEach(walk); };
    walk(dom.hud);
    expect(texts).toContain("Sunk by <i>Ann</i>'s arcane bolt");
    expect(texts).toContain("Strafe across its line");
    expect(dom.hud.children.every((c: any) => c.innerHTML === "")).toBe(true);
  });

  it("kill news goes to the feed as text", () => {
    client.state(view(meAlive, [{ k: "kill", x: 1, y: 1, tm: 1, v: "<b>bot</b>", by: "Me", bt: 0, w: "bolt" }]), [], stat, 0);
    const texts: string[] = [];
    const walk = (n: any) => { texts.push(n.textContent); n.children.forEach(walk); };
    walk(dom.hud);
    expect(texts).toContain("Me sank <b>bot</b> (arcane bolt)");
  });
});
