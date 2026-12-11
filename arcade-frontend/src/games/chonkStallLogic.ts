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

/** Where to draw the frame for the stall rect [x, y, w, h]: [dx, dy, dw, dh] in world px. */
export function stallPlace([x, y]: [number, number, number, number]): [number, number, number, number] {
  return [x + STALL_FRAME.x0, y + STALL_FRAME.y0, STALL_FRAME.w, STALL_FRAME.h];
}

/** Size of the "U: shop" cue over your stall (CTO step 1 review: 16 px). */
export const CUE_PX = 16;
/** The cue's center x, kept fully on the field: [textWidth/2 + 4, W - textWidth/2 - 4] (the stall hugs the edge). */
export function cueX(center: number, textWidth: number, fieldW: number): number {
  const lo = textWidth / 2 + 4, hi = fieldW - textWidth / 2 - 4;
  return lo > hi ? fieldW / 2 : Math.min(hi, Math.max(lo, center));
}
