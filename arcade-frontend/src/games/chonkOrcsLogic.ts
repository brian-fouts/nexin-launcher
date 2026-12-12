// The numbers behind Chonk Sticks' orcs (chonkOrcs.ts), kept free of WebGL so they can be tested.

export const ORC_URL = "/art/characters/game/warrok.glb";
/** Arena units drawn around the arena by the orc layer (an orc at the top edge stands up out of it). */
export const PAD = 120;
/** The tilted camera's distance from the arena's centre: well past its half-depth, so no orc is ever behind it. */
export const CAMERA_DIST = 3000;

/** An orc's height (arena units) for a chonk of radius r: chonkier chonks are bigger orcs. */
export const orcHeight = (r: number) => 4.5 * r;

/** A chonk-0 orc's body radius (arcade-backend chonk.py BASE_R). */
export const BASE_R = 22;
/** World units per metre (docs/art/chonk-sticks.md "Scale"): Warrok stands ~2.2 m = orcHeight(BASE_R) at chonk 0. */
export const M = orcHeight(BASE_R) / 2.2;
/** Arena units from a chonk's centre up to over its orc's head on screen (the camera is tilted: height * sin(tilt)). */
export const headAbove = (r: number) => orcHeight(r) * 0.6 + 6;

/** The orc's yaw for an aim angle `a` (radians in the arena's x/y; the model faces +z, arena y is world z). */
export const yawFor = (a: number) => Math.atan2(Math.cos(a), Math.sin(a));

/** Which clip moves an orc going `speed` arena units/s (radius r), and how fast to play it so its feet keep up. */
export function gaitFor(speed: number, r: number): { clip: "idle" | "walk" | "run"; rate: number } {
  const h = orcHeight(r);
  if (speed < 0.15 * h) return { clip: "idle", rate: 1 };
  // the orc's walk covers about 0.75 of its height a second, its run about 2.2
  if (speed < 1.6 * h) return { clip: "walk", rate: Math.min(2, Math.max(0.6, speed / (0.75 * h))) };
  return { clip: "run", rate: Math.min(1.8, Math.max(0.7, speed / (2.2 * h))) };
}

/** A dead orc keeps lying where it fell this long (s) after its die clip starts, then goes. */
export const BODY_LINGER = 2.6;
/** The die clip's length (s) when the art doesn't say (Warrok's "die" is about 1 s). */
export const DIE_LEN = 1.0;

/** What a dying orc does this frame (fix round 2: a headshot victim vanished the frame after the kill, because the
 *  frame drawn after the kill event still interpolates the victim from the older snapshot, and that counted as a
 *  respawn). While its die clip runs (`dying` < `dieLen` s) it holds where it fell, whatever the snapshot says; after
 *  that, showing up in the draw list again is a respawn (the server's respawn is 3 s); and past BODY_LINGER it goes. */
export function dyingStep(dying: number, inList: boolean, dieLen = DIE_LEN): "hold" | "respawn" | "gone" {
  if (inList && dying >= dieLen) return "respawn";
  if (dying > BODY_LINGER) return "gone";
  return "hold";
}
