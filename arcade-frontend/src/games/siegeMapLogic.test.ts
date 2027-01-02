// @ts-expect-error node types are not installed; vitest runs in node
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { KERB, SiegeMap, WALL, type MapFile } from "./siegeMapLogic";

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
