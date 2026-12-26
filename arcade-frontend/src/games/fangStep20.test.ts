// VS step 20: every message exactly as the real client sends it (the vampire's claws once failed on just that), through its
// real keys, tiles and clicks; the forge's popover; and nothing of it for a vampire or a watcher fed a human's view.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { miniDom, type MiniDom } from "./miniDom.fixture";

vi.mock("../audio", () => ({ play: () => {} }));
let at: [number, number] = [320, 205];
const VILLAGE = { x: 320, y: 205 };
vi.mock("./fangScene", async () => {
  const { PerspectiveCamera } = await import("three");
  const noop = () => undefined;
  class FangScene {
    constructor() {
      const base: Record<string, unknown> = {
        scene: { add: noop, remove: noop }, camera: new PerspectiveCamera(), status: "ready", renderer: { domElement: {} },
        village: new Proxy({}, { get: () => noop }),
        // every click lands on the villager standing at the village centre + (2, 0)
        pick: () => at,
        screenOf: () => [100, 100], onScreen: () => true, drawnOffset: () => null, heroModel: () => "ready", info: () => ({}),
        drags: new Map(), modelStates: () => ({}),
      };
      return new Proxy(base, { get: (t, k) => (k in t ? t[k as string] : noop) }) as any;
    }
  }
  return { FangScene, MAP: { village: VILLAGE, nest_areas: [], cell: 2, play: [0, 0, 640, 480] }, ground: () => 0 };
});
vi.mock("./fangSound", () => ({ FangSound: class { constructor() { return new Proxy({}, { get: () => () => undefined }); } } }));


const HERO = 1, WORKER = 2, FORGE = 41;
const row = (uid: number, code: number, x: number, y: number) => [uid, code, Math.round(x * 10), Math.round(y * 10), 0, 0, 100];
let side = 0, role = "player", extra: Record<string, unknown> = {}, buildings: any[] = [];
const KINDS_ = ["wall", "gate", "tower", "torch", "brazier", "bell", "storehouse", "forge"];
const view = () => ({
  phase: "day", clock: 100, speed: "normal",
  me: role === "player" ? { id: "me", u: HERO, side, hp: 80, max: 80, alive: true, fol: 0, fw: 0, fl: [] } : null,
  r: [100, 100, 100, 100, 6, 20, 0, 0, 0], ...extra,
  u: [...row(HERO, side ? 1 : 0, VILLAGE.x, VILLAGE.y), ...row(WORKER, 2, VILLAGE.x + 2, VILLAGE.y)],
});
const stat = () => ({ teams: ["Humans", "Vampires"], speed: "normal", players: [[HERO, "Me", side, 0]], lights: [], buildings, nodes: [],
  kinds: KINDS_, cost: { wall: { wood: 10 }, forge: { wood: 25, stone: 10 } }, upgrade: { wall: [15, 900] }, arms: { axe: { wood: 10, stone: 5 } }, settler: { food: 10 }, command_r: 25 });

let dom: MiniDom, client: any, sent: Record<string, any>[], now = 1000;
const tick = (fx: any[] = [], st?: unknown) => { now += 200; client.state(view(), fx, st, now); client.frame(now); };
const start = async () => {
  dom = miniDom();
  (dom.document as any).querySelector = () => null;
  (dom.canvas as any).parentElement = dom.stage;
  vi.stubGlobal("document", dom.document);
  vi.stubGlobal("window", Object.assign(dom.window, { localStorage: undefined, innerWidth: 1280, devicePixelRatio: 1 }));
  vi.stubGlobal("fetch", () => Promise.reject(new Error("no network in tests")));
  sent = [];
  const fang = (await import("./fang")).default, g2 = new Proxy({}, { get: () => () => undefined });
  client = fang({ canvas: dom.canvas, g2, hud: dom.hud, send: (m: any) => sent.push(m), meId: "me", role, toast: () => {} } as any);
  tick([], stat()); tick(); sent = [];
};
beforeEach(() => { side = 0; role = "player"; extra = {}; buildings = []; at = [VILLAGE.x + 2, VILLAGE.y]; });
afterEach(() => { client.destroy(); vi.unstubAllGlobals(); vi.resetModules(); });
const key = (k: string) => { dom.dispatch(dom.window as any, "keydown", { key: k }); dom.dispatch(dom.window as any, "keyup", { key: k }); };
const click = (x: number, y: number, px = 200) => { at = [x, y]; dom.dispatch(dom.canvas, "pointermove", { clientX: px, clientY: px }); dom.dispatch(dom.canvas, "pointerdown", { button: 0, clientX: px, clientY: px }); dom.dispatch(dom.window as any, "pointerup", { button: 0, clientX: px, clientY: px }); };
const text = () => { const t = (n: any): string => (n.textContent ?? "") + (n.innerHTML ?? "") + (n.children ?? []).map(t).join(" "); return t(dom.hud); };
const orders = () => sent.filter((m) => !["move", "in", "look", "aim"].includes(m.t));
/** A finished forge at (330, 205), and the fields that come with it. */
const FO = { fo: [0, 0, 0, 2, 0, 2, -1, 0, 0], sk: [WORKER, 1, 34], ti: [WORKER, 1], bh: [WORKER] };
const forgeRow_ = () => [FORGE, KINDS_.indexOf("forge"), 328, 203, 332, 207, 0, 3, 100, 0];

describe("the messages", () => {
  it("Build, 0, a click on the ground: place forge with its facing", async () => {
    await start(); key("b"); key("0"); tick(); click(332, 215, 5000); // clear of where the popover just closed (its double-click guard)
    expect(orders().at(-1)).toMatchObject({ t: "place", k: "forge", f: 0 }); expect(Object.keys(orders().at(-1)!).sort()).toEqual(["f", "k", "t", "x", "y"]);
  });
  it("a villager picked, then the forge clicked, or C: the order to work it", async () => {
    buildings = [forgeRow_()]; extra = FO; await start(); click(VILLAGE.x + 2, VILLAGE.y); sent = []; click(330, 205);
    expect(orders()).toEqual([{ t: "cmd", c: "forge", v: [WORKER], tgt: { id: FORGE } }]);
    now += 1000; tick(); sent = []; key("c"); expect(orders()).toEqual([{ t: "cmd", c: "forge", v: [WORKER], tgt: { id: FORGE } }]);
  });
  it("nobody picked: C opens the forge's popover, a weapon clicked is the choice", async () => {
    buildings = [forgeRow_()]; extra = FO; await start(); key("c");
    const cells = dom.hud.all("shop-cell").filter((e: any) => !e.closest || true), axe = cells.at(-2)!;
    dom.dispatch(axe, "pointerdown", { button: 0, clientX: 5, clientY: 5 }); dom.dispatch(axe, "pointerup", { button: 0, clientX: 5, clientY: 5 });
    expect(orders()).toEqual([{ t: "forge", w: "axe" }]);
  });
  it("Z frees the picked ones; with nobody picked nothing is sent", async () => {
    extra = FO; await start(); key("z"); expect(orders()).toEqual([]);
    click(VILLAGE.x + 2, VILLAGE.y); sent = []; key("z"); expect(orders()).toEqual([{ t: "cmd", c: "free", v: [WORKER] }]);
  });
  it("Free counts who it frees: a bot's follower lights the tile and is in the line, with nobody marked by hand", async () => {
    const free = (fr: number[]) => ({ me: { id: "me", u: HERO, side: 0, hp: 80, max: 80, alive: true, fl: [], fr } });
    vi.spyOn(performance, "now").mockImplementation(() => now); extra = { ...FO, bh: [], ...free([WORKER]) }; await start(); click(VILLAGE.x + 2, VILLAGE.y); tick(); key("z"); tick(); expect(text()).toContain("back to the village's work: 1 villager");
    extra = { ...FO, ...free([]) }; tick(); key("z"); tick(); expect(text()).toContain("Nobody picked has an order to end."); vi.restoreAllMocks();
  });
  it("W, A, S, D only move", async () => {
    buildings = [forgeRow_()]; extra = FO; await start(); click(VILLAGE.x + 2, VILLAGE.y); sent = [];
    for (const k of ["w", "a", "s", "d"]) key(k); expect(orders().filter((m) => m.t === "cmd" || m.t === "forge" || m.t === "place")).toEqual([]);
  });
});

describe("what it says, and to whom", () => {
  it("the picked villager's title and bar in the panel; the smith's line", async () => {
    buildings = [forgeRow_()]; extra = FO; await start(); click(VILLAGE.x + 2, VILLAGE.y); tick();
    expect(text()).toContain("Lumberjack"); expect(text()).toContain("34");
    tick([{ k: "smith", n: "Anna", o: "Ben" }]); expect(text()).toContain("Anna takes the forge from Ben.");
  });
  it("the match's first title by name; why the smith waits", async () => {
    vi.spyOn(performance, "now").mockImplementation(() => now); await start(); tick([{ k: "title", n: "Anna", c: 1 }]); tick(); expect(text()).toContain("Anna is a lumberjack now. The longer one job, the faster.");
    tick([{ k: "noorder", c: "forge_lamps", why: "The forge waits: wood kept for the lights" }]); expect(text()).toContain("The forge waits: wood kept for the lights"); vi.restoreAllMocks();
  });
  it("the forge's popover while another weapon is on the anvil: 'making' stays there, the choice says 'next', the panel names the one on the anvil", async () => {
    buildings = [forgeRow_()]; extra = { ...FO, fo: [2, 0, 0, 0, 0, 2, 0, 40, WORKER] }; await start(); key("c"); tick();
    expect(dom.hud.all("shop-cell").slice(-4).map((e: any) => e.attrs["aria-label"])).toEqual(["Bow, level 0 of 1, making", "Sword, level 0 of 1, ", "Axe, level 0 of 1, next", "Pike, level 0 of 1, "]);
    expect(text()).toContain("Forge: bow 40%");
  });
  for (const who of ["vampire", "watcher"]) it(`a ${who} fed a human's view: no title, bar, forge or line, no message`, async () => {
    side = who === "vampire" ? 1 : 0; role = who === "vampire" ? "player" : "spectator"; buildings = [forgeRow_()]; extra = FO;
    await start(); tick([{ k: "smith", n: "Anna", o: "Ben" }, { k: "missing", n: "Anna", c: 4, x: 1, y: 1 }, { k: "title", n: "Anna", c: 1 }]); tick(); key("c"); key("z"); click(330, 205); tick();
    expect(text()).not.toMatch(/Lumberjack|carpenter|The longer one job|takes the forge|Forge:|hud-sel-fill/i);
    expect(orders().filter((m) => m.t === "cmd" || m.t === "forge")).toEqual([]);
  });
});
