// Art step 6 (docs/art/castle-squabble.md "Step 6 brief"): the landmark table stays on the grass, clear of the lane,
// at the brief's scale, symmetric in the middle, and culled without allocating.
import { beforeAll, describe, expect, it } from "vitest";
import {
  KEEP_OUT_X, KINDS, LANDMARKS, LANE_BAND, MAP_H, MAP_W, MID_CLEAR, MID_X, NORTH, PAVE, SOUTH, SOUTH_TOP_CLEAR, SPAN, SPRITES,
  drawRects, footprint, visibleRange, type AtlasEntry, type SpriteId,
} from "./castleLandmarksLogic";
import { RECIPES, TILE_UNITS, bounds } from "./castleBuildingsLogic";
import castleSrc from "./castle.ts?raw";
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

  it("at most 6 kinds; every sprite is used; tall things (ruin, tree, ring) only north", () => {
    expect(KINDS.length).toBeLessThanOrEqual(6);
    expect(new Set(ids.map((i) => SPRITES[i].kind)).size).toBe(KINDS.length);
    for (const i of ids) expect(LANDMARKS.some((l) => l.id === i), i).toBe(true);
    for (const l of LANDMARKS) if (["ruin", "tree", "slab"].includes(SPRITES[l.id].kind)) expect(l.y, l.id).toBeLessThan(PAVE.y0);
    for (const l of LANDMARKS) if (l.y > PAVE.y1 && SPRITES[l.id].kind !== "banner") expect(SPRITES[l.id].h, l.id).toBeLessThanOrEqual(45);
  });

  it("scale caps: stones 25-45, ruins <= 75 x 75 x 100, banners over a Grunt and visibly under the Arrow Tower, standing stones 50-75, the tree tallest", () => {
    const tower = bounds(RECIPES.tower).height * TILE_UNITS * (RECIPES.tower.draw ?? 1);
    for (const i of ids) {
      const s = SPRITES[i];
      if (s.kind === "stone") { expect(s.h, i).toBeGreaterThanOrEqual(25); expect(s.h, i).toBeLessThanOrEqual(45); }
      if (s.kind === "ruin") { expect(s.w, i).toBeLessThanOrEqual(75); expect(s.d, i).toBeLessThanOrEqual(75); expect(s.h, i).toBeLessThanOrEqual(100); }
      if (s.kind === "banner") { expect(s.h, i).toBeGreaterThan(80); expect(s.h, i).toBeLessThanOrEqual(tower * 0.95); } // over a Grunt, visibly under the tower
      if (i === "slab-a" || i === "slab-b") { expect(s.h, i).toBeGreaterThanOrEqual(50); expect(s.h, i).toBeLessThanOrEqual(75); }
      if (s.kind !== "tree") expect(s.h, i).toBeLessThan(SPRITES.tree.h);
    }
  });

  it("the middle: two banners at MID_X (same sprite, unflipped), a ring of 5 standing stones (one fallen), nothing else within 600 u", () => {
    const banners = LANDMARKS.filter((l) => l.id === "banner");
    expect(banners.map((b) => [b.x, b.flip])).toEqual([[MID_X, false], [MID_X, false]]);
    expect(banners.some((b) => b.y < PAVE.y0) && banners.some((b) => b.y > PAVE.y1)).toBe(true);
    const ring = LANDMARKS.filter((l) => SPRITES[l.id].kind === "slab");
    expect(ring.length).toBe(5);
    expect(ring.filter((l) => l.id === "slab-fallen").length).toBe(1);
    for (const l of ring) expect(Math.abs(l.x - MID_X)).toBeLessThanOrEqual(60);
    for (const l of LANDMARKS) if (Math.abs(l.x - MID_X) < MID_CLEAR) expect(["banner", "slab"], l.id).toContain(SPRITES[l.id].kind);
  });

  it("west and east differ: the ruin west of the middle, the tree east; roadside stones ~650 apart", () => {
    for (const l of LANDMARKS) {
      if (SPRITES[l.id].kind === "ruin") expect(l.x).toBeLessThan(MID_X - MID_CLEAR);
      if (SPRITES[l.id].kind === "tree") expect(l.x).toBeGreaterThan(MID_X + MID_CLEAR);
    }
    const stones = LANDMARKS.filter((l) => SPRITES[l.id].kind === "stone").map((l) => l.x);
    for (let i = 1; i < stones.length; i++) if (Math.abs(stones[i] - MID_X) > MID_CLEAR && Math.abs(stones[i - 1] - MID_X) > MID_CLEAR && !(stones[i - 1] < MID_X && stones[i] > MID_X))
      expect(stones[i] - stones[i - 1]).toBeLessThan(900);
  });
});

describe("castle landmarks: culling", () => {
  // an atlas where every sprite is drawn at 2 px a unit, its foot at the bottom middle
  const atlas: Record<string, AtlasEntry> = Object.fromEntries(ids.map((i) => {
    const s = SPRITES[i], w = 2 * (s.w + 20), h = 2 * (s.h + s.d);
    return [i, { x: 0, y: 0, w, h, ax: w / 2, ay: h - s.d, ppu: 2 }];
  }));
  const rects = drawRects(atlas);

  it("a view of the middle screen draws the middle set and nothing past the screen", () => {
    const out: number[] = [];
    visibleRange(rects, MID_X - 1228, MID_X + 1228, 0, MAP_H, out);
    const got = out.map((i) => LANDMARKS[i]);
    expect(got.filter((l) => l.id === "banner").length).toBe(2);
    expect(got.filter((l) => SPRITES[l.id].kind === "slab").length).toBe(5);
    for (const l of got) expect(Math.abs(l.x - MID_X)).toBeLessThan(1228 + 120);
    expect(got.some((l) => SPRITES[l.id].kind === "ruin" || SPRITES[l.id].kind === "tree")).toBe(false);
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
    const l = { id: "tree" as const, x: 8400, y: 200, flip: true }, a = atlas.tree, r = drawRects(atlas, [l]);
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
    const ppu = atlas.tree.ppu;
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
    for (const i of ids) expect(atlas[i].w / atlas[i].ppu, i).toBeLessThan(200 + 200);
    const r = drawRects(atlas);
    for (let i = 0; i < LANDMARKS.length; i++) expect(LANDMARKS[i].x - r[i * 4], LANDMARKS[i].id).toBeLessThanOrEqual(200);
  });

  it("picks the smallest copy still sharp enough for the zoom (map zoom: a 1/4 copy)", () => {
    expect(mipLevel(1.85, 1.3)).toBe(0);
    expect(mipLevel(1.85, 0.9)).toBe(1);
    expect(mipLevel(1.85, 0.2)).toBe(2);
    expect(mipLevel(1.85, 0.01, 2)).toBe(1);
  });
});
