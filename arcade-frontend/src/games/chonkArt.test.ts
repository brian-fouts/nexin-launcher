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

describe("the meat hook's draw cost (CTO HL5, verifier fix round 1: one sprite per pixel scale)", () => {
  /** A 2D context that counts every call (hands out a gradient and a transform: scale k). */
  const counting = (k = 1) => {
    const calls: Record<string, number> = {};
    const g2 = new Proxy({ globalAlpha: 1 } as any, {
      get: (t, key: string) => key in t ? t[key] : (...args: any[]) => {
        calls[key] = (calls[key] ?? 0) + 1;
        if (key === "drawImage") (calls as any).last = args;
        return key === "createLinearGradient" ? { addColorStop: () => {} } : key === "getTransform" ? { a: k, b: 0, c: 0, d: k, e: 0, f: 0 } : undefined;
      },
      set: (t, key, v) => { t[key] = v; return true; },
    });
    return { g2, calls, total: () => Object.entries(calls).filter(([n]) => n !== "last").reduce((a, [, b]) => a + (b as number), 0) };
  };
  class FakePath { static made = 0; constructor() { FakePath.made++; } moveTo() {} lineTo() {} arc() {} closePath() {} }
  /** OffscreenCanvas stand-in: its context counts too (the sprite's paint). */
  const painted: ReturnType<typeof counting>[] = [];
  class FakeCanvas { constructor(public width: number, public height: number) {} getContext() { const c = counting(); painted.push(c); return c.g2; } }
  const stub = () => { (globalThis as any).Path2D = FakePath; (globalThis as any).OffscreenCanvas = FakeCanvas; };
  const unstub = () => { delete (globalThis as any).Path2D; delete (globalThis as any).OffscreenCanvas; };

  it("a hook is 3 drawImage calls (2 shadow passes + body): no path, fill, stroke, gradient or save per hook", async () => {
    stub();
    const art = await import("./chonkArt");
    const { g2, calls } = counting(2);
    for (let i = 0; i < 50; i++) art.drawMeatHook(g2, i * 10, i, i / 7, 13);
    expect(calls.drawImage).toBe(150);
    for (const n of ["fill", "stroke", "beginPath", "createLinearGradient", "save", "restore", "clip", "arc", "translate", "rotate", "scale"]) expect(calls[n] ?? 0).toBe(0);
    expect(calls.setTransform).toBe(4 * 50); // one per pass + the reset
    expect(g2.globalAlpha).toBe(1); // the shadow's alpha is put back
    // the body lands where the hitbox is: the box scaled by hookScale(r), the curve's centre on (x, y)
    const s = 13 / 13.4, last = (calls as any).last; // hookScale(13)
    expect(last[3]).toBeGreaterThan(2 * 13); // wider than the curve (the shank and eye trail back)
    expect(last[1]).toBeLessThan(-(6 + 16 + 4.5) * s); // the box reaches back past the eye ring
    unstub();
  });

  it("the sprite is painted once per pixel-scale bucket (zoom/dpr), the paths once per page", async () => {
    stub();
    const art = await import("./chonkArt");
    const a = counting(1.37);
    art.drawMeatHook(a.g2, 0, 0, 0, 13);
    const built = art.hookSpriteBuilds;
    for (let i = 0; i < 200; i++) art.drawMeatHook(a.g2, i, i, i / 5, 13);
    expect(art.hookSpriteBuilds).toBe(built);
    expect(art.hookPathBuilds).toBe(1);
    art.drawMeatHook(counting(1.37 * 1.01).g2, 0, 0, 0, 13); // 1% zoom: same bucket
    expect(art.hookSpriteBuilds).toBe(built);
    art.drawMeatHook(counting(2.74).g2, 0, 0, 0, 13); // 2x: a new sprite
    expect(art.hookSpriteBuilds).toBe(built + 1);
    // the paint keeps the look: iron gradient, the lit edge clipped to the blade, barb and blood, shadow shape
    const body = painted[painted.length - 2].calls, shadow = painted[painted.length - 1].calls;
    expect(body.createLinearGradient).toBe(1);
    expect(body.clip).toBe(1);
    expect(body.fill).toBe(3);
    expect(shadow.fill).toBe(1);
    expect(shadow.stroke).toBe(2);
    expect(Math.abs(Math.log2(art.hookSpriteBucket(5) / 5))).toBeLessThanOrEqual(1 / 24 + 1e-9); // within 3%
    unstub();
  });

  it("step 7 E: a Backhook owner's hook (bh) gets its own sprite with the reverse barb, painted once; others keep theirs", async () => {
    stub();
    const art = await import("./chonkArt");
    const q = counting(3.3);
    art.drawMeatHook(q.g2, 0, 0, 0, 13);
    const plain = art.hookSpriteBuilds;
    art.drawMeatHooks(q.g2, [{ x: 10, y: 10, r: 13, o: 1, bh: 1 }], new Map(), [0, 0, 1000, 600]);
    expect(art.hookSpriteBuilds).toBe(plain + 1); // the barbed variant
    const body = painted[painted.length - 2].calls;
    expect(body.fill).toBe(4); // the plain hook's 3 + the reverse barb
    for (let i = 0; i < 20; i++) art.drawMeatHooks(q.g2, [{ x: i, y: i, r: 13, o: 1, bh: 1 }, { x: i, y: 2 * i, r: 13, o: 2 }], new Map(), [0, 0, 1000, 600]);
    expect(art.hookSpriteBuilds).toBe(plain + 1);
    expect(art.hookPathBuilds).toBe(1);
    unstub();
  });

  it("hooks whose head is more than 3r outside the view make 0 draw calls; on-screen and edge hooks draw", async () => {
    stub();
    const art = await import("./chonkArt");
    const rect = [0, 0, 1000, 600], r = 20;
    const off = [{ x: -61, y: 300, r, o: 1 }, { x: 1061, y: 300, r, o: 2 }, { x: 500, y: -61, r, o: 3 }, { x: 500, y: 661, r, o: 4 }, { x: -5000, y: 9000, r, o: 5 }];
    const a = counting();
    art.drawMeatHooks(a.g2, off, new Map(), rect);
    expect(a.total()).toBe(0);
    const on = counting();
    art.drawMeatHooks(on.g2, [{ x: 500, y: 300, r, o: 1 }, { x: -59, y: 300, r, o: 2 }, { x: 1059, y: 659, r, o: 3 }], new Map([[1, 0.5]]), rect);
    expect(on.calls.drawImage).toBe(9); // three hooks drawn
    expect(on.calls.getTransform).toBe(1); // once a batch
    expect(art.hookNearView(-60, 300, r, rect)).toBe(true);
    expect(art.hookNearView(-60.1, 300, r, rect)).toBe(false);
    unstub();
  });

  it("3f round 2: a head is drawn at its alpha (al: the fog edge's fade), not at all at 0, and the alpha is restored", async () => {
    stub();
    const art = await import("./chonkArt");
    const rect = [0, 0, 1000, 600], r = 20;
    const c = counting();
    const seen: number[] = [];
    const g2 = new Proxy(c.g2, { get: (t, k: string) => k === "drawImage" ? (...a: any[]) => { seen.push(t.globalAlpha); return t.drawImage(...a); } : t[k],
      set: (t, k, v) => { t[k] = v; return true; } });
    art.drawMeatHooks(g2, [{ x: 500, y: 300, r, o: 1, al: 0.5 }, { x: 600, y: 300, r, o: 2, al: 0 }, { x: 700, y: 300, r, o: 3 }], new Map(), rect);
    expect(seen.length).toBe(6); // the al 0 head makes no draw call
    expect(seen[2]).toBe(0.5); // the faded head's body at its alpha, its shadow passes below it
    expect(Math.max(...seen.slice(0, 3))).toBeLessThanOrEqual(0.5);
    expect(seen[5]).toBe(1); // the next head at full alpha again
    expect(g2.globalAlpha).toBe(1);
    unstub();
  });
});
