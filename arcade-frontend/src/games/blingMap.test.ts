// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readFileSync } from "node:fs";
import fixture from "./blingRoads.fixture.json";
import { describe, expect, it } from "vitest";
import {
  ASPECT_MAX, clampZoom, GROUND_BYTES_MAX, groundBytes, LODS, MAX_TILES, MAX_ZOOM, MINIMAP_PX, OVERVIEW_MAX, overviewPx,
  fellText, PAD_PX, pickLod, TILE_PX, roadCentre, roadHalfWidth, roadPolys, polyArea, noise2, ROAD_HW, ROAD_STEP, ROAD_STRAIGHT, ROAD_TILE_VERTS, roadStride, traceRoads, TileCache, tileRect, tilesIn, tileWorld, viewBox, viewScale, clampCam,
} from "./blingMap";

// The step 4 layouts as bling_layouts.py builds them (pytest test_bling_map.py checks the server side of the same rule):
// min_zoom, SIZE and the Garage centres (map units)
const LAYOUTS: Record<string, { zoom: number; size: number; c: [number, number][] }> = {
  pair: { zoom: 0.8, size: 3750, c: [[775, 775], [2975, 2975]] },
  triangle: { zoom: 0.9, size: 5050, c: [[2525, 1009], [4275, 4041], [775, 4041]] },
  diamond: { zoom: 0.8, size: 5550, c: [[2775, 775], [4775, 2775], [2775, 4775], [775, 2775]] },
  hexagon: { zoom: 1.0, size: 7950, c: [[2375, 1204], [5575, 1204], [7175, 3975], [5575, 6746], [2375, 6746], [775, 3975]] },
  ring8: { zoom: 1.0, size: 7950, c: [[775, 775], [3975, 775], [7175, 775], [7175, 3975], [7175, 7175], [3975, 7175], [775, 7175], [775, 3975]] },
};
const FOOT_X = 450, FOOT_Y = 500; // a Garage as drawn, with its name and HP bar
// the real play canvas (the screen minus the top bars and the command bar, ~285 px; verifier, step 5 fix round 1):
// 1280x720 -> 1280x435, 1920x1080 -> 1920x795, 2560x1080 -> 2560x795; plus full screens, ultrawide and portrait
const CANVASES: [number, number][] = [[1280, 435], [1920, 795], [2560, 795], [3440, 795]];
const SCREENS: [number, number][] = [...CANVASES, [1280, 720], [1920, 1080], [2560, 1080], [720, 1280], [1024, 1024]];

describe("Bling camera limits (tech B8)", () => {
  it("clamps zoom between the server's min_zoom and MAX_ZOOM", () => {
    expect(clampZoom(0.45, 0.8)).toBe(0.8);
    expect(clampZoom(5, 1)).toBe(MAX_ZOOM);
    expect(clampZoom(1.2, 0.9)).toBe(1.2);
  });
  it("shows 1100 / zoom units on the short side, never more than view_short / 2.37 x view_short (pillarbox)", () => {
    expect(viewScale(1280, 720, 1, 1100)).toBeCloseTo(720 / 1100);
    for (const [w, h] of SCREENS) {
      const b = viewBox(w, h, 0.8, 1375);
      expect(b.h / b.s).toBeLessThanOrEqual(1375 + 1e-6);
      expect(b.w / b.s).toBeLessThanOrEqual(ASPECT_MAX * 1375 + 1e-6);
      expect(b.w).toBeLessThanOrEqual(w); expect(b.h).toBeLessThanOrEqual(h); // inside the canvas, never resizing it
      expect(b.x).toBeCloseTo((w - b.w) / 2);
    }
    const b = viewBox(1280, 435, 1, 1100); // the real 1280x720 canvas: pillarboxed, full height
    expect(b.h).toBe(435);
    expect(b.w).toBeCloseTo(435 * ASPECT_MAX);
  });
  it("on the real play canvas at min zoom: no view holds two Garages, your whole yard fits", () => {
    for (const [name, L] of Object.entries(LAYOUTS)) {
      const vs = 1100 / L.zoom;
      for (const [w, h] of SCREENS) {
        const b = viewBox(w, h, clampZoom(0.1, L.zoom), vs), vw = b.w / b.s, vh = b.h / b.s;
        for (let i = 0; i < L.c.length; i++) for (let j = i + 1; j < L.c.length; j++) {
          const dx = Math.abs(L.c[i][0] - L.c[j][0]), dy = Math.abs(L.c[i][1] - L.c[j][1]);
          expect(dx >= vw + FOOT_X || dy >= vh + FOOT_Y, `${name} ${w}x${h} seats ${i},${j}`).toBe(true);
        }
        expect(Math.min(vw, vh), `${name} ${w}x${h} yard`).toBeGreaterThanOrEqual(950 + 100 - 1e-6);
        // the camera clamp still lets the view centre on every Garage's yard (EDGE 300 to the map edge)
        for (const [cx, cy] of L.c) {
          const x = clampCam(cx, vw, L.size), y = clampCam(cy, vh, L.size);
          expect(Math.abs(x - cx) + 475 <= vw / 2 + 1e-6 && Math.abs(y - cy) + 475 <= vh / 2 + 1e-6, `${name} ${w}x${h} home`).toBe(true);
        }
      }
    }
  });
  it("the camera never pans off the map", () => {
    expect(clampCam(-500, 2000, 7950)).toBe(1000);
    expect(clampCam(9000, 2000, 7950)).toBe(6950);
    expect(clampCam(3000, 2000, 7950)).toBe(3000);
    expect(clampCam(10, 9000, 7950)).toBe(3975);
  });
});

describe("Bling ground tiles (tech B11)", () => {
  it("no canvas over 2048 px, minimap <= 256 px, all ground canvases <= 64 MB at the largest map", () => {
    expect(TILE_PX).toBeLessThanOrEqual(2048);
    expect(OVERVIEW_MAX).toBeLessThanOrEqual(2048);
    expect(MINIMAP_PX).toBeLessThanOrEqual(256);
    expect(overviewPx(8000)).toBeLessThanOrEqual(OVERVIEW_MAX);
    expect(groundBytes(8000)).toBeLessThanOrEqual(GROUND_BYTES_MAX);
  });
  it("bakes at >= 0.5 px/unit, sharp at max zoom when the budget allows, never more tiles than the cache holds", () => {
    expect(Math.min(...LODS)).toBeGreaterThanOrEqual(0.5);
    for (const [w, h] of SCREENS) for (const vs of [1100, 1222, 1375]) for (let z = 0.8; z <= MAX_ZOOM; z += 0.05) {
      const s = viewScale(w, h, z, vs);
      for (const [cx, cy] of [[500, 500], [3975, 3975], [7400, 7400], [1234, 5678]]) {
        const view: [number, number, number, number] = [cx - w / s / 2, cy - h / s / 2, cx + w / s / 2, cy + h / s / 2];
        const lod = pickLod(view, s, 7950);
        expect(tilesIn(view, lod, 7950).length).toBeLessThanOrEqual(MAX_TILES);
      }
    }
    const s = viewScale(1920, 1080, MAX_ZOOM, 1100); // 1.77 px/unit: baked at 2
    expect(pickLod([0, 0, 1920 / s, 1080 / s], s, 7950)).toBeGreaterThanOrEqual(s);
  });
  it("tiles overlap their neighbours by the padding and cover the map", () => {
    for (const lod of LODS) {
      const [x0, , side] = tileRect(lod, 0, 0), [x1] = tileRect(lod, 1, 0);
      expect(x0 + side - x1).toBeCloseTo((2 * PAD_PX) / lod); // overlap: same world content, no seam
      const all = tilesIn([0, 0, 7950, 7950], lod, 7950);
      const last = all[all.length - 1];
      expect((last[0] + 1) * tileWorld(lod)).toBeGreaterThanOrEqual(7950);
    }
  });
  it("bakes at most one tile a frame and keeps at most MAX_TILES", () => {
    let made = 0;
    const cache = new TileCache<{ id: number }>(() => ({ id: made++ }), () => {});
    const want = tilesIn([0, 0, 7950, 7950], 1, 7950);
    let frames = 0;
    for (let f = 0; f < 200; f++) {
      cache.frame();
      const before = cache.bakes;
      for (const [x, y] of want) cache.get(1, x, y);
      expect(cache.bakes - before).toBeLessThanOrEqual(1);
      frames++;
    }
    expect(cache.size).toBeLessThanOrEqual(MAX_TILES);
    expect(made).toBeLessThanOrEqual(MAX_TILES); // canvases are reused, not leaked
    expect(frames).toBe(200);
  });
});

describe("Bling worn paths (art-director step 5 fix 2)", () => {
  const maps = fixture as Record<string, { size: number; roads: number[][]; plots: number[][] }>;
  const reverse = (r: number[]) => { const o: number[] = []; for (let k = r.length - 2; k >= 0; k -= 2) o.push(r[k], r[k + 1]); return o; };
  it("leave every gate at its centre and run straight out, perpendicular to the wall, for ROAD_STRAIGHT", () => {
    for (const { roads, plots } of Object.values(maps))
      for (const r of roads)
        for (const end of [r, reverse(r)]) {
          const [gx, gy] = end, onEdge = plots.some(([x, y, w, h]) =>
            (Math.abs(gx - x - w / 2) < 1 && (Math.abs(gy - y) < 1 || Math.abs(gy - y - h) < 1)) ||
            (Math.abs(gy - y - h / 2) < 1 && (Math.abs(gx - x) < 1 || Math.abs(gx - x - w) < 1)));
          expect(onEdge).toBe(true); // the gate centre, on the plot edge
          const c = roadCentre(end), [dx, dy] = [end[2] - gx, end[3] - gy];
          expect(dx === 0 || dy === 0).toBe(true); // the first leg is perpendicular to the wall
          for (const p of c) {
            const along = (p[0] - gx) * Math.sign(dx) + (p[1] - gy) * Math.sign(dy);
            if (along > ROAD_STRAIGHT) break;
            expect(Math.abs(dx ? p[1] - gy : p[0] - gx)).toBeLessThan(1e-6);
          }
        }
  });
  it("round every bend: no kink between samples, and the samples stay ~ROAD_STEP apart", () => {
    for (const { roads } of Object.values(maps))
      for (const r of roads) {
        const c = roadCentre(r);
        for (let k = 1; k < c.length; k++) {
          expect(c[k - 1][2] * c[k][2] + c[k - 1][3] * c[k][3]).toBeGreaterThan(Math.cos(0.2)); // < ~11 deg a step
          expect(Math.hypot(c[k][0] - c[k - 1][0], c[k][1] - c[k - 1][1])).toBeLessThanOrEqual(ROAD_STEP + 1e-6);
        }
        expect(c[0].slice(0, 2)).toEqual(r.slice(0, 2));
        expect(c[c.length - 1][0]).toBeCloseTo(r[r.length - 2]);
        expect(c[c.length - 1][1]).toBeCloseTo(r[r.length - 1]);
      }
  });
  it("rough edges from world-anchored noise: same point, same width; widths vary within bounds", () => {
    expect(noise2(12.3, 45.6)).toBe(noise2(12.3, 45.6));
    const ws = Array.from({ length: 2000 }, (_, k) => roadHalfWidth(k * 3.7, 1000 - k * 1.3));
    expect(Math.min(...ws)).toBeGreaterThan(ROAD_HW - 13);
    expect(Math.max(...ws)).toBeLessThan(ROAD_HW + 13);
    expect(Math.max(...ws) - Math.min(...ws)).toBeGreaterThan(10); // not a ruler-straight edge
    expect(roadPolys(maps.ring8.roads[3])).toEqual(roadPolys(maps.ring8.roads[3]));
  });
  it("every polygon has the same winding, so one nonzero fill of all of them is their union (one mask, no stacking)", () => {
    const signs = new Set<number>();
    for (const { roads } of Object.values(maps))
      for (const r of roads) {
        for (const q of [roadPolys(r), roadPolys(reverse(r))]) /* either direction */ for (const p of [...q.dirt, ...q.rut]) signs.add(Math.sign(polyArea(p.pts)));
      }
    expect([...signs]).toEqual([signs.has(1) ? 1 : -1]);
  });
  it("B11: a tile bake fills a bounded number of road vertices at every LOD (biggest map)", () => {
    const { size, roads } = maps.ring8, polys = roads.flatMap((r) => { const p = roadPolys(r); return [...p.dirt, ...p.rut]; });
    const nop = { moveTo() {}, lineTo() {}, closePath() {} };
    let worst = 0;
    for (const lod of LODS) {
      const [, , side] = tileRect(lod, 0, 0), n = Math.ceil(size / side);
      for (let tx = 0; tx < n; tx++)
        for (let ty = 0; ty < n; ty++) {
          const [x, y] = tileRect(lod, tx, ty), b: [number, number, number, number] = [x, y, x + side, y + side];
          worst = Math.max(worst, traceRoads(nop, polys, b, roadStride(lod)));
        }
    }
    expect(worst).toBeLessThanOrEqual(ROAD_TILE_VERTS);
    expect(traceRoads(nop, polys, [0, 0, size, size], roadStride(overviewPx(size) / size))).toBeLessThanOrEqual(ROAD_TILE_VERTS);
  });
});

describe("Bling new-map client", () => {
  const src = readFileSync(new URL("./bling.ts", import.meta.url), "utf8") as string;
  it("no longer bakes grid-line corridors or one whole-map ground image", () => {
    expect(src).not.toMatch(/stat\.gap|stat\.n\b|const BAKE/);
    expect(src).toMatch(/stat\.roads/);
  });
  it("clamps zoom only from the server's min_zoom", () => {
    expect(src).not.toMatch(/0\.45/);
    expect(src).toMatch(/clampZoom\([^)]*min_zoom/);
  });
  it("tells you who took your Garage and how far your army was", () => {
    expect(fellText("Rusty", 2900)).toBe("Your Garage fell to Rusty; your army was 2900 away");
    expect(fellText("Rusty", null)).toBe("Your Garage fell to Rusty; you had no grunts left");
  });
});
