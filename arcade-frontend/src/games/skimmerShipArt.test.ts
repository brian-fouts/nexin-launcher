import { HULL_LEVEL_HP } from "./skimmerArt/atlas";
import { describe, expect, it } from "vitest";
import { poseOf, makeShipArt } from "./skimmerShipArt";
import { drawShip, setShipArt, type ShipState } from "./skimmerShip";

const st = (o: Partial<ShipState> = {}): ShipState => ({ x: 5, y: 6, team: 1, level: 2, shield: true, pen: false, carrying: true, moving: true, mine: true, now: 2500, ...o });

describe("skimmerShipArt (the artist's ships through the seam)", () => {
  it("art round 1 (a): thruster from the velocity, hit flash, muzzle flash only for 0.1 s after a shot", () => {
    const p = poseOf(st({ vx: 0, vy: 240, hitAge: 0.05, hitDir: 1.2, hitTeam: 0, fireAge: 0.02, fireDir: 0.5 }));
    expect(p.move).toBeCloseTo(Math.PI / 2);
    expect([p.hitAge, p.hitDir, p.hitTeam]).toEqual([0.05, 1.2, 0]);
    expect([p.fire, p.aim]).toEqual([0, 0.5]);
    expect(poseOf(st({ fireAge: 0.07, fireDir: 0.5 })).fire).toBe(1);
    const after = poseOf(st({ fireAge: 0.2, fireDir: 0.5 }));
    expect([after.fire, after.aim]).toEqual([-1, 0]); // no flash, no direction kept: never an aim cue
    expect(Number.isNaN(poseOf(st({ vx: 0, vy: 0 })).move)).toBe(true);
  });
  it("step 9: a carrier shows the flag it holds (any of four teams); unset keeps the two-team enemy flag", () => {
    expect(poseOf(st({ team: 1, carry: 3 })).carry).toBe(3);
    expect(poseOf(st({ team: 2, carry: 0 })).carry).toBe(0);
    expect(poseOf(st({ team: 0, carry: -1 })).carry).toBe(1);
    expect(poseOf(st({ team: 1, carrying: false, carry: 2 })).carry).toBe(-1);
  });
  it("CTO fix 3: the damage look comes from the 0-4 level (critical at 0, damaged at 1)", () => {
    expect([0, 1, 2, 3, 4].map((level) => poseOf(st({ level })).hp)).toEqual(HULL_LEVEL_HP);
  });
  it("power-ups: armor, disabled and the end of the armor pass through; unset = none of them", () => {
    expect(poseOf(st({ armor: true, disabled: true, armorOff: 0.1 }))).toMatchObject({ armor: true, disabled: true, armorOff: 0.1 });
    expect(poseOf(st())).toMatchObject({ armor: false, disabled: false, armorOff: 99 });
  });
  it("maps the seam state; no aim, no move direction to show", () => {
    const p = poseOf(st());
    expect(p).toMatchObject({ team: 1, x: 5, y: 6, t: 2.5, hp: 40, carry: 0, fire: -1 });
    expect(p.shield).toBeGreaterThan(0);
    expect(Number.isNaN(p.move)).toBe(true);
    expect(poseOf(st({ team: 0 })).carry).toBe(1);
    expect(poseOf(st({ carrying: false, shield: false })).carry).toBe(-1);
  });
  it("draws the interim ship while the atlas is generated off the main thread, and if it fails", async () => {
    let fail: (e: Error) => void = () => {};
    const asked: number[][] = [];
    const art = makeShipArt((teams) => { asked.push(teams); return new Promise((_ok, no) => { fail = no; }); });
    setShipArt(art);
    const calls: string[] = [];
    const g = new Proxy({}, { get: (_t, k) => (k === "getTransform" ? () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }) : typeof k === "string" ? (calls.push(k), () => {}) : undefined), set: () => true }) as unknown as CanvasRenderingContext2D;
    art(g, st()); art(g, st());
    expect(asked).toEqual([[0, 1]]); // built once, for red and green
    expect(calls).toContain("arc"); // the interim drew meanwhile
    fail(new Error("no worker")); await Promise.resolve(); await Promise.resolve();
    calls.length = 0;
    drawShip(g, st()); // back to the interim for good
    expect(calls).toContain("arc");
    setShipArt(null);
  });
});
