// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { existsSync } from "node:fs";
// @ts-ignore: as above
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ARENA_TEXTURES, arenaGpuBytes, arenaTextureUrls, type ArenaName } from "./flintlockArenaTextures";

const ARENAS: ArenaName[] = ["Old Fort", "Quarry"];
const MB = 1024 * 1024;

describe("flintlock arena textures (level art step 2, tech L3)", () => {
  it("each arena lists at most 3 sets plus the skirt", () => {
    for (const a of ARENAS) expect(ARENA_TEXTURES[a].sets.length).toBeLessThanOrEqual(3);
  });
  it("sets are 1024 px diffuse + OpenGL normal; the skirt is diffuse-only at 512 or less", () => {
    for (const a of ARENAS) {
      for (const s of ARENA_TEXTURES[a].sets) {
        expect(s.px).toBe(1024);
        expect(s.normal).toMatch(/nor_gl\.jpg$/);
      }
      const k = ARENA_TEXTURES[a].skirt;
      expect(k.normal).toBeUndefined();
      expect(k.px).toBeLessThanOrEqual(512);
    }
  });
  it("only JPG files, no KTX2 or packed roughness maps", () => {
    for (const a of ARENAS) for (const u of arenaTextureUrls(a)) expect(u).toMatch(/\.jpg$/);
  });
  it("GPU texture memory per arena stays inside 40 MB", () => {
    for (const a of ARENAS) expect(arenaGpuBytes(a) / MB).toBeLessThanOrEqual(40);
    expect(arenaGpuBytes("Old Fort") / MB).toBeCloseTo(4 * (16 / 3) + 4 / 3, 5); // 4 maps at 1024 + one at 512
  });
  it("repeat scales follow the brief and never line up with the 64-unit tile", () => {
    const want: Record<string, number> = { cobblestone_floor_08: 82, stone_brick_wall_001: 103, forest_ground_04: 129,
      rocks_ground_01: 82, quarry_wall: 74, rocky_terrain: 300 };
    for (const a of ARENAS) for (const s of [...ARENA_TEXTURES[a].sets, ARENA_TEXTURES[a].skirt]) {
      expect(s.repeat, s.id).toBe(want[s.id]);
      expect(s.repeat % 64, s.id).not.toBe(0);
    }
  });
  it("the arenas share no file, so only the selected arena's textures are fetched", () => {
    const fort = new Set(arenaTextureUrls("Old Fort"));
    for (const u of arenaTextureUrls("Quarry")) expect(fort.has(u)).toBe(false);
    for (const u of arenaTextureUrls("Quarry")) expect(u.startsWith("/art/textures/flintlock/quarry/")).toBe(true);
  });
  it("Quarry has no cobbles; Old Fort floors are the cobbles", () => {
    expect(arenaTextureUrls("Quarry").some((u) => u.includes("cobble"))).toBe(false);
    expect(ARENA_TEXTURES["Old Fort"].sets[0].id).toBe("cobblestone_floor_08");
  });
  it("files outside the private art image exist in public/", () => {
    for (const a of ARENAS) for (const u of arenaTextureUrls(a).filter((x) => !x.startsWith("/art/")))
      expect(existsSync(fileURLToPath(new URL(`../../public${u}`, import.meta.url))), u).toBe(true);
  });
  it("graded albedo matches the brief within 0.01", () => {
    const want: Record<string, number> = { cobblestone_floor_08: 0.46, stone_brick_wall_001: 0.42, forest_ground_04: 0.36,
      rocks_ground_01: 0.52, quarry_wall: 0.5, rocky_terrain: 0.45 };
    for (const a of ARENAS) for (const s of [...ARENA_TEXTURES[a].sets, ARENA_TEXTURES[a].skirt])
      expect(Math.abs(s.albedo - want[s.id]), s.id).toBeLessThanOrEqual(0.01);
  });
});
