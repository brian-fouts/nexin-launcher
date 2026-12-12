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

/** A world-space box (x0 < x1, y0 < y1). */
export type Box = { x0: number; y0: number; x1: number; y1: number };
/** One label in a stack: its text width and font size (world px). */
export type Tag = { w: number; px: number };
/** Where each label of a stack goes: center x and text baseline y (world), and whether it sits above the head. */
export type Stack = { up: boolean; at: { x: number; y: number }[] };

/** The box a label covers when drawn centered at x with its baseline at y (text ascent ~ px, descent ~ px/4). */
export function tagBox(t: Tag, x: number, y: number): Box {
  return { x0: x - t.w / 2, y0: y - t.px, x1: x + t.w / 2, y1: y + t.px / 4 };
}

export function overlaps(a: Box, b: Box): boolean {
  return a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
}

/** A label's center x kept fully inside the view (4 px margin); a label wider than the view sits in its middle. */
export function keepX(cx: number, w: number, view: Box): number {
  const lo = view.x0 + w / 2 + 4, hi = view.x1 - w / 2 - 4;
  return lo > hi ? (view.x0 + view.x1) / 2 : Math.min(hi, Math.max(lo, cx));
}

/** The labels over your chonk in one fixed order from the body out (owner feedback: at the stall the name, "U: shop"
 *  and "+100g team" overlapped and ran into the left team list at 1280x720): tags[0] is the name, then the cue, then
 *  the gold floats. Stacked up from `nameY` (the name's baseline over the head); if that leaves the view or touches an
 *  `avoid` box (the team lists, the score header), stacked down from `feetY` instead; if both clash, the side with
 *  fewer clashes, shifted back inside the view. Every x is kept inside the view. Labels never overlap each other. */
export function labelStack(cx: number, nameY: number, feetY: number, tags: Tag[], view: Box, avoid: Box[], gap = 3): Stack {
  const place = (up: boolean) => {
    const at: { x: number; y: number }[] = [];
    let y = up ? nameY : feetY + (tags[0]?.px ?? 0);
    tags.forEach((t, i) => {
      if (i > 0) y += up ? -(tags[i - 1].px / 4 + gap + t.px) : tags[i - 1].px / 4 + gap + t.px;
      at.push({ x: keepX(cx, t.w, view), y });
    });
    return at;
  };
  const clashes = (at: { x: number; y: number }[]) => at.reduce((n, p, i) => {
    const b = tagBox(tags[i], p.x, p.y);
    return n + (b.y0 < view.y0 || b.y1 > view.y1 ? 1 : 0) + avoid.filter((a) => overlaps(a, b)).length;
  }, 0);
  const above = place(true);
  const nUp = clashes(above);
  if (nUp === 0) return { up: true, at: above };
  const below = place(false);
  const nDown = clashes(below);
  const up = nUp <= nDown;
  const at = up ? above : below;
  if (at.length) { // shift the whole stack back inside the view (top and bottom)
    const top = Math.min(...at.map((p, i) => tagBox(tags[i], p.x, p.y).y0));
    const bot = Math.max(...at.map((p, i) => tagBox(tags[i], p.x, p.y).y1));
    const dy = top < view.y0 ? view.y0 - top : bot > view.y1 ? view.y1 - bot : 0;
    for (const p of at) p.y += dy;
  }
  return { up, at };
}

/** Screen box -> world box for the fit (s, ox, oy). */
export function toWorldBox(b: Box, s: number, ox: number, oy: number): Box {
  return { x0: (b.x0 - ox) / s, y0: (b.y0 - oy) / s, x1: (b.x1 - ox) / s, y1: (b.y1 - oy) / s };
}
