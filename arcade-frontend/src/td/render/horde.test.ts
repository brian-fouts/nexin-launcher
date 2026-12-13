import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { Horde, type HordeDraw, type RosterEntry } from "./horde";

// A Horde with a tiny stand-in model (one bone) and "run" + "idle" clips, so the clip choice can be checked without a GLB.
function horde(): { h: Horde; run: THREE.AnimationClip; idle: THREE.AnimationClip } {
  const roster: Record<string, RosterEntry> = { hero: { model: "x", name: "Hero", gait: "run", height: 2 } };
  const h = new Horde("hero", 4, roster);
  const root = new THREE.Group();
  const bone = new THREE.Bone(); bone.name = "leg"; root.add(bone);
  const run = new THREE.AnimationClip("run", 1, [new THREE.NumberKeyframeTrack("leg.rotation[x]", [0, 0.5, 1], [0, 1, 0])]);
  const idle = new THREE.AnimationClip("idle", 2, [new THREE.NumberKeyframeTrack("leg.rotation[x]", [0, 2], [0, 0])]);
  const x = h as unknown as { template: THREE.Object3D; clips: Map<string, THREE.AnimationClip>; perHeight: number; ready: boolean };
  x.template = root; x.clips = new Map([["run", run], ["idle", idle]]); x.perHeight = 1; x.ready = true;
  return { h, run, idle };
}
const draw = (o: Partial<HordeDraw>): HordeDraw => ({ id: 1, x: 0, y: 0, z: 0, heading: 0, scale: 1, speed: 0, frozen: false, tint: null, ...o });
const inst = (h: Horde) => (h as unknown as { live: Map<number, { move: THREE.AnimationAction; idle?: THREE.AnimationAction; resting: boolean }> }).live.get(1)!;

describe("Horde: still characters don't run in place", () => {
  it("plays idle, not the gait, while still; back to the gait when moving", () => {
    const { h } = horde();
    h.update([draw({ speed: 5 })], 1 / 60);
    expect(inst(h).resting).toBe(false);
    h.update([draw({ speed: 0, still: true })], 1 / 60);
    for (let i = 0; i < 30; i++) h.update([draw({ speed: 0, still: true })], 1 / 60); // past the crossfade
    const a = inst(h);
    expect(a.resting).toBe(true);
    expect(a.idle!.getEffectiveWeight()).toBeCloseTo(1);
    expect(a.move.getEffectiveWeight()).toBeCloseTo(0);
    h.update([draw({ speed: 5 })], 1 / 60);
    for (let i = 0; i < 30; i++) h.update([draw({ speed: 5 })], 1 / 60);
    expect(inst(h).resting).toBe(false);
    expect(inst(h).move.getEffectiveWeight()).toBeCloseTo(1);
  });

  it("sliding fast (still: true at speed) keeps the legs still too", () => {
    const { h } = horde();
    for (let i = 0; i < 30; i++) h.update([draw({ speed: 8, still: true })], 1 / 60);
    expect(inst(h).resting).toBe(true);
    expect(inst(h).move.getEffectiveWeight()).toBeCloseTo(0);
  });

  it("without still, a monster keeps its gait (TD monsters unchanged)", () => {
    const { h } = horde();
    for (let i = 0; i < 30; i++) h.update([draw({ speed: 0 })], 1 / 60);
    expect(inst(h).resting).toBe(false);
  });
});
