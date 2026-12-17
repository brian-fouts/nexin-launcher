// Ice teach lines (plan docs/feedback-2026-12-17.md D10 / step 8, AD9): the level name + hint and a one-line
// explanation at the first touch of each new thing land in the bottom panel's HUD log, never over the play view.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import escapeSrc from "./escape.ts?raw";
import { miniDom, type MiniDom, type MiniEl } from "./miniDom.fixture";
import { ICE_TEACH, IceTeach, LOG_CHARS, levelLines, wrapLog } from "./iceTeach";
import levelsPy from "../../../arcade-backend/arcade/games/levels.py?raw";

const T = 32;
// a little lake: plain ice, then mirror, fast, black ice, a portal and a milestone in a row
const MAP = ["#######", "#S.mfu#", "#TM...#", "#######"];
const tileAt = (x: number, y: number) => MAP[Math.floor(y / T)]?.[Math.floor(x / T)];
const at = (c: number, r: number, extra: object = {}) => ({ x: (c + .5) * T, y: (r + .5) * T, al: true, ...extra });
const RULES = { boost: true, skates: "fm" };

describe("IceTeach: each new thing explained once, at first touch", () => {
  it("the snow rule first, then each surface/object the first time you're on it, never twice", () => {
    const t = new IceTeach();
    expect(t.next(at(1, 1), tileAt, RULES)).toEqual([...ICE_TEACH.snow]); // on the start pad
    expect(t.next(at(2, 1, { ice: true }), tileAt, RULES)).toEqual([...ICE_TEACH.boost]);
    expect(t.next(at(3, 1, { ice: true }), tileAt, RULES)).toEqual([...ICE_TEACH.m]);
    expect(t.next(at(3, 1, { ice: true }), tileAt, RULES)).toEqual([]);
    expect(t.next(at(4, 1, { ice: true }), tileAt, RULES)).toEqual([...ICE_TEACH.f]);
    expect(t.next(at(5, 1, { ice: true }), tileAt, RULES)).toEqual([...ICE_TEACH.u]);
    expect(t.next(at(1, 2), tileAt, RULES)).toEqual([...ICE_TEACH.T]);
    expect(t.next(at(2, 2, { sk: true }), tileAt, RULES)).toEqual([...ICE_TEACH.M, ...ICE_TEACH.skates]);
    for (const [c, r] of [[3, 1], [4, 1], [5, 1], [1, 2], [2, 2]]) expect(t.next(at(c, r, { ice: true, sk: true }), tileAt, RULES)).toEqual([]);
  });

  it("nothing for a downed player or a spectator but the snow rule; no boost/skates lines without those rules", () => {
    const t = new IceTeach();
    expect(t.next(at(3, 1, { al: false }), tileAt, RULES)).toEqual([...ICE_TEACH.snow]);
    expect(t.next(undefined, tileAt, RULES)).toEqual([]);
    expect(t.next(at(2, 1, { ice: true, sk: true }), tileAt, {})).toEqual([]);
  });

  it("level lines: the name, then the hint", () => {
    expect(levelLines({ i: 1, name: "Zig and Zag", hint: "New: skates." })).toEqual(["Level 2: Zig and Zag", "New: skates."]);
    expect(levelLines({ i: 0, name: "Bunny Slope" })).toEqual(["Level 1: Bunny Slope"]);
    expect(levelLines({ i: 0, name: "Bunny Slope", hint: "On ice you never stop: click (or WASD) to choose where you face." }))
      .toEqual(["Level 1: Bunny Slope", "On ice you never stop: click (or WASD) to", "choose where you face."]);
  });

  it("every teach row is <= 46 characters (a log row shows ~46; art-director step 8 fix)", () => {
    expect(LOG_CHARS).toBe(46);
    for (const rows of Object.values(ICE_TEACH)) for (const l of rows) expect(l.length, l).toBeLessThanOrEqual(46);
  });

  it("every level hint reaches the log in rows of <= 46 characters, words kept whole and in order", () => {
    const hints = [...levelsPy.matchAll(/\(\d+, "([^"]+)", "([^"]+)"/g)].map((m) => ({ name: m[1], hint: m[2] }));
    expect(hints.length).toBeGreaterThanOrEqual(6); // Ice and Shroom World level tables
    hints.forEach(({ name, hint }, i) => {
      const rows = levelLines({ i, name, hint });
      for (const r of rows) expect(r.length, r).toBeLessThanOrEqual(46);
      expect(rows.slice(1).join(" ")).toBe(hint.trim().split(/\s+/).join(" ")); // (a hint split over Python lines: its first part)
    });
    const long = "x".repeat(100);
    expect(wrapLog(`a ${long} b`).every((r) => r.length <= 46)).toBe(true);
  });
});

describe("escape.ts sends the level hint and teach lines to the HUD log, not a toast", () => {
  it("no c.toast for the level name or hint; levelLines and teach lines go to hud.log as teach", () => {
    expect(escapeSrc).not.toMatch(/c\.toast\(`Level/);
    expect(escapeSrc).not.toMatch(/c\.toast\(g\.lvl\.hint/);
    expect(escapeSrc).toMatch(/for \(const l of levelLines\(g\.lvl\)\) hud\.log\(l, "teach"\)/);
    expect(escapeSrc).toMatch(/iceTeach\.next\([^]*?\)\) hud\.log\(l, "teach"\)/);
  });
});

describe("teach lines land in the bottom panel's log element (play area stays clear)", () => {
  let dom: MiniDom, hud: any;
  const within = (el: MiniEl, cls: string) => { for (let n: MiniEl | null = el; n; n = n.parent) if (n.classList.contains(cls)) return true; return false; };

  beforeEach(async () => {
    dom = miniDom();
    (dom.document as any).querySelector = () => null;
    (dom.canvas as any).parentElement = dom.stage;
    vi.stubGlobal("document", dom.document);
    vi.stubGlobal("window", Object.assign(dom.window, { localStorage: undefined, innerWidth: 1280, setTimeout: () => 1 }));
    vi.stubGlobal("performance", { now: () => 1000 });
    const { Hud } = await import("./hud");
    hud = new Hud({ canvas: dom.canvas, g2: {} as any, hud: dom.hud, send: () => {}, meId: "p1", role: "player", toast: () => {} } as any,
      { game: "escape", log: true, camera: "follow", onStop: () => {} });
    hud.fit();
  });
  afterEach(() => { hud.destroy(); vi.unstubAllGlobals(); vi.resetModules(); });

  it("the level name, hint and a first-touch line are rows of .hud-log in .hud-bottom, not the top line or the stage", () => {
    for (const l of levelLines({ i: 1, name: "Zig and Zag", hint: "New: purple MIRROR ice." })) hud.log(l, "teach");
    const t = new IceTeach();
    t.next(undefined, tileAt, RULES); // the snow rule went out earlier
    for (const l of t.next(at(3, 1, { ice: true }), tileAt, { skates: "fm" })) hud.log(l, "teach");
    const texts = dom.hud.all("hud-log-text");
    const shown = texts.map((t) => t.textContent);
    for (const want of ["Level 2: Zig and Zag", "New: purple MIRROR ice.", ...ICE_TEACH.m]) {
      const el = texts[shown.indexOf(want)];
      expect(el, want).toBeTruthy();
      expect(within(el, "hud-log")).toBe(true);
      expect(within(el, "hud-bottom")).toBe(true);
      expect(within(el, "hud-top")).toBe(false);
    }
    expect(dom.hud.all("hud-log-row").filter((r) => r.classList.contains("teach")).length).toBeGreaterThanOrEqual(4);
    expect(dom.hud.all("hud-msg-text").every((t) => t.textContent === "")).toBe(true); // not on the top message line
    expect(dom.stage.children.filter((c: MiniEl) => c !== dom.canvas && c !== dom.hud)).toEqual([]); // nothing over the play view
  });
});
