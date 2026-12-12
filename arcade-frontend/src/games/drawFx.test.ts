import { describe, expect, it } from "vitest";
import { drawFx, type Fx } from "./types";

/** Minimal 2D context that throws like the browser on a negative arc radius. */
function fakeCtx() {
  const radii: number[] = [];
  const alphas: number[] = [];
  const ctx = {
    radii, alphas,
    set globalAlpha(v: number) { alphas.push(v); },
    save() {}, restore() {}, beginPath() {}, stroke() {}, fill() {}, moveTo() {}, lineTo() {},
    strokeText() {}, fillText() {},
    arc(_x: number, _y: number, r: number) {
      if (r < 0) throw new DOMException(`arc radius (${r}) is negative`, "IndexSizeError");
      radii.push(r);
    },
  };
  return ctx;
}

describe("drawFx with t0 later than the frame timestamp", () => {
  it("ring and burst never draw a negative radius or alpha above 1", () => {
    const ctx = fakeCtx();
    const now = 1000;
    const list: Fx[] = [
      { kind: "ring", x: 0, y: 0, t0: now + 500, life: 400, color: "#fff", r: 20 },
      { kind: "burst", x: 0, y: 0, t0: now + 5000, life: 400, color: "#fff" },
      { kind: "text", x: 0, y: 0, t0: now + 500, life: 400, color: "#fff", text: "hi" },
    ];
    expect(() => drawFx(ctx as unknown as CanvasRenderingContext2D, list, now, 1)).not.toThrow();
    expect(ctx.radii.length).toBe(9);
    for (const r of ctx.radii) expect(r).toBeGreaterThanOrEqual(0);
    for (const a of ctx.alphas) expect(a).toBeLessThanOrEqual(1);
    expect(list.length).toBe(3); // not expired yet
  });

  it("still expires effects once their life is over", () => {
    const ctx = fakeCtx();
    const list: Fx[] = [{ kind: "ring", x: 0, y: 0, t0: 0, life: 400, color: "#fff" }];
    drawFx(ctx as unknown as CanvasRenderingContext2D, list, 400, 1);
    expect(list.length).toBe(0);
  });
});
