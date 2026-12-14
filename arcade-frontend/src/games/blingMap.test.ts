// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readFileSync } from "node:fs";
import fixture from "./blingRoads.fixture.json";
import { describe, expect, it } from "vitest";
import {
  ASPECT_MAX, clampZoom, GROUND_BYTES_MAX, groundBytes, LODS, MAX_TILES, MAX_ZOOM, MINIMAP_PX, OVERVIEW_MAX, overviewPx,
  fellText, PAD_PX, pickLod, TILE_PX, roadCentre, roadHalfWidth, roadPolys, polyArea, noise2, ROAD_HW, ROAD_STEP, ROAD_STRAIGHT, ROAD_TILE_VERTS, roadStride, traceRoads, TileCache, tileRect, tilesIn, tileWorld, viewBox, viewScale, clampCam, fillZoom, MINIMAP_VIEW, strokeViewRect, viewLong, YARD_VIEW, ASPECT_CLAMP,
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
  it("the view fills the whole canvas at every zoom and aspect, never more than view_short x viewLong", () => {
    expect(viewScale(1280, 720, 1, 1100)).toBeCloseTo(720 / 1100); // 16:9 at zoom 1: the short side shows 1100 units
    for (const [name, L] of Object.entries(LAYOUTS)) {
      const vs = 1100 / L.zoom;
      for (const [w, h] of [...SCREENS, [2880, 795], [2880, 1080], [2385, 795], [5120, 795], [600, 1600]] as [number, number][]) {
        for (const z of [0.1, L.zoom, 1, 1.4, MAX_ZOOM]) {
          const b = viewBox(w, h, clampZoom(z, fillZoom(w, h, L.zoom, vs)), vs), tag = `${name} ${w}x${h} z${z}`;
          expect([b.x, b.y, b.w, b.h], `${tag} no bands`).toEqual([0, 0, w, h]); // canvas and HUD never resize
          expect(b.h / b.s, tag).toBeLessThanOrEqual(vs + 1e-6);
          expect(b.w / b.s, tag).toBeLessThanOrEqual(viewLong(vs) + 1e-6);
          expect(Math.max(b.w, b.h) / b.s, `${tag} inside the map`).toBeLessThan(L.size); // never blank past the edge
        }
      }
    }
  });
  it("viewLong: 2.37 x view_short, widened to 3.0 x the yard height (1050) on the tighter maps", () => {
    expect(YARD_VIEW).toBe(1050); expect(ASPECT_CLAMP).toBe(3.0);
    expect(viewLong(1375)).toBeCloseTo(ASPECT_MAX * 1375); // zoom 0.8 maps: unchanged (3259 > 3150)
    expect(viewLong(1100)).toBe(3150); // zoom 1.0 maps
    expect(viewLong(1100 / 0.9)).toBe(3150); // zoom 0.9 (2896 -> 3150)
  });
  it("art review fix round 2: min zoom shows the whole yard height (1050) at every aspect up to 3.0, no bands", () => {
    // 2.94 = the real 1280x720 play canvas (1280x435); 2880x1080 -> 2880x795 (3.62, past the clamp)
    for (const [name, L] of Object.entries(LAYOUTS)) {
      const vs = 1100 / L.zoom;
      for (const [w, h] of [[1280, 435], [1280, 720], [1920, 795], [1920, 1080], [2385, 795], [2560, 1080], [1305, 435], [1024, 1024]]) {
        const b = viewBox(w, h, fillZoom(w, h, L.zoom, vs), vs), tag = `${name} ${w}x${h}`;
        expect(w / h).toBeLessThanOrEqual(ASPECT_CLAMP + 1e-9);
        expect([b.x, b.w, b.y, b.h], `${tag} no bands`).toEqual([0, w, 0, h]);
        expect(b.h / b.s, `${tag} yard height`).toBeGreaterThanOrEqual(YARD_VIEW - 1e-6);
        expect(b.w / b.s, `${tag} yard width`).toBeGreaterThanOrEqual(YARD_VIEW - 1e-6);
        // the wheel can't zoom out past it, and it is the start zoom (clampZoom with fillZoom as the floor)
        expect(clampZoom(0.1, fillZoom(w, h, L.zoom, vs))).toBeCloseTo(fillZoom(w, h, L.zoom, vs));
      }
    }
    // the reviewed 2.94:1 canvas on a zoom 1.0 map: ~1071 units tall (was ~887 in fix round 1)
    const b = viewBox(1280, 435, fillZoom(1280, 435, 1, 1100), 1100);
    expect(b.h / b.s).toBeCloseTo(435 * 3150 / 1280, 3);
    expect(b.w / b.s).toBeCloseTo(3150);
  });
  it("past 3.0:1 the width caps at viewLong and the canvas still fills (no bands)", () => {
    for (const [w, h] of [[2880, 795], [3440, 795], [5120, 795]]) {
      const b = viewBox(w, h, fillZoom(w, h, 1, 1100), 1100);
      expect([b.x, b.w]).toEqual([0, w]);
      expect(b.w / b.s).toBeCloseTo(3150);
    }
  });
  it("fillZoom: never below min_zoom, safe on a bad canvas", () => {
    expect(fillZoom(1280, 720, 1, 1100)).toBe(1); // 16:9 fits at min zoom
    expect(fillZoom(1280, 435, 1, 1100)).toBeCloseTo((1280 / 3150) / (435 / 1100)); // 2.94: width shows 3150
    expect(fillZoom(720, 1280, 1, 1100)).toBeCloseTo(1280 / 720); // portrait: height shows at most view_short
    expect(fillZoom(1024, 1024, 0.8, 1375)).toBe(0.8);
    expect(fillZoom(0, 720, 0.9, 1100)).toBe(0.9);
    expect(fillZoom(NaN, 720, 0.9, 1100)).toBe(0.9);
    expect(fillZoom(1280, 720, 0.9, 0)).toBe(0.9);
  });
  it("tile bakes stay in budget at min zoom on every aspect (<= MAX_TILES, LOD still >= screen px/unit)", () => {
    for (const [name, L] of Object.entries(LAYOUTS)) {
      const vs = 1100 / L.zoom;
      for (const [w, h] of [...SCREENS, [2385, 795], [2880, 795], [5120, 795]] as [number, number][]) {
        const b = viewBox(w, h, fillZoom(w, h, L.zoom, vs), vs), vw = b.w / b.s, vh = b.h / b.s;
        const cx = clampCam(L.size / 2, vw, L.size), cy = clampCam(L.size / 2, vh, L.size);
        const view: [number, number, number, number] = [cx - vw / 2, cy - vh / 2, cx + vw / 2, cy + vh / 2];
        const lod = pickLod(view, b.s, L.size);
        expect(tilesIn(view, lod, L.size).length, `${name} ${w}x${h}`).toBeLessThanOrEqual(MAX_TILES);
        // sharp up to the 3.0 clamp; past it (e.g. 5120x795, 6.4:1) pickLod steps the LOD down to stay in budget
        if (w / h <= ASPECT_CLAMP) expect(lod, `${name} ${w}x${h} sharp`).toBeGreaterThanOrEqual(Math.min(b.s, LODS[LODS.length - 1]) * 0.999);
      }
    }
  });
  it("at min zoom: no view holds two Garages up to 2.37:1 (and on the zoom 0.8 maps at any aspect); the yard fits", () => {
    for (const [name, L] of Object.entries(LAYOUTS)) {
      const vs = 1100 / L.zoom;
      for (const [w, h] of SCREENS) {
        const b = viewBox(w, h, clampZoom(0.1, fillZoom(w, h, L.zoom, vs)), vs), vw = b.w / b.s, vh = b.h / b.s;
        // the yard-height rule wins past 2.37:1: there a neighbour's Garage may show at the side edge on the
        // zoom 0.9 / 1.0 maps (art review fix round 2, owner-ruled trade)
        if (w / h <= ASPECT_MAX + 1e-9 || viewLong(vs) === ASPECT_MAX * vs)
          for (let i = 0; i < L.c.length; i++) for (let j = i + 1; j < L.c.length; j++) {
            const dx = Math.abs(L.c[i][0] - L.c[j][0]), dy = Math.abs(L.c[i][1] - L.c[j][1]);
            expect(dx >= vw + FOOT_X || dy >= vh + FOOT_Y, `${name} ${w}x${h} seats ${i},${j}`).toBe(true);
          }
        expect(Math.max(vw, vh), `${name} ${w}x${h} yard`).toBeGreaterThanOrEqual(YARD_VIEW - 1e-6);
        if (w >= h && w / h <= ASPECT_CLAMP) expect(Math.min(vw, vh), `${name} ${w}x${h} yard`).toBeGreaterThanOrEqual(YARD_VIEW - 1e-6);
        // the camera clamp still lets the view centre on every Garage's yard (EDGE 300 to the map edge)
        for (const [cx, cy] of L.c) {
          const x = clampCam(cx, vw, L.size), y = clampCam(cy, vh, L.size);
          // the yard inside the view on each side it fits; on a side it can't, the Garage itself is centred
          const ok = (d: number, span: number) => (span / 2 >= 475 ? d + 475 <= span / 2 + 1e-6 : d <= 1e-6);
          expect(ok(Math.abs(x - cx), vw), `${name} ${w}x${h} home x`).toBe(true);
          expect(ok(Math.abs(y - cy), vh), `${name} ${w}x${h} home y`).toBe(true);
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

describe("Bling minimap view rectangle (art review 2026-12-14, check 10)", () => {
  const rec = () => {
    const calls: { style: unknown; lw: number; r: number[] }[] = [];
    const g = { strokeStyle: "" as unknown, lineWidth: 0, strokeRect(x: number, y: number, w: number, h: number) { calls.push({ style: this.strokeStyle, lw: this.lineWidth, r: [x, y, w, h] }); } };
    return { g, calls };
  };
  it("is bone #e4dac4 over a dark hairline, never pure white", () => {
    expect(MINIMAP_VIEW).toBe("#e4dac4");
    const { g, calls } = rec();
    strokeViewRect(g, 10, 20, 30, 40);
    expect(calls.length).toBe(2);
    expect(calls[1]).toEqual({ style: "#e4dac4", lw: 1.5, r: [10, 20, 30, 40] }); // the visible line, on top
    expect(String(calls[0].style)).toMatch(/^rgba\(12,12,12/);
    for (const c of calls) expect(String(c.style).toLowerCase()).not.toMatch(/^(#fff|#ffffff|white)$/);
  });
  it("bling.ts strokes the view rectangle through strokeViewRect and draws no side bands", () => {
    const src = readFileSync(new URL("./bling.ts", import.meta.url), "utf8") as string;
    expect(src).toContain("strokeViewRect(g2, vx, vy, vw, vh)");
    expect(src).not.toMatch(/bandImage|drawBands/);
    expect(src).not.toMatch(/strokeStyle = MINIMAP_VIEW/);
  });
  it("matches the full-canvas view at several aspects (a box inside the minimap, the canvas's shape)", () => {
    const L = LAYOUTS.ring8, vs = 1100, mm = 170, k = mm / L.size;
    for (const [w, h] of [[1280, 435], [1920, 795], [2880, 795], [1280, 720], [1024, 1024], [720, 1280]]) {
      const b = viewBox(w, h, fillZoom(w, h, L.zoom, vs), vs), vw = b.w / b.s, vh = b.h / b.s;
      const cx = clampCam(0, vw, L.size), cy = clampCam(0, vh, L.size); // pinned in the top-left corner
      const { g, calls } = rec();
      strokeViewRect(g, (cx - vw / 2) * k, (cy - vh / 2) * k, vw * k, vh * k);
      const [x, y, rw, rh] = calls[1].r;
      expect(x).toBeCloseTo(0); expect(y).toBeCloseTo(0);
      expect(rw).toBeLessThanOrEqual(mm); expect(rh).toBeLessThanOrEqual(mm);
      expect(rw / rh).toBeCloseTo(w / h); // no bands: the rectangle has the canvas's aspect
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
