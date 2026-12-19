// AS4 (plan "Animation state graphs", docs/arcade/of-fire-and-fang.md; cto AG1-AG7): every Of Fire and Fang unit
// animates through its kind's AnimFsm (art/animGraph.ts, the shared module). The server's row is the goal; the drawn
// body only plays legal edges on the way (sleeping -> moving gets up first, compressed; a dead body never stands up).
// The drawn position is always the server's: a route owed while the unit already moves plays at up to COMPRESS x and
// is cut after CUT_S x the time factor (AG7); a death never waits; first sight and fog re-entry snap (K1, AG4).
// Graphs are compiled once here (AG3); the frame calls only animStep / deerGait (no allocation, AG2).

import { AnimFsm, MODE_ONCE, beastGraphDef, bodyGraphDef, compile, type AnimGraph } from "../art/animGraph";
import { KIND, STRIDE } from "./fangLogic";

export const GRAPHS = {
  human: compile(bodyGraphDef("human", () => true)),
  vampire: compile(bodyGraphDef("vampire", () => true)),
  deer: compile(bodyGraphDef("deer", () => true)),
  /** the game's creatures: the library picks the gait from the velocity, so one "walk" stands for every gait */
  beast: compile(beastGraphDef(["walk"], ["stand", "attack", "death"])),
} as const;

/** The graph a unit kind animates on. */
export function graphOf(kind: number): AnimGraph {
  if (kind === KIND.vampire) return GRAPHS.vampire;
  if (kind === KIND.stag || kind === KIND.hind) return GRAPHS.deer;
  if (kind === KIND.bear || kind === KIND.boar || kind === KIND.wolf) return GRAPHS.beast;
  return GRAPHS.human;
}

/** Per body, once at spawn: 1 for each via state whose transition clip the model lacks (AS5 not landed for it, or a
 *  fallback model): that hop is a plain fade, never a stand-in clip. */
export function viaGaps(g: AnimGraph, has: (clip: string) => boolean): Uint8Array {
  const out = new Uint8Array(g.n);
  for (let s = 0; s < g.n; s++) if (g.names[s].includes("~") && !has(g.clips[g.clip[s]])) out[s] = 1;
  return out;
}

/** The state id a clipFor / guardClip / drag name asks for (the entry for a name the graph lacks). */
export function wantOf(g: AnimGraph, clip: string): number {
  const id = g.ids[clip];
  return id === undefined ? g.entry : id;
}

/** A row whose unit the server is moving (the drawn position travels): a transition owed now is urgent (AG7). */
export function isMoving(clip: string): boolean {
  return clip === "walk" || clip === "run" || clip === "gallop" || clip === "hide-drag" || clip.startsWith("carry_");
}

/** AS6 (AG7): a transition owed is urgent (compressed, then cut) only while the unit is drawn travelling: a moving
 *  row AND a drawn speed of at least STRIDE.still (m/s). A unit standing still plays its route at full length (the
 *  0.8 s feed-rise after a drain), whatever one-tick idle / move flicker its row shows. */
export function isUrgent(clip: string, drawnSpeed: number): boolean {
  return isMoving(clip) && drawnSpeed >= STRIDE.still;
}

/** Whether the state plays once (LoopOnce, held on its last frame) rather than looping. */
export const playsOnce = (g: AnimGraph, s: number) => g.mode[s] === MODE_ONCE;

/** Result of animStep besides the state: whether it snapped (no fade, a body's end pose at once). */
export const STEP = { snapped: false };

/**
 * One frame of a unit's FSM. `seq` the view frame number (a unit missing from the last one is re-sighted: snap),
 * `want` the row's state id, `now` seconds, `tf` the match time factor, `clipT` / `clipDone` the playing action's
 * time and whether a once-clip has ended. Returns the state to draw; read f.changed / f.fade / f.rate and
 * STEP.snapped. A via the body lacks (`gaps`) is passed at once (a plain fade). Zero allocation.
 */
export function animStep(f: AnimFsm, gaps: Uint8Array, seq: number, want: number, now: number, tf: number, urgent: boolean, clipT: number, clipDone: boolean): number {
  f.tf = tf;
  const snapped = f.observe(seq, false, want, now, urgent);
  f.step(now, clipT, clipDone);
  let changed = f.changed;
  for (let i = 0; i < 4 && gaps[f.s]; i++) { f.step(now, 0, true); changed = changed || f.changed; }
  f.changed = changed || snapped;
  if (snapped) f.fade = 0;
  STEP.snapped = snapped;
  return f.s;
}

/** Deer gaits by drawn speed (game m/s, the time factor taken out): walk under `run`, gallop over `gallop`, with a
 *  `band` share of hysteresis either way so a speed on a threshold never flickers between two clips. */
export const DEER_GAIT = { run: 2.0, gallop: 4.5, band: 0.1 };
export function deerGait(prev: string, speed: number): "walk" | "run" | "gallop" {
  const up = 1 + DEER_GAIT.band, down = 1 - DEER_GAIT.band;
  const lvl = prev === "gallop" ? 2 : prev === "run" ? 1 : 0;
  if (speed > DEER_GAIT.gallop * (lvl === 2 ? down : up)) return "gallop";
  if (speed > DEER_GAIT.run * (lvl >= 1 ? down : up)) return "run";
  return "walk";
}

/** A creature row's goal on the beast graph: a body -> death, attacking -> attack, travelling -> walk, else stand. */
export function beastWant(isBody: boolean, attacking: boolean, moving: boolean): number {
  const g = GRAPHS.beast;
  return isBody ? g.ids.death : attacking ? g.ids.attack : moving ? g.ids.walk : g.ids.stand;
}
