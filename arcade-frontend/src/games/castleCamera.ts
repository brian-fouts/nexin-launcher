// Castle Squabble's scrolling camera (docs/arcade/castle-squabble.md "No vertical scroll"): every screen shows the
// map's full height across the whole canvas width (no bars; the server's `vw` is no longer a cap). It scrolls
// sideways only: Follow centres on your castle; Manual pans by arrows, screen edge or drag.
// Pure (tested); castle.ts draws with it.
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

/** px per world unit: the view always shows the map's full height H (owner 2026-12-09: "the map should not be
 *  vertically scrollable"), so y never scrolls; the width shown follows from the view's aspect. */
export const viewScale = (v: View, H: number) => v.h / H;

/** The view and its scale for a W x H map: the view always fills the canvas edge to edge (owner 2026-12-11: "expand
 *  the view port horizontally to fill the screen ... we should not have unused space"), showing the map's full height
 *  and as much width as the window's aspect gives. No pillarbox. Only a window wider than the whole map (aspect over
 *  W/H, about 4.8:1) zooms in to the map's width instead, cropping top and bottom equally, so it never shows bars. */
export function fitView(base: View, W: number, H: number): { v: View; s: number } {
  return { v: { ...base }, s: Math.max(viewScale(base, H), base.w / W) };
}

/** The transform drawing world point (cx, H/2) at the view's centre, after clamping the view inside the W x H map.
 *  The camera's y is pinned at H/2: the whole height is always on screen. */
export function cameraAt(cx: number, _cy: number, v: View, s: number, W: number, H: number): { cx: number; cy: number; f: Fit } {
  const [x] = clampCenter(cx, H / 2, v.w, v.h, W, H, s);
  const y = H / 2;
  return { cx: x, cy: y, f: { s, ox: v.left + v.w / 2 - x * s, oy: v.top + v.h / 2 - y * s } };
}

/** Manual's horizontal pan direction (-1, 0 or 1) from the arrow keys and the pointer at the view's left/right edge.
 *  Up/Down and the top/bottom edge do nothing: there is no vertical scroll. */
export function panDir(keys: Set<string>, mouse: { x: number; y: number }, v: View, dragging: boolean): number {
  let mx = 0;
  if (keys.has("ArrowLeft")) mx -= 1;
  if (keys.has("ArrowRight")) mx += 1;
  if (!dragging && mouse.x >= v.left && mouse.x <= v.left + v.w && mouse.y >= v.top && mouse.y <= v.top + v.h) {
    if (mouse.x < v.left + EDGE) mx -= 1; else if (mouse.x > v.left + v.w - EDGE) mx += 1;
  }
  return Math.max(-1, Math.min(1, mx));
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
