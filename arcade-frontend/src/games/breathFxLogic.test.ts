import { describe, expect, it } from "vitest";
import { BREATH_CUTOFF, breathJets, DRAGON_FUSE, DRAGON_JET_FZ, DRAGON_MOUTH, dragonBreathP, dragonJetReach, JET_LIFT } from "./breathFxLogic";
import { jetAlpha, jetAxes, jetReach } from "../td/render/flame";
import { heatTell } from "./groundMarksLogic";
import { shroomBreaths, shroomCast } from "./modelLayerLogic";
import { VIEW } from "./breathFxLogic";

describe("dragon breath uses Tower Defense's fire", () => {
  it("a jet from dragon to target, then the target burns (fire) but frost leaves no fire", () => {
    const fire = { id: 1, x: 0, z: 0, x2: 100, z2: 0, frost: false, p: 0.5, r: 40 };
    const { jets, fires } = breathJets([fire, { ...fire, id: 2, frost: true }]);
    expect(jets).toHaveLength(2);
    expect(jets[0].range).toBeCloseTo(100);
    expect(jets[0].aim).toBeCloseTo(0);
    expect(jets[0].pitch).toBe(0); // Castle Squabble's breaths (no mouth height) stay level, as before
    expect(jets[0].y).toBe(0);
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

describe("Shroom World's dragon breathes from its mouth (art-director FAIL, live L5)", () => {
  const dragon = (fz: number, bl = false) => ({ k: "boom", by: "fire-dragon", fz, bl, s: [100, 100], h: [100, 196], r: 44.8 });

  it("the jet starts at the flying mouth, not the ground post, and pitches down onto the spot", () => {
    const [b] = shroomBreaths([dragon(1, true)]);
    expect(b.y).toBe(DRAGON_MOUTH.up);
    expect(DRAGON_MOUTH.up).toBeGreaterThan(40); // above the flying altitude (roster: altitude 40)
    expect([b.x, b.z]).toEqual([100, 100 + DRAGON_MOUTH.fwd]); // ahead of the post, toward the spot
    const [j] = breathJets([b]).jets;
    expect(j.y + JET_LIFT).toBeCloseTo(DRAGON_MOUTH.up); // FlameJets lifts by JET_LIFT: the nozzle is at the mouth
    const flat = 96 - DRAGON_MOUTH.fwd, drop = DRAGON_MOUTH.up - JET_LIFT;
    expect(j.pitch).toBeCloseTo(Math.atan2(drop, flat));
    // the ribbon's far end lands on the spot (JET_LIFT above the ground)
    expect(j.y - Math.sin(j.pitch!) * j.range).toBeCloseTo(0);
    expect(j.z + Math.cos(j.pitch!) * j.range * Math.sin(j.aim)).toBeCloseTo(196);
  });

  it("breathes from late in the wind-up through the whole blast (~0.4-0.6 s at the dragon's 1.2 s fuse, 0.35 s blast)", () => {
    expect(shroomBreaths([dragon(0.5)])).toHaveLength(0);
    expect(shroomBreaths([dragon(DRAGON_JET_FZ - 0.01)])).toHaveLength(0);
    expect(shroomBreaths([dragon(DRAGON_JET_FZ + 0.01)])).toHaveLength(1);
    expect(shroomBreaths([dragon(1, true)])).toHaveLength(1);
    const on = (1 - DRAGON_JET_FZ) * 1.2 + 0.35;
    expect(on).toBeGreaterThanOrEqual(0.4);
    expect(on).toBeLessThanOrEqual(0.6);
    for (const fz of [DRAGON_JET_FZ, 0.95, 1]) expect(breathJets(shroomBreaths([dragon(fz)])).jets).toHaveLength(1);
    expect(breathJets(shroomBreaths([dragon(1, true)])).jets).toHaveLength(1);
  });

  it("the impact (hot glow, burning spot) comes with the jet reaching the spot, not before it", () => {
    // FlameJets' power rises at 14/s; the jet reaches out with its power (jetReach) from DRAGON_JET_FZ
    const reachAt = (s: number) => jetReach(1 - Math.exp(-14 * s), BREATH_CUTOFF);
    const windUp = (1 - DRAGON_JET_FZ) * DRAGON_FUSE; // s from the jet starting to the blast
    expect(reachAt(windUp)).toBeGreaterThan(0.85); // all but there when the blast starts
    expect(reachAt(windUp * 0.5)).toBeLessThan(0.85);
    // no hot core (the second, brighter stamp at k > 0.4) before the jet is most of the way down
    for (const fz of [0, 0.3, 0.6, DRAGON_JET_FZ - 0.001]) expect(heatTell(fz, false)).toBeLessThanOrEqual(0.4);
    for (let fz = DRAGON_JET_FZ; fz <= 1; fz += 0.01) {
      const reach = dragonJetReach(fz, false);
      expect(reach).toBeCloseTo(reachAt((fz - DRAGON_JET_FZ) * DRAGON_FUSE)); // the same curve FlameJets draws
      if (reach < 0.8) expect(heatTell(fz, false)).toBe(0.4);
    }
    expect(heatTell(1, false)).toBeGreaterThan(0.7); // heating up as the flame lands (the blast: 1)
    expect(heatTell(0, true)).toBe(1);
    // the spot burns only once the blast starts
    expect(breathJets(shroomBreaths([dragon(0.99)])).fires).toHaveLength(0);
    expect(breathJets(shroomBreaths([dragon(1, true)])).fires).toHaveLength(1);
    expect(dragonBreathP(0.5, false)).toBeNull();
  });

  it("no pale see-through tail: a breath is opaque or gone, and shrinks back into the mouth as it fades", () => {
    expect(BREATH_CUTOFF).toBeGreaterThanOrEqual(0.3);
    for (let k = 0; k <= 30; k++) expect(jetAlpha((BREATH_CUTOFF * k) / 30, BREATH_CUTOFF)).toBe(0);
    for (let k = 0; k <= 10; k++) expect(jetAlpha(BREATH_CUTOFF + 0.1 + ((0.9 - BREATH_CUTOFF) * k) / 10, BREATH_CUTOFF)).toBe(1);
    expect(jetReach(0.5, BREATH_CUTOFF)).toBeCloseTo(0.5);
    // fading at FlameJets' 8/s, it is gone in under 0.2 s
    expect(Math.log(1 / BREATH_CUTOFF) / 8).toBeLessThan(0.2);
    expect(breathJets(shroomBreaths([dragon(1, true)])).jets[0].cutoff).toBe(BREATH_CUTOFF);
  });

  it("the steep jet's ribbon turns to face the camera (not edge-on); level jets lie flat as before", () => {
    const [j] = breathJets(shroomBreaths([dragon(1, true)])).jets;
    const { d, w } = jetAxes(j.aim, j.pitch!, j.view);
    const dot = (a: readonly number[], b: readonly number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    expect(dot(d, w)).toBeCloseTo(0);
    expect(dot(w, VIEW)).toBeCloseTo(0); // the width lies across the view: the ribbon faces the camera
    expect(Math.hypot(...w)).toBeCloseTo(1);
    expect(d[1]).toBeLessThan(0); // pointing down
    const flat = jetAxes(0.7, 0); // TD and Castle Squabble: level, the width square to the aim on the ground
    expect(flat.w[1]).toBe(0);
    expect(dot(flat.d, flat.w)).toBeCloseTo(0);
    expect(breathJets([{ id: 1, x: 0, z: 0, x2: 100, z2: 0, frost: false, p: 0.5, r: 40 }]).jets[0].view).toBeUndefined();
  });

  it("the dragon rears into its breathing clip while it breathes, not before", () => {
    const cast = (fz: number, bl = false) => shroomCast({ lvl: { i: 0 }, pl: [], en: [dragon(fz, bl)] })[0].fight;
    expect(cast(0.5)).toBe(false);
    expect(cast(DRAGON_JET_FZ + 0.01)).toBe(true);
    expect(cast(1, true)).toBe(true);
  });

  it("Tower Defense's flamethrowers (no cutoff) fade in place, full length, as before", () => {
    for (const p of [0, 0.2, 0.5, 1]) { expect(jetAlpha(p)).toBe(p); expect(jetReach(p)).toBe(1); }
  });
});
