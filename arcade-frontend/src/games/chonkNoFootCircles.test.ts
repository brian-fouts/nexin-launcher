// Owner 2026-12-13: NO circles at the feet of any character in Chonk Sticks: no own-player ring (the old white dashed
// one), no team ring, no shadow disc, nothing in their place. The real chonk client draws whole frames into a recording
// canvas, with the 3D orcs ready (the live game) and before they load (the 2D fallback); no circle, ellipse or arc may be
// drawn round a chonk's feet, and nothing dashed at all near a chonk. That includes the water: a chonk thrown into the
// river and landing, one dragged through it and let go, one wading (no splash rings, crown ring or burst; verifier
// 2026-12-14). Partial arcs (the bow wave in front of a wader) are not circles and may stay.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { miniDom, type MiniDom } from "./miniDom.fixture";
import { BANK_SWITCH } from "./chonkBankLogic";

vi.mock("../audio", () => ({ play: () => {} }));
const orcState = { ready: true };
vi.mock("./chonkOrcs", () => ({
  ChonkOrcs: function () { // the 3D layer stubbed: ready (or not), draws nothing itself, every other call a no-op
    const t: any = { water: null, steps: [], render: () => null, lineOf: () => 0 };
    return new Proxy(t, { get: (o, k: string) => (k === "ready" ? orcState.ready : k in o ? o[k] : () => undefined), set: (o, k, v) => { o[k] = v; return true; } });
  },
}));

type Call = { m: string; a: any[]; dash: boolean; tx: number; ty: number; at?: { x: number; y: number; r: number }[] };
/** A 2D context that accepts anything and records arc/ellipse with the current dash and translation. */
function recorder(calls: Call[]) {
  let dash = false, tx = 0, ty = 0;
  const stack: [boolean, number, number][] = [];
  const stub: any = new Proxy(function () {}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : k === "width" ? 10 : stub), apply: () => stub });
  const ctx: any = new Proxy({}, {
    get(t: any, k: string) {
      if (k in t) return t[k];
      if (k === "canvas") return { width: 1280, height: 800 };
      if (k === "measureText") return () => ({ width: 10, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 });
      if (k === "setLineDash") return (d: number[]) => { dash = d.length > 0; };
      if (k === "save") return () => { stack.push([dash, tx, ty]); };
      if (k === "restore") return () => { [dash, tx, ty] = stack.pop() ?? [false, 0, 0]; };
      if (k === "setTransform" || k === "resetTransform") return () => { tx = 0; ty = 0; };
      if (k === "translate") return (x: number, y: number) => { tx += x; ty += y; };
      if (k === "arc" || k === "ellipse") return (...a: any[]) => { calls.push({ m: k, a, dash, tx, ty }); };
      if (k === "getImageData" || k === "createImageData") return () => ({ data: new Uint8ClampedArray(4), width: 1, height: 1 });
      return () => stub;
    },
    set(t: any, k: string, v: any) { t[k] = v; return true; },
  });
  return ctx;
}

const ME = { id: "me", tm: 0, x: 300, y: 150, r: 22 }, FOE = { id: "foe", tm: 1, x: 1300, y: 400, r: 25 }, WADER = { id: "w", tm: 0, x: 760, y: 140, r: 22 };
const CHONKS = [ME, FOE, WADER];
const view = () => ({
  w: 1628, h: 612, river: [540, 1088], rocks: [], fountain: [814, 306, 45], hooks: [], score: [0, 0], limit: 30,
  roster: [["me", "Ann", 0, 1], ["foe", "Bo", 1, 2], ["w", "Cy", 0, 3]], board: CHONKS.map((c) => [c.id, 0, 0, 0, 0]),
  chonks: CHONKS.map((c) => ({ ...c, a: 0, hp: 100, mhp: 100 })),
  me: { id: "me", tm: 0, shop: false, gold: 0, up: {}, alive: true, cd: 0, respawn: 0, range: 818, x: ME.x, y: ME.y, sf: 0, inv: [] },
});

let dom: MiniDom, clock = 1000;
const calls: Call[] = [];
let where: { x: number; y: number; r: number }[] = [];
type Scene = (i: number) => any;
async function drawFrames(ready: boolean, scene: Scene = () => view(), n = 5) {
  orcState.ready = ready;
  calls.length = 0;
  const g2 = recorder(calls);
  const chonk = (await import("./chonk")).default;
  const client = chonk({ canvas: dom.canvas, g2, hud: dom.hud, send: () => {}, meId: "me", role: "player", toast: () => {} } as any);
  client.state(scene(0), [], { shops: [[0, 276, 52, 60], [1576, 276, 52, 60]], price: 100, max: 20, stats: {}, slots: 6, items_v: 0 }, clock);
  for (let i = 0; i < n; i++) {
    clock += 33;
    const g = scene(i);
    where = g.chonks.map((c: any) => ({ x: c.x, y: c.y, r: c.r }));
    const from = calls.length;
    client.state(g, [], undefined, clock); client.frame(clock);
    for (let k = from; k < calls.length; k++) calls[k].at = where; // (each call checked against where the chonks were then)
  }
  client.destroy();
}
/** Into the river: a chonk thrown (in the air, then landing in the water), one dragged across it then let go, one wading. */
const water: Scene = (i) => {
  const g: any = view();
  const thrown = i < 10 ? { x: 640 + i * 6, y: 480, z: 60 - i * 6, dr: true } : { x: 700, y: 480 };
  const dragged = i < 15 ? { x: 600 + i * 8, y: 150, dr: true } : { x: 720, y: 150 };
  g.chonks.push({ id: "t", tm: 1, r: 25, a: 0, hp: 100, mhp: 100, ...thrown }, { id: "d", tm: 1, r: 22, a: 0, hp: 100, mhp: 100, ...dragged },
    { id: "wd", tm: 0, r: 22, a: 0, hp: 100, mhp: 100, x: 900 + i * 2, y: 520 });
  g.roster = [...g.roster, ["t", "T", 1, 4], ["d", "D", 1, 5], ["wd", "W", 0, 6]];
  g.board = g.roster.map((r: any) => [r[0], 0, 0, 0, 0]);
  return g;
};
/** Items under and round chonks (plan step 8): a mine and a totem right under two chonks, a Wall beside one, a chonk in
 *  a Giant's Arm lob, my inventory full of items. */
const items: Scene = (i) => {
  const g: any = view();
  g.fx_on = [["mine", 0, ME.x, ME.y + 10, 1, 0], ["totem", 0, WADER.x, WADER.y + 8, 14, 200], ["mine", 1, FOE.x, FOE.y, 1, 0],
    ["wall", 0, ME.x + 60, ME.y, 10, 500]];
  g.chonks.push({ id: "t", tm: 1, r: 25, a: 0, hp: 100, mhp: 100, x: 500 + i * 10, y: 300, th: Math.min(1, i / 10) });
  g.roster = [...g.roster, ["t", "T", 1, 4]];
  g.board = g.roster.map((r: any) => [r[0], 0, 0, 0, 0]);
  g.me.inv = [["flare", 2, 0], ["wall", 1, 30], ["totem", 1, 0], ["mines", 2, 0, 120], ["grapple", 1, 0], ["arm", 1, 0]];
  return g;
};
/** A circle-ish call centred within a chonk's footprint (its feet: from its centre down to r below). */
const atFeet = (c: Call) => {
  const x = c.a[0], y = c.a[1], rad = c.a[2]; // (world units: the frame draws under the camera transform)
  const [a0, a1] = c.m === "arc" ? [c.a[3], c.a[4]] : [c.a[5], c.a[6]];
  if (Math.abs(a1 - a0) < Math.PI * 1.5) return false; // a partial arc (the bow wave's crescent), not a circle
  return (c.at ?? CHONKS).some((ch) => Math.abs(x - ch.x) <= ch.r && y >= ch.y - ch.r * 0.5 && y <= ch.y + ch.r * 1.2 && rad >= ch.r * 0.5);
};

beforeEach(() => {
  dom = miniDom();
  (dom.canvas as any).parentElement = dom.stage;
  (dom.canvas as any).getBoundingClientRect = () => ({ left: 0, top: 0, width: 1280, height: 800 });
  Object.assign(dom.canvas as any, { clientWidth: 1280, clientHeight: 800, width: 1280, height: 800 });
  const mk = dom.document.createElement;
  vi.stubGlobal("document", Object.assign(dom.document, {
    createElement: (tag: string) => { const el: any = mk(tag); if (tag === "canvas") el.getContext = () => recorder([]); return el; } }));
  vi.stubGlobal("window", Object.assign(dom.window, { localStorage: undefined, innerWidth: 1280, innerHeight: 800, devicePixelRatio: 1,
    setTimeout: () => 1, clearTimeout: () => {} }));
  vi.stubGlobal("performance", { now: () => clock });
  vi.stubGlobal("Image", class { naturalWidth = 0; complete = false; set src(_v: string) {} });
  vi.stubGlobal("DOMMatrix", class {});
  vi.stubGlobal("Path2D", class { // (its circles count too, wherever they're filled)
    moveTo() {} lineTo() {} closePath() {} rect() {} bezierCurveTo() {} quadraticCurveTo() {} addPath() {}
    arc(...a: any[]) { calls.push({ m: "arc", a, dash: false, tx: 0, ty: 0 }); }
    ellipse(...a: any[]) { calls.push({ m: "ellipse", a, dash: false, tx: 0, ty: 0 }); } });
  BANK_SWITCH.rockless = true;
});
afterEach(() => { vi.unstubAllGlobals(); });

describe("Chonk: no circles at the feet (owner 2026-12-13)", () => {
  it.each([["the live game (3D orcs drawn)", true], ["the 2D loading fallback", false]])("%s: nothing round any chonk's feet", async (_n, ready) => {
    await drawFrames(ready as boolean);
    expect(calls.length).toBeGreaterThan(0); // (the recorder sees the frame's circles: the snack-free scene still draws some)
    expect(calls.filter(atFeet)).toEqual([]); // (the 2D fallback body is drawn at a translated 0, 0: not at the feet)
    expect(calls.filter((c) => c.dash)).toEqual([]); // the old own-player ring was the only dashed circle
  });

  it("with items (step 8): a mine and a totem under chonks, a Wall, an Arm lob, a full bar: no ring or circle at the feet", async () => {
    await drawFrames(true, items, 20);
    expect(calls.filter(atFeet)).toEqual([]);
    expect(calls.filter((c) => c.dash)).toEqual([]);
  });

  it("in the water: landing from a throw, a drag let go, wading: no splash ring, crown ring or any circle at the feet", async () => {
    await drawFrames(true, water, 40);
    expect(calls.filter(atFeet)).toEqual([]);
  });
});
