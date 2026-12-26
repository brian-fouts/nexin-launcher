// Of Fire and Fang step 25 part B: the three plan pictures (brief of-fire-and-fang-plans.md section 4): 256 x 256 WebP, at
// most 60 KB, content-hashed names, credited, the same files on the Stronghold page.
// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { createHash } from "node:crypto";
// @ts-ignore: as above
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

const DIR = new URL("../../public/sprites/of-fire-and-fang-plans/", import.meta.url), PAGE = new URL("../../../matchmaker-frontend/src/pages/fangPlans/", import.meta.url);
const list = JSON.parse(readFileSync(new URL("plans.json", DIR), "utf8")) as { size: number; pictures: Record<string, string> };
describe("the plan pictures", () => {
  it("are the three plans, and nothing else lies there", () => {
    expect(Object.keys(list.pictures)).toEqual(["stone-ring", "firelight", "watchposts"]);
    for (const d of [DIR, PAGE]) expect(readdirSync(d).sort()).toEqual([...Object.values(list.pictures), "CREDITS.txt", "plans.json"].sort());
  });
  for (const [plan, name] of Object.entries(list.pictures)) it(`${plan}: 256 x 256 WebP, at most 60 KB, named by its content, the same on the page`, () => {
    const b = readFileSync(new URL(name, DIR));
    expect(b.toString("latin1", 0, 4) + b.toString("latin1", 8, 15)).toBe("RIFFWEBPVP8");
    expect([b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff]).toEqual([256, 256]);
    expect(b.length).toBeLessThanOrEqual(60 * 1024);
    expect(name).toBe(`${plan}-${createHash("sha256").update(b).digest("hex").slice(0, 8)}.webp`);
    expect(readFileSync(new URL(name, PAGE)).equals(b)).toBe(true);
  });
  it("say where they come from", () => expect(readFileSync(new URL("CREDITS.txt", DIR), "utf8")).toMatch(/Nexin[\s\S]*Poly Haven CC0/));
});
