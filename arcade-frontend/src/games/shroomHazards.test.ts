import { describe, expect, it } from "vitest";
import { MarkPool, KIND } from "./groundMarksLogic";
import { drawFires, drawMarks, drawTells } from "./groundMarksArt";
import { shroomHazard2D, type HazardCtx, type Shot } from "./shroomHazards";

/** A 2D context that records every call by name (and setLineDash's argument). */
function recorder() {
  const calls: string[] = [];
  const dashes: number[][] = [];
  const g = new Proxy({} as any, {
    get(_t, k: string) {
      if (k === "calls") return calls;
      if (k === "setLineDash") return (d: number[]) => { calls.push(k); dashes.push(d); };
      return (..._a: unknown[]) => { calls.push(k); };
    },
    set() { return true; },
  });
  return { g: g as CanvasRenderingContext2D, calls, dashes };
}

const ctx = (over: Partial<HazardCtx> = {}): HazardCtx => ({ now: 0, T: 32, key: "0:0", marks: new MarkPool(), rng: Math.random, atlas: {} as any,
  shots: new Map<string, Shot>(), has: () => true, ok: () => true, emoji: {}, ...over });

const archer = (fz: number, bl: boolean) => ({ k: "boom", p: [[48, 48]], c: [48, 48], r: 22.4, h: [48, 48], fz, bl, by: "archer", s: [48, -40] });
const dragon = (fz: number, bl: boolean) => ({ ...archer(fz, bl), r: 44.8, by: "fire-dragon" });

describe("Shroom World hazards draw no flat circles (owner: the target circle 'feels like a debug feature')", () => {
  it("archers and dragons (the old puffball 'boom' hazard): no arc, ellipse or dashed line, over a whole fuse and blast", () => {
    for (const make of [archer, dragon]) {
      const { g, calls, dashes } = recorder();
      const c = ctx();
      for (let t = 0; t <= 4000; t += 16) {
        const k = (t % 2000) / 2000, e = make(Math.min(1, k / 0.8), k > 0.82);
        c.now = t; c.key = "1:3";
        shroomHazard2D(g, e, c);
        drawTells(g, c.atlas, [e], t);
        drawMarks(g, c.atlas, c.marks, t, [0, 0, 2000, 2000], false);
        drawFires(g, c.atlas, c.marks, [e], t);
      }
      expect(calls).not.toContain("arc");
      expect(calls).not.toContain("ellipse");
      expect(dashes.every((d) => d.length === 0)).toBe(true);
      expect(calls).toContain("drawImage"); // the tells and marks are sprites
      expect(c.marks.count()).toBeGreaterThan(0); // and the ground kept the damage
    }
  });

  it("mutants and the necromancer: no red ellipse under them once they're models", () => {
    for (const k of ["patrol", "pack", "chase"]) {
      const { g, calls } = recorder();
      shroomHazard2D(g, { k, p: [[10, 10], [40, 10]], c: [0, 0] }, ctx());
      expect(calls).toEqual([]);
    }
  });

  it("troll flails keep their real chains (lines) and spiked balls", () => {
    const { g, calls } = recorder();
    shroomHazard2D(g, { k: "spin", p: [[10, 10]], c: [0, 0] }, ctx());
    expect(calls).toContain("lineTo");
    expect(calls).not.toContain("ellipse");
    expect(calls).not.toContain("setLineDash");
  });

  it("a blast leaves its mark once per blast, not once per frame", () => {
    const { g } = recorder();
    const c = ctx();
    for (let t = 0; t < 300; t += 16) { c.now = t; shroomHazard2D(g, dragon(1, true), c); }
    expect(c.marks.marks.filter((m) => m.live && m.kind === KIND.crater).length).toBe(1);
  });
});
