import { describe, expect, it } from "vitest";
import { ARROW_MAX_MS, ARROW_MIN_MS, ARROW_WEAPONS, arrowLife, arrowPose, drawArrows, newArrow } from "./arrowFx";

describe("archers shoot arrows, not lasers", () => {
  it("pierce shots are arrows; magic, siege and fire are not", () => {
    expect(ARROW_WEAPONS.has("pierce")).toBe(true);
    for (const a of ["magic", "siege", "fire", "normal"]) expect(ARROW_WEAPONS.has(a)).toBe(false);
  });

  it("an arrow takes time to fly, longer for longer shots, within bounds", () => {
    expect(arrowLife(0, 0, 5, 0)).toBe(ARROW_MIN_MS);
    expect(arrowLife(0, 0, 10000, 0)).toBe(ARROW_MAX_MS);
    expect(arrowLife(0, 0, 300, 0)).toBeGreaterThan(arrowLife(0, 0, 200, 0));
  });

  it("starts at the bow, ends at the target, and is gone after it lands", () => {
    const a = newArrow(0, 0, 300, 0, 1000);
    const start = arrowPose(a, 1000)!;
    expect(start.x).toBeCloseTo(0);
    expect(start.y).toBeCloseTo(0);
    const end = arrowPose(a, 1000 + a.life - 0.001)!;
    expect(end.x).toBeCloseTo(300, 0);
    expect(end.y).toBeCloseTo(0, 0);
    expect(arrowPose(a, 1000 + a.life + 1)).toBeNull();
  });

  it("flies on an arc: rises, points up on the way out, level at the top, down on the way in", () => {
    const a = newArrow(0, 0, 300, 0, 0);
    const out = arrowPose(a, a.life * 0.2)!, top = arrowPose(a, a.life * 0.5)!, inn = arrowPose(a, a.life * 0.8)!;
    expect(top.y).toBeLessThan(-10); // above the straight line (canvas y is down)
    expect(out.angle).toBeLessThan(0); // nose up
    expect(top.angle).toBeCloseTo(0);
    expect(inn.angle).toBeGreaterThan(0); // nose down
  });

  it("points at the target for a shot to the left", () => {
    const a = newArrow(300, 0, 0, 0, 0);
    expect(Math.abs(arrowPose(a, a.life * 0.5)!.angle)).toBeCloseTo(Math.PI);
  });

  it("draws an arrow shape (no straight beam) and drops landed arrows", () => {
    const calls: string[] = [];
    const g2 = new Proxy({}, {
      get: (_t, k: string) => (k in ({} as object) ? undefined : (...args: unknown[]) => { calls.push(k); return args; }),
      set: () => true,
    }) as unknown as CanvasRenderingContext2D;
    const list = [newArrow(0, 0, 300, 0, 0), newArrow(0, 0, 10, 0, -10000)];
    drawArrows(g2, list, 50);
    expect(list).toHaveLength(1); // the old one landed
    expect(calls).toContain("rotate");
    expect(calls.filter((c) => c === "fill").length).toBeGreaterThanOrEqual(2); // head + fletching
  });
});
