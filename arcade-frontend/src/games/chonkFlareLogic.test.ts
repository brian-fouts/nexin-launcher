import { describe, expect, it } from "vitest";
// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readFileSync } from "node:fs";
import { FLARE_SECS, flareOpen } from "./chonkBankLogic";
import {
  FLIGHT, GUTTER, HAND_H, LIFE, bob, cutoutAt, elapsedOf, flameSize, flareSeed, flightAt, originFor,
} from "./chonkFlareLogic";
import { flareScene, FLARE_PERIOD, FLARE_SPOTS } from "./chonkFlareScene";

const RIVER: [number, number] = [540, 1088];

describe("the Flare's flight (0.4 s, brief step 5)", () => {
  it("leaves the hand, arcs up and lands on the target: no pop-in at the landing point", () => {
    const a = flightAt(500, 300, 900, 320, 0), m = flightAt(500, 300, 900, 320, 0.5), z = flightAt(500, 300, 900, 320, 1);
    expect([a.x, a.y, a.h]).toEqual([500, 300, HAND_H]);
    expect(m.x).toBe(700); expect(m.h).toBeGreaterThan(HAND_H);
    expect([z.x, z.y, z.h]).toEqual([900, 320, 0]);
    for (let u = 0; u < 1; u += 0.05) { // continuous: small steps between frames
      const p = flightAt(500, 300, 900, 320, u), q = flightAt(500, 300, 900, 320, u + 0.05);
      expect(Math.hypot(q.x - p.x, q.y - p.y, q.h - p.h)).toBeLessThan(40);
    }
  });
  it("tumbles: the stick turns over in the air", () => {
    expect(flightAt(0, 0, 1, 1, 1).spin - flightAt(0, 0, 1, 1, 0).spin).toBeGreaterThan(2 * Math.PI);
  });
  it("its clock: elapsed from the row's tenths (10.4 s at the throw)", () => {
    expect(LIFE).toBeCloseTo(FLIGHT + FLARE_SECS, 9);
    expect(elapsedOf(104)).toBeCloseTo(0, 9); expect(elapsedOf(100)).toBeCloseTo(0.4, 9); expect(elapsedOf(0)).toBeCloseTo(10.4, 9);
  });
});

describe("the flame and the cutout over the 10 s life", () => {
  it("burns full while down, gutters over the last second, out at the end", () => {
    expect(flameSize(0.1)).toBeLessThan(1); // smaller in flight
    for (const el of [0.5, 3, 9.3]) expect(flameSize(el)).toBe(1);
    const late = [LIFE - 0.9, LIFE - 0.6, LIFE - 0.3, LIFE - 0.05].map(flameSize);
    for (const v of late) { expect(v).toBeLessThan(1); expect(v).toBeGreaterThanOrEqual(0); }
    expect(late[3]).toBeLessThan(late[0]);
    expect(flameSize(LIFE)).toBe(0); expect(flameSize(LIFE + 1)).toBe(0);
    expect(GUTTER).toBe(1);
  });
  it("the cutout opens over ~0.3 s after landing and closes over the last 1 s (the fog's flareOpen agrees)", () => {
    expect(cutoutAt(0.2)).toBe(0);
    expect(cutoutAt(FLIGHT + 0.15)).toBeCloseTo(0.5, 6);
    expect(cutoutAt(FLIGHT + 0.3)).toBeCloseTo(1, 9); expect(cutoutAt(5)).toBe(1);
    expect(cutoutAt(LIFE - 0.5)).toBeCloseTo(0.5, 6); expect(cutoutAt(LIFE)).toBe(0);
    for (const el of [0.5, 0.6, 0.7, 3, 9.5, 9.9, 10.2]) expect(Math.abs(flareOpen(Math.round(10 * (LIFE - el))) - cutoutAt(el))).toBeLessThan(0.35);
  });
});

describe("down: still on grass, bobbing on the river", () => {
  it("bobs only on water", () => {
    for (const t of [0, 1.3, 4.7]) expect(bob(false, t, 1)).toEqual({ dy: 0, roll: 0 });
    const ys = [0, 0.4, 0.8, 1.2].map((t) => bob(true, t, 1).dy);
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(2); // visible (art-director round 1)
    for (let t = 0; t < 10; t += 0.37) { expect(Math.abs(bob(true, t, 1).dy)).toBeLessThan(3.5); expect(Math.abs(bob(true, t, 1).roll)).toBeLessThan(0.2); } // in place, gently
  });
  it("an enemy's hidden thrower: the arc comes from its own bank's side, never the real hand", () => {
    expect(originFor(["flare", 0, 1200, 300, 0, 102, 500, 306], RIVER)).toEqual([500, 306]);
    const [x, y] = originFor(["flare", 0, 1200, 300, 0, 102], RIVER);
    expect(x).toBeLessThan(1200); expect(y).toBe(300);
    expect(originFor(["flare", 1, 400, 300, 0, 102], RIVER)[0]).toBeGreaterThan(400);
    expect(flareSeed(1, 2)).toBe(flareSeed(1, 2));
  });
});

describe("nothing else drawn (owner 2026-12-13 rule)", () => {
  it("the flare code draws no glow, gradient, ring, countdown or particles: stick, flame, one smoke wisp", () => {
    const src = readFileSync(new URL("./chonkFlare.ts", import.meta.url), "utf8") as string;
    expect(src).not.toMatch(/createRadialGradient|shadowBlur|fillText|"lighter"|"screen"|setLineDash/);
    expect((src.match(/function smoke/g) ?? []).length).toBe(1);
    expect(src).not.toMatch(/\.stroke\(\);\s*\}\s*\n\s*const TONGUES/); // flame: filled tongues, no outline stroke
    const fl = src.slice(src.indexOf("function flame"), src.indexOf("const TONGUES"));
    expect(fl).not.toMatch(/stroke/); // no outline on the flame
    const sm = src.slice(src.indexOf("function smoke"));
    expect(sm).not.toMatch(/stroke/); // smoke: soft puffs, no hard line
  });
});

describe("the preview scene (Menagerie 'Chonk flare')", () => {
  it("throws one onto the enemy bank (grass) and one onto the river, both burning the full life, then a dark gap", () => {
    expect(FLARE_PERIOD).toBeGreaterThan(LIFE + 1);
    const [grass, water] = FLARE_SPOTS;
    expect(grass.x).toBeGreaterThan(RIVER[1] + 60); expect(water.x).toBeGreaterThan(RIVER[0] + 60); expect(water.x).toBeLessThan(RIVER[1] - 60);
    const early = flareScene(0.1), mid = flareScene(5), gap = flareScene(LIFE + 0.5);
    expect(early.length).toBe(2); expect(early[0][4]).toBe(0); expect(early[0].length).toBe(8); // flying, with the hand
    expect(mid[0][4]).toBe(200); expect(mid[0].length).toBe(6);
    expect(gap.length).toBe(0);
  });
});
