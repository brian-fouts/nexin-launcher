// Chonk Sticks' Wall (inventory plan step 6, docs/art/chonk-sticks.md "Inventory plan step 6: the Wall"; owner: "wall
// (consumable) - survives 10 hits from enemy hooks, or 1 minute. whichever is less"): the numbers behind the drawn
// wall, free of canvas so they can be tested. chonkWall.ts draws it from baked sprites (tools/wall-bake).
// Damage shows only as the wood itself (4 stages) and a 0.15 s shudder per hit or bounce; no HP bar, pips, numbers,
// countdown, outline, glow, ring, disc, team tint, dust, splinters or particles (owner 2026-12-14: no particles).
//
// World units (MU = 45 per metre). Server rows (chonk.py fx_on): [kind "wall", team, x, y, hits left (10 -> 0), tenths
// left (60 s at the plant)]; the wall is the 24 x 120 rect centred on (x, y), always vertical.
import { TAN } from "./chonkFountainLogic";

/** The server's Wall (chonk.py ITEMS wall params): w x h rect, 10 enemy hook hits, 60 s. */
export const WALL_W = 24, WALL_L = 120, WALL_HITS = 10, WALL_SECS = 60;
/** The stakes stand ~1.4 m (chest-high on a 2.2 m orc). */
export const WALL_H = 63;
/** The baked sprite's world box round the wall's centre (sun top left: the shadow falls down right; the fallen pose
 *  lies toward +x), and its pixels per world unit. Every frame shares it. */
export const WALL_FRAME = { x0: -40, y0: -60 - Math.ceil(WALL_H * TAN) - 14, w: 128, h: 0 } as { x0: number; y0: number; w: number; h: number };
WALL_FRAME.h = 60 + 26 - WALL_FRAME.y0;
export const WALL_SCALE = 2.5;
/** The sprite names: 4 damage stages and the fallen pose, each for the bank (dirt and moss at the foot) and the river
 *  (wet and dark below the waterline, nothing round it). */
export const WALL_STAGES = 4;
export const wallSprite = (stage: number | "fallen", water: boolean) => `wall-${stage === "fallen" ? "fallen" : "s" + stage}${water ? "-river" : ""}.webp`;

/** Planting: the stakes drive down from above over PLANT s (no pop-in); a shudder on impact. */
export const PLANT = 0.25, PLANT_DROP = 46;
/** A hit or a bounce: a short shudder. */
export const SHUDDER = 0.15, SHUDDER_AMP = 1.4;
/** The last CREAK s of its minute: a slow lean and a slight sway. */
export const CREAK = 3, LEAN = 0.09;
/** The end: the stakes topple over COLLAPSE s, lie LIE s, fade over FADE s. */
export const COLLAPSE = 0.4, LIE = 0.35, FADE = 0.5;

/** The damage stage (0 fresh .. 3 nearly broken) from enemy hits left (10 -> 0). */
export function stageOf(hits: number): number {
  return hits >= 9 ? 0 : hits >= 6 ? 1 : hits >= 3 ? 2 : 3;
}

/** Seconds since the plant from a row's tenths left. */
export const plantedFor = (tenths: number) => Math.max(0, WALL_SECS - tenths / 10);

/** Planting `el` s after the plant: how far above its place it still is (screen units, 0 = down) and its alpha (it
 *  fades in over the first part of the drop, so nothing pops in). */
export function plantAt(el: number): { dy: number; alpha: number } {
  if (el >= PLANT) return { dy: 0, alpha: 1 };
  const u = Math.max(0, el / PLANT);
  return { dy: -PLANT_DROP * (1 - u * u), alpha: Math.min(1, u * 3) };
}

/** The shudder `t` s after a hit, bounce, bite or the planting impact: a sideways shake (units) dying out in SHUDDER. */
export function shudderAt(t: number): number {
  if (t < 0 || t >= SHUDDER) return 0;
  const u = t / SHUDDER;
  return SHUDDER_AMP * (1 - u) * Math.sin(u * Math.PI * 6);
}

/** Its lean (rad, toward +x: the top swings right on screen) with `left` s of its minute left; `t` clock s for the sway.
 *  Nothing before the last CREAK s, then a slow lean and a slight sway. */
export function leanAt(left: number, t: number): number {
  if (left >= CREAK) return 0;
  const k = 1 - Math.max(0, left) / CREAK, e = k * k * (3 - 2 * k);
  return LEAN * e + 0.018 * k * Math.sin(t * 5.3);
}

/** The collapse `t` s after the wall went: the standing wall's fall angle (rad, 0 up .. pi/2 flat) and alpha, the fallen
 *  pose's alpha (it lies, then fades); done when both are 0 after the fall. */
export function collapseAt(t: number): { fall: number; stand: number; fallen: number; done: boolean } {
  const u = Math.max(0, Math.min(1, t / COLLAPSE));
  const fall = (Math.PI / 2) * u * u; // it tips slowly, then drops
  const stand = u < 0.55 ? 1 : Math.max(0, 1 - (u - 0.55) / 0.45);
  const fade = t <= COLLAPSE + LIE ? 1 : Math.max(0, 1 - (t - COLLAPSE - LIE) / FADE);
  const fallen = Math.min(1, Math.max(0, (u - 0.5) / 0.4)) * fade;
  return { fall, stand, fallen, done: t >= COLLAPSE + LIE + FADE };
}

/** The wall's footprint: the server's rect (x0, y0, w, h) for a row centred on (x, y). */
export const footprint = (x: number, y: number): [number, number, number, number] => [x - WALL_W / 2, y - WALL_L / 2, WALL_W, WALL_L];

/** Does a hook/grapple event at (x, y) touch the wall centred at (wx, wy) (its rect grown by `r`)? */
export function touches(x: number, y: number, wx: number, wy: number, r = 16): boolean {
  return Math.abs(x - wx) <= WALL_W / 2 + r && Math.abs(y - wy) <= WALL_L / 2 + r;
}
