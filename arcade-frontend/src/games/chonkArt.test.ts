import { describe, expect, it } from "vitest";
import { HOOK_CURVE, HOOK_EDGE, HOOK_EYE, HOOK_SWEEP, flowerSpots, hookHalfWidth, hookCurveDiameter, hookEye, hookLength, hookScale } from "./chonkArtLogic";

describe("the meat hook is sharp", () => {
  it("tapers to a single point (no blunt J end)", async () => {
    const { hookOutline, HOOK_TIP_INDEX } = await import("./chonkArt");
    const pts = hookOutline(18);
    const tip = pts[HOOK_TIP_INDEX]; // the last outer point: where outer and inner meet
    for (const p of [pts[HOOK_TIP_INDEX - 1], pts[HOOK_TIP_INDEX + 1]]) expect(Math.hypot(p[0] - tip[0], p[1] - tip[1])).toBeLessThan(3);
    // the curve's top is a real width, the point is not
    expect(Math.abs(pts[0][1] - pts[pts.length - 1][1])).toBeGreaterThan(6);
  });
});

describe("the hook is sized to its hitbox (step 8, game-designer 2026-12-12)", () => {
  it.each([13, 38])("the drawn curve's outer diameter is 2r at r = %i (base and cap)", async (r) => {
    const { hookOutline } = await import("./chonkArt");
    expect(hookCurveDiameter(r)).toBeCloseTo(2 * r, 6);
    // measured on the drawn outline itself: the farthest point from the curve's centre, in world units
    const far = Math.max(...hookOutline(18).map(([x, y]) => Math.hypot(x - HOOK_CURVE.cx, y - HOOK_CURVE.cy)));
    expect(2 * far * hookScale(r)).toBeCloseTo(2 * r, 6);
  });

  it("the lit edge stays inside the blade: its span within the blade's, its stroke within the blade's width", () => {
    expect(HOOK_EDGE.a0).toBeGreaterThanOrEqual(-Math.PI / 2);
    expect(HOOK_EDGE.a1).toBeLessThanOrEqual(-Math.PI / 2 + HOOK_SWEEP);
    expect(HOOK_EDGE.a1).toBeGreaterThan(HOOK_EDGE.a0);
    for (let k = 0; k <= 50; k++) {
      const th = HOOK_EDGE.a0 + (HOOK_EDGE.a1 - HOOK_EDGE.a0) * (k / 50), t = (th + Math.PI / 2) / HOOK_SWEEP, w = hookHalfWidth(t);
      expect(HOOK_EDGE.rr + HOOK_EDGE.lw / 2).toBeLessThanOrEqual(HOOK_CURVE.R + w);
      expect(HOOK_EDGE.rr - HOOK_EDGE.lw / 2).toBeGreaterThanOrEqual(HOOK_CURVE.R - w);
    }
  });

  it("is heavy through the bend (a meat hook, not a sickle) but never wider than the curve's half-width", () => {
    for (let k = 0; k <= 1000; k++) expect(hookHalfWidth(k / 1000)).toBeLessThanOrEqual(HOOK_CURVE.w + 1e-9);
    expect(hookHalfWidth(0.3)).toBeGreaterThan(HOOK_CURVE.w * Math.pow(0.7, 0.75) * 1.1);
    expect(hookHalfWidth(1)).toBe(0);
  });

  it("the chain ends at the eye, behind the curve along the flight line", () => {
    const r = 38, [ex, ey] = hookEye(100, 200, 0, r);
    expect(ex).toBeLessThan(100);
    expect(ey).toBeCloseTo(200 - HOOK_CURVE.cy * hookScale(r), 6);
    expect(100 - ex).toBeCloseTo((HOOK_CURVE.cx - HOOK_EYE.x) * hookScale(r), 6);
    const [rx, ry] = hookEye(100, 200, Math.PI / 2, r); // flying down: the eye is above the hit point
    expect(ry).toBeLessThan(200);
    expect(rx).toBeCloseTo(100 + HOOK_CURVE.cy * hookScale(r), 6);
  });

  it("the whole hook, eye to curve, is about 3r", () => {
    for (const r of [13, 38]) {
      expect(hookLength(r) / r).toBeGreaterThan(2.6);
      expect(hookLength(r) / r).toBeLessThan(3.4);
    }
  });
});

describe("grass flowers (step 8, brief C)", () => {
  const h = (i: number, k: number) => { const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return s - Math.floor(s); };
  it("are all yellow (no white specks) and sit in loose clusters", () => {
    const f = flowerSpots(h);
    expect(f.length).toBeGreaterThanOrEqual(12);
    for (const p of f) { expect(p.color).not.toBe("#fff"); expect(p.color.startsWith("#f")).toBe(true); }
    // every flower has a neighbour within 24 px (a cluster), counting the tile's wrap
    for (const p of f) {
      const d = Math.min(...f.filter((q) => q !== p).map((q) => {
        const dx = Math.min(Math.abs(p.x - q.x), 256 - Math.abs(p.x - q.x)), dy = Math.min(Math.abs(p.y - q.y), 256 - Math.abs(p.y - q.y));
        return Math.hypot(dx, dy);
      }));
      expect(d).toBeLessThan(24);
    }
  });
});
