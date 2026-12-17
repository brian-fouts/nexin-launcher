// Inventory plan step 7 (docs/art/chonk-sticks.md "Inventory plan step 7"): the totem's and mines' numbers (placement,
// topple and blast timing, footprints vs the server's body radius), the sprites they need, the preview scene, and the
// item icon atlas (items.json: a frame for every item key). Only physical things are drawn: no ring, glow, tell, flash,
// scorch, number or team colour.
import { describe, expect, it } from "vitest";
// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { existsSync, readFileSync, statSync } from "node:fs";
import {
  BOOM, BOOM_FRAMES, DIRS, FADE, LIE, MINE_R, PLANT, PLANT_FRAMES, POT_SHOULDER, SETTLE, SETTLE_FRAMES, SHUDDER, SMOKE_END, SMOKE_FRAMES,
  SNAP, SNAP_FRAMES, SPLASH, SPLASH_FRAMES, TOPPLE, TOPPLE_FRAMES, TOTEM_BASE, TOTEM_H, TOTEM_R, boomAt, boomSprite, carriedBy, crumbAt,
  dirOf, fallAt, newSwing, plantAt, potLooseSprite, potSettleSprite, potSprite, settleAt, smokeSprite, splashAt, splashSprite, swingStep,
  totemPlantSprite, totemSnapSprite, totemSprite, totemToppleSprite,
} from "./chonkItemsLogic";
import { ITEMS_PERIOD, ITEMS_SPOTS, T, hookAt, itemEvents, itemRows } from "./chonkItemsScene";
import { atlasProblems } from "./shopLogic";

const SPRITES = new URL("../../public/sprites/chonk-sticks/", import.meta.url);
const exists = (name: string) => existsSync(new URL(name, SPRITES));

describe("step 7: footprints match the server's bodies", () => {
  it("the totem's base is the r 14 circle within ±4 and it stands ~1.5 m", () => {
    expect(Math.abs(TOTEM_BASE - TOTEM_R)).toBeLessThanOrEqual(4);
    expect(TOTEM_H / 45).toBeCloseTo(1.5, 1);
  });
  it("the pot's shoulder (where it meets the ground) is the r 14 circle within ±4, its top ~0.5 m across", () => {
    expect(Math.abs(POT_SHOULDER - MINE_R)).toBeLessThanOrEqual(4);
    expect((2 * POT_SHOULDER) / 45).toBeGreaterThan(0.45);
    expect((2 * POT_SHOULDER) / 45).toBeLessThan(0.6);
  });
});

describe("step 7: the totem's placing, topple and snap", () => {
  it("driven in from above over ~0.25 s frame by frame, solid from the first frame, then a small shudder on impact", () => {
    expect(PLANT).toBeCloseTo(0.25, 2);
    const frames = [0, 0.05, 0.1, 0.17, 0.24].map((t) => plantAt(t).frame);
    expect(frames[0]).toBe(1);
    expect(frames.at(-1)).toBe(PLANT_FRAMES);
    for (let i = 1; i < frames.length; i++) expect(frames[i]).toBeGreaterThanOrEqual(frames[i - 1]);
    expect(plantAt(0).alpha).toBe(1); // no see-through frame (art-director round 1)
    expect(plantAt(PLANT).frame).toBe(0);
    const shake = Array.from({ length: 30 }, (_, i) => Math.abs(plantAt(PLANT + (i / 30) * SHUDDER).dx));
    expect(Math.max(...shake)).toBeGreaterThan(0.5);
    expect(Math.max(...shake)).toBeLessThanOrEqual(3);
    expect(plantAt(PLANT + SHUDDER + 0.01).dx).toBe(0);
  });
  it("expiry: leans and topples over ~0.4 s, lies a moment, fades over ~0.5 s", () => {
    expect(TOPPLE).toBeCloseTo(0.4, 2); expect(FADE).toBeCloseTo(0.5, 2);
    expect(fallAt(0, false).frame).toBe(0);
    expect(fallAt(TOPPLE - 0.001, false).frame).toBe(TOPPLE_FRAMES - 1);
    expect(fallAt(TOPPLE, false).frame).toBe(TOPPLE_FRAMES);
    expect(fallAt(TOPPLE + LIE - 0.01, false).alpha).toBe(1);
    expect(fallAt(TOPPLE + LIE + FADE / 2, false).alpha).toBeCloseTo(0.5, 1);
    expect(fallAt(TOPPLE + LIE + FADE, false).done).toBe(true);
  });
  it("killed: snaps at once and falls over ~0.3 s the way it was hit, then fades", () => {
    expect(SNAP).toBeCloseTo(0.3, 2);
    expect(fallAt(0, true).frame).toBe(1);
    expect(fallAt(SNAP, true).frame).toBe(SNAP_FRAMES);
    expect(fallAt(SNAP + 2, true).done).toBe(true);
    expect([dirOf(5, 1), dirOf(-5, 1), dirOf(1, -5), dirOf(1, 5)]).toEqual(["e", "w", "n", "s"]);
  });
});

describe("step 7: the mines' settle, blast and hook", () => {
  it("dropped, then settles into the ground over ~0.3 s", () => {
    expect(SETTLE).toBeCloseTo(0.3, 2);
    expect(settleAt(0)).toBe(1);
    expect(settleAt(SETTLE - 0.001)).toBe(SETTLE_FRAMES);
    expect(settleAt(SETTLE)).toBe(0);
  });
  it("one fireball-and-dirt burst of ~0.4 s, a dark smoke puff gone by ~1.2 s", () => {
    expect(BOOM).toBeCloseTo(0.4, 2); expect(SMOKE_END).toBeCloseTo(1.2, 2);
    expect(boomAt(0).boom).toBe(1);
    expect(boomAt(BOOM - 0.001).boom).toBe(BOOM_FRAMES);
    expect(boomAt(BOOM).boom).toBe(0);
    expect(boomAt(0.1).smoke).toBe(0);
    expect(boomAt(0.6).smoke).toBeGreaterThan(0);
    expect(boomAt(SMOKE_END - 0.01).smokeAlpha).toBeLessThan(0.2);
    expect(boomAt(SMOKE_END).done).toBe(true);
  });
  it("on water a white water column instead, gone in under a second", () => {
    expect(splashAt(0).frame).toBe(1);
    expect(splashAt(SPLASH - 0.001).frame).toBe(SPLASH_FRAMES);
    expect(splashAt(SPLASH).done).toBe(true);
  });
  it("a hooked pot swings behind the hook (pendulum lag) and settles back; crumbs fall once", () => {
    const s = newSwing();
    swingStep(s, 0, 1 / 60);
    for (let i = 1; i <= 20; i++) swingStep(s, i * 10, 1 / 60); // the hook pulls right at 600 u/s
    expect(s.a).toBeLessThan(-0.05); // the pot trails left
    for (let i = 0; i < 400; i++) swingStep(s, 200, 1 / 60); // the hook stops: it swings out and comes to rest
    expect(Math.abs(s.a)).toBeLessThan(0.02);
    expect(crumbAt(0, 0.1)).not.toBeNull();
    expect(crumbAt(0, 1)).toBeNull();
    expect(carriedBy(100, 50, [{ x: 0, y: 0 }, { x: 101, y: 49 }])).toBe(1);
    expect(carriedBy(100, 50, [{ x: 120, y: 50 }])).toBe(-1);
  });
});

describe("step 7: every sprite the client draws is baked", () => {
  it("totem and mine frames for bank and river, toppling, snapping each way, blasts", () => {
    const names = [totemSprite(false), totemSprite(true), potSprite(false), potSprite(true), potLooseSprite];
    for (let k = 1; k <= PLANT_FRAMES; k++) names.push(totemPlantSprite(k, false), totemPlantSprite(k, true));
    for (let k = 1; k <= TOPPLE_FRAMES; k++) names.push(totemToppleSprite(k));
    for (const d of DIRS) for (let k = 1; k <= SNAP_FRAMES; k++) names.push(totemSnapSprite(d, k));
    for (let k = 1; k <= SETTLE_FRAMES; k++) names.push(potSettleSprite(k, false), potSettleSprite(k, true));
    for (let k = 1; k <= BOOM_FRAMES; k++) names.push(boomSprite(k));
    for (let k = 1; k <= SMOKE_FRAMES; k++) names.push(smokeSprite(k));
    for (let k = 1; k <= SPLASH_FRAMES; k++) names.push(splashSprite(k));
    expect(names.filter((n) => !exists(n))).toEqual([]);
    expect(names.reduce((a, n) => a + statSync(new URL(n, SPRITES)).size, 0)).toBeLessThan(400 * 1024);
  });
  it("the client draws nothing but the sprites (no arcs, rings, glows or text)", () => {
    const src = readFileSync(new URL("./chonkItems.ts", import.meta.url), "utf8").replace(/\/\/.*$/gm, "");
    expect(src).not.toMatch(/\.arc\(|fillText|shadowBlur|strokeStyle|createRadialGradient/);
  });
});

describe("step 7: the items preview scene", () => {
  it("a totem times out, one is hooked; a pot is dragged, one blows on land, one in the river", () => {
    const at = (t: number, k: string) => itemRows(t).filter((r) => r[0] === k);
    expect(at(T.plantB + 1, "totem")).toHaveLength(2);
    expect(at(T.endA + 0.1, "totem")).toHaveLength(1);
    expect(at(T.hookB1 + 0.1, "totem")).toHaveLength(0);
    expect(at(T.mineRiver + 0.1, "mine")[2][4]).toBe(0); // arming
    expect(at(T.mineRiver + 2, "mine")[2][4]).toBe(1); // armed: no tell either way
    const riding = at((T.drag1 + T.drag2) / 2, "mine")[0], hk = hookAt((T.drag1 + T.drag2) / 2)!;
    expect([riding[2], riding[3]]).toEqual([hk.x, hk.y]);
    const ev = itemEvents(0, ITEMS_PERIOD).map((e) => e.k);
    expect(ev).toEqual(["totem_down", "snag", "disarm", "mine", "mine"]);
    expect(ITEMS_SPOTS.mineRiver.x).toBeGreaterThan(540);
  });
});

describe("step 7: the item icon atlas (items.json)", () => {
  const KEYS = ["flare", "wall", "totem", "backhook", "bouncy", "grapple", "arm", "mines", "bloodletter"];
  const atlas = JSON.parse(readFileSync(new URL("items.json", SPRITES), "utf8"));
  it("a 3 x 3 atlas of 160 px frames (480 x 480), a frame for every item key, at most 256 KB", () => {
    expect(atlasProblems(atlas, KEYS)).toEqual([]);
    expect([atlas.width, atlas.height]).toEqual([480, 480]);
    for (const k of KEYS) expect([atlas.frames[k].w, atlas.frames[k].h]).toEqual([160, 160]);
    expect(statSync(new URL(atlas.image, SPRITES)).size).toBeLessThanOrEqual(256 * 1024);
  });
  it("the Bloodletter fills the ninth cell (320, 320); the 8 older cells keep their places", () => {
    expect(atlas.frames.bloodletter).toEqual({ x: 320, y: 320, w: 160, h: 160 });
    expect(atlas.frames.mines).toEqual({ x: 160, y: 320, w: 160, h: 160 });
    expect(atlas.frames.flare).toEqual({ x: 0, y: 0, w: 160, h: 160 });
  });
});

describe("step 7: a killed totem is drawn once", () => {
  it("its row lingering in a lagging snapshot after totem_down adds no second post; it never topples as well", async () => {
    (globalThis as any).Image ??= class { complete = false; naturalWidth = 0; src = ""; };
    (globalThis as any).performance ??= { now: () => 0 };
    const { ItemFx } = await import("./chonkItems");
    const fx = new ItemFx(), g2 = { drawImage() {}, globalAlpha: 1 } as any, river: [number, number] = [540, 1088];
    const row = ["totem", 0, 430, 390, 14, 120];
    fx.draw(g2, [row], 1000, river, [], new Map());
    fx.down(430, 390, 1100);
    for (let now = 1110; now < 1400; now += 16) fx.draw(g2, [row], now, river, [], new Map()); // the row lags behind
    for (let now = 1400; now < 2000; now += 16) fx.draw(g2, [], now, river, [], new Map());
    const ts = (fx as any).totems as any[];
    expect(ts.length).toBeLessThanOrEqual(1);
    expect(ts.every((t) => t.snap)).toBe(true);
  });
});
