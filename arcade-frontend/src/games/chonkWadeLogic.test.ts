import { describe, expect, it } from "vitest";
import { FORD_DEEP, FORD_SHALLOW, fordColor, waterEdge } from "./chonkArt";
import { BANK_SWITCH } from "./chonkBankLogic";
import { orcHeight } from "./chonkOrcsLogic";
import {
  DEPTH_MAX, IDLE_RING, MU, RAMP, STEP_RING, TRAIL_STEP, arrived, contactTimes, depthAt, easeLine, fastFor, flowSpeed, footAt,
  footfallsBetween, intoWater, ringAt, sizeK, speedK, splashSize, stepDrops, stepRing, bowWave, surfaceLift, wakeArm, waterDepth, waterLine, waterShare,
} from "./chonkWadeLogic";
import { TAN } from "./chonkFountainLogic";
import { DRAG, THROW, WADERS, dragAt, dragPlan, pathAt, pathTime, throwAt, throwPlan } from "./chonkWadeScene";

const RIVER: [number, number] = [540, 1088];
const MID = 814;

describe("waterDepth: the ford's depth (brief A)", () => {
  it("is 0 at the water's edge and on the mud, behind the step 3 switch (off live)", () => {
    expect(BANK_SWITCH.rockless).toBe(false);
    for (const y of [0, 100, 306, 611]) {
      expect(waterDepth(waterEdge(RIVER, 0, y), y, RIVER)).toBe(0);
      expect(waterDepth(waterEdge(RIVER, 1, y), y, RIVER)).toBe(0);
      expect(waterDepth(RIVER[0] + 5, y, RIVER)).toBe(0); // the mud
      expect(waterDepth(300, y, RIVER)).toBe(0); // the bank
    }
  });
  it("reaches the max (knee-to-thigh on a chonk-0 orc, 0.5-0.6 m) mid-channel", () => {
    expect(DEPTH_MAX).toBeGreaterThanOrEqual(0.5);
    expect(DEPTH_MAX).toBeLessThanOrEqual(0.6);
    for (const y of [50, 306, 560]) expect(waterDepth(MID, y, RIVER)).toBeCloseTo(DEPTH_MAX, 2);
    expect(depthAt(RAMP)).toBeGreaterThan(0.9 * DEPTH_MAX); // nearly full over the first ~1.5 m
    expect(RAMP / MU).toBeCloseTo(1.5, 1);
  });
  it("rises monotonically and continuously over the ramp (no step, no drop)", () => {
    let prev = 0;
    for (let d = 0; d <= 3 * RAMP; d += 0.5) {
      const v = depthAt(d);
      expect(v).toBeGreaterThanOrEqual(prev);
      expect(v - prev).toBeLessThan(0.01); // continuous: no jump between half-unit steps
      prev = v;
    }
    expect(depthAt(-10)).toBe(0);
  });
  it("is measured from the nearer ragged edge", () => {
    const y = 200, l = waterEdge(RIVER, 0, y);
    expect(intoWater(l + 20, y, RIVER)).toBeCloseTo(20, 6);
    expect(waterDepth(l + 20, y, RIVER)).toBeCloseTo(depthAt(20), 9);
  });
  it("colours the water by depth: see-through at the edge, deeper violet-blue mid-channel, never the old inky band", () => {
    expect(fordColor(0)).toEqual(FORD_SHALLOW);
    fordColor(DEPTH_MAX).forEach((v, i) => expect(v).toBeCloseTo(FORD_DEEP[i], 9));
    expect(FORD_SHALLOW[3]).toBeLessThan(0.2);
    expect(FORD_DEEP[3]).toBeLessThan(0.8); // the bed still shows faintly mid-channel
    expect(FORD_DEEP[2]).toBeGreaterThan(FORD_DEEP[0]); // violet-blue
    expect(FORD_DEEP[0] + FORD_DEEP[1] + FORD_DEEP[2]).toBeGreaterThan(0x1f + 0x22 + 0x58); // lighter than the old #1f2258
  });
});

describe("waterLine: where the water cuts an orc (brief B)", () => {
  it("is 0 out of the water and the depth in units in it", () => {
    expect(waterLine(0, 22)).toBe(0);
    expect(waterLine(DEPTH_MAX, 22)).toBeCloseTo(DEPTH_MAX * MU, 9);
  });
  it("hides the lower legs of a chonk-0 (knee-to-thigh) and proportionally less of a chonk-6", () => {
    const s0 = waterShare(DEPTH_MAX, 22), s6 = waterShare(DEPTH_MAX, 40);
    expect(s0).toBeGreaterThan(0.2); expect(s0).toBeLessThan(0.3);
    expect(s6).toBeLessThan(s0);
    expect(waterLine(DEPTH_MAX, 40)).toBeCloseTo(waterLine(DEPTH_MAX, 22), 9); // the same water
  });
  it("is continuous across the edge: rises smoothly with the depth, never pops", () => {
    const y = 306, l = waterEdge(RIVER, 0, y);
    let prev = waterLine(waterDepth(l - 10, y, RIVER), 22);
    for (let x = l - 10; x < l + 2 * RAMP; x += 1) {
      const v = waterLine(waterDepth(x, y, RIVER), 22);
      expect(Math.abs(v - prev)).toBeLessThan(1); // < 1 unit per unit walked
      prev = v;
    }
  });
  it("eases toward its target (a thrown chonk landing doesn't pop either)", () => {
    let v = 0;
    const steps: number[] = [];
    for (let i = 0; i < 10; i++) { v = easeLine(v, 24, 1 / 60); steps.push(v); }
    expect(steps[0]).toBeLessThan(6);
    expect(steps[9]).toBeGreaterThan(15);
    expect(easeLine(10, 24, 1)).toBe(24);
  });
  it("a body lying in the water sits half under; the surface shows TAN higher than the feet", () => {
    expect(waterLine(DEPTH_MAX, 22, true)).toBeCloseTo(waterLine(DEPTH_MAX, 22) / 2, 9);
    expect(surfaceLift(20)).toBeCloseTo(20 * TAN, 9);
  });
});

describe("ripples: made in the world, drifting downstream (brief B)", () => {
  it("a footfall ring grows to ~1.5 m across over 0.8-1.2 s and fades", () => {
    const g = stepRing(MID, 300, 22, DEPTH_MAX, 1000, 3);
    expect(g.life).toBeGreaterThanOrEqual(0.8); expect(g.life).toBeLessThanOrEqual(1.2);
    expect((2 * g.r1) / MU).toBeCloseTo(1.5, 1);
    const a = ringAt(g, 1000 + 100, RIVER)!, b = ringAt(g, 1000 + 500, RIVER)!, c = ringAt(g, 1000 + g.life * 1000 - 20, RIVER)!;
    expect(a.r).toBeLessThan(b.r); expect(b.r).toBeLessThan(c.r);
    expect(c.r).toBeCloseTo(g.r1, 0);
    expect(b.a).toBeLessThan(a.a); expect(c.a).toBeLessThan(0.02);
    expect(ringAt(g, 1000 + g.life * 1000 + 1, RIVER)).toBeNull();
    expect(ringAt(g, 900, RIVER)).toBeNull();
  });
  it("stays where it was made (x fixed) and drifts downstream with the current, faster mid-channel", () => {
    const g = stepRing(MID, 300, 22, DEPTH_MAX, 0, 1), p = ringAt(g, 500, RIVER)!;
    expect(p.x).toBe(MID);
    expect(p.y - 300).toBeCloseTo(flowSpeed(MID, RIVER) * 0.5, 6);
    expect(flowSpeed(MID, RIVER)).toBeGreaterThan(flowSpeed(640, RIVER));
    expect(flowSpeed(MID, RIVER)).toBeCloseTo(65, 0);
  });
  it("idle rings are slower and smaller; rings are fainter in the shallows; bigger chonks make bigger rings", () => {
    const idle = stepRing(MID, 300, 22, DEPTH_MAX, 0, 1, true), step = stepRing(MID, 300, 22, DEPTH_MAX, 0, 1);
    expect(idle.r1).toBeLessThan(step.r1); expect(idle.life).toBeGreaterThan(step.life); expect(idle.a).toBe(IDLE_RING.a);
    expect(stepRing(MID, 300, 22, 0.1, 0, 1).a).toBeLessThan(STEP_RING.a);
    expect(stepRing(MID, 300, 40, DEPTH_MAX, 0, 1).r1).toBeGreaterThan(step.r1);
  });
});

describe("footfalls: one ring per planted foot, on the walk clip's contacts (brief B)", () => {
  // a 1 s walk cycle sampled 8 times: the left foot lowest at sample 1, the right at sample 5
  const L = [3, 0, 2, 6, 8, 7, 5, 4], R = [7, 6, 5, 3, 1, 0, 4, 8];
  const cs = contactTimes([L, R], 1);
  it("finds each foot's contact at its lowest point", () => {
    expect(cs).toEqual([[0.125, 0], [0.625, 1]]);
  });
  it("spawns at the contact times crossed, once each, across the loop's wrap", () => {
    expect(footfallsBetween(0.1, 0.13, 1, cs)).toEqual([0]);
    expect(footfallsBetween(0.13, 0.6, 1, cs)).toEqual([]);
    expect(footfallsBetween(0.6, 0.7, 1, cs)).toEqual([1]);
    expect(footfallsBetween(0.9, 0.2, 1, cs)).toEqual([0]); // wrapped
    let n = 0; // a whole cycle in small frames: exactly two
    for (let t = 0; t < 1; t += 1 / 60) n += footfallsBetween(t, (t + 1 / 60) % 1, 1, cs).length;
    expect(n).toBe(2);
    expect(footfallsBetween(0.2, 0.2, 1, cs)).toEqual([]);
  });
  it("puts the ring beside the body on the foot's side", () => {
    const [lx, ly] = footAt(500, 300, 0, 22, 0), [rx, ry] = footAt(500, 300, 0, 22, 1); // heading +x
    expect(lx).toBeCloseTo(500, 6); expect(rx).toBeCloseTo(500, 6);
    expect(ly).toBeLessThan(300); expect(ry).toBeGreaterThan(300);
    expect(ry - ly).toBeCloseTo(0.24 * orcHeight(22), 6);
  });
});

describe("splashes and the wake (brief B)", () => {
  const still = { wet: false, air: false, dragged: false, speed: 0 };
  it("splash on arrival: entering fast, landing from the air, a drag ending in the water, a pull stopping dead", () => {
    const r = 22, fast = fastFor(r) + 1;
    expect(arrived({ ...still, speed: fast }, { ...still, wet: true, speed: fast }, r)).toBe(true);
    expect(arrived({ ...still, air: true, wet: true }, { ...still, wet: true }, r)).toBe(true);
    expect(arrived({ ...still, wet: true, dragged: true, speed: 300 }, { ...still, wet: true, speed: 280 }, r)).toBe(true);
    expect(arrived({ ...still, wet: true, speed: fast }, { ...still, wet: true, speed: 10 }, r)).toBe(true);
  });
  it("no splash walking in, on land, or still in the air", () => {
    const r = 22, walk = 0.75 * orcHeight(r);
    expect(arrived({ ...still, speed: walk }, { ...still, wet: true, speed: walk }, r)).toBe(false);
    expect(arrived({ ...still, dragged: true }, { ...still }, r)).toBe(false);
    expect(arrived({ ...still, air: true }, { ...still, wet: true, air: true }, r)).toBe(false);
  });
  it("splash size scales with the chonk, 0.4-0.6 s; a chonk-6's is clearly bigger and a chonk-0's reads at 1280x720", () => {
    const s0 = splashSize(22), s6 = splashSize(40);
    expect(s6.drops).toBeGreaterThan(s0.drops); expect(s6.ring).toBeGreaterThan(s0.ring);
    expect(s6.reach).toBeGreaterThan(1.5 * s0.reach); expect(s6.foam).toBeGreaterThan(1.3 * s0.foam); expect(s6.drop).toBeGreaterThan(s0.drop);
    for (const s of [s0, s6]) { expect(s.life).toBeGreaterThanOrEqual(0.4); expect(s.life).toBeLessThanOrEqual(0.6); expect(s.drops).toBeLessThanOrEqual(20); }
    expect(s0.drops).toBeGreaterThanOrEqual(10); expect(s0.foam).toBeGreaterThanOrEqual(25); expect(s0.reach).toBeGreaterThanOrEqual(MU * 0.9); // (~1 px per unit at 720)
    expect(sizeK(22)).toBe(1);
  });
  it("each footfall throws 3-5 droplets", () => {
    for (let i = 0; i < 50; i++) { const n = stepDrops(i, 0.5); expect(n).toBeGreaterThanOrEqual(3); expect(n).toBeLessThanOrEqual(5); }
    expect(new Set(Array.from({ length: 50 }, (_, i) => stepDrops(i, 0.5))).size).toBeGreaterThan(1);
  });
  it("the bow wave: none when still, bigger and stronger with speed and chonk size", () => {
    expect(bowWave(0, 22)).toBeNull();
    const slow = bowWave(0.3, 22)!, fast = bowWave(1, 22)!, big = bowWave(1, 40)!;
    expect(fast.a).toBeGreaterThan(slow.a); expect(fast.rad).toBeGreaterThan(slow.rad); expect(fast.half).toBeGreaterThan(slow.half);
    expect(big.rad).toBeGreaterThan(fast.rad); expect(big.w).toBeGreaterThan(fast.w);
  });
  it("the wake spreads with age either side of the path taken and drifts downstream; longer and stronger with speed", () => {
    const p = { x: MID, y: 300, t: 0, k: 1 }, dir: [number, number] = [1, 0];
    const a = wakeArm(p, dir, 1, 22, 100, RIVER)!, b = wakeArm(p, dir, 1, 22, 500, RIVER)!, l = wakeArm(p, dir, -1, 22, 500, RIVER)!;
    expect(b[1] - 300).toBeGreaterThan(a[1] - 300); // spreading out (and drifting down)
    expect(l[1]).toBeLessThan(300 + flowSpeed(MID, RIVER) * 0.5); // the other arm on the other side
    expect(b[0]).toBe(MID); // perpendicular to the path, not swung with the body
    expect(b[2]).toBeLessThan(a[2]);
    expect(wakeArm({ ...p, k: 0.3 }, dir, 1, 22, 800, RIVER)).toBeNull(); // slow: a short wake
    expect(wakeArm(p, dir, 1, 22, 800, RIVER)).not.toBeNull();
    expect(wakeArm(p, dir, 1, 22, 1200, RIVER)).toBeNull(); // stopped: the last points fade out within ~1 s
    expect(wakeArm({ ...p, k: 0 }, dir, 1, 22, 50, RIVER)).toBeNull(); // made standing still: no wake
    expect(wakeArm(p, dir, 1, 40, 500, RIVER)![1]).toBeGreaterThan(b[1]); // a bigger chonk: a wider V
    expect(speedK(0, 22)).toBe(0); expect(speedK(1e4, 22)).toBe(1);
    expect(TRAIL_STEP).toBeLessThan(22); // the trail follows a turn finely
  });
});

describe("the preview's made-up motion (chonkWadeScene)", () => {
  it("each wader starts on a bank, crosses the water, idles mid-river and walks out", () => {
    for (const w of WADERS) {
      const T = pathTime(w.path);
      let wet = 0, dry = 0, idleWet = 0;
      for (let t = 0; t < T; t += 0.1) {
        const [x, y, , moving] = pathAt(w.path, t), d = waterDepth(x, y, RIVER);
        if (d > 0.3) wet++; else if (d === 0) dry++;
        if (!moving && d > 0.4) idleWet++;
        expect(Math.hypot(x - MID, y - 306)).toBeGreaterThan(45 + w.r); // never through the fountain
      }
      expect(wet).toBeGreaterThan(20); expect(dry).toBeGreaterThan(20); expect(idleWet).toBeGreaterThan(20);
    }
  });
  it("the drag pulls a chonk off its bank into the water (dragged on the way), then it walks back", () => {
    const P = dragPlan();
    expect(waterDepth(DRAG.victim[0], DRAG.victim[1], RIVER)).toBe(0);
    expect(waterDepth(DRAG.stop[0], DRAG.stop[1], RIVER)).toBeGreaterThan(0.3);
    expect(dragAt((P.tHit + P.tIn) / 2).me[3]).toBe(true);
    expect(dragAt(P.tIn + 0.1).me[3]).toBe(false);
    expect(dragAt(P.tIn + 0.1).hook).toBeNull();
  });
  it("the throw arcs up and lands in the water", () => {
    const P = throwPlan(), mid = throwAt(P.tLand / 2), land = throwAt(P.tLand + 0.05);
    expect(mid.air).toBe(true); expect(mid.z).toBeCloseTo(THROW.peak, 6);
    expect(land.air).toBe(false); expect(land.z).toBe(0);
    expect(waterDepth(land.x, land.y, RIVER)).toBeGreaterThan(0.3);
    expect(waterDepth(THROW.from[0], THROW.from[1], RIVER)).toBe(0);
  });
});
