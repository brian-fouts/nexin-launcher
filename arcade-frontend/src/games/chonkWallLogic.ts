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
/** The sprite frames, each for the bank (moss at the foot) and the river (a wet dark band at the waterline, darker wet
 *  wood above it): 4 damage stages; RISE_FRAMES of the stakes rising out of the ground (planting); FALL_FRAMES of
 *  the stakes toppling along the wall line into a heap, the last one the heap at rest. */
export const WALL_STAGES = 4, RISE_FRAMES = 3, FALL_FRAMES = 5;
export const wallSprite = (stage: number | "fallen", water: boolean) => `wall-${stage === "fallen" ? "fall" + FALL_FRAMES : "s" + stage}${water ? "-river" : ""}.webp`;
export const riseSprite = (k: number, water: boolean) => `wall-rise${k}${water ? "-river" : ""}.webp`;
export const fallSprite = (k: number, water: boolean) => `wall-fall${k}${water ? "-river" : ""}.webp`;

/** The stakes along the run (shared with the bake, tools/wall-bake, so the client knows each stake's base and height:
 *  the lean moves each drawn row by its height). x across the wall, z along it (world y), r radius, h height. */
export const STAKES = 8;
export const wallRnd = (i: number, s: number) => { const v = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return v - Math.floor(v); };
export function wallStakes(): { x: number; z: number; r: number; h: number }[] {
  const out = [];
  for (let i = 0; i < STAKES; i++) out.push({
    x: (wallRnd(i, 1) - 0.5) * 4.4, z: -WALL_L / 2 + 7.5 + i * ((WALL_L - 15) / (STAKES - 1)) + (wallRnd(i, 2) - 0.5) * 2,
    r: 6.4 + wallRnd(i, 3) * 1.6, h: WALL_H - 9 + wallRnd(i, 4) * 13,
  });
  return out;
}
/** The height (world units) of the wood drawn on screen row `dy` (world y relative to the centre, with the tilt): the
 *  front-most stake reaching that row (the nearest one is drawn over the ones behind); 0 below them (the ground). */
export function rowHeight(dy: number, stakes = wallStakes()): number {
  let best = -1e9, h = 0;
  for (const s of stakes) if (dy <= s.z && dy >= s.z - s.h * TAN && s.z > best) { best = s.z; h = (s.z - dy) / TAN; }
  return h;
}

/** Planting: the stakes rise out of the ground over PLANT s (baked frames, nothing see-through); a shudder on impact. */
export const PLANT = 0.25;
/** A hit or a bounce: a short shudder, ~2-3 units at the game camera. */
export const SHUDDER = 0.15, SHUDDER_AMP = 2.8;
/** The last CREAK s of its minute: a slow lean (the tops swing toward +x) and a slight sway. */
export const CREAK = 3, LEAN = 0.17;
/** The end: the stakes topple over COLLAPSE s, lie LIE s, fade over FADE s. */
export const COLLAPSE = 0.4, LIE = 0.35, FADE = 0.5;

/** The damage stage (0 fresh .. 3 nearly broken) from enemy hits left (10 -> 0). */
export function stageOf(hits: number): number {
  return hits >= 9 ? 0 : hits >= 6 ? 1 : hits >= 3 ? 2 : 3;
}

/** Seconds since the plant from a row's tenths left. */
export const plantedFor = (tenths: number) => Math.max(0, WALL_SECS - tenths / 10);

/** Planting `el` s after the plant: the rising frame to show (1..RISE_FRAMES), or 0 once it stands. */
export function plantFrame(el: number): number {
  if (el >= PLANT) return 0;
  return Math.min(RISE_FRAMES, 1 + Math.floor((Math.max(0, el) / PLANT) * RISE_FRAMES));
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
  return LEAN * e + 0.03 * k * Math.sin(t * 5.3);
}

/** The collapse `t` s after the wall went: the frame (0 = still standing, 1..FALL_FRAMES toppling, the last the heap
 *  at rest; one after another, no crossfade), its alpha (the heap lies LIE s, then fades over FADE s), how far a river
 *  heap has sunk (units), and done once it is gone. */
export function collapseAt(t: number): { frame: number; alpha: number; sink: number; done: boolean } {
  const frame = t < 0 ? 0 : Math.min(FALL_FRAMES, Math.floor((t / COLLAPSE) * FALL_FRAMES));
  const f = Math.max(0, Math.min(1, (t - COLLAPSE - LIE) / FADE));
  return { frame, alpha: 1 - f, sink: 6 * f, done: t >= COLLAPSE + LIE + FADE };
}

/** The wall's footprint: the server's rect (x0, y0, w, h) for a row centred on (x, y). */
export const footprint = (x: number, y: number): [number, number, number, number] => [x - WALL_W / 2, y - WALL_L / 2, WALL_W, WALL_L];

/** Does a hook/grapple event at (x, y) touch the wall centred at (wx, wy) (its rect grown by `r`)? */
export function touches(x: number, y: number, wx: number, wy: number, r = 16): boolean {
  return Math.abs(x - wx) <= WALL_W / 2 + r && Math.abs(y - wy) <= WALL_L / 2 + r;
}
