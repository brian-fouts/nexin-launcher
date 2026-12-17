// Ice teach lines (plan docs/feedback-2026-12-17.md D10 / step 8, AD9): the level name + hint and a one-line
// explanation at the first touch of each new thing land in the bottom panel's HUD log, never over the play view.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import escapeSrc from "./escape.ts?raw";
import { miniDom, type MiniDom, type MiniEl } from "./miniDom.fixture";
import { ICE_TEACH, IceTeach, LOG_CHARS, levelLines } from "./iceTeach";
import escapeLevelText from "./escapeLevelText.fixture.json";

// The level name + hint tables of every escape game: escapeLevelText.fixture.json, written and kept current by
// arcade-backend arcade/tests/test_escape_level_text.py (the Docker test mounts only arcade-frontend). On a full checkout
// the backend source is read too and must agree with the fixture (a glob: an absent file is no load error).
const backendPy = import.meta.glob<string>(["../../../arcade-backend/arcade/games/levels.py",
  "../../../arcade-backend/arcade/games/polarmaps.py"], { query: "?raw", import: "default", eager: true });
const levelsPy = backendPy["../../../arcade-backend/arcade/games/levels.py"];
const polarPy = backendPy["../../../arcade-backend/arcade/games/polarmaps.py"];

// Python string literals of a span, adjacent literals joined ("a " "b" -> "a b"), as Python reads them
const pyStrings = (src: string) => [...src.matchAll(/"((?:[^"\\]|\\.)*)"(?:\s*"(?:[^"\\]|\\.)*")*/g)]
  .map((m) => [...m[0].matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((p) => p[1]).join(""));
const pyList = (src: string, name: string) => { // the text of `NAME = [ ... ]` (to its closing bracket at column 0)
  const at = src.indexOf(`\n${name} = [`);
  expect(at, name).toBeGreaterThan(-1);
  return src.slice(src.indexOf("\n", at + 1), src.indexOf("\n]", at));
};
const tuples = (list: string) => list.split(/\n    \(/).slice(1).map((t) => pyStrings(t.replace(/#.*$/gm, "")));
const words = (s: string) => s.trim().split(/\s+/).join(" ");
/** The level name + hint tables of every escape game, read from the backend source (the step-15 rewrite included). */
function escapeLevelTablesFromSource(levelsPy: string, polarPy: string) {
  const ice = tuples(pyList(levelsPy, "ICE_LEVELS")).map(([name, hint]) => ({ name, hint }));
  const shroom = tuples(pyList(levelsPy, "SHROOM_LEVELS")).map(([name, hint]) => ({ name, hint }));
  const names = pyStrings(polarPy.match(/^NAMES = \[(.*)\]$/m)?.[1] ?? ""), hints = pyStrings(pyList(polarPy, "HINTS"));
  return [{ game: "Ice", levels: ice }, { game: "Shroom World / Sugar Rush", levels: shroom },
    { game: "Polar", levels: hints.map((hint, k) => ({ name: names[k], hint })) }];
}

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

  it.skipIf(!levelsPy || !polarPy)("the fixture matches the backend source (full checkout only; pytest checks it too)", () => {
    expect(escapeLevelText).toEqual(escapeLevelTablesFromSource(levelsPy, polarPy));
  });

  it("every level hint of every escape game reaches the log in rows of <= 46 characters, never cut", () => {
    const tables = escapeLevelText;
    expect(tables.map((t) => t.game)).toEqual(["Ice", "Shroom World / Sugar Rush", "Polar"]);
    for (const { game, levels } of tables) {
      expect(levels.length, game).toBeGreaterThanOrEqual(5);
      levels.forEach(({ name, hint }, i) => {
        expect(name, game).toBeTruthy();
        expect(hint, `${game} ${name}: whole hint read (multi-line literals joined)`).toMatch(/[.!?]$/);
        const rows = levelLines({ i, name, hint });
        for (const r of rows) expect(r.length, `${game}: ${r}`).toBeLessThanOrEqual(LOG_CHARS);
        expect(rows.join(" "), `${game} ${name}`).toBe(words(`Level ${i + 1}: ${name} ${hint}`)); // every word, in order
      });
    }
  });

  it("a synthetic long hint (and an over-long word) wraps, nothing dropped", () => {
    const hint = "New: " + Array.from({ length: 40 }, (_, k) => `word${k}`).join(" ") + " " + "x".repeat(100) + " end.";
    const rows = levelLines({ i: 9, name: "A Very Long Level Name That Goes On And On Forever", hint });
    expect(rows.length).toBeGreaterThan(6);
    for (const r of rows) expect(r.length, r).toBeLessThanOrEqual(LOG_CHARS);
    expect(rows.join(" ").replace(/\s+/g, "")).toBe(`Level 10: A Very Long Level Name That Goes On And On Forever ${hint}`.replace(/\s+/g, ""));
  });
});

describe("escape.ts sends the level hint and teach lines to the HUD log, not a toast", () => {
  it("no c.toast for the level name or hint; levelLines and teach lines go to hud.log as teach", () => {
    expect(escapeSrc).not.toMatch(/c\.toast\(`Level/);
    expect(escapeSrc).not.toMatch(/c\.toast\(g\.lvl\.hint/);
    expect(escapeSrc).toMatch(/for \(const l of levelLines\(g\.lvl\)\) logRows\(l, "teach"\)/);
    expect(escapeSrc).toMatch(/iceTeach\.next\([^]*?\)\) logRows\(l, "teach"\)/);
  });

  it("every escape log line (all games) goes through the 46-character word wrap: hud.log only inside logRows", () => {
    expect(escapeSrc).toMatch(/const logRows = \(text: string, kind\?: string\) => \{ for \(const r of wrapLog\(text\)\) hud\.log\(r, kind\); \}/);
    expect(escapeSrc.match(/hud\.log\(/g)?.length).toBe(1);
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
