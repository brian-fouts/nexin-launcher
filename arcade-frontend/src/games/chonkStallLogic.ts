// Where the baked shop stall sprite goes (docs/art/chonk-shop.md Part A; frames baked by tools/stall-bake). Pure data,
// shared by the bake and the game so the drawn footprint always lands on the server's solid stall rect.

/** The baked frame covers this world rect, relative to the stall rect's top-left corner (world px; heights shown as
 *  they are by the orcs' tilted camera, so the awning rises above the rect). */
export const STALL_FRAME = { x0: -40, y0: -80, w: 116, h: 184 } as const;
/** Pixels per world unit in the baked frames. */
export const STALL_SCALE = 2.5;
/** The model's ground footprint in the frame (world units, left stall; the right one is its mirror). */
export const STALL_FOOT = { w: 36, h: 60 } as const;

/** Which baked frame to draw: tm 0 is the left bank, its counter faces +x; the lantern burns while you can shop. */
export function stallFrame(tm: number, lit: boolean): string {
  return `stall-${tm === 0 ? "left" : "right"}-${lit ? "on" : "off"}.png`;
}

/** How far the baked sprites' opaque pixels reach behind the counter (world units; measured from the PNGs' alpha: left
 *  frames from local x 38.0, right frames to local x 91.2, i.e. 2 and 15.2 behind the 40..76 footprint). The server's
 *  solid rect is the counter plus this (arcade-backend chonk.py STALL_BACK), its back on the map edge, so no part of
 *  the stall hangs off the map (step 5 review 3). */
export const STALL_BACK = 16;
export const STALL_OPAQUE = { left: [38.0, 101.6], right: [14.0, 91.2] } as const;

/** Where to draw the frame for the stall rect [x, y, w, h] of team `tm` (0 = left bank): [dx, dy, dw, dh] in world px.
 *  The model's 36 u counter sits at the rect's front (the river side); the back STALL_BACK units hold what the sprite
 *  draws behind it. */
export function stallPlace([x, y, w]: [number, number, number, number], tm = x <= 0 ? 0 : 1): [number, number, number, number] {
  const foot = tm === 0 ? x + w - STALL_FOOT.w : x;
  return [foot + STALL_FRAME.x0, y + STALL_FRAME.y0, STALL_FRAME.w, STALL_FRAME.h];
}

/** Size of the "U: shop" cue over your stall (CTO step 1 review: 16 px). */
export const CUE_PX = 16;
/** The cue's center x, kept fully on the field: [textWidth/2 + 4, W - textWidth/2 - 4] (the stall hugs the edge). */
export function cueX(center: number, textWidth: number, fieldW: number): number {
  const lo = textWidth / 2 + 4, hi = fieldW - textWidth / 2 - 4;
  return lo > hi ? fieldW / 2 : Math.min(hi, Math.max(lo, center));
}
