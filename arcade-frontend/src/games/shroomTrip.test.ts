import { describe, expect, it } from "vitest";
import { tripSway } from "./shroomTheme";

const spread = (trip: number) => {
  let max = 0, moved = 0, prev = tripSway(0, trip);
  for (let t = 0; t <= 20000; t += 16) {
    const s = tripSway(t, trip);
    max = Math.max(max, Math.hypot(s.dx, s.dy));
    moved += Math.hypot(s.dx - prev.dx, s.dy - prev.dy);
    prev = s;
  }
  return { max, moved };
};

describe("Shroom World trip (owner: the more you trip, the more it moves and faster)", () => {
  it("is still when sober", () => {
    expect(spread(0)).toEqual({ max: 0, moved: 0 });
  });
  it("sways wider and faster with every shroom, but keeps you on screen", () => {
    const s = [1, 2, 3, 4].map(spread);
    for (let i = 1; i < s.length; i++) {
      expect(s[i].max).toBeGreaterThan(s[i - 1].max);
      expect(s[i].moved).toBeGreaterThan(s[i - 1].moved);
    }
    expect(s[3].max).toBeLessThanOrEqual(140);
  });
});
