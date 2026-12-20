// Of Fire and Fang, owner 2026-12-20: "follow me should be an order given to a specific nearby unit. not any random
// nearby unit". The real fang client in a tiny DOM (scene and sounds stubbed, as fangShopClick.test.ts): F names the
// selected villagers or the one under the cursor; with neither it sends nothing and the HUD hint slot asks for a pick.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { miniDom, type MiniDom } from "./miniDom.fixture";
import { FOLLOW_PICK } from "./fangVillage";

vi.mock("../audio", () => ({ play: () => {} }));
const VILLAGE = { x: 320, y: 205 };
const at = vi.hoisted(() => ({ ground: null as [number, number] | null }));
vi.mock("./fangScene", () => {
  const noop = () => undefined;
  class FangScene {
    constructor() {
      const base: Record<string, unknown> = {
        scene: { add: noop, remove: noop }, status: "ready", renderer: { domElement: {} },
        village: new Proxy({}, { get: () => noop }),
        // the ground point under the cursor (null: off the ground); the test moves it
        pick: () => at.ground,
        screenOf: () => [100, 100], onScreen: () => true, drawnOffset: () => null, heroModel: () => "ready", info: () => ({}),
        drags: new Map(), modelStates: () => ({}),
      };
      return new Proxy(base, { get: (t, k) => (k in t ? t[k as string] : noop) }) as any;
    }
  }
  return { FangScene, MAP: { village: VILLAGE, nest_areas: [] }, ground: () => 0 };
});
vi.mock("./fangSound", () => ({ FangSound: class { constructor() { return new Proxy({}, { get: () => () => undefined }); } } }));

const HERO = 1, WORKER = 2;
const row = (uid: number, code: number, x: number, y: number) => [uid, code, Math.round(x * 10), Math.round(y * 10), 0, 0, 100];
const view = () => ({
  phase: "day", clock: 100, speed: "normal",
  me: { id: "me", u: HERO, side: 0, hp: 80, max: 80, alive: true, fol: 0, fw: 0, fl: [] },
  r: [100, 100, 100, 100, 6, 20, 0, 0, 0],
  u: [...row(HERO, 0, VILLAGE.x, VILLAGE.y), ...row(WORKER, 2, VILLAGE.x + 2, VILLAGE.y)],
});
const STAT = { teams: ["Humans", "Vampires"], speed: "normal", players: [[HERO, "Me", 0, 0]], lights: [], buildings: [], nodes: [],
  kinds: ["wall", "gate", "tower", "torch", "brazier", "bell", "storehouse"], cost: { wall: { wood: 10 } }, upgrade: { wall: [15, 900] },
  arms: {}, settler: { food: 10 }, command_r: 25 };

let dom: MiniDom;
let client: any;
let sent: Record<string, any>[];
let now = 1000;
const tick = () => { now += 100; client.state(view(), [], undefined, now); client.frame(now); };

beforeEach(async () => {
  dom = miniDom();
  (dom.document as any).querySelector = () => null;
  (dom.canvas as any).parentElement = dom.stage;
  vi.stubGlobal("document", dom.document);
  vi.stubGlobal("window", Object.assign(dom.window, { localStorage: undefined, innerWidth: 1280, devicePixelRatio: 1 }));
  vi.stubGlobal("fetch", () => Promise.reject(new Error("no network in tests")));
  sent = [];
  const fang = (await import("./fang")).default;
  const g2 = new Proxy({}, { get: () => () => undefined });
  client = fang({ canvas: dom.canvas, g2, hud: dom.hud, send: (m: any) => sent.push(m), meId: "me", role: "player", toast: () => {} } as any);
  now += 100;
  client.state(view(), [], STAT, now);
  client.frame(now);
  tick();
  sent = [];
});
afterEach(() => { client.destroy(); vi.unstubAllGlobals(); vi.resetModules(); });

const key = (k: string) => { dom.dispatch(dom.window as any, "keydown", { key: k }); dom.dispatch(dom.window as any, "keyup", { key: k }); };
const move = (x = 300, y = 100) => dom.dispatch(dom.canvas, "pointermove", { clientX: x, clientY: y });
const keyShift = (k: string) => { dom.dispatch(dom.window as any, "keydown", { key: k, shiftKey: true }); dom.dispatch(dom.window as any, "keyup", { key: k, shiftKey: true }); };
const follows = () => sent.filter((m) => m.t === "follow" || (m.t === "order" && m.o === "follow"));
const hint = () => dom.hud.all("hud-hint")[0];

describe("owner 2026-12-20: follow is an order to the villager you pick, never a random nearby one", () => {
  beforeEach(() => { at.ground = null; });

  it("F with nothing selected and no villager under the cursor sends no order and asks in the HUD hint slot", () => {
    move();
    at.ground = [VILLAGE.x + 9, VILLAGE.y + 9]; // open ground, no villager within 1.5 m
    key("f");
    tick();
    expect(follows()).toEqual([]);
    expect(hint().textContent).toContain(FOLLOW_PICK);
    // in the HUD, never over the play view: nothing else on the stage carries the line
    expect(dom.stage.children.filter((e: any) => e !== dom.hud).some((e: any) => (e.textContent ?? "").includes(FOLLOW_PICK))).toBe(false);
    at.ground = null; // the cursor off the ground (or never moved): the same
    sent = [];
    key("f");
    expect(follows()).toEqual([]);
  });

  it("Shift+F no longer sends everyone near you", () => {
    keyShift("F");
    keyShift("f");
    expect(follows()).toEqual([]);
    expect(sent.some((m) => m.all)).toBe(false);
  });

  it("F with the cursor on a villager names that one", () => {
    move();
    at.ground = [VILLAGE.x + 2, VILLAGE.y];
    key("f");
    expect(follows()).toEqual([{ t: "order", o: "follow", v: WORKER }]);
  });

  it("selected villagers (a click) plus F follow, as before", () => {
    at.ground = [VILLAGE.x + 2, VILLAGE.y];
    dom.dispatch(dom.canvas, "pointerdown", { button: 0, clientX: 300, clientY: 100 });
    dom.dispatch(dom.window as any, "pointerup", { button: 0, clientX: 300, clientY: 100 });
    at.ground = null;
    key("f");
    expect(follows()).toEqual([{ t: "follow", v: [WORKER] }]);
  });
});
