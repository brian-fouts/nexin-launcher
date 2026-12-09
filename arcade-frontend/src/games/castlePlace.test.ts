import { describe, expect, it } from "vitest";
import { placeAt, type Zone } from "./castlePlace";

const Z: Zone = { x0: 30, y0: 40, w: 375, h: 900, cell: 75 }; // castle.py: 5 x 12 cells of 75

describe("castle placement (no grid)", () => {
  it("puts a building exactly where you point", () => {
    expect(placeAt(Z, [], 101.37, 222.91)).toEqual({ x: 101.4, y: 222.9, ok: true });
  });
  it("refuses overlap but allows touching and offsets", () => {
    expect(placeAt(Z, [[100, 200]], 174, 200).ok).toBe(false);
    expect(placeAt(Z, [[100, 200]], 175, 200).ok).toBe(true);
    expect(placeAt(Z, [[100, 200]], 175, 231.5).ok).toBe(true);
  });
  it("keeps the whole footprint inside your build area", () => {
    expect(placeAt(Z, [], 67, 200).ok).toBe(false);
    expect(placeAt(Z, [], 67.5, 200).ok).toBe(true);
    expect(placeAt(Z, [], 200, 903).ok).toBe(false);
  });
});
