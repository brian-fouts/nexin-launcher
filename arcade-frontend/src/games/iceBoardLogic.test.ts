import { describe, expect, it } from "vitest";
import { boardKey, boardMap, toMetres } from "./iceBoardLogic";
import { surfaceOf } from "../art/terrainLogic";
import iceBoardSrc from "./iceBoard.ts?raw";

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

describe("the board's landscape buffer is culled by cells (plan step 11: buffer inside the frame budget)", () => {
  it("pieces go into cells by their centre; whole-map pieces stay out", async () => {
    const { CULL_CELL, cullCellOf, METRES_PER_TILE } = await import("./iceBoardLogic");
    const cell = CULL_CELL * METRES_PER_TILE;
    expect(cullCellOf([0, 0, 24, 24], cell)).toBe("0,0");
    expect(cullCellOf([-50, -50, -26, -26], cell)).toBe("-1,-1"); // the buffer, past the map's edge
    expect(cullCellOf([cell + 1, 2, cell + 20, 20], cell)).toBe("1,0");
    expect(cullCellOf([0, 0, 290, 194], cell)).toBeNull(); // a whole-map layer (Ice L1 is 290 x 194 m)
  });
  it("a cell is drawn when it touches the view grown by the margin (shadows and leaning pines)", async () => {
    const { CULL_MARGIN, overlaps } = await import("./iceBoardLogic");
    const view: [number, number, number, number] = [100, 100, 160, 135];
    expect(overlaps([110, 110, 120, 120], view, CULL_MARGIN)).toBe(true);
    expect(overlaps([160 + CULL_MARGIN - 1, 100, 200, 120], view, CULL_MARGIN)).toBe(true);
    expect(overlaps([160 + CULL_MARGIN + 1, 100, 200, 120], view, CULL_MARGIN)).toBe(false);
    expect(overlaps([0, 0, 100 - CULL_MARGIN - 1, 50], view, CULL_MARGIN)).toBe(false);
    expect(CULL_MARGIN).toBeGreaterThanOrEqual(12); // > a pine's lean at the board's tilt and its shadow
  });
  it("the board puts its pieces in cells, culls them each frame and freezes the land's matrices", () => {
    expect(iceBoardSrc).toMatch(/this\.cellLand\(this\.land\)/);
    expect(iceBoardSrc).toMatch(/c\.g\.visible = overlaps\(c\.box, view, CULL_MARGIN\)/);
    expect(iceBoardSrc).toMatch(/matrixWorldAutoUpdate = false/);
  });
});

describe("the landscape buffer's pines (step 11)", () => {
  it("stand dense along the map's edge and thinner deep in the buffer (GPU: half a screen of forest in a corner)", async () => {
    const { treeSpots, BUFFER_EDGE } = await import("../art/terrainLogic");
    const cols = 50, rows = 25, margin = 30;
    const map = Array.from({ length: rows }, (_, r) => (r === 12 ? ".".repeat(cols) : "#".repeat(cols)));
    const spots = treeSpots(map, margin);
    const past = ([x, z]: [number, number, number]) => Math.max(-x, -z, x - cols, z - rows);
    const near = spots.filter((p) => past(p) > 0 && past(p) < BUFFER_EDGE).length;
    const deep = spots.filter((p) => past(p) >= BUFFER_EDGE).length;
    // per tile of area: the ring 0..BUFFER_EDGE vs BUFFER_EDGE..margin
    const area = (a: number, b: number) => (cols + 2 * b) * (rows + 2 * b) - (cols + 2 * a) * (rows + 2 * a);
    const nearD = near / area(0, BUFFER_EDGE), deepD = deep / area(BUFFER_EDGE, margin);
    expect(deepD).toBeGreaterThan(0.05); // still a forest out there, not a bare plain
    expect(deepD).toBeLessThan(nearD * 0.75);
  });
});

