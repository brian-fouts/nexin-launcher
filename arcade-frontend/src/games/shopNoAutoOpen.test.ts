// Owner 2026-12-11: "shop should never pop up automatically in any map" (plan docs/arcade/chonk-sticks.md step 1,
// tech C5). Grep-style: in every game with a shop popover, opening it happens only in a key / click handler.
// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

const dir = new URL("./", import.meta.url);
const games: { f: string; src: string }[] = (readdirSync(dir) as string[]).filter((f: string) => f.endsWith(".ts") && !f.includes(".test.") && !f.includes(".fixture."))
  .map((f: string) => ({ f, src: readFileSync(new URL(f, dir), "utf8") as string }))
  .filter(({ src }: { src: string }) => src.includes("new Shop("));

/** The `{ ... }` body that starts at the first "{" at or after `from` (braces matched; strings ignored, fine here). */
function body(src: string, from: number): string {
  const open = src.indexOf("{", from);
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}" && --depth === 0) return src.slice(open, i + 1);
  }
  throw new Error("unbalanced braces");
}
const OPEN = /\bshop\??\.(open|toggle)\(/g;

describe("no game opens its shop by itself (tech C5)", () => {
  it("finds the shop games (Bling, Castle Squabble, Chonk, Flintlock)", () => {
    expect(games.map((g) => g.f).sort()).toEqual(["bling.ts", "castle.ts", "chonk.ts", "flintlock.ts"]);
  });
  for (const { f, src } of games) {
    it(`${f}: shop.open()/toggle() only inside toggleShop or a tile's onClick`, () => {
      const at = src.indexOf("const toggleShop = ");
      expect(at, "one toggleShop for the key/click handlers").toBeGreaterThan(-1);
      const ts = body(src, at), tsAt = src.indexOf(ts, at);
      for (const m of src.matchAll(OPEN)) {
        const inToggle = m.index! > tsAt && m.index! < tsAt + ts.length;
        const line = src.slice(src.lastIndexOf("\n", m.index!) + 1, src.indexOf("\n", m.index!));
        expect(inToggle || /onClick: \(\) => shop\?\.toggle\(\)/.test(line), `${f}: ${line.trim()}`).toBe(true);
      }
    });
    it(`${f}: state() and frame() never open it (they may only close it)`, () => {
      for (const name of ["state(", "frame("]) {
        const at = src.indexOf(`\n    ${name}`);
        expect(at, name).toBeGreaterThan(-1);
        const b = body(src, at);
        expect(b).not.toMatch(/toggleShop\(/);
        expect(b).not.toMatch(OPEN);
        expect(b).not.toMatch(/=== "open"/);
      }
    });
  }
});
