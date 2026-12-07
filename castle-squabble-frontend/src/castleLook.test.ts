import { describe, expect, it } from "vitest";
import { castleBurning, castleStage, spriteSize } from "./castleLook";

describe("castle look", () => {
  it("crumbles in stages as health drops", () => {
    expect(castleStage(1)).toBe(0);
    expect(castleStage(0.7)).toBe(1);
    expect(castleStage(0.5)).toBe(2);
    expect(castleStage(0.3)).toBe(3);
    expect(castleStage(0.1)).toBe(4);
    expect(castleStage(0)).toBe(4);
    for (let f = 0; f < 1; f += 0.05) expect(castleStage(f)).toBeGreaterThanOrEqual(castleStage(f + 0.05));
  });
  it("burns near the end only", () => {
    expect(castleBurning(1)).toBe(false);
    expect(castleBurning(0.3)).toBe(false);
    expect(castleBurning(0.2)).toBe(true);
  });
  it("draws the castle a bit bigger than the old square (room for towers and smoke)", () => {
    expect(spriteSize(60)).toBeGreaterThan(120);
    expect(spriteSize(60)).toBeLessThan(300);
  });
});
