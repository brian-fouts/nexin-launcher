import { describe, expect, it } from "vitest";
import { ARM_FLIGHT, ARM_HAND, ARM_HOLD, ARM_REACH, ArmFlights, armHeight, armPeak, armSpin } from "./chonkArm";
import { GrapplePulls, PULL_EASE, PULL_SKIM } from "./chonkGrapple";
import { MOVES_PERIOD, MT, moveChonks, moveEvents, moveGrapples, moveHooks } from "./chonkMovesScene";
import { ropePoints, ropeSag } from "./chonkItemsLogic";

describe("step 7 D: Giant's Arm lob", () => {
  it("leaves the hand, peaks over the middle, lands on the ground; one full tumble", () => {
    const pk = armPeak(400);
    expect(armHeight(0, pk)).toBe(ARM_HAND);
    expect(armHeight(1, pk)).toBe(0);
    expect(armHeight(0.5, pk)).toBeGreaterThan(armHeight(0.2, pk));
    expect(armPeak(5000)).toBe(130); // capped
    expect(armSpin(0)).toBe(0);
    expect(armSpin(1)).toBeCloseTo(2 * Math.PI);
    expect(armSpin(0.5)).toBeCloseTo(Math.PI);
  });

  it("the thrower's hand holds it up first (ARM_HOLD), then the lob to the landing; the landing reported once", () => {
    const f = new ArmFlights();
    f.grabbed("a", "t");
    const t = { id: "t", x: -30, y: 0, a: 0, r: 22 };
    f.update([t, { id: "a", x: 0, y: 0, th: ARM_FLIGHT }, { id: "b", x: 0, y: 0 }], 1000);
    expect(f.flying("a")).toBe(true);
    expect(f.flying("b")).toBe(false);
    expect(f.at("b", 1000)).toBeNull();
    // held: at the hand in front of the thrower (x -30 + 0.7 x 22), hoisted, not tumbling
    f.update([t, { id: "a", x: 40, y: 0, th: 0.4 }], 1000 + ARM_HOLD * ARM_FLIGHT * 1000 - 1);
    const held = { ...f.at("a", 1000 + ARM_HOLD * ARM_FLIGHT * 1000 - 1)! }; // (at() hands back one reused object)
    expect(held.x).toBeCloseTo(-30 + ARM_REACH * 22, 0);
    expect(held.z).toBeGreaterThan(ARM_HAND);
    expect(held.spin).toBeCloseTo(0, 1);
    // half way through the lob: on the way to the landing (server x 100 at u 0.7 -> lands at ~143), tumbling
    f.update([t, { id: "a", x: 100, y: 0, th: 0.18 }], 1000 + 0.7 * ARM_FLIGHT * 1000);
    const mid = f.at("a", 1000 + 0.7 * ARM_FLIGHT * 1000)!;
    expect(mid.x).toBeGreaterThan(held.x);
    expect(mid.x).toBeLessThan(143);
    expect(mid.spin).toBeCloseTo(Math.PI, 0);
    f.update([t, { id: "a", x: 143, y: 0 }], 1700);
    expect(f.landed).toEqual(["a"]);
    expect(f.z("a", 1700)).toBe(0);
    f.update([t, { id: "a", x: 143, y: 0 }], 1750);
    expect(f.landed).toEqual([]);
  });
});

describe("step 7 F: grapple pull pose and reel-in (AD pass 2 round 1)", () => {
  it("a pulled caster leans to the anchor off its feet (no gait); the pull's end lands it once", () => {
    const p = new GrapplePulls(), pos = new Map([["g", { x: 0, y: 0 }]]);
    p.update([["g", 100, 0, "p"]], pos, 1000);
    p.update([["g", 100, 0, "p"]], pos, 1000 + PULL_EASE * 1000);
    const q = p.pose.get("g")!;
    expect(q.a).toBeCloseTo(0);
    expect(q.lean).toBe(1);
    expect(q.z).toBe(PULL_SKIM);
    p.update([], pos, 1300);
    expect(p.arrived).toEqual(["g"]);
    expect(p.pose.size).toBe(0);
    p.update([], pos, 1310);
    expect(p.arrived).toEqual([]);
    p.update([["g", 50, 0, "f"]], pos, 1400); // flying is not pulled
    expect(p.pose.size).toBe(0);
  });
});

describe("step 7 F: grapple rope", () => {
  it("sags in flight, slacker coming back, taut while pulling", () => {
    expect(ropeSag("p", 300)).toBe(0);
    expect(ropeSag("f", 300)).toBeGreaterThan(0);
    expect(ropeSag("b", 300)).toBeGreaterThan(ropeSag("f", 300));
    const taut = ropePoints(0, 0, 0, 100, 0, 0, 0, 0.5, 4);
    for (let i = 1; i < taut.length; i += 2) expect(taut[i]).toBe(0);
    const hang = ropePoints(0, 0, 30, 100, 0, 30, 20, 0.5, 4); // the middle hangs lower (larger screen y)
    expect(hang[5]).toBeGreaterThan(hang[1]);
  });
});

describe("step 7 pass 2 preview scene", () => {
  it("throws an ally and an enemy (th while flying), bites a Wall and the rim, misses once, and flies a Backhook hook", () => {
    const at = (t: number, id: string) => moveChonks(t).find((c) => c.id === id)!;
    expect(at(MT.arm1 + 0.3, "a1").th).toBeGreaterThan(0);
    expect(at(MT.arm2 + 0.3, "f2").th).toBeGreaterThan(0);
    expect(at(MT.arm2 + 0.3, "a1").th).toBeUndefined();
    const st = (t: number, id: string) => moveGrapples(t).find((r) => r[0] === id)?.[3];
    expect(st(MT.g1 + 0.2, "g1")).toBe("f");
    expect(st(MT.g1 + 0.8, "g1")).toBe("p");
    expect(st(MT.g2 + 0.8, "g2")).toBe("p");
    expect(st(MT.g3 + 0.2, "g3")).toBe("f");
    expect(st(MT.g3 + 1.0, "g3")).toBe("b");
    expect(moveHooks(MT.bk + 0.3)[0].bh).toBe(1);
    const kinds = moveEvents(0, MOVES_PERIOD).map((e) => e.k).sort();
    expect(kinds).toEqual(["arm", "arm", "bite", "grapple", "land", "land", "throw"]);
  });
});
