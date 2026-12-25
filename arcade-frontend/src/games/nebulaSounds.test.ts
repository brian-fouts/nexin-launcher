import { beforeAll, describe, expect, it } from "vitest";
import { FILES, MIN_GAP } from "../audio";
import { NEBULA_CLIPS, NEBULA_SOUNDS } from "./nebulaSounds";

let read: (path: string) => string;
beforeAll(async () => {
  // @ts-ignore: @types/node isn't in every frontend; vitest runs in node
  const fs = await import("node:fs");
  read = (path) => fs.readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
});

describe("Nexin Nebula sounds", () => {
  it("every clip has its credit and its recipe, and nothing else is built", () => {
    const credits = read("public/sfx/CREDITS.txt"), tool = read("tools/sfx/nebula_set.py");
    for (const c of NEBULA_CLIPS) expect(credits, c).toContain(`  ${c}.mp3: Epidemic Sound (subscription)\n`);
    const built = [...tool.matchAll(/^ {4}"(neb_\w+)": dict\(/gm)].map((m) => m[1]);
    expect(built.sort()).toEqual([...NEBULA_CLIPS].sort());
  });

  it("loads for this game only", () => {
    for (const c of NEBULA_CLIPS) expect(FILES).not.toContain(c);
  });

  it("never plays the rejected start drum, and layers no clip twice", () => {
    expect(NEBULA_CLIPS.filter((c) => !c.startsWith("neb_"))).toEqual([]);
    expect(new Set(NEBULA_CLIPS).size).toBe(NEBULA_CLIPS.length);
  });

  it("the orb is the loudest, a shot the quietest; gaps suit eight shots a second", () => {
    const vols = Object.values(NEBULA_SOUNDS).map((s) => s.vol);
    expect(NEBULA_SOUNDS.orbDown.vol).toBe(Math.max(...vols));
    expect(NEBULA_SOUNDS.shot.vol).toBe(Math.min(...vols));
    for (const s of Object.values(NEBULA_SOUNDS)) expect(s.gap).toBeGreaterThanOrEqual(MIN_GAP);
    expect(NEBULA_SOUNDS.shot.gap).toBeLessThan(1 / 8);
  });
});
