import { describe, expect, it } from "vitest";
import { SHIELD_S, drawShield, shieldLeft, type RingCtx } from "./chonkShieldLogic";

function ctx() {
  const arcs: number[][] = [];
  let strokes = 0;
  const g: RingCtx = { beginPath() {}, arc(x: number, y: number, r: number, a0: number, a1: number) { arcs.push([x, y, r, a0, a1]); },
    stroke() { strokes++; }, strokeStyle: "", lineWidth: 1, globalAlpha: 1 } as any;
  return { g, arcs, strokes: () => strokes };
}

describe("Chonk Sticks spawn shield ring (owner 2026-12-11, tech C2/C3)", () => {
  it("reads the server's `sh` seconds as the share of a 5 s shield", () => {
    expect(SHIELD_S).toBe(5);
    expect(shieldLeft(5)).toBe(1);
    expect(shieldLeft(2.5)).toBe(0.5);
    expect(shieldLeft(0)).toBe(0);
    expect(shieldLeft(undefined)).toBe(0);
    expect(shieldLeft(true)).toBe(0); // the old boolean form never draws a stale full ring
  });

  it("draws a full faint ring and a countdown arc from the top, nothing once it breaks", () => {
    const c = ctx();
    drawShield(c.g, 10, 20, 30, 2.5);
    expect(c.arcs).toHaveLength(2);
    expect(c.arcs[0][4] - c.arcs[0][3]).toBeCloseTo(Math.PI * 2);
    expect(c.arcs[1][3]).toBeCloseTo(-Math.PI / 2);
    expect(c.arcs[1][4] - c.arcs[1][3]).toBeCloseTo(Math.PI); // half the shield left = half the ring
    expect(c.g.globalAlpha).toBe(1);
    const d = ctx();
    drawShield(d.g, 10, 20, 30, 0);
    expect(d.arcs).toHaveLength(0);
    expect(d.strokes()).toBe(0);
  });

  it("stays cheap: 10 shielded chonks a frame for 1000 frames well under 0.2 ms a frame", () => {
    const c = ctx();
    const t = performance.now();
    for (let f = 0; f < 1000; f++) for (let i = 0; i < 10; i++) { c.arcs.length = 0; drawShield(c.g, i, i, 30, 5 - f / 200); }
    expect((performance.now() - t) / 1000).toBeLessThan(0.2);
  });
});
