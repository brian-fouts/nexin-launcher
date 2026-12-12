import { describe, expect, it } from "vitest";
import { BODY_LINGER, DIE_LEN, ORC_URL, dyingStep, gaitFor, orcHeight, yawFor } from "./chonkOrcsLogic";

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

describe("a dying orc holds where it fell (fix round 2: a headshot victim vanished the frame after the kill)", () => {
  it("holds through its die clip even while the lagging snapshot still lists it", () => {
    for (let t = 0; t < DIE_LEN; t += 1 / 60) expect(dyingStep(t, true)).toBe("hold");
  });
  it("holds when it's out of the list, until the body has lain BODY_LINGER", () => {
    expect(dyingStep(0, false)).toBe("hold");
    expect(dyingStep(BODY_LINGER - 0.01, false)).toBe("hold");
    expect(dyingStep(BODY_LINGER + 0.01, false)).toBe("gone");
  });
  it("a listing after the die clip is a respawn (server respawn 3 s > the clip)", () => {
    expect(dyingStep(DIE_LEN, true)).toBe("respawn");
    expect(dyingStep(2.9, true)).toBe("respawn");
    expect(dyingStep(1.2, true, 1.5)).toBe("hold"); // the art's own clip length counts
  });
  it("the renderer holds dying orcs and never re-creates one mid-clip (normal kills and headshots alike)", async () => {
    // @ts-ignore: vitest runs in node
    const { readFileSync } = await import("node:fs");
    const src = readFileSync(new URL("./chonkOrcs.ts", import.meta.url), "utf8") as string;
    expect(src).toContain('dyingStep(o.dying, true, this.dieLen) === "hold"');
    expect(src).not.toContain("o.dying > 2.6");
  });
});
