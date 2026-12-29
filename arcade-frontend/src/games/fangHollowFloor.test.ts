// Live round 1 (2026-12-18, art SH7 rule): the Hollow's dark cave floor covers only ground the server has in shade at
// all 72 buckets; the rest of the floor out to the lip is the ordinary rock colour, so it reads sunlit wherever the
// server has sun (a dark floor in sun read as shade and a vampire burned).
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { HOLLOW_DARK_FLOOR, HOLLOW_FLOOR_MIN_LUMA, HOLLOW_FLOOR_TINT, HOLLOW_LIP_LUMPS, HOLLOW_LIT_FLOOR, HOLLOW_ROCKS, NEST_SLEEP } from "../art/fangLand";
import map from "./fangMap.json";
import { nestPlaces } from "./fangNests";
import { ClientShade, doorRects, type ShadeMap } from "./fangShade";
import { BUCKETS, sunOf } from "./fangSun";

const inside = (poly: [number, number][], x: number, z: number) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
};

/** 72 suns over the whole floor: 3 s alone on the Mac, more under load, so not vitest's 5 s (CI's Pis: NEXIN_PERF_SCALE). */
const SLOW_MS = 30_000 * Number((globalThis as any).process?.env?.NEXIN_PERF_SCALE || 1);

describe("Hollow cave floor vs the server's shade (live rounds 1-2)", () => {
  it("the dark floor covers only ground in server shade at all 72 buckets, at both caves", () => {
    const shade = new ClientShade(map as unknown as ShadeMap);
    const suns = Array.from({ length: BUCKETS }, (_, b) => sunOf((b + 0.5) / BUCKETS));
    const caves = nestPlaces().filter((p) => p.model === "hollow");
    expect(caves.length).toBe(2);
    let n = 0;
    for (const p of caves) for (let lx = -3.6; lx <= 3.6; lx += 0.25) for (let lz = -7.6; lz <= 1; lz += 0.25) {
      if (!inside(HOLLOW_DARK_FLOOR, lx, lz)) continue;
      const x = p.x + (p.mirror ? -lx : lx), y = p.y - (lz - NEST_SLEEP.hollow); // mouth due south: local +z = map -y
      n++;
      for (const [b, sun] of suns.entries()) expect(shade.depth(x, y, sun, 1), `${p.x},${p.y} local ${lx},${lz} lit at bucket ${b}`).toBeGreaterThan(0);
    }
    expect(n).toBeGreaterThan(300);
  }, SLOW_MS);
  it("live round 2: the dark floor covers the roofed doorway (fangShade.doorRects, shade at every sun)", () => {
    const doors = doorRects(map as unknown as ShadeMap);
    const caves = nestPlaces().filter((p) => p.model === "hollow");
    expect(doors.length).toBe(caves.length);
    for (const [x0, y0, x1, y1] of doors) {
      const p = caves.find((c) => Math.abs((x0 + x1) / 2 - c.x) < 0.01)!;
      let inn = 0, all = 0;
      for (let x = x0 + 0.15; x <= x1 - 0.15; x += 0.2) for (let y = y0 + 0.15; y <= y1 - 0.15; y += 0.2) {
        const lx = (p.mirror ? -1 : 1) * (x - p.x), lz = -(y - p.y) + NEST_SLEEP.hollow;
        all++; if (inside(HOLLOW_DARK_FLOOR, lx, lz)) inn++;
      }
      expect(inn / all).toBeGreaterThan(0.9); // all but the rounded corners and soft sides (there the plate is rock-coloured: safe)
    }
  });
  it("the floor out to the lip is the ordinary rock colour (never drawn darker than lit ground) and reaches the dark floor", () => {
    const c = new THREE.Color(HOLLOW_FLOOR_TINT);
    expect(0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b).toBeGreaterThanOrEqual(HOLLOW_FLOOR_MIN_LUMA);
    const litBack = Math.min(...HOLLOW_LIT_FLOOR.map(([, z]) => z)), darkFront = Math.max(...HOLLOW_DARK_FLOOR.map(([, z]) => z));
    expect(litBack).toBeLessThan(darkFront); // no gap of meadow between them
  });
  it("step 11 task 6: the lip lumps hang at the doorway's front, keep 2 m headroom and are not casters", () => {
    expect(HOLLOW_LIP_LUMPS.length).toBeGreaterThanOrEqual(1);
    expect(HOLLOW_LIP_LUMPS.length).toBeLessThanOrEqual(2);
    for (const [x, y, z, , ry] of HOLLOW_LIP_LUMPS) {
      expect(y - ry).toBeGreaterThanOrEqual(2.0); // walkers pass under
      expect(Math.abs(x)).toBeLessThanOrEqual(2.3); // on the doorway's lip, not beside it
      expect(z).toBeGreaterThan(0); // at the front edge
    }
    expect(HOLLOW_ROCKS.length).toBe(6); // the server's casters (HOLLOW_CASTERS) are fits of these six only
  });
  it("the dark floor's sides are smooth: no outline step longer than 0.15 m along them", () => {
    const sides = HOLLOW_DARK_FLOOR.filter(([x, z]) => Math.abs(x) > 1.7 && Math.abs(x) < 2.1 && z < -0.6 && z > -3.4);
    for (let i = 1; i < sides.length; i++) if (Math.sign(sides[i][0]) === Math.sign(sides[i - 1][0])) expect(Math.hypot(sides[i][0] - sides[i - 1][0], sides[i][1] - sides[i - 1][1])).toBeLessThanOrEqual(0.15);
  });
});
