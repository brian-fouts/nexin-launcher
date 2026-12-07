import { describe, expect, it } from "vitest";
import { ROSTER, gaitRate, modelUrl, yawFor } from "./horde";

describe("Tower Defense monsters are characters (owner: none of the old monster models)", () => {
  it("every monster kind is a character from the art package", () => {
    expect(Object.keys(ROSTER).sort()).toEqual(["brute", "grunt", "runner", "swarm"]);
    expect(Object.values(ROSTER).map((r) => r.model).sort()).toEqual(["centaur", "goblin", "minotaur", "warrok"]);
    expect(modelUrl("goblin")).toBe("/art/characters/game/goblin.glb");
  });

  it("plays the walk at the pace the monster moves, so feet don't slide", () => {
    // a 4-unit-tall character whose clip travels 0.8 heights/s: moving 3.2 units/s is the clip's own pace
    expect(gaitRate(3.2, 4, 0.8, false)).toBeCloseTo(1);
    expect(gaitRate(6.4, 4, 0.8, false)).toBeCloseTo(2);
    expect(gaitRate(3.2, 4, 0.8, true)).toBe(0); // frozen solid
    expect(gaitRate(0, 4, 0.8, false)).toBe(0.25); // never a dead stop while it's walking
  });

  it("faces where it is going (the models face +z)", () => {
    const forward = (yaw: number) => [Math.sin(yaw), Math.cos(yaw)]; // +z rotated by yaw about y
    for (const h of [0, 1, -2, 3]) {
      const [fx, fz] = forward(yawFor(h));
      expect(fx).toBeCloseTo(Math.cos(h));
      expect(fz).toBeCloseTo(Math.sin(h));
    }
  });
});
