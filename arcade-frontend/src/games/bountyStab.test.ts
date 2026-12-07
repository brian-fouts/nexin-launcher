import { describe, expect, it } from "vitest";
import { slashSegments, STAB_ARC, STAB_REACH } from "./bountyStab";

describe("bounty stab slash", () => {
  it("stays within arm's reach, in front of the hunter", () => {
    const segs = slashSegments(100, 100, 0);
    expect(segs).toHaveLength(6);
    for (const [x1, y1, x2, y2] of segs) {
      for (const [x, y] of [[x1, y1], [x2, y2]]) {
        expect(Math.hypot(x - 100, y - 100)).toBeLessThanOrEqual(STAB_REACH + 1e-9);
        expect(x).toBeGreaterThan(100); // facing +x: nothing behind
        expect(Math.abs(Math.atan2(y - 100, x - 100))).toBeLessThanOrEqual(STAB_ARC + 1e-9);
      }
    }
  });

  it("is a connected crescent that follows the facing", () => {
    const segs = slashSegments(0, 0, Math.PI / 2);
    for (let i = 1; i < segs.length; i++) {
      expect(segs[i][0]).toBeCloseTo(segs[i - 1][2]);
      expect(segs[i][1]).toBeCloseTo(segs[i - 1][3]);
    }
    expect(segs[3][1]).toBeGreaterThan(STAB_REACH * 0.9); // the centre is straight ahead (+y)
  });
});
