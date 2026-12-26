// Of Fire and Fang feedback 2026-12-19 step 9: select villagers and command them, Bling-style (owner 722856d7,
// 52e4abcd, 8acc6e9c, 18f97712; cto FC6-FC7): the selection model (DOM-free), one batched act per command click, the
// Ready tiles (fixed grid, +N, DOM made once, the panel never resizes), the marker (2 draw calls, no allocation a
// frame) and every line in a HUD slot, never over the view.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { miniDom, type MiniDom, type MiniEl } from "./miniDom.fixture";
import { CMD_KEYS, CMD_TARGET, FangSelection, MAX_PICK, SITE_WAITS, portraitFrame, readyCells, siteAt, buildingAt } from "./fangSelect";
import { SelectMarks } from "./fangSelectMarks";
import { KIND, type UnitRow } from "./fangLogic";
import { ORDERS, ORDER_KEYS, PICK_KEYS } from "./fangVillage";

const row = (uid: number, kind: number, x: number, y: number, hp = 100, w?: "bow" | "sword"): UnitRow =>
  ({ uid, kind, x, y, a: 0, state: 0, hp, ...(w ? { w } : {}) });
const units = [row(1, KIND.hero, 0, 0), row(2, KIND.villager, 10, 10), row(3, KIND.villager, 20, 10),
  row(4, KIND.soldier, 30, 10, 50, "sword"), row(5, KIND.vampire, 40, 10), row(6, KIND.stag, 50, 10)];
const atlas = { image: "a.png", width: 512, height: 512, frames: { settler: { x: 0, y: 0, w: 64, h: 64 }, "arm-sword": { x: 64, y: 0, w: 64, h: 64 }, "arm-bow": { x: 128, y: 0, w: 64, h: 64 } } };

describe("step 9: the selection model (DOM-free)", () => {
  it("a click selects one, shift adds and drops, a click on nothing clears, Esc-style clear", () => {
    const s = new FangSelection();
    expect(s.click(2, false)).toBe(true);
    expect([...s.ids]).toEqual([2]);
    s.click(3, true);
    expect([...s.ids].sort()).toEqual([2, 3]);
    s.click(2, true);
    expect([...s.ids]).toEqual([3]);
    s.click(4, false);
    expect([...s.ids]).toEqual([4]);
    expect(s.click(null, false)).toBe(true);
    expect(s.ids.size).toBe(0);
    expect(s.click(null, false)).toBe(false); // nothing selected: the click is the game's (no act eaten)
  });
  it("a box selects the workers and soldiers inside, projected once, never the hero, vampires or deer", () => {
    const s = new FangSelection();
    let calls = 0;
    s.box(units, (x, y) => { calls++; return [x * 10, y * 10]; }, 0, 0, 350, 200, false);
    expect([...s.ids].sort()).toEqual([2, 3, 4]);
    expect(calls).toBe(3); // only the selectable rows are projected, once each
    s.box(units, (x, y) => [x * 10, y * 10], 150, 0, 250, 200, false);
    expect([...s.ids]).toEqual([3]);
  });
  it("UD1: your followers out of earshot (no row) stay selected, in the line and on their tiles; a free one goes", () => {
    const s = new FangSelection(), row = (uid: number, kind: number, hp = 100): any => ({ uid, kind, x: 0, y: 0, a: 0, state: 0, hp });
    const all = [row(1, KIND.villager, 40), row(2, KIND.soldier), row(3, KIND.villager)], fl = [[1, 0, KIND.villager], [2, 0, 12]];
    for (const id of [1, 2, 3]) s.click(id, true);
    s.prune(all, fl);
    expect([...s.ids]).toEqual([1, 2, 3]);
    const v = s.version;
    s.prune([row(9, KIND.hero)], fl);
    expect([...s.ids].sort()).toEqual([1, 2]); // the free one is out of reach, living or fallen alike
    expect(s.version).toBe(v + 1);
    s.prune([row(9, KIND.hero)], fl);
    expect(s.version).toBe(v + 1);
    expect(s.line([row(9, KIND.hero)], fl)).toBe("1 worker, 1 soldier");
    expect(s.line([all[0]], fl)).toBe("1 worker, 1 soldier"); // one with a row, one without: each once
    const hp = new Map<number, number>();
    expect(readyCells(fl, [all[1]], s.ids, null, hp).map((c) => c.hp)).toEqual([1, 1]); // never seen: full
    readyCells(fl, all, s.ids, null, hp);
    expect(readyCells(fl, [], s.ids, null, hp).map((c) => [c.id, c.hp, c.gold])).toEqual([[1, 0.4, true], [2, 1, true]]); // as last seen
    readyCells([[2, 0, 12]], [], s.ids, null, hp);
    expect(hp.has(1)).toBe(false); // no longer yours: forgotten
    s.prune([], [[2, 0, 12]]); // his fall is known: gone from the list, and from the selection
    expect([...s.ids]).toEqual([2]);
  });

  it("UD1: an older server's list (two numbers) and rows still read", () => {
    const s = new FangSelection(), row = (uid: number, kind: number): any => ({ uid, kind, x: 0, y: 0, a: 0, state: 0, hp: 70 });
    s.click(1, true); s.click(2, true);
    const units = [row(1, KIND.villager), row(2, KIND.soldier)], fl = [[1, 0], [2, 1]];
    s.prune(units, fl);
    expect(s.line(units, fl)).toBe("1 worker, 1 soldier");
    expect(readyCells(fl, units, s.ids, null).map((c) => [c.hp, c.label])).toEqual([[0.7, "Ready"], [0.7, "Building"]]);
    s.prune([units[0]]); // no list at all: as before
    expect([...s.ids]).toEqual([1]);
  });

  it(`holds at most ${MAX_PICK} (the server's ids per act) and prunes the fallen per view`, () => {
    const many = Array.from({ length: 30 }, (_, i) => row(100 + i, KIND.villager, i, 0));
    const s = new FangSelection();
    s.box(many, (x, y) => [x, y], -1, -1, 100, 100, false);
    expect(s.ids.size).toBe(MAX_PICK);
    const v = s.version;
    s.prune(many);
    expect(s.version).toBe(v); // nothing gone: no change
    s.prune(many.slice(0, 5));
    expect(s.ids.size).toBe(5);
  });
  it("command -> target -> one batched act for the whole selection (FC1)", () => {
    const s = new FangSelection();
    s.box(units, (x, y) => [x, y], 0, 0, 100, 100, false);
    expect(s.act("follow")).toEqual({ t: "follow", v: [2, 3, 4] });
    expect(s.act("unfollow")).toEqual({ t: "unfollow", v: [2, 3, 4] });
    s.pending = "gather";
    expect(s.target([12.34, 56.78], () => null)).toEqual({ t: "cmd", v: [2, 3, 4], c: "gather", tgt: { x: 12.3, y: 56.8 } });
    expect(s.pending).toBe(null);
    s.pending = "build";
    expect(s.target([1, 1], () => null)).toBe(null); // no site under the click: nothing sent, still waiting
    expect(s.pending).toBe("build");
    expect(s.target([1, 1], () => 77)).toEqual({ t: "cmd", v: [2, 3, 4], c: "build", tgt: { id: 77 } });
    s.pending = "teardown"; // step 12: names the building under the click, built or not
    expect(s.target([1, 1], () => null, () => null)).toBe(null);
    expect(s.pending).toBe("teardown");
    expect(s.target([1, 1], () => null, () => 9)).toEqual({ t: "cmd", v: [2, 3, 4], c: "teardown", tgt: { id: 9 } });
    s.pending = "guard";
    expect(s.target([5, 6], () => null)?.tgt).toEqual({ x: 5, y: 6 });
    expect(new FangSelection().target([1, 1], () => 1)).toBe(null);
  });
  it("siteAt names any unfinished site under the click, not a finished building", () => {
    const rows = [{ bid: 7, stage: 1, x0: 0, y0: 0, x1: 4, y1: 1 }, { bid: 8, stage: 3, x0: 10, y0: 0, x1: 14, y1: 1 }];
    expect(siteAt(rows, 2, 1.3)).toBe(7);
    expect(siteAt(rows, 12, 0.5)).toBe(null);
    expect(buildingAt(rows, 12, 0.5)).toBe(8); // step 12: tear down takes built ones too
    expect(buildingAt(rows, 30, 30)).toBe(null);
  });
  it("the selection line names workers and soldiers", () => {
    const s = new FangSelection();
    s.box(units, (x, y) => [x, y], 0, 0, 100, 100, false);
    expect(s.line(units)).toBe("2 workers, 1 soldier");
    expect(new FangSelection().line(units)).toBe(null);
  });
  it("command keys: never W/A/S/D, B, R, Esc; F/H/G/T/E keep their old meaning, Y guards, C the forge, Z free (VS)", () => {
    for (const k of ["w", "a", "s", "d", "b", "r", "escape", "q", "i", "x", ...Object.keys(PICK_KEYS)]) expect(CMD_KEYS[k]).toBeUndefined();
    expect(CMD_KEYS).toMatchObject({ f: "follow", h: "unfollow", g: "gather", t: "hunt", e: "build", y: "guard", k: "teardown", c: "forge", z: "free" });
    expect(ORDER_KEYS.k).toBe("teardown");
    expect(ORDER_KEYS.y).toBe("guard");
    expect(ORDERS.find((o) => o.key === "hold")!.label).toBe("Unfollow"); // the owner's word (8acc6e9c)
  });
});

describe("step 9: Ready tiles", () => {
  it("one cell per follower in joining order, a portrait from the atlas, Ready / Building, the selected brass-edged", () => {
    const cells = readyCells([[3, 0], [4, 1], [2, 0]], units, new Set([4]), atlas as any);
    expect(cells.map((c) => [c.id, c.label, c.icon, !!c.gold])).toEqual([[3, "Ready", "settler", false], [4, "Building", "arm-sword", true], [2, "Ready", "settler", false]]);
    expect(cells[1].hp).toBe(0.5);
    expect(cells[0].sprite?.image).toBe("a.png");
    expect(readyCells([], units, new Set(), atlas as any)).toEqual([]);
  });
  it("the artist's portrait frames win once baked (girl / man / soldier per weapon)", () => {
    const a = { ...atlas, frames: { ...atlas.frames, "portrait-worker-girl": { x: 0, y: 64, w: 64, h: 64 }, "portrait-soldier-sword": { x: 64, y: 64, w: 64, h: 64 } } };
    expect(portraitFrame({ uid: 3, kind: KIND.villager }, a as any)).toBe("portrait-worker-girl");
    expect(portraitFrame({ uid: 2, kind: KIND.villager }, a as any)).toBe("settler"); // no man portrait yet
    expect(portraitFrame({ uid: 4, kind: KIND.soldier, w: "sword" }, a as any)).toBe("portrait-soldier-sword");
    expect(portraitFrame({ uid: 4, kind: KIND.soldier }, null)).toBe(null);
  });
});

describe("step 9: HUD slots (DOM)", () => {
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
    hud = new Hud({ canvas: dom.canvas, g2: {} as any, hud: dom.hud, send: () => {}, meId: "p1", role: "player", toast: () => {} } as any, { game: "of-fire-and-fang" });
    hud.fit();
  });
  afterEach(() => { hud.destroy(); vi.unstubAllGlobals(); vi.resetModules(); });

  it("Ready tiles: a fixed grid in the bottom panel's board, +N past it, cells reused, the panel never resizes (0, 1, 20)", () => {
    const h0 = hud.bottomH;
    const fl = (n: number) => Array.from({ length: n }, (_, i) => [10 + i, 0]);
    const many = Array.from({ length: 20 }, (_, i) => row(10 + i, KIND.villager, i, 0));
    hud.units(readyCells(fl(1), many, new Set(), atlas as any), () => {});
    hud.fit();
    const one = dom.hud.all("hud-unit");
    expect(one.length).toBe(1);
    expect(within(one[0], "hud-board") && within(one[0], "hud-bottom")).toBe(true);
    expect(one[0].children[2].textContent).toBe("Ready");
    expect(one[0].classList.contains("ready")).toBe(true); // art 14: the brass frame + bone plate
    expect(hud.bottomH).toBe(h0);
    hud.units(readyCells(fl(20), many, new Set([11]), atlas as any), () => {});
    hud.fit();
    const all = dom.hud.all("hud-unit");
    expect(all[0]).toBe(one[0]); // FC7: the same element, rewritten
    expect(all.length).toBeLessThanOrEqual(20);
    if (all.length < 20) { // art 14: the "+N" tile is a 52 px tile of the same grid
      expect(all.at(-1)!.textContent).toMatch(/^\+\d+$/);
      expect(all.at(-1)!.classList.contains("labelled")).toBe(true);
    }
    expect(dom.hud.all("hud-board")[0].classList.contains("tiles52")).toBe(true);
    expect(all[1].classList.contains("gold")).toBe(true);
    expect(hud.bottomH).toBe(h0);
    const w = hud.writes.board;
    hud.units(readyCells(fl(20), many, new Set([11]), atlas as any), () => {});
    expect(hud.writes.board).toBe(w); // the same picture: no write
    hud.units(null);
    hud.fit();
    expect(dom.hud.all("hud-unit").length).toBe(0);
    expect(hud.bottomH).toBe(h0);
  });
  it("the waiting command's line and the site-waits line land in the hint slot; the selection in the status box", async () => {
    const { FangHud, SELECTED_TEXT } = await import("./fangHud");
    const { villageOf } = await import("./fangVillage");
    const ui = new FangHud(hud);
    for (const t of [CMD_TARGET.gather, CMD_TARGET.build, SITE_WAITS]) {
      ui.hint(t);
      const el = dom.hud.all("hud-hint")[0];
      expect(el.textContent).toBe(t);
      expect(within(el, "hud-bottom")).toBe(true);
    }
    ui.status("ready", "ready", { side: 0, hp: 80, max: 80, alive: true, fol: 1 }, ["Humans", "Vampires"], villageOf([1, 1, 1, 1, 8, 20, 0, 0, 0]), null, "2 workers");
    expect((hud.bar as any).statusHtml).toContain("Selected: 2 workers");
    expect((hud.bar as any).statusHtml).toContain(SELECTED_TEXT.slice(0, 20));
    expect(within(dom.hud.all("cmdbar-status")[0], "hud-bottom")).toBe(true);
  });
});

describe("step 9: the selection marker (FC6)", () => {
  it("2 draw calls, one instance per selected unit, the same buffers every frame", () => {
    const m = new SelectMarks();
    expect(m.group.children.length).toBe(2);
    const bufR = m.rings.instanceMatrix.array, bufH = m.heads.instanceMatrix.array;
    const ids = new Set([2, 4]);
    expect(m.update(units, ids, 0.5, () => 1)).toBe(2);
    expect(m.rings.count).toBe(2);
    expect(m.update(units, ids, 0.6, () => 1, () => ({ ox: 0.5, oy: 0 }))).toBe(2);
    expect(m.rings.instanceMatrix.array).toBe(bufR);
    expect(m.heads.instanceMatrix.array).toBe(bufH);
    expect(m.update(units, new Set(), 0.7, () => 1)).toBe(0);
    expect(m.group.visible).toBe(false);
    m.dispose();
  });
});

describe("step 9: the tile grid leaves the board room", () => {
  it("both sides' tiles fit 6 x 2 and their names fit a 70 px tile; the board holds Ready tiles from 1024 px", async () => {
    const { freeWidthGrid, nameFits, nameW, LEFT_W } = await import("./commandBarLogic");
    const { boardLayout, unitCapacity, LABEL_CELL } = await import("./hudLogic");
    const { FANG_GRID } = await import("./fangSelect");
    const { ROW_H } = await import("./commandBarLogic");
    expect(ORDERS.length + 2).toBeLessThanOrEqual(FANG_GRID.cols * FANG_GRID.rows); // Build + orders + Strike
    for (const o of ORDERS) expect(nameFits(o.label, 6.8, nameW(FANG_GRID.tile))).toBe(true);
    for (const w of [1024, 1280, 1920]) {
      const fit = boardLayout(freeWidthGrid(w, LEFT_W, FANG_GRID), ROW_H);
      // art 14: 52 px tiles, two rows; past capacity the last tile is "+N" (20 followers fit whole from 1920 px)
      expect(unitCapacity(fit, ROW_H, LABEL_CELL.w, LABEL_CELL.h)).toBeGreaterThanOrEqual(w >= 1920 ? 20 : w >= 1280 ? 16 : 6);
    }
  });
});

describe("art 14: the HUD look fixes", () => {
  it("Ready tiles are 52 px; Ready is a brass frame and a bone plate; no green on a Ready tile", async () => {
    const { LABEL_CELL } = await import("./hudLogic");
    expect(LABEL_CELL).toEqual({ w: 52, h: 52 });
    // @ts-ignore: a Node builtin (vitest runs in Node)
    const { readFileSync } = await import("node:fs");
    const css: string = readFileSync(new URL("./hud.css", import.meta.url), "utf8");
    const rules = css.split("\n").filter((l: string) => l.includes(".hud-unit.labelled"));
    expect(rules.some((l: string) => /\.labelled\.ready \{[^}]*border-color: var\(--hud-brass\)/.test(l))).toBe(true);
    expect(rules.some((l: string) => /\.labelled\.ready b \{[^}]*background: #c9c0a8/.test(l))).toBe(true);
    expect(rules.some((l: string) => /\.labelled i \{[^}]*background: var\(--hud-brass\)/.test(l))).toBe(true); // health bar: brass, not green
    expect(rules.join(" ")).not.toMatch(/#51cf66|green/i);
    // the grid packs 52 px columns from the left, over commandBar's inline scoreboard columns
    expect(css).toMatch(/\.hud-board\.units\.tiles52 \{[^}]*grid-template-columns: repeat\(auto-fill, 52px\) !important;[^}]*justify-content: start/);
  });
  it("the selection ring is bone #c9c0a8, not white", async () => {
    const { MARK_BONE } = await import("./fangSelectMarks");
    expect(MARK_BONE).toBe(0xc9c0a8);
  });
});
