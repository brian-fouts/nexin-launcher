import { describe, expect, it } from "vitest";
import { RETRY_MS, byKindLevel, layerBounds, layerNeedsRedraw, layerScale, layerSig, type BuildingRow } from "./castleLayer";

const rows = (): BuildingRow[] => [
  [1, "barracks", 0, 2, 67.5, 75, 1, true],
  [2, "tower", 0, 3, 142.5, 75, 1, false],
  [3, "bank", 1, 7, 4157.5, 75, 1, false],
];

describe("building layers (U7)", () => {
  it("same list: no redraw; a level, damage, list or zoom step change: redraw", () => {
    const a = rows(), sig = layerSig(a, 0);
    const prev = { sig, scale: 1.05, complete: true, t: 0 };
    expect(layerNeedsRedraw(prev, { sig: layerSig(rows(), 0), scale: 1.05 }, 5000)).toBe(false);
    expect(layerNeedsRedraw(null, { sig, scale: 1.05 })).toBe(true);
    const hurt = rows(); hurt[1][6] = 0.8;
    expect(layerNeedsRedraw(prev, { sig: layerSig(hurt, 0), scale: 1.05 })).toBe(true);
    const more = rows(); more[1][6] = 0.8;
    const hurtSig = layerSig(hurt, 0); more[1][6] = 0.5; // hp moving while damaged: same layer (bars are on the overlay)
    expect(layerSig(more, 0)).toBe(hurtSig);
    const up = rows(); up[0][8] = 2;
    expect(layerNeedsRedraw(prev, { sig: layerSig(up, 0), scale: 1.05 })).toBe(true);
    expect(layerNeedsRedraw(prev, { sig: layerSig(rows().slice(1), 0), scale: 1.05 })).toBe(true);
    expect(layerNeedsRedraw(prev, { sig, scale: 1.1 })).toBe(true);
    // the other team's change leaves this layer alone
    const other = rows(); other[2][6] = 0.3;
    expect(layerSig(other, 0)).toBe(sig);
    expect(layerSig(other, 1)).not.toBe(layerSig(rows(), 1));
  });
  it("an incomplete layer (sprites still coming) retries every RETRY_MS", () => {
    const sig = layerSig(rows(), 0), prev = { sig, scale: 1, complete: false, t: 1000 };
    expect(layerNeedsRedraw(prev, { sig, scale: 1 }, 1000 + RETRY_MS - 1)).toBe(false);
    expect(layerNeedsRedraw(prev, { sig, scale: 1 }, 1000 + RETRY_MS)).toBe(true);
  });
  it("zoom step: px per unit, dpr capped at 2, steps of 1/20", () => {
    expect(layerScale(556 / 1050, 2)).toBe(1.05);
    expect(layerScale(556 / 1050, 3)).toBe(1.05);
    expect(layerScale(556 / 1050, 1)).toBe(0.55);
    expect(layerScale(0.53, 2)).toBe(layerScale(0.531, 2)); // a 1 px resize doesn't redraw
  });
  it("bounds: the union of the sprite boxes", () => {
    expect(layerBounds([[0, 0, 10, 10], [5, -5, 20, 8]] as [number, number, number, number][], (b) => b)).toEqual([0, -5, 25, 15]);
    expect(layerBounds([], (b: [number, number, number, number]) => b)).toBeNull();
  });
});

describe("sprites asked for grouped by (kind, level) (plan 2026-12-12 step 4, P4)", () => {
  it("sorts by kind, then level (absent = 1)", () => {
    const r: BuildingRow[] = [[1, "tower", 0, 1, 0, 0, 1, false, 4], [2, "bank", 0, 2, 0, 0, 1, false, 7], [3, "tower", 0, 3, 0, 0, 1, false],
      [4, "bank", 0, 4, 0, 0, 1, false, 2], [5, "tower", 0, 5, 0, 0, 1, false, 4]];
    expect([...r].sort(byKindLevel).map((x) => x[0])).toEqual([4, 2, 3, 1, 5]);
  });
});
