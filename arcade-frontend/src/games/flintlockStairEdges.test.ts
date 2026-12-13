// Step 5 live review (art-director FAIL): climbing a Quarry flight, the Gunner jumped for a frame where it entered the
// ramp tile. The drawn height (FlintScene.ground: stairY on a ramp tile, the server's ground elsewhere) must be
// continuous wherever a Gunner can walk, entering or leaving a ramp tile from any side, in both arenas.
import { describe, expect, it } from "vitest";
import { BODY_R, arenaLayout, stairY, type Layout } from "./flintlockArena";
import { ARENA_FIXTURES } from "./flintlockArena.fixture";

const draw = (L: Layout, x: number, y: number) => stairY(L, x, y) ?? L.heights.ground(x, y);
const lvAt = (L: Layout, x: number, y: number) => L.heights.levelAt(Math.floor(x / L.heights.tile), Math.floor(y / L.heights.tile));
const MAX_SLOPE = 64 / BODY_R + 0.5; // drawn units up per unit walked: the steepest bend is a level over BODY_R

describe.each(["Old Fort", "Quarry"] as const)("%s: drawn height is continuous across every ramp tile edge", (arena) => {
  const L = arenaLayout(ARENA_FIXTURES[arena]), T = L.heights.tile;
  it("paths across each ramp tile, along and across the flight, 1 unit a step: |Δy| ≤ MAX_SLOPE per step", () => {
    expect(L.stairs.length).toBeGreaterThan(0);
    let steps = 0;
    const worst: string[] = [];
    for (const s of L.stairs) {
      const ox = (s.cx + 0.5) * T, oy = (s.cy + 0.5) * T, px = -s.dy, py = s.dx;
      for (let off = -T / 2 + BODY_R; off <= T / 2 - BODY_R + 1e-9; off += 4) {
        for (const [ax, ay, bx, by] of [[s.dx, s.dy, px, py], [px, py, s.dx, s.dy]]) { // along, then across
          for (const dir of [1, -1]) { // both ways: up and down, left and right
            let prev: number | null = null, plv: number | null = null;
            for (let t = -1.5 * T; t <= 1.5 * T; t += 1) {
              const x = ox + dir * t * ax + off * bx, y = oy + dir * t * ay + off * by;
              const lv = lvAt(L, x, y);
              if (lv === null || (plv !== null && Math.abs(lv - plv) > 0.51)) { prev = null; plv = lv; continue; } // can't walk on
              const h = draw(L, x, y);
              if (prev !== null) {
                steps++;
                if (Math.abs(h - prev) > MAX_SLOPE) worst.push(`${s.cx},${s.cy} (${x.toFixed(0)},${y.toFixed(0)}) Δ${(h - prev).toFixed(1)}`);
              }
              prev = h; plv = lv;
            }
          }
        }
      }
    }
    expect(steps).toBeGreaterThan(1000);
    expect(worst.slice(0, 10)).toEqual([]);
  });
  it("on a flight's centre line the drawn height runs foot to top (on the treads), off ramps it is the server's", () => {
    for (const s of L.stairs) {
      const ox = (s.cx + 0.5) * T, oy = (s.cy + 0.5) * T;
      expect(draw(L, ox - s.dx * (T / 2 - 0.01), oy - s.dy * (T / 2 - 0.01))).toBeCloseTo(s.foot * L.heights.lh, 0);
      expect(draw(L, ox + s.dx * (T / 2 - 0.01), oy + s.dy * (T / 2 - 0.01))).toBeCloseTo(s.top * L.heights.lh, 0);
      expect(stairY(L, ox + s.dx * T, oy + s.dy * T)).toBe(L.stairs.some((o) => o.cx === s.cx + s.dx && o.cy === s.cy + s.dy) ? expect.any(Number) : null);
    }
  });
});
