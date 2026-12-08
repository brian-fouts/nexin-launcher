import { describe, expect, it } from "vitest";
import { breathJets } from "./breathFxLogic";

describe("dragon breath uses Tower Defense's fire", () => {
  it("a jet from dragon to target, then the target burns (fire) but frost leaves no fire", () => {
    const fire = { id: 1, x: 0, z: 0, x2: 100, z2: 0, frost: false, p: 0.5, r: 40 };
    const { jets, fires } = breathJets([fire, { ...fire, id: 2, frost: true }]);
    expect(jets).toHaveLength(2);
    expect(jets[0].range).toBeCloseTo(100);
    expect(jets[0].aim).toBeCloseTo(0);
    expect(jets[1].frost).toBe(true);
    expect(fires.map((f) => f.id)).toEqual([1]);
    expect(fires[0].x).toBe(100);
  });
  it("the jet stops near the end; the fire lingers", () => {
    const { jets, fires } = breathJets([{ id: 1, x: 0, z: 0, x2: 0, z2: 50, frost: false, p: 0.9, r: 30 }]);
    expect(jets).toHaveLength(0);
    expect(fires).toHaveLength(1);
  });
});
