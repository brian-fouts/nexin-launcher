import { describe, expect, it } from 'vitest';
import * as THREE from "three";
import { airborne, airborneClips, fallHeight } from "./airborne";

// a hover at 1.0 m hips height with tucked legs; a ground attack whose hips drop to 0.9 (it "lands")
const v = (name: string, ys: number[]) => new THREE.VectorKeyframeTrack(name, ys.map((_, i) => i), ys.flatMap((y) => [0, y, 0]));
const q = (name: string, w: number) => new THREE.QuaternionKeyframeTrack(name, [0], [0, 0, Math.sqrt(1 - w * w), w]);
const fly = new THREE.AnimationClip("fly", 2, [v("mixamorigHips.position", [1, 1.02, 1]), q("mixamorigHips.quaternion", 0.3), q("mixamorigLeftUpLeg.quaternion", 0.7),
  q("mixamorigLeftArm.quaternion", 0.5), q("mixamorigSpine.quaternion", 1)]);
const ground = (name: string) => new THREE.AnimationClip(name, 3, [v("mixamorigHips.position", [0.9, 0.85, 0.9]), q("mixamorigHips.quaternion", 0.95),
  q("mixamorigLeftUpLeg.quaternion", 1), q("mixamorigLeftArm.quaternion", 0.9), q("mixamorigSpine.quaternion", 0.8)]);
const track = (c: THREE.AnimationClip, n: string) => c.tracks.find((t) => t.name === n)!;
const hipsY = (c: THREE.AnimationClip) => [...track(c, "mixamorigHips.position").values].filter((_, i) => i % 3 === 1).map((y) => Math.round(y * 1000) / 1000);

describe("fliers never land except to die (owner 2026-12-10, the Harpy)", () => {
  it("root height stays at the hover's through idle / fly / attack / hit", () => {
    const clips = airborneClips([fly, ground("idle"), ground("attack"), ground("hit"), ground("die")]);
    for (const n of ["fly", "idle", "attack", "hit"]) expect(hipsY(clips.find((c) => c.name === n)!), n).toEqual([1, 1.02, 1]);
  });
  it("the swipe keeps its upper body, the legs stay tucked; a hit keeps the wings beating", () => {
    const a = airborne(ground("attack"), fly);
    expect(track(a, "mixamorigSpine.quaternion").values[3]).toBeCloseTo(0.8);
    expect(track(a, "mixamorigLeftArm.quaternion").values[3]).toBeCloseTo(0.9);
    expect(track(a, "mixamorigLeftUpLeg.quaternion").values[3]).toBeCloseTo(0.7);
    expect(track(a, "mixamorigHips.quaternion").values[3]).toBeCloseTo(0.95); // upright: the hover lies flat
    expect(a.duration).toBe(3);
    const h = airborne(ground("hit"), fly, true);
    expect(track(h, "mixamorigLeftArm.quaternion").values[3]).toBeCloseTo(0.5);
    expect(track(h, "mixamorigSpine.quaternion").values[3]).toBeCloseTo(0.8);
  });
  it("only the death comes down: it falls from the air to the ground", () => {
    const die = airborneClips([fly, ground("die")]).find((c) => c.name === "die")!;
    expect(hipsY(die)).toEqual([0.9, 0.85, 0.9]); // its own clip, untouched
    expect(fallHeight(80, 0, 2)).toBe(80);
    expect(fallHeight(80, 1, 2)).toBeLessThan(80);
    expect(fallHeight(80, 2, 2)).toBe(0);
    expect(fallHeight(80, 5, 2)).toBe(0);
  });
  it("a model with no Mixamo hips (the dragons) is left as it is", () => {
    const dragonFly = new THREE.AnimationClip("fly", 1, [q("DEF-spine.quaternion", 1)]);
    const c = ground("sit");
    expect(airborne(c, dragonFly)).toBe(c);
  });
});
