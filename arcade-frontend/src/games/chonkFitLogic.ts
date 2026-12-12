// Chonk Sticks' map fit (owner 2026-12-12: "we need to use the whole screen - not just a sliver. widen the map"). The
// map is drawn as large as fits in the play area between the HUD bars (canvas = play area: hud.ts), centred, never
// cropped or stretched; whatever is left over (<= 10% at 2.66:1) is drawn as scenery (chonkTerrain.ts).
import type { Fit } from "../util";

/** Shared HUD sizes the play area is measured from (hud.ts TOP_H, commandBarLogic BAR_H, the page's site header). */
export const SITE_HEADER_H = 50.75, HUD_TOP_H = 40, HUD_BOTTOM_H = 194;

export type Box = { x: number; y: number; w: number; h: number };

/** The map's on-screen rect in a cw x ch canvas for a ww x wh world: scale, offset, the drawn box, and the share of the
 *  play area left over (0 = the map fills it). No margin: the scenery frames the map. */
export function chonkFit(cw: number, ch: number, ww: number, wh: number): Fit & { box: Box; letterbox: number } {
  const s = Math.max(0.01, Math.min(cw / ww, ch / wh));
  const w = ww * s, h = wh * s, ox = (cw - w) / 2, oy = (ch - h) / 2;
  return { s, ox, oy, box: { x: ox, y: oy, w, h }, letterbox: cw * ch > 0 ? 1 - (w * h) / (cw * ch) : 0 };
}

/** The play area (canvas) at a window of winW x winH with the shared HUD. */
export function playArea(winW: number, winH: number): [number, number] {
  return [winW, winH - SITE_HEADER_H - HUD_TOP_H - HUD_BOTTOM_H];
}
