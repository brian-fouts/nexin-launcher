import { describe, expect, it } from "vitest";
import { followPoint, GARAGE_HIT, onGarage, selectedPaths } from "./blingInput";

// snapshot rows: [id, owner, x, y, hp, fight, own orders]
const units = [[1, "me", 0, 0, 1, 0, 0], [2, "me", 10, 20, 1, 0, 1], [3, "foe", 500, 500, 1, 0, 0], [4, "me", 30, 40, 1, 0, 1]];

describe("Bling: the Garage is easy to click", () => {
  it("a click that just misses the fortress (radius 50) still opens the shop, open ground doesn't", () => {
    expect(onGarage(1000, 1000, 1000, 1000)).toBe(true);
    expect(onGarage(1070, 1000, 1000, 1000)).toBe(true); // the old 62-unit circle missed this
    expect(onGarage(1000, 900, 1000, 1000)).toBe(true); // up on the towers
    expect(onGarage(1000 + GARAGE_HIT.rx + 5, 1000, 1000, 1000)).toBe(false);
    expect(onGarage(1000, 1150, 1000, 1000)).toBe(false); // the yard below it is still ground (rally point)
  });
});

describe("Bling: the Follow camera", () => {
  it("follows the selected grunts, else all mine, else nothing; reuses its output object", () => {
    const out = { x: 0, y: 0, n: 0 };
    expect(followPoint(units, "me", new Set([2, 4]), out)).toBe(out);
    expect(out).toEqual({ x: 20, y: 30, n: 2 });
    expect(followPoint(units, "me", new Set([3]), out)).toEqual({ x: 40 / 3, y: 20, n: 3 }); // 3 isn't mine
    expect(followPoint(units, "nobody", new Set(), out).n).toBe(0);
  });
});

describe("Bling: queued paths on the ground", () => {
  const paths: [number[], number[][]][] = [[[2, 4], [[100, 100], [200, 100]]], [[1], [[0, 300]]]];
  it("only the selected grunts' paths, from the middle of those grunts", () => {
    expect(selectedPaths(paths, units, new Set([2, 4]))).toEqual([{ x: 20, y: 30, q: [[100, 100], [200, 100]] }]);
    expect(selectedPaths(paths, units, new Set([4, 1])).map((p) => [p.x, p.y])).toEqual([[30, 40], [0, 0]]);
    expect(selectedPaths(paths, units, new Set())).toEqual([]);
    expect(selectedPaths(undefined, units, new Set([1]))).toEqual([]);
  });
});
