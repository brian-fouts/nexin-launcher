// Of Fire and Fang step 5's village kit (art 5.2-5.3): every caster stays inside the server's shade box + 0.3 m (SH7:
// the shadow you see is the shadow the server computes), 3 build stages, the arrow's arc, the gate's and bell's motion.
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { BOX_SLACK, STAGE_H, arrowAt, arrowGeometry, bellSwing, gateEase, gateStep, kitParts, placeOf } from "./fangBuildings";
import { BOX, KINDS } from "./fangVillage";

const bounds = (kind: any, stone: boolean) => {
  const bb = new THREE.Box3();
  for (const [g] of kitParts(kind, stone)) { g.computeBoundingBox(); bb.union(g.boundingBox!); }
  return bb;
};

describe("buildings fit their server boxes (art 5.3, SH7)", () => {
  for (const kind of ["wall", "gate", "tower", "storehouse"] as const) for (const stone of [false, true]) {
    if (kind === "storehouse" && stone) continue;
    it(`${kind} (${stone ? "stone" : "wood"}): inside the box + 0.3 m and filling it to within 0.3 m of the top`, () => {
      const [w, d, h] = BOX[kind]!, bb = bounds(kind, stone);
      expect(Math.max(-bb.min.x, bb.max.x)).toBeLessThanOrEqual(w / 2 + BOX_SLACK + 1e-6);
      expect(Math.max(-bb.min.z, bb.max.z)).toBeLessThanOrEqual(d / 2 + BOX_SLACK + 1e-6);
      expect(bb.max.y).toBeLessThanOrEqual(h + BOX_SLACK + 1e-6);
      expect(bb.max.y).toBeGreaterThanOrEqual(h - 0.3);
    });
  }
  it("torch, brazier and bell have parts but no box (not casters)", () => {
    for (const k of ["torch", "brazier", "bell"] as const) { expect(kitParts(k, false).length).toBeGreaterThan(0); expect(BOX[k]).toBe(null); }
    expect(KINDS.every((k) => kitParts(k, false).length > 0)).toBe(true);
  });
  it("the watchtower's platform stands well above a wall top (5.8 m vs 2.8-3.1)", () => {
    expect(bounds("tower", false).max.y).toBeGreaterThan(bounds("wall", false).max.y * 2.5);
  });
  it("3 visible stages then done; turned walls run along y", () => {
    expect(STAGE_H).toHaveLength(4);
    expect(STAGE_H[3]).toBe(1);
    expect(STAGE_H.every((v, i) => i === 0 || v > STAGE_H[i - 1])).toBe(true);
    expect(placeOf({ x0: 300, y0: 212, x1: 302, y1: 216 }).yaw).toBeCloseTo(Math.PI / 2, 9);
    expect(placeOf({ x0: 298, y0: 214, x1: 302, y1: 216 })).toEqual({ cx: 300, cy: 215, yaw: 0 });
  });
});

describe("arrows (art 5.2): a ballistic arc, pointing along the flight, then stuck where they land", () => {
  const a = { x0: 0, y0: 0, z0: 1.5, x1: 30, y1: 0, z1: 1.1, fl: 1, t0: 0 };
  it("peaks about a sixth of the range up, lands on the target at fl", () => {
    const mid = arrowAt(a, 0.5).pos;
    expect(mid[2] - (a.z0 + a.z1) / 2).toBeCloseTo(30 / 6, 6);
    const end = arrowAt(a, 1.2);
    expect(end.landed).toBe(true);
    end.pos.forEach((v, i) => expect(v).toBeCloseTo([30, 0, 1.1][i], 9));
    expect(arrowAt(a, 0.1).dir[2]).toBeGreaterThan(0); // rising, nose up
    expect(arrowAt(a, 0.9).dir[2]).toBeLessThan(0); // falling, nose down
    expect(end.dir[2]).toBeLessThan(0); // stuck at its landing angle
  });
  it("one geometry with colours (one draw call for the whole pool), ~0.75 m long", () => {
    const g = arrowGeometry();
    g.computeBoundingBox();
    expect(g.boundingBox!.max.z - g.boundingBox!.min.z).toBeGreaterThan(0.7);
    expect(g.boundingBox!.max.z - g.boundingBox!.min.z).toBeLessThan(0.8);
    expect(g.getAttribute("color")).toBeTruthy();
  });
});

describe("gate and bell motion (art 5.3)", () => {
  it("the gate opens in ~1 s, eased, and shuts again", () => {
    let k = 0, t = 0;
    while (k < 1) { k = gateStep(k, true, 0.05); t += 0.05; }
    expect(t).toBeGreaterThanOrEqual(0.8);
    expect(t).toBeLessThanOrEqual(1.2);
    expect(gateEase(0.5)).toBe(0.5);
    expect(gateEase(0.1)).toBeLessThan(0.1);
    expect(gateStep(1, false, 0.5)).toBe(0.5);
  });
  it("the bell swings at most 25 degrees and settles", () => {
    let max = 0;
    for (let s = 0; s < 3.5; s += 0.01) max = Math.max(max, Math.abs(bellSwing(s)));
    expect(max).toBeLessThanOrEqual((25 * Math.PI) / 180 + 1e-9);
    expect(max).toBeGreaterThan(0.2);
    expect(Math.abs(bellSwing(3.0))).toBeLessThan(0.05);
    expect(bellSwing(10)).toBe(0);
  });
});
