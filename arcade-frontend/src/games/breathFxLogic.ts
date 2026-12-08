// The WebGL-free part of breathFx.ts: what TD's flame jets and ground fires to draw for each breath.
import type { BurningSlick, JetInput } from "../td/render/flame";

/** A breath from (x, z) onto (x2, z2) in world units; `p` 0..1 through it; `r` the burnt patch's radius. */
export type Breath = { id: number; x: number; z: number; x2: number; z2: number; frost: boolean; p: number; r: number };

/** The jet runs for the first 70% of a breath; fire dragons leave the spot burning (frost leaves none). */
export function breathJets(list: Breath[]): { jets: JetInput[]; fires: BurningSlick[] } {
  const jets: JetInput[] = [], fires: BurningSlick[] = [];
  for (const b of list) {
    const range = Math.hypot(b.x2 - b.x, b.z2 - b.z);
    if (b.p < 0.7 && range > 1) jets.push({ id: b.id, x: b.x, y: 0, z: b.z, aim: Math.atan2(b.z2 - b.z, b.x2 - b.x), range, coneDegrees: 26, frost: b.frost });
    if (!b.frost && b.p > 0.25) fires.push({ id: b.id, x: b.x2, y: 0, z: b.z2, r: b.r * Math.min(1, (b.p - 0.25) * 4), tongues: 9 });
  }
  return { jets, fires };
}
