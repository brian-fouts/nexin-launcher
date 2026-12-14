// The grappling hook (inventory plan step 7 F, docs/art/chonk-sticks.md): a small baked iron grapnel on a pale hemp
// rope, not the meat hook's chain. Flying out: the grapnel crown first at about a hand's height, the rope hanging in a
// sag from the caster's hand. Bitten (a Wall, the fountain's rim): lodged there (chonkWall / chonkFountain draw it), the
// rope taut and straight while it pulls the caster in. A miss: it comes back low, dragging, the rope slack.
// No rings, sparks or trails (the brief): the bite's dust/chips are chonkFountain's, the Wall's shudder chonkWall's.
import { TAN } from "./chonkFountainLogic";
import { GRAPNEL_EYE, GRAPNEL_FLY_H, GRAPNEL_FRAME, ROPE_HAND, grapnelSprite, ropePoints, ropeSag } from "./chonkItemsLogic";

let img: HTMLImageElement | null = null;
function grapnelImg(): HTMLImageElement | null {
  if (!img) {
    if (typeof Image === "undefined") return null;
    img = new Image(); img.src = `/sprites/chonk-sticks/${grapnelSprite}`;
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}
export const preloadGrapnel = () => void grapnelImg();

/** The grapnel with its crown at (x, y) (screen-space map units, height already applied), heading `a` (radians). */
export function drawGrapnel(g2: CanvasRenderingContext2D, x: number, y: number, a: number) {
  const im = grapnelImg();
  if (!im) return;
  const F = GRAPNEL_FRAME;
  g2.save(); g2.translate(x, y); g2.rotate(a);
  g2.drawImage(im, F.x0, F.y0, F.w, F.h); // (baked at GRAPNEL_SCALE px a unit, drawn back at the frame's size)
  g2.restore();
}

/** Where the rope ties on: the grapnel's eye, GRAPNEL_EYE behind its crown at (x, y) heading `a`. */
export const grapnelEye = (x: number, y: number, a: number): [number, number] => [x - Math.cos(a) * GRAPNEL_EYE, y - Math.sin(a) * GRAPNEL_EYE];

const PTS: number[] = [];
/** A hemp rope along the points: a dark edge, the pale tan body, and a lighter twist laid along it. */
export function drawRope(g2: CanvasRenderingContext2D, pts: readonly number[]) {
  if (pts.length < 4) return;
  g2.save();
  g2.lineCap = "round"; g2.lineJoin = "round";
  g2.beginPath(); g2.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) g2.lineTo(pts[i], pts[i + 1]);
  g2.strokeStyle = "rgba(48, 36, 22, 0.85)"; g2.lineWidth = 3.4; g2.stroke();
  g2.strokeStyle = "#a4875a"; g2.lineWidth = 2.3; g2.stroke();
  g2.setLineDash([1.3, 2.1]); g2.strokeStyle = "#d1b98a"; g2.lineWidth = 1.1; g2.stroke(); // the lay of the strands
  g2.restore();
}

/** A rope from the caster's hand at (cx, cy) to a point at (x, y, h), sagging per `st` (f: flying, p: pulling, b: back). */
export function ropeTo(g2: CanvasRenderingContext2D, cx: number, cy: number, x: number, y: number, h: number, st: "f" | "p" | "b") {
  const len = Math.hypot(x - cx, y - cy);
  drawRope(g2, ropePoints(cx, cy, ROPE_HAND, x, y, h, ropeSag(st, len), TAN, 14, PTS));
}

/** The grapnels in the air (flying out or coming back after a miss) and their ropes. Lodged ones are drawn where they
 *  bit (chonkWall, chonkFountain); their taut ropes by `ropeTo(..., "p")` from chonk.ts. */
export function drawFlyingGrapples(g2: CanvasRenderingContext2D, rows: readonly any[] | null | undefined,
  pos: Map<string, { x: number; y: number }>) {
  if (!rows) return;
  for (const r of rows) {
    const st = r[3];
    if (st !== "f" && st !== "b") continue;
    const o = pos.get(r[0]);
    if (!o) continue;
    const x = r[1], y = r[2], h = st === "f" ? GRAPNEL_FLY_H : 2; // back: dragged low over the ground
    const a = Math.atan2(y - o.y, x - o.x); // crown away from the caster (out and back alike: it's pulled by its eye)
    ropeTo(g2, o.x, o.y, x - Math.cos(a) * GRAPNEL_EYE, y - Math.sin(a) * GRAPNEL_EYE, h, st);
    drawGrapnel(g2, x, y - h * TAN, a);
  }
}
