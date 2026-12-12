import { describe, expect, it } from "vitest";
import { chonkFit, HUD_BOTTOM_H, playArea, STALL_PAD } from "./chonkFitLogic";
import { STALL_BACK, STALL_FOOT, STALL_OPAQUE, stallPlace } from "./chonkStallLogic";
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
      expect(Math.min(cw - f.box.w, ch - f.box.h)).toBeLessThan(1e-6); // as large as fits: touches one pair of sides
      expect(f.box.w / f.box.h).toBeCloseTo(W / H, 9);
      expect(f.ox).toBeCloseTo((cw - f.box.w) / 2, 9);
      expect(f.oy).toBeCloseTo((ch - f.box.h) / 2, 9);
    }
  });

  it("keeps both stalls (every drawn pixel: awning, lantern glow) fully in view at 5 sizes (review 3: pad 0)", () => {
    expect(STALL_PAD).toBe(0);
    const sw = STALL_FOOT.w + STALL_BACK, y = H / 2 - 30;
    for (const [ww, wh] of [[1280, 720], [1920, 1080], [1024, 768], [2560, 1440], [3440, 1440]]) {
      const [cw, ch] = playArea(ww, wh), f = chonkFit(cw, ch, W, H);
      for (const [tm, rect] of [[0, [0, y, sw, 60]], [1, [W - sw, y, sw, 60]]] as [number, [number, number, number, number]][]) {
        const [dx, dy, , dh] = stallPlace(rect, tm), [o0, o1] = tm === 0 ? STALL_OPAQUE.left : STALL_OPAQUE.right;
        expect(f.ox + (dx + o0) * f.s).toBeGreaterThanOrEqual(-1e-6);
        expect(f.ox + (dx + o1) * f.s).toBeLessThanOrEqual(cw + 1e-6);
        expect(f.oy + dy * f.s).toBeGreaterThanOrEqual(-1e-6);
        expect(f.oy + (dy + dh) * f.s).toBeLessThanOrEqual(ch + 1e-6);
      }
    }
  });

  it("the map shape leaves <= 10% over at both 1280x720 and 1920x1080 (brief check 1)", () => {
    expect(W / H).toBeGreaterThanOrEqual(2.63);
    expect(W / H).toBeLessThanOrEqual(2.69);
    const at = (ww: number, wh: number) => chonkFit(...playArea(ww, wh), W, H).letterbox;
    // play area 2.94:1 at 1280x720 (scenery behind the stalls) and 2.41:1 at 1920x1080 (scenery above and below)
    expect(at(1280, 720)).toBeLessThanOrEqual(0.1);
    expect(at(1920, 1080)).toBeLessThanOrEqual(0.1);
    expect(at(1280, 720)).toBeCloseTo(0.095, 2);
    expect(at(1920, 1080)).toBeCloseTo(0.092, 2);
  });
});
