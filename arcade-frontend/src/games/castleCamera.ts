// Castle Squabble's scrolling camera (big map, docs/arcade/castle-squabble.md "Big map (owner, 2026-12-08)"): every
// screen shows exactly `vw` world units across (the server sends it), so a screen holds one castle or the middle.
// Follow centres on your castle; Manual pans by arrows, screen edge or drag. Pure (tested); castle.ts draws with it.
import type { Fit } from "../util";
import { clampCenter } from "./escapeCamera";

/** The side column a player's view leaves free, px: none (owner 2026-12-09: the old menu column left "a big blank space
 *  on the left side"; the scoreboard is a small HUD overlay now). The strip above (castle HP) and below (hint). */
export const SIDE = 0;
export const TOP = 60;
export const BOTTOM = 10;
/** Edge pan: the pointer this close to the view's edge pans in Manual (px). */
export const EDGE = 24;
/** Seconds without a hit on your castle before a new off-screen hit raises the alert; the alert clears after as long
 *  without one (or as soon as your castle is on screen). */
export const ALERT_QUIET = 10;

/** The play view on the canvas, px. */
export interface View { left: number; top: number; w: number; h: number }

/** The view for a `cw` x `ch` canvas: the full width (SIDE = 0). */
export function viewRect(cw: number, ch: number, team: number | null): View {
  const side = team == null ? 0 : SIDE;
  return { left: team === 0 ? side : 0, top: TOP, w: Math.max(1, cw - side), h: Math.max(1, ch - TOP - BOTTOM) };
}

/** px per world unit: exactly `vw` units across the view, at every canvas size (never more: no zoom-out). */
export const viewScale = (v: View, vw: number) => v.w / vw;

/** The transform drawing world point (cx, cy) at the view's centre, after clamping the view inside the W x H map. */
export function cameraAt(cx: number, cy: number, v: View, s: number, W: number, H: number): { cx: number; cy: number; f: Fit } {
  const [x, y] = clampCenter(cx, cy, v.w, v.h, W, H, s);
  return { cx: x, cy: y, f: { s, ox: v.left + v.w / 2 - x * s, oy: v.top + v.h / 2 - y * s } };
}

/** The world rectangle the view shows. */
export function visible(f: Fit, v: View) {
  return { x0: (v.left - f.ox) / f.s, y0: (v.top - f.oy) / f.s, x1: (v.left + v.w - f.ox) / f.s, y1: (v.top + v.h - f.oy) / f.s };
}

/** Follow's target: your castle (a spectator watches the middle). */
export function followTarget(g: { w: number; h: number; cx: number[]; cyy: number; me?: { tm: number } }): [number, number] {
  return g.me ? [g.cx[g.me.tm], g.cyy] : [g.w / 2, g.h / 2];
}

/** Is world point (x, y) (with radius r) inside the view? */
export function onScreen(f: Fit, v: View, x: number, y: number, r = 0): boolean {
  const b = visible(f, v);
  return x + r >= b.x0 && x - r <= b.x1 && y + r >= b.y0 && y - r <= b.y1;
}

/** Where the edge arrow for an off-screen world point sits (px, inset from the view's edge) and its angle (radians,
 *  0 = pointing right). */
export function edgeArrow(f: Fit, v: View, x: number, y: number, inset = 40): { x: number; y: number; angle: number } {
  const cx = v.left + v.w / 2, cy = v.top + v.h / 2;
  const dx = x * f.s + f.ox - cx, dy = y * f.s + f.oy - cy;
  const hw = v.w / 2 - inset, hh = v.h / 2 - inset;
  const k = Math.min(hw / Math.max(1e-6, Math.abs(dx)), hh / Math.max(1e-6, Math.abs(dy)), 1);
  return { x: cx + dx * k, y: cy + dy * k, angle: Math.atan2(dy, dx) };
}

/**
 * "Your castle is under attack!" (brief: surprise is intended, unreadable loss is not): a hit on your castle while
 * it's off-screen, after >= ALERT_QUIET s without one, raises it; it clears when your castle is on screen or after
 * ALERT_QUIET s with no hit. No warning before the first hit. Times in seconds.
 */
export class CastleAlert {
  private lastHit = -Infinity;
  active = false;

  hit(now: number, visibleNow: boolean) {
    if (!visibleNow && now - this.lastHit >= ALERT_QUIET) this.active = true;
    this.lastHit = now;
  }

  update(now: number, visibleNow: boolean) {
    if (visibleNow || now - this.lastHit >= ALERT_QUIET) this.active = false;
  }
}
