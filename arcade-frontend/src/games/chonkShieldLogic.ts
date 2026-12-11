// Chonk Sticks' spawn shield (owner 2026-12-11: "invincible for 5 seconds after spawning or until taking a non-shop
// action"). The server sends `sh` = seconds of shield left (0.1 s steps, 0 = none, tech C3); the ring shows it as a
// countdown arc and is gone the snapshot it breaks (moving or throwing). Drawn with plain arc calls: no per-frame
// allocations, a few canvas calls per shielded chonk (tech C2).

/** The server's SHIELD (chonk.py): a fresh shield's length in seconds. */
export const SHIELD_S = 5;
export const SHIELD_COLOR = "#8fd3f4";
const TOP = -Math.PI / 2;

/** How much of the shield is left, 0..1 (0 for a missing or non-number `sh`, e.g. an old server's boolean). */
export function shieldLeft(sh: unknown): number {
  return typeof sh === "number" && sh > 0 ? Math.min(1, sh / SHIELD_S) : 0;
}

/** The subset of the canvas the ring needs (so tests can count the calls). */
export type RingCtx = Pick<CanvasRenderingContext2D, "beginPath" | "arc" | "stroke" | "strokeStyle" | "lineWidth" | "globalAlpha">;

/** A faint full ring plus the bright countdown arc (clockwise from the top, shrinking as the shield runs out). */
export function drawShield(g2: RingCtx, x: number, y: number, R: number, sh: unknown): void {
  const left = shieldLeft(sh);
  if (left <= 0) return;
  g2.strokeStyle = SHIELD_COLOR;
  g2.globalAlpha = 0.3;
  g2.lineWidth = 2;
  g2.beginPath(); g2.arc(x, y, R, 0, Math.PI * 2); g2.stroke();
  g2.globalAlpha = 1;
  g2.lineWidth = 4;
  g2.beginPath(); g2.arc(x, y, R, TOP, TOP + left * Math.PI * 2); g2.stroke();
  g2.lineWidth = 2;
}
