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

/** Being pulled in (AD pass 2 round 1): the caster leans toward the anchor on the rope, feet skimming, no run cycle; when
 *  the pull ends it lands on its feet (`arrived`) and the grapnel is reeled in from the anchor to its hand (REEL s). */
export const PULL_EASE = 0.12, PULL_SKIM = 6, REEL = 0.4;
type Pull = { t0: number; ax: number; ay: number; seen: number };
type Reel = { o: string; ax: number; ay: number; t0: number };
export class GrapplePulls {
  private pulls = new Map<string, Pull>();
  private reels: Reel[] = [];
  /** Each pulled caster's pose this frame: facing the anchor, its height, its lean (0..1). */
  pose = new Map<string, { a: number; z: number; lean: number }>();
  /** The casters whose pull ended this frame (they land on their feet; their grapnel is reeled in). */
  arrived: string[] = [];
  private frame = 0;

  update(rows: readonly any[] | null | undefined, pos: Map<string, { x: number; y: number }>, now: number) {
    const f = ++this.frame;
    this.arrived.length = 0;
    this.pose.clear();
    if (rows) for (const r of rows) {
      if (r[3] !== "p") continue;
      let p = this.pulls.get(r[0]);
      if (!p) { p = { t0: now, ax: r[1], ay: r[2], seen: f }; this.pulls.set(r[0], p); }
      p.seen = f; p.ax = r[1]; p.ay = r[2];
      const o = pos.get(r[0]);
      if (!o) continue;
      const k = Math.min(1, (now - p.t0) / 1000 / PULL_EASE), e = k * k * (3 - 2 * k);
      this.pose.set(r[0], { a: Math.atan2(p.ay - o.y, p.ax - o.x), z: PULL_SKIM * e, lean: e });
    }
    for (const [o, p] of this.pulls) if (p.seen !== f) {
      this.pulls.delete(o); this.arrived.push(o);
      this.reels.push({ o, ax: p.ax, ay: p.ay, t0: now });
    }
    for (let i = this.reels.length - 1; i >= 0; i--) if (now - this.reels[i].t0 >= REEL * 1000) this.reels.splice(i, 1);
  }

  /** The grapnels being reeled in: from where they bit, dragged low to the caster's hand, the rope slack. */
  draw(g2: CanvasRenderingContext2D, pos: Map<string, { x: number; y: number }>, now: number) {
    for (const rl of this.reels) {
      const o = pos.get(rl.o);
      if (!o) continue;
      const k = Math.min(1, (now - rl.t0) / 1000 / REEL), e = k * (2 - k);
      const x = rl.ax + (o.x - rl.ax) * e, y = rl.ay + (o.y - rl.ay) * e, h = 18 * (1 - e) + 2 * e;
      if (Math.hypot(o.x - x, o.y - y) < 14) continue; // home
      const a = Math.atan2(y - o.y, x - o.x);
      ropeTo(g2, o.x, o.y, x - Math.cos(a) * GRAPNEL_EYE, y - Math.sin(a) * GRAPNEL_EYE, h, "b");
      drawGrapnel(g2, x, y - h * TAN, a);
    }
  }
}
