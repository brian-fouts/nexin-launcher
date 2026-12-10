import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { HIT_SECONDS, airborneClips, fallHeight, rakeCurve } from "./airborne";

// A hover (prone, flapping) and Mixamo ground clips whose hips drop and whose hips flip the body upright.
const vec = (name: string, ys: number[]) => new THREE.VectorKeyframeTrack(name, ys.map((_, i) => i), ys.flatMap((y) => [0, y, 0]));
const rotX = (name: string, angles: number[]) => new THREE.QuaternionKeyframeTrack(name, angles.map((_, i) => i),
  angles.flatMap((a) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), a).toArray()));
const hover = new THREE.AnimationClip("fly", 2, [vec("mixamorigHips.position", [1, 1.02, 1]), rotX("mixamorigHips.quaternion", [1.3, 1.3, 1.3]),
  rotX("mixamorigLeftArm.quaternion", [0, 0.8, 0]), rotX("mixamorigLeftUpLeg.quaternion", [0.2, 0.2, 0.2]),
  rotX("mixamorigSpine1.quaternion", [0, 0, 0]), rotX("mixamorigSpine2.quaternion", [0, 0, 0]), rotX("mixamorigHead.quaternion", [0, 0, 0])]);
const ground = (name: string) => new THREE.AnimationClip(name, 3, [vec("mixamorigHips.position", [0.9, 0.85, 0.9]),
  rotX("mixamorigHips.quaternion", [0, 0, 0]), rotX("mixamorigLeftArm.quaternion", [1.5, 1.5, 1.5])]);
const clips = airborneClips([hover, ground("idle"), ground("attack"), ground("hit"), ground("die")]);
const get = (n: string) => clips.find((c) => c.name === n)!;
/** A bone's rotation (a quaternion) in a clip at time t. */
const at = (c: THREE.AnimationClip, track: string, t: number) => {
  const tr = c.tracks.find((x) => x.name === track)!;
  const n = tr.getValueSize();
  const it = n === 4 ? new THREE.QuaternionLinearInterpolant(tr.times, tr.values, 4, new Float32Array(4)) : new THREE.LinearInterpolant(tr.times, tr.values, n, new Float32Array(n));
  return Array.from(it.evaluate(t));
};
const quat = (a: number[]) => new THREE.Quaternion().fromArray(a);
/** The body's pitch change vs the hover: hips and chest together. */
const bodyTurn = (c: THREE.AnimationClip, t: number) => {
  const body = (k: THREE.AnimationClip) => ["Hips", "Spine1", "Spine2"].reduce((q, b) => q.multiply(quat(at(k, `mixamorig${b}.quaternion`, t))), new THREE.Quaternion());
  return THREE.MathUtils.radToDeg(body(c).angleTo(body(hover)));
};
const times = (d: number) => Array.from({ length: 21 }, (_, i) => (i / 20) * d);

describe("fliers fight flying (owner 2026-12-10, the Harpy)", () => {
  it("root height stays at the hover's through idle / fly / attack / hit; only the death comes down", () => {
    for (const n of ["fly", "idle", "attack", "hit"]) for (const t of times(get(n).duration)) expect(at(get(n), "mixamorigHips.position", t)[1], n).toBeGreaterThan(0.99);
    expect(at(get("die"), "mixamorigHips.position", 0)[1]).toBeCloseTo(0.9); // its own clip
    expect(fallHeight(80, 0, 2)).toBe(80);
    expect(fallHeight(80, 1, 2)).toBeLessThan(80);
    expect(fallHeight(80, 2, 2)).toBe(0);
  });
  it("no flip: the body keeps the hover's pitch (within 20 deg) through attack and hit", () => {
    for (const n of ["attack", "hit"]) for (const t of times(get(n).duration)) expect(bodyTurn(get(n), t), `${n} ${t}`).toBeLessThan(20);
    expect(get("hit").duration).toBe(HIT_SECONDS);
  });
  it("the wings keep flapping through attack and hit (the hover's arms, not a wing swipe)", () => {
    for (const n of ["attack", "hit"]) for (const t of times(get(n).duration)) {
      expect(quat(at(get(n), "mixamorigLeftArm.quaternion", t)).angleTo(quat(at(hover, "mixamorigLeftArm.quaternion", t))), `${n} ${t}`).toBeLessThan(1e-3);
    }
    const arm = times(2).map((t) => quat(at(get("attack"), "mixamorigLeftArm.quaternion", t)).angleTo(new THREE.Quaternion()));
    expect(Math.max(...arm) - Math.min(...arm)).toBeGreaterThan(0.5); // it beats
  });
  it("the strike is a talon rake: the legs swing out from the hover and back", () => {
    const leg = (t: number) => quat(at(get("attack"), "mixamorigLeftUpLeg.quaternion", t)).angleTo(quat(at(hover, "mixamorigLeftUpLeg.quaternion", t)));
    expect(leg(0)).toBeLessThan(1e-3);
    expect(leg(2 * 0.38)).toBeGreaterThan(1.5); // the peak (rakeCurve = 1)
    expect(leg(2)).toBeLessThan(1e-3);
    expect(rakeCurve(0.38)).toBeCloseTo(1);
  });
  it("a model with no Mixamo hips (the dragons) is left as it is", () => {
    const dragon = [new THREE.AnimationClip("fly", 1, [rotX("DEF-spine.quaternion", [0])]), ground("sit")];
    expect(airborneClips(dragon)).toBe(dragon);
  });
});
