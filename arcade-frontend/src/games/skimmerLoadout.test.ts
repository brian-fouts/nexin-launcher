// Skimmer Skirmish step 7: the Loadout popover (C) and the right-click special. Owner rules: the Loadout is a popover,
// never in the ability bar; it opens only on C (or a click) while me.shop (base or dead), never by itself; Esc closes
// it; a click inside it fires nothing; each special has a strength line and a weakness line. Right click sends fire2.
// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { miniDom, type MiniDom } from "./miniDom.fixture";
import { InputSeq, LOADOUT_KEY, flaskLift, loadoutOpen, loadoutRows, specialText, wispAt } from "./skimmerLogic";

vi.mock("../audio", () => ({ play: () => {} }));
const selects: any[] = [];
const resources: any[] = [];
vi.mock("./hud", () => ({
  Hud: class {
    cameraMode = "follow";
    resources(r: unknown) { resources.push(r); } scoreboard() {} select(s: unknown) { selects.push(s); } fit() {} cameraAvailable() {} showTip() {} destroy() {}
  },
}));

const ctx = (): any => new Proxy({}, {
  get: (t: any, k) => (k in t ? t[k] : k === "createLinearGradient" || k === "createRadialGradient" ? () => ({ addColorStop() {} }) : () => {}),
  set: (t: any, k, v) => { t[k] = v; return true; },
});

const SPECIALS = {
  ricochet: { name: "bouncing beam", cd: 1.6, strength: "Hits at once and banks off ramparts.", weak: "Weak past 6 tiles." },
  seeker: { name: "homing wisp", cd: 2.6, strength: "Steers toward the enemy you aim near.", weak: "Turns too wide up close." },
  grenade: { name: "fire flask", cd: 2.8, strength: "Lobbed, bounces, bursts after 1 s.", weak: "Takes a second to burst." },
  mine: { name: "rune trap", cd: 2.5, strength: "Dropped behind you, hidden until 3 tiles.", weak: "One bolt breaks it." },
};
const IDS = ["ricochet", "seeker", "grenade", "mine"];
const grid = ["########", "#s..o.t#", "#1....2#", "########"];
const stat = { arena: "Test", tile: 32, grid, w: 256, h: 128, stands: [[48, 80], [208, 80]], base_zone: 6, capture_r: 48,
  teams: ["Ember", "Verdigris"], mana_max: 100, bolt_mana: 10, hp: 100, respawn: 5, fall: 0.6,
  causes: { bolt: { name: "arcane bolt", counter: "c" }, chasm: { name: "chasm", counter: "c" },
    ricochet: { name: "bouncing beam", counter: "Keep your distance" } },
  specials: SPECIALS, special_ids: IDS, flask_flight: 0.5, splash: 64, trap_r: 20 };
const me = (o: any = {}) => ({ id: "me", tm: 0, alive: true, rs: 0, hp: 80, mana: 60, k: 0, d: 0, c: 0, fl: -1, seq: 1, vx: 0, vy: 0,
  x: 60, y: 60, base: true, shop: true, sh: 0, sp: "ricochet", spcd: 0, ...o });
const view = (m: any, extra: any = {}) => ({ t: 590, sd: false, score: [0, 0], mercy: 3,
  s: [{ id: "me", tm: 0, x: 60, y: 60, vx: 0, vy: 0, hd: 0, a: 0, hp: 80 }], b: [], fl: [], board: [{ id: "me", n: "Me", tm: 0, k: 0, d: 0, c: 0 }],
  ev: [], bv: 1, me: m, ...extra });

let dom: MiniDom;
let client: any;
let sent: any[];
let toasts: string[];
let clock = 0;
let snapAt = 0;
const press = (key: string) => dom.dispatch(dom.window, "keydown", { key, repeat: false });
const pop = () => dom.hud.all("sk-loadout")[0];
const rows = () => dom.hud.all("sk-special");
const state = (m: any, extra: any = {}, s?: any) => { snapAt += 66; client.state(view(m, extra), [], s, snapAt); };

beforeEach(async () => {
  dom = miniDom();
  dom.document.createElement = ((tag: string) => { const e: any = new (dom.canvas.constructor as any)(tag.toUpperCase()); e.getContext = () => ctx(); return e; }) as any;
  vi.stubGlobal("document", dom.document);
  vi.stubGlobal("window", dom.window);
  vi.useFakeTimers();
  clock = 0; snapAt = 0;
  vi.stubGlobal("performance", { now: () => clock });
  sent = []; toasts = []; selects.length = 0; resources.length = 0;
  const skimmer = (await import("./skimmer")).default;
  client = skimmer({ canvas: dom.canvas, g2: ctx(), hud: dom.hud, send: (m: any) => sent.push(m), meId: "me", role: "player",
    toast: (t: string) => toasts.push(t) } as any);
  state(me(), {}, stat);
  sent = [];
});
afterEach(() => { client.destroy(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("Skimmer Loadout popover (C)", () => {
  it("exists, starts closed and never opens by itself (snapshots at base, dead, frames)", () => {
    expect(pop().hidden).toBe(true);
    for (let i = 0; i < 20; i++) { state(me({ alive: i % 2 === 0, shop: true })); client.frame(i * 16); }
    expect(pop().hidden).toBe(true);
  });

  it("C opens it at your base with one row per special, each with a strength and a weakness line", () => {
    press(LOADOUT_KEY);
    expect(pop().hidden).toBe(false);
    expect(rows().length).toBe(4);
    const r = rows()[0];
    expect(r.all("sk-name")[0].textContent).toBe("Bouncing beam");
    expect(r.all("sk-strength")[0].textContent).toContain("banks off ramparts");
    expect(r.all("sk-weak")[0].textContent).toContain("Weak past 6 tiles");
    for (const row of rows()) {
      expect(row.all("sk-strength")[0].textContent.length).toBeGreaterThan(3);
      expect(row.all("sk-weak")[0].textContent.length).toBeGreaterThan(3);
    }
    expect(r.classList.contains("max")).toBe(true); // the equipped one is marked
  });

  it("C again and Esc close it", () => {
    press("c");
    press("c");
    expect(pop().hidden).toBe(true);
    press("c");
    press("Escape");
    expect(pop().hidden).toBe(true);
  });

  it("outside the base (me.shop false) C opens nothing, sends nothing and says where it opens", () => {
    state(me({ base: false, shop: false }));
    sent = [];
    press("c");
    expect(pop().hidden).toBe(true);
    expect(sent.filter((m) => "special" in m)).toEqual([]);
    expect(toasts.join()).toContain("base");
  });

  it("closes by itself when you leave the base (closing isn't popping up)", () => {
    press("c");
    state(me({ base: false, shop: false }));
    expect(pop().hidden).toBe(true);
    state(me());
    expect(pop().hidden).toBe(true);
  });

  it("while dead it opens and a click picks next life's special", () => {
    state(me({ alive: false, shop: true }));
    press("c");
    expect(pop().hidden).toBe(false);
    dom.dispatch(rows()[3], "pointerdown", { button: 0 });
    expect(sent.filter((m) => "special" in m).map((m) => m.special)).toEqual(["mine"]);
  });

  it("a click inside the popover (left or right) fires nothing", () => {
    press("c");
    for (const button of [0, 2]) {
      dom.dispatch(rows()[1], "pointerdown", { button });
      dom.dispatch(rows()[1], "pointerup", { button });
      dom.dispatch(pop(), "pointerdown", { button });
    }
    expect(sent.some((m) => m.fire === 1 || m.fire2 === 1)).toBe(false);
    expect(sent.filter((m) => "special" in m).map((m) => m.special)).toEqual(["seeker", "seeker"]);
  });

  it("a click on the box it just closed from (Esc) is still the popover's: no shot", () => {
    const BOX = { left: 400, top: 300, width: 480, height: 300 };
    pop().getBoundingClientRect = () => BOX;
    press("c");
    press("Escape");
    dom.dispatch(dom.canvas, "pointerdown", { button: 2, clientX: 500, clientY: 400 });
    dom.dispatch(dom.canvas, "pointerdown", { button: 0, clientX: 500, clientY: 400 });
    expect(sent.some((m) => m.fire === 1 || m.fire2 === 1)).toBe(false);
  });
});

describe("Skimmer special input and HUD", () => {
  it("right click held sends fire2 (left stays the bolt)", () => {
    dom.dispatch(dom.canvas, "pointerdown", { button: 2, clientX: 100, clientY: 100 });
    expect(sent[sent.length - 1]).toMatchObject({ fire: 0, fire2: 1 });
    vi.advanceTimersByTime(60);
    expect(sent[sent.length - 1].fire2).toBe(1); // held
    dom.dispatch(dom.window, "pointerup", { button: 2 });
    expect(sent[sent.length - 1].fire2).toBe(0);
    dom.dispatch(dom.canvas, "pointerdown", { button: 0, clientX: 100, clientY: 100 });
    expect(sent[sent.length - 1]).toMatchObject({ fire: 1, fire2: 0 });
  });

  it("WASD stay movement: none of them opens the Loadout", () => {
    for (const k of ["w", "a", "s", "d"]) press(k);
    expect(pop().hidden).toBe(true);
    expect(LOADOUT_KEY).not.toMatch(/[wasd]/);
  });

  it("the HUD shows the special and its cooldown (a resource readout, not an ability-bar button)", () => {
    state(me({ spcd: 1.24 }));
    const last = resources[resources.length - 1];
    const sp = last.find((r: any) => r.key === "special");
    expect(sp.value).toBe("1.2 s");
    expect(sp.title).toContain("bouncing beam");
  });

  it("draws wisps, flasks, traps and a beam without throwing", () => {
    state(me(), { w: [[5, 80, 60, 0.3, 0]], g: [[6, 90, 60, 0.5, 0.6, 1], [7, 95, 62, 0, 0.2, 0]], m: [[8, 70, 70, 1, 1], [9, 75, 75, 0, 0]],
      ev: [{ k: "beam", pts: [60, 60, 120, 40, 160, 60], tm: 0, pid: "me" }, { k: "burst", x: 90, y: 60, tm: 1 }, { k: "nope", why: "trap" }] });
    state(me(), { w: [[5, 90, 62, 0.3, 0]] });
    for (let i = 0; i < 5; i++) { clock += 16; client.frame(snapAt + 100 + i * 16); }
    expect(toasts.join()).toContain("No rune traps");
  });

  it("the death screen names the special", () => {
    state(me({ alive: false, rs: 4, cause: { by: "Bob", bt: 1, w: "ricochet", own: false } }));
    const txt = dom.hud.children.flatMap((c: any) => [c.textContent, ...c.children.map((d: any) => d.textContent)]).join(" | ");
    expect(txt).toContain("Sunk by Bob's bouncing beam");
  });
});

describe("Skimmer special helpers", () => {
  it("InputSeq carries fire2", () => {
    const i = new InputSeq();
    expect(i.command(new Set(), 0, 0, false, true)).toMatchObject({ fire: 0, fire2: 1 });
    expect(i.command(new Set(), 0, 0, true)).toMatchObject({ fire: 1, fire2: 0 });
  });
  it("loadoutRows: server order, names capitalised, the held one marked; nothing without a table", () => {
    const r = loadoutRows(IDS, SPECIALS as any, "grenade");
    expect(r.map((x) => x.id)).toEqual(IDS);
    expect(r.map((x) => x.held)).toEqual([false, false, true, false]);
    expect(r[1]).toMatchObject({ name: "Homing wisp", cd: "2.6 s", weak: "Turns too wide up close." });
    expect(loadoutRows(undefined, undefined, "x")).toEqual([]);
  });
  it("loadoutOpen follows me.shop only; specialText; flaskLift peaks half way; wispAt flies along its heading", () => {
    expect([loadoutOpen({ shop: true }), loadoutOpen({ shop: false }), loadoutOpen(null)]).toEqual([true, false, false]);
    expect([specialText(0), specialText(2.04)]).toEqual(["ready", "2.0 s"]);
    expect(flaskLift(0.5)).toBeCloseTo(22);
    expect([flaskLift(0), flaskLift(1)]).toEqual([0, 0]);
    const o = { x: 0, y: 0 };
    wispAt([1, 10, 10, Math.PI / 2, 0], 0.1, 300, o);
    expect(o.x).toBeCloseTo(10); expect(o.y).toBeCloseTo(40);
  });
});

// tech C5 for the Loadout (shopNoAutoOpen.test.ts greps games that use `new Shop(`; this is Skimmer's own popover)
describe("Skimmer: the Loadout opens only in toggleLoadout (C5)", () => {
  const src = readFileSync(new URL("./skimmer.ts", import.meta.url), "utf8") as string;
  const body = (from: number) => {
    const open = src.indexOf("{", from);
    let depth = 0;
    for (let i = open; i < src.length; i++) {
      if (src[i] === "{") depth++;
      else if (src[i] === "}" && --depth === 0) return src.slice(open, i + 1);
    }
    throw new Error("unbalanced");
  };
  it("every loadout.open()/toggle() is inside toggleLoadout; state() and frame() never open it", () => {
    const at = src.indexOf("const toggleLoadout = ");
    expect(at).toBeGreaterThan(-1);
    const tb = body(at), tAt = src.indexOf(tb, at);
    for (const m of src.matchAll(/\bloadout[?!]?\.(open|toggle)\(/g)) expect(m.index! > tAt && m.index! < tAt + tb.length).toBe(true);
    for (const name of ["state(", "frame("]) {
      const b = body(src.indexOf(`\n    ${name}`));
      expect(b).not.toMatch(/toggleLoadout\(|loadout[?!]?\.(open|toggle)\(|=== "open"/);
    }
  });
  it("no ability-bar button for it (shell.bar is never used for the Loadout)", () => {
    expect(src).not.toMatch(/bar\.(add|update)\([^)]*loadout/i);
  });
});
