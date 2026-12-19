// Art step 6 (docs/art/castle-squabble.md "Step 6 brief"): the landmark table stays on the grass, clear of the lane,
// at the brief's scale, symmetric in the middle, and culled without allocating.
import { beforeAll, describe, expect, it } from "vitest";
import {
  BANNER_STEP, BANNER_Y, DEEP_NORTH, FOOT, GROUP_SPAN, KEEP_OUT_X, KINDS, LANDMARKS, LANE_BAND, MAP_H, MAP_W, MAX_W, MID_CLEAR, MID_X,
  NEAR_LANE_H, NORTH, PAVE, PIECE_H, SOUTH, SOUTH_TOP_CLEAR, SPAN, SPRITES, TREE_H,
  backToFront, drawRects, footprint, visibleRange, type AtlasEntry, type Landmark, type SpriteId,
} from "./castleLandmarksLogic";
import { RECIPES, TILE_UNITS, bounds } from "./castleBuildingsLogic";
import castleSrc from "./castle.ts?raw";
import landmarksSrc from "./castleLandmarks.ts?raw";
import { mipLevel } from "./castleLandmarks";

const ids = Object.keys(SPRITES) as SpriteId[];

describe("castle landmarks: the table (brief step 6)", () => {
  it("every footprint is on a grass strip, inside the map and the span, clear of the paving, lane band, build areas and pads", () => {
    for (const l of LANDMARKS) {
      const f = footprint(l), tag = `${l.id} @ ${l.x},${l.y}`;
      expect(f.x0, tag).toBeGreaterThanOrEqual(SPAN.x0);
      expect(f.x1, tag).toBeLessThanOrEqual(SPAN.x1);
      for (const [a, b] of KEEP_OUT_X) expect(f.x1 < a || f.x0 > b, tag).toBe(true);
      const north = l.y < PAVE.y0;
      if (north) {
        expect(f.y0, tag).toBeGreaterThanOrEqual(NORTH.y0);
        expect(f.y1, tag).toBeLessThanOrEqual(NORTH.y1);
      } else {
        expect(f.y0, tag).toBeGreaterThanOrEqual(SOUTH.y0);
        expect(f.y1, tag).toBeLessThanOrEqual(Math.min(SOUTH.y1, MAP_H));
        // seen tilted, a south piece covers the ground up the screen by 0.6 h: still 20 u clear of the lane band
        expect(f.cover, tag).toBeGreaterThanOrEqual(SOUTH_TOP_CLEAR);
        expect(f.cover, tag).toBeGreaterThan(LANE_BAND.y1);
      }
      expect(f.y1 < PAVE.y0 || f.y0 > PAVE.y1, tag).toBe(true);
      expect(l.x).toBeLessThan(MAP_W);
    }
  });

  it("at most 6 kinds; every sprite is used; set pieces only in the deep north grass", () => {
    expect(KINDS.length).toBeLessThanOrEqual(6);
    expect(new Set(ids.map((i) => SPRITES[i].kind)).size).toBe(KINDS.length);
    for (const i of ids) expect(LANDMARKS.some((l) => l.id === i), i).toBe(true);
    for (const l of LANDMARKS) {
      const s = SPRITES[l.id], tag = `${l.id} @ ${l.x},${l.y}`;
      if (["ruin", "tree", "slab"].includes(s.kind)) expect(l.y, tag).toBeLessThan(PAVE.y0);
      if (s.h > NEAR_LANE_H && s.kind !== "banner") { // taller than a near-lane prop: north deep grass, feet y 30-250
        expect(l.y, tag).toBeGreaterThanOrEqual(DEEP_NORTH.y0);
        expect(l.y, tag).toBeLessThanOrEqual(DEEP_NORTH.y1);
      }
      if (l.y > PAVE.y1 && s.kind !== "banner") expect(s.h, tag).toBeLessThanOrEqual(NEAR_LANE_H);
    }
  });

  it("caps: stones 25-45; banners over a Grunt, under the Arrow Tower; set pieces <= 200 (trees 150-250), feet <= 300 x 150; ring stones 60-90", () => {
    const tower = bounds(RECIPES.tower).height * TILE_UNITS * (RECIPES.tower.draw ?? 1);
    for (const i of ids) {
      const s = SPRITES[i];
      if (s.kind === "stone") { expect(s.h, i).toBeGreaterThanOrEqual(25); expect(s.h, i).toBeLessThanOrEqual(45); }
      if (s.kind === "banner") { expect(s.h, i).toBeGreaterThan(80); expect(s.h, i).toBeLessThanOrEqual(tower * 0.95); }
      if (s.kind === "tree") { expect(s.h, i).toBeGreaterThanOrEqual(TREE_H[0]); expect(s.h, i).toBeLessThanOrEqual(TREE_H[1]); }
      else expect(s.h, i).toBeLessThanOrEqual(PIECE_H);
      expect(s.w, i).toBeLessThanOrEqual(FOOT.w); expect(s.d, i).toBeLessThanOrEqual(FOOT.d);
      if (s.kind === "slab" && i !== "slab-fallen") { expect(s.h, i).toBeGreaterThanOrEqual(60); expect(s.h, i).toBeLessThanOrEqual(90); }
    }
    expect(SPRITES["fort-tower"].h).toBeGreaterThanOrEqual(130);
  });

  it("the middle: 3 banners a lane edge at MID_X and MID_X +- 160 (one sprite, unflipped), a ring ~250 u across of 7 stones (one fallen), nothing else within 600 u", () => {
    const banners = LANDMARKS.filter((l) => l.id === "banner");
    expect(banners.length).toBe(6);
    for (const y of BANNER_Y) expect(banners.filter((b) => b.y === y).map((b) => b.x).sort((a, b) => a - b)).toEqual([MID_X - BANNER_STEP, MID_X, MID_X + BANNER_STEP]);
    expect(banners.every((b) => !b.flip)).toBe(true);
    const ring = LANDMARKS.filter((l) => SPRITES[l.id].kind === "slab");
    expect(ring.length).toBe(7);
    expect(ring.filter((l) => l.id === "slab-fallen").length).toBe(1);
    const xs = ring.map((l) => l.x);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThanOrEqual(220);
    expect(Math.max(...xs) - Math.min(...xs)).toBeLessThanOrEqual(280);
    expect(Math.abs((Math.max(...xs) + Math.min(...xs)) / 2 - MID_X)).toBeLessThan(15);
    for (const l of LANDMARKS) if (Math.abs(l.x - MID_X) < MID_CLEAR) expect(["banner", "slab"], l.id).toContain(SPRITES[l.id].kind);
  });

  it("west and east differ: a ruined fort west (wall run 400-600 u), 3-5 dead trees and an outcrop east; each group spans 600-900 u", () => {
    const span = (ls: readonly Landmark[]) => Math.max(...ls.map((l) => footprint(l).x1)) - Math.min(...ls.map((l) => footprint(l).x0));
    const fort = LANDMARKS.filter((l) => SPRITES[l.id].kind === "ruin");
    for (const l of fort) expect(l.x).toBeLessThan(MID_X - MID_CLEAR);
    expect(fort.filter((l) => l.id === "fort-tower").length).toBe(1);
    const walls = fort.filter((l) => l.id.startsWith("fort-wall")).reduce((a, l) => a + SPRITES[l.id].w, 0);
    expect(walls).toBeGreaterThanOrEqual(400); expect(walls).toBeLessThanOrEqual(600);
    expect(span(fort)).toBeGreaterThanOrEqual(GROUP_SPAN[0]); expect(span(fort)).toBeLessThanOrEqual(GROUP_SPAN[1]);
    const trees = LANDMARKS.filter((l) => SPRITES[l.id].kind === "tree");
    expect(trees.length).toBeGreaterThanOrEqual(3); expect(trees.length).toBeLessThanOrEqual(5);
    const east = [...trees, ...LANDMARKS.filter((l) => l.id === "moss-outcrop")];
    for (const l of east) expect(l.x).toBeGreaterThan(MID_X + MID_CLEAR);
    expect(span(east)).toBeGreaterThanOrEqual(GROUP_SPAN[0]); expect(span(east)).toBeLessThanOrEqual(GROUP_SPAN[1]);
    const stones = LANDMARKS.filter((l) => SPRITES[l.id].kind === "stone").map((l) => l.x);
    for (let i = 1; i < stones.length; i++) if (!(stones[i - 1] < MID_X && stones[i] > MID_X)) expect(stones[i] - stones[i - 1]).toBeLessThan(900);
  });

  it("overlapping pieces draw back to front (far = smaller y first), in place", () => {
    const idx = LANDMARKS.map((_, i) => i);
    const out = backToFront(idx);
    expect(out).toBe(idx);
    for (let i = 1; i < out.length; i++) expect(LANDMARKS[out[i]].y).toBeGreaterThanOrEqual(LANDMARKS[out[i - 1]].y);
  });
});

describe("castle landmarks: culling", () => {
  // an atlas where every sprite is drawn at 2 px a unit, its foot at the bottom middle
  const atlas: Record<string, AtlasEntry> = Object.fromEntries(ids.map((i) => {
    const s = SPRITES[i], w = 2 * (s.w + 20), h = 2 * (s.h + s.d);
    return [i, { x: 0, y: 0, w, h, ax: w / 2, ay: h - s.d, ppu: 2 }];
  }));
  const rects = drawRects(atlas);

  it("a view of the middle (the map is ~2 screens since 2026-12-19) draws the middle set and nothing past the view", () => {
    const out: number[] = [];
    visibleRange(rects, MID_X - 500, MID_X + 500, 0, MAP_H, out);
    const got = out.map((i) => LANDMARKS[i]);
    expect(got.filter((l) => l.id === "banner").length).toBe(6);
    expect(got.filter((l) => SPRITES[l.id].kind === "slab").length).toBe(7);
    for (const l of got) expect(Math.abs(l.x - MID_X)).toBeLessThan(500 + MAX_W);
    expect(got.some((l) => SPRITES[l.id].kind === "ruin" || SPRITES[l.id].kind === "tree")).toBe(false);
    // the whole game screen (SCREEN_W 2457) round the middle shows both fields' set pieces: the map is that short
    visibleRange(rects, MID_X - 1228, MID_X + 1228, 0, MAP_H, out);
    const kinds = new Set(out.map((i) => SPRITES[LANDMARKS[i].id].kind));
    expect(kinds.has("ruin") && kinds.has("tree")).toBe(true);
  });

  it("matches a brute-force overlap test anywhere; reuses its output array (no allocation)", () => {
    const out: number[] = [];
    for (let x = 0; x < MAP_W; x += 397) {
      const r = visibleRange(rects, x, x + 1800, 100, 900, out);
      expect(r).toBe(out);
      const brute = LANDMARKS.map((_, i) => i).filter((i) => {
        const [rx, ry, rw, rh] = rects.subarray(i * 4, i * 4 + 4);
        return rw > 0 && rx + rw >= x && rx <= x + 1800 && ry <= 900 && ry + rh >= 100;
      });
      expect([...out]).toEqual(brute);
    }
  });

  it("a flipped sprite keeps its foot on its spot; the table flips nothing (its baked shadow would face the sun)", () => {
    expect(LANDMARKS.some((l) => l.flip)).toBe(false);
    const l = { id: "tree-a" as const, x: 8400, y: 200, flip: true }, a = atlas["tree-a"], r = drawRects(atlas, [l]);
    expect(r[0] + (a.w - a.ax) / a.ppu).toBeCloseTo(l.x);
  });

  it("castle.ts draws the landmarks after the paving and before the castles", () => {
    const pave = castleSrc.indexOf("pavingTone(g2)"), lm = castleSrc.indexOf("landmarks?.draw("), cs = castleSrc.indexOf("// castles");
    expect(lm).toBeGreaterThan(pave);
    expect(lm).toBeLessThan(cs);
  });
});

describe("castle landmarks: the atlas (budgets)", () => {
  const dir = new URL("../../public/art-textures/castle-landmarks/", import.meta.url);
  let fs: any, atlas: Record<string, AtlasEntry>, pw = 0, ph = 0;
  beforeAll(async () => {
    // @ts-ignore: @types/node isn't in every frontend; vitest runs in node
    fs = await import("node:fs");
    atlas = JSON.parse(fs.readFileSync(new URL("landmarks.json", dir), "utf8"));
    const png = fs.readFileSync(new URL("landmarks.png", dir));
    pw = png.readUInt32BE(16); ph = png.readUInt32BE(20);
  });

  it("has every sprite, each inside the image, its foot inside its rect, one px a unit for all", () => {
    expect(Object.keys(atlas).sort()).toEqual([...ids].sort());
    const ppu = atlas["tree-a"].ppu;
    for (const i of ids) {
      const a = atlas[i];
      expect(a.x + a.w, i).toBeLessThanOrEqual(pw); expect(a.y + a.h, i).toBeLessThanOrEqual(ph);
      expect(a.ax > 0 && a.ax < a.w && a.ay > 0 && a.ay < a.h, i).toBe(true);
      expect(a.ppu).toBe(ppu);
      // the image is about the sprite's size (its shadow and pebbles add some): the table's sizes are the bake's
      expect(a.w / a.ppu, i).toBeGreaterThanOrEqual(SPRITES[i].w * 0.75);
      expect(a.w / a.ppu, i).toBeLessThan(SPRITES[i].w + SPRITES[i].h * 1.6 + 60);
    }
  });

  it("all landmark files together stay under 8 MB; no sprite wider than visibleRange's maxW", () => {
    const total = (fs.readdirSync(dir) as string[]).reduce((a, f) => a + fs.statSync(new URL(f, dir)).size, 0);
    expect(total).toBeLessThan(8 * 1024 * 1024);
    for (const i of ids) expect(atlas[i].w / atlas[i].ppu, i).toBeLessThanOrEqual(MAX_W);
    const r = drawRects(atlas);
    for (let i = 0; i < LANDMARKS.length; i++) expect(LANDMARKS[i].x - r[i * 4], LANDMARKS[i].id).toBeLessThanOrEqual(MAX_W);
  });

  it("picks the smallest copy still sharp enough for the zoom (map zoom: a 1/4 copy)", () => {
    expect(mipLevel(1.4, 1.06)).toBe(0); // game zoom, 2x DPR
    expect(mipLevel(1.4, 0.6)).toBe(1);
    expect(mipLevel(1.4, 0.25)).toBe(2); // map zoom
    expect(mipLevel(1.4, 0.01, 2)).toBe(1);
  });
});

describe("landmark atlas URLs", () => {
  it("are versioned with artUrl so a deploy never serves a stale atlas from the CDN cache", () => {
    expect(landmarksSrc).toContain("img.src = artUrl(LANDMARKS_URL)");
    expect(landmarksSrc).toContain("fetch(artUrl(LANDMARKS_JSON))");
  });
});
