// Flintlock Flags fix round 2 (art-director AD8, feedback 89006b01): a shot's ball is a visible dark ball leaving the
// muzzle, lit like the iron shells, never the flat unlit cream disc it was (an 8-sided sphere in MeshBasicMaterial).
// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { BALL_LOOK, BORE_M } from "./flintlockProps";
import { UNITS_PER_M } from "./flintlockAnim";

const src = readFileSync(new URL("./flintlockProps.ts", import.meta.url), "utf8") as string;

describe("shot balls (AD8)", () => {
  it("dark lead, a little long along the flight, small", () => {
    for (const c of [BALL_LOOK.ball, BALL_LOOK.pellet]) {
      const { r, g, b } = new THREE.Color(c);
      expect(0.2126 * r + 0.7152 * g + 0.0722 * b).toBeLessThan(0.06); // linear luminance: dark
    }
    expect(BALL_LOOK.stretch).toBeGreaterThan(1);
    expect(BALL_LOOK.stretch).toBeLessThan(2);
    // never wider than the bore (round 2: the ball drew bigger than the blunderbuss bell): 0.062 m, the barrel
    expect(2 * BALL_LOOK.ballR).toBeLessThanOrEqual(BORE_M * UNITS_PER_M + 1e-9);
    expect(BALL_LOOK.pelletR).toBeLessThan(BALL_LOOK.ballR);
    expect(BORE_M).toBeLessThan(0.171); // the bell mouth
  });

  it("lit (MeshStandardMaterial) and round enough not to read as a polygon", () => {
    const line = src.split("\n").find((l) => l.includes('"ff-balls"'))!;
    expect(line).toMatch(/new THREE\.SphereGeometry\(1, (1[2-9]|[2-9]\d), ([8-9]|\d\d)\), new THREE\.MeshStandardMaterial/);
    expect(line).not.toMatch(/MeshBasicMaterial/);
  });
});
