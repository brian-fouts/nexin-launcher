// Flintlock Flags: which Gunner clips play (pure, no three.js; flintlockGunner.ts applies the result to the mixer).
// Plan docs/arcade/flintlock-flags.md "Owner feedback" jump plan, step 5 (A4, A5, J9):
// - the jump clips follow jz: `jump_up` on the rise, `jump_air` while jz > 0, `jump_land` on touchdown;
// - priority die > hit > jump_* > attack > run > aim. In the air (or landing) the legs keep the jump clip and a hit or a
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
export const DERIVED = [...Object.values(JUMP_LEGS), HIT_UPPER, ATTACK_UPPER];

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

export type ClipPick = { body: string; upper: string | null; scale: number; fade: number };

export type ClipState = { dead: boolean; hit: boolean; attack: boolean; jump: JumpPhase; speed: number; cranking?: boolean };
/** The clips for one frame, in the A5 order die > hit > jump_* > attack > run > aim. Fills `out` (no allocation). */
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
  if (s.attack) { out.body = "attack"; return out; }
  if (s.speed > MOVING) {
    out.body = s.cranking ? "walk" : "run";
    out.scale = Math.min(1.4, s.speed / (s.cranking ? RUN_SPEED * 0.5 : RUN_SPEED));
    return out;
  }
  out.body = "aim";
  return out;
}

/** The fade into `next` from `prev`: the A4 hand-off off `jump_land` is short, everything else FADE. */
export function fadeFor(prev: string, next: string): number {
  return prev.startsWith("jump_land") && (next === "run" || next === "walk") ? HANDOFF_FADE : FADE;
}

/** The base clip a derived one comes from ("jump_air@legs" -> "jump_air"). */
export const baseClip = (name: string) => name.replace(/@\w+$/, "");
