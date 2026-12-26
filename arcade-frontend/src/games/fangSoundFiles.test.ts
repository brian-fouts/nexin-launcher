// Of Fire and Fang's own recorded sound set (ff_*, step 11 task 3): every clip of the brief is in public/sfx, credited,
// within the 700 KB budget, and none is in the global FILES list every game fetches on unlock (Fang loads its own).
// @ts-ignore: Node builtins (vitest runs in Node; the app has no @types/node)
import { readdirSync, readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FF_CLIPS } from "./fangSound";

const audioSrc = readFileSync(new URL("../audio.ts", import.meta.url), "utf8");
const filesList = audioSrc.slice(audioSrc.indexOf("export const FILES"), audioSrc.indexOf("];", audioSrc.indexOf("export const FILES")) + 2);

const DIR = new URL("../../public/sfx/", import.meta.url);
const CLIPS = ("ff_bell ff_bow_loose ff_arrow_wood ff_arrow_body ff_arrow_ground ff_swing ff_hit_body ff_claw ff_hiss ff_feed "
  + "ff_hurt ff_fall ff_burn ff_fire_catch ff_fire_loop ff_chop ff_stone ff_water ff_build ff_batter ff_wall_break "
  + "ff_bear ff_boar ff_wolf ff_deer ff_amb_day ff_amb_night ff_dawn ff_dusk ff_torch ff_loon "
  + "ff_repair ff_repair_stone ff_bar_break ff_brazier_fall " // the repairs (step 12)
  + "ff_anvil").split(" "); // villager skills (step 19)

// + the Epidemic Sound files (pass B: ff_stone, ff_wall_break; ff_loon, the owner's pick): never in git, deploy.sh copies them in (the catalogue
// check makes sure they are there); CREDITS.txt marks them "Epidemic Sound (subscription)".
const EPIDEMIC = [...readFileSync(new URL("CREDITS.txt", DIR), "utf8").matchAll(/^ {2}(ff_\w+)\.mp3: Epidemic Sound \(subscription\)$/gm)].map((m) => m[1]);

describe("Fang sound files", () => {
  // Epidemic files are never in git, but a CI build copies them in from the private sfx image: count them once.
  const files: string[] = readdirSync(DIR).filter((f: string) => f.startsWith("ff_") && !EPIDEMIC.includes(f.replace(/\.mp3$/, "")));
  it("has exactly the brief's clips as mono mp3 files", () => {
    expect(EPIDEMIC.sort()).toEqual(["ff_loon", "ff_stone", "ff_wall_break"]);
    expect([...files, ...EPIDEMIC.map((c) => c + ".mp3")].sort()).toEqual(CLIPS.map((c) => c + ".mp3").sort());
  });
  it("stays within 700 KB together", () => {
    const total = files.reduce((s: number, f: string) => s + statSync(new URL(f, DIR)).size, 0);
    expect(total).toBeLessThanOrEqual(700 * 1024);
  });
  it("credits every clip with its Freesound CC0 source", () => {
    const credits = readFileSync(new URL("CREDITS.txt", DIR), "utf8");
    for (const c of CLIPS.filter((c) => !EPIDEMIC.includes(c))) expect(credits).toMatch(new RegExp(`\\b${c}\\.mp3 \\([^)]*\\): "[^"]+" by \\S+, https://freesound\\.org/people/`));
    expect(credits).toMatch(/Of Fire and Fang \(ff_\*[\s\S]*CC0 1\.0/);
  });
  it("the feed has no gasp in it: cloth and a lapping dog only, in the recipe and the credits", () => {
    const credits = readFileSync(new URL("CREDITS.txt", DIR), "utf8"), recipe = readFileSync(new URL("../../tools/sfx/ff_set.py", import.meta.url), "utf8");
    for (const t of [credits, recipe]) expect(t).not.toMatch(/male gasp|344417/i);
    for (const line of credits.split("\n").filter((l: string) => l.startsWith("  ff_feed.mp3"))) expect(line).toMatch(/Clothes Rustling 1.*Dog drinking water/);
  });
  it("the repair sounds are small (100 KB together) and a Fang match loads them (step 13)", () => {
    const neu = ["ff_repair", "ff_repair_stone", "ff_bar_break", "ff_brazier_fall"];
    expect(neu.reduce((s, c) => s + statSync(new URL(c + ".mp3", DIR)).size, 0)).toBeLessThanOrEqual(100 * 1024);
    for (const c of neu) expect(FF_CLIPS as readonly string[]).toContain(c);
  });
  it("the anvil is there, small, and no match loads it yet (skills step 20 does)", () => {
    expect(statSync(new URL("ff_anvil.mp3", DIR)).size).toBeLessThanOrEqual(10 * 1024);
    expect(FF_CLIPS as readonly string[]).not.toContain("ff_anvil");
  });
  it("is not fetched by every game (not in the global FILES)", () => {
    expect(filesList).toMatch(/"whoosh1"/);
    expect(filesList).not.toMatch(/"ff_/);
  });
});
