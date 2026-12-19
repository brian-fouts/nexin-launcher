// Een's card atlas (docs/art/een.md "Atlas", tech F3): one 2048 x 1024 image of 58 frames of 136 x 204 (a 132 x 200
// card with a 2 px transparent gutter), baked by tools/een-cards. Keys are the engine's face codes. Pure: no DOM, no
// three.js, so the table client (step 5) and the card gallery share it and vitest checks it.

export const ATLAS_JSON = "/sprites/een/cards.json";
export const COLOURS = ["g", "a", "j", "m"] as const; // garnet, amber, jade, amethyst: the fixed order everywhere
export type Colour = (typeof COLOURS)[number];
export const VALUES = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "S", "R", "D2"] as const;
export const FRAME_W = 136, FRAME_H = 204, CARD_W = 132, CARD_H = 200, PAD = 2, ATLAS_W = 2048, ATLAS_H = 1024;
/** The share of a card's width a fanned hand always leaves showing: the 32 px corner index strip of 132. */
export const INDEX_STRIP = 32 / CARD_W;

export interface Rect { x: number; y: number; w: number; h: number }
export interface Atlas {
  image: string; width: number; height: number;
  card: { w: number; h: number; pad: number; radius: number };
  frames: Record<string, Rect>;
  emblems: Record<Colour, Rect>;
  table: { image: string; size: number };
  colors: Record<Colour, { name: string; field: string }>;
}

/** Every frame key with its grid cell: rows 0-3 = the colours (0-9, S, R, D2, then that colour's "Wild as"), row 4 =
 *  the Wild and the back. 58 in all. */
export function frameCells(): [string, number, number][] {
  const out: [string, number, number][] = [];
  COLOURS.forEach((c, row) => {
    VALUES.forEach((v, col) => out.push([`${c}${v}`, col, row]));
    out.push([`w_${c}`, 13, row]);
  });
  out.push(["w", 0, 4], ["back", 1, 4]);
  return out;
}
export const ALL_KEYS: readonly string[] = frameCells().map(([k]) => k);

/** UVs of a frame's card (gutter excluded) for a texture with flipY (v = 1 at the image top): [u0, v0, u1, v1] with
 *  (u0, v0) the card's bottom-left. */
export function cardUv(a: Pick<Atlas, "width" | "height" | "frames">, key: string, out: number[] = [0, 0, 0, 0]): number[] {
  const f = a.frames[key] ?? a.frames.back;
  out[0] = (f.x + PAD) / a.width;
  out[1] = 1 - (f.y + f.h - PAD) / a.height;
  out[2] = (f.x + f.w - PAD) / a.width;
  out[3] = 1 - (f.y + PAD) / a.height;
  return out;
}

export interface Placed { key: string; x: number; y: number; rot: number; h: number; dim: number; grey?: number }

/** A hand fanned along a line: n cards of height h centred on cx with their bottoms at `by` (y down). Overlap never
 *  hides more than the index strip: the step is at least INDEX_STRIP of a card width, at most 62% of it, and the hand
 *  fits `maxW` when it can. Raised cards lift 15% of the card height; the others are dimmed to 60% brightness. */
export function fanLayout(keys: readonly string[], cx: number, by: number, h: number, maxW: number,
  raised: (i: number) => boolean = () => true): Placed[] {
  const n = keys.length, w = (h * CARD_W) / CARD_H;
  const step = n > 1 ? Math.min(w * 0.62, Math.max(w * INDEX_STRIP, (maxW - w) / (n - 1))) : 0;
  return keys.map((key, i) => {
    const t = i - (n - 1) / 2, up = raised(i);
    return { key, x: cx + t * step, y: by - h / 2 - (up ? h * 0.15 : 0) + Math.abs(t) * 0.5, rot: t * 0.012, h, dim: up ? 1 : 0.6 };
  });
}

/** Fixed small turns for the discard's last cards (-8..+8 degrees), so the pile looks thrown, never re-rolled. */
export const DISCARD_TURNS = [-0.1, 0.07, -0.03, 0.12, -0.06];
