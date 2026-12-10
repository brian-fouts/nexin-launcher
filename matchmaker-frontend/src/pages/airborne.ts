// Fliers never land except to die (owner 2026-12-10, the Harpy: "this is supposed to be a class that never lands. the
// animation lands in order to attack. the only time it should try to touch the ground is when it dies").
// A Mixamo flier's ground clips (attack, hit, ...) keep their upper body and the hips' turn (upright: the hover's lies the
// body flat, which tipped a swipe upside down) but take the hips' height (root) and the legs from its hover;
// `wings` also takes the arms (a hit: the wings keep beating). Kept in step with
// arcade-frontend/src/td/render/airborne.ts (Castle Squabble).
import * as THREE from 'three';

const LOWER = /^mixamorig\d*:?(Hips|(Left|Right)(UpLeg|Leg|Foot|ToeBase))$/;
const ARMS = /^mixamorig\d*:?(Left|Right)(Shoulder|Arm|ForeArm|Hand)$/;
const bone = (t: THREE.KeyframeTrack) => t.name.slice(0, t.name.lastIndexOf("."));

/** `clip` with its hips and legs (and arms, with `wings`) from `hover`; unchanged if the hover has no Mixamo hips. */
export function airborne(clip: THREE.AnimationClip, hover: THREE.AnimationClip, wings = false): THREE.AnimationClip {
  const take = (t: THREE.KeyframeTrack) => { const n = bone(t); return (LOWER.test(n) && !/Hips\.quaternion$/.test(t.name)) || (wings && ARMS.test(n)); };
  const from = hover.tracks.filter(take);
  if (!from.some((t) => /Hips$/.test(bone(t)))) return clip;
  const tracks = [...clip.tracks.filter((t) => !take(t)), ...from.map((t) => t.clone())];
  return new THREE.AnimationClip(clip.name, clip.duration, tracks);
}

/** A flier's clips made airborne: every clip but the hover and the death; `hit` keeps the wings beating too. */
export function airborneClips(clips: THREE.AnimationClip[], hover = "fly"): THREE.AnimationClip[] {
  const fly = clips.find((c) => c.name === hover);
  if (!fly) return clips;
  return clips.map((c) => (c === fly || c.name === "die" ? c : airborne(c, fly, c.name === "hit")));
}

/** Height above the ground of a flier falling dead: `altitude` at t = 0, down to 0 (accelerating) at `dur`. */
export function fallHeight(altitude: number, t: number, dur: number): number {
  const f = Math.min(1, Math.max(0, t / Math.max(dur, 1e-3)));
  return altitude * (1 - f * f);
}
