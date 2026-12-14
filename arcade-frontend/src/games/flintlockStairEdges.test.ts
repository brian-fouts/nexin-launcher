// Step 5 live review (art-director FAIL): climbing a Quarry flight, the Gunner jumped for a frame where it entered the
// ramp tile. The drawn height (FlintScene.ground: stairY on a ramp tile, the server's ground elsewhere) must be
// continuous wherever a Gunner can walk, entering or leaving a ramp tile from any side, in both arenas.
import { describe, expect, it } from "vitest";
// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readFileSync } from "node:fs";
import { BODY_R, GROUND_RATE, GROUND_SNAP, arenaLayout, easeGround, stairY, type Layout } from "./flintlockArena";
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

// CTO 2026-12-14 (live): crossing Quarry (8,13) -> (8,12) onto the flight's side popped 14-18 px in one frame (2 of
// ~8 crossings: frame hitches). The Gunner's drawn ground is eased (easeGround) at GROUND_RATE, a bit over a flight
// climbed at run speed: per frame it changes no more than climbing does, hitch or not, and catches up within a few frames.
describe("Quarry side entry (8,13) -> (8,12): the drawn ground changes no faster than climbing the flight", () => {
  const L = arenaLayout(ARENA_FIXTURES.Quarry), T = L.heights.tile;
  const RUN = 200, FRAME = 1 / 60;
  it("is a side: the flight at (8,12) climbs east, (8,13) is level 1 and walkable onto it", () => {
    const s = L.stairs.find((o) => o.cx === 8 && o.cy === 12)!;
    expect([s.dx, s.dy]).toEqual([1, 0]);
    expect(L.heights.levelAt(8, 13)).toBe(1);
  });
  it("walking on and off at every x of the tile, at 60 fps with hitches: ≤ GROUND_RATE per s, never more than climbing", () => {
    let worstPerFrame = 0, worstLag = 0;
    for (let x = 8 * T + 2; x <= 9 * T - 2; x += 2) {
      for (const dir of [-1, 1]) { // north onto the flight, south off it
        let y = dir < 0 ? 13.7 * T : 12.3 * T, g: number | null = null, f = 0, behind = 0;
        while (dir < 0 ? y > 12.3 * T : y < 13.7 * T) {
          const dt = f++ % 7 === 3 ? 0.076 : FRAME; // a hitch every 7th frame, like the live capture
          y += dir * RUN * dt;
          const next = easeGround(g, draw(L, x, y), dt, false, true);
          if (g !== null) {
            expect(Math.abs(next - g)).toBeLessThanOrEqual(GROUND_RATE * dt + 1e-9);
            if (dt === FRAME) worstPerFrame = Math.max(worstPerFrame, Math.abs(next - g));
          }
          const lag = Math.abs(next - draw(L, x, y));
          if (lag > 1e-9) behind += dt; else behind = 0;
          expect(behind).toBeLessThanOrEqual(0.3); // a corner's step (~57 u) is caught up within 0.3 s
          if (x >= 8 * T + BODY_R && x <= 9 * T - BODY_R) worstLag = Math.max(worstLag, lag); // a body's width in
          g = next;
        }
        expect(g).toBeCloseTo(draw(L, x, y), 6); // caught up by the end
      }
    }
    expect(worstPerFrame).toBeLessThanOrEqual((RUN * FRAME * L.heights.lh) / T * 1.2 + 1e-9); // ≤ a climbing frame (+20%)
    expect(worstLag).toBeLessThan(L.heights.lh / 4); // a body in from the corners: within a quarter level of the treads
  });
  it("snaps on a respawn or a knock off a cliff (off the stairs), follows a jump at once", () => {
    expect(easeGround(null, 64, FRAME, false, true)).toBe(64);
    expect(easeGround(0, 64, FRAME, false, false)).toBe(64); // a level in a frame off the stairs: a drop
    expect(easeGround(0, 57, FRAME, false, true)).toBeCloseTo(GROUND_RATE * FRAME, 9); // a flight's corner: eased
    expect(easeGround(0, 20, FRAME, false, false)).toBeCloseTo(GROUND_RATE * FRAME, 9);
    expect(easeGround(0, 20, FRAME, true, true)).toBe(20); // in the air the feet are ground + jz from the server's z
    expect(GROUND_SNAP).toBeLessThan(64);
  });
  it("the scene draws the Gunner and its plate on the eased ground", () => {
    const scene = readFileSync(new URL("./flintlockScene.ts", import.meta.url), "utf8");
    expect(scene).toMatch(/a\.gz = easeGround\(a\.gz, this\.ground\(p\.x, p\.y\), dt, p\.jz > 0, st \|\| a\.st\)\);/);
    expect(readFileSync(new URL("./flintlock.ts", import.meta.url), "utf8")).toMatch(/scene\.drawnGround\(p\.id\)/);
  });
});
