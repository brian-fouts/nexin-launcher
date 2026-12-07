import { describe, expect, it } from "vitest";
import { ORC_URL, gaitFor, orcHeight, yawFor } from "./chonkOrcsLogic";

describe("Chonk Sticks orcs (owner: a real monster, the orc)", () => {
  it("is Warrok from the art package, and chonkier chonks are bigger orcs", () => {
    expect(ORC_URL).toBe("/art/characters/game/warrok.glb");
    expect(orcHeight(22 + 3 * 6)).toBeGreaterThan(orcHeight(22));
  });

  it("faces where the chonk aims (model faces +z; arena y is world z)", () => {
    for (const a of [0, 1, -2, 3]) {
      const yaw = yawFor(a);
      expect(Math.sin(yaw)).toBeCloseTo(Math.cos(a)); // forward x
      expect(Math.cos(yaw)).toBeCloseTo(Math.sin(a)); // forward z (arena y)
    }
  });

  it("stands, walks or runs with the speed it moves", () => {
    expect(gaitFor(0, 22).clip).toBe("idle");
    expect(gaitFor(60, 22).clip).toBe("walk");
    expect(gaitFor(250, 22).clip).toBe("run");
  });
});
