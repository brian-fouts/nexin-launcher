import { describe, expect, it } from "vitest";
import { FOG, area, enemyBank, inQuad, shadowQuads, type Rect } from "./chonkFog";

describe("Chonk Sticks fog of war (owner: no line of sight, no seeing them)", () => {
  const rock: Rect = [560, 300, 60, 120];
  const inShadow = (eye: [number, number], p: [number, number]) => shadowQuads(eye, [rock]).some((q) => inQuad(p, q));

  it("the far side of a rock is in shadow, the near side and the open field are not", () => {
    const eye: [number, number] = [460, 360];
    expect(inShadow(eye, [700, 360])).toBe(true); // straight behind the rock
    expect(inShadow(eye, [1200, 365])).toBe(true); // far behind
    expect(inShadow(eye, [500, 360])).toBe(false); // between me and the rock
    expect(inShadow(eye, [700, 150])).toBe(false); // off to the side
  });

  it("the shadow moves with you", () => {
    expect(inShadow([460, 360], [700, 360])).toBe(true);
    expect(inShadow([800, 360], [700, 360])).toBe(false); // now I'm on that side
    expect(inShadow([800, 360], [460, 360])).toBe(true);
  });

  it("every shadow is wound the same way, so one nonzero fill covers their overlaps (they cancelled out before)", () => {
    for (const eye of [[460, 360], [800, 100], [590, 600]] as [number, number][]) {
      for (const q of shadowQuads(eye, [rock])) expect(area(q)).toBeGreaterThanOrEqual(0);
    }
  });

  it("lies only on the enemy's bank, and is a slight shadow", () => {
    expect(enemyBank(0, [740, 860], 1600)).toEqual([860, 1600]);
    expect(enemyBank(1, [740, 860], 1600)).toEqual([0, 740]);
    const a = Number(FOG.split(",")[3].replace(")", ""));
    expect(a).toBeGreaterThanOrEqual(0.3); // visible (art review 2)
    expect(a).toBeLessThanOrEqual(0.45); // still slight, never a black shape
  });
});
