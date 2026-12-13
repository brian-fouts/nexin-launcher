// Bounty Hunters plan step 3 (CTO BH4): the key-down -> own hunter moves budget, from formulas.
import { describe, expect, it } from "vitest";
import { DRAW_DELAY, FRAME_MS, latencyBudget, quantiles } from "./latencyBudget";
import { INPUT_EVERY } from "./input";
import { Snapshots } from "../util";

describe("latencyBudget", () => {
  it("has the BH4 terms: the 0-50 ms input timer and the 0-33 ms next-tick wait", () => {
    const b = latencyBudget({ rtt: 40 });
    const t = (n: string) => b.terms.find((x) => x.name.startsWith(n))!;
    expect(INPUT_EVERY).toBe(50);
    expect([t("input timer").lo, t("input timer").hi]).toEqual([0, 50]);
    expect(t("next server tick").lo).toBe(0);
    expect(t("next server tick").hi).toBeCloseTo(33.33, 1);
    expect(t("view cadence").hi).toBeCloseTo(33.33, 1);
    expect(t("uplink").mean + t("downlink").mean).toBe(40);
    expect(t("next frame").hi).toBeCloseTo(FRAME_MS);
  });

  it("mean is the sum of the term means; median <= p90 within the min..max range", () => {
    const b = latencyBudget({ rtt: 60, stampLag: 20 });
    const lo = b.terms.reduce((s, t) => s + t.lo, 0), hi = b.terms.reduce((s, t) => s + t.hi, 0);
    expect(b.mean).toBeCloseTo(25 + 60 + 16.67 + 16.67 + (DRAW_DELAY - 66.67 - 20) + FRAME_MS / 2, 1);
    expect(b.median).toBeGreaterThan(lo);
    expect(b.median).toBeLessThanOrEqual(b.p90);
    expect(b.p90).toBeLessThan(hi);
    expect(Math.abs(b.median - b.mean)).toBeLessThan(3); // a sum of near-symmetric waits
  });

  it("rtt adds 1:1; sending on change (BH3) removes the input-timer term; more stamp lag shortens the draw wait", () => {
    const a = latencyBudget({ rtt: 40 }), b = latencyBudget({ rtt: 140 });
    expect(b.median - a.median).toBeCloseTo(100, 0);
    expect(a.mean - latencyBudget({ rtt: 40, inputEvery: 0 }).mean).toBeCloseTo(25);
    expect(latencyBudget({ rtt: 40, stampLag: Snapshots.SLACK }).terms.find((t) => t.name.startsWith("draw"))!.mean).toBe(0);
  });

  it("quantiles: nearest rank", () => {
    expect(quantiles([5, 1, 4, 2, 3, 6, 7, 8, 9, 10])).toEqual({ n: 10, median: 5, p90: 9 });
  });
});

describe("latencyBudget vs the live measurement (plan step 3, 2026-12-13)", () => {
  it("at the measured ping 184 ms and stamp lag 1.3 ms the model (without the frame wait) is within 15 ms of the measured median 274 ms", () => {
    const b = latencyBudget({ rtt: 184, stampLag: 1.3 });
    expect(Math.abs(b.median - FRAME_MS / 2 - 274)).toBeLessThan(15);
  });
});
