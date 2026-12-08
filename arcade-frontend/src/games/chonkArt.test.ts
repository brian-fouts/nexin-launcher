import { describe, expect, it } from "vitest";

describe("the meat hook is sharp", () => {
  it("tapers to a single point (no blunt J end)", async () => {
    const { hookOutline } = await import("./chonkArt");
    const pts = hookOutline(18);
    const tip = pts[19]; // the last outer point: where outer and inner meet
    const before = [pts[18], pts[20]];
    for (const p of before) expect(Math.hypot(p[0] - tip[0], p[1] - tip[1])).toBeLessThan(3);
    // the shank is a real width, the point is not
    expect(Math.abs(pts[0][1] - pts[pts.length - 1][1])).toBeGreaterThan(6);
  });
});
