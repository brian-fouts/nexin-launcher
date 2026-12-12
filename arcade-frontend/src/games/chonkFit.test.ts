import { describe, expect, it } from "vitest";
import { bands, chonkFit, HUD_BOTTOM_H, playArea } from "./chonkFitLogic";
import { BAR_H } from "./commandBarLogic";
import hudSrc from "./hud.ts?raw";

// The server's map (arcade-backend chonk.py: W = 2 x BANK + RIVER_W, H)
const W = 1360, H = 630;

describe("chonk map fit (map rescale, tech C25)", () => {
  it("measures the play area with the real HUD sizes", () => {
    expect(HUD_BOTTOM_H).toBe(BAR_H);
    expect(hudSrc).toMatch(/export const TOP_H = 40;/);
    expect(playArea(1280, 720)).toEqual([1280, 435.25]);
    expect(playArea(1920, 1080)).toEqual([1920, 795.25]);
  });

  it("draws the whole map as large as fits, centred, never cropped or stretched", () => {
    for (const [ww, wh] of [[1280, 720], [1920, 1080], [1024, 768], [2560, 1440]]) {
      const [cw, ch] = playArea(ww, wh);
      const f = chonkFit(cw, ch, W, H);
      expect(f.box.w).toBeLessThanOrEqual(cw + 1e-6);
      expect(f.box.h).toBeLessThanOrEqual(ch + 1e-6);
      expect(Math.min(cw - f.box.w, ch - f.box.h)).toBeLessThan(1e-6); // touches one pair of sides
      expect(f.box.w / f.box.h).toBeCloseTo(W / H, 9);
      expect(f.ox).toBeCloseTo((cw - f.box.w) / 2, 9);
      expect(f.oy).toBeCloseTo((ch - f.box.h) / 2, 9);
    }
  });

  it("records the band share at 1280x720 and 1920x1080 (brief Done means 1 asks <= 5%: see the doc)", () => {
    const at = (ww: number, wh: number) => chonkFit(...playArea(ww, wh), W, H).letterbox;
    // the real bottom panel is BAR_H = 194 px (not ~104) under a 50.75 px site header: the play area is 2.94:1 at
    // 1280x720 and 2.41:1 at 1920x1080, so no one W:H keeps both bands <= 5% (docs/arcade/chonk-sticks.md)
    expect(at(1280, 720)).toBeCloseTo(0.266, 3);
    expect(at(1920, 1080)).toBeCloseTo(0.106, 3);
    expect(at(1280, 720)).toBeLessThan(0.3);
    expect(at(1920, 1080)).toBeLessThan(0.11);
  });

  it("bands fill exactly what the map leaves, on the side that faces it", () => {
    const [cw, ch] = playArea(1280, 720);
    const f = chonkFit(cw, ch, W, H);
    const b = bands(cw, ch, f.box);
    expect(b.map((x) => x[4])).toEqual(["r", "l"]);
    expect(b[0][2] + b[1][2] + f.box.w).toBeGreaterThanOrEqual(cw - 1);
    expect(bands(W, H, chonkFit(W, H, W, H).box)).toEqual([]);
  });
});
