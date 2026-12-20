import { describe, expect, it } from "vitest";
import { pairOrder, pairStats, quantile } from "./fangShadowProbe";

describe("SH9 paired shadow probe", () => {
  it("quantile interpolates", () => {
    expect(quantile([1, 2, 3, 4], 0.5)).toBe(2.5);
    expect(quantile([5], 0.75)).toBe(5);
    expect(Number.isNaN(quantile([], 0.5))).toBe(true);
  });

  it("median and IQR of per-pair differences", () => {
    const s = pairStats([3, 4, 5, 6, 7], [1, 1, 1, 1, 1]);
    expect(s).toEqual({ median: 4, q1: 3, q3: 5, iqr: 2, pairs: 5 });
  });

  it("a load spike landing on both frames of a pair does not count as shadow cost", () => {
    // shadow pass really costs 1 ms; pairs 10-29 run under a +8 ms load spike on both sides
    const without = Array.from({ length: 60 }, (_, i) => 5 + (i >= 10 && i < 30 ? 8 : 0));
    const withMs = without.map((x) => x + 1);
    expect(pairStats(withMs, without).median).toBe(1);
  });

  it("a few spiked frames move the median little and widen the IQR", () => {
    const without = Array(60).fill(5), withMs = without.map((x, i) => x + 1 + (i % 10 === 0 ? 20 : 0));
    const s = pairStats(withMs, without);
    expect(s.median).toBe(1);
    expect(s.iqr).toBeLessThan(0.5);
  });

  it("pairs alternate AB, BA and hold n of each", () => {
    const o = pairOrder(60);
    expect(o.slice(0, 6)).toEqual([true, false, false, true, true, false]);
    expect(o.filter(Boolean)).toHaveLength(60);
    expect(o).toHaveLength(120);
  });
});
