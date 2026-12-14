import { describe, expect, it } from "vitest";
import { CASTLE_GUN, GUN_BOUNTY, castleGunText, gunShotFx, textLines } from "./castleInfo";

// Balance fix round 1 (docs/arcade/castle-squabble.md "Balance fix brief, round 1: match length", item 4).
describe("castle gun HUD bits", () => {
  it("mirrors castle.py CASTLE_GUN and GUN_BOUNTY", () => {
    expect(CASTLE_GUN).toEqual({ dmg: 120, splash: 60 });
    expect(GUN_BOUNTY).toBe(0.5);
  });

  it("the castle panel's text, from the server's numbers", () => {
    expect(castleGunText()).toBe("Castle gun: 120 dmg, splash, pays half bounty to your team");
    expect(castleGunText({ dmg: 120, splash: 60 }, 0.5, 1)).toBe("Castle gun: 120 dmg, splash, pays half bounty to your team");
    expect(castleGunText({ dmg: 120, splash: 60 }, 0.5, 0.5)).toBe("Castle gun: 120 dmg, splash, pays bounty to your team");
    expect(castleGunText({ dmg: 160, splash: 60 }, 0.5, 1)).toBe("Castle gun: 160 dmg, splash, pays half bounty to your team");
    expect(castleGunText({ dmg: 30 }, 0)).toBe("Castle gun: 30 dmg");
    expect(textLines(castleGunText())).toBeLessThanOrEqual(2); // fits the 260 px panel above its two rows
  });

  it("a gun shot draws a heavy shell and an impact ring that peaks at the splash radius", () => {
    const [line, ring] = gunShotFx({ x: 0, y: 10, x2: 200, y2: 30, r: 60 }, 5);
    expect(line).toMatchObject({ kind: "line", x: 0, y: 10, x2: 200, y2: 30, t0: 5 });
    expect(line.w).toBeGreaterThan(2); // heavier than a unit's shot line
    expect(ring).toMatchObject({ kind: "ring", x: 200, y: 30, t0: 5 });
    expect(ring.r! * 1.3).toBeCloseTo(60); // types.ts drawFx grows a ring to 1.3 r
  });
});
