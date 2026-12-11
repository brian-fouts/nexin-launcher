// Flying arrows (owner 2026-12-11: "the archer attack animation in castle fight is shooting lasers instead of
// arrows"). A pierce shot used to be a 160 ms line from bow to target. Now it is an arrow, with a shaft, an iron head
// and fletching, that flies from the shooter to the target on a shallow arc and points along its path. Everything is
// in world px (the canvas is already in world space when these are drawn).

/** One arrow in flight, from the shooter (x, y) to the target (x2, y2). */
export interface Arrow { x: number; y: number; x2: number; y2: number; t0: number; life: number }

/** The weapons (castle.py shot `a`) drawn as arrows. Magic stays a bolt, siege a boulder/line, fire a breath. */
export const ARROW_WEAPONS = new Set(["pierce"]);

export const ARROW_SPEED = 0.9; // world px per ms
export const ARROW_MIN_MS = 120; // a point-blank shot is still seen in flight
export const ARROW_MAX_MS = 500;
export const ARROW_ARC = 0.12; // peak height of the arc, as a fraction of the distance
export const ARROW_LEN = 18; // world px, tip to nock

/** How long an arrow flies from (x, y) to (x2, y2), ms. */
export function arrowLife(x: number, y: number, x2: number, y2: number): number {
  return Math.min(ARROW_MAX_MS, Math.max(ARROW_MIN_MS, Math.hypot(x2 - x, y2 - y) / ARROW_SPEED));
}

export function newArrow(x: number, y: number, x2: number, y2: number, now: number): Arrow {
  return { x, y, x2, y2, t0: now, life: arrowLife(x, y, x2, y2) };
}

/** Where the arrow's tip is at `now` and which way it points (radians, canvas angle), or null once it has landed. */
export function arrowPose(a: Arrow, now: number): { x: number; y: number; angle: number } | null {
  const p = (now - a.t0) / a.life;
  if (p >= 1) return null;
  const q = Math.max(0, p);
  const dx = a.x2 - a.x, dy = a.y2 - a.y;
  const h = ARROW_ARC * Math.hypot(dx, dy); // the arc lifts the arrow up the screen (-y), most at mid-flight
  return {
    x: a.x + dx * q,
    y: a.y + dy * q - h * 4 * q * (1 - q),
    angle: Math.atan2(dy - h * 4 * (1 - 2 * q), dx),
  };
}

/** Draw the arrows in flight and drop the ones that landed. */
export function drawArrows(g2: CanvasRenderingContext2D, list: Arrow[], now: number) {
  for (let i = list.length - 1; i >= 0; i--) {
    const pose = arrowPose(list[i], now);
    if (!pose) { list.splice(i, 1); continue; }
    g2.save();
    g2.translate(pose.x, pose.y);
    g2.rotate(pose.angle);
    const L = ARROW_LEN;
    // shaft: a dark edge under the wood so it reads on grass and cobbles
    g2.lineCap = "round";
    g2.strokeStyle = "rgba(0,0,0,.55)"; g2.lineWidth = 3;
    g2.beginPath(); g2.moveTo(-L, 0); g2.lineTo(-3, 0); g2.stroke();
    g2.strokeStyle = "#a0703c"; g2.lineWidth = 1.6;
    g2.beginPath(); g2.moveTo(-L, 0); g2.lineTo(-3, 0); g2.stroke();
    // iron head
    g2.fillStyle = "#ced4da"; g2.strokeStyle = "rgba(0,0,0,.6)"; g2.lineWidth = 0.8;
    g2.beginPath(); g2.moveTo(2, 0); g2.lineTo(-4, -2.6); g2.lineTo(-4, 2.6); g2.closePath(); g2.fill(); g2.stroke();
    // fletching: two vanes at the nock
    g2.fillStyle = "#f8f9fa";
    g2.beginPath(); g2.moveTo(-L + 5, 0); g2.lineTo(-L - 1, -3); g2.lineTo(-L + 1, 0); g2.lineTo(-L - 1, 3); g2.closePath(); g2.fill();
    g2.restore();
  }
}
