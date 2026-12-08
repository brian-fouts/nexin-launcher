import { describe, expect, it } from "vitest";
import { barLayout, GAP, LEFT_W, PAD, TILE_H, TILE_W } from "./commandBarLogic";

describe("the command bar shows every option without scrolling", () => {
  it("Castle Squabble's 13 options fit in one or two rows on a laptop screen", () => {
    const l = barLayout(13, 1400);
    expect(l.cols * l.rows).toBeGreaterThanOrEqual(13);
    expect(l.rows).toBeLessThanOrEqual(2);
    expect(LEFT_W + l.cols * (TILE_W + GAP) + 2 * PAD).toBeLessThanOrEqual(1400 + GAP);
  });
  it("a narrow window adds rows instead of hiding tiles", () => {
    const l = barLayout(13, 700);
    expect(l.cols * l.rows).toBeGreaterThanOrEqual(13);
    expect(l.height).toBe(l.rows * TILE_H + (l.rows - 1) * GAP + 2 * PAD);
  });
  it("few tiles: one row, no more columns than tiles", () => {
    expect(barLayout(5, 1600)).toMatchObject({ cols: 5, rows: 1 });
  });
});
