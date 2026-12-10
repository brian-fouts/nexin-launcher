// Fliers never land except to die (owner 2026-12-10, the Harpy: "this is supposed to be a class that never lands. the
// animation lands in order to attack. the only time it should try to touch the ground is when it dies"), and they
// fight flying (owner, same day: "it should mostly not flip. it shouldn't attack with its wings - it should attack with
// its beak or its feet"). So a Mixamo flier's attack and hit are made from its hover in code: the hips (root height and
// body pitch) and the arms (wings, still flapping) are the hover's; the attack rakes the talons forward and lunges the
// head; the hit jolts the spine back a little. Kept in step with arcade-frontend/src/td/render/airborne.ts (Castle Squabble).
import * as THREE from 'three';

const M = "^mixamorig\\d*:?";
// three's GLTFLoader makes node names unique with a "_1", "_2" suffix, and the Harpy's export has a same-named helper
// node under every bone, so its animated bones are "mixamorigLeftUpLeg_1" etc. Without this suffix the rake matched
// no track and the attack was the plain hover (owner 2026-12-11: "it just doesnt have an attack animation anymore").
const END = "(?:_\\d+)?$";
const bone = (t: THREE.KeyframeTrack) => t.name.slice(0, t.name.lastIndexOf("."));
const prop = (t: THREE.KeyframeTrack) => t.name.slice(t.name.lastIndexOf(".") + 1);
const ease = (u: number) => u * u * (3 - 2 * u);

/** Rotations (radians, about each bone's own x) at the strike's peak: the legs swing forward and down, the claws open. */
export const RAKE: [RegExp, number][] = [
  [new RegExp(M + "(Left|Right)UpLeg" + END), 2.1], [new RegExp(M + "(Left|Right)Leg" + END), -0.7],
  [new RegExp(M + "(Left|Right)Foot" + END), 0.6], [new RegExp(M + "Spine2" + END), 0.15], [new RegExp(M + "Neck" + END), 0.55],
  [new RegExp(M + "Head" + END), 0.4],
];
/** The hit: the chest and head knocked back (small: the body keeps its flying pitch). */
export const JOLT: [RegExp, number][] = [[new RegExp(M + "Spine1" + END), -0.18], [new RegExp(M + "Spine2" + END), -0.12],
  [new RegExp(M + "Head" + END), -0.25]];
/** The hit's length in seconds. */
export const HIT_SECONDS = 0.6;

/** The attack's strike, 0..1 over the clip (u = time / duration): a fast rake forward, a slower draw back. */
export function rakeCurve(u: number): number {
  const w = (u - 0.2) / 0.6;
  if (w <= 0 || w >= 1) return 0;
  return w < 0.3 ? ease(w / 0.3) : 1 - ease((w - 0.3) / 0.7);
}
/** The hit's knock, 0..1 over its length. */
export const joltCurve = (u: number) => (u <= 0 || u >= 1 ? 0 : Math.sin(Math.PI * Math.sqrt(u)));

/** The hover with `offsets` added on top (about each bone's own x, scaled by `curve(time / duration)`). */
export function overHover(name: string, hover: THREE.AnimationClip, duration: number, offsets: [RegExp, number][],
  curve: (u: number) => number): THREE.AnimationClip {
  const X = new THREE.Vector3(1, 0, 0), q = new THREE.Quaternion(), o = new THREE.Quaternion();
  const tracks = hover.tracks.map((t) => {
    const hit = prop(t) === "quaternion" ? offsets.find(([re]) => re.test(bone(t))) : undefined;
    if (!hit) return t.clone();
    const n = Math.max(2, Math.round(duration * 30) + 1), times = new Float32Array(n), values = new Float32Array(n * 4);
    const at = new THREE.QuaternionLinearInterpolant(t.times, t.values, 4, new Float32Array(4));
    for (let i = 0; i < n; i++) {
      const time = (i / (n - 1)) * duration;
      times[i] = time;
      q.fromArray(at.evaluate(Math.min(time, hover.duration)));
      q.multiply(o.setFromAxisAngle(X, hit[1] * curve(time / duration)));
      q.toArray(values, i * 4);
    }
    return new THREE.QuaternionKeyframeTrack(t.name, times as unknown as number[], values as unknown as number[]);
  });
  return new THREE.AnimationClip(name, duration, tracks);
}

/** A flier's clips: attack = a talon rake + beak lunge over the hover, hit = a small knock over it, the other ground
 *  clips = the hover itself; the death is its own (it falls). Unchanged if the hover has no Mixamo hips (the dragons). */
export function airborneClips(clips: THREE.AnimationClip[], hover = "fly"): THREE.AnimationClip[] {
  const fly = clips.find((c) => c.name === hover);
  if (!fly || !fly.tracks.some((t) => new RegExp(M + "Hips" + END).test(bone(t)))) return clips;
  return clips.map((c) => {
    if (c === fly || c.name === "die") return c;
    if (c.name === "attack") return overHover("attack", fly, fly.duration, RAKE, rakeCurve);
    if (c.name === "hit") return overHover("hit", fly, HIT_SECONDS, JOLT, joltCurve);
    return Object.assign(fly.clone(), { name: c.name });
  });
}

/** Height above the ground of a flier falling dead: `altitude` at t = 0, down to 0 (accelerating) at `dur`. */
export function fallHeight(altitude: number, t: number, dur: number): number {
  const f = Math.min(1, Math.max(0, t / Math.max(dur, 1e-3)));
  return altitude * (1 - f * f);
}
