import { describe, expect, it } from "vitest";
import { poseOf, makeShipArt } from "./skimmerShipArt";
import { drawShip, setShipArt, type ShipState } from "./skimmerShip";

const st = (o: Partial<ShipState> = {}): ShipState => ({ x: 5, y: 6, team: 1, hp: 30, hpMax: 60, shield: true, pen: false, carrying: true, moving: true, mine: true, now: 2500, ...o });

describe("skimmerShipArt (the artist's ships through the seam)", () => {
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
