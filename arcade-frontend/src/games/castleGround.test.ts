import { describe, expect, it } from "vitest";
import { PAVING_LEVELS, PAVING_UNITS, PAVING_URL, pavingLevel, pavingScale } from "./castleGround";

describe("Castle Squabble paving (owner: bricks way smaller, grey)", () => {
  it("one texture repeat is 56 game units: ~7 setts, a sett about a fifth of a 42-unit tower", () => {
    expect(PAVING_UNITS).toBe(56);
    const sett = PAVING_UNITS / 7;
    expect(sett / 42).toBeLessThanOrEqual(0.25);
    for (const l of PAVING_LEVELS) expect(pavingScale(l) * l).toBeCloseTo(PAVING_UNITS);
  });

  it("the texture is the graded Poly Haven scan, at most 1024 px", () => {
    expect(PAVING_URL).toMatch(/cobblestone_floor_08_diff_1k\.jpg$/);
    expect(Math.max(...PAVING_LEVELS)).toBeLessThanOrEqual(1024);
  });

  it("picks the smallest mip level at least as big as the tile on screen (no shimmer, no blow-up)", () => {
    expect(pavingLevel(20)).toBe(64);
    expect(pavingLevel(64)).toBe(64);
    expect(pavingLevel(65)).toBe(128);
    expect(pavingLevel(56 * 0.6 * 2)).toBe(128); // full map on a Retina screen
    expect(pavingLevel(56 * 2 * 2)).toBe(256); // 2x zoom
    expect(pavingLevel(5000)).toBe(1024);
  });
});
