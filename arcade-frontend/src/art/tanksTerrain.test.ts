import { describe, expect, it } from "vitest";
import terrainJson from "../../public/art-textures/tanks/terrain.json?raw";
import mapFile from "../games/tanksMap.json";
import { TankMap } from "../games/tanksDrive";
import { chance, EDGE, Terrain, type Info } from "./tanksTerrain";
import { TanksGround, wanted } from "./tanksGround";

const info = JSON.parse(terrainJson) as Info, map = new TankMap(mapFile);
const w = new Terrain({ size: map.size, tiles: map.tiles, roads: mapFile.roads }, info);
describe("Nexin Tanks' ground", () => {
  it("draws the same lots as the artist's preview", () => {
    expect([[0, 0, 0], [1, 2, 3], [-5, 7, 11], [511, 300, 7]].map(([a, b, c]) => chance(a, b, c))).toEqual([0, 1051857117, 919820142, 3412642706]);
    expect(w.rocks.length).toBe(7326);
  });
  it("covers every rock tile with a boulder, and nothing else", () => {
    const n = w.wide, got = new Uint8Array(n * n), K = info.rock.kinds;
    for (const [x, y, k, f, s] of w.rocks) {
      const tw = Math.max(1, Math.floor((f ? K[k].th : K[k].tw) * s)), th = Math.max(1, Math.floor((f ? K[k].tw : K[k].th) * s));
      for (let j = 0; j < th; j++) got.fill(1, (y + EDGE + j) * n + x + EDGE, (y + EDGE + j) * n + x + EDGE + tw);
    }
    expect(got.every((v, i) => (v === 1) === (w.t[i] === 2))).toBe(true);
  });
  it("puts nothing on the ground near rock or lava, and is rock beyond the edge", () => {
    for (let p = 0; p < 60; p += 7) for (const [x, y] of w.dressing(p, 9, false)) expect(w.at(Math.floor(x), Math.floor(y))).toBe(0);
    expect([w.at(-1, 50), w.at(-31, -31), w.at(map.size + 20, 9), w.at(-500, 9)]).toEqual([2, 2, 2, 2]);
  });
  it("asks for what shows first, nearest the middle, then a ring round it", () => {
    const l = wanted(-100, 300, 1920, 720, 312, 1), shown = l.filter((q) => q.shown);
    expect(shown.length).toBe(7 * 4); expect(l.length).toBe(9 * 6); expect(l.slice(0, shown.length).every((q) => q.shown)).toBe(true);
    expect(Math.hypot((l[0].x + 0.5) * 312 - 860, (l[0].y + 0.5) * 312 - 660)).toBeLessThan(312);
  });
  it("shows plain earth, never the last picture, where a piece is still being made", () => {
    const fills: number[][] = [], g = { fillRect: (...a: number[]) => fills.push(a), drawImage: () => 0 }, asked: string[] = [];
    const ground = new (TanksGround as any)({}, (x: number, y: number) => asked.push(`${x},${y}`), () => 0) as TanksGround;
    expect(ground.draw(g as any, 0, 0, 640, 320, 20, 0)).toBe(false);
    expect(asked.length).toBe(2); expect(fills.length).toBe(4 * 2); expect(fills).toContainEqual([480, 160, 160, 160]);
  });
});
