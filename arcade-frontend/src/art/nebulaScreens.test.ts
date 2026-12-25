// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { infoFor } from "../info";
import { teamHeading } from "../summaryLogic";
import { NEBULA_TEAMS } from "./nebulaMaterial";
import { headingTeam, plainHeading, soundWord, dressNebula } from "./nebulaScreens";

describe("Nexin Nebula results", () => {
  it("each team's heading finds its emblem, and the shared trophy is left out", () => {
    NEBULA_TEAMS.forEach((t, i) => {
      for (const o of [{ won: true }, { won: false }, { won: false, draw: true }]) {
        const { text } = teamHeading({ name: t.name, note: "12 kills", ...o });
        expect(headingTeam(text)).toBe(i); expect(plainHeading(text)).toMatch(/^(Winners|Defeated|Draw): \w+ \(12 kills\)$/);
      }
    });
    expect(headingTeam("Defeated: The rest")).toBe(-1);
  });
  it("nothing of the half-built game shows round the loading card; the results leave the map in sight", () => {
    const on = new Set<string>(), overlay = { classList: { add: (c: string) => on.add(c), toggle: (c: string, yes: boolean) => (yes ? on.add(c) : on.delete(c)) }, querySelector: () => null } as unknown as HTMLElement;
    dressNebula(overlay, true); expect(on.has("neb-wait")).toBe(true); dressNebula(overlay); expect(on.has("neb-wait")).toBe(false);
    expect(readFileSync("src/art/nebulaScreens.css", "utf8")).toMatch(/\.neb-wait \{ background: #[0-9a-f]{6}; \}/); // opaque
    const main = readFileSync("src/main.ts", "utf8");
    for (const f of ["renderStarting", "renderLoading"]) expect(main.split(`function ${f}(`)[1].split("\n  }\n")[0]).toContain("dress?.(overlay, true)");
    expect(main).toContain('worded && k === "d" ? ""'); expect(main).toContain('worded ? "Look at the map" : "Look at the board"'); // the most deaths is no best score
  });
  it("no emoji or system glyph in any of this game's files, its texts or its page's shell", () => {
    const glyph = /[\u2190-\u21ff\u2300-\u27bf\u2b00-\u2bff]|\p{Extended_Pictographic}/u;
    for (const d of ["src/games/", "src/art/"]) for (const f of readdirSync(d) as string[]) if (/^nebula.*\.(ts|css|json)$/.test(f) && !/test|fixture/.test(f)) {
      const text = (readFileSync(d + f, "utf8") as string).replace(/\\u([0-9a-f]{4})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
      expect(text.match(glyph)?.[0], f).toBeUndefined();
    }
    const g = infoFor("nexin-nebula")!; expect([g.tagline, g.fun, ...g.controls, soundWord(true), soundWord(false)].join(" ")).not.toMatch(glyph);
    const main = readFileSync("src/main.ts", "utf8") as string;
    for (const l of main.split("\n").filter((l) => glyph.test(l.replace(/\/\/.*/, "")))) expect(l, l).toMatch(/worded \?|p\.bot \? " /); // other games only
  });
  it("promises only what this release has", () => {
    const g = infoFor("nexin-nebula")!; expect([g.tagline, g.fun, ...g.controls].join(" ")).not.toMatch(/five|fighter|cruiser|interceptor|gunship|frigate|dreadnought|laser|railgun|plasma|missile/i);
  });
});
