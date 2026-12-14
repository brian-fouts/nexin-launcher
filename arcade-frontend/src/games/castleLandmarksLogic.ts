// Castle Squabble's landmarks beside the long lane (art step 6, docs/art/castle-squabble.md "Step 6 brief"; CTO M7,
// PERF-2): a fixed table of stones, a ruin, banners, standing stones and a dead tree on the grass strips, so each of the
// ~5 screens is recognisable and the middle obvious. Baked offline to one sprite atlas with the buildings' bake rig
// (tools/landmark-bake), drawn on the 2D ground layer after the ground and before the castles, buildings and units
// (castleLandmarks.ts). Pure: the table, the sizes and the culling walk (tested in castleLandmarksLogic.test.ts).

/** The map (castle.py W, H), the castles' line and the middle. */
export const MAP_W = 12010, MAP_H = 1050, CASTLE_Y = 525, MID_X = 6005;
/** The paving (castleGround.ts PAVE_PAD round the castle line) and the band units walk in (LANE 90 + unit radius 30). */
export const PAVE = { y0: 355, y1: 695 }, LANE_BAND = { y0: 405, y1: 645 };
/** The grass strips landmarks stand on (20 u clear of the paving) and their x span (clear of the castle pads and both
 *  build areas). */
export const NORTH = { y0: 0, y1: 335 }, SOUTH = { y0: 715, y1: 1050 }, SPAN = { x0: 1300, x1: 10710 };
/** The game camera's tilt: something h tall at ground y covers the ground up to TILT_COVER x h nearer the top of the
 *  screen (a south-side piece must keep y - TILT_COVER h >= SOUTH_TOP_CLEAR: 20 u clear of the lane band). */
export const TILT_COVER = 0.6, SOUTH_TOP_CLEAR = 665;
/** Nothing but the middle set within this of MID_X (the middle reads clean). */
export const MID_CLEAR = 600;
/** Build areas and castle pads (castle.py: zones x 30-930 and 11080-11980; castles at 1005 / 11005, pad PAVE_PAD 170). */
export const KEEP_OUT_X: readonly [number, number][] = [[0, 1175], [10835, MAP_W]];

/** A landmark sprite: its kind (<= 6 kinds, one atlas) and its size in game units (width across, depth along y,
 *  height) as baked (tools/landmark-bake fits each model inside its box and logs the result: these are those logs). */
export type Sprite = { kind: Kind; w: number; d: number; h: number };
export type Kind = "stone" | "ruin" | "moss" | "banner" | "slab" | "tree";
export const KINDS: readonly Kind[] = ["stone", "ruin", "moss", "banner", "slab", "tree"];

// Sizes are the baked boxes (bake.ts fits each model inside its box and logs it); the tests check these caps.
export const SPRITES = {
  // near the lane (brief caps): roadside stones knee to waist of an 80 u Orc Grunt (h 25-45), three variants
  "stone-a": { kind: "stone", w: 34, d: 32, h: 31 },
  "stone-b": { kind: "stone", w: 45, d: 46, h: 25 },
  "stone-c": { kind: "stone", w: 33, d: 34, h: 26 },
  // west field, deep north grass (review 1): a ruined fort. A broken square keep (~150 u, stone courses, a jagged top,
  // one arched window), a long wall run with a breach, a lower broken stretch, and a rubble field in front
  "fort-tower": { kind: "ruin", w: 104, d: 107, h: 155 },
  "fort-wall": { kind: "ruin", w: 286, d: 66, h: 95 },
  "fort-wall-low": { kind: "ruin", w: 187, d: 63, h: 55 },
  rubble: { kind: "ruin", w: 252, d: 105, h: 31 },
  // mossy boulders (west, south: a near-lane prop), a big rock outcrop by the dead trees (east, deep north), flat stones
  "moss-cluster": { kind: "moss", w: 74, d: 50, h: 31 },
  "moss-outcrop": { kind: "moss", w: 248, d: 83, h: 70 },
  "moss-flat": { kind: "moss", w: 77, d: 50, h: 10 },
  // the middle: three neutral banners on dark poles along each lane edge (82 u: under the 91 u Arrow Tower, review 1)
  banner: { kind: "banner", w: 44, d: 8, h: 82 },
  // the middle: a ring of standing stones ~250 u across in the deep north grass, stones 60-90 u, one fallen
  "slab-a": { kind: "slab", w: 34, d: 25, h: 85 },
  "slab-b": { kind: "slab", w: 34, d: 25, h: 72 },
  "slab-c": { kind: "slab", w: 29, d: 24, h: 62 },
  "slab-fallen": { kind: "slab", w: 64, d: 36, h: 19 },
  // east field, deep north grass: a stand of upright dead trees (150-250 u), bare branches read from above
  "tree-a": { kind: "tree", w: 127, d: 103, h: 220 },
  "tree-b": { kind: "tree", w: 91, d: 91, h: 190 },
  "tree-c": { kind: "tree", w: 69, d: 88, h: 160 },
} as const satisfies Record<string, Sprite>;
export type SpriteId = keyof typeof SPRITES;

/** One placed landmark: its sprite, its foot (world x, y) and whether it is drawn mirrored left-right. The table flips
 *  nothing: a mirrored sprite's baked shadow would fall toward the sun (the rig's sun is west); variety comes from the
 *  variants. */
export type Landmark = { id: SpriteId; x: number; y: number; flip: boolean };

const N_STONE_Y = 300, S_STONE_Y = 745;
const stone = (x: number, side: "N" | "S", v: number): Landmark =>
  ({ id: (["stone-a", "stone-b", "stone-c"] as const)[v], x, y: side === "N" ? N_STONE_Y - 8 * v : S_STONE_Y + 10 * v, flip: false });
const at = (id: SpriteId, x: number, y: number): Landmark => ({ id, x, y, flip: false });

/** The deep-grass set pieces (review 1): north feet y 30-250 for anything taller than a near-lane prop. */
export const DEEP_NORTH = { y0: 30, y1: 250 }, DEEP_SOUTH_Y = 880, NEAR_LANE_H = 45;
/** Set-piece caps: a group spans 600-900 u in x; pieces <= 200 u tall (trees 150-250), footprints <= 300 x 150. */
export const GROUP_SPAN = [600, 900] as const, PIECE_H = 200, TREE_H = [150, 250] as const, FOOT = { w: 300, d: 150 };

/** Seven standing stones in a ring ~250 u across north of the lane at the middle (one fallen), feet on an ellipse. */
export const RING = { x: MID_X, y: 140, rx: 125, ry: 70 };
const ring: Landmark[] = (["slab-a", "slab-c", "slab-b", "slab-fallen", "slab-a", "slab-b", "slab-c"] as const).map((id, i) => {
  const a = -Math.PI / 2 + (i * 2 * Math.PI) / 7;
  return at(id, Math.round(RING.x + RING.rx * Math.cos(a)), Math.round(RING.y + RING.ry * Math.sin(a)));
});
/** The middle banners: three per lane edge, the same sprite, at MID_X and MID_X +- BANNER_STEP. */
export const BANNER_STEP = 160, BANNER_Y = [300, 762] as const;

/** The table (x order). Roadside stones every ~650 u alternating north/south, jittered +-80 u from a fixed seed (baked
 *  in here: no rng at runtime); none within MID_CLEAR of the middle. */
export const LANDMARKS: readonly Landmark[] = ([
  stone(1325, "N", 0), stone(1979, "S", 1), stone(2644, "N", 2), stone(3322, "S", 0),
  // screen 2, west field: the ruined fort (deep north), mossy boulders (south, low)
  at("fort-wall", 3470, 215), at("fort-tower", 3700, 190), at("fort-wall-low", 3895, 222), at("rubble", 3700, 275),
  stone(3980, "S", 1), at("moss-cluster", 4200, 760), stone(4607, "S", 2),
  stone(5219, "N", 0),
  // screen 3, the middle: three banners along each lane edge and the ring of standing stones
  ...ring, ...[-1, 0, 1].flatMap((k) => BANNER_Y.map((y) => at("banner", MID_X + k * BANNER_STEP, y))),
  stone(7174, "S", 0), stone(7739, "N", 1), at("moss-flat", 7900, 770),
  // screen 4, east field: a stand of four dead trees and a rock outcrop (deep north)
  at("tree-c", 8230, 235), at("tree-a", 8380, 190), at("tree-b", 8560, 140), at("tree-c", 8680, 230),
  at("moss-outcrop", 8860, 215),
  stone(8479, "S", 2), stone(9330, "S", 0), stone(9900, "N", 1), stone(10341, "S", 2),
] as Landmark[]).sort((a, b) => a.x - b.x);

/** The widest drawn sprite and the farthest a foot sits from its image's left edge (world units): the cull's margin. */
export const MAX_W = 460;

/** A landmark's ground footprint (x0, x1, y0, y1) and, for the south side, how far up the screen it covers. */
export function footprint(l: Landmark): { x0: number; x1: number; y0: number; y1: number; cover: number } {
  const s = SPRITES[l.id];
  return { x0: l.x - s.w / 2, x1: l.x + s.w / 2, y0: l.y - s.d / 2, y1: l.y + s.d / 2, cover: l.y - s.d / 2 - TILT_COVER * s.h };
}

/** Where a sprite's image lands, from the atlas (castleLandmarks.ts): the foot `ax`, `ay` px inside a `w` x `h` px
 *  image drawn at `ppu` px a game unit. */
export type AtlasEntry = { x: number; y: number; w: number; h: number; ax: number; ay: number; ppu: number };

/** Each landmark's drawn rectangle (world units), in LANDMARKS order, from the atlas: made once at load. */
export function drawRects(atlas: Record<string, AtlasEntry>, list: readonly Landmark[] = LANDMARKS): Float32Array {
  const out = new Float32Array(list.length * 4);
  list.forEach((l, i) => {
    const a = atlas[l.id];
    if (!a) return;
    const x0 = l.flip ? l.x - (a.w - a.ax) / a.ppu : l.x - a.ax / a.ppu;
    out.set([x0, l.y - a.ay / a.ppu, a.w / a.ppu, a.h / a.ppu], i * 4);
  });
  return out;
}

/** The first and one past the last index of `rects` (x-sorted table) that overlap world x0..x1, y0..y1: a scan with
 *  no allocation (`out` is reused; its length stays within the table's). */
export function visibleRange(rects: Float32Array, x0: number, x1: number, y0: number, y1: number, out: number[], maxW = MAX_W): number[] {
  out.length = 0;
  const n = rects.length / 4;
  for (let i = 0; i < n; i++) {
    const rx = rects[i * 4], ry = rects[i * 4 + 1], rw = rects[i * 4 + 2], rh = rects[i * 4 + 3];
    if (rx - maxW > x1) break; // the table is in x order by foot, and no sprite is wider than maxW
    if (rx + rw < x0 || rx > x1 || rw === 0 || ry > y1 || ry + rh < y0) continue;
    out.push(i);
  }
  return out;
}

/** Sorts `idx` (landmark indices) back to front by foot y, in place (insertion sort: a handful a frame, no allocation). */
export function backToFront(idx: number[], list: readonly Landmark[] = LANDMARKS): number[] {
  for (let i = 1; i < idx.length; i++) {
    const v = idx[i], y = list[v].y;
    let j = i - 1;
    while (j >= 0 && list[idx[j]].y > y) { idx[j + 1] = idx[j]; j--; }
    idx[j + 1] = v;
  }
  return idx;
}

// ------------------------------------------------------------------------------------------------ the landscape border
// Follow-up to plan docs/feedback-2026-12-13.md step 11 (owner: the follow camera never clamps and keeps the character
// centred; an unreachable landscape buffer means the world edge never shows). The grass already fills every visible x
// (castle.ts draws it over the view, not the map), so the border has no seam; these pieces make it read as wild land
// beyond the build fields, not an empty lawn. Off the map: no unit, building or click ever reaches them (the server
// keeps everything inside 0..W). Fixed at load from a hash (no rng, no per-frame work); culled with the table.

/** Border width each side (world units): at least half the widest supported view (castleCamera SUPPORTED_WINDOWS:
 *  a phone held sideways shows ~5 100 u, a 3440 x 1440 ultrawide ~3 000), so neither end of the world ever shows. */
export const BORDER = 2700;
/** Border pieces stay this far off the map (footprint), clear of the build fields' edge at x 30 / W - 30. */
export const BORDER_GAP = 60;
/** The border's grid: a column every BORDER_STEP u outward, BORDER_ROWS foot rows down the full height. */
export const BORDER_STEP = 210, BORDER_ROWS = [150, 380, 640, 900] as const;

const h01 = (a: number, b: number) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
/** What grows out there, by weight: dead trees most, then boulders, stones, and now and then rubble. */
const BORDER_POOL: readonly [SpriteId, number][] = [["tree-a", 3], ["tree-b", 3], ["tree-c", 3], ["moss-outcrop", 2],
  ["moss-cluster", 2], ["moss-flat", 1], ["stone-a", 1], ["stone-b", 1], ["stone-c", 1], ["rubble", 1]];
const POOL_SUM = BORDER_POOL.reduce((a, [, w]) => a + w, 0);
function pick(r: number): SpriteId {
  let t = r * POOL_SUM;
  for (const [id, w] of BORDER_POOL) if ((t -= w) < 0) return id;
  return BORDER_POOL[0][0];
}

/** One side's border pieces: side -1 = west of x 0, +1 = east of `w`. A jittered grid, about 60% filled, out to
 *  BORDER + MAX_W (a piece just past the cull still overlaps the view's last column). */
export function borderLandmarks(side: -1 | 1, w = MAP_W, h = MAP_H, border = BORDER): Landmark[] {
  const out: Landmark[] = [];
  const seed = side < 0 ? 11 : 29;
  for (let c = 0, d = 0; d < border + MAX_W; c++, d = c * BORDER_STEP) {
    for (let r = 0; r < BORDER_ROWS.length; r++) {
      if (h01(seed + c, r * 7 + 3) < 0.4) continue;
      const id = pick(h01(seed + c * 3, r + 17));
      const sp = SPRITES[id];
      const off = BORDER_GAP + sp.w / 2 + d + h01(seed + c, r + 5) * (BORDER_STEP - 40);
      const y = Math.round(Math.min(h - sp.d, Math.max(sp.d + TILT_COVER * sp.h, BORDER_ROWS[r] + (h01(seed + r, c + 9) - 0.5) * 140)));
      out.push({ id, x: Math.round(side < 0 ? -off : w + off), y, flip: false });
    }
  }
  return out;
}

/** Everything drawn: the border both sides and the in-map table, in x order (the cull walks it). */
export const ALL_LANDMARKS: readonly Landmark[] = [...borderLandmarks(-1), ...LANDMARKS, ...borderLandmarks(1)].sort((a, b) => a.x - b.x);
