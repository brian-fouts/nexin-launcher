import { describe, expect, it } from "vitest";
import { poseOf, makeShipArt } from "./skimmerShipArt";
import { drawShip, setShipArt, type ShipState } from "./skimmerShip";

const st = (o: Partial<ShipState> = {}): ShipState => ({ x: 5, y: 6, team: 1, hp: 30, hpMax: 60, shield: true, pen: false, carrying: true, moving: true, mine: true, now: 2500, ...o });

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
  it("maps the seam state; no aim, no move direction to show", () => {
    const p = poseOf(st());
    expect(p).toMatchObject({ team: 1, x: 5, y: 6, t: 2.5, hp: 50, carry: 0, fire: -1 });
    expect(p.shield).toBeGreaterThan(0);
    expect(Number.isNaN(p.move)).toBe(true);
    expect(poseOf(st({ team: 0 })).carry).toBe(1);
    expect(poseOf(st({ carrying: false, shield: false })).carry).toBe(-1);
  });
  it("falls back to the interim ship when the atlas can't be built", () => {
    const art = makeShipArt(() => { throw new Error("no canvas"); });
    setShipArt(art);
    const calls: string[] = [];
    const g = new Proxy({}, { get: (_t, k) => (k === "getTransform" ? () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }) : typeof k === "string" ? (calls.push(k), () => {}) : undefined), set: () => true }) as unknown as CanvasRenderingContext2D;
    art(g, st()); // build fails -> interim installed
    drawShip(g, st()); // the interim draws with paths
    expect(calls).toContain("arc");
    setShipArt(null);
  });
});
