// The owner's moving sun (2026-12-17): the renderer's sun is the server's sun (fang_sun.py), sample for sample.
import { describe, expect, it } from "vitest";
import samples from "./fangSunSamples.json";
import { EDGE_S, EL_MAX, EL_MIN, MOON_EL_MAX, NIGHT_EL, clockAt, moonAt, sunAt, sunScene } from "./fangSun";

describe("fangSun mirrors fang_sun.py", () => {
  it("agrees with every Python sample at every speed", () => {
    expect([samples.el_min, samples.el_max, samples.night_el]).toEqual([EL_MIN, EL_MAX, NIGHT_EL]);
    expect(samples.samples.length).toBe(75);
    for (const s of samples.samples) {
      const [az, el] = sunAt(s.t, s.speed);
      expect(az, `${s.speed} ${s.t}`).toBeCloseTo(s.az, 4);
      expect(el, `${s.speed} ${s.t}`).toBeCloseTo(s.el, 4);
    }
  });

  it("the moon (SH1/SH6) agrees with fang_sun.moon_at at every sample, and is up at night", () => {
    expect(samples.moon_el_max).toBe(MOON_EL_MAX);
    let up = 0;
    for (const s of samples.samples) {
      const [az, el] = moonAt(s.t, s.speed);
      expect(az, `${s.speed} ${s.t}`).toBeCloseTo(s.moon_az, 4);
      expect(el, `${s.speed} ${s.t}`).toBeCloseTo(s.moon_el, 4);
      if (el > 0) { up++; expect(sunAt(s.t, s.speed)[1]).toBe(NIGHT_EL); }
    }
    expect(up).toBeGreaterThan(5);
  });

  it("the clock (phase, time left, day) agrees with fang.clock_at at every sample", () => {
    expect(samples.edge_s).toBe(EDGE_S);
    for (const c of samples.clock) {
      const [phase, left, day] = clockAt(c.t, c.speed);
      expect([phase, day], `${c.speed} ${c.t}`).toEqual([c.phase, c.day]);
      expect(left).toBeCloseTo(c.left, 4);
    }
  });

  it("rises east, stands south at noon, sets west; the shadow direction turns through the day", () => {
    const dawn = sunScene(...sunAt(1)), noon = sunScene(...sunAt(150)), dusk = sunScene(...sunAt(299));
    expect(dawn[0]).toBeGreaterThan(0.9); // east
    expect(noon[2]).toBeGreaterThan(0.5); // south (+z)
    expect(dusk[0]).toBeLessThan(-0.9); // west
    expect(noon[1]).toBeGreaterThan(dawn[1]);
    expect(sunAt(400)[1]).toBeLessThan(0);
  });
});
