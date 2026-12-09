import { describe, expect, it } from "vitest";
import { CASTLE_ROSTER, VEHICLES, headingFrom } from "./castleUnitsLogic";

describe("Castle Squabble's monsters (owner: real monsters)", () => {
  it("every unit is a monster from the art package", () => {
    // the 9 units of the roster (brief "Roster", owner 2026-12-10: Archer added, the Catapult Wagon replaces the Troll)
    expect(Object.keys(CASTLE_ROSTER).sort()).toEqual(["archer", "bowman", "catapult", "drake", "footman", "knight", "raider", "wizard", "wyrm"]);
    for (const r of Object.values(CASTLE_ROSTER)) expect(["warrok", "centaur", "minotaur", "goblin", "archer", "nightshade", "fire-dragon", "harpy", "siege-catapult"]).toContain(r.model);
    // the Catapult Wagon (owner 2026-12-10): a vehicle about a grunt's footprint, a bit lower
    expect(CASTLE_ROSTER.catapult.name).toBe("Catapult Wagon");
    expect(VEHICLES.has("catapult")).toBe(true);
    expect(CASTLE_ROSTER.catapult.height).toBeLessThan(CASTLE_ROSTER.footman.height);
    // owner 2026-12-09: "the dragons are quite big compared to everything else": no bigger than an orc grunt
    for (const k of ["drake", "wyrm"]) expect(CASTLE_ROSTER[k].height, k).toBeLessThan(CASTLE_ROSTER.footman.height);
    // the Harpy (owner 2026-12-10: "harpy would be my preference"): hovers, claws ("attack"), wing feathers in the
    // owner's colour, body untinted
    expect(CASTLE_ROSTER.wyrm).toMatchObject({ model: "harpy", name: "Harpy", gait: "fly", attack: "attack", paint: "^paint" });
    expect(new RegExp(CASTLE_ROSTER.wyrm.paint!).test("paint_feathers")).toBe(true);
    for (const m of ["skin", "hair", "claws", "eyes"]) expect(new RegExp(CASTLE_ROSTER.wyrm.paint!).test(m), m).toBe(false);
    expect(CASTLE_ROSTER.wyrm.height).toBeGreaterThan(CASTLE_ROSTER.raider.height); // stronger than a hawk; reads big
    expect(Object.values(CASTLE_ROSTER).some((r) => /Troll/.test(r.name))).toBe(false);
  });

  it("the Archer is Erika shooting her bow (her game GLB has walk, shoot, hit and die), a head below a grunt", () => {
    expect(CASTLE_ROSTER.bowman).toMatchObject({ model: "archer", name: "Archer", gait: "walk", attack: "shoot" });
    expect(CASTLE_ROSTER.bowman.height).toBeLessThan(CASTLE_ROSTER.footman.height);
    expect(VEHICLES.has("bowman")).toBe(false);
  });

  it("units face the way they move, the enemy when new, and keep facing while they fight", () => {
    expect(headingFrom(undefined, 0, 0, 0)).toBe(0);
    expect(headingFrom(undefined, 0, 0, 1)).toBe(Math.PI);
    expect(headingFrom({ x: 0, y: 0, heading: 0 }, 0, 5, 0)).toBeCloseTo(Math.PI / 2);
    expect(headingFrom({ x: 3, y: 3, heading: 1.2 }, 3, 3, 0)).toBe(1.2);
  });
});
