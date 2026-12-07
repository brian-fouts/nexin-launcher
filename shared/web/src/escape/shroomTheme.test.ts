import { describe, expect, it } from "vitest";
import { breathe, mushroomSpots, tripHue, vortexStops } from "./shroomTheme";

describe("Shroom World (owner: not candy; everything psychedelic)", () => {
  // (the lobby text check lives with the game: sugar-rush-frontend/src/info.test.ts)
  it("the colours keep turning round the wheel", () => {
    expect(tripHue(0)).toBe(0);
    expect(tripHue(12000)).toBeCloseTo(180);
    expect(tripHue(24000)).toBeCloseTo(0);
    expect(vortexStops(0)).not.toEqual(vortexStops(3000));
  });

  it("the world breathes, harder the higher you are", () => {
    const peak = 900 * Math.PI / 2; // sin = 1
    expect(breathe(peak, 0)).toBeGreaterThan(1);
    expect(breathe(peak, 100) - 1).toBeGreaterThan(3 * (breathe(peak, 0) - 1));
    expect(breathe(peak, 100)).toBeLessThan(1.03); // never enough to lose your footing
  });

  it("giant mushrooms grow only out in the rainbow, never on or right by a path", () => {
    const map = ["#".repeat(30), ...Array.from({ length: 12 }, (_, i) => (i === 6 ? "#" + "_".repeat(28) + "#" : "#".repeat(30))), "#".repeat(30)];
    const spots = mushroomSpots(map);
    expect(spots.length).toBeGreaterThan(0);
    for (const m of spots) {
      expect(map[m.row][m.col]).toBe("#");
      expect(Math.abs(m.row - 7)).toBeGreaterThan(2); // the path is row 7
    }
  });
});
