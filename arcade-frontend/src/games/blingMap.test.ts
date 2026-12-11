// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  ASPECT_MAX, clampZoom, GROUND_BYTES_MAX, groundBytes, LODS, MAX_TILES, MAX_ZOOM, MINIMAP_PX, OVERVIEW_MAX, overviewPx,
  fellText, PAD_PX, pickLod, roadLine, TILE_PX, TileCache, tileRect, tilesIn, tileWorld, viewScale,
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
const SCREENS: [number, number][] = [[1280, 720], [1920, 1080], [2560, 1080], [3440, 1080], [720, 1280], [1024, 1024]];

describe("Bling camera limits (tech B8)", () => {
  it("clamps zoom between the server's min_zoom and MAX_ZOOM", () => {
    expect(clampZoom(0.45, 0.8)).toBe(0.8);
    expect(clampZoom(5, 1)).toBe(MAX_ZOOM);
    expect(clampZoom(1.2, 0.9)).toBe(1.2);
  });
  it("shows 1100 / zoom units on the short side, never more than view_short / 2.37 x view_short", () => {
    expect(viewScale(1280, 720, 1, 1100)).toBeCloseTo(720 / 1100);
    for (const [w, h] of SCREENS) {
      const s = viewScale(w, h, 0.8, 1375);
      expect(h / s).toBeLessThanOrEqual(1375 + 1e-6);
      expect(w / s).toBeLessThanOrEqual(ASPECT_MAX * 1375 + 1e-6);
    }
  });
  it("no view rect at min zoom holds two Garages (1280x720, 1920x1080, 2560x1080, ultrawide, portrait)", () => {
    for (const [name, L] of Object.entries(LAYOUTS)) {
      const vs = 1100 / L.zoom;
      for (const [w, h] of SCREENS) {
        const s = viewScale(w, h, clampZoom(0.1, L.zoom), vs), vw = w / s, vh = h / s;
        for (let i = 0; i < L.c.length; i++) for (let j = i + 1; j < L.c.length; j++) {
          const dx = Math.abs(L.c[i][0] - L.c[j][0]), dy = Math.abs(L.c[i][1] - L.c[j][1]);
          expect(dx >= vw + FOOT_X || dy >= vh + FOOT_Y, `${name} ${w}x${h} seats ${i},${j}`).toBe(true);
        }
        if (w >= h && w / h <= ASPECT_MAX) expect(950 + 100).toBeLessThanOrEqual(Math.min(vw, vh) + 1e-6); // whole yard in view
      }
    }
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
  it("a worn path's wobble depends only on world position (every tile draws the same line)", () => {
    expect(roadLine(100, 200, 900, 700)).toEqual(roadLine(100, 200, 900, 700));
    const pts = roadLine(0, 0, 1000, 0);
    expect(pts[0]).toEqual([0, 0]);
    expect(pts[pts.length - 1]).toEqual([1000, 0]);
    expect(Math.max(...pts.map((p) => Math.abs(p[1])))).toBeLessThanOrEqual(14);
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
