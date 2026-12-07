import { describe, expect, it } from "vitest";
import { puffball } from "./shroomTheme";

describe("Shroom World puffballs", () => {
  it("swell and fill their ring as the fuse burns", () => {
    const cold = puffball(0, false, 32), half = puffball(0.5, false, 32), hot = puffball(1, false, 32);
    expect(cold.fill).toBe(0);
    expect(half.fill).toBeCloseTo(0.5);
    expect(hot.body).toBeGreaterThan(half.body);
    expect(half.body).toBeGreaterThan(cold.body);
  });

  it("blast fills the whole danger ring", () => {
    const b = puffball(1, true, 40);
    expect(b.fill).toBe(1);
    expect(b.body).toBeCloseTo(18);
  });

  it("clamps a fuse value out of range", () => {
    expect(puffball(-1, false, 32).fill).toBe(0);
    expect(puffball(3, false, 32).fill).toBe(1);
  });
});
