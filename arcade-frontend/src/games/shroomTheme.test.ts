import { describe, expect, it } from "vitest";
import { NO_SWAY, breathe, mushroomSpots, tripFrame, tripHue, tripSway, vortexStops } from "./shroomTheme";
import { tripStrength } from "./shroomInventory";
import { infoFor } from "../info";

describe("Shroom World (owner: not candy; everything psychedelic)", () => {
  it("is Shroom World, about mushrooms, with no candy left", () => {
    const gi = infoFor("sugar-rush")!;
    expect(gi.name).toBe("Shroom World");
    const text = JSON.stringify({ ...gi, slug: "" }).toLowerCase(); // (the slug stays: links keep working)
    for (const w of ["candy", "sugar", "lollipop", "clown"]) expect(text).not.toContain(w);
    expect(text).toContain("shroom");
  });

  it("the colours keep turning round the wheel", () => {
    expect(tripHue(0)).toBe(0);
    expect(tripHue(12000)).toBeCloseTo(180);
    expect(tripHue(24000)).toBeCloseTo(0);
    expect(vortexStops(0)).not.toEqual(vortexStops(3000));
  });

  it("the world breathes only while you trip, harder the higher you are; sober it holds still (D13)", () => {
    const peak = 900 * Math.PI / 2; // sin = 1
    expect(breathe(peak, 0)).toBe(1);
    expect(breathe(peak, 1)).toBeGreaterThan(1);
    expect(breathe(peak, 100) - 1).toBeGreaterThan(3 * (breathe(peak, 1) - 1));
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

describe("sober Shroom camera (D13, feedback aa1da580: the camera trips only after you eat a shroom)", () => {
  const frame = (now: number, trip: number) => tripFrame({ cx: 0, cy: 0, dx: 9, dy: 9, k: 9, rot: 9 }, [0, 0, 1280, 720], now, trip);
  it("at 0 active shrooms the frame is the identity at any time: no offset, roll 0, scale 1", () => {
    for (let now = 0; now < 120_000; now += 137) {
      const f = frame(now, tripStrength(0));
      expect([f.dx, f.dy, f.rot, f.k]).toEqual([0, 0, 0, 1]);
      expect([f.cx, f.cy]).toEqual([640, 360]);
    }
  });
  it("one active shroom starts the trip: the camera moves", () => {
    let moved = false;
    for (let now = 0; now < 20_000; now += 250) {
      const f = frame(now, tripStrength(1));
      if (Math.abs(f.dx) > 1 || Math.abs(f.rot) > 0.001 || Math.abs(f.k - 1) > 0.001) moved = true;
    }
    expect(moved).toBe(true);
  });
});

describe("tripSway allocates nothing while sober (CTO E4)", () => {
  it("two sober calls return the same frozen zero object", () => {
    const a = tripSway(1000, 0), b = tripSway(5000, 0);
    expect(a).toBe(b);
    expect(a).toBe(NO_SWAY);
    expect(a).toEqual({ dx: 0, dy: 0, rot: 0 });
    expect(Object.isFrozen(a)).toBe(true);
    expect(tripSway(1000, 2)).not.toBe(NO_SWAY); // tripping still sways
  });
});
