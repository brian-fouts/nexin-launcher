import { describe, expect, it } from "vitest";
import { FADE_S, SlotTable, bakeTime, layoutClips, newAnim, onRect, resetAnim, startClip, stepAnim, vatFrame, vatRows, vatShape, vatTexel } from "./castleVatLogic";
import { CULL_PAD, PAD, UNIT_CAP } from "./castleUnitsLogic";

describe("VAT clip layout (P5)", () => {
  const L = layoutClips([{ duration: 1, loop: true }, { duration: 2, loop: true }, { duration: 1.5, loop: false }], 15);
  it("puts clips one after the other, each with one extra row", () => {
    expect(L.map((c) => [c.start, c.frames])).toEqual([[0, 15], [16, 30], [47, 23]]);
    expect(vatRows(L)).toBe(16 + 31 + 24);
  });
  it("a loop wraps and a one-shot holds its last pose", () => {
    expect(vatFrame(L[0], 0)).toBe(0);
    expect(vatFrame(L[0], 0.5)).toBeCloseTo(7.5);
    expect(vatFrame(L[0], 1.25)).toBeCloseTo(3.75);
    expect(vatFrame(L[0], -0.25)).toBeCloseTo(11.25);
    expect(vatFrame(L[2], 99)).toBe(47 + 23);
    expect(vatFrame(L[2], -1)).toBe(47);
  });
  it("frame f and f + 1 stay inside the clip (the shader's blend never reads the next clip)", () => {
    for (const c of L) for (let t = 0; t < 5; t += 0.013) {
      const f = vatFrame(c, t);
      expect(Math.floor(f)).toBeGreaterThanOrEqual(c.start);
      expect(Math.floor(f) + (f % 1 > 0 ? 1 : 0)).toBeLessThanOrEqual(c.start + c.frames);
    }
  });
  it("bakes from the clip's start to its end", () => {
    expect(bakeTime(2, 0, 30)).toBe(0);
    expect(bakeTime(2, 30, 30)).toBe(2);
  });
});

describe("VAT texture shape", () => {
  it("fits vertices x frames under the texture limit", () => {
    for (const [v, f] of [[500, 70], [2065, 90], [8446, 80], [20000, 200]]) {
      const [w, r, h] = vatShape(v, f, 4096);
      expect(w * r).toBeGreaterThanOrEqual(v);
      expect(h).toBe(r * f);
      expect(h).toBeLessThanOrEqual(4096);
    }
  });
  it("texel of (vertex, frame) is unique", () => {
    const [w, r] = vatShape(2500, 10);
    const seen = new Set<string>();
    for (let f = 0; f < 10; f++) for (let v = 0; v < 2500; v++) seen.add(vatTexel(v, f, w, r).join());
    expect(seen.size).toBe(25000);
  });
});

describe("instance slots", () => {
  it("a unit keeps its slot, slots are reused once freed, at most cap", () => {
    const s = new SlotTable(3);
    expect([s.take(10), s.take(11), s.take(12)]).toEqual([0, 1, 2]);
    expect(s.take(10)).toBe(0);
    expect(s.take(13)).toBeNull();
    s.release(11);
    expect(s.take(13)).toBe(1);
    expect(s.size).toBe(3);
  });
  it("cap per kind is UNIT_CAP x 2 (both teams)", () => {
    expect(UNIT_CAP * 2).toBe(400);
  });
});

describe("clip cross-fade", () => {
  it("fades from the shown clip to the new one over FADE_S", () => {
    const u = newAnim();
    resetAnim(u, 1, 0, 0.3, 1);
    startClip(u, 1, 0.3, 2);
    expect([u.a.clip, u.a.t, u.b.clip, u.b.t, u.w]).toEqual([0, 0.3, 1, 0.3, 0]);
    stepAnim(u, FADE_S / 2);
    expect(u.w).toBeCloseTo(0.5);
    expect(u.b.t).toBeCloseTo(0.3 + FADE_S);
    stepAnim(u, FADE_S);
    expect(u.w).toBe(1);
  });
});

describe("culling", () => {
  it("draws units in the rect grown by the pad only", () => {
    const r = { x0: 0, y0: 0, x1: 1000, y1: 600 };
    expect(onRect(r, 500, 300, CULL_PAD)).toBe(true);
    expect(onRect(r, -CULL_PAD + 1, 300, CULL_PAD)).toBe(true);
    expect(onRect(r, 1000 + CULL_PAD + 1, 300, CULL_PAD)).toBe(false);
    expect(onRect(r, 500, -CULL_PAD - 1, CULL_PAD)).toBe(false);
    expect(CULL_PAD).toBeGreaterThan(PAD);
  });
});
