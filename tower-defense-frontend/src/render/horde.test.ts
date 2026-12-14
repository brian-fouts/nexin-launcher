import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { ROSTER, animatedNodes, gaitRate, Horde, modelUrl, yawFor, type HordeDraw, type RosterEntry } from "./horde";

describe("Tower Defense monsters are characters (owner: none of the old monster models)", () => {
  it("every monster kind is a character from the art package", () => {
    expect(Object.keys(ROSTER).sort()).toEqual(["brute", "grunt", "runner", "swarm"]);
    expect(Object.values(ROSTER).map((r) => r.model).sort()).toEqual(["centaur", "goblin", "minotaur", "warrok"]);
    expect(modelUrl("goblin")).toBe("/art/characters/game/goblin.glb");
  });

  it("plays the walk at the pace the monster moves, so feet don't slide", () => {
    // a 4-unit-tall character whose clip travels 0.8 heights/s: moving 3.2 units/s is the clip's own pace
    expect(gaitRate(3.2, 4, 0.8, false)).toBeCloseTo(1);
    expect(gaitRate(6.4, 4, 0.8, false)).toBeCloseTo(2);
    expect(gaitRate(3.2, 4, 0.8, true)).toBe(0); // frozen solid
    expect(gaitRate(0, 4, 0.8, false)).toBe(0.25); // never a dead stop while it's walking
  });

  it("faces where it is going (the models face +z)", () => {
    const forward = (yaw: number) => [Math.sin(yaw), Math.cos(yaw)]; // +z rotated by yaw about y
    for (const h of [0, 1, -2, 3]) {
      const [fx, fz] = forward(yawFor(h));
      expect(fx).toBeCloseTo(Math.cos(h));
      expect(fz).toBeCloseTo(Math.sin(h));
    }
  });
});

// The rest is the arcade's horde.test.ts (horde.ts is a shared copy, scripts/tests/test_shared_art.sh): the shared
// behaviour every game gets, TD included (step 1c static matrices, off-view culling, idle, clip, turn).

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

// art-director, Shroom World L5: the fire dragon snapped hunched and side-on for a frame as it started and stopped
// breathing (its attack clip is its "fly": the one action faded out and in, blending the rest pose in)
describe("Horde: a flier that attacks in its gait clip, and easing into a new facing", () => {
  function flier(turn?: number) {
    const roster: Record<string, RosterEntry> = { drake: { model: "x", name: "Drake", gait: "fly", height: 2, attack: "fly", rate: 1, ...(turn ? { turn } : {}) } };
    const h = new Horde("drake", 4, roster);
    const root = new THREE.Group();
    const bone = new THREE.Bone(); bone.name = "wing"; root.add(bone);
    const fly = new THREE.AnimationClip("fly", 1, [new THREE.NumberKeyframeTrack("wing.rotation[x]", [0, 0.5, 1], [0, 1, 0])]);
    const x = h as unknown as { template: THREE.Object3D; clips: Map<string, THREE.AnimationClip>; perHeight: number; ready: boolean; animated: Set<string> };
    x.template = root; x.clips = new Map([["fly", fly]]); x.perHeight = 0; x.ready = true; x.animated = animatedNodes(x.clips.values());
    return h;
  }

  it("starting and stopping the attack keeps the clip at full weight and its time running (no rest-pose blend, no jump)", () => {
    const h = flier();
    for (let i = 0; i < 20; i++) h.update([draw({})], 1 / 60);
    for (const attacking of [true, false, true]) {
      const a = inst(h), t0 = a.move.time;
      h.update([draw({ attacking })], 1 / 60);
      expect(a.move.getEffectiveWeight()).toBe(1);
      expect(a.move.time).toBeCloseTo((t0 + 1 / 60) % 1);
    }
  });

  it("with `turn` it eases into a new facing the shortest way round (~0.3 s), first placed at once", () => {
    const h = flier(10);
    h.update([draw({ heading: 0 })], 1 / 60);
    const y0 = inst(h).root.rotation.y;
    const want = y0 - Math.PI / 2; // a quarter turn
    const yaws: number[] = [];
    for (let i = 0; i < 24; i++) { h.update([draw({ heading: Math.PI / 2 })], 1 / 60); yaws.push(inst(h).root.rotation.y); }
    for (let i = 1; i < yaws.length; i++) expect(Math.abs(yaws[i] - yaws[i - 1])).toBeLessThan(0.3); // no jump between frames
    expect(Math.abs(yaws[0] - y0)).toBeLessThan(Math.PI / 2 * 0.2);
    expect(Math.abs(yaws[17] - want)).toBeLessThan(Math.PI / 2 * 0.06); // ~0.3 s: there
  });

  it("without `turn` (TD, Castle Squabble, other characters) it faces its heading at once, as before", () => {
    const h = flier();
    h.update([draw({ heading: 0 })], 1 / 60);
    const y0 = inst(h).root.rotation.y;
    h.update([draw({ heading: Math.PI / 2 })], 1 / 60);
    expect(inst(h).root.rotation.y).toBeCloseTo(y0 - Math.PI / 2);
  });

  it("easeYaw takes the short way across the wrap and never overshoots", async () => {
    const { easeYaw } = await import("./horde");
    expect(easeYaw(3, -3, 10, 1 / 60)).toBeGreaterThan(3); // 3 -> -3 is 0.28 rad forward, not 6 back
    expect(easeYaw(0, 1, 10, 1)).toBe(1);
  });
});
