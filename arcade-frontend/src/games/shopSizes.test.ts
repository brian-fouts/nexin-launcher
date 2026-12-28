// The shop popover at every window size people play at (1024 x 600 to 1920 x 1080), in steps of 5 px of height.
// @ts-ignore: a Node builtin (vitest runs in Node)
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { miniDom, type MiniDom } from "./miniDom.fixture";
import { BUILD_SHOP as CASTLE_BUILD } from "./castleBar";
import { UPGRADE_SHOP } from "./castleLevel";
import { BUILD_SHOP as FANG_BUILD, edgeWidth } from "./fangVillage";
import { FORGE_SHOP } from "./fangSkills";
import full from "./nebulaFullRules.json";
import live from "./nebulaGarageRules.json";
import { garageDef, garageItems } from "./nebulaGarage";
import { Shop } from "./shop";
import { besideSpans, BESIDE_GAP, CELL_GAP, CELL_MIN, EDGE_CHROME, EDGE_HEAD, EDGE_PAD, EDGE_RIM, FRAME, GROUP_H, HEAD_H, MIN_W, shopDefLayout, SHOPS, TIP_H, tooltip, type ShopDef, type ShopLayout } from "./shopLogic";

const WIDTHS = [1024, 1100, 1180, 1280, 1366, 1440, 1536, 1680, 1920], PAD = 10;
/** The play view between the bars: every bar is fixed, so it is the window less 285 px (measured). */
const SIZES = WIDTHS.flatMap((w) => Array.from({ length: 97 }, (_, i) => [w, 315 + 5 * i] as const));
const F = full as any, pilot = (o: any = {}) => ({ id: 0, st: "docked", gold: 100, cls: "scout", own: ["scout"], up: [], parts: [0, 0, 0], shop: true, ...o });
const others: Record<string, ShopDef> = { ...SHOPS, castleBuild: CASTLE_BUILD, castleUpgrade: UPGRADE_SHOP, fangBuild: FANG_BUILD }; delete others["nexin-nebula"];
/** One number for many layouts (FNV-1a). */
const print = (all: ShopLayout[]) => { let n = 0x811c9dc5; for (const L of all) for (const v of [L.cols, L.rows, L.cell, L.width, L.height]) n = Math.imul(n ^ v, 0x01000193) >>> 0; return n; };

describe("Nexin Nebula's shop fits every window from 1024 x 600 to 1920 x 1080", () => {
  for (const [what, stat] of [["all six ships", F], ["a match begun with the Scout alone", live as any]] as const)
    it(`${what}: every tile in sight at a size you can read, nothing cut off, nothing to scroll`, () => {
      const def = garageDef(stat, stat === F ? Object.keys(F.classes) : []), n = def.groups!.reduce((t, g) => t + g.items.length, 0);
      for (const [w, h] of SIZES) {
        const L = shopDefLayout(def, w, h), at = `${w} x ${h}`; expect(L.fits, at).toBe(true); expect(L.cell, at).toBeGreaterThanOrEqual(CELL_MIN); expect(L.cols * L.rows, at).toBeGreaterThanOrEqual(n);
        expect(L.width, at).toBeGreaterThanOrEqual(MIN_W); expect(L.width, at).toBeLessThanOrEqual(w - 2 * PAD); expect(L.height, at).toBeLessThanOrEqual(h - 2 * PAD);
      }
    });
  it("in your dock and on your station, whatever you fly: each tile has its place and each line its room", () => {
    const def = garageDef(F, Object.keys(F.classes)), keys = def.groups!.flatMap((g) => g.items.map((i) => i.key)), room = Math.min(...SIZES.map(([w, h]) => shopDefLayout(def, w, h).width)) - 48;
    for (const st of ["docked", "flying"]) for (const cls of Object.keys(F.classes)) for (const up of [[], [cls]]) for (const gold of [0, 100, 9000]) {
      const items = garageItems(pilot({ st, cls, own: ["scout", cls], up, gold, paid: { dreadnought: 860, [F.classes[cls].guns[1]]: 150 } }), F, Object.keys(F.classes)); expect(items.map((i) => i.key)).toEqual(keys);
      for (const i of items) { const t = tooltip(i, gold); expect(t.lines.length, i.label).toBeLessThanOrEqual(3); for (const l of i.item ? t.lines.slice(0, 1) : t.lines) expect(l.length * 6.5, l).toBeLessThanOrEqual(room); if (i.item && t.lines[1]) expect(t.lines[1].length * 6.5).toBeLessThanOrEqual(2 * room); }
    }
  });
  it("where it already worked it is as it was: a row a group", () => {
    const def = garageDef(F, Object.keys(F.classes)); expect(shopDefLayout(def, 1280, 436)).toEqual({ cols: 6, rows: 3, cell: 60, width: 440, height: 414, fits: true });
    expect(shopDefLayout(def, 1024, 316)).toEqual({ cols: 10, rows: 1, cell: 76, width: 870, height: 250, fits: true, beside: true });
  });
});

describe("the other games' shops", () => {
  it("are laid out exactly as before, wherever they fitted", () => {
    const now = Object.fromEntries(Object.entries(others).map(([k, d]) => { const all = SIZES.map(([w, h]) => shopDefLayout(d, w, h)); expect(all.some((L) => L.beside), k).toBe(false); return [k, [print(all.filter((L) => L.fits && !L.compact)), all.filter((L) => !L.fits || L.compact).length]]; }));
    expect(now).toEqual(BEFORE);
  });
  it("no shop of any game is ever without a width, however small the window", () => {
    for (const [k, d] of [...Object.entries(others), ["nebula", garageDef(F, Object.keys(F.classes))] as const]) for (let w = 320; w <= 1920; w += 80) for (let h = 120; h <= 800; h += 20) {
      const L = shopDefLayout(d, w, h), n = L.compact ? Math.max(d.items.length, ...(d.groups ?? []).map((g) => g.items.length)) : d.items.length + (d.groups ?? []).reduce((t, g) => t + g.items.length, 0), at = `${k} ${w} x ${h}`;
      expect(L.width, at).toBeGreaterThanOrEqual(Math.min(MIN_W, w - 2 * PAD)); expect(L.width, at).toBeLessThanOrEqual(w - 2 * PAD); expect(L.cols * L.rows, at).toBeGreaterThanOrEqual(n); expect(L.height, at).toBeGreaterThanOrEqual(HEAD_H + CELL_MIN + 2 * FRAME + (L.compact ? 0 : TIP_H));
    }
  });
});
// taken from the code before this change (5d78391e; fangBuild with the forge as its tenth tile, VS step 20; the two Capture the Flag shops with their 96 px cards, 3e65ed4f): [every layout that fitted, how many sizes didn't]
const BEFORE = {"bling-my-grunt":[3067552577,0], "capture-the-flag":[427726323,0], "capture-the-flag-armory":[726121744,0], "chonk-sticks":[343733006,0], "castleBuild":[2798640005,45], "castleUpgrade":[3340878294,0], "fangBuild":[2337492641,0]};

describe("Of Fire and Fang on a phone held sideways (844 x 390, TP step 28)", () => {
  it("no tooltip strip, one row, every tile in sight at a size you can tap, inside the play view", () => {
    for (const d of [FANG_BUILD, FORGE_SHOP]) for (const [w, h] of [[844, 156], [844, 146], [812, 140], [896, 180]]) {
      const L = shopDefLayout(d, w, h), at = `${d.title} ${w} x ${h}`; expect(L, at).toMatchObject({ compact: true, fits: true, rows: 1 });
      expect(L.cols, at).toBe(d.items.length); expect(L.width, at).toBeLessThanOrEqual(w - 2 * PAD); expect(L.height, at).toBeLessThanOrEqual(h - 2 * PAD);
    }
    expect(shopDefLayout(FANG_BUILD, 390, 614).compact).toBeUndefined(); expect(shopDefLayout(FANG_BUILD, 1280, 566).compact).toBeUndefined(); // room for all of it
  });
});

describe("Of Fire and Fang under the site's header on a phone held sideways: on the window's bottom edge", () => {
  const BAR = 194, view = (H: number, header: boolean) => H - (header ? 50 : 0) - 40 - BAR; // the site's header, the top bar, the bottom panel
  const PHONES = [[844, 390], [740, 360], [667, 375], [932, 430], [640, 360]];
  const PLACE = [...PHONES.flatMap(([w, H]) => [[w, view(H, true)], [w, view(H, false)]])];
  it("title, close button and every tile in the window at a size you can tap, clear of the message column", () => {
    for (const d of [FANG_BUILD, FORGE_SHOP]) for (const [w, h] of PLACE) {
      const L = shopDefLayout(d, w, h, BAR), at = `${d.title} ${w} x ${h}`; expect(L.fits, at).toBe(true); expect(L.cell, at).toBeGreaterThanOrEqual(CELL_MIN);
      if (!L.edge) { expect(L.height, at).toBeLessThanOrEqual(h - 2 * PAD); continue; }
      const sizes = [d.items.length, ...(d.groups ?? []).map((g) => g.items.length)].filter(Boolean), rows = sizes.reduce((t, n) => t + Math.ceil(n / L.cols), 0); // every section at once
      expect(L.rows, at).toBe(rows); expect(L.height, at).toBeLessThanOrEqual(h + BAR - 4); // its bottom 2 px up, its top under the top bar
      expect(EDGE_CHROME + rows * L.cell + (rows - 1 + sizes.length - 1) * CELL_GAP + (sizes.length - 1) * GROUP_H, at).toBe(L.height);
      expect(L.cols * L.cell + (L.cols - 1) * CELL_GAP + 2 * FRAME, at).toBeLessThanOrEqual(L.width);
      expect(L.width, at).toBe(edgeWidth(w)); // the Village popover's width, however few tiles it has
      expect(6 + L.width, at).toBeLessThanOrEqual(w < 700 ? w - 6 : 10 + Math.min(260, w - 590) + 10 + 450 + 10);
    }
    for (const [w, H, header, edge] of [[844, 390, true, true], [740, 360, true, true], [740, 360, false, true], [844, 390, false, undefined]] as const) expect(shopDefLayout(FANG_BUILD, w, view(H, header), BAR).edge, `${w} x ${H}`).toBe(edge);
  });
  it("a window lower still: it stays inside and the grid scrolls", () => { const L = shopDefLayout(FANG_BUILD, 568, 36, BAR); expect(L).toMatchObject({ edge: true, fits: false, height: 226, width: 556 }); });
  it("upright phones, bigger windows and the other games are laid out as without a bottom edge", () => {
    for (const [w, h] of [...SIZES, [390, 614], [390, 560], [360, 500], [1280, 516], [1280, 566]]) for (const d of [...Object.values(others), FORGE_SHOP]) expect(shopDefLayout(d, w, h, BAR), `${d.title} ${w} x ${h}`).toEqual(shopDefLayout(d, w, h));
    for (const [k, d] of Object.entries(others)) if (k !== "fangBuild") for (const [w, h] of PLACE) expect(shopDefLayout(d, w, h, BAR), k).toEqual(shopDefLayout(d, w, h));
  });
  it("the numbers are hud.css's", () => {
    const css = readFileSync(new URL("./hud.css", import.meta.url), "utf8");
    expect(css).toContain(`.shop.edge { left: 6px; transform: none; padding: 0 ${FRAME - EDGE_RIM}px ${EDGE_PAD}px; }`); expect(css).toContain(`.shop.edge .shop-head { height: ${EDGE_HEAD}px; align-items: center; }`); expect(css).toContain(".shop.edge .shop-grid { justify-content: start; }");
  });
});

describe("the popover follows its layout", () => {
  let dom: MiniDom;
  beforeEach(() => { dom = miniDom(); vi.stubGlobal("document", dom.document); vi.stubGlobal("window", dom.window); vi.stubGlobal("fetch", async () => ({ ok: false, headers: { get: () => "" } })); });
  afterEach(() => vi.unstubAllGlobals());
  it("low: the groups beside each other, each tile under its heading; higher again: a row a group", () => {
    const def = garageDef(F, Object.keys(F.classes)), shop = new Shop(dom.hud as any, def, "nexin-nebula-0", () => {}), grid = (dom.hud.all("shop-grid")[0] as any).style, areas = (c: string) => dom.hud.all(c).map((e: any) => e.style.gridArea);
    expect(besideSpans([6, 1, 3])).toEqual([[1, 6], [8, 1], [10, 3]]);
    shop.fit(1024, 316, 200); expect(shop.el.style.width).toBe("870px"); expect(grid.gridTemplateColumns).toBe(`repeat(6, var(--shop-cell)) ${BESIDE_GAP}px repeat(1, var(--shop-cell)) ${BESIDE_GAP}px repeat(3, var(--shop-cell))`);
    expect(areas("shop-group")).toEqual(["1 / 1 / 2 / span 6", "1 / 8 / 2 / span 1", "1 / 10 / 2 / span 3"]); expect(areas("shop-cell")).toEqual([1, 2, 3, 4, 5, 6, 8, 10, 11, 12].map((c) => `2 / ${c}`));
    expect(12 * CELL_GAP - CELL_GAP + 10 * 76 + 2 * BESIDE_GAP + 2 * FRAME).toBe(870);
    shop.fit(1280, 436, 200); expect(shop.el.style.width).toBe("440px"); expect(grid.gridTemplateColumns).toBe("repeat(6, var(--shop-cell))"); expect([...areas("shop-group"), ...areas("shop-cell")].join("")).toBe(""); expect(grid.overflowY).toBe("");
  });
  it("two heading buttons: Build and Arm, one section at a time; with room again both, and the strip", () => {
    const got: string[] = [], shop = new Shop(dom.hud as any, FANG_BUILD, "of-fire-and-fang-build-0", (k) => got.push(k)), $ = (c: string) => dom.hud.all(c), shown = () => $("shop-cell").filter((e) => !e.hidden).length;
    shop.fit(844, 156, 194); expect($("shop-tabs")[0].hidden).toBe(false); expect($("shop-tab").map((t) => t.textContent)).toEqual(["Build", "Arm"]);
    expect($("shop-tip")[0].hidden).toBe(true); expect(shown()).toBe(10);
    $("shop-tab")[1].onclick!({} as any); expect(shown()).toBe(4); expect($("shop-tab")[1].className).toContain("on"); expect($("shop-group")[0].hidden).toBe(true);
    shop.fit(1280, 566, 194); expect($("shop-tabs")[0].hidden).toBe(true); expect($("shop-tip")[0].hidden).toBe(false); expect(shown()).toBe(14); expect($("shop-group")[0].hidden).toBe(false);
  });
  it("under the site's header: title, both sections, no buttons for them; its place on the edge, and back", () => {
    const shop = new Shop(dom.hud as any, FANG_BUILD, "of-fire-and-fang-build-0", () => {}), $ = (c: string) => dom.hud.all(c), shown = () => $("shop-cell").filter((e) => !e.hidden).length, el = shop.el as any;
    shop.fit(844, 106, 194); expect(el.className).toContain("edge"); expect(el.style.bottom).toBe("6px"); expect(shown()).toBe(14); expect($("shop-group")[0].hidden).toBe(false);
    expect($("shop-tabs")[0].hidden).toBe(true); expect($("shop-head")[0].children[0].hidden).toBe(false); expect($("shop-tip")[0].hidden).toBe(true); expect($("shop-grid")[0].style.overflowY).toBe("");
    shop.fit(844, 156, 194); expect(el.className).toContain("compact"); expect(el.className).not.toContain("edge"); expect(el.style.bottom).toBe("202px"); expect(shown()).toBe(10);
    shop.fit(1280, 566, 194); expect(el.className).not.toMatch(/edge|compact/); expect(shown()).toBe(14); expect($("shop-tip")[0].hidden).toBe(false);
  });
  it("no room for even the smallest tiles: the grid scrolls inside, and stops when there is room again", () => {
    const shop = new Shop(dom.hud as any, CASTLE_BUILD, "castle-squabble-build", () => {}), grid = (dom.hud.all("shop-grid")[0] as any).style;
    expect(shopDefLayout(CASTLE_BUILD, 700, 260).fits).toBe(false); shop.fit(700, 260, 200); expect(grid.overflowY).toBe("auto"); expect(grid.maxHeight).toBe(`${240 - HEAD_H - TIP_H - 2 * FRAME}px`); expect(parseInt(shop.el.style.width)).toBeGreaterThanOrEqual(MIN_W);
    shop.fit(1280, 436, 200); expect(grid.overflowY).toBe(""); expect(grid.maxHeight).toBe("");
  });
});
