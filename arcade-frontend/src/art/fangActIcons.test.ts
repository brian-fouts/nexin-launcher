// Art 6.4: the vampire's action tiles are baked into the Build atlas (tools/fang-icon-bake) under the frame names the
// HUD wires by (VAMPIRE_FRAME), next to the clock discs (PHASE_FRAME).
// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PHASE_FRAME, VAMPIRE_FRAME } from "../games/fangIcons";

describe("the Build atlas carries the vampire's action icons (art 6.4)", () => {
  const atlas = JSON.parse(readFileSync(new URL("../../public/sprites/of-fire-and-fang-build/shop.json", import.meta.url), "utf8") as string);
  it("has act-strike, act-feed, act-hide, act-nest and the phase discs, each a full frame inside the image", () => {
    for (const k of [...Object.values(VAMPIRE_FRAME), ...Object.values(PHASE_FRAME)]) {
      const f = atlas.frames[k];
      expect(f, k).toBeTruthy();
      expect(f.w).toBe(160);
      expect(f.x + f.w).toBeLessThanOrEqual(atlas.width);
      expect(f.y + f.h).toBeLessThanOrEqual(atlas.height);
    }
  });
  it("points at an image that exists (content-hashed name)", () => {
    expect(atlas.image).toMatch(/^shop-[0-9a-f]{8}\.png$/);
    expect(readFileSync(new URL(`../../public/sprites/of-fire-and-fang-build/${atlas.image}`, import.meta.url)).length).toBeGreaterThan(1000);
  });
});
