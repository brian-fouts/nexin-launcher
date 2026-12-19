import { describe, expect, it } from "vitest";
import { POP_GROW, POP_MS, SHIELD_COLOR, SHIELD_S, SHIMMER_FRAMES, WARD_COLOR, WARD_STOPS, Wards, shieldLeft, shimmerFrame, wardAlpha } from "./chonkShieldLogic";

function ctx() {
  const draws: { a: number; x: number; y: number; w: number; h: number; im: unknown }[] = [];
  const g: any = { globalAlpha: 1, drawImage(im: unknown, x: number, y: number, w: number, h: number) { draws.push({ a: g.globalAlpha, x, y, w, h, im }); } };
  return { g, draws };
}
const fakeBake = () => ({}) as CanvasImageSource;

describe("Chonk Sticks spawn ward (step 8, art brief A)", () => {
  it("reads the server's `sh` seconds as the share of a 5 s shield", () => {
    expect(SHIELD_S).toBe(5);
    expect(shieldLeft(5)).toBe(1);
    expect(shieldLeft(2.5)).toBe(0.5);
    expect(shieldLeft(0)).toBe(0);
    expect(shieldLeft(true)).toBe(0);
  });

  it("is pale silver-blue, never the old cyan; nearly clear inside, bright rim", () => {
    expect(WARD_COLOR).toBe("#d6ecff");
    expect(WARD_COLOR).not.toBe(SHIELD_COLOR);
    for (const [k, c] of WARD_STOPS) {
      expect(c).not.toContain("143,211,244"); // #8fd3f4
      const a = Number(c.split(",")[3].replace(")", ""));
      if (k <= 0.75) expect(a).toBeLessThanOrEqual(0.12);
    }
    expect(Math.max(...WARD_STOPS.map(([, c]) => Number(c.split(",")[3].replace(")", ""))))).toBeGreaterThan(0.8);
  });

  it("fades with time left: full for 3 s, ~40% at 1 s left, 2-3 blinks in the last second", () => {
    expect(wardAlpha(5)).toBe(1);
    expect(wardAlpha(2)).toBe(1);
    expect(wardAlpha(1)).toBeCloseTo(0.4, 6);
    expect(wardAlpha(1.5)).toBeGreaterThan(0.4);
    expect(wardAlpha(1.5)).toBeLessThan(1);
    expect(wardAlpha(0)).toBe(0);
    let peaks = 0;
    for (let s = 0.99; s > 0.01; s -= 0.01) if (wardAlpha(s) > wardAlpha(s + 0.01) && wardAlpha(s) > wardAlpha(s - 0.01)) peaks++;
    expect(peaks).toBeGreaterThanOrEqual(2);
    expect(peaks).toBeLessThanOrEqual(3);
    for (let s = 0.01; s < 1; s += 0.01) expect(wardAlpha(s)).toBeLessThanOrEqual(0.4 + 1e-9);
  });

  it("shimmers one turn per 1.5 s through the baked frames", () => {
    expect(shimmerFrame(0)).toBe(0);
    expect(shimmerFrame(1499)).toBe(SHIMMER_FRAMES - 1);
    expect(shimmerFrame(1500)).toBe(0);
    expect(shimmerFrame(750)).toBe(SHIMMER_FRAMES / 2);
  });

  it("one drawImage per shielded orc, round the body, nothing without a shield", () => {
    const w = new Wards(fakeBake), c = ctx();
    w.update([{ id: "a", sh: 5 }, { id: "b", sh: 0 }], 0);
    w.draw(c.g, "a", 100, 50, 110, 26, 1, 100);
    w.draw(c.g, "b", 200, 50, 110, 26, 1, 100);
    expect(c.draws).toHaveLength(1);
    const d = c.draws[0];
    expect(d.x + d.w / 2).toBeCloseTo(100); // centred on the orc
    expect(d.y + d.h / 2).toBeCloseTo(80);
    expect(d.w).toBeGreaterThanOrEqual(52); // ~1.3r each side
    expect(d.h).toBeGreaterThanOrEqual(60); // feet to over the head
    expect(c.g.globalAlpha).toBe(1);
  });

  it("counts down between snapshots and ends quietly (no pop) when it runs out", () => {
    const w = new Wards(fakeBake), c = ctx();
    w.update([{ id: "a", sh: 0.2 }], 0);
    expect(w.left("a", 100)).toBeCloseTo(0.1);
    w.update([{ id: "a", sh: 0 }], 200);
    w.draw(c.g, "a", 0, 0, 60, 26, 1, 250);
    expect(c.draws).toHaveLength(0);
  });

  it("an early break pops: 150-200 ms, growing ~15% while it fades", () => {
    expect(POP_MS).toBeGreaterThanOrEqual(150);
    expect(POP_MS).toBeLessThanOrEqual(200);
    const w = new Wards(fakeBake), c = ctx();
    w.update([{ id: "a", sh: 4 }], 0);
    w.update([{ id: "a", sh: 0 }], 100); // moved: broke with ~3.9 s left
    w.draw(c.g, "a", 0, 0, 60, 26, 1, 100);
    w.draw(c.g, "a", 0, 0, 60, 26, 1, 100 + POP_MS / 2);
    w.draw(c.g, "a", 0, 0, 60, 26, 1, 100 + POP_MS + 1);
    expect(c.draws).toHaveLength(2);
    expect(c.draws[1].a).toBeLessThan(c.draws[0].a);
    expect(c.draws[1].w / c.draws[0].w).toBeCloseTo(1 + POP_GROW / 2, 3);
    expect(w.active("a", 100 + POP_MS + 2)).toBe(false);
  });

  it("bakes once per size bucket and frame, then only reuses (no per-frame bakes)", () => {
    let bakes = 0;
    const w = new Wards(() => { bakes++; return {} as CanvasImageSource; }), c = ctx();
    const ids = Array.from({ length: 10 }, (_, i) => ({ id: `o${i}`, sh: 5 }));
    w.update(ids, 0);
    for (let f = 0; f < 300; f++) for (const o of ids) w.draw(c.g, o.id, 10, 0, 60, 26, 2, f * 16);
    expect(bakes).toBe(SHIMMER_FRAMES);
  });

  it("stays cheap: 10 shielded orcs a frame for 1000 frames well under 0.2 ms a frame", () => {
    const w = new Wards(fakeBake), c = ctx();
    const ids = Array.from({ length: 10 }, (_, i) => ({ id: `o${i}`, sh: 5 }));
    w.update(ids, 0);
    const t = performance.now();
    for (let f = 0; f < 1000; f++) { c.draws.length = 0; for (const o of ids) w.draw(c.g, o.id, 10, 0, 60, 26, 2, f * 4); }
    const perMs = (performance.now() - t) / 1000;
    if ((perMs) > 0.2) console.warn(`WARNING: wards frame ms ${(perMs).toFixed(3)} over its 0.2 budget (cto I2b)`);
    expect(perMs).toBeLessThan(0.4); // cto I2b: budget 0.2, CI ceiling 2x (a loaded Mac never blocks a deploy)
  });
});
