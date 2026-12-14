import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { animatedNodes, Horde, type HordeDraw, type RosterEntry } from "./horde";
import { CastFrame } from "../../games/modelLayerLogic";

// A Horde with a tiny stand-in model (one bone) and "run" + "idle" clips, so the clip choice can be checked without a GLB.
function horde(): { h: Horde; run: THREE.AnimationClip; idle: THREE.AnimationClip } {
  const roster: Record<string, RosterEntry> = { hero: { model: "x", name: "Hero", gait: "run", height: 2 } };
  const h = new Horde("hero", 4, roster);
  const root = new THREE.Group();
  const bone = new THREE.Bone(); bone.name = "leg"; root.add(bone);
  const body = new THREE.Group(); body.name = "body"; body.position.set(0, 1, 0); root.add(body); // nothing animates it
  const run = new THREE.AnimationClip("run", 1, [new THREE.NumberKeyframeTrack("leg.rotation[x]", [0, 0.5, 1], [0, 1, 0])]);
  const idle = new THREE.AnimationClip("idle", 2, [new THREE.NumberKeyframeTrack("leg.rotation[x]", [0, 2], [0, 0])]);
  const x = h as unknown as { template: THREE.Object3D; clips: Map<string, THREE.AnimationClip>; perHeight: number; ready: boolean;
    animated: Set<string> };
  x.template = root; x.clips = new Map([["run", run], ["idle", idle]]); x.perHeight = 1; x.ready = true;
  x.animated = animatedNodes(x.clips.values());
  return { h, run, idle };
}
const draw = (o: Partial<HordeDraw>): HordeDraw => ({ id: 1, x: 0, y: 0, z: 0, heading: 0, scale: 1, speed: 0, frozen: false, tint: null, ...o });
type I = { root: THREE.Object3D; mixer: THREE.AnimationMixer; move: THREE.AnimationAction; idle?: THREE.AnimationAction; resting: boolean };
const inst = (h: Horde, id = 1) => (h as unknown as { live: Map<number, I> }).live.get(id)!;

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

  it("stop-start creates no new actions: clipAction is never called per frame (SW5)", () => {
    const { h } = horde();
    h.update([draw({ speed: 5 })], 1 / 60);
    const spy = vi.spyOn(THREE.AnimationMixer.prototype, "clipAction");
    for (let k = 0; k < 10; k++) for (let i = 0; i < 20; i++) h.update([draw(i < 10 ? { speed: 5 } : { speed: 0, still: true })], 1 / 60);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it("run/idle crossfade: no pop (weights sum to 1 every frame), blended over 0.15-0.25 s", () => {
    const { h } = horde();
    for (let i = 0; i < 30; i++) h.update([draw({ speed: 5 })], 1 / 60);
    for (const still of [true, false]) {
      let done = -1;
      for (let i = 0; i < 30; i++) {
        h.update([draw(still ? { speed: 0, still: true } : { speed: 5 })], 1 / 60);
        const a = inst(h);
        expect(a.move.getEffectiveWeight() + a.idle!.getEffectiveWeight()).toBeCloseTo(1, 2);
        if (done < 0 && (still ? a.idle! : a.move).getEffectiveWeight() > 0.999) done = i + 1;
      }
      expect(done / 60).toBeGreaterThanOrEqual(0.15);
      expect(done / 60).toBeLessThanOrEqual(0.25);
    }
  });

  it("on the stop the run clip freezes while it fades (no stride at zero ground speed), gone within 0.15 s", () => {
    const { h } = horde();
    for (let i = 0; i < 30; i++) h.update([draw({ speed: 5 })], 1 / 60);
    const leg = inst(h).root.getObjectByName("leg")!;
    let last = NaN, frames = 0;
    for (let i = 0; i < 30; i++) {
      h.update([draw({ speed: 5, still: true })], 1 / 60); // smoothed speed still high: the clip must not follow it
      const a = inst(h);
      expect(a.move.getEffectiveTimeScale()).toBe(0);
      if (a.move.getEffectiveWeight() > 0) frames = i + 1;
      last = leg.rotation.x;
    }
    expect(frames / 60).toBeLessThanOrEqual(0.15 + 1e-9);
    expect(last).toBeCloseTo(0); // the idle pose
  });

  it("without still, a monster keeps its gait (TD monsters unchanged)", () => {
    const { h } = horde();
    for (let i = 0; i < 30; i++) h.update([draw({ speed: 0 })], 1 / 60);
    expect(inst(h).resting).toBe(false);
  });
});

// plan docs/feedback-2026-12-13.md step 1c (SW23): three.js work per frame only for what is on screen and what moves
describe("Horde: cheap frames", () => {
  it("nodes no clip moves keep a fixed local matrix: not recomputed per frame; animated bones still are", () => {
    const { h } = horde();
    h.update([draw({ speed: 5 })], 1 / 60);
    const root = inst(h).root;
    const body = root.getObjectByName("body")!, leg = root.getObjectByName("leg")!;
    expect(body.matrixAutoUpdate).toBe(false);
    expect(body.matrix.elements[13]).toBe(1); // placed once, where it is
    expect(leg.matrixAutoUpdate).toBe(true);
    expect(root.matrixAutoUpdate).toBe(true); // moved every frame
    const still = vi.spyOn(body, "updateMatrix"), moving = vi.spyOn(leg, "updateMatrix");
    for (let i = 0; i < 5; i++) { h.update([draw({ speed: 5, x: i })], 1 / 60); h.group.updateMatrixWorld(); }
    expect(still).not.toHaveBeenCalled();
    expect(moving).toHaveBeenCalledTimes(5);
  });

  it("a character off view gets 0 mixer updates and no matrix work; back in view it animates again", () => {
    const { h } = horde();
    h.update([draw({ id: 1 }), draw({ id: 2 })], 1 / 60);
    const off = inst(h, 2);
    const mix = vi.spyOn(off.mixer, "update"), mats = vi.spyOn(off.root, "updateMatrixWorld");
    for (let i = 0; i < 10; i++) { h.update([draw({ id: 1 }), draw({ id: 2, off: true })], 1 / 60); h.group.updateMatrixWorld(); }
    expect(mix).not.toHaveBeenCalled();
    expect(mats).not.toHaveBeenCalled();
    expect(off.root.parent).toBeNull(); // out of the scene: not projected, no skeleton update
    expect(inst(h, 2)).toBe(off); // but kept: same character, same clip, no respawn
    h.update([draw({ id: 1 }), draw({ id: 2 })], 1 / 60);
    expect(off.root.parent).toBe(h.group);
    expect(mix).toHaveBeenCalledTimes(1);
  });

  it("a character that dies out of view plays its death in the scene", () => {
    const { h } = horde();
    h.update([draw({ id: 1, off: true })], 1 / 60);
    const a = inst(h);
    h.kill(1);
    h.update([], 1 / 60);
    expect(a.root.parent).toBe(h.group);
  });

  it("an off-view ModelLayer character (CastFrame -> Horde) is never mixed; on-view ones are, every frame", () => {
    const { h } = horde();
    const cast = new CastFrame({ hero: { model: "x", name: "Hero", gait: "run", height: 2 } });
    const list = [{ key: "a", kind: "hero", x: 50, y: 50 }, { key: "b", kind: "hero", x: 500, y: 50 }];
    const rect = [0, 0, 100, 100] as const;
    h.update(cast.build(list, rect, 1 / 60).get("hero")!, 1 / 60);
    const ids = cast.build(list, rect, 1 / 60).get("hero")!.map((d) => d.id);
    const on = vi.spyOn(inst(h, ids[0]).mixer, "update"), off = vi.spyOn(inst(h, ids[1]).mixer, "update");
    for (let i = 0; i < 20; i++) h.update(cast.build(list, rect, 1 / 60).get("hero")!, 1 / 60);
    expect(on).toHaveBeenCalledTimes(20);
    expect(off).toHaveBeenCalledTimes(0);
  });

  it("the dead list is compacted in place (no new array a frame)", () => {
    const { h } = horde();
    h.update([draw({ id: 1 }), draw({ id: 2 })], 1 / 60);
    h.kill(1); h.kill(2);
    const dead = (h as unknown as { dead: unknown[] }).dead;
    for (let i = 0; i < 400; i++) h.update([], 1 / 60); // past the corpse time: both released
    expect((h as unknown as { dead: unknown[] }).dead).toBe(dead);
    expect(dead).toHaveLength(0);
  });
});
