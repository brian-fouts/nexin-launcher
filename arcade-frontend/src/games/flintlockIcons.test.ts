// Capture the Flag's pictures and shop cards (plan flintlock-flags.md 2026-12-28 step 3 e, e2, h; tech CH3/CH4).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import css from "./hud.css?raw";
import { flintArmoryItems, flintSupplyItems, type Static } from "./flintlockLogic";
import { miniDom, type MiniDom } from "./miniDom.fixture";
import { CARD, SHOPS, shopDefLayout, spriteCss, type Atlas } from "./shopLogic";

const ATLAS: Atlas = { image: "shop-1.png", width: 640, height: 480, frames: { musket: { x: 0, y: 0, w: 160, h: 112 }, bomb: { x: 160, y: 160, w: 160, h: 160 } } };
const ST = { swap_lock: 0,
  gadgets: { bomb: { name: "Powder bomb", desc: "Boom.", cost: 15 }, tar: { name: "Tar bomb", desc: "", cost: 10 }, keg: { name: "Powder keg", desc: "", cost: 30 }, mantlet: { name: "Mantlet", desc: "", cost: 20 }, tonic: { name: "Healing tonic", desc: "", cost: 12 } },
  guns: { musket: { name: "Long musket", desc: "Far.", role: "Sniper: far" }, blunderbuss: { name: "Blunderbuss", desc: "", role: "Shotgun: close" }, volley: { name: "Volley gun", desc: "", role: "Rapid fire: mid" }, mortar: { name: "Mortar gun", desc: "", role: "Lobs over walls" } } } as unknown as Static;

let dom: MiniDom;
beforeEach(() => { vi.resetModules(); dom = miniDom(); vi.stubGlobal("document", dom.document); vi.stubGlobal("window", dom.window); });
afterEach(() => vi.unstubAllGlobals());

describe("the pictures", () => {
  it("a 160 x 112 frame keeps its shape: 51 x 36 in the bar, 60 x 42 on a card; a square one is as high", () => {
    const at = (k: string, w: number, h: number) => { const s = spriteCss(ATLAS, ATLAS.frames[k], w, h); return [Math.round(s.w), Math.round(s.h)]; };
    expect(at("musket", 52, 36)).toEqual([51, 36]);
    expect(at("bomb", 52, 36)).toEqual([36, 36]);
    expect(at("musket", CARD.picW, CARD.picH)).toEqual([60, 42]);
  });
  it("not shipped, no answer or no usable atlas: the old glyphs, no request without a file", async () => {
    const fetch = vi.fn(() => Promise.reject(new Error("down")));
    vi.stubGlobal("fetch", fetch);
    const { iconHtml, loadIcons } = await import("./flintlockIcons");
    expect(await loadIcons(false)).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await loadIcons(true)).toBeNull();
    warn.mockRestore();
    expect(iconHtml(null, "bomb")).toBe("💣");
    expect(iconHtml(ATLAS, "keg")).toBe("🛢️"); // a frame that is missing costs only its own picture
    expect(iconHtml(ATLAS, "musket")).toMatch(/data-icon="musket".*shop-1\.png/);
  });
  it("one request for the bar and both popovers; the Armory asks for no file of its own", async () => {
    const urls: string[] = [];
    vi.stubGlobal("fetch", (u: string) => { urls.push(String(u)); return Promise.resolve({ ok: true, json: () => Promise.resolve(ATLAS) }); });
    const { loadIcons } = await import("./flintlockIcons");
    const { Shop } = await import("./shop");
    const p = loadIcons(true);
    for (const k of ["capture-the-flag", "capture-the-flag-armory"]) new Shop(dom.hud as any, SHOPS[k], k, () => {}, undefined, p);
    expect((await loadIcons(true))!.frames.musket.w).toBe(160);
    expect(urls).toHaveLength(1);
    expect(urls[0]).toMatch(/sprites\/capture-the-flag\/shop\.json/);
  });
});

describe("the two popovers' cards", () => {
  const cards = async (key: string) => {
    const { Shop } = await import("./shop");
    const shop = new Shop(dom.hud as any, SHOPS[key], key, () => {}, undefined, Promise.resolve(ATLAS));
    shop.open();
    shop.update(key === "capture-the-flag" ? flintSupplyItems(ST, { inv: { bomb: 2 } }) : flintArmoryItems(ST, { gun: "volley" }), 100);
    const text = (c: string) => dom.hud.all("shop-cell").map((e) => e.children.find((x) => x.classList.contains(c))?.textContent);
    return { el: shop.el as any, text };
  };
  it("Supplies: key, price, count, name and what it is for, with no hover", async () => {
    const { el, text } = await cards("capture-the-flag");
    expect(el.classList.contains("cards")).toBe(true);
    expect(text("hot")).toEqual(["Q", "E", "R", "F", "G"]);
    expect(text("nm")).toEqual(["Powder bomb", "Healing tonic", "Tar bomb", "Mantlet", "Powder keg"]);
    expect(text("ln")).toEqual(["Thrown blast", "Heals you", "Slows them", "Blocks shots", "Timed blast"]);
    expect(text("lv")![0]).toBe("x2");
  });
  it("Armory: the server's role under each name; an older server's guns just have the name", async () => {
    const { text } = await cards("capture-the-flag-armory");
    expect(text("nm")).toEqual(["Long musket", "Blunderbuss", "Volley gun", "Mortar gun"]);
    expect(text("ln")).toEqual(["Sniper: far", "Shotgun: close", "Rapid fire: mid", "Lobs over walls"]);
    const old = flintArmoryItems({ ...ST, guns: { musket: { name: "Long musket", desc: "" } } } as unknown as Static, { gun: "musket" });
    expect(old[0].line).toBeUndefined();
  });
  it("96 px cells in one row at 1280 x 720; every name and line fits its cell", () => {
    for (const [k, n] of [["capture-the-flag", 5], ["capture-the-flag-armory", 4]] as const)
      expect(shopDefLayout(SHOPS[k], 1280, 436)).toMatchObject({ cols: n, rows: 1, cell: 96, fits: true });
    expect(css).toMatch(/\.shop\.cards \.shop-cell \.nm \{[^}]*font: 700 11px/);
  });
  it("no other game's shop has cards", async () => {
    expect(Object.entries(SHOPS).filter(([, d]) => d.cards).map(([k]) => k)).toEqual(["capture-the-flag", "capture-the-flag-armory"]);
    const { Shop } = await import("./shop");
    vi.stubGlobal("fetch", () => Promise.reject(new Error("no network")));
    new Shop(dom.hud as any, SHOPS["bling-my-grunt"], "bling-my-grunt", () => {});
    expect(dom.hud.all("shop-cell").flatMap((e) => e.children.map((c) => c.className)).filter((c) => /nm|ln/.test(c))).toEqual([]);
  });
});
