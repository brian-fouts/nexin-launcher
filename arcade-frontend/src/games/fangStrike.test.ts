// RP fix round 2: the real fang client as a vampire: what X sends, and the strike tile beside a building. The live bug was
// that the client sent no building while every server test did, so the message itself is pinned here and in
// arcade-backend test_fang_claw.py.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { miniDom, type MiniDom } from "./miniDom.fixture";

vi.mock("../audio", () => ({ play: () => {} }));
vi.mock("./fangScene", () => {
  const noop = () => undefined;
  class FangScene {
    constructor() {
      const base: Record<string, unknown> = {
        scene: { add: noop, remove: noop }, status: "ready", renderer: { domElement: {} }, village: new Proxy({}, { get: () => noop }),
        pick: () => [320, 205], screenOf: () => [100, 100], onScreen: () => true, drawnOffset: () => null, heroModel: () => "ready", info: () => ({}),
        drags: new Map(), modelStates: () => ({}),
      };
      return new Proxy(base, { get: (t, k) => (k in t ? t[k as string] : noop) }) as any;
    }
  }
  return { FangScene, MAP: { village: { x: 320, y: 205 }, nest_areas: [] }, ground: () => 0 };
});
vi.mock("./fangSound", () => ({ FangSound: class { constructor() { return new Proxy({}, { get: () => () => undefined }); } } }));

const V = 1, BEAR = 3;
let dom: MiniDom, client: any, sent: any[], now = 1000, x = 300, phase = "night", act: string | undefined;
const row = (uid: number, code: number, px: number, py: number) => [uid, code, Math.round(px * 10), Math.round(py * 10), 0, 0, 100];
const STAT = { teams: ["Humans", "Vampires"], speed: "normal", players: [[V, "Me", 1, 0]], lights: [], nodes: [],
  buildings: [[7, 1, 298, 206, 302, 208, 0, 3, 100, 0, 0, 1, 0]], // a gate at x 298-302, y 206-208
  kinds: ["wall", "gate", "tower", "torch", "brazier", "bell", "storehouse"], cost: {}, upgrade: {}, arms: {}, settler: { food: 10 }, command_r: 25 };
const view = () => ({ phase, clock: 100, speed: "normal", me: { id: "me", u: V, side: 1, hp: 80, max: 80, alive: true, level: 3, xp: 0, cr: [BEAR], act },
  u: [...row(V, 1, x, 204.5), ...row(BEAR, 7, 330, 204.5)] });
const tick = (stat?: any) => { now += 100; client.state(view(), [], stat, now); client.frame(now); };
const key = (k: string) => { dom.dispatch(dom.window as any, "keydown", { key: k }); dom.dispatch(dom.window as any, "keyup", { key: k }); };
const said = () => dom.hud.all("hud-hint").map((e: any) => e.textContent).join("|");

beforeEach(async () => {
  dom = miniDom();
  (dom.document as any).querySelector = () => null;
  (dom.canvas as any).parentElement = dom.stage;
  vi.stubGlobal("document", dom.document);
  vi.stubGlobal("window", Object.assign(dom.window, { localStorage: undefined, innerWidth: 1280, devicePixelRatio: 1 }));
  vi.stubGlobal("fetch", () => Promise.reject(new Error("no network in tests")));
  sent = []; x = 300; phase = "night"; act = undefined;
  const fang = (await import("./fang")).default;
  client = fang({ canvas: dom.canvas, g2: new Proxy({}, { get: () => () => undefined }), hud: dom.hud, send: (m: any) => sent.push(m), meId: "me", role: "player", toast: () => {} } as any);
  tick(STAT); tick();
  sent = [];
});
afterEach(() => { client.destroy(); vi.unstubAllGlobals(); vi.resetModules(); });

it("at a gate X sends the bare attack and says no refusal; away from it the tile says why", () => {
  key("x");
  tick();
  expect(sent.filter((m) => m.t === "attack")).toEqual([{ t: "attack" }]);
  expect(said()).not.toContain("Nothing in reach");
  x = 340;
  tick(); tick();
  key("x");
  tick();
  expect(sent.filter((m) => m.t === "attack")).toEqual([{ t: "attack" }, { t: "attack" }]);
  expect(said()).toContain("Nothing in reach");
});

it("steering a creature by day, X is the creature's", () => {
  phase = "day";
  tick(); tick();
  key("c");
  key("x");
  expect(sent.filter((m) => m.t === "attack")).toEqual([{ t: "attack", u: BEAR }]);
});

it("the other vampire keys send just their name (the shapes the server tests use)", () => {
  for (const k of ["f", "h", "n", "e"]) key(k);
  expect(sent.filter((m) => m.t !== "move")).toEqual([{ t: "feed" }, { t: "hide" }, { t: "nest" }, { t: "ritual" }]);
  sent = [];
  key("b");
  expect(sent.filter((m) => m.t !== "move")).toEqual([{ t: "sabotage", b: 7 }]);
  sent = [];
  act = "drag";
  tick(); tick();
  key("v");
  expect(sent.filter((m) => m.t !== "move")).toEqual([{ t: "drop" }]);
});
