// Feedback 3b0742a7 (plan docs/arcade/chonk-sticks.md step 1; CTO CH1-CH3 + hud-messages.md V1-V3; art-director
// AD2-AD3): "the messages about who is getting hooked live in the hud". The real chonk client with the real shared Hud
// in a tiny DOM: every maxed/walk-to-stall line lands in the top bar's message line (never ctx.toast); kill,
// headshot and snack lines (things that happened) land in the bottom panel's log (feedback 2026-12-17 step 2), never
// on the top line; hostile names stay text, the Hook tile is 🪝 and cools with <= 21 style writes per cooldown.
// (Score, board, respawn status and the V3 label grep: hudOverlays.test.ts.)
// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { miniDom, type MiniDom, type MiniEl } from "./miniDom.fixture";
import { SHOP } from "./chonkShopLogic";
import { chonkHook } from "./chonkHudLogic";
import { CHONK_RULES_V } from "./chonkStateLogic";

vi.mock("../audio", () => ({ play: () => {} }));
vi.mock("./chonkOrcs", () => ({ ChonkOrcs: class { thrown() {} died() {} dispose() {} ready() { return false; } } }));

/** The hook's cooldown after a throw in s (arcade-backend chonk.py HOOK_CD). */
const HOOK_CD = 2.6;
const EVIL = "<img src=x onerror=alert(1)>";
const levels = Array.from({ length: 21 }, (_, lv) => `lv ${lv}`);
const STAT = { shops: [[0, 420, 36, 60], [444, 420, 36, 60]], price: 100, max: 20,
  stats: Object.fromEntries(SHOP.items.map((i) => [i.key, { label: i.key, levels }])) };
// the wire's blocks (chonkStateLogic keepBlocks): roster [id, name, bank, colour], board [id, kills, deaths, level, bought]
const roster = [["me", "Ann", 0, 1], ["foe", EVIL, 1, 2]];
const board = [["me", 2, 1, 0, 0], ["foe", 1, 2, 0, 0]];
const view = (me: Record<string, unknown> = {}) => ({
  w: 480, h: 480, river: [200, 280], rocks: [], hooks: [], score: [2, 1], limit: 15, roster, board,
  chonks: [{ id: "me", tm: 0, x: 50, y: 50, r: 20, hp: 100 }],
  me: { id: "me", tm: 0, shop: false, gold: 100, up: {}, alive: true, cd: 0, respawn: 0, ...me },
});
const kill = { k: "kill", x: 1, y: 1, kid: "foe", vid: "me", by: EVIL, v: "Ann", tm: 1, share: 100, cb: 1, bounty: 20 };

let dom: MiniDom, client: any, toasts: string[], clock = 1000;
const state = (g: any, events: any[] = [], st?: unknown) => { clock += 16; client.state(g, events, st, clock); };
const top = () => dom.hud.all("hud-top")[0];
const bottom = () => dom.hud.all("hud-bottom")[0];
const msgLine = () => dom.hud.all("hud-msg-line").filter((l) => l.classList.contains("on"));
/** The log's rows that hold a line, oldest first (age class a4 .. a0). */
const logRows = () => [4, 3, 2, 1, 0].map((a) => dom.hud.all("hud-log-row").find((r) => r.classList.contains(`a${a}`))!)
  .filter((r) => r && r.title);
const inside = (el: MiniEl, root: MiniEl) => { for (let n: MiniEl | null = el; n; n = n.parent) if (n === root) return true; return false; };

beforeEach(async () => {
  dom = miniDom();
  (dom.canvas as any).parentElement = dom.stage;
  vi.stubGlobal("document", dom.document);
  vi.stubGlobal("window", Object.assign(dom.window, { localStorage: undefined, innerWidth: 1280, setTimeout: () => 1, clearTimeout: () => {} }));
  vi.stubGlobal("performance", { now: () => clock });
  vi.useFakeTimers();
  toasts = [];
  const chonk = (await import("./chonk")).default;
  client = chonk({ canvas: dom.canvas, g2: {}, hud: dom.hud, send: () => {}, meId: "me", role: "player",
    toast: (t: string) => toasts.push(t) } as any);
  state(view(), [], STAT);
});
afterEach(() => { client.destroy(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("Chonk: hook messages in the HUD (feedback 3b0742a7)", () => {
  it.each([
    ["kill", kill, /got you/, "warn"],
    ["headshot", { k: "headshot", x: 1, y: 1, by: "Bo", v: "Cy" }, /Bo/, ""],
    ["snack", { k: "snack", who: "Bo", kind: "speed" }, /Bo grabbed speed/, ""],
  ])("a %s line lands in the bottom panel's log, never on the top line or ctx.toast", (_k, e, text, kind) => {
    state(view(), [e]);
    const rows = logRows();
    expect(rows).toHaveLength(1);
    expect(rows[0].title).toMatch(text);
    expect(rows[0].className).toBe(`hud-log-row a0${kind ? ` ${kind}` : " normal"}`);
    expect(inside(rows[0], bottom())).toBe(true);
    expect(msgLine()).toHaveLength(0);
    expect(toasts).toEqual([]);
  });

  it.each([
    ["maxed", { k: "buy", pid: "x", who: "Bo", slot: SHOP.items[0].key, lv: 20 }, /Bo maxed/],
    ["mine refusal (step 16)", { k: "nouse", why: "Too far: mines go within 250 of you." }, /Too far/],
    ["Wall-cut save", { k: "save", x: 1, y: 1, v: "Cy", by: "Bo", cut: 1 }, /SAVED.*Bo's Wall.*Cy/],
    ["deny (c895240d)", { k: "kill", x: 1, y: 1, kid: "x", vid: "y", by: "Bo", v: "Cy", how: "deny", tk: 1 }, /^Denied! Bo denied Cy$/],
  ])("a %s line lands in the top bar's message line, never ctx.toast", (_k, e, text) => {
    state(view(), [e]);
    const on = msgLine();
    expect(on).toHaveLength(1);
    expect(on[0].title).toMatch(text);
    expect(inside(on[0], top())).toBe(true);
    expect(toasts).toEqual([]);
  });

  it("CH3/G2: a burst of 20 kills in one second: 4 log lines at once (the rest wait), 5 row nodes, hostile names plain text", () => {
    for (let i = 0; i < 20; i++) state(view(), [{ ...kill, by: `${EVIL}${i}` }]);
    expect(logRows().map((r) => r.children[0].textContent)).toEqual([0, 1, 2, 3].map((i) => `${EVIL}${i} got you`)); // textContent
    expect(dom.hud.all("hud-log-row")).toHaveLength(5);
    for (const r of dom.hud.all("hud-log-row")) expect(r.innerHTML).toBe("");
    expect(msgLine()).toHaveLength(0);
  });

  it("step 3a (HC12): a server on newer rules shows the reload notice in the top bar's message line; same rules: none", () => {
    expect(msgLine()).toHaveLength(0); // (the first view carried no rules_v)
    state({ ...view(), rules_v: CHONK_RULES_V }, []);
    expect(msgLine()).toHaveLength(0);
    state({ ...view(), rules_v: CHONK_RULES_V + 1 }, []);
    const on = msgLine();
    expect(on).toHaveLength(1);
    expect(on[0].title).toMatch(/updated: reload/);
    expect(inside(on[0], top())).toBe(true);
    expect(toasts).toEqual([]);
  });

  it("the walk-to-stall line goes to the message line too", () => {
    dom.dispatch(dom.canvas, "keydown", { key: SHOP.key });
    expect(msgLine()[0].title).toMatch(/Walk up to your shop/);
    expect(toasts).toEqual([]);
  });

  it("AD2: the Hook tile is 🪝 on Space in the bottom panel", () => {
    const tile = dom.hud.all("cmdtile").find((t) => t.innerHTML.includes("Hook"))!;
    expect(tile.innerHTML).toContain("🪝");
    expect(tile.innerHTML).toContain("Space");
    expect(inside(tile, bottom())).toBe(true);
  });
});

describe("Chonk: the Hook tile's writes (CH2, AD3)", () => {
  it("one full HOOK_CD at 60 fps: <= 21 style writes; 100 ready frames: 0 writes; ready = the shared class only", async () => {
    const { Hud } = await import("./hud");
    const hud = new Hud({ canvas: dom.canvas, g2: {}, hud: dom.hud, send: () => {}, meId: "me", role: "player", toast: () => {} } as any,
      { game: "test" });
    hud.setTiles([{ key: "hook", hot: "Space", label: "Hook", icon: "🪝", desc: "", onClick: () => {} }]);
    const tile = hud.bar.tileEl("hook")!;
    const cost = { textContent: "" };
    (tile as any).querySelector = () => cost; // (miniDom has no selectors: the tile's cost line)
    let styles = 0; // the sweep child's transform writes (CTO D7: a child layer, no custom property)
    const sweep = (tile as any).all("sweep")[0];
    Object.defineProperty(sweep.style, "transform", { set: () => { styles++; }, get: () => "" });
    let max = 0, t = 0;
    for (let i = 0; i <= HOOK_CD * 60; i++) {
      const me = { alive: true, cd: Math.max(0, HOOK_CD - i / 60) };
      max = me.cd > 0 ? Math.max(max, me.cd) : 0;
      hud.bar.update("hook", chonkHook(me, max), t += 1000 / 60);
    }
    expect(styles).toBeGreaterThan(0);
    expect(styles).toBeLessThanOrEqual(21);
    expect(tile.className).toBe("cmdtile ready"); // AD3: the shared ready style, nothing extra
    const w = hud.bar.tileWrites.get("hook");
    for (let i = 0; i < 100; i++) hud.bar.update("hook", chonkHook({ alive: true, cd: 0 }, 0), t += 1000 / 60);
    expect(hud.bar.tileWrites.get("hook")).toBe(w);
    hud.destroy();
  });
});

describe("Chonk: no toasts, ⚔ for kills (grep)", () => {
  it("step 3e: a Wall cut's SAVED goes to the HUD message line only, never the map's text fx", () => {
    const src = readFileSync(new URL("./chonk.ts", import.meta.url), "utf8") as string;
    const save = src.slice(src.indexOf('e.k === "save"'), src.indexOf('e.k === "snack"'));
    expect(save).toMatch(/if \(e\.cut\) shell\.message\(wallSaveText\(e\)/);
    expect(save).toMatch(/else if \(hasSpot\(e\)\) fx\.push/); // (only the other saves keep their map text, when the spot is seen: C47)
  });
  const src = readFileSync(new URL("./chonk.ts", import.meta.url), "utf8") as string;
  it("no ctx.toast left; kills/deaths counter is ⚔, the 🪝 is the Hook tile's", () => {
    expect(src).not.toMatch(/c\.toast\(/);
  });
  it("at your stall the U: shop cue is in the HUD only: the canvas label stack never draws it", () => {
    const fn = src.slice(src.indexOf("const drawMyLabels"), src.indexOf("return {", src.indexOf("const drawMyLabels")));
    expect(fn).toContain("labelStack(");
    expect(fn).not.toMatch(/\bCUE\b|atStall/);
    expect(src.match(/\bCUE\b/g)).toHaveLength(2); // the constant and the status box's cue (chonkStatus) only
    expect(src).toMatch(/key: "kills", icon: "⚔"/);
    expect(src).toMatch(/key: "hook", hot: "Space", label: "Hook", icon: "🪝"/);
  });
});
