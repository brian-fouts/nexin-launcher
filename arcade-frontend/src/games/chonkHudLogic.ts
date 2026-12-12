// Chonk Sticks' score header ("Left bank N  N Right bank", "first to N") and where the kill feed goes so the toasts
// never cover it (owner feedback: kill toasts sat on the header). The header is canvas text; the toasts are the shared
// DOM stack (main.ts .toasts), moved down by the client's `toastTop`.

/** The header's lines (canvas px from the canvas top): baselines and font sizes. */
export const HEADER = { scoreY: 28, scorePx: 20, limitY: 48, limitPx: 12, halfW: 170 } as const;
/** The header's lowest pixel (canvas px): the "first to" line's descent plus its outline. */
export const HEADER_BOTTOM = HEADER.limitY + Math.ceil(HEADER.limitPx / 4) + 2;
export const TOAST_GAP = 8;

/** The kill feed's top in stage px: under the HUD's top bar (`topH`, the canvas starts there) and the header. */
export function toastTop(topH: number): number {
  return topH + HEADER_BOTTOM + TOAST_GAP;
}

/** The header's box in stage px for a canvas `cw` wide that starts `topH` below the stage top. */
export function headerBox(cw: number, topH: number) {
  return { x0: cw / 2 - HEADER.halfW, y0: topH + HEADER.scoreY - HEADER.scorePx, x1: cw / 2 + HEADER.halfW, y1: topH + HEADER_BOTTOM };
}
