// Owner 2026-12-11: "shop should never pop up automatically in any map" (plan docs/arcade/chonk-sticks.md step 1,
// tech C5). Grep-style: in every game with a shop popover, opening it happens only in a key / click handler.
// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

const dir = new URL("./", import.meta.url);
const all: { f: string; src: string }[] = (readdirSync(dir) as string[]).filter((f: string) => f.endsWith(".ts") && !f.includes(".test.") && !f.includes(".fixture."))
  .map((f: string) => ({ f, src: readFileSync(new URL(f, dir), "utf8") as string }))
  .filter(({ src }: { src: string }) => src.includes("new Shop("));
const games = all.filter(({ f }) => f !== "nebulaGarage.ts"); // no toggleShop: nebulaGarage.test.ts presses every key and plays every view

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
// any popover: the shop, and Flintlock's Armory (step 3: Supplies and the Armory are two `Shop`s)
const OPEN = /\b(shop|armory|build|smithy|targetPanel)[?!]?\.(open|toggle)\(/g;
const OPEN_ANY = /\b\w+[?!]?\.(open|toggle)\(\)/g;

describe("no game opens its shop by itself (tech C5)", () => {
  it("finds the shop games (Bling, Castle Squabble, Chonk, Of Fire and Fang, Flintlock)", () => {
    expect(games.map((g) => g.f).sort()).toEqual(["bling.ts", "castle.ts", "chonk.ts", "fang.ts", "flintlock.ts"]);
    expect(all).toHaveLength(games.length + 1);
  });
  it("Nexin Nebula: opened in one place, called from the B key and a click on the hint only", () => {
    const read = (f: string) => readFileSync(new URL(f, dir), "utf8") as string, own = read("nebulaGarage.ts"), client = read("nebula.ts");
    expect(own.match(/\.open\(/g)).toHaveLength(1); expect(own.match(/\.toggle\(/g)).toHaveLength(1);
    expect(own).toMatch(/private click = \(\) => \{ if \(this\.hint\) this\.toggle\(\); \};/);
    expect(client.match(/garage\??\.toggle\(/g)).toHaveLength(1); expect(client).toMatch(/!e\.repeat && e\.code === "KeyB"\) \{ garage\?\.toggle\(\); return; \}/);
  });
  for (const { f, src } of games) {
    it(`${f}: shop.open()/toggle() only inside toggleShop or a tile's onClick`, () => {
      const at = src.indexOf("const toggleShop = ");
      expect(at, "one toggleShop for the key/click handlers").toBeGreaterThan(-1);
      const ts = body(src, at), tsAt = src.indexOf(ts, at);
      for (const m of src.matchAll(OPEN)) {
        const inToggle = m.index! > tsAt && m.index! < tsAt + ts.length;
        const line = src.slice(src.lastIndexOf("\n", m.index!) + 1, src.indexOf("\n", m.index!));
        if (/^    targetPanel\.open\(\); paintTargets\(\);$/.test(line)) { expect(body(src, src.indexOf("const toggleVillage = ")), f).toContain(line); continue; } // Fang's Village: U or its buttons
        if (/toggleForge|smithy\.toggle\(\); paintForge/.test(line)) continue; // Fang's forge: C or a click on it (checked below)
        expect(inToggle || /onClick: \(\) => shop\?\.toggle\(\)/.test(line), `${f}: ${line.trim()}`).toBe(true);
      }
    });
    it(`${f}: every popover variable is one the grep knows (no Shop the OPEN grep would miss)`, () => {
      for (const m of src.matchAll(/const (\w+) = [^;]*new Shop\(/g)) expect(["shop", "armory", "build", "smithy"], f).toContain(m[1]); // build: Castle Squabble's Build menu
      for (const m of src.matchAll(OPEN_ANY)) expect(m[0], f).toMatch(new RegExp(OPEN.source));
    });
    it(`${f}: state() and frame() never open it (they may only close it)`, () => {
      for (const name of ["state(", "frame("]) {
        const at = src.indexOf(`\n    ${name}`);
        expect(at, name).toBeGreaterThan(-1);
        const b = body(src, at);
        expect(b).not.toMatch(/toggleShop\(|toggleForge\(|toggleVillage\(/);
        expect(b).not.toMatch(OPEN);
        expect(b).not.toMatch(/=== "open"/);
      }
    });
  }
});

describe("Flintlock: Supplies and the Armory are both under the grep (CTO round 2)", () => {
  const src = games.find((g) => g.f === "flintlock.ts")!.src;
  it("has two popovers, each with its own close-only ShopAvailability", () => {
    expect(src.match(/new Shop\(/g)).toHaveLength(2);
    expect(src).toMatch(/const armory = [^;]*new Shop\(c\.hud, SHOPS\["capture-the-flag-armory"\]/);
    expect(src.match(/new ShopAvailability\(\)/g)).toHaveLength(2);
    expect(src).toMatch(/if \(armoryAvail\.update\(ok, armory\.isOpen\) === "close"\) armory\.close\(\);/);
  });
  it("the Armory opens only inside toggleShop", () => {
    const at = src.indexOf("const toggleShop = ");
    const ts = body(src, src.indexOf("=>", at));
    expect(ts).toMatch(/armory!\.open\(\)/);
    const outside = src.slice(0, src.indexOf(ts)) + src.slice(src.indexOf(ts) + ts.length);
    expect(outside).not.toMatch(/\barmory[?!]?\.(open|toggle)\(/);
  });
});
