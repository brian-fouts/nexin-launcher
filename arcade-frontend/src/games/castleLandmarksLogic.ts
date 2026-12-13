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

export const SPRITES = {
  // roadside stones: knee to waist of an 80 u Orc Grunt (h 25-45): three variants, one leaning, one half-sunk
  "stone-a": { kind: "stone", w: 34, d: 32, h: 31 },
  "stone-b": { kind: "stone", w: 45, d: 46, h: 25 },
  "stone-c": { kind: "stone", w: 33, d: 34, h: 26 },
  // west field: a ruined watchtower stump and a fallen wall section (each <= one cell 75 x 75, <= 100 tall)
  "ruin-tower": { kind: "ruin", w: 70, d: 62, h: 74 },
  "ruin-wall": { kind: "ruin", w: 69, d: 38, h: 34 },
  // mossy boulders (west, south), a long low outcrop (east, north), flat stones (east, south)
  "moss-cluster": { kind: "moss", w: 74, d: 50, h: 31 },
  "moss-outcrop": { kind: "moss", w: 148, d: 55, h: 36 },
  "moss-flat": { kind: "moss", w: 77, d: 50, h: 10 },
  // the middle: a neutral banner on a dark pole and standing stones 50-75 tall. The brief asks ~120 u AND visibly lower
  // than an Arrow Tower, but the Arrow Tower stands 91 u (bounds x TILE_UNITS): "lower than the tower" wins, 82 u
  banner: { kind: "banner", w: 44, d: 8, h: 82 },
  "slab-a": { kind: "slab", w: 26, d: 19, h: 63 },
  "slab-b": { kind: "slab", w: 28, d: 20, h: 51 },
  "slab-fallen": { kind: "slab", w: 53, d: 30, h: 16 },
  // east field: a bare dead tree with a cairn at its foot (the tallest landmark, north only)
  tree: { kind: "tree", w: 84, d: 80, h: 130 },
} as const satisfies Record<string, Sprite>;
export type SpriteId = keyof typeof SPRITES;

/** One placed landmark: its sprite, its foot (world x, y) and whether it is drawn mirrored left-right. The table flips
 *  nothing: a mirrored sprite's baked shadow would fall toward the sun (the rig's sun is west); variety comes from the
 *  variants. */
export type Landmark = { id: SpriteId; x: number; y: number; flip: boolean };

const N_STONE_Y = 300, S_STONE_Y = 745;
const stone = (x: number, side: "N" | "S", v: number): Landmark =>
  ({ id: (["stone-a", "stone-b", "stone-c"] as const)[v], x, y: side === "N" ? N_STONE_Y - 8 * v : S_STONE_Y + 10 * v, flip: false });

/** Five standing stones in a ring (diameter ~110) north of the lane at the middle, one fallen. */
const RING_R = 55, RING_Y = 170;
const ring: Landmark[] = (["slab-a", "slab-b", "slab-fallen", "slab-a", "slab-b"] as const).map((id, i) => {
  const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
  return { id, x: Math.round(MID_X + RING_R * Math.cos(a)), y: Math.round(RING_Y + RING_R * 0.55 * Math.sin(a)), flip: false };
});

/** The table (x order). Roadside stones every ~650 u alternating north/south, jittered +-80 u from a fixed seed (baked
 *  in here: no rng at runtime); none within MID_CLEAR of the middle. */
export const LANDMARKS: readonly Landmark[] = ([
  stone(1325, "N", 0), stone(1979, "S", 1), stone(2644, "N", 2), stone(3322, "S", 0),
  // screen 2, west field: the ruin (north) and the mossy boulders (south, low)
  { id: "ruin-tower", x: 3600, y: 205, flip: false }, { id: "ruin-wall", x: 3700, y: 250, flip: false },
  stone(3872, "N", 1), { id: "moss-cluster", x: 4200, y: 760, flip: false }, stone(4607, "S", 2),
  stone(5219, "N", 0),
  // screen 3, the middle: two banners flanking the lane at MID_X (same sprite, no flip) and the ring of stones
  ...ring, { id: "banner", x: MID_X, y: 300, flip: false }, { id: "banner", x: MID_X, y: 762, flip: false },
  stone(7174, "S", 0), stone(7739, "N", 1), { id: "moss-flat", x: 7900, y: 770, flip: false },
  // screen 4, east field: the dead tree and cairn, the outcrop (north)
  { id: "tree", x: 8400, y: 200, flip: false }, stone(8479, "S", 2), { id: "moss-outcrop", x: 9050, y: 250, flip: false },
  stone(9330, "S", 0), stone(9900, "N", 1), stone(10341, "S", 2),
] as Landmark[]).sort((a, b) => a.x - b.x);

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
export function visibleRange(rects: Float32Array, x0: number, x1: number, y0: number, y1: number, out: number[], maxW = 200): number[] {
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
