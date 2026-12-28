import { GADGET_KEY } from "./flintlockLogic";
import { describe, expect, it } from "vitest";
import { barLayout } from "./commandBarLogic";
import {
  ATLAS_MAX, CELL, CELL_MIN, PART_SIZES, partsSize, TILE, atlasImageUrl, atlasProblems, costText, HUD_BAR, placeholderAtlas, playArea, SHOPS, shopClick, shopLayout,
  spriteCss, tooltip, hasAtlas, atlasUrl, artPendingKeys, SHIPPED_ATLASES, ShopAvailability, shopCue, ClosedGuard, CLOSE_GRACE_MS, DEFAULT_HINT, type Atlas, type ShopItem,
} from "./shopLogic";

const item = (o: Partial<ShopItem> = {}): ShopItem => ({
  key: "damage", label: "Damage", level: 3, max: 20, cost: 72, now: "21 damage", next: "24 damage", does: "+3 damage", ...o,
});

describe("shop popover: no scrolling, ever (plan 2026-12-08 step 2)", () => {
  for (const [game, def] of Object.entries(SHOPS)) {
    it(`${game}: every item fits its grid at 1280 x 720`, () => {
      const { w, h } = playArea(1280, 720, HUD_BAR);
      const L = shopLayout(def.items.length, w, h);
      expect(L.fits).toBe(true);
      expect(L.cols * L.rows).toBeGreaterThanOrEqual(def.items.length);
      expect(L.width).toBeLessThanOrEqual(w);
      expect(L.height).toBeLessThanOrEqual(h);
    });
  }
  it("Bling's eight upgrades make an even 4 x 2 grid at full size", () => {
    const { w, h } = playArea(1280, 720, HUD_BAR);
    expect(shopLayout(8, w, h)).toMatchObject({ cols: 4, rows: 2, cell: 76 });
  });
  it("shrinks the cells before it would ever need a scrollbar", () => {
    const big = shopLayout(12, 1280, 576), small = shopLayout(12, 1280, 300);
    expect(big.fits && small.fits).toBe(true);
    expect(small.cell).toBeLessThan(big.cell);
    expect(small.height).toBeLessThanOrEqual(300);
  });
  it("Bling's bottom panel is one row at 1280 px once the upgrades moved into the shop (Stop no longer wraps)", () => {
    // Upgrades, Tower, Barricade, Rally point, Stop
    expect(barLayout(5, 1280).rows).toBe(1);
    expect(barLayout(5, 1280).height).toBe(HUD_BAR);
  });
});

describe("Flintlock: Supplies (B) and the Armory (C) are two popovers (owner 2026-12-11, step 3)", () => {
  it("their keys are unique and none of the game's other keys", () => {
    const keys = [SHOPS["capture-the-flag"].key, SHOPS["capture-the-flag-armory"].key];
    expect(keys).toEqual(["b", "c"]);
    for (const k of keys) expect(["w", "a", "s", "d", " ", "escape", "1", "2", "3", "4", "5", "q", "e", "r", "f", "g"]).not.toContain(k);
  });
  it("their items are disjoint; Supplies shows the key that uses each gadget, the Armory none (a click buys)", () => {
    const sup = SHOPS["capture-the-flag"].items.map((i) => i.key), arm = SHOPS["capture-the-flag-armory"].items.map((i) => i.key);
    expect(sup.filter((k) => arm.includes(k))).toEqual([]);
    expect(Object.fromEntries(SHOPS["capture-the-flag"].items.map((i) => [i.key, i.hot]))).toEqual(GADGET_KEY);
    expect(SHOPS["capture-the-flag-armory"].items.filter((i) => i.hot)).toEqual([]);
  });
});

describe("shop input and tooltips", () => {
  it("left click (and a tap) buys, right click still buys, the middle button does nothing (owner 2026-12-11, F2)", () => {
    expect(shopClick(0)).toBe("buy");
    expect(shopClick(2)).toBe("buy");
    expect(shopClick(1)).toBe(null);
    expect(shopClick(3)).toBe(null);
  });
  for (const [game, def] of Object.entries(SHOPS)) {
    it(`${game}: every item's tooltip shows its cost and the next level's effect`, () => {
      for (const it of def.items) {
        const t = tooltip(item({ key: it.key, label: it.key }), 1000);
        expect(t.lines[0]).toBe("Cost: 72g");
        expect(t.lines.some((l) => l.startsWith("Next level: ") && l.includes("21 damage → 24 damage"))).toBe(true);
        expect(t.can).toBe(true);
      }
    });
  }
  it("says MAX at the cap, and what's missing when you're short", () => {
    const max = tooltip(item({ level: 20, now: "72 damage", next: undefined }), 1e6);
    expect(max.lines[0]).toBe("MAX");
    expect(max.title).toContain("20/20");
    expect(max.can).toBe(false);
    expect(costText(item({ level: 20 }))).toBe("MAX");
    const poor = tooltip(item(), 50.7);
    expect(poor.lines[0]).toBe("Cost: 72g (need 22 more)");
    expect(poor.can).toBe(false);
  });
  it("falls back to the per-level text when the server sent no level lines", () => {
    expect(tooltip(item({ now: undefined, next: undefined }), 100).lines).toContain("Next level: +3 damage");
  });
});

// the artist's atlases, once committed (public/sprites/<game>/shop.json + image): checked like the placeholders
const ATLASES = import.meta.glob("../../public/sprites/*/shop.json", { eager: true, import: "default" }) as Record<string, unknown>;
const SHOP_SRC = (import.meta.glob("./shop.ts", { eager: true, query: "?raw", import: "default" }) as Record<string, string>)["./shop.ts"];
const SPRITE_FILES = Object.keys(import.meta.glob("../../public/sprites/*/*", { query: "?url", import: "default" }));

describe("shop sprite atlas (tech D1: one atlas per game, <= 1024 x 1024)", () => {
  for (const [game, def] of Object.entries(SHOPS)) {
    const keys = def.items.map((i) => i.key);
    it(`${game}: every item has a sprite (placeholder atlas now; the artist's atlas when it lands)`, () => {
      for (const i of def.items) expect(i.placeholder.length).toBeGreaterThan(0);
      const ph = placeholderAtlas(keys);
      expect(atlasProblems(ph, keys)).toEqual([]);
      expect(Math.max(ph.width, ph.height)).toBeLessThanOrEqual(ATLAS_MAX);
      const a = ATLASES[`../../public/sprites/${game}/shop.json`] as { image: string } | undefined;
      if (a) {
        // an item marked artPending may lack its frame until the artist's atlas lands; every other item needs one
        expect(atlasProblems(a, keys, artPendingKeys(def))).toEqual([]);
        expect(SPRITE_FILES).toContain(`../../public/sprites/${game}/${a.image}`);
      }
    });
  }
  it("chonk-sticks atlas: 4 x 2, the six shipped frames where they were, hook_length (7th stat) at (480, 0)", () => {
    // docs/art/chonk-shop.md Part D: the atlas grew from 3 x 2 without moving a frame; (480, 160) stays free
    const a = ATLASES["../../public/sprites/chonk-sticks/shop.json"] as { width: number; height: number; frames: Record<string, { x: number; y: number }> };
    expect([a.width, a.height]).toEqual([640, 320]);
    // a new layout ships under a new image name (compose.py: content hash): /sprites/ is cached for an hour, so the new
    // shop.json must never be paired with the old 480 x 320 image
    expect((a as unknown as { image: string }).image).toMatch(/^shop-[0-9a-f]{8}\.png$/);
    const at = Object.fromEntries(Object.entries(a.frames).map(([k, f]) => [k, [f.x, f.y]]));
    expect(at).toEqual({ hook_speed: [0, 0], hitbox: [160, 0], run_speed: [320, 0], hook_length: [480, 0], health: [0, 160], damage: [160, 160], armor: [320, 160] });
    expect(artPendingKeys(SHOPS["chonk-sticks"])).toEqual([]); // the frame is in: no placeholder cell
    expect(atlasProblems(a, SHOPS["chonk-sticks"].items.map((i) => i.key))).toEqual([]);
  });
  it("only games that ship an atlas fetch one (no shop.json 404s)", () => {
    const shipped = Object.keys(ATLASES).map((k) => k.split("/").slice(-2)[0]).sort();
    expect([...SHIPPED_ATLASES].sort()).toEqual(shipped);
    for (const g of ["castle-squabble", "bounty-hunters"]) expect(hasAtlas(g)).toBe(false);
    for (const g of shipped) expect(hasAtlas(g)).toBe(true);
    expect(SHOP_SRC).toMatch(/if \(!hasAtlas\(game\)\) return drawPlaceholders\(def\);[^\n]*\n\s*try \{\s*\n\s*const url = atlasUrl\(game\);/);
  });
  it("capture-the-flag: Supplies and Armory share one atlas with all twelve pictures, <= 512 px, credited", () => {
    expect(atlasUrl("capture-the-flag-armory")).toBe("/sprites/capture-the-flag/shop.json"); // the same URL: fetched once (CH4)
    expect(atlasUrl("capture-the-flag")).toBe("/sprites/capture-the-flag/shop.json");
    expect(hasAtlas("capture-the-flag-armory")).toBe(true);
    const a = ATLASES["../../public/sprites/capture-the-flag/shop.json"] as Atlas;
    const guns = SHOPS["capture-the-flag-armory"].items.map((i) => i.key), gadgets = SHOPS["capture-the-flag"].items.map((i) => i.key);
    const keys = [...guns, ...gadgets, "jump", "supplies", "armory"];
    expect(Object.keys(a.frames).sort()).toEqual([...keys].sort());
    expect(atlasProblems(a, keys)).toEqual([]);
    expect(Math.max(a.width, a.height)).toBeLessThanOrEqual(512);
    expect(a.image).toMatch(/^shop-[0-9a-f]{8}\.webp$/); // a new picture ships under a new name (/sprites/ is cached)
    for (const g of guns) expect(a.frames[g]).toMatchObject({ w: 160, h: 112 }); // a gun is drawn wide (52 x 36 in the bar)
    const all = Object.values(a.frames);
    all.forEach((p, i) => all.slice(i + 1).forEach((q) => expect(p.x >= q.x + q.w || q.x >= p.x + p.w || p.y >= q.y + q.h || q.y >= p.y + p.h).toBe(true)));
    expect(SPRITE_FILES).toContain("../../public/sprites/capture-the-flag/CREDITS.txt");
  });
  it("rejects atlases that are too big, incomplete or out of bounds", () => {
    const ok = placeholderAtlas(["a", "b"]);
    expect(atlasProblems({ ...ok, width: 2048 }, ["a", "b"])[0]).toMatch(/size/);
    expect(atlasProblems(ok, ["a", "b", "c"])).toEqual(["no sprite for c"]);
    expect(atlasProblems(ok, ["a", "b", "c"], ["c"])).toEqual([]); // art pending: its placeholder shows meanwhile
    expect(atlasProblems({ ...ok, frames: { ...ok.frames, c: { x: 999, y: 0, w: 64, h: 64 } } }, ["a", "b", "c"], ["c"]))
      .toEqual(["c is off the image"]); // a pending item's frame, once there, is checked like the rest
    expect(atlasProblems({ ...ok, frames: { ...ok.frames, b: { x: 100, y: 0, w: 64, h: 64 } } }, ["a", "b"])).toEqual(["b is off the image"]);
    expect(atlasProblems(null, ["a"])).toEqual(["not an atlas"]);
    expect(atlasProblems("<!doctype html>", ["a"])).toEqual(["not an atlas"]);
  });
  it("shows one frame scaled into a cell, aspect kept", () => {
    const a = { image: "x.png", width: 256, height: 128, frames: { k: { x: 128, y: 0, w: 128, h: 64 } } };
    const s = spriteCss(a, a.frames.k, 64);
    expect(s).toEqual({ size: "128px 64px", pos: "-64px 0px", w: 64, h: 32 });
  });
  it("finds the image next to the json", () => {
    expect(atlasImageUrl("/sprites/bling-my-grunt/shop.json", "shop.png")).toBe("/sprites/bling-my-grunt/shop.png");
    expect(atlasImageUrl("/sprites/x/shop.json", "data:image/png;base64,AA")).toBe("data:image/png;base64,AA");
  });
});

describe("shop availability: closes on its own, never opens (owner 2026-12-11, tech C5)", () => {
  it("closes when it stops being available while open; otherwise nothing", () => {
    const a = new ShopAvailability();
    expect(a.update(false, false)).toBe(null);
    expect(a.update(true, false)).toBe(null); // stepped up to the stall: lights the cue, no pop-up
    expect(a.available).toBe(true);
    expect(a.update(true, true)).toBe(null); // opened by hand
    expect(a.update(false, true)).toBe("close"); // walked off
    expect(a.update(false, false)).toBe(null);
  });
  it("`changed` fires only when availability flips (the HUD tile is repainted then only, C2); repaint() forces one", () => {
    const a = new ShopAvailability();
    const seen = [false, false, true, true, true, false].map((v) => { a.update(v, false); return a.changed; });
    expect(seen).toEqual([true, false, true, false, false, true]);
    a.repaint();
    a.update(false, false);
    expect(a.changed).toBe(true);
  });
  it("1000 random enter/leave/dead/alive sequences (200+ steps): only close/null, close only when unavailable and open", () => {
    let seed = 12345;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    for (let n = 0; n < 1000; n++) {
      const a = new ShopAvailability();
      let near = rnd() < 0.5, alive = true, open = false;
      for (let i = 0, steps = 200 + Math.floor(rnd() * 100); i < steps; i++) {
        const r = rnd();
        if (r < 0.15) near = !near; else if (r < 0.25) alive = !alive; else if (r < 0.35) open = !open; // keys, clicks, Esc
        const ok = near && alive;
        const to = a.update(ok, open);
        expect(to === null || to === "close").toBe(true);
        expect(to === "close").toBe(!ok && open);
        if (to === "close") open = false;
      }
    }
  });
  it("the cue names the shop's key", () => {
    expect(shopCue(SHOPS["chonk-sticks"])).toBe("U: shop");
    expect(shopCue(SHOPS["capture-the-flag"])).toBe("B: shop");
  });
});

describe("a popover that just closed still owns clicks where it was (no shot through a vanished shop)", () => {
  const R = { left: 400, top: 300, width: 480, height: 300 };
  it("swallows a click on its old box in the same frame, the next one, and within CLOSE_GRACE_MS", () => {
    const g = new ClosedGuard();
    expect(g.swallows(500, 400, 0)).toBe(false); // never closed: nothing to swallow
    g.closed(R, 1000);
    expect(g.swallows(500, 400, 1000)).toBe(true); // same pointerdown / same frame
    expect(g.swallows(100, 650, 1000)).toBe(false); // not on the box: a normal shot
    g.frame();
    expect(g.swallows(500, 400, 1100)).toBe(true); // one frame drawn
    g.frame(); g.frame();
    expect(g.swallows(500, 400, 1000 + CLOSE_GRACE_MS - 1)).toBe(true); // frames drawn, but too soon to react
    expect(g.swallows(500, 400, 1000 + CLOSE_GRACE_MS)).toBe(false); // seen closed: the game has the click again
    expect(g.swallows(500, 400, 1000)).toBe(false); // and it stays released
  });
  it("slow frames (0-3 FPS): long after the close it still swallows until two frames show the box gone", () => {
    const g = new ClosedGuard();
    g.closed(R, 0);
    expect(g.swallows(500, 400, 5000)).toBe(true);
    g.frame();
    expect(g.swallows(500, 400, 5000)).toBe(true);
    g.frame();
    expect(g.swallows(500, 400, 5000)).toBe(false);
  });
});

describe("the empty tooltip's words", () => {
  it("Supplies sells (click to buy); the Armory's guns are free (click to take)", () => {
    expect(SHOPS["capture-the-flag"].hint ?? DEFAULT_HINT).toBe("Click an item to buy it");
    expect(SHOPS["capture-the-flag-armory"].hint).toBe("Click a gun to take it");
  });
});

describe("a price in several goods on a small tile", () => {
  // widths as Chrome draws them (system-ui bold: a digit 0.65 em, a minus 0.6)
  const px = (ns: number[], k: number) => { const p = PART_SIZES[k], em = ns.reduce((s, n) => s + String(Math.abs(n)).length * 0.65 + (n < 0 ? 0.6 : 0), 0); return em * p.font + ns.join("").length * p.track + ns.length * (p.icon + p.gap); };
  it("shows whole, every good with its icon, down to the smallest tile; as it was where it fits", () => {
    const parts = (ns: number[]) => ns.map((n) => ({ n }));
    for (const ns of [[30, 10], [25, 10], [-30, -10], [-25, -10], [10, 5], [8, 4]]) for (let cell = CELL_MIN; cell <= CELL; cell += 4) expect(px(ns, partsSize(cell, parts(ns))), `${ns} at ${cell}`).toBeLessThanOrEqual(cell - 2 * TILE.edge);
    for (const ns of [[30, 10], [-30, -10]]) expect(partsSize(CELL, parts(ns))).toBe(0);
    for (const ns of [[25], [-20], [100]]) expect(partsSize(CELL_MIN, parts(ns))).toBe(0); expect(PART_SIZES[0]).toMatchObject({ font: 10, icon: TILE.icon });
  });
});
