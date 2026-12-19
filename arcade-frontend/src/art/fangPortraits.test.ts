// Art 14 (portrait frames): the Ready tiles' busts are baked into the Build atlas (tools/fang-portrait-bake) under the
// names portraitFrame looks up, so every follower shows his own portrait, never the settler or Arm fallback.
// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { KIND, WEAPONS } from "../games/fangLogic";
import { portraitFrame } from "../games/fangSelect";

const atlas = JSON.parse(readFileSync(new URL("../../public/sprites/of-fire-and-fang-build/shop.json", import.meta.url), "utf8") as string);
const KEYS = ["portrait-worker", "portrait-worker-girl", ...WEAPONS.map((w) => `portrait-soldier-${w}`)];

describe("the Build atlas carries the followers' portraits (art 14)", () => {
  it("has a 128 px frame per body and weapon, inside a <= 1024 atlas, overlapping no other frame", () => {
    expect(atlas.width).toBeLessThanOrEqual(1024);
    expect(atlas.height).toBeLessThanOrEqual(1024);
    const all = Object.entries(atlas.frames) as [string, { x: number; y: number; w: number; h: number }][];
    for (const k of KEYS) {
      const f = atlas.frames[k];
      expect(f, k).toBeTruthy();
      expect([f.w, f.h]).toEqual([128, 128]);
      expect(f.x + f.w).toBeLessThanOrEqual(atlas.width);
      expect(f.y + f.h).toBeLessThanOrEqual(atlas.height);
      for (const [o, g] of all) if (o !== k) expect(f.x < g.x + g.w && g.x < f.x + f.w && f.y < g.y + g.h && g.y < f.y + f.h, `${k} overlaps ${o}`).toBe(false);
    }
  });
  it("every follower's tile picks its portrait: man / girl by uid, a soldier by his weapon", () => {
    expect(portraitFrame({ uid: 2, kind: KIND.villager }, atlas)).toBe("portrait-worker");
    expect(portraitFrame({ uid: 3, kind: KIND.villager }, atlas)).toBe("portrait-worker-girl");
    for (const w of WEAPONS) expect(portraitFrame({ uid: 4, kind: KIND.soldier, w }, atlas)).toBe(`portrait-soldier-${w}`);
  });
  it("is credited", () => {
    const credits = readFileSync(new URL("../../public/sprites/of-fire-and-fang-build/CREDITS.txt", import.meta.url), "utf8") as string;
    expect(credits).toMatch(/portrait-worker/);
    expect(credits).toMatch(/fang-soldier/);
  });
});
