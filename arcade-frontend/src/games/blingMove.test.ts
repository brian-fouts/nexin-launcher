// Bling My Grunt's Move order without the right button (M or its tile, then a click): the real client and HUD on the tiny
// DOM; only the 3D sprites, the ground painting and the sound are stood in for.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { miniDom, type MiniDom } from "./miniDom.fixture";

vi.mock("../audio", () => ({ play: () => {} }));
vi.mock("./blingGrunts", () => ({ BlingGrunts: class { constructor() { throw new Error("no 3D here"); } } }));
vi.mock("./castleBuildings", () => ({ CastleBuildings: class { constructor() { throw new Error("no 3D here"); } } }));
vi.mock("./blingGround", async (real) => ({ ...(await real<object>()), blingGroundReady: () => false }));

let dom: MiniDom, sent: any[], client: any, g: any;
const g2 = new Proxy({}, { get: (_t, k) => (k === "measureText" ? () => ({ width: 10 }) : () => new Proxy({}, { get: () => () => undefined })), set: () => true });
const TRACK = { label: "x", does: "x", levels: [] };
const stat = { size: 2000, min_zoom: 1, view_short: 1100, max: 20, plots: [[100, 100, 900, 900], [1100, 1100, 1900, 1900]], roads: [], rocks: [], walls: [], trees: [],
  tracks: new Proxy({}, { get: () => TRACK }), buildings: { tower: { label: "Tower", cost: 10, r: 28 }, barricade: { label: "Barricade", cost: 10, w: 112, h: 28 } } };

beforeEach(async () => {
  dom = miniDom(); sent = [];
  (dom.canvas as any).parentElement = dom.stage;
  vi.stubGlobal("document", dom.document);
  vi.stubGlobal("location", { search: "" });
  vi.stubGlobal("window", Object.assign(dom.window, { localStorage: undefined, innerWidth: 1280, devicePixelRatio: 1 }));
  const bling = (await import("./bling")).default;
  client = bling({ canvas: dom.canvas, g2, hud: dom.hud, send: (m: any) => sent.push(m), meId: "p1", role: "player", toast: () => {} } as any);
  g = { t: 1, tl: 600, bases: [{ id: "p1", n: "Ann", x: 500, y: 500, c: 0, seat: 0, hp: 1, out: false }], units: [[7, "p1", 500, 640, 1, 0, 0], [8, "p1", 540, 640, 1, 0, 0]], builds: [], pl: [], fogs: [], vis: [],
    me: { id: "p1", gold: 0, income: 1, have: 2, count: 2, out: false, lv: {}, costs: {}, paths: [], rally: [500, 600] } };
  view();
});
afterEach(() => { client.destroy?.(); vi.unstubAllGlobals(); });

const view = () => { client.state(g, [], stat, performance.now()); try { client.frame(performance.now()); } catch { /* what is drawn is not looked at here */ } };
const key = (k: string) => dom.dispatch(dom.document.body, "keydown", { key: k });
const click = (x: number, y: number, more: object = {}) => {
  dom.dispatch(dom.canvas, "pointerdown", { clientX: x, clientY: y, button: 0, ...more }); dom.dispatch(dom.canvas, "pointerup", { clientX: x, clientY: y, button: 0, ...more });
};
const tile = () => dom.hud.all("cmdtile").find((t) => t.innerHTML.includes(">Move<"))!;

describe("Bling: Move without the right button", () => {
  it("M, then a click: the order a right-click gives, once; the next click is a normal one again", () => {
    key("f"); view();
    dom.dispatch(dom.canvas, "pointerdown", { clientX: 700, clientY: 200, button: 2 });
    const right = sent.at(-1);
    expect(right).toMatchObject({ act: "order", ids: [7, 8], queue: false });
    key("m"); click(700, 200);
    expect(sent.at(-1)).toEqual(right);
    expect(sent.length).toBe(2);
    click(700, 200);
    expect(sent.at(-1).act).toBe("rally");
  });
  it("the tile does the same, and shift-clicks add stops until one without shift", () => {
    key("f"); view(); tile().onclick!({} as any);
    click(700, 200, { shiftKey: true }); click(600, 200, { shiftKey: true }); click(500, 200, { shiftKey: false });
    expect(sent.map((m) => [m.act, m.queue])).toEqual([["order", true], ["order", true], ["order", false]]);
  });
  it("nothing selected: M does nothing", () => {
    key("m"); click(700, 200);
    expect(sent.map((m) => m.act)).toEqual(["rally"]); // the click's own meaning
  });
  it("M again calls it off, and grunts that fell in the meantime never move the rally point", () => {
    key("f"); view(); key("m"); key("m"); click(700, 200);
    expect(sent.map((m) => m.act)).toEqual(["rally"]);
    key("f"); view(); key("m"); g = { ...g, t: 2, units: [] }; view(); click(700, 200);
    expect(sent.length).toBe(1);
  });
});
