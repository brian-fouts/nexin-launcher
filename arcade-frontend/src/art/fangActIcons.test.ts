// Art 6.4: the vampire's action tiles are baked into the Build atlas (tools/fang-icon-bake) under the frame names the
// HUD wires by (VAMPIRE_FRAME), next to the clock discs (PHASE_FRAME).
// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BUILD_SHOP } from "../games/fangVillage";
import { FANG_ICON, ORDER_ICON, PHASE_FRAME, REPAIR_FRAME, VAMPIRE_FRAME } from "../games/fangIcons";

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
  // N17: the Build popover's Arm row looks up arm-<weapon> (fangVillage BUILD_SHOP groups); until a frame exists the
  // row shows its placeholder glyph
  it("has the Arm row's arm-bow, arm-sword, arm-axe, arm-pike: full frames inside a <= 1024 atlas, overlapping no other frame", () => {
    expect(atlas.width).toBeLessThanOrEqual(1024);
    expect(atlas.height).toBeLessThanOrEqual(1024);
    const all = Object.entries(atlas.frames) as [string, { x: number; y: number; w: number; h: number }][];
    for (const k of ["arm-bow", "arm-sword", "arm-axe", "arm-pike"]) {
      const f = atlas.frames[k];
      expect(f, k).toBeTruthy();
      expect([f.w, f.h]).toEqual([160, 160]);
      expect(f.x + f.w).toBeLessThanOrEqual(atlas.width);
      expect(f.y + f.h).toBeLessThanOrEqual(atlas.height);
      for (const [o, g] of all) if (o !== k) expect(f.x < g.x + g.w && g.x < f.x + f.w && f.y < g.y + g.h && g.y < f.y + f.h, `${k} overlaps ${o}`).toBe(false);
    }
  });
  it("has the repair and sabotage icons: ord-repair, act-bar, act-brazier, full frames overlapping nothing, credited", () => {
    const all = Object.entries(atlas.frames) as [string, { x: number; y: number; w: number; h: number }][];
    const credits = readFileSync(new URL("../../public/sprites/of-fire-and-fang-build/CREDITS.txt", import.meta.url), "utf8") as string;
    expect(Object.values(REPAIR_FRAME)).toEqual(["ord-repair", "act-bar", "act-brazier"]);
    for (const [glyph, k] of Object.entries(REPAIR_FRAME)) {
      expect(FANG_ICON[glyph as keyof typeof REPAIR_FRAME]).toContain("<svg");
      const f = atlas.frames[k];
      expect(f, k).toBeTruthy();
      expect([f.w, f.h]).toEqual([160, 160]);
      expect(f.x + f.w).toBeLessThanOrEqual(atlas.width);
      expect(f.y + f.h).toBeLessThanOrEqual(atlas.height);
      for (const [o, g] of all) if (o !== k) expect(f.x < g.x + g.w && g.x < f.x + f.w && f.y < g.y + g.h && g.y < f.y + f.h, `${k} overlaps ${o}`).toBe(false);
      expect(credits).toContain(k);
    }
  });
  it("has the forge's Build tile: a full frame in a free cell, credited, and not for sale yet (skills 15, 17)", () => {
    const all = Object.entries(atlas.frames) as [string, { x: number; y: number; w: number; h: number }][], f = atlas.frames.forge;
    expect([f.w, f.h]).toEqual([160, 160]);
    expect(f.x + f.w).toBeLessThanOrEqual(atlas.width); expect(f.y + f.h).toBeLessThanOrEqual(atlas.height);
    for (const [o, g] of all) if (o !== "forge") expect(f.x < g.x + g.w && g.x < f.x + f.w && f.y < g.y + g.h && g.y < f.y + f.h, `forge overlaps ${o}`).toBe(false);
    expect(readFileSync(new URL("../../public/sprites/of-fire-and-fang-build/CREDITS.txt", import.meta.url), "utf8")).toMatch(/Forge tile \(forge\)/);
    expect(JSON.stringify(BUILD_SHOP)).not.toMatch(/forge/i);
  });
  it("has the skill release's eleven glyphs: filled shapes in bone over their dark copy, all different, no text or strokes", () => {
    const keys = ["forge", "free", "lumberjack", "mason", "hunter", "carpenter", "blacksmith", "archer", "swordfighter", "axefighter", "pikefighter"] as const;
    expect(new Set(keys.map((k) => FANG_ICON[k])).size).toBe(11);
    for (const k of keys) {
      const s = FANG_ICON[k];
      expect(s, k).toMatch(/^<svg viewBox="0 0 18 18" width="18" height="18"/);
      expect([...new Set(s.match(/#[0-9a-f]{3,6}/gi))].sort(), k).toEqual(["#0c0c0c", "#e4dac4"]);
      expect(s, k).not.toMatch(/stroke|<text|NaN|undefined/);
      expect(Object.values(ORDER_ICON), k).not.toContain(s); // no Work the forge or Free tile before the server has the order
    }
  });
  it("has the town plan's tiles: ord-plan, ord-propose, ord-village, full frames overlapping nothing, credited (step 25)", () => {
    const all = Object.entries(atlas.frames) as [string, { x: number; y: number; w: number; h: number }][];
    const credits = readFileSync(new URL("../../public/sprites/of-fire-and-fang-build/CREDITS.txt", import.meta.url), "utf8") as string;
    for (const k of ["ord-plan", "ord-propose", "ord-village"]) {
      const f = all.find(([o]) => o === k)![1];
      expect([f.w, f.h], k).toEqual([160, 160]);
      expect(f.x + f.w).toBeLessThanOrEqual(atlas.width); expect(f.y + f.h).toBeLessThanOrEqual(atlas.height);
      for (const [o, g] of all) if (o !== k) expect(f.x < g.x + g.w && g.x < f.x + f.w && f.y < g.y + g.h && g.y < f.y + f.h, `${k} overlaps ${o}`).toBe(false);
      expect(credits).toContain(k);
    }
  });
  it("points at an image that exists (content-hashed name)", () => {
    expect(atlas.image).toMatch(/^shop-[0-9a-f]{8}\.png$/);
    expect(readFileSync(new URL(`../../public/sprites/of-fire-and-fang-build/${atlas.image}`, import.meta.url)).length).toBeGreaterThan(1000);
  });
});
