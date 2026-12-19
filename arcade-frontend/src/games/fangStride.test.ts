// Of Fire and Fang (owner 2026-12-19: "all of the carrying animations seem to walk in place"): a moving clip plays at
// the unit's drawn speed / the clip's native speed (fangLogic CLIP_SPEED, strideRate, trackSpeed), so feet stay planted.
import { describe, expect, it } from "vitest";
import { CLIP_SPEED, LOADS, MODELS, STRIDE, blendUnits, strideRate, trackSpeed, type UnitRow } from "./fangLogic";

describe("stride follows the drawn speed", () => {
  it("rate = speed / native within the clamp, for every listed clip", () => {
    for (const [model, clips] of Object.entries(CLIP_SPEED)) for (const [clip, n] of Object.entries(clips)) {
      expect(strideRate(model, clip, n), `${model} ${clip}`).toBeCloseTo(1, 9);
      expect(strideRate(model, clip, n * 1.2)).toBeCloseTo(Math.min(STRIDE.max, 1.2), 9);
      expect(strideRate(model, clip, n * 10)).toBe(STRIDE.max);
      expect(strideRate(model, clip, STRIDE.still + 0.01)).toBe(Math.min(STRIDE.max, Math.max(STRIDE.min, (STRIDE.still + 0.01) / n)));
    }
  });

  it("the girl's F8 loaded walk (native 2.2 m/s) plays at ~0.95 at the server's loaded 2.1 m/s, unclamped; the man's (F11, native 1.97) at ~1.07", () => {
    expect(CLIP_SPEED["fang-worker-girl"].carry_meat).toBeCloseTo(2.2, 9);
    for (const l of LOADS.slice(0, 4)) {
      const n = CLIP_SPEED["fang-worker-girl"][`carry_${l}`];
      expect(n).toBeCloseTo(2.2, 9);
      expect(strideRate("fang-worker-girl", `carry_${l}`, 2.1)).toBeCloseTo(2.1 / 2.2, 9);
      expect(strideRate("fang-worker", `carry_${l}`, 2.1)).toBeCloseTo(2.1 / 1.97, 9);
    }
  });

  it("every worker clip the game walks with has a native speed (walk, run, every carry_*)", () => {
    for (const m of ["fang-worker", "fang-worker-girl"]) {
      expect(MODELS).toContain(m);
      for (const c of ["walk", "run", ...LOADS.map((l) => `carry_${l}`)]) expect(CLIP_SPEED[m][c], `${m} ${c}`).toBeGreaterThan(0);
    }
  });

  it("a standing carrier doesn't stride (rate 0); a clip without a native speed keeps its fixed rate (null)", () => {
    expect(strideRate("fang-worker-girl", "carry_berries", 0)).toBe(0);
    expect(strideRate("fang-worker", "carry_water", STRIDE.still - 0.01)).toBe(0);
    expect(strideRate("fang-worker", "chop", 2)).toBeNull();
    expect(strideRate("red-deer", "walk", 2)).toBeNull();
  });

  it("trackSpeed measures the drawn (snapshot-interpolated) motion: 2.1 m/s across 10 Hz rows at 60 fps, 0 when standing", () => {
    const row = (x: number, state = 10): UnitRow[] => [{ uid: 1, kind: 2, x, y: 0, a: 0, state, hp: 1 }];
    const o = { px: NaN, py: NaN, spd: 0 };
    let a = row(0), b = row(0.21);
    for (let f = 0; f < 120; f++) { // 2 s: rows every 0.1 s, frames every 1/60 s, drawn by blendUnits
      const t = (f % 6) / 6;
      if (f > 0 && f % 6 === 0) { a = b; b = row(b[0].x + 0.21); }
      const u = blendUnits(a, b, t)[0];
      trackSpeed(o, u.x, u.y, 1 / 60);
    }
    expect(o.spd).toBeCloseTo(2.1, 1);
    expect(strideRate("fang-worker-girl", "carry_berries", o.spd)).toBeCloseTo(2.1 / 2.2, 1); // her F8 walk: unclamped
    for (let f = 0; f < 60; f++) trackSpeed(o, o.px, o.py, 1 / 60); // stops: 1 s standing
    expect(o.spd).toBeLessThan(STRIDE.still);
    expect(strideRate("fang-worker-girl", "carry_berries", o.spd)).toBe(0);
  });

  it("a teleport (a fresh row far off) is not a speed; no allocation (the same object comes back updated)", () => {
    const o = { px: 0, py: 0, spd: 1 };
    expect(trackSpeed(o, 100, 0, 1 / 60)).toBe(1);
    expect(o.px).toBe(100);
    const first = { px: NaN, py: NaN, spd: 0 };
    expect(trackSpeed(first, 5, 5, 1 / 60)).toBe(0);
  });
});
