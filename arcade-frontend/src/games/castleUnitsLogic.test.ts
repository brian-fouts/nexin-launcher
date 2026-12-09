import { describe, expect, it } from "vitest";
import { CASTLE_ROSTER, headingFrom } from "./castleUnitsLogic";

describe("Castle Squabble's monsters (owner: real monsters)", () => {
  it("every unit is a monster from the art package", () => {
    expect(Object.keys(CASTLE_ROSTER).sort()).toEqual(["archer", "catapult", "drake", "footman", "knight", "raider", "wizard", "wyrm"]);
    for (const r of Object.values(CASTLE_ROSTER)) expect(["warrok", "centaur", "minotaur", "goblin", "troll", "nightshade", "fire-dragon", "ice-dragon"]).toContain(r.model);
    expect(CASTLE_ROSTER.catapult.height).toBeGreaterThan(CASTLE_ROSTER.raider.height); // trolls tower over goblins
    // owner 2026-12-09: "the dragons are quite big compared to everything else": no bigger than an orc grunt
    for (const k of ["drake", "wyrm"]) expect(CASTLE_ROSTER[k].height, k).toBeLessThan(CASTLE_ROSTER.footman.height);
    // the Gargoyle replaces the Frost Dragon (owner 2026-12-09); the ice dragon model stands in until the artist's model
    expect(CASTLE_ROSTER.wyrm.name).toBe("Gargoyle");
    expect(CASTLE_ROSTER.wyrm.gait).toBe("fly");
  });

  it("units face the way they move, the enemy when new, and keep facing while they fight", () => {
    expect(headingFrom(undefined, 0, 0, 0)).toBe(0);
    expect(headingFrom(undefined, 0, 0, 1)).toBe(Math.PI);
    expect(headingFrom({ x: 0, y: 0, heading: 0 }, 0, 5, 0)).toBeCloseTo(Math.PI / 2);
    expect(headingFrom({ x: 3, y: 3, heading: 1.2 }, 3, 3, 0)).toBe(1.2);
  });
});
