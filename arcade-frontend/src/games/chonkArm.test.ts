import { describe, expect, it } from "vitest";
import { ARM_FLIGHT, ARM_HAND, ArmFlights, armHeight, armPeak, armSpin } from "./chonkArm";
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

  it("tracks a flight from th, rises, and reports the landing once when th is gone", () => {
    const f = new ArmFlights();
    f.update([{ id: "a", x: 0, y: 0, th: ARM_FLIGHT }, { id: "b", x: 0, y: 0 }], 1000);
    expect(f.flying("a")).toBe(true);
    expect(f.flying("b")).toBe(false);
    expect(f.z("b", 1000)).toBe(0);
    f.update([{ id: "a", x: 100, y: 0, th: 0.3 }], 1300);
    expect(f.z("a", 1300)).toBeGreaterThan(ARM_HAND);
    expect(f.spin("a", 1300)).toBeCloseTo(Math.PI, 0);
    f.update([{ id: "a", x: 200, y: 0 }], 1600);
    expect(f.landed).toEqual(["a"]);
    expect(f.z("a", 1600)).toBe(0);
    f.update([{ id: "a", x: 200, y: 0 }], 1650);
    expect(f.landed).toEqual([]);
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
