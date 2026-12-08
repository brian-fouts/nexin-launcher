import { describe, expect, it } from "vitest";
import { CASTLE_PIECES } from "../td/render/art";
import { RECIPES, imageUnits } from "./castleBuildingsLogic";

describe("Castle Squabble's buildings (owner: real towers)", () => {
  it("every building is built from Castle Kit pieces, with a team-coloured roof or flag", () => {
    expect(Object.keys(RECIPES).sort()).toEqual(["aerie", "bank", "barracks", "barricade", "fort", "fortress", "kennel", "mage", "range", "roost", "shrine", "stable", "tower", "workshop"]);
    for (const [k, r] of Object.entries(RECIPES)) {
      const extras = r.extras ?? [];
      const pieces = [...r.stack.map(([p]) => p), ...extras.flatMap((e) => e.stack ? e.stack.map(([p]) => p) : [e.piece])];
      for (const p of pieces) expect(CASTLE_PIECES).toContain(p);
      const team = r.stack.some(([, t]) => t === "team") || extras.some((e) => e.tint === "team" || !!e.stack?.some(([, t]) => t === "team"));
      if (k !== "bank" && k !== "barricade") expect(team, k).toBe(true);
    }
  });

  it("the image is a few cells across, so tall towers fit", () => {
    expect(imageUnits()).toBeGreaterThan(3 * 60);
  });

  it("every unit-spawning building has its own look (owner: completely unique from the others)", () => {
    const spawners = ["barracks", "range", "kennel", "stable", "mage", "workshop", "roost", "aerie"];
    const look = (k: string) => JSON.stringify([RECIPES[k].stack.map(([p]) => p), RECIPES[k].width,
      (RECIPES[k].extras ?? []).map((e) => [e.piece ?? e.stack?.map(([p]) => p), Math.round(e.x * 10), Math.round(e.z * 10)])]);
    expect(new Set(spawners.map(look)).size).toBe(spawners.length);
    const silhouettes = spawners.map((k) => `${RECIPES[k].stack.length}:${(RECIPES[k].extras ?? []).filter((e) => e.stack).length}`);
    expect(new Set(silhouettes).size).toBeGreaterThanOrEqual(6); // most differ even in their overall shape
  });

  it("every spawner is its own realistic building (owner: the kit towers didn't match the art style)", () => {
    const spawners = ["barracks", "range", "kennel", "stable", "mage", "workshop", "roost", "aerie"];
    expect(new Set(spawners.map((k) => RECIPES[k].model)).size).toBe(spawners.length);
    for (const k of [...spawners, "tower", "fortress", "fort", "barricade"]) expect(RECIPES[k].model && RECIPES[k].size).toBeTruthy();
    expect(spawners.filter((k) => RECIPES[k].model!.startsWith("log-")).length).toBeLessThanOrEqual(1); // owner: log, at most one
  });
});
