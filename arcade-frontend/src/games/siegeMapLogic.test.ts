// @ts-expect-error node types are not installed; vitest runs in node
import { createHash } from "node:crypto";
// @ts-expect-error node types are not installed; vitest runs in node
import { readFileSync, readdirSync } from "node:fs";
import { expect, it } from "vitest";
import { KERB, OPEN, ROAD, SiegeMap, WALL, mapUrl, offRoad, type MapFile } from "./siegeMapLogic";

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

it("has every map that was ever live under the hash of its contents, and asks for the one its server plays on", () => {
  const hashed = (readdirSync("public/siege") as string[]).map((f) => /^([a-z-]+)\.([0-9a-f]{12})\.json$/.exec(f)).filter((m) => m) as RegExpExecArray[];
  for (const [f, id, hash] of hashed) { const raw = readFileSync(`public/siege/${f}`); expect(createHash("sha256").update(raw).digest("hex").slice(0, 12), f).toBe(hash); expect(new SiegeMap(JSON.parse(String(raw))).size).toBe(100); expect(mapUrl(id, hash)).toBe(`/siege/${f}`); }
  const now = createHash("sha256").update(readFileSync("public/siege/cinder-basin.json")).digest("hex").slice(0, 12), names = hashed.map((m) => m[2]);
  expect(names).toContain(now); expect(names).toContain("ae0626dbece1"); // live 2027-01-02
});

it("is served by nginx under that name for ever, an older page's ?v=<hash> gets the same file, and a missing one is never the page itself", () => {
  const n = String(readFileSync("nginx.conf", "utf8")), block = (start: string) => { const i = n.indexOf(start); expect(i, start).toBeGreaterThan(0); return n.slice(i, n.indexOf("\n    }\n", i)); };
  const by = block("location ~ ^/siege/[a-z-]+\\.[0-9a-f]+\\.json$ {"); expect(by).toContain("max-age=31536000, immutable\";"); expect(by).toContain("try_files $uri =404;"); expect(by).toContain("error_page 404 = @missing_asset;");
  const old = block("location ~ ^/siege/(?<siege_map>[a-z-]+)\\.json$ {"); expect(old).toContain("try_files /siege/$siege_map.$arg_v.json $uri =404;"); expect(old).toContain("no-cache");
});

it("the large map's roads are clear all the way, and go indoors only through the halls for cars", () => {
  const big = JSON.parse(readFileSync("public/siege/cinder-basin-200.json", "utf8")) as MapFile, m = new SiegeMap(big), floors = atob(big.floors!), n = big.size;
  expect(file.roads).toBeUndefined();
  let on = 0, indoors = 0;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (offRoad(big.roads!, x + 0.5, y + 0.5) > ROAD - 0.75) continue;
    if ((floors.charCodeAt((y * n + x) >> 2) >> (((y * n + x) & 3) * 2)) & 3) { indoors++; continue; }
    on++; expect(m.at(x, y), `${x},${y}`).toBe(OPEN);
  }
  expect(on).toBeGreaterThan(1000); expect(indoors).toBeLessThan(on * 0.1);
  expect(offRoad([], 5, 5)).toBe(99); expect(offRoad([[[0, 0], [10, 0]]], 5, 1.5)).toBe(1.5); expect(offRoad([[[0, 0], [10, 0]]], 13, 4)).toBe(5);
});
