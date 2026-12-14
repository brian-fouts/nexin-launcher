// Chonk Sticks' Flare (inventory plan step 5, docs/art/chonk-sticks.md "Inventory plan step 5: the Flare", owner's
// word "flare": a hand-held burning flare stick, not a fire-pot): the numbers behind the thrown stick, free of canvas so
// they can be tested. chonkFlare.ts draws it; chonkBankLogic.flareOpen opens/closes the fog's cutout on the same clock.
// Only two things show: the flare (stick, flame, one thin smoke wisp) and the cleared fog. No glow, ring, tint, marker.
//
// World units (MU = 45 per metre). Server rows (chonk.py fx_on): [kind, team, x, y, r (0 while it flies), tenths left
// (FLIGHT + SECS at the throw), ox, oy (the thrower's hand: only while it flies, only to viewers who may see it)].
import { FLARE_OPEN, FLARE_SECS } from "./chonkBankLogic";

/** The flight (s): chonk.py ITEMS flare params flight. */
export const FLIGHT = 0.4;
/** Its whole life from the throw (s): flight + burn. */
export const LIFE = FLIGHT + FLARE_SECS;
/** The flame gutters out over its last GUTTER s; the burnt stick stays OUT_LINGER s after, then is gone. */
export const GUTTER = 1, OUT_LINGER = 0.5;
/** The stick: ~0.45 m long, a thumb thick; the flame ~0.4 m tall at full burn (shows in the tilted camera). */
export const STICK_LEN = 20, STICK_W = 3.2, FLAME_H = 18;
/** The throw's arc: from hand height, peaking this high (units) mid-flight; tumbling this many turns. */
export const HAND_H = 40, PEAK = 55, TURNS = 1.75;

/** Seconds since the throw from a row's tenths left (the client then runs it on its own clock, smooth). */
export const elapsedOf = (tenths: number) => Math.max(0, LIFE - tenths / 10);

/** Where the stick is u (0-1) into its flight from (ox, oy) to (x, y): map position, height above the ground (units)
 *  and its spin (rad). A parabola from the hand down to the ground, never a pop-in at the landing point. */
export function flightAt(ox: number, oy: number, x: number, y: number, u: number): { x: number; y: number; h: number; spin: number } {
  const k = Math.max(0, Math.min(1, u));
  return { x: ox + (x - ox) * k, y: oy + (y - oy) * k, h: HAND_H * (1 - k) + 4 * PEAK * k * (1 - k), spin: TURNS * 2 * Math.PI * k };
}

/** The flame's size (0-1) at `el` s since the throw: smaller and trailing in flight, full once down, guttering over the
 *  last GUTTER s (uneven: it dips and recovers as it dies), 0 when out. */
export function flameSize(el: number): number {
  if (el < FLIGHT) return 0.6;
  const left = LIFE - el;
  if (left <= 0) return 0;
  if (left >= GUTTER) return 1;
  const u = left / GUTTER; // 1 -> 0
  return Math.max(0, u * (0.75 + 0.25 * Math.sin(left * 31) * Math.sin(left * 13.7)));
}

/** The fog cutout's strength at `el` s since the throw (the drawn flare's clock; flareOpen is the row's): 0 in flight,
 *  opening over FLARE_OPEN after landing, closing over the last 1 s. */
export function cutoutAt(el: number): number {
  if (el < FLIGHT) return 0;
  return Math.max(0, Math.min(1, (el - FLIGHT) / FLARE_OPEN, LIFE - el));
}

/** Floating on the river it bobs in place, gently but visibly (height offset units, ~±3 = ±7 cm; roll rad, ~±9°);
 *  lying on grass it is still. */
export function bob(onWater: boolean, t: number, seed: number): { dy: number; roll: number } {
  if (!onWater) return { dy: 0, roll: 0 };
  return { dy: 2.2 * Math.sin(t * 2.1 + seed) + 0.9 * Math.sin(t * 3.4 + 2 * seed), roll: 0.16 * Math.sin(t * 1.7 + 3 * seed) };
}

/** Where an enemy's flare comes from when the server keeps the thrower hidden (no ox, oy): back toward the thrower's
 *  own bank (team 0 = left), so the stick still arcs in rather than popping in, without telling where they stand. */
export function originFor(row: readonly any[], river: [number, number]): [number, number] {
  if (row.length >= 8) return [row[6], row[7]];
  const back = row[1] === 0 ? -1 : 1, x = row[2] + back * 170;
  return [back < 0 ? Math.max(x, river[0] - 40) : Math.min(x, river[1] + 40), row[3]];
}

/** A stable per-flare number from its landing point (its lie angle on the grass, its bob phase). */
export const flareSeed = (x: number, y: number) => { const v = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; return v - Math.floor(v); };
