// @ts-expect-error node types are not installed; vitest runs in node
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { KERB, OPEN, SiegeMap, WALL, type MapFile } from "./siegeMapLogic";

const file = JSON.parse(readFileSync("public/siege/cinder-basin.json", "utf8")) as MapFile;

it("reads the kerbs of Cinder Basin, and a file without them as before", () => {
  const map = new SiegeMap(file), { kerbs, ...old } = file, plain = new SiegeMap(old);
  expect(kerbs!.length).toBeGreaterThan(10);
  for (const [x, y] of kerbs!) {
    expect(map.at(x, y)).toBe(KERB);
    expect(plain.at(x, y)).toBe(WALL);
  }
  expect(map.cells.filter((c) => c === KERB).length).toBe(kerbs!.length);
});

it("reads The Diggings, whose mode isn't built yet: soft earth only on open ground", () => {
  const dig = JSON.parse(readFileSync("public/siege/the-diggings.json", "utf8")) as MapFile, map = new SiegeMap(dig), raw = atob(dig.earth!);
  let soft = 0;
  for (let i = 0; i < map.size ** 2; i++) if ((raw.charCodeAt(i >> 2) >> ((i & 3) * 2)) & 3) { soft++; expect(map.cells[i]).toBe(OPEN); }
  expect(soft).toBeGreaterThan(2000);
  expect(map.isHaven(50, 95)).toBe(true);
});
