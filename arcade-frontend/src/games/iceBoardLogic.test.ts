import { describe, expect, it } from "vitest";
import { boardKey, boardMap, toMetres } from "./iceBoardLogic";
import { surfaceOf } from "../art/terrainLogic";

describe("ice board", () => {
  const map = ["#####", "#S.B#", "#m*f#", "#o_E#", "#####"];
  it("puts items on packed snow", () => {
    const b = boardMap(map, false);
    expect(surfaceOf(b[1][3])).toBe("packed");
    expect(surfaceOf(b[2][2])).toBe("packed");
    expect(surfaceOf(b[3][1])).toBe("packed");
    expect(surfaceOf(b[2][1])).toBe("mirror");
    expect(surfaceOf(b[0][0])).toBe("drift");
  });
  it("turns the deadly tiles into open sea for Polar Pickup", () => {
    const b = boardMap(map, true);
    expect(surfaceOf(b[0][0])).toBe("water");
    expect(surfaceOf(b[1][2])).toBe("ice");
    expect(b.map((r) => r.length)).toEqual(map.map((r) => r.length));
  });
  it("maps server units to metres (32 units = one 2 m tile)", () => {
    expect(toMetres(32, 64)).toEqual([2, 4]);
    expect(toMetres(16, 0)).toEqual([1, 0]);
  });
  it("keys boards by level and theme", () => {
    expect(boardKey(2, true)).not.toBe(boardKey(2, false));
    expect(boardKey(1, false)).not.toBe(boardKey(2, false));
  });
});
