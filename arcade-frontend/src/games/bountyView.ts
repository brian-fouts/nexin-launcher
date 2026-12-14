// Bounty Hunters' view (owner rule: no unused screen space, game views fill the screen). The whole arena is drawn as
// large as fits the play area (canvas between the fixed HUD bars), centred, never cropped or stretched; the world rect
// the canvas shows past the arena is drawn as scenery (bountyArt drawSurround), so no blank pillarbox bars remain.
import type { Fit } from "../util";

export type Rect = { x: number; y: number; w: number; h: number };

/** Contain-fit of a ww x wh arena in a cw x ch canvas (no margin) plus `view`: the world rect the canvas shows. */
export function bountyView(cw: number, ch: number, ww: number, wh: number): Fit & { view: Rect } {
  const s = Math.max(0.01, Math.min(cw / ww, ch / wh));
  const ox = (cw - ww * s) / 2, oy = (ch - wh * s) / 2;
  return { s, ox, oy, view: { x: -ox / s, y: -oy / s, w: cw / s, h: ch / s } };
}
