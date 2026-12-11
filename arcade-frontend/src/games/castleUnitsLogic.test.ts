import { describe, expect, it } from "vitest";
import { CASTLE_ROSTER, TROLL_SMASH_S, VEHICLES, headingFrom, SWEEP_LIFE, sweepArc, sweepStyle } from "./castleUnitsLogic";
import { ATTACK_S, CONTACT_S } from "../td/render/airborne";

describe("Castle Squabble's monsters (owner: real monsters)", () => {
  it("every unit is a monster from the art package", () => {
    // the 10 units of the roster (brief "Roster", owner 2026-12-10: Archer added, the Catapult Wagon; "The Troll returns")
    expect(Object.keys(CASTLE_ROSTER).sort()).toEqual(["archer", "bowman", "catapult", "drake", "footman", "knight", "raider", "troll", "wizard", "wyrm"]);
    for (const r of Object.values(CASTLE_ROSTER)) expect(["warrok", "centaur", "minotaur", "goblin", "archer", "nightshade", "fire-dragon", "harpy", "siege-catapult", "troll"]).toContain(r.model);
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
  });

  it("the Troll is the Menagerie's troll with its own clips (walk, attack, hit, die), the biggest on the ground", () => {
    expect(CASTLE_ROSTER.troll).toMatchObject({ model: "troll", name: "Troll", gait: "walk" });
    expect(CASTLE_ROSTER.troll.attack ?? "attack").toBe("attack"); // the Menagerie labels it "Smash"
    expect(VEHICLES.has("troll")).toBe(false);
    for (const k of ["footman", "knight", "raider", "archer", "bowman", "wizard"]) expect(CASTLE_ROSTER.troll.height, k).toBeGreaterThan(CASTLE_ROSTER[k].height);
  });

  it("the Archer is Erika shooting her bow (her game GLB has walk, shoot, hit and die), a head below a grunt", () => {
    expect(CASTLE_ROSTER.bowman).toMatchObject({ model: "archer", name: "Archer", gait: "walk", attack: "shoot" });
    expect(CASTLE_ROSTER.bowman.height).toBeLessThan(CASTLE_ROSTER.footman.height);
    expect(VEHICLES.has("bowman")).toBe(false);
  });

  it("the Harpy rakes once per hit, her contact frame on the server's damage tick (docs/art/harpy-attack.md)", () => {
    const h = CASTLE_ROSTER.wyrm;
    expect(h.attackRate ?? 1).toBe(1); // the clip is one 1.2 s cycle, played at its own pace
    expect(ATTACK_S).toBeCloseTo(1.2); // castle.py wyrm cd 1.2
    // castle.py hits as the fight starts; the clip starts at attackStart and fades in over 0.15 s: contact as it ends
    expect(CONTACT_S - h.attackStart!).toBeCloseTo(0.15);
  });

  it("the troll smashes once per hit, and its club sweep is a half circle of the splash round the target, on its far side", () => {
    expect(CASTLE_ROSTER.troll.attackRate! * 1.6).toBeCloseTo(TROLL_SMASH_S); // castle.py troll cd 1.6
    const a = sweepArc(0, 0, 30, 0, 40, 0); // the troll west of its target
    expect(a).toMatchObject({ cx: 30, cy: 0, r: 40 });
    expect(a.a0).toBeCloseTo(-Math.PI / 2);
    expect(a.a1).toBeCloseTo(a.a0); // nothing swept yet
    expect(sweepArc(0, 0, 30, 0, 40, 0.25).a1).toBeCloseTo(0); // halfway: straight through the far side
    expect(sweepArc(0, 0, 30, 0, 40, 0.9).a1).toBeCloseTo(Math.PI / 2); // done: the whole half circle
    expect(sweepArc(5, 5, 5, 5, 40, 1).a1 - sweepArc(5, 5, 5, 5, 40, 1).a0).toBeCloseTo(Math.PI); // on top of it: still a sweep
  });

  it("units face the way they move, the enemy when new, and keep facing while they fight", () => {
    expect(headingFrom(undefined, 0, 0, 0)).toBe(0);
    expect(headingFrom(undefined, 0, 0, 1)).toBe(Math.PI);
    expect(headingFrom({ x: 0, y: 0, heading: 0 }, 0, 5, 0)).toBeCloseTo(Math.PI / 2);
    expect(headingFrom({ x: 3, y: 3, heading: 1.2 }, 3, 3, 0)).toBe(1.2);
  });
  it("the sweep's dust is one dark, thick, short-lived stroke that fades out", () => {
    const a = sweepStyle(0), b = sweepStyle(0.5), end = sweepStyle(1);
    const rgba = (c: string) => c.match(/[\d.]+/g)!.map(Number);
    const [r, g, bl, al] = rgba(a.color);
    expect(0.299 * r + 0.587 * g + 0.114 * bl).toBeLessThan(90); // darker than the grey road
    expect(al).toBeGreaterThan(0.9);
    expect(a.width).toBeGreaterThanOrEqual(12);
    expect(rgba(b.color)[3]).toBeLessThan(al);
    expect(rgba(end.color)[3]).toBe(0);
    expect(SWEEP_LIFE).toBeLessThanOrEqual(500);
  });
});
