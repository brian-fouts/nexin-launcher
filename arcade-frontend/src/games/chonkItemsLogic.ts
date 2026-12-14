// Chonk Sticks' totem and mines (inventory plan step 7, docs/art/chonk-sticks.md "Inventory plan step 7"): the numbers
// behind the drawn items, free of canvas so they can be tested. chonkItems.ts draws them from baked sprites
// (tools/items-bake). Every item is a physical object or a motion only: no ring, glow, mote, armed tell, flash, spark,
// scorch, number, timer or heal radius; no team colour or marker (brief A, B).
//
// World units (MU = 45 per metre). Server rows (chonk.py fx_on): [kind, team, x, y, n, tenths left]; a totem's n is its
// body radius, a mine's n is 1 armed / 0 arming. A hooked mine keeps its row, its x, y riding on the hook tip.
import { TAN } from "./chonkFountainLogic";

export const MU = 45;
/** The server's bodies (chonk.py ITEMS totem / mines params body_r). */
export const TOTEM_R = 14, MINE_R = 14, TOTEM_SECS = 20;
/** The totem: a carved post ~1.5 m tall, ~0.6 m across at the base (its footprint the r 14 circle within ±4). */
export const TOTEM_H = 68, TOTEM_BASE = 13.2, TOTEM_TOP = 9.5;
/** The snapped stump's height (a hook, mine or Arm landing breaks it here). */
export const STUMP_H = 9;
/** The mine: a squat powder pot sunk to its shoulder, its top ~0.5 m across (shoulder radius at the ground). */
export const POT_SHOULDER = 12, POT_DEPTH = 17;

/** The baked frames' world boxes round the item's centre, and pixels per world unit. The totem's box holds the post
 *  lying in any of the four directions; the pot's holds its shadow (sun top left: shadows fall down right). */
export const ITEM_SCALE = 2;
export const TOTEM_FRAME = { x0: -84, y0: -84, w: 168, h: 168 };
export const POT_SCALE = 3;
export const POT_FRAME = { x0: -22, y0: -26, w: 48, h: 44 };
/** The pot hanging from a hook: its hang point (a spike at the rim) at (0, 0), the pot below it on screen. */
export const LOOSE_FRAME = { x0: -20, y0: -10, w: 40, h: 42 };
/** The blast and the water column (rising high: the box reaches far above the spot). */
export const BOOM_SCALE = 1.5;
export const BOOM_FRAME = { x0: -64, y0: -112, w: 128, h: 150 };

// ------------------------------------------------------------------------------------------------ totem
/** Planting: driven in from above over PLANT s (baked frames: the post high, then lower, its foot going into the
 *  ground), then a small SHUDDER (units) on impact. Solid from the first frame (art-director round 1: no see-through
 *  frame); it comes down from above, so it never pops up out of the ground. */
export const PLANT = 0.25, PLANT_FRAMES = 3;
export const PLANT_RAISE = [0.75, 0.42, 0.14]; // the post's lift (x TOTEM_H) in plant frames 1..3
export const SHUDDER = 0.15, SHUDDER_AMP = 2;
/** Expiry: leans and topples over TOPPLE s (frames at the angles below, accelerating), lies LIE s, fades over FADE s. */
export const TOPPLE = 0.4, TOPPLE_FRAMES = 4, LIE = 0.4, FADE = 0.5;
export const TOPPLE_DEG = [10, 30, 60, 90];
/** Killed (a hook, mine or Arm landing): snaps at the base and falls the way it was hit over SNAP s, then fades. */
export const SNAP = 0.3, SNAP_FRAMES = 3;
export const SNAP_DEG = [14, 48, 97];
export type Dir = "e" | "w" | "n" | "s";
export const DIRS: Dir[] = ["e", "w", "n", "s"];

export const totemSprite = (water: boolean) => `totem${water ? "-river" : ""}.webp`;
export const totemPlantSprite = (k: number, water: boolean) => `totem-plant${k}${water ? "-river" : ""}.webp`;
export const totemToppleSprite = (k: number) => `totem-topple${k}.webp`;
export const totemSnapSprite = (d: Dir, k: number) => `totem-snap-${d}${k}.webp`;

/** The fall's direction from what hit it: the push from (fx, fy) through the totem at (x, y) (screen right = e, down = s). */
export function dirOf(dx: number, dy: number): Dir {
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? "e" : "w";
  return dy >= 0 ? "s" : "n";
}
/** A unit vector for `d` on the ground (x right, y down the map = toward the camera). */
export const dirVec = (d: Dir): [number, number] => d === "e" ? [1, 0] : d === "w" ? [-1, 0] : d === "s" ? [0, 1] : [0, -1];

/** Seconds since the plant from a totem row's tenths left. */
export const totemAge = (tenths: number) => Math.max(0, TOTEM_SECS - tenths / 10);

/** `el` s after the plant: the plant frame (1..PLANT_FRAMES) or 0 once it stands, its alpha and the shudder (units). */
export function plantAt(el: number): { frame: number; alpha: number; dx: number } {
  const frame = el >= PLANT ? 0 : Math.min(PLANT_FRAMES, 1 + Math.floor((Math.max(0, el) / PLANT) * PLANT_FRAMES));
  return { frame, alpha: el < 0 ? 0 : 1, dx: shudderAt(el - PLANT) };
}
/** A sideways shake (units) `t` s after an impact, dying out over SHUDDER. */
export function shudderAt(t: number, amp = SHUDDER_AMP): number {
  if (t < 0 || t >= SHUDDER) return 0;
  const u = t / SHUDDER;
  return amp * (1 - u) * Math.sin(u * Math.PI * 5);
}
/** The fall `t` s after it went: frame 0 = still standing, then 1..n (toppling or snapping, one after another, no
 *  crossfade; the last lying), the alpha (it lies, then fades) and done once gone. `snap`: a kill, else expiry. */
export function fallAt(t: number, snap: boolean): { frame: number; alpha: number; done: boolean } {
  const dur = snap ? SNAP : TOPPLE, n = snap ? SNAP_FRAMES : TOPPLE_FRAMES, lie = snap ? 0.25 : LIE;
  // expiry starts with a moment's lean (frame 0 -> 1 after a beat); a kill shows the break at once
  const frame = t < 0 ? 0 : Math.min(n, (snap ? 1 : 0) + Math.floor((t / dur) * (snap ? n : n + 0.01)));
  const f = Math.max(0, Math.min(1, (t - dur - lie) / FADE));
  return { frame: Math.max(snap ? 1 : 0, frame), alpha: 1 - f, done: t >= dur + lie + FADE };
}

// ------------------------------------------------------------------------------------------------ mines
/** Placing: dropped, then settles into the ground over SETTLE s (frames: on the surface, half sunk, nearly home). */
export const SETTLE = 0.3, SETTLE_FRAMES = 3;
export const SETTLE_SINK = [0, 0.45, 0.8]; // the share of its final depth sunk in settle frames 1..3
/** The blast: one fireball-and-dirt burst over BOOM s; a short dark smoke puff after it, gone by SMOKE_END s.
 *  On water: a white water column over SPLASH s instead. */
export const BOOM = 0.4, BOOM_FRAMES = 6, SMOKE_FRAMES = 6, SMOKE_END = 1.2, SPLASH = 0.8, SPLASH_FRAMES = 8;
/** A disarmed pot dropped at the thrower's feet lies DROP_LIE s, then fades over FADE s. */
export const DROP_LIE = 0.5;

export const potSprite = (water: boolean) => `mine${water ? "-river" : ""}.webp`;
export const potSettleSprite = (k: number, water: boolean) => `mine-settle${k}${water ? "-river" : ""}.webp`;
export const potLooseSprite = "mine-loose.webp";
export const boomSprite = (k: number) => `mine-boom${k}.webp`;
export const smokeSprite = (k: number) => `mine-smoke${k}.webp`;
export const splashSprite = (k: number) => `mine-splash${k}.webp`;

/** `el` s after the drop: the settle frame (1..SETTLE_FRAMES) or 0 once it rests. */
export function settleAt(el: number): number {
  if (el >= SETTLE) return 0;
  return Math.min(SETTLE_FRAMES, 1 + Math.floor((Math.max(0, el) / SETTLE) * SETTLE_FRAMES));
}
/** The blast `t` s after it: the fireball frame (1..BOOM_FRAMES, 0 once over), the smoke frame (1..SMOKE_FRAMES, 0
 *  before and after) with its alpha, and done once everything is gone. */
export function boomAt(t: number): { boom: number; smoke: number; smokeAlpha: number; done: boolean } {
  const boom = t < 0 || t >= BOOM ? 0 : 1 + Math.floor((t / BOOM) * BOOM_FRAMES);
  const s0 = BOOM * 0.75, u = (t - s0) / (SMOKE_END - s0);
  const smoke = u < 0 || u >= 1 ? 0 : 1 + Math.floor(u * SMOKE_FRAMES);
  return { boom, smoke, smokeAlpha: smoke ? 0.7 * Math.min(1, u * 5) * (1 - u) ** 0.7 : 0, done: t >= SMOKE_END };
}
/** The water column `t` s after a blast in the river: frame 1..SPLASH_FRAMES, its alpha (the spray thins at the end). */
export function splashAt(t: number): { frame: number; alpha: number; done: boolean } {
  if (t < 0 || t >= SPLASH) return { frame: 0, alpha: 0, done: t >= SPLASH };
  const u = t / SPLASH;
  return { frame: 1 + Math.floor(u * SPLASH_FRAMES), alpha: u < 0.7 ? 1 : 1 - (u - 0.7) / 0.3, done: false };
}

/** The pot swinging under the hook tip: a damped pendulum (angle rad, + = the pot swings to screen right) driven by the
 *  tip's sideways acceleration (units/s²), so it lags behind when the hook turns or stops. */
export const HANG_L = 14, HANG_G = 9.8 * MU, HANG_DAMP = 2.2, HANG_MAX = 1.1;
export type Swing = { a: number; w: number; vx: number; x: number; ok: boolean };
export const newSwing = (): Swing => ({ a: 0, w: 0, vx: 0, x: 0, ok: false });
export function swingStep(s: Swing, x: number, dt: number): Swing {
  if (!s.ok || dt <= 0) { s.x = x; s.vx = 0; s.ok = true; return s; }
  const h = Math.min(dt, 0.05), vx = (x - s.x) / dt, ax = (vx - s.vx) / dt;
  s.x = x; s.vx = vx;
  const acc = -(HANG_G / HANG_L) * Math.sin(s.a) - HANG_DAMP * s.w - (Math.max(-6000, Math.min(6000, ax)) / HANG_L) * Math.cos(s.a);
  s.w += acc * h; s.a = Math.max(-HANG_MAX, Math.min(HANG_MAX, s.a + s.w * h));
  return s;
}
/** Dirt crumbs falling off a freshly hooked pot, once: `t` s after the snag, crumb i's offset (units, screen) from the
 *  pot, or null once it has landed. */
export const CRUMBS = 6, CRUMB_FALL = 0.32;
export function crumbAt(i: number, t: number): [number, number] | null {
  if (t < 0 || t > CRUMB_FALL) return null;
  const sx = ((i * 7) % 11) / 11 - 0.5, g = 1.2 * HANG_G * TAN;
  return [sx * 14 + sx * 10 * t, 4 + 0.5 * g * t * t];
}

/** Is the mine row at (x, y) riding a hook (its tip within 3 units)? Returns the hook's index, or -1. */
export function carriedBy(x: number, y: number, hooks: readonly { x: number; y: number }[]): number {
  for (let i = 0; i < hooks.length; i++) if (Math.abs(hooks[i].x - x) <= 3 && Math.abs(hooks[i].y - y) <= 3) return i;
  return -1;
}

// ------------------------------------------------------------------------------------------------ grapple (step 7 F)
/** The grapnel sprite: lying with its crown (the prongs' root) at (0, 0) and the eye trailing at -x; drawn turned to
 *  its heading (crown first in flight, prongs bitten in when lodged). */
export const GRAPNEL_SCALE = 3;
export const GRAPNEL_FRAME = { x0: -29, y0: -15, w: 42, h: 30 };
export const GRAPNEL_LEN = 1.25; // model units -> map units (crown to eye ~25 units: a hook head's size)
export const grapnelSprite = "grapnel.webp";
/** The eye (where the rope ties on) behind the crown, map units. */
export const GRAPNEL_EYE = 22;
/** Where the rope leaves the caster: a hand's height (map units above the ground). */
export const ROPE_HAND = 30;
/** How high a flying grapnel is (map units): it leaves the hand and keeps about that height out to its bite. */
export const GRAPNEL_FLY_H = 26;

/** The rope's sag (map units, down toward the ground) for a span of `len`: hanging in flight, slack when reeled in after
 *  a miss (the grapnel drags on the ground), none when it has bitten (taut, the pull). */
export function ropeSag(st: "f" | "p" | "b", len: number): number {
  if (st === "p") return 0;
  return Math.min(st === "b" ? 46 : 28, len * (st === "b" ? 0.22 : 0.1));
}

/** The rope's points on screen from (x0, y0, h0) to (x1, y1, h1) (map x, y and height), sagging `sag` in the middle:
 *  `n + 1` points along a parabola, each height drawn TAN-scaled up the screen. */
export function ropePoints(x0: number, y0: number, h0: number, x1: number, y1: number, h1: number, sag: number, tan: number,
  n = 12, out: number[] = []): number[] {
  out.length = 0;
  for (let i = 0; i <= n; i++) {
    const u = i / n, h = h0 + (h1 - h0) * u - 4 * sag * u * (1 - u);
    out.push(x0 + (x1 - x0) * u, y0 + (y1 - y0) * u - Math.max(0, h) * tan);
  }
  return out;
}
