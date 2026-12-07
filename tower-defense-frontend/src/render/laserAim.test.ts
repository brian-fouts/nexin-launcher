import { describe, expect, it } from "vitest";
import { barrelForward, barrelYaw } from "./laserAim";

describe("laser barrel and beam (owner: perfectly parallel)", () => {
  it("points the barrel straight down the beam, whichever way the target is", () => {
    for (const [hx, hz] of [[10, 0], [0, 10], [-7, 3], [4.2, -9.9], [-0.01, -5]]) {
      const [fx, fz] = barrelForward(barrelYaw(0, 0, hx, hz));
      const len = Math.hypot(hx, hz);
      expect(fx).toBeCloseTo(hx / len, 9);
      expect(fz).toBeCloseTo(hz / len, 9);
    }
  });
  it("matches the turning convention every tower uses (head.rotation.y = -aim)", () => {
    const aim = 1.234;
    expect(barrelYaw(5, 5, 5 + Math.cos(aim), 5 + Math.sin(aim))).toBeCloseTo(-aim, 9);
  });
});
