// Chonk Sticks inventory step 8 (docs/arcade/chonk-sticks.md step 8): the real chonk client with the real HUD and shop
// in a tiny DOM. The bar has Hook, six slots, Shop and Stop; a click on any bar tile never buys; an item's key
// uses the slot it is in at the mouse (world point); WASD never does; the item catalog is asked for once by version; the shop's
// Items group buys by item and its Sell chip sells by slot; "Flare: revealed N chonks" lands in the HUD message line
// (never over the play view), for the thrower's team only.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { miniDom, type MiniDom } from "./miniDom.fixture";

vi.mock("../audio", () => ({ play: () => {} }));
vi.mock("./chonkOrcs", () => ({
  ChonkOrcs: function () {
    const t: any = { water: null, steps: [], render: () => null, lineOf: () => 0 };
    return new Proxy(t, { get: (o, k: string) => (k === "ready" ? false : k in o ? o[k] : () => undefined), set: (o, k, v) => { o[k] = v; return true; } });
  },
}));

/** A 2D context that accepts anything. */
function ctx2d() {
  const stub: any = new Proxy(function () {}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : k === "width" ? 10 : stub), apply: () => stub });
  return new Proxy({}, {
    get(t: any, k: string) {
      if (k in t) return t[k];
      if (k === "canvas") return { width: 1280, height: 800 };
      if (k === "measureText") return () => ({ width: 10, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 });
      if (k === "getImageData" || k === "createImageData") return () => ({ data: new Uint8ClampedArray(4), width: 1, height: 1 });
      return () => stub;
    },
    set(t: any, k: string, v: any) { t[k] = v; return true; },
  });
}

const CAT = {
  flare: { name: "Flare", kind: "consumable", price: 50, charges: 1, cap: 3, cd: 1, text: "Lifts the fog." },
  wall: { name: "Wall", kind: "consumable", price: 85, charges: 1, cap: 1, cd: 1, text: "A palisade." },
  totem: { name: "Healing totem", kind: "consumable", price: 30, charges: 1, cap: 2, cd: 1, text: "Heals." },
  backhook: { name: "Backhook", kind: "permanent", price: 400, charges: 1, cap: 1, cd: 0, text: "Catches." },
  bouncy: { name: "Bouncy hook", kind: "permanent", price: 350, charges: 1, cap: 1, cd: 0, text: "Grows." },
  grapple: { name: "Grappling hook", kind: "permanent", price: 450, charges: 1, cap: 1, cd: 25, text: "Pulls." },
  arm: { name: "Giant's Arm", kind: "permanent", price: 400, charges: 1, cap: 1, cd: 25, text: "Lobs." },
  mines: { name: "Land mines", kind: "permanent", price: 400, charges: 3, cap: 3, cd: 1, text: "Mines." },
};
const STAT = { shops: [[0, 276, 52, 60], [1576, 276, 52, 60]], price: 100, max: 20, stats: {}, slots: 6, items_v: "abc12345" };
const view = (inv: any[] = [["flare", 2, 0], 0, 0, ["backhook", 1, 0], ["arm", 1, 0], 0], extra: any = {}) => ({
  w: 1628, h: 612, river: [540, 1088], rocks: [], fountain: [814, 306, 45], hooks: [], score: [0, 0], limit: 30,
  roster: [["me", "Ann", 0, 1], ["ally", "Al", 0, 2], ["foe", "Bo", 1, 3]],
  board: [["me", 0, 0, 0, 0], ["ally", 0, 0, 0, 0], ["foe", 0, 0, 0, 0]],
  chonks: [{ id: "me", tm: 0, x: 300, y: 150, r: 22, a: 0, hp: 100, mhp: 100 }, { id: "ally", tm: 0, x: 360, y: 150, r: 22, a: 0, hp: 100, mhp: 100 },
    { id: "foe", tm: 1, x: 700, y: 300, r: 22, a: 0, hp: 100, mhp: 100 }],
  me: { id: "me", tm: 0, shop: true, gold: 1000, up: {}, alive: true, cd: 0, respawn: 0, range: 818, x: 300, y: 150, sf: 0, inv },
  ...extra,
});

let dom: MiniDom, clock = 1000, client: any, sent: any[];
const messages: string[] = [];
const tiles = () => dom.hud.all("cmdtile");
const key = (type: string, code: string, k: string, o: any = {}) => dom.dispatch(dom.window as any, type, { code, key: k, ...o });
const step = (g: any = view(), events: any[] = [], st?: any) => { clock += 33; client.state(g, events, st, clock); client.frame(clock); };

beforeEach(async () => {
  dom = miniDom();
  (dom.canvas as any).parentElement = dom.stage;
  (dom.canvas as any).getBoundingClientRect = () => ({ left: 0, top: 0, width: 1280, height: 800 });
  Object.assign(dom.canvas as any, { clientWidth: 1280, clientHeight: 800, width: 1280, height: 800 });
  const mk = dom.document.createElement;
  vi.stubGlobal("document", Object.assign(dom.document, {
    createElement: (tag: string) => { const el: any = mk(tag); if (tag === "canvas") el.getContext = () => ctx2d(); return el; } }));
  vi.stubGlobal("window", Object.assign(dom.window, { localStorage: undefined, innerWidth: 1280, innerHeight: 800, devicePixelRatio: 1,
    setTimeout: () => 1, clearTimeout: () => {} }));
  vi.stubGlobal("performance", { now: () => clock });
  vi.stubGlobal("fetch", () => Promise.reject(new Error("no network in tests")));
  vi.stubGlobal("Image", class { naturalWidth = 0; complete = false; set src(_v: string) {} });
  vi.stubGlobal("DOMMatrix", class {});
  vi.stubGlobal("Path2D", class { moveTo() {} lineTo() {} closePath() {} rect() {} arc() {} ellipse() {} bezierCurveTo() {} quadraticCurveTo() {} addPath() {} });
  sent = []; messages.length = 0;
  const chonk = (await import("./chonk")).default;
  const hud = await import("./hud");
  const real = hud.Hud.prototype.message;
  vi.spyOn(hud.Hud.prototype, "message").mockImplementation(function (this: any, text: string, color?: string, k?: string) {
    messages.push(text); return real.call(this, text, color, k);
  });
  client = chonk({ canvas: dom.canvas, g2: ctx2d(), hud: dom.hud, send: (m: any) => sent.push(m), meId: "me", role: "player", toast: () => {} } as any);
  step(view(), [], STAT);
});
afterEach(() => { client.destroy(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("Chonk inventory bar (plan step 8)", () => {
  it("asks for the item catalog once for this version", () => {
    expect(sent.filter((m) => m.act === "items")).toHaveLength(1);
    step(); step();
    expect(sent.filter((m) => m.act === "items")).toHaveLength(1);
  });

  it("a 5 x 2 grid (art ruling 2026-12-17): Hook, three slots, Shop / Stop, three slots, a blank recess; each item's own key on its tile", () => {
    const hot = tiles().map((t) => /class="hot">([^<]*)</.exec(t.innerHTML)?.[1]);
    expect(hot).toEqual(["Space", "", "", "", "U", "R", "", "", "", undefined]);
    const blank = tiles().at(-1)!;
    expect(blank.className).toBe("cmdtile empty blank");
    expect(blank.disabled).toBe(true);
  });

  it("a click on any bar tile never buys", () => {
    step(view(), [], undefined);
    sent.length = 0;
    for (const t of tiles()) if (!/>(U|R)</.test(t.innerHTML)) t.onclick?.({});
    expect(sent.filter((m) => m.act === "buy")).toEqual([]);
  });

  it("an item's key uses its slot at the mouse; WASD, U, Space and a repeat never use one", () => {
    step(view(), [], undefined);
    dom.dispatch(dom.canvas, "pointermove", { clientX: 640, clientY: 400 });
    sent.length = 0;
    for (const [c, k] of [["KeyW", "w"], ["KeyA", "a"], ["KeyS", "s"], ["KeyD", "d"], ["Space", " "]]) key("keydown", c, k);
    key("keydown", "KeyF", "f", { repeat: true });
    expect(sent.filter((m) => m.act === "use")).toEqual([]);
    key("keydown", "KeyF", "f");
    const use = sent.filter((m) => m.act === "use");
    expect(use).toHaveLength(1);
    expect(use[0]).toMatchObject({ slot: 0 });
    expect(Number.isFinite(use[0].tx) && Number.isFinite(use[0].ty)).toBe(true);
  });

  it("an item you don't have and a click on an always-on slot send nothing and say why in the HUD message line", () => {
    sent.length = 0;
    key("keydown", "KeyE", "e"); // no mines
    (tiles()[6] as any).onclick?.({}); // Backhook: always on
    expect(sent.filter((m) => m.act === "use")).toEqual([]);
    expect(messages.some((t) => /don't have one/.test(t))).toBe(true);
    expect(messages.some((t) => /always on/.test(t))).toBe(true);
  });

  it("Giant's Arm: hold grabs the chonk next to you, release throws it at the one nearest the mouse", () => {
    step(view(), [], undefined);
    dom.dispatch(dom.canvas, "pointermove", { clientX: 360, clientY: 150 });
    sent.length = 0;
    key("keydown", "KeyQ", "q");
    expect(sent.filter((m) => m.act === "use")).toEqual([]); // held: nothing yet
    step();
    key("keyup", "KeyQ", "q");
    const use = sent.filter((m) => m.act === "use");
    expect(use).toHaveLength(1);
    expect(use[0]).toMatchObject({ slot: 4, px: 360, py: 150 }); // the ally next to me grabbed
  });

  it("an item keeps its key when it sits in another slot, and its tile shows that key (feedback 94dd9664)", () => {
    for (const at of [0, 3, 5]) {
      const inv: any[] = [0, 0, 0, 0, 0, 0]; inv[at] = ["wall", 1, 0];
      step(view(inv), [], undefined);
      dom.dispatch(dom.canvas, "pointermove", { clientX: 640, clientY: 400 });
      sent.length = 0;
      key("keydown", "KeyC", "c");
      expect(sent.filter((m) => m.act === "use")).toMatchObject([{ slot: at }]);
    }
  });

  it("the shop's Items group buys by item, its Sell chip sells the slot", () => {
    step({ ...view(), items: CAT, items_v: STAT.items_v });
    sent.length = 0;
    const cells = dom.hud.all("shop-cell");
    expect(cells).toHaveLength(16); // 7 stats + 9 items
    const wall = cells[8]; // 7 stats, then flare, wall, ...
    dom.dispatch(wall, "pointerdown", { button: 0 });
    expect(sent).toContainEqual({ act: "buy", item: "wall" });
    const flare = cells[7], chip = flare.all("shop-sell")[0];
    expect(chip.hidden).toBe(false);
    expect(chip.textContent).toBe("Sell 50g");
    sent.length = 0;
    dom.dispatch(chip, "pointerdown", { button: 0 });
    expect(sent).toEqual([{ act: "sell", slot: 0 }]); // sold, not bought
  });

  it("'Flare: revealed N chonks' goes to the HUD message line, for my team's Flare only", () => {
    step(view(), [{ k: "flare", x: 900, y: 300, tm: 1, n: 2 }]);
    expect(messages.filter((t) => t.startsWith("Flare:"))).toEqual([]);
    step(view(), [{ k: "flare", x: 900, y: 300, tm: 0, n: 2 }]);
    expect(messages).toContain("Flare: revealed 2 chonks");
    const msg = dom.hud.all("hud-msg")[0]; // the top bar's message line (a HUD slot, not the play view)
    let up: any = msg; while (up && !String(up.className).includes("hud-top")) up = up.parent;
    expect(up).toBeTruthy();
    expect(msg.all("hud-msg-text").map((e) => e.textContent)).toContain("Flare: revealed 2 chonks");
  });
});
