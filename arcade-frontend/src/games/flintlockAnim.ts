// Flintlock Flags: which Gunner clips play (pure, no three.js; flintlockGunner.ts applies the result to the mixer).
// Plan docs/arcade/flintlock-flags.md "Owner feedback" jump plan, step 5 (A4, A5, J9):
// - the jump clips follow jz: `jump_up` on the rise, `jump_air` while jz > 0, `jump_land` on touchdown;
// - priority die > hit > jump_* > attack > run > aim; moving and firing keeps the run (or the volley's walk) on the legs
//   with attack on the upper body (89006b01). In the air (or landing) the legs keep the jump clip and a hit or a
//   shot plays on the upper body only (spine up; the Cloak* bones stay with the legs);
// - landing with move input held hands `jump_land` to `run` within LAND_HANDOFF + HANDOFF_FADE <= 0.08 s. "Input" is the
//   player's move keys for you, and ground motion after touchdown for others: never the jump's own forward carry, which
//   keeps the run latch on through every landing (verifier round 1).
import { MoveLatch } from "./flintlockLogic";

export const FADE = 0.15; // the plan's fade between clips
export const LAND_HANDOFF = 0.03; // s on `jump_land` before `run` takes over when moving (A4; 2 frames at 60 fps)
export const HANDOFF_FADE = 0.04; // the land -> run fade (A4: run fully on by 0.08 s)
export const MOVING = 20; // u/s: below this the Gunner stands (aims)
export const RUN_SPEED = 250;
export const UPPER = "@upper"; // derived clip suffixes, built once at load (J9)
export const LEGS = "@legs";
export const UNITS_PER_M = 41; // the Gunner is 1.79 m: 74 world units, the server's BODY_H

export type JumpPhase = "ground" | "up" | "air" | "land";

/** Upper-body bones: spine up, arms and head. Hips, legs and the Cloak* chain stay with the legs (A5, art brief 8). */
const UPPER_BONE = /^(Spine\d*|Neck\d*|Head\w*|(Left|Right)(Shoulder|Arm|ForeArm|Hand)\w*)$/;
/** True when a track ("mixamorigSpine1.quaternion", "mixamorig:Head.position") drives an upper-body bone. */
export function upperTrack(track: string): boolean {
  const dot = track.lastIndexOf(".");
  const bone = (dot < 0 ? track : track.slice(0, dot)).replace(/^.*mixamorig:?/, "");
  return UPPER_BONE.test(bone);
}

/** The jump phase from jz, stepped once per frame (no allocation). `up` and `land` last their clip's length. */
export class JumpAnim {
  phase: JumpPhase = "ground";
  t = 0; // s in the current phase
  constructor(readonly upLen = 0.13, readonly landLen = 0.27) {}

  /** `input`: the player is steering on (moveInput), which cuts the land short for the run (A4). */
  step(dt: number, air: boolean, input: boolean): JumpPhase {
    this.t += dt;
    if (air) {
      if (this.phase === "ground" || this.phase === "land") this.to("up");
      else if (this.phase === "up" && this.t >= this.upLen) this.to("air");
    } else if (this.phase === "up" || this.phase === "air") this.to("land");
    else if (this.phase === "land" && this.t >= (input ? LAND_HANDOFF : this.landLen)) this.to("ground");
    return this.phase;
  }

  reset() { this.to("ground"); }

  private to(p: JumpPhase) { this.phase = p; this.t = 0; }
}

const JUMP = { up: "jump_up", air: "jump_air", land: "jump_land" } as const;
const JUMP_LEGS = { up: "jump_up" + LEGS, air: "jump_air" + LEGS, land: "jump_land" + LEGS } as const;
const HIT_UPPER = "hit" + UPPER, ATTACK_UPPER = "attack" + UPPER;
/** Every derived clip the Gunner builds at load (J9): the jump clips on the legs, hit and attack on the upper body. */
export const DERIVED = [...Object.values(JUMP_LEGS), HIT_UPPER, ATTACK_UPPER, ...["run", "run_right", "run_back", "run_left",
  "walk", "walk_right", "walk_back", "walk_left"].map((n) => n + LEGS)];

const MOVE_KEYS = ["w", "a", "s", "d", "arrowup", "arrowleft", "arrowdown", "arrowright"];
type Pos = { x: number; y: number; jz?: number };

/** Move input for the land hand-off (A4). Yours: a move key held or a right-click walk under way. Another Gunner's:
 *  ground motion between the two views drawn when both are on the ground, so the jump's carry (the view pair that
 *  spans the touchdown) never counts. No allocation. */
export function moveInput(mine: boolean, keys: ReadonlySet<string>, walking: boolean, q?: Pos, nb?: Pos): boolean {
  if (mine) {
    if (walking) return true;
    for (const k of MOVE_KEYS) if (keys.has(k)) return true;
    return false;
  }
  return !!q && !!nb && !q.jz && !nb.jz && Math.hypot(nb.x - q.x, nb.y - q.y) > MoveLatch.MIN_STEP;
}

// ---------------------------------------------------------------- directional legs (89006b01, brief AD5, step 3)
// The Gunner faces the aim, so the legs blend four loops by the move-vs-aim angle: forward, right, back, left (art
// ruling 3: 4-way, weights sum to 1, one shared phase). `run` and its three (normal moves) and `walk` and its three
// (volley cranking) never blend with each other. A shot while moving keeps these legs (`<clip>@legs`) under
// `attack@upper`, the jump's mask (FW1).

export type MoveSet = "run" | "walk";
/** The four loops of a set, in DIR order: forward, right, back, left (move 0, 90, 180, 270 deg from the aim). */
export const DIR_CLIPS: Record<MoveSet, readonly [string, string, string, string]> = {
  run: ["run", "run_right", "run_back", "run_left"],
  walk: ["walk", "walk_right", "walk_back", "walk_left"],
};
export const LOCO = [...DIR_CLIPS.run, ...DIR_CLIPS.walk];
/** Ground speed (m/s) each loop is drawn at, from its planted feet (artist, step 2): timeScale = speed / this, so the
 *  feet never slide (art ruling 1: no cap on the rate). */
export const GROUND_MPS: Record<string, number> = {
  run: 4.59, run_right: 4.68, run_back: 4.66, run_left: 4.6,
  walk: 1.81, walk_right: 1.8, walk_back: 1.81, walk_left: 1.8,
};
/** Where in each loop (0..1) the left foot lands (art ruling 4): clip time = (phase + this) mod 1 x duration. */
export const CONTACT: Record<string, number> = {
  run: 0.38, run_right: 0, run_back: 0, run_left: 0,
  walk: 0, walk_right: 0, walk_back: 0, walk_left: 0,
};
export const TURN_RATE = 12; // 1/s: the legs' move-vs-aim angle eases to a new one (a reversal goes through the strafe)

/** The slide-free timeScale of a loop at `speed` (world units/s). */
export function slideFree(clip: string, speed: number): number {
  return speed / ((GROUND_MPS[clip] ?? GROUND_MPS.run) * UNITS_PER_M);
}

/** Wraps an angle to -PI..PI. */
export const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** 4-way weights from `rel` = move - aim (rad; +PI/2 is the Gunner's right): the two neighbouring loops, linear in
 *  the angle, summing to 1. Fills `out` [forward, right, back, left] (no allocation). */
export function dirWeights(rel: number, out: number[]): number[] {
  const q = ((rel / (Math.PI / 2)) % 4 + 4) % 4;
  const i = Math.floor(q) % 4, f = q - Math.floor(q);
  out[0] = out[1] = out[2] = out[3] = 0;
  out[i] = 1 - f;
  out[(i + 1) % 4] += f;
  return out;
}

/** The legs' shared stride phase and the blend weights of the active set, stepped once per frame (no allocation).
 *  `dur(name)`: a clip's length in s, 0 if the Gunner has no such clip (its weight goes to the forward loop). */
export class LegBlend {
  phase = 0; // 0..1 of the stride from the left-foot contact
  rel = 0; // the eased move-vs-aim angle
  readonly w = [1, 0, 0, 0];
  private has = false;

  step(dt: number, set: MoveSet, rel: number, speed: number, dur: (name: string) => number) {
    if (!this.has) { this.rel = rel; this.has = true; }
    else this.rel = wrapAngle(this.rel + wrapAngle(rel - this.rel) * (1 - Math.exp(-dt * TURN_RATE)));
    const w = dirWeights(this.rel, this.w), names = DIR_CLIPS[set];
    let period = 0;
    for (let k = 1; k < 4; k++) if (w[k] > 0 && !(dur(names[k]) > 0)) { w[0] += w[k]; w[k] = 0; }
    for (let k = 0; k < 4; k++) {
      const d = dur(names[k]), r = slideFree(names[k], speed);
      if (w[k] > 0 && d > 0 && r > 0) period += (w[k] * d) / r;
    }
    if (period > 0) this.phase = (this.phase + dt / period) % 1;
  }

  /** A loop's clip time for the shared phase. */
  time(name: string, duration: number): number {
    return (((this.phase + (CONTACT[name] ?? 0)) % 1) + 1) % 1 * duration;
  }

  /** Respawn or first sight: the next step takes its angle as-is (FD4: no blend from before). */
  reset() { this.has = false; }
}

export type ClipPick = { body: string; upper: string | null; scale: number; fade: number };

export type ClipState = { dead: boolean; hit: boolean; attack: boolean; jump: JumpPhase; speed: number; cranking?: boolean };
/** The body pick is a move set (forward loop name, maybe with `@legs`): the Gunner plays its four loops (LegBlend). */
export const isMoveSet = (body: string) => body === "run" || body === "walk" || body === "run" + LEGS || body === "walk" + LEGS;

/** The clips for one frame, in the A5 order die > hit > jump_* > attack > run > aim. Fills `out` (no allocation).
 *  89006b01: a shot while moving keeps the legs on the move set and plays `attack@upper` (the jump's mask); the
 *  volley gun cranking picks the walk set. `scale` is the forward loop's slide-free rate (the Gunner sets each
 *  loop's own). */
export function pickClips(s: ClipState, out: ClipPick): ClipPick {
  out.upper = null; out.scale = 1; out.fade = FADE;
  if (s.dead) { out.body = "die"; return out; }
  if (s.jump !== "ground") {
    const once = s.hit || s.attack;
    out.body = (once ? JUMP_LEGS : JUMP)[s.jump];
    out.upper = s.hit ? HIT_UPPER : s.attack ? ATTACK_UPPER : null;
    return out;
  }
  if (s.hit) { out.body = "hit"; return out; }
  if (s.speed > MOVING) {
    const set: MoveSet = s.cranking ? "walk" : "run";
    out.body = s.attack ? set + LEGS : set;
    out.upper = s.attack ? ATTACK_UPPER : null;
    out.scale = slideFree(set, s.speed);
    return out;
  }
  if (s.attack) { out.body = "attack"; return out; }
  out.body = "aim";
  return out;
}

/** The fade into `next` from `prev`: the A4 hand-off off `jump_land` is short, everything else FADE. */
export function fadeFor(prev: string, next: string): number {
  return prev.startsWith("jump_land") && isMoveSet(next) ? HANDOFF_FADE : FADE;
}

/** The base clip a derived one comes from ("jump_air@legs" -> "jump_air"). */
export const baseClip = (name: string) => name.replace(/@\w+$/, "");
