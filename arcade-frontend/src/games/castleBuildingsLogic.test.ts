import { describe, expect, it } from "vitest";
import { CASTLE_PIECES } from "../td/render/art";
import { RECIPES, imageUnits } from "./castleBuildingsLogic";

describe("Castle Squabble's buildings (owner: real towers)", () => {
  it("every building is built from Castle Kit pieces, with a team-coloured roof or flag", () => {
    expect(Object.keys(RECIPES).sort()).toEqual(["bank", "barracks", "fort", "fortress", "kennel", "mage", "range", "shrine", "stable", "tower", "workshop"]);
    for (const [k, r] of Object.entries(RECIPES)) {
      const extras = r.extras ?? [];
      const pieces = [...r.stack.map(([p]) => p), ...extras.flatMap((e) => e.stack ? e.stack.map(([p]) => p) : [e.piece])];
      for (const p of pieces) expect(CASTLE_PIECES).toContain(p);
      const team = r.stack.some(([, t]) => t === "team") || extras.some((e) => e.tint === "team" || !!e.stack?.some(([, t]) => t === "team"));
      if (k !== "bank") expect(team, k).toBe(true);
    }
  });

  it("the image is a few cells across, so tall towers fit", () => {
    expect(imageUnits()).toBeGreaterThan(3 * 60);
  });
});
