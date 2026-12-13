// Chonk Sticks' score header ("Left bank N  N Right bank", "first to N"). The header is canvas text; the kill feed is
// on the HUD's top-bar message line (hud.ts), never over the river (owner 2026-12-13: play area stays clear).

/** The header's lines (canvas px from the canvas top): baselines and font sizes. */
export const HEADER = { scoreY: 28, scorePx: 20, limitY: 48, limitPx: 12, halfW: 170 } as const;
/** The header's lowest pixel (canvas px): the "first to" line's descent plus its outline. */
export const HEADER_BOTTOM = HEADER.limitY + Math.ceil(HEADER.limitPx / 4) + 2;

/** The header's box in stage px for a canvas `cw` wide that starts `topH` below the stage top. */
export function headerBox(cw: number, topH: number) {
  return { x0: cw / 2 - HEADER.halfW, y0: topH + HEADER.scoreY - HEADER.scorePx, x1: cw / 2 + HEADER.halfW, y1: topH + HEADER_BOTTOM };
}
