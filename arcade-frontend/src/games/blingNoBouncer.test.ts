// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// owner 2026-12-11: "the boss fight is not supposed to be there" (plan step 2, tech B5): Bling My Grunt has no Bouncer,
// so it never fetches the troll (the Menagerie keeps it) and its middle plot is baked like every other plot.
const src = readFileSync(new URL("./bling.ts", import.meta.url), "utf8") as string;
const code = src.split("\n").filter((l) => !l.trim().startsWith("//")).join("\n");

describe("Bling My Grunt without the Bouncer", () => {
  it("loads no troll model layer", () => {
    expect(code).not.toMatch(/troll/i);
    expect(code).not.toMatch(/modelLayer|ModelLayer/);
  });
  it("draws no Bouncer, boss bar, boss toast or minimap mark", () => {
    expect(code).not.toMatch(/bouncer|boss|boss_down|smash/i);
  });
  it("bakes no cobbled arena: the middle plot looks like any other", () => {
    expect(code).not.toMatch(/paving|stat\.middle/);
  });
});
