import { describe, expect, it } from "vitest";
import { boardKey, boardMap, toMetres } from "./iceBoardLogic";
import { surfaceOf } from "../art/terrainLogic";

describe("ice board", () => {
  const map = ["#####", "#S.B#", "#m*f#", "#o_E#", "#####"];
  it("puts items on packed snow", () => {
    const b = boardMap(map);
    expect(surfaceOf(b[1][3])).toBe("packed");
    expect(surfaceOf(b[2][2])).toBe("packed");
    expect(surfaceOf(b[3][1])).toBe("packed");
    expect(surfaceOf(b[2][1])).toBe("mirror");
    expect(surfaceOf(b[0][0])).toBe("drift");
  });
  it("keeps snow banks round the ice (no open sea: owner)", () => {
    const b = boardMap(map);
    expect(b.join("")).not.toContain("~");
    expect(surfaceOf(b[1][2])).toBe("ice");
    expect(b.map((r) => r.length)).toEqual(map.map((r) => r.length));
  });
  it("scatters a few boulders deep in the banks, never next to a path", () => {
    const big = Array.from({ length: 20 }, (_, r) => (r === 10 ? "#".repeat(8) + "_".repeat(24) + "#".repeat(8) : "#".repeat(40)));
    const b = boardMap(big);
    const rocks: [number, number][] = [];
    b.forEach((row, r) => [...row].forEach((ch, c) => { if (ch === "r") rocks.push([c, r]); }));
    expect(rocks.length).toBeGreaterThan(0);
    expect(rocks.length).toBeLessThan(40 * 20 * 0.25);
    for (const [c, r] of rocks) expect(Math.abs(r - 10) >= 2 || c < 7 || c > 32).toBe(true);
    expect(b[10].slice(8, 32)).toBe(big[10].slice(8, 32)); // the path itself is untouched
  });
  it("maps server units to metres (32 units = one 2 m tile)", () => {
    expect(toMetres(32, 64)).toEqual([2, 4]);
    expect(toMetres(16, 0)).toEqual([1, 0]);
  });
  it("keys boards by level and map", () => {
    expect(boardKey(2, ["#.#"])).not.toBe(boardKey(2, ["#_#"]));
    expect(boardKey(1, map)).not.toBe(boardKey(2, map));
    expect(boardKey(1, map)).toBe(boardKey(1, [...map]));
  });
  it("puts the skates (K) on packed snow and keeps black ice (u) as ice", () => {
    const m = boardMap(["#####", "#SKu#", "#####"]);
    expect(m[1][2]).toBe("_");
    expect(m[1][3]).toBe("u");
  });
  it("paves a milestone's ground pad with bricks, not the ice next to it", () => {
    const m = boardMap(["#####", "#___.", "#_M_.", "#___.", "#####"]);
    expect(m.slice(1, 4).map((r) => r.slice(1, 5))).toEqual(["MMM.", "MMM.", "MMM."]);
  });
});

describe("pines clear of the paths (owner: angled camera; tall pines must not hide the way)", () => {
  it("drops a pine with ice just north of it, keeps one deep in the snow", async () => {
    const { pinesClearOfPaths } = await import("./iceBoardLogic");
    const map = ["##########", "#........#", "##########", "##########", "##########", "##########", "##########", "##########"];
    const kept = pinesClearOfPaths([[4.5, 3.5, 1], [4.5, 6.5, 1]], map);
    expect(kept).toEqual([[4.5, 6.5, 1]]);
  });
  it("Polar's rock tiles stay snow-capped boulders on the board", () => {
    const board = boardMap(["#####", "#_r_#", "#S.E#", "#####"]);
    expect(board[1][2]).toBe("r");
    expect(surfaceOf(board[1][2])).toBe("rock");
    expect(surfaceOf(board[1][1])).toBe("packed");
  });
});
