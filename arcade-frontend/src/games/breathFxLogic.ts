// The WebGL-free part of breathFx.ts: what TD's flame jets and ground fires to draw for each breath.
import type { BurningSlick, JetInput } from "../td/render/flame";
import { TILT } from "./iceBoardCamera";

/** A breath from (x, z) onto (x2, z2) in world units; `p` 0..1 through it; `r` the burnt patch's radius. `y`: the
 *  mouth's height above the ground (a flying dragon): the jet starts there and points down onto the spot. */
export type Breath = { id: number; x: number; z: number; x2: number; z2: number; frost: boolean; p: number; r: number; y?: number };

/** FlameJets draws a jet this far above the y it is given (TD's nozzle height); the breath's ground end sits there too. */
export const JET_LIFT = 1.2;
/** A breath never fades into a pale see-through streak (art-director, Shroom World L5): it stays opaque, reaches out
 *  from the mouth to the spot and pulls back into the mouth, and is gone below this power (flame.ts jetAlpha). */
export const BREATH_CUTOFF = 0.3;
/** The game camera's view direction (tiltCamera: from the south, TILT from straight down): a breath pitched down from
 *  a mouth turns its ribbon to face it (else it shows edge-on, a thin streak). */
export const VIEW = [0, -Math.cos(TILT), -Math.sin(TILT)] as const;

/** The jet runs for the first 70% of a breath; fire dragons leave the spot burning (frost leaves none). */
export function breathJets(list: Breath[]): { jets: JetInput[]; fires: BurningSlick[] } {
  const jets: JetInput[] = [], fires: BurningSlick[] = [];
  for (const b of list) {
    const flat = Math.hypot(b.x2 - b.x, b.z2 - b.z), drop = Math.max(0, (b.y ?? 0) - JET_LIFT);
    if (b.p < 0.7 && flat > 1) jets.push({ id: b.id, x: b.x, y: drop, z: b.z, aim: Math.atan2(b.z2 - b.z, b.x2 - b.x),
      range: Math.hypot(flat, drop), pitch: Math.atan2(drop, flat), coneDegrees: 26, frost: b.frost, cutoff: BREATH_CUTOFF,
      ...(drop > 0 ? { view: VIEW } : {}) });
    if (!b.frost && b.p > 0.25) fires.push({ id: b.id, x: b.x2, y: 0, z: b.z2, r: b.r * Math.min(1, (b.p - 0.25) * 4), tongues: 9 });
  }
  return { jets, fires };
}

// ---------------------------------------------------------------- Shroom World's fire dragon (world units: a tile is 32)
/** Its fuse (0..1, the snapshot's `fz`) from which the dragon breathes: late in the wind-up, so the jet (reaching out
 *  at FlameJets' rate, ~0.2 s) lands on the spot as the blast starts. Dragon fuse 1.2 s (shroomgen.py), blast 0.35 s:
 *  ~0.55 s of jet, then ~0.15 s pulling back into the mouth. */
export const DRAGON_JET_FZ = 0.85;
/** The dragon's fuse (s; shroomgen.py "dragon" fuse) and how fast FlameJets' power rises (1/s): the jet's reach. */
export const DRAGON_FUSE = 1.2, JET_RISE = 14;

/** How far the jet has got from the mouth to the spot (0..1; flame.ts jetReach at FlameJets' power), from the fuse. */
export function dragonJetReach(fz: number, bl: boolean): number {
  if (bl) return 1;
  if (fz < DRAGON_JET_FZ) return 0;
  return 1 - Math.exp(-JET_RISE * (fz - DRAGON_JET_FZ) * DRAGON_FUSE);
}
/** Where its mouth (the rig's upper teeth) is, from its ground spot: `up` above the ground (flying altitude 40 plus the
 *  head's height in its breathing pose, which rears up) and `fwd` ahead along its facing: the mean of the bone over its
 *  breathing clip (fire-dragon.glb, 96 tall: up 163..176, fwd 20..27). The model layer puts the jet on the real bone
 *  when it can (modelLayer.ts MouthSnap). */
export const DRAGON_MOUTH = { up: 40 + 130, fwd: 23 } as const;

/** How far through its breath a dragon is, for breathJets (`fz` its fuse, `bl` blasting): breathing from DRAGON_JET_FZ,
 *  the spot catching fire only when the blast starts (as the jet gets there); null: not breathing. */
export function dragonBreathP(fz: number, bl: boolean): number | null {
  if (bl) return 0.5;
  if (fz < DRAGON_JET_FZ) return null;
  return 0.25 * Math.min(1, (fz - DRAGON_JET_FZ) / (1 - DRAGON_JET_FZ));
}
