// Play area stays clear (owner 2026-12-13) for Een: every message lands in the HUD (status line in the bottom panel,
// turn clock and counters in the top bar), the HUD never resizes, the colour tiles show only while picking, keys send
// the right input. Plus the client (een.ts) on a fake table: layout only on a changed view, idle frames skip render.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { miniDom, type MiniDom, type MiniEl } from "./miniDom.fixture";
import type { EenView } from "./eenLogic";

const within = (el: MiniEl, cls: string) => { for (let n: MiniEl | null = el; n; n = n.parent) if (n.classList.contains(cls)) return true; return false; };
function view(over: Partial<EenView> = {}, me: Partial<NonNullable<EenView["me"]>> = {}): EenView {
  const hand = me.hand ?? ["g7", "aS", "j2", "mR", "w", "aD2", "g9"];
  return {
    turn: "p1", left: 24.3, dir: 1, color: "a", stack: 0, pick: false, top: "a3", hist: ["g3", "a3"], pile: 60,
    seats: [{ id: "p1", n: "Ann", c: hand.length, een: false, bot: false }, { id: "p2", n: "Rusty", c: 7, een: false, bot: true }],
    win: [], over: false, winner: null,
    me: { id: "p1", hand, called: false, drawn: null, pick: false, can: ["aS", "aD2", "w"], een_ok: false, catch_ok: false, msg: null, ...me },
    ...over,
  };
}
const ATLAS = { image: "cards-x.webp", width: 2048, height: 1024, card: { w: 132, h: 200, pad: 2, radius: 10 }, frames: {},
  emblems: { g: { x: 10, y: 20, w: 26, h: 26 }, a: { x: 50, y: 20, w: 26, h: 26 }, j: { x: 90, y: 20, w: 26, h: 26 }, m: { x: 130, y: 20, w: 26, h: 26 } },
  table: { image: "t.webp", size: 1024 }, colors: {} } as any;

let dom: MiniDom, clock: number;
function setup() {
  dom = miniDom();
  clock = 1000;
  (dom.document as any).querySelector = () => null;
  (dom.canvas as any).parentElement = dom.stage;
  vi.stubGlobal("document", dom.document);
  vi.stubGlobal("window", Object.assign(dom.window, { localStorage: undefined, innerWidth: 1280, setTimeout: () => 1 }));
  vi.stubGlobal("performance", { now: () => clock });
}
const ctx = (sent: unknown[], role = "player") =>
  ({ canvas: dom.canvas, g2: { setTransform() {}, fillRect() {}, drawImage() {} } as any, hud: dom.hud, send: (m: unknown) => sent.push(m), meId: "p1", role, toast: () => {} }) as any;
const tiles = () => dom.hud.all("cmdtile").filter((t) => !t.classList.contains("blank"));

describe("Een's HUD (eenHud.ts)", () => {
  let ui: any, sent: unknown[];
  beforeEach(async () => {
    setup();
    sent = [];
    const { EenHud } = await import("./eenHud");
    ui = new EenHud(ctx(sent), (i: unknown) => sent.push(i));
    ui.setAtlas(ATLAS, "/sprites/een/cards-x.webp");
    ui.frame(null, 0);
  });
  afterEach(() => { ui.destroy(); vi.unstubAllGlobals(); vi.resetModules(); });

  it("the status line (server line, teaching, last action) is in the bottom panel; the turn clock in the top bar", () => {
    ui.update(view({}, { msg: "Time's up: you drew a card" }), "p1", "Rusty played amber 7");
    ui.frame(view(), 300);
    const status = dom.hud.all("cmdbar-status")[0];
    expect(within(status, "hud-bottom")).toBe(true);
    expect(status.innerHTML).toMatch(/Time(&#39;|&#x27;|')s up: you drew a card/);
    ui.update(view({ turn: "p2" }, { msg: "Rusty caught you: +2. Press Een! (E) before you play your second-to-last card." }), "p1", "");
    expect(status.innerHTML).toContain("Press Een! (E) before you play your second-to-last card.");
    const goal = dom.hud.all("hud-goal")[0];
    expect(within(goal, "hud-top")).toBe(true);
    ui.frame(view({ turn: "p2" }), 1000);
    expect(goal.children.map((c: MiniEl) => c.textContent)).toEqual(["Rusty's turn", "24s"]);
    expect(dom.hud.children.map((c) => c.className.split(" ")[0])).toEqual(["hud-top", "cmdbar"]); // nothing else over the table
  });

  it("direction, colour and stack readouts have fixed widths: a longer colour never moves the stack slot", async () => {
    const { EEN_FIXED_SLOTS } = await import("./eenHud");
    for (const c of ["a", "m"]) {
      ui.update(view({ color: c }), "p1", "");
      for (const k of EEN_FIXED_SLOTS) expect(dom.hud.all(`hud-res-${k}`), k).toHaveLength(1);
    }
    // @ts-ignore: @types/node isn't in every frontend; vitest runs in node
    const fs: any = await import("node:fs");
    const css = fs.readFileSync(new URL("./hud.css", import.meta.url), "utf8") as string;
    for (const k of EEN_FIXED_SLOTS) expect(css, k).toMatch(new RegExp(`\\.hud-res-${k} \\{ flex: none; width: \\d+px; \\}`));
  });

  it.each([360, 390])("phone %i px: all 8 tiles fit beside a status column; the readouts stay, as fixed icons", async (w) => {
    const { EEN_GRID, EEN_FIXED_SLOTS } = await import("./eenHud");
    const { narrowGrid, BAR_H } = await import("./commandBarLogic");
    const n = narrowGrid(EEN_GRID, w)!;
    expect(n.tile).toBeGreaterThanOrEqual(44); // a touch target
    expect(n.left).toBeGreaterThanOrEqual(130);
    expect(10 + n.left + 10 + 4 * n.tile + 3 * 6 + 10).toBeLessThanOrEqual(w); // nothing off the right edge
    expect(2 * n.tile + 6).toBeLessThanOrEqual(BAR_H - 20); // the bar's height never changes
    expect(narrowGrid(EEN_GRID, 1280)).toBeNull(); // desktop keeps 70 px tiles
    expect(dom.hud.classList.contains("een-hud")).toBe(true);
    // @ts-ignore: @types/node isn't in every frontend; vitest runs in node
    const fs: any = await import("node:fs");
    const css = fs.readFileSync(new URL("./hud.css", import.meta.url), "utf8") as string;
    const phone = css.slice(css.indexOf("@media (max-width: 560px) { /* Een on phones"));
    expect(phone).toContain(".een-hud .hud-fps"); // the FPS box gives its room to the readouts
    expect(css).toMatch(/\.cmdbar\.narrow \.cmdtile \.hot \{ display: none; \}/); // no hotkey label on narrow tiles: no overlap with the cost
    for (const k of EEN_FIXED_SLOTS) expect(phone, k).toMatch(new RegExp(`\\.een-hud \\.hud-res-slot\\.hud-res-${k} \\{ width: \\d+px; \\}`));
    expect(phone).not.toMatch(/hud-res-een-[a-z]+ \{[^}]*display: none/); // a readout is never hidden, only its word
    // width budget at this phone: clock 64 + readouts (30 + 38 + 46 + gaps) + message line >= 100 px
    expect(w - 18 - 64 - 10 - (30 + 38 + 46 + 8) - 10 - 8).toBeGreaterThanOrEqual(100);
  });

  it("server notices (main.ts toasts) go to the top bar's message line", () => {
    expect(ui.hud.notice("Reconnecting")).toBe(true);
    expect(within(dom.hud.all("hud-msg")[0], "hud-top")).toBe(true);
  });

  it("Draw, Een!, Catch always; the four colour tiles only while you pick; the HUD never resizes", () => {
    ui.update(view(), "p1", "");
    ui.frame(view(), 0);
    const h0 = dom.canvas.style.height, top0 = dom.canvas.style.top;
    expect(tiles().map((t) => t.querySelector(".nm") && t.innerHTML.match(/class="nm">([^<]*)/)![1])).toEqual(["Draw", "Een!", "Catch"]);
    expect(dom.hud.all("cmdtile")).toHaveLength(8); // fixed 4 x 2 grid
    ui.update(view({ pick: true }, { pick: true, can: [] }), "p1", "");
    ui.frame(view(), 0);
    expect(tiles().map((t) => t.innerHTML.match(/class="nm">([^<]*)/)![1])).toEqual(["Draw", "Een!", "Catch", "Garnet", "Amber", "Jade", "Amethyst"]);
    expect(tiles()[3].innerHTML).toContain("cards-x.webp"); // the garnet emblem from the atlas
    expect(dom.hud.all("cmdtile")).toHaveLength(8);
    ui.update(view({ turn: "p2" }), "p1", "");
    ui.frame(view(), 0);
    expect(tiles()).toHaveLength(3);
    expect([dom.canvas.style.height, dom.canvas.style.top]).toEqual([h0, top0]);
    expect(ui.rebuilds).toBe(3); // first build, picking on, picking off: not per view
    ui.update(view({ turn: "p2", left: 3 }), "p1", "");
    expect(ui.rebuilds).toBe(3);
  });

  it("keys: Space draws (no page scroll), E calls Een!, C catches, 1-4 only while picking, WASD nothing", () => {
    const key = (k: string) => { const e = { key: k, repeat: false, target: dom.document.body, preventDefault: vi.fn() }; (dom.window.listeners.keydown ?? []).forEach((f) => f(e)); return e; };
    ui.update(view(), "p1", "");
    const sp = key(" ");
    expect(sp.preventDefault).toHaveBeenCalled();
    key("e"); key("c"); key("2"); key("w"); key("a"); key("s"); key("d");
    expect(sent).toEqual([{ draw: true }, { een: true }, { catch: true }]);
    ui.update(view({ pick: true }, { pick: true, can: [] }), "p1", "");
    key("2");
    expect(sent[3]).toEqual({ color: "a" });
  });

  it("tile states follow the view: Een! active while holding 2 on your turn, Catch while a window is open", () => {
    ui.update(view({}, { een_ok: true, hand: ["a1", "g2"] }), "p1", "");
    const t = (k: number) => tiles()[k];
    expect(t(1).classList.contains("ready")).toBe(true);
    expect(t(2).classList.contains("ready")).toBe(false);
    ui.update(view({ turn: "p2" }, { catch_ok: true }), "p1", "");
    expect(t(1).classList.contains("ready")).toBe(false);
    expect(t(2).classList.contains("ready")).toBe(true);
    expect(t(0).classList.contains("dim")).toBe(true); // not your turn
  });
});

describe("Een's client (een.ts) on a fake table", () => {
  const made: any[] = [];
  beforeEach(() => {
    setup();
    made.length = 0;
    vi.doMock("../audio", () => ({ audioCtx: () => null, loadClips: async () => {}, play: () => {} }));
    vi.doMock("./eenTable", () => ({
      loadEenArt: async () => ({ atlas: ATLAS, cards: {}, table: {} }),
      EenTable: class {
        renderer = { domElement: {} }; renders = 0; setCardsN = 0; resized = 0;
        constructor() { made.push(this); }
        resize() { this.resized++; } setCards() { this.setCardsN++; } setPlacards() {} place() {}
        render() { this.renders++; } info() { return { calls: 7, triangles: 440, textures: 5 }; } dispose() {}
      },
    }));
  });
  afterEach(() => { vi.doUnmock("../audio"); vi.doUnmock("./eenTable"); vi.unstubAllGlobals(); vi.resetModules(); });

  it("lays out only on a changed view; idle frames skip the render; a click plays a raised card", async () => {
    const sent: unknown[] = [];
    const { default: een } = await import("./een");
    const c = een(ctx(sent));
    await new Promise((r) => setTimeout(r, 0)); // the art "loads"
    const perf = (dom.window as any).__eenPerf;
    c.state(view(), [], undefined, 0);
    expect(perf.layouts).toBe(1);
    for (let i = 0; i < 5; i++) c.state(view({ left: 24 - i }), [], undefined, i * 100); // clock only
    expect(perf.layouts).toBe(1);
    const t = made[0];
    for (let f = 0; f < 40; f++) c.frame(f * 16); // the deal flies in, then stillness
    const busy = t.renders;
    expect(busy).toBeGreaterThan(1);
    for (let f = 0; f < 60; f++) c.frame(2000 + f * 16);
    expect(t.renders).toBe(busy); // idle: no render
    c.state(view({ pile: 59 }), [], undefined, 3000);
    expect(perf.layouts).toBe(2);
    c.frame(3016);
    expect(t.renders).toBe(busy + 1);
    // click the raised amber Skip
    const { sceneLayout } = await import("./eenLogic");
    const s = sceneLayout(view({ pile: 59 }), "p1", 1280, 720, 2);
    const card = s.hand.find((h) => h.key === "aS")!;
    (dom.canvas.listeners.pointerdown ?? []).forEach((f) => f({ button: 0, clientX: card.x, clientY: card.y - card.h * 0.4 }));
    expect(sent).toEqual([{ play: "aS" }]);
    c.destroy();
  });

  it("a played card's line goes to the status line; the watcher sends nothing on click", async () => {
    const sent: unknown[] = [];
    const { default: een } = await import("./een");
    const c = een(ctx(sent, "watcher"));
    const v = view(); delete v.me;
    c.state(v, [{ k: "play", who: "p2", card: "a7" }], undefined, 0);
    const status = dom.hud.all("cmdbar-status")[0];
    expect(within(status, "hud-bottom")).toBe(true);
    expect(status.innerHTML).toContain("Rusty played amber 7");
    (dom.canvas.listeners.pointerdown ?? []).forEach((f) => f({ button: 0, clientX: 640, clientY: 700 }));
    expect(sent).toEqual([]);
    c.destroy();
  });
});
