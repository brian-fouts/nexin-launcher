import { describe, expect, it } from "vitest";
import { CASTLE_GUN, GUN_BOUNTY, castleGunText, gunShotFx, textLines } from "./castleInfo";

// Balance fix round 1 (docs/arcade/castle-squabble.md "Balance fix brief, round 1: match length", item 4), and the
// walking-pace trench fix (feedback 2026-12-19, 920d762a): 60 dmg a second, no splash; verifier round 1 (matches too short) -> 90.
describe("castle gun HUD bits", () => {
  it("mirrors castle.py CASTLE_GUN and GUN_BOUNTY", () => {
    expect(CASTLE_GUN).toEqual({ dmg: 90, splash: 0 });
    expect(GUN_BOUNTY).toBe(0.5);
  });

  it("the castle panel's text, from the server's numbers", () => {
    expect(castleGunText()).toBe("Castle gun: 90 dmg, pays half bounty to your team");
    expect(castleGunText({ dmg: 60, splash: 0 }, 0.5, 1)).toBe("Castle gun: 60 dmg, pays half bounty to your team");
    expect(castleGunText({ dmg: 120, splash: 60 }, 0.5, 0.5)).toBe("Castle gun: 120 dmg, splash, pays bounty to your team");
    expect(castleGunText({ dmg: 30 }, 0)).toBe("Castle gun: 30 dmg");
    expect(textLines(castleGunText())).toBeLessThanOrEqual(2); // fits the 260 px panel above its two rows
  });

  it("a gun shot draws a heavy shell and no splash circle (the gun has none)", () => {
    const fx = gunShotFx({ x: 0, y: 10, x2: 200, y2: 30 }, 5, { dmg: 60, splash: 0 });
    expect(fx).toHaveLength(1);
    expect(fx[0]).toMatchObject({ kind: "line", x: 0, y: 10, x2: 200, y2: 30, t0: 5 });
    expect(fx[0].w).toBeGreaterThan(2); // heavier than a unit's shot line
    expect(gunShotFx({ x: 0, y: 10, x2: 200, y2: 30 }, 5)).toHaveLength(1); // the default (castle.py) gun too
  });

  it("a splashing gun (static gun.splash) would still get its ring, peaking at the splash radius", () => {
    const [, ring] = gunShotFx({ x: 0, y: 10, x2: 200, y2: 30 }, 5, { dmg: 120, splash: 60 });
    expect(ring).toMatchObject({ kind: "ring", x: 200, y: 30, t0: 5 });
    expect(ring.r! * 1.3).toBeCloseTo(60); // types.ts drawFx grows a ring to 1.3 r
  });
});
