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

describe("the meat hook's draw cost (CTO HL5)", () => {
  /** A 2D context that counts every call (and hands out a gradient). */
  const counting = () => {
    const calls: Record<string, number> = {};
    const g2 = new Proxy({} as any, {
      get: (t, k: string) => k in t ? t[k] : () => {
        calls[k] = (calls[k] ?? 0) + 1;
        return k === "createLinearGradient" ? { addColorStop: () => {} } : undefined;
      },
      set: (t, k, v) => { t[k] = v; return true; },
    });
    return { g2, calls, total: () => Object.values(calls).reduce((a, b) => a + b, 0) };
  };
  class FakePath { static made = 0; constructor() { FakePath.made++; } moveTo() {} lineTo() {} arc() {} closePath() {} }

  it("the outline and the other pieces are built once for any number of draws; one gradient per context; 2 save/restore a hook", async () => {
    (globalThis as any).Path2D = FakePath;
    const art = await import("./chonkArt");
    const { g2, calls } = counting();
    art.drawMeatHook(g2, 0, 0, 0, 13);
    const built = art.hookPathBuilds, paths = FakePath.made;
    expect(built).toBe(1);
    for (let i = 0; i < 50; i++) art.drawMeatHook(g2, i * 10, i, i / 7, 13 + i % 20);
    expect(art.hookPathBuilds).toBe(built);
    expect(FakePath.made).toBe(paths); // no Path2D per draw
    expect(calls.createLinearGradient).toBe(1);
    expect(calls.save).toBe(2 * 51);
    expect(calls.restore).toBe(2 * 51);
    expect(calls.beginPath ?? 0).toBe(0); // every shape is a cached path
    const other = counting(); // a second context gets its own gradient
    art.drawMeatHook(other.g2, 0, 0, 0, 13);
    expect(other.calls.createLinearGradient).toBe(1);
    delete (globalThis as any).Path2D;
  });

  it("hooks whose head is more than 3r outside the view make 0 draw calls; on-screen and edge hooks draw", async () => {
    (globalThis as any).Path2D = FakePath;
    const art = await import("./chonkArt");
    const rect = [0, 0, 1000, 600], r = 20;
    const off = [{ x: -61, y: 300, r, o: 1 }, { x: 1061, y: 300, r, o: 2 }, { x: 500, y: -61, r, o: 3 }, { x: 500, y: 661, r, o: 4 }, { x: -5000, y: 9000, r, o: 5 }];
    const a = counting();
    art.drawMeatHooks(a.g2, off, new Map(), rect);
    expect(a.total()).toBe(0);
    const on = counting();
    art.drawMeatHooks(on.g2, [{ x: 500, y: 300, r, o: 1 }, { x: -59, y: 300, r, o: 2 }, { x: 1059, y: 659, r, o: 3 }], new Map([[1, 0.5]]), rect);
    expect(on.calls.save).toBe(6); // three hooks drawn
    expect(art.hookNearView(-60, 300, r, rect)).toBe(true);
    expect(art.hookNearView(-60.1, 300, r, rect)).toBe(false);
    delete (globalThis as any).Path2D;
  });
});
