import { describe, expect, it } from "vitest";
import { cameraFit, cameraScale, clampCenter, follow, MIN_TILE, pan, steerKeys, visibleRect, VIEW_TILES } from "./escapeCamera";

const T = 32;
describe("escape camera", () => {
  it("shows a small map whole and scrolls a big one", () => {
    expect(cameraScale(1400, 700, 40 * T, 18 * T, T)).toBeCloseTo(Math.min(1400 / (40 * T), 700 / (18 * T)));
    const s = cameraScale(1400, 700, 160 * T, 100 * T, T);
    expect(s * T).toBeGreaterThanOrEqual(MIN_TILE);
    expect(s).toBeGreaterThan(Math.min(1400 / (160 * T), 700 / (100 * T)) * 2); // zoomed in: it scrolls
    expect(Math.min(1400 / (s * T), (700 / (s * T)) / 0.6)).toBeLessThanOrEqual(VIEW_TILES + 0.01);
  });
  it("never shows past the map's edge", () => {
    const s = 1, W = 5000, H = 3000;
    expect(clampCenter(0, 0, 1000, 600, W, H, s)).toEqual([500, 300]);
    expect(clampCenter(9999, 9999, 1000, 600, W, H, s)).toEqual([4500, 2700]);
    expect(clampCenter(2000, 1000, 1000, 600, W, H, s)).toEqual([2000, 1000]);
    expect(clampCenter(0, 0, 1000, 600, 400, 3000, s)[0]).toBe(200); // narrower than the view: centred
  });
  it("puts the centre in the middle of the view and reports what's visible", () => {
    const f = cameraFit(2000, 1000, 1000, 600, 40, 0.5);
    expect(f.ox + 2000 * f.s).toBe(500);
    expect(f.oy + 1000 * f.s).toBe(340);
    const [x0, y0, x1, y1] = visibleRect(f, 1000, 600, 40, 1e5, 1e5);
    expect([x0, y0, x1, y1]).toEqual([1000, 400, 3000, 1600]);
  });
  it("follows smoothly and pans with the arrows; arrows never steer", () => {
    let c = 0;
    for (let i = 0; i < 60; i++) c = follow(c, 100, 1 / 60);
    expect(c).toBeGreaterThan(99);
    expect(pan(new Set(["arrowright", "arrowup"]), 0.5)).toEqual([450, -450]);
    expect([...steerKeys(new Set(["w", "arrowleft", "d"]))]).toEqual(["w", "d"]);
  });
});

describe("big ice mazes scroll (owner: a maze takes up ~20 screens, not one)", () => {
  it("shows about a twentieth of a 142 x 97 maze at common window sizes", () => {
    const T = 32, W = 142 * T, H = 97 * T;
    for (const [vw, vh] of [[1280, 660], [1366, 708], [1920, 1020], [2560, 1380]]) {
      const s = cameraScale(vw, vh, W, H, T);
      const shown = (vw / s) * (vh / s);
      expect(shown).toBeLessThan((W * H) / 15);
      expect(W * s).toBeGreaterThan(vw * 3); // several screens across, so the follow camera scrolls
    }
  });
});
