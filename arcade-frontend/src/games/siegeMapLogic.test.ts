// @ts-expect-error node types are not installed; vitest runs in node
import { createHash } from "node:crypto";
// @ts-expect-error node types are not installed; vitest runs in node
import { readFileSync, readdirSync } from "node:fs";
import { expect, it } from "vitest";
import { KERB, SiegeMap, WALL, mapUrl, type MapFile } from "./siegeMapLogic";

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
  for (const [f, id, hash] of hashed) { const raw = readFileSync(`public/siege/${f}`); expect(createHash("sha256").update(raw).digest("hex").slice(0, 12), f).toBe(hash); expect(new SiegeMap(JSON.parse(String(raw))).size).toBe(id === "dropship" ? 60 : 100); expect(mapUrl(id, hash)).toBe(`/siege/${f}`); }
  const now = createHash("sha256").update(readFileSync("public/siege/cinder-basin.json")).digest("hex").slice(0, 12), names = hashed.map((m) => m[2]);
  expect(names).toContain(now); expect(names).toContain("ae0626dbece1"); // live 2027-01-02
});

it("is served by nginx under that name for ever, an older page's ?v=<hash> gets the same file, and a missing one is never the page itself", () => {
  const n = String(readFileSync("nginx.conf", "utf8")), block = (start: string) => { const i = n.indexOf(start); expect(i, start).toBeGreaterThan(0); return n.slice(i, n.indexOf("\n    }\n", i)); };
  const by = block("location ~ ^/siege/[a-z-]+\\.[0-9a-f]+\\.json$ {"); expect(by).toContain("max-age=31536000, immutable\";"); expect(by).toContain("try_files $uri =404;"); expect(by).toContain("error_page 404 = @missing_asset;");
  const old = block("location ~ ^/siege/(?<siege_map>[a-z-]+)\\.json$ {"); expect(old).toContain("try_files /siege/$siege_map.$arg_v.json $uri =404;"); expect(old).toContain("no-cache");
});

it("reads the dropship: a deck where nobody fights, and a pit in its middle to walk into", () => {
  const name = (readdirSync("public/siege") as string[]).find((f) => f.startsWith("dropship."))!, ship = new SiegeMap(JSON.parse(readFileSync(`public/siege/${name}`, "utf8")) as MapFile);
  const [x, y, r] = ship.pit!; expect(r).toBeGreaterThan(2); expect(ship.at(Math.floor(x), Math.floor(y))).toBe(0); expect(ship.isHaven(Math.floor(x), Math.floor(y))).toBe(true); expect(new SiegeMap(file).pit).toBe(null);
});
