import { describe, expect, it } from "vitest";
import { chonkFit, HUD_BOTTOM_H, playArea, STALL_PAD } from "./chonkFitLogic";
import { STALL_FRAME } from "./chonkStallLogic";
import { BAR_H } from "./commandBarLogic";
import hudSrc from "./hud.ts?raw";

// The server's map (arcade-backend chonk.py: W = 2 x BANK + RIVER_W, H)
const W = 2 * 540 + 548, H = 612; // 1628 x 612 = 2.66:1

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
      expect(Math.min(cw - f.box.w - 2 * STALL_PAD * f.s, ch - f.box.h)).toBeLessThan(1e-6); // as large as fits
      expect(f.box.w / f.box.h).toBeCloseTo(W / H, 9);
      expect(f.ox).toBeCloseTo((cw - f.box.w) / 2, 9);
      expect(f.oy).toBeCloseTo((ch - f.box.h) / 2, 9);
    }
  });

  it("keeps both stalls (sprite, awning, lantern) and >= 1 m of scenery behind them in view (art review 2)", () => {
    expect(STALL_PAD).toBeGreaterThanOrEqual(-STALL_FRAME.x0 + 45); // the sprite's overhang + 1 m (M = 45 u)
    for (const [ww, wh] of [[1280, 720], [1920, 1080], [1024, 768], [2560, 1440], [3440, 1440]]) {
      const [cw, ch] = playArea(ww, wh), f = chonkFit(cw, ch, W, H);
      const left = f.ox + (STALL_FRAME.x0 - 45) * f.s, right = f.ox + (W - STALL_FRAME.x0 + 45) * f.s;
      expect(left).toBeGreaterThanOrEqual(-1e-6); // the left stall's back + 1 m on screen
      expect(right).toBeLessThanOrEqual(cw + 1e-6);
    }
  });

  it("records the map shape and the share drawn as scenery at 1280x720 and 1920x1080", () => {
    expect(W / H).toBeGreaterThanOrEqual(2.63);
    expect(W / H).toBeLessThanOrEqual(2.69);
    const at = (ww: number, wh: number) => chonkFit(...playArea(ww, wh), W, H).letterbox;
    // play area 2.94:1 at 1280x720 (height-bound: the stall pad fits in the side leftover) and 2.41:1 at 1920x1080
    // (width-bound by the stalls + 1 m: scenery above and below)
    expect(at(1280, 720)).toBeCloseTo(0.096, 2);
    expect(at(1920, 1080)).toBeCloseTo(0.256, 2);
  });
});
