import { describe, expect, it } from "vitest";
import castle from "./castle.ts?raw";
import buildings from "./castleBuildings.ts?raw";
import { BAKES_PER_FRAME, BAKE_SLOW_MS, BASE_CAP, BakeBudget, DECODE, LIN_SCALE, SPRITE_MB, STEPS, aces, bakeStep, baseEvict, composite, contentBox, spriteBudget, ZOOM_REBAKES, zoomPlan, type SpriteEntry } from "./castleSpriteLogic";

const MB = 1048576;

describe("P4 bakeStep: composites sized to the screen, 256/384/512", () => {
  it("rounds up to the next step and clamps to 256..512", () => {
    expect(STEPS).toEqual([256, 384, 512]);
    expect([0, 100, 256, 257, 384, 385, 512, 900, 5000].map(bakeStep)).toEqual([256, 256, 256, 384, 384, 512, 512, 512, 512]);
  });
});

describe("P4 spriteBudget: at most 48 MB of building canvases, LRU", () => {
  const e = (key: string, mb: number, used: number, inUse = false, base = false): SpriteEntry => ({ key, bytes: mb * MB, used, inUse, base });

  it("drops nothing under the cap", () => {
    expect(spriteBudget([e("a", 10, 1), e("b", 10, 2)])).toEqual([]);
  });

  it("drops the least recently used first, never one in use or a kind's bake, only until it fits", () => {
    const entries = [e("old", 10, 1), e("base", 20, 0, false, true), e("mid", 10, 5), e("new", 10, 9), e("shown", 10, 0, true)];
    expect(spriteBudget(entries, 40)).toEqual(["old", "mid"]);
    expect(spriteBudget(entries, 50)).toEqual(["old"]);
  });

  it("13 kinds x 10 colours at dpr 2 (step 512) fit 48 MB, even all on the map", () => {
    // A bake frame is 512 px; buildings fill a small part of it once cropped (bench: 13 kinds' black+white bakes 2.2 MB,
    // so about 9% of the frame each). Budget a generous 20% of the frame per image.
    const img = 512 * 512 * 4 * 0.2;
    const entries: SpriteEntry[] = [];
    for (let k = 0; k < 13; k++) {
      entries.push({ key: `base${k}`, bytes: 2 * img, used: 0, inUse: false, base: true });
      for (let c = 0; c < 10; c++) entries.push({ key: `k${k}:${c}`, bytes: img, used: k * 10 + c, inUse: true });
    }
    const total = entries.reduce((a, x) => a + x.bytes, 0) / MB;
    expect(total).toBeLessThanOrEqual(SPRITE_MB);
    expect(spriteBudget(entries)).toEqual([]);
  });

  it("uncropped worst case: off-map composites go until the total fits 48 MB", () => {
    const full = 512 * 512 * 4, entries: SpriteEntry[] = [];
    for (let i = 0; i < 130; i++) entries.push({ key: `c${i}`, bytes: full, used: i, inUse: i >= 100 });
    const drop = new Set(spriteBudget(entries));
    expect([...drop].every((k) => Number(k.slice(1)) < 100)).toBe(true); // in use stays
    const left = entries.filter((x) => !drop.has(x.key)).reduce((a, x) => a + x.bytes, 0) / MB;
    expect(left).toBeLessThanOrEqual(SPRITE_MB);
    expect(drop.has("c0")).toBe(true); // oldest first
    expect(drop.has("c99")).toBe(false); // recent ones kept once it fits
  });
});

describe("P4 composite: the GL bake's colour without a GL render per colour", () => {
  it("aces matches three.js ACESFilmicToneMapping (black stays black, mid grey, highlights roll off)", () => {
    const o = [0, 0, 0];
    aces(0, 0, 0, o);
    expect(o[0]).toBeCloseTo(0, 2);
    aces(0.18, 0.18, 0.18, o);
    expect(o[0]).toBeGreaterThan(0.2); expect(o[0]).toBeLessThan(0.35);
    aces(10, 10, 10, o);
    expect(o[0]).toBeGreaterThan(0.95); expect(o[0]).toBeLessThanOrEqual(1);
  });

  it("paint areas take the player colour, stone (same in both bakes) does not change, alpha is kept", () => {
    const enc = (lin: number) => DECODE.findIndex((_, i) => i === 255 || DECODE[i + 1] > lin / LIN_SCALE);
    // pixel 0: stone (black bake = white bake); pixel 1: paint (black bake dark, white bake bright); pixel 2: empty
    const black = new Uint8ClampedArray([enc(0.3), enc(0.3), enc(0.3), 255, enc(0.02), enc(0.02), enc(0.02), 200, 0, 0, 0, 0]);
    const white = new Uint8ClampedArray([enc(0.3), enc(0.3), enc(0.3), 255, enc(0.8), enc(0.8), enc(0.8), 200, 0, 0, 0, 0]);
    const red = new Uint8ClampedArray(12), blue = new Uint8ClampedArray(12);
    composite(black, white, [1, 0, 0], red);
    composite(black, white, [0, 0, 1], blue);
    expect([...red.slice(0, 4)]).toEqual([...blue.slice(0, 4)]);
    expect(red[4]).toBeGreaterThan(red[6] + 100); // red roof
    expect(blue[6]).toBeGreaterThan(blue[4] + 100); // blue roof
    expect([red[7], red[11]]).toEqual([200, 0]);
  });

  it("contentBox crops to the pixels with alpha (1 px margin), null when empty", () => {
    const w = 8, h = 6, px = new Uint8ClampedArray(w * h * 4);
    expect(contentBox(px, w, h)).toBeNull();
    px[(2 * w + 3) * 4 + 3] = 255; px[(4 * w + 5) * 4 + 3] = 9;
    expect(contentBox(px, w, h)).toEqual([2, 1, 5, 5]);
  });

  it("castle.ts draws composites at the screen's step and sorts the buildings once a snapshot", () => {
    expect(castle).toMatch(/towers\?\.sprite\(kind, col, step, lvl\)/);
    expect(castle).toMatch(/bakeStep\(bakedAt \* f\.s \*/);
    expect(castle).toMatch(/if \(sortedFor !== g\.b\)/);
    expect(castle).not.toMatch(/for \(const bd of \[\.\.\.g\.b\]\.sort/);
    const b = buildings;
    expect(b).toMatch(/bakeLinear\(geo, css, SPRITE_PX, draw, LIN_SCALE\)/); // two GL bakes per kind, no GL per colour
    expect(b).toMatch(/spriteBudget\(/);
  });
});

describe("P4 with levels 1-10 (plan 2026-12-12 step 4): per-(kind, level) bakes capped, LRU", () => {
  it("keeps at most 13 bakes (13 x 2 images), drops the least recently used, never the one just made", () => {
    expect(BASE_CAP).toBe(13);
    const e = Array.from({ length: 16 }, (_, i) => ({ key: `k${i}`, used: i }));
    expect(baseEvict(e.slice(0, 13), "k0")).toEqual([]);
    expect(baseEvict(e, "k15")).toEqual(["k0", "k1", "k2"]);
    expect(baseEvict(e, "k0")).toEqual(["k1", "k2", "k3"]); // (just made: kept even if its stamp is old)
  });

  it("130 levelled kinds never hold more than 13 bakes", () => {
    const live: { key: string; used: number }[] = [];
    for (let t = 0; t < 130; t++) {
      live.push({ key: `b${t}`, used: t });
      const drop = new Set(baseEvict(live, `b${t}`));
      for (let i = live.length - 1; i >= 0; i--) if (drop.has(live[i].key)) live.splice(i, 1);
      expect(live.length).toBeLessThanOrEqual(BASE_CAP);
    }
  });

  it("castleBuildings: evicts bakes after each new one, stamps a bake on use, drops stale off-map composites, counts the build bar in use", () => {
    expect(buildings).toMatch(/for \(const d of baseEvict\(/);
    expect(buildings).toMatch(/if \(base\) base\.used = now;/);
    expect(buildings).toMatch(/!this\.used\.has\(k\) && now - c\.last > STALE_MS\) this\.comps\.delete\(k\)/);
    expect(buildings).toMatch(/this\.used\.has\(k\) \|\| now - c\.last < SHOWN_MS/);
  });

  it("castle.ts asks for a layer's sprites grouped by (kind, level) (one bake serves all its colours)", () => {
    expect(castle).toMatch(/\[\.\.\.rows\]\.sort\(byKindLevel\)/);
  });
});

describe("bake budget (CTO review of step 4: one bake a frame, a slow one skips the next frame)", () => {
  it("five bake requests in one frame run only one; the next frame runs one more", () => {
    expect(BAKES_PER_FRAME).toBe(1);
    const b = new BakeBudget();
    let t = 1000, ran = 0;
    const clock = () => t;
    for (let i = 0; i < 5; i++) b.run(clock, () => ++ran);
    expect(ran).toBe(1);
    t += 17;
    for (let i = 0; i < 5; i++) b.run(clock, () => ++ran);
    expect(ran).toBe(2);
    expect(b.total).toBe(2);
  });

  it("a stubbed 30 ms bake skips the next frame, and the frame after bakes again", () => {
    const b = new BakeBudget();
    let t = 0, ran = 0;
    const clock = () => t;
    expect(b.run(clock, () => { t += 30; return ++ran; })).toBe(1); // slow: > BAKE_SLOW_MS
    expect(30).toBeGreaterThan(BAKE_SLOW_MS);
    t += 2; // the next frame
    expect(b.run(clock, () => ++ran)).toBeNull();
    t += 16; // the frame after
    expect(b.run(clock, () => ++ran)).toBe(2);
  });

  it("a fast bake does not skip the next frame; recent() counts the last 10 s", () => {
    const b = new BakeBudget();
    let t = 0;
    const clock = () => t;
    b.run(clock, () => { t += 3; return 1; });
    t += 14;
    expect(b.run(clock, () => 2)).toBe(2);
    expect(b.recent(t)).toBe(2);
    expect(b.recent(t + 10001)).toBe(0);
  });

  it("counts a re-bake only for a key baked before (first bakes of new levels are not re-bakes)", () => {
    const b = new BakeBudget();
    let t = 0;
    const clock = () => t;
    for (const k of ["keep:1", "keep:2", "mill:1"]) { b.run(clock, () => 1, k); t += 17; }
    expect(b.rebakes).toBe(0);
    b.run(clock, () => 1, "keep:1"); // evicted, then asked for again
    t += 17;
    b.run(clock, () => 1); // unkeyed: counted as a bake only
    expect(b.rebakes).toBe(1);
    expect(b.total).toBe(5);
  });

  it("CastleBuildings bakes through the budget, and the game publishes the bake count", () => {
    expect(buildings).toMatch(/this\.bakeBase\(kind, lvl\), kl\)/);
    expect(castle).toMatch(/rebakes: towers\?\.bakes\.rebakes/);
    expect(buildings).toMatch(/this\.bakes\.run\(/);
    expect(buildings).not.toMatch(/BAKES_PER_FRAME = 3/);
    expect(castle).toMatch(/bakes: towers\?\.bakes\.total/);
  });
});

describe("zoom step change (CTO L3): scale the live composite, at most 13 re-bakes a change", () => {
  it("zooming out derives; zooming in composites a cached bake, re-bakes while the allowance lasts, then derives", () => {
    expect(zoomPlan(384, 256, false, 13)).toBe("derive");
    expect(zoomPlan(384, 256, true, 13)).toBe("derive");
    expect(zoomPlan(256, 384, true, 0)).toBe("composite");
    expect(zoomPlan(256, 384, false, 1)).toBe("bake");
    expect(zoomPlan(256, 384, false, 0)).toBe("derive");
    expect(zoomPlan(null, 384, false, 0)).toBe("bake"); // a new building always bakes
    expect(zoomPlan(null, 384, true, 0)).toBe("composite");
  });

  it("130 levels on the map, 13 bakes cached: game -> map -> game re-bakes at most 13 a switch", () => {
    const levels = Array.from({ length: 130 }, (_, i) => `k${i % 13}@${1 + Math.floor(i / 13)}`);
    let cached = new Set(levels.slice(-13)); // the last 13 baked stay (BASE_CAP)
    const step = new Map(levels.map((l) => [l, 384]));
    for (const to of [256, 384]) {
      let left = ZOOM_REBAKES, rebakes = 0;
      for (const l of levels) {
        const plan = zoomPlan(step.get(l)!, to, cached.has(l), left);
        if (plan === "bake") { left--; rebakes++; cached = new Set([...cached].slice(1)).add(l); }
        step.set(l, to);
      }
      expect(rebakes).toBeLessThanOrEqual(13);
    }
    expect([...step.values()].every((s) => s === 384)).toBe(true);
  });

  it("CastleBuildings derives through zoomPlan and resets the allowance on a step change; the bench can switch zoom", () => {
    expect(buildings).toMatch(/zoomPlan\(have\.step, step, !!base, this\.zoomLeft\) === "derive"/);
    expect(buildings).toMatch(/this\.zoomLeft = ZOOM_REBAKES/);
    expect(buildings).toMatch(/if \(made && have\) this\.zoomLeft--/);
  });
});
