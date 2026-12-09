import { describe, expect, it } from "vitest";
import { followPoint, GARAGE_HIT, onGarage, SEL_HINT, selectedPaths } from "./blingInput";

// snapshot rows: [id, owner, x, y, hp, fight, own orders]
const units = [[1, "me", 0, 0, 1, 0, 0], [2, "me", 10, 20, 1, 0, 1], [3, "foe", 500, 500, 1, 0, 0], [4, "me", 30, 40, 1, 0, 1]];

describe("Bling: the Garage is easy to click", () => {
  // the verifier's clicks at 1280 x 720 (Manual camera, default zoom: canvas 576 px tall, so 576 / 1100 px a world
  // unit; the Garage's centre at (640, 330) on screen); all of them are on the drawn fortress
  const s = 576 / 1100, G = { x: 1000, y: 1000 };
  const world = ([sx, sy]: number[]) => [G.x + (sx - 640) / s, G.y + (sy - 330) / s];
  it("every click on the drawn fortress opens the shop", () => {
    for (const p of [[700, 330], [580, 330], [640, 275], [720, 300], [560, 360], [700, 250], [600, 380], [640, 330], [640, 385], [640, 236], [640, 240], [640, 255], [690, 255], [590, 255]]) {
      const [x, y] = world(p);
      expect(onGarage(x, y, G.x, G.y), `screen ${p}`).toBe(true);
    }
  });
  it("open ground round it is still ground (the rally point)", () => {
    for (const p of [[540, 330], [740, 330], [640, 190], [640, 405], [760, 200], [500, 250]]) {
      const [x, y] = world(p);
      expect(onGarage(x, y, G.x, G.y), `screen ${p}`).toBe(false);
    }
    expect(GARAGE_HIT.half).toBeGreaterThan(0);
  });
  it("the selection hint fits the status box", () => {
    expect(SEL_HINT.length).toBeLessThanOrEqual(40); // ~6 px a character at 11 px in a 240 px box
    expect(SEL_HINT).toContain("shift");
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
