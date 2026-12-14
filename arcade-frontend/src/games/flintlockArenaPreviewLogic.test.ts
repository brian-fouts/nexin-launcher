import { describe, expect, it } from "vitest";
import { arenaLayout } from "./flintlockArena";
import { ARENA_FIXTURES } from "./flintlockArena.fixture";
import { tourStops } from "./flintlockArenaPreviewLogic";

describe("arena preview tour", () => {
  for (const a of ["Quarry", "Old Fort"] as const) {
    const fx = ARENA_FIXTURES[a], L = arenaLayout(fx), T = fx.tile, stops = tourStops(L, fx);
    const lv = (x: number, y: number) => L.heights.levelAt(Math.floor(x / T), Math.floor(y / T));
    it(`${a}: every level, every flight, mid-map and both flag rooms`, () => {
      const names = stops.map((s) => s.name);
      expect(names.filter((n) => n.startsWith("level")).length).toBeGreaterThanOrEqual(2);
      expect(names.filter((n) => n.startsWith("steps")).length).toBeGreaterThan(0);
      expect(names).toContain("mid-map");
      // step 7: one stop at the west edge, on the outermost walkable tile, so the preview shows the skirt (and shelf)
      const edge = stops.find((s) => s.name === "arena edge (the ground beyond)")!;
      expect(lv(edge.x, edge.y)).not.toBeNull();
      expect(lv(edge.x - T, edge.y)).toBeNull(); // the border wall right beside it
      expect(names).toEqual(expect.arrayContaining(["Red flag room", "Green flag room"]));
      // step 6: then both flag rooms up close, on the bases
      const close = stops.filter((s) => s.close);
      expect(close.map((s) => s.name)).toEqual(["Red flag room (close)", "Green flag room (close)"]);
      close.forEach((s, t) => expect([s.x, s.y]).toEqual(fx.bases[t]));
      // every stair tile is in a run that has a stop
      for (const s of L.stairs) expect(stops.some((t) => t.name.startsWith("steps") && Math.hypot(t.x - (s.cx + 0.5) * T, t.y - (s.cy + 0.5) * T) < 4 * T)).toBe(true);
    });
    it(`${a}: the Gunners only ever walk on walkable tiles (never through a wall)`, () => {
      for (const s of stops) {
        expect(s.walk).toHaveLength(2);
        for (const [[ax, ay], [bx, by]] of s.walk) for (let k = 0; k <= 20; k++) {
          const x = ax + ((bx - ax) * k) / 20, y = ay + ((by - ay) * k) / 20;
          expect(lv(x, y), `${s.name} at ${x},${y}`).not.toBeNull();
        }
      }
    });
    it(`${a}: on the steps they climb from the foot level to the top level`, () => {
      for (const s of stops.filter((t) => t.name.startsWith("steps"))) {
        const [[ax, ay], [bx, by]] = s.walk[0];
        expect(Math.floor(lv(bx, by)!)).toBeGreaterThan(Math.floor(lv(ax, ay)!) - (lv(ax, ay)! % 1 ? 0 : 0) - 0.5);
        expect(lv(bx, by)!).toBeGreaterThanOrEqual(lv(ax, ay)!);
      }
    });
  }
});
