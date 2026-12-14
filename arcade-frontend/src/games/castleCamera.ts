// Castle Squabble's scrolling camera (docs/arcade/castle-squabble.md "No vertical scroll"): every screen shows the
// map's full height across the whole canvas width (no bars; the server's `vw` is no longer a cap). It scrolls
// sideways only: Follow centres on your castle (never clamped: a landscape border shows past the map's ends); Manual
// pans by arrows, screen edge or drag, stopping only where the map would leave the screen.
// Pure (tested); castle.ts draws with it.
import type { Fit } from "../util";
import { TOP_H } from "./hud";
import { BAR_H } from "./commandBarLogic";
import { spriteSize } from "./castleLook";

/** The side column a player's view leaves free, px: none (owner 2026-12-09: the old menu column left "a big blank space
 *  on the left side"). No strips above or below either (owner 2026-12-13): castle HP, clock and the build hint moved
 *  into the HUD (goal plaque, hint row), so the map fills the whole canvas. */
export const SIDE = 0;
export const TOP = 0;
export const BOTTOM = 0;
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

/** The transform drawing world point (cx, H/2) at the view's centre. Never clamped (owner: the follow camera keeps
 *  the character centred, the world edge never shows: the landscape border, castleLandmarksLogic BORDER, fills the
 *  view past the map's ends). Manual pan is bounded by panBoundX. The camera's y is pinned at H/2: the whole height is
 *  always on screen. */
export function cameraAt(cx: number, _cy: number, v: View, s: number, _W: number, H: number): { cx: number; cy: number; f: Fit } {
  const y = H / 2;
  return { cx, cy: y, f: { s, ox: v.left + v.w / 2 - cx * s, oy: v.top + v.h / 2 - y * s } };
}

/** The windows (CSS px) the landscape border is sized for: laptops to a 3440 x 1440 ultrawide, tablets and a phone
 *  held sideways. The play view is the window less the HUD's top bar and command bar (hud.ts: they never resize). */
export const SUPPORTED_WINDOWS: readonly [number, number][] = [[1280, 720], [1366, 768], [1512, 860], [1920, 1080],
  [1024, 768], [1600, 1200], [2560, 1080], [1280, 600], [2560, 1440], [3440, 1440], [810, 1080], [1080, 810], [760, 390]];
/** A window's play-view height (px). */
export const playViewH = (wh: number) => Math.max(1, wh - TOP_H - BAR_H);

/** Half the world width a `ww` x `wh` window shows (units) on an H-tall map: the most border one side can show. */
export function halfViewUnits(ww: number, wh: number, W: number, H: number): number {
  const { v, s } = fitView(viewRect(ww, playViewH(wh), 0), W, H);
  return v.w / s / 2;
}

/** Manual's only bound (owner: the pan stops only where the map would leave the screen): the view's centre stays over
 *  the map, so at least half the screen is map. Inside that it also keeps the end castle whole when scrolled fully to
 *  that side (owner 2026-12-09: "when scrolled all the way to the left, the castle should still be fully visible"):
 *  in a narrow view that stops the pan a little before the map's edge reaches the centre. Allocates nothing. */
export function panBoundX(x: number, v: View, s: number, g: { w: number; cx: number[]; cr?: number }): number {
  const hw = v.w / s / 2, half = spriteSize(g.cr ?? 60) / 2;
  const left = Math.min(g.cx[0], g.cx[1]), right = Math.max(g.cx[0], g.cx[1]);
  const lo = Math.max(0, Math.min(left, left + half - hw)), hi = Math.min(g.w, Math.max(right, right - half + hw));
  return lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, x));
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

// ------------------------------------------------------------------------------------------------ jumps and pan
// Plan "Feedback 2026-12-12: a map five screens long" step 4 (G5, M9) with the step 1 brief's numbers: H / M / E jump
// to your castle / the middle / the enemy castle in <= 0.6 s; arrows and the screen edge pan 1 screen a second with a
// 0.15 s ease-in. Everything here works on numbers or mutates the state it is given: nothing allocated per frame (M9).

/** The three jump spots, in the HUD's order. */
export type JumpSpot = "home" | "middle" | "enemy";
export const JUMP_SPOTS: readonly JumpSpot[] = ["home", "middle", "enemy"];
/** Their hotkeys (not WASD; no clash with 1-0 - = T R C U B Esc). */
export const JUMP_KEYS: Readonly<Record<JumpSpot, string>> = { home: "h", middle: "m", enemy: "e" };
/** The spot a key jumps to, or null. */
export function jumpForKey(key: string): JumpSpot | null {
  const k = key.toLowerCase();
  return k === "h" ? "home" : k === "m" ? "middle" : k === "e" ? "enemy" : null;
}
/** A jump's ease time, s (brief: <= 0.6 s, no cut). */
export const JUMP_TIME = 0.5;
/** Pan speed in screens a second, and its ease-in (s). */
export const PAN_SCREENS = 1;
export const PAN_EASE = 0.15;
/** A jump button shows pressed while the view centre is within this many screens of its spot. */
export const PRESSED_NEAR = 0.25;

/** The world width one screen shows (units). */
export const screenW = (v: View, s: number) => v.w / s;

/** A spot's world x (a jump centres it, never clamped): your castle, the middle, the enemy castle (a spectator: left castle / right). */
export function jumpX(spot: JumpSpot, g: { w: number; cx: number[]; me?: { tm: number } }): number {
  const mine = g.me ? g.me.tm : 0;
  return spot === "middle" ? g.w / 2 : spot === "home" ? g.cx[mine] : g.cx[1 - mine];
}

/** One camera jump in flight (reused: start() overwrites it). */
export interface Jump { spot: JumpSpot | null; from: number; to: number; t: number; active: boolean }
export const newJump = (): Jump => ({ spot: null, from: 0, to: 0, t: 0, active: false });

export function startJump(j: Jump, spot: JumpSpot, from: number, to: number) {
  j.spot = spot; j.from = from; j.to = to; j.t = 0; j.active = from !== to;
}

/** Advances a jump by dt s; returns the camera x (smoothstep ease: starts and ends at rest, no cut). */
export function stepJump(j: Jump, dt: number): number {
  if (!j.active) return j.to;
  j.t = Math.min(JUMP_TIME, j.t + dt);
  const k = j.t / JUMP_TIME, e = k * k * (3 - 2 * k);
  if (j.t >= JUMP_TIME) j.active = false;
  return j.from + (j.to - j.from) * e;
}

/** Pan velocity state (units/s, signed). */
export interface Pan { vel: number }
/** One frame of manual pan: the speed ramps to 1 screen/s over PAN_EASE, stops at once on release, restarts on a turn.
 *  Returns the camera's x step (units). */
export function panStep(p: Pan, dir: number, v: View, s: number, dt: number): number {
  if (dir === 0) { p.vel = 0; return 0; }
  const top = screenW(v, s) * PAN_SCREENS;
  if (p.vel * dir < 0) p.vel = 0;
  const speed = Math.min(top, Math.abs(p.vel) + top * dt / PAN_EASE);
  p.vel = dir * speed;
  return p.vel * dt;
}

/** Which jump button shows pressed: Home while Follow is on; Middle / Enemy while the view centre is within
 *  PRESSED_NEAR screen of that spot; none while panning elsewhere. A spectator (`homeManual`: no Follow of its own)
 *  gets Home the same way as Middle / Enemy. */
export function pressedJump(mode: "follow" | "manual", camX: number, v: View, s: number,
  g: { w: number; cx: number[]; me?: { tm: number } }, homeManual = false): JumpSpot | null {
  if (mode === "follow") return "home";
  const near = screenW(v, s) * PRESSED_NEAR;
  if (homeManual && Math.abs(camX - jumpX("home", g)) <= near) return "home";
  if (Math.abs(camX - jumpX("middle", g)) <= near) return "middle";
  if (Math.abs(camX - jumpX("enemy", g)) <= near) return "enemy";
  return null;
}
