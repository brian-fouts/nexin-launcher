import { describe, expect, it } from "vitest";
import { dressKey, lookFor, METALS, tierOf } from "./blingLook";

const zero = { atk_speed: 0, move_speed: 0, armor: 0, health: 0, regen: 0, count: 0, damage: 0, splash: 0 };

describe("Bling My Grunt: every upgrade shows on the grunt", () => {
  it("a fresh grunt is plain Warrok", () => {
    const l = lookFor(zero);
    expect(l).toMatchObject({ burn: 0, swing: 1, twin: false, plates: 0, helmet: false, bulk: 1, glow: 0, boots: 0, dust: false });
    expect(l.axe).toEqual({ scale: 1, metal: METALS[0] });
  });

  it("each of the 8 tracks changes him at every level, up to 20", () => {
    const base = lookFor(zero);
    for (const k of Object.keys(zero)) {
      if (k === "count") continue; // more grunts: more of him on the field
      let prev = JSON.stringify(base);
      for (let lv = 1; lv <= 20; lv++) {
        const now = JSON.stringify(lookFor({ ...zero, [k]: lv }));
        expect(now, `${k} ${lv}`).not.toBe(prev);
        prev = now;
      }
    }
  });

  it("metal tiers every 5 levels and big unlocks at 10", () => {
    expect([0, 4, 5, 9, 10, 15, 20].map(tierOf)).toEqual([0, 0, 1, 1, 2, 3, 3]);
    expect(lookFor({ ...zero, armor: 10 }).helmet).toBe(true);
    expect(lookFor({ ...zero, atk_speed: 10 }).twin).toBe(true);
    expect(lookFor({ ...zero, damage: 20 }).axe.metal).toBe(METALS[3]);
  });

  it("only re-dresses the model when something visible on it changes", () => {
    expect(dressKey({ ...zero, damage: 2 })).not.toBe(dressKey(zero));
    expect(dressKey({ ...zero, health: 7 })).toBe(dressKey(zero)); // bulk is a scale, no re-dress
  });
});
