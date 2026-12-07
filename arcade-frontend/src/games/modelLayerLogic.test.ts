import { describe, expect, it } from "vitest";
import { BOUNTY_ROSTER, bountyCast, faceFrom, HEROES, IdTable, SHROOM_ROSTER, shroomCast } from "./modelLayerLogic";

describe("Menagerie cast", () => {
  it("gives every string key a stable number", () => {
    const t = new IdTable();
    expect(t.get("a")).toBe(t.get("a"));
    expect(t.get("a")).not.toBe(t.get("b"));
  });

  it("faces the way it moved, and keeps facing when it stops", () => {
    expect(faceFrom(undefined, 0, 0)).toBeCloseTo(Math.PI / 2);
    expect(faceFrom({ x: 0, y: 0, heading: 1 }, 5, 0)).toBeCloseTo(0);
    expect(faceFrom({ x: 5, y: 0, heading: 1 }, 5, 0)).toBe(1);
  });

  it("draws every Shroom World player and hazard as a Menagerie character", () => {
    const g = { lvl: { i: 2 }, pl: [{ id: "a", c: 1, x: 10, y: 20, a: 0.5, al: true }, { id: "b", c: 0, x: 0, y: 0, a: 0, al: false }],
      en: [{ k: "patrol", p: [[1, 2]], f: [3] }, { k: "chase", p: [[4, 5]] }, { k: "spin", p: [[9, 9]], c: [7, 8] },
        { k: "boom", p: [[50, 50]], h: [50, 50], s: [10, 50], fz: 0.6, bl: false },
        { k: "boom", by: "fire-dragon", p: [[90, 90]], h: [90, 90], s: [90, 20], fz: 0.1, bl: true }] };
    const cast = shroomCast(g);
    expect(cast.map((c) => c.kind)).toEqual([HEROES[1], "mutant", "nightshade", "troll", "archer", "fire-dragon"]);
    for (const c of cast) expect(SHROOM_ROSTER[c.kind]).toBeTruthy();
    const archer = cast[4];
    expect([archer.x, archer.y]).toEqual([10, 50]); // standing off the path, at its post
    expect(archer.heading).toBeCloseTo(0); // aiming at the spot
    expect(archer.fight).toBe(true); // drawing its bow while the spot fills
    expect(cast[5].fight).toBe(true); // the dragon breathes when it blasts
    expect(new Set(cast.map((c) => c.key)).size).toBe(cast.length);
  });

  it("draws Bounty Hunters' hunters as dagger-wielding ninja assassins, stabbing when mid-stab", () => {
    const cast = bountyCast([{ id: "x", c: 2, x: 1, y: 2, a: 1.5, st: true }]);
    expect(cast).toEqual([{ key: "h:x", kind: "ninja", x: 1, y: 2, heading: 1.5, fight: true }]);
    expect(BOUNTY_ROSTER.ninja.weapon?.kind).toBe("dagger");
  });
});
