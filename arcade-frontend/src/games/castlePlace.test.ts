import { describe, expect, it } from "vitest";
import { placeAt, type Zone } from "./castlePlace";

const Z: Zone = { x0: 30, y0: 40, w: 300, h: 720, cell: 60 };

describe("castle placement (no grid)", () => {
  it("puts a building exactly where you point", () => {
    expect(placeAt(Z, [], 101.37, 222.91)).toEqual({ x: 101.4, y: 222.9, ok: true });
  });
  it("refuses overlap but allows touching and offsets", () => {
    expect(placeAt(Z, [[100, 200]], 159, 200).ok).toBe(false);
    expect(placeAt(Z, [[100, 200]], 160, 200).ok).toBe(true);
    expect(placeAt(Z, [[100, 200]], 160, 231.5).ok).toBe(true);
  });
  it("keeps the whole footprint inside your build area", () => {
    expect(placeAt(Z, [], 40, 200).ok).toBe(false);
    expect(placeAt(Z, [], 60, 200).ok).toBe(true);
    expect(placeAt(Z, [], 200, 750).ok).toBe(false);
  });
});
