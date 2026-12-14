// AD step 7 pass 2 round 2: what rides on a chonk follows its drawn body (held, thrown, pulled), and a body in the air
// draws no wading water line or wake.
import { describe, expect, it } from "vitest";
import { Bodies, drawnBody, headTop } from "./chonkBodyLogic";
import { TAN } from "./chonkFountainLogic";
import { headAbove } from "./chonkOrcsLogic";
import { WadeFx } from "./chonkWade";

const row = { id: "a", x: 100, y: 200, a: 0, r: 22 };

describe("drawn body: name + HP bar follow it", () => {
  it("on the ground: over the server spot's head", () => {
    const b = drawnBody(row, null, null);
    expect(b.air).toBe(false);
    expect(headTop(b)).toEqual({ x: 100, y: 200 - headAbove(22) });
  });
  it("held / thrown by the Giant's Arm: over the hand's spot and lifted by its height on screen", () => {
    const b = drawnBody(row, { x: 60, y: 190, z: 50, spin: 0 }, null);
    expect(b.air).toBe(true);
    const t = headTop(b);
    expect(t.x).toBe(60);
    expect(t.y).toBeCloseTo(190 - 50 * TAN - headAbove(22));
  });
  it("pulled on a grapple: lifted by the skim height, facing the anchor", () => {
    const b = drawnBody(row, null, { a: 1, z: 6, lean: 1 });
    expect(b.air).toBe(true);
    expect(b.a).toBe(1);
    expect(headTop(b).y).toBeCloseTo(200 - 6 * TAN - headAbove(22));
  });
  it("Bodies reuses one object per id and serves the frame's spot", () => {
    const bs = new Bodies();
    const first = bs.update([row], () => null, () => null)[0];
    const second = bs.update([row], () => ({ x: 1, y: 2, z: 3, spin: 0 }), () => null)[0];
    expect(second).toBe(first);
    expect(bs.get("a")!.x).toBe(1);
  });
});

/** Counts strokes (the wake and bow wave are stroked lines). */
function ctx() {
  const c: any = { strokes: 0 };
  for (const k of ["save", "restore", "beginPath", "moveTo", "lineTo", "ellipse", "arc", "fill", "fillRect"]) c[k] = () => {};
  c.stroke = () => { c.strokes++; };
  c.createRadialGradient = () => ({ addColorStop() {} });
  return c;
}

describe("the ford: a body in the air leaves no wake", () => {
  const wadeAcross = (air: boolean) => {
    const w = new WadeFx(), g = ctx();
    for (let i = 0; i <= 20; i++) w.update([{ id: "a", x: 100 + i * 12, y: 200, r: 22, z: air ? 6 : 0, air }], 1000 + i * 33, 0.033, [0, 1000], () => 0.5);
    w.drawUnder(g, 1000 + 20 * 33, [0, 1000], () => 0);
    return g.strokes;
  };
  it("wading on foot draws a wake", () => { expect(wadeAcross(false)).toBeGreaterThan(0); });
  it("pulled / thrown over the water: nothing (no V of foam bars behind it)", () => { expect(wadeAcross(true)).toBe(0); });
  it("air even at a low skim height (the pull's ease-in)", () => {
    const w = new WadeFx(), g = ctx();
    for (let i = 0; i <= 20; i++) w.update([{ id: "a", x: 100 + i * 12, y: 200, r: 22, z: 0.2, air: true }], 1000 + i * 33, 0.033, [0, 1000], () => 0.5);
    w.drawUnder(g, 1000 + 20 * 33, [0, 1000], () => 0);
    expect(g.strokes).toBe(0);
  });
});
