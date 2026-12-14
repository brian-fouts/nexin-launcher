// Plan docs/arcade/flintlock-flags.md "Player feedback 88f19bce, d09785f7, 89006b01" step 3: walk and shoot with
// directional legs (89006b01; art AD5 rulings 1-4, CTO FW1), bodies that lie until the respawn (d09785f7; CTO FD4,
// FD5; art AD7) and the muzzle flash from the animated gun (AD8).
import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { CONTACT, DIR_CLIPS, FADE, GROUND_MPS, LOCO, LegBlend, UNITS_PER_M, dirWeights, pickClips, slideFree, type ClipPick,
  type ClipState } from "./flintlockAnim";

const gunUpdates: [number, any, boolean][] = [];
vi.mock("../art/longGuns", () => ({
  LongGun: class {
    template: any = { fire: "spread", anchors: { muzzle: new THREE.Vector3(0, 0, 1) } };
    dropped = false; position = new THREE.Vector3(); quaternion = new THREE.Quaternion();
    calibrate() {} setGun() {} dispose() {}
    update(dt: number, clip: any, dead: boolean) { gunUpdates.push([dt, clip && { ...clip }, dead]); }
  },
  loadGun: () => Promise.resolve(null), muzzleFx: () => ({ emit() {} }),
}));
import { Gunner, withLayers, type GunnerArt } from "./flintlockGunner";

const DT = 1 / 60;
const S = (o: Partial<ClipState> = {}): ClipState => ({ dead: false, hit: false, attack: false, jump: "ground", speed: 0, cranking: false, ...o });
const pick = (): ClipPick => ({ body: "", upper: null, scale: 1, fade: FADE });

describe("walk and shoot: the clip pick (89006b01)", () => {
  it("moving + firing keeps the legs on the run and fires on the upper body; standing + firing stays attack", () => {
    const p = pick();
    expect(pickClips(S({ attack: true, speed: 250 }), p)).toMatchObject({ body: "run@legs", upper: "attack@upper" });
    expect(pickClips(S({ attack: true, speed: 0 }), p)).toMatchObject({ body: "attack", upper: null });
    expect(pickClips(S({ attack: true, speed: 10 }), p)).toMatchObject({ body: "attack", upper: null }); // below MOVING
  });

  it("the volley gun cranking while moving picks the walk set under attack@upper; plain cranking walks", () => {
    const p = pick();
    expect(pickClips(S({ attack: true, cranking: true, speed: 125 }), p)).toMatchObject({ body: "walk@legs", upper: "attack@upper" });
    expect(pickClips(S({ cranking: true, speed: 125 }), p)).toMatchObject({ body: "walk", upper: null });
    expect(pickClips(S({ attack: true, cranking: true }), p)).toMatchObject({ body: "attack", upper: null });
  });

  it("a body keeps die whatever else is on", () => {
    expect(pickClips(S({ dead: true, attack: true, speed: 250, cranking: true }), pick())).toMatchObject({ body: "die", upper: null });
  });

  it("timeScale is each loop's slide-free rate (art ruling 1): runs ~1.33 at 250 u/s, walks ~1.68 at 125 u/s", () => {
    expect(slideFree("run", 250)).toBeCloseTo(1.33, 2);
    for (const n of ["run_back", "run_left", "run_right"]) expect(slideFree(n, 250)).toBeGreaterThan(1.29), expect(slideFree(n, 250)).toBeLessThan(1.34);
    for (const n of DIR_CLIPS.walk) expect(slideFree(n, 125)).toBeCloseTo(1.68, 1);
    expect(slideFree("run", 350)).toBeCloseTo(1.86, 2); // haste: no cap
    expect(slideFree("run", 250) * GROUND_MPS.run * UNITS_PER_M).toBeCloseTo(250); // the feet move at the ground speed
  });
});

describe("4-way leg blend by the move-vs-aim angle (AD5)", () => {
  const w = [0, 0, 0, 0];
  it("90 deg from the aim strafes, 180 backpedals, 270 strafes the other way", () => {
    expect(dirWeights(0, w)).toEqual([1, 0, 0, 0]);
    expect(dirWeights(Math.PI / 2, w)).toEqual([0, 1, 0, 0]); // the Gunner's right: run_right
    expect(dirWeights(Math.PI, w)).toEqual([0, 0, 1, 0]); // run_back
    expect(dirWeights(-Math.PI, w)).toEqual([0, 0, 1, 0]);
    expect(dirWeights(-Math.PI / 2, w).map((v) => Math.round(v * 1e9) / 1e9)).toEqual([0, 0, 0, 1]); // run_left
  });

  it("diagonals blend the two neighbours half and half; the weights always sum to 1", () => {
    expect(dirWeights(Math.PI / 4, w).map((v) => +v.toFixed(6))).toEqual([0.5, 0.5, 0, 0]);
    expect(dirWeights((3 * Math.PI) / 4, w).map((v) => +v.toFixed(6))).toEqual([0, 0.5, 0.5, 0]);
    expect(dirWeights(-Math.PI / 4, w).map((v) => +v.toFixed(6))).toEqual([0.5, 0, 0, 0.5]);
    for (let r = -7; r <= 7; r += 0.37) {
      const s = dirWeights(r, w);
      expect(s.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
      expect(s.filter((v) => v > 0).length).toBeLessThanOrEqual(2);
    }
  });

  it("every directional loop has a contact entry (art ruling 4); run lands at 0.38, the rest at 0", () => {
    for (const n of LOCO) expect(CONTACT[n], n).toBeTypeOf("number"), expect(GROUND_MPS[n], n).toBeGreaterThan(0);
    expect(CONTACT.run).toBe(0.38);
    const b = new LegBlend();
    expect(b.time("run", 0.5)).toBeCloseTo(0.19);
    expect(b.time("run_back", 0.5)).toBe(0);
  });

  it("one shared phase at the weight-mixed slide-free period; a missing loop's weight goes to forward", () => {
    const dur = (n: string) => (n.startsWith("run") ? 0.5 : 1);
    const b = new LegBlend();
    b.step(0, "run", Math.PI / 2, 250, dur);
    for (let i = 0; i < 30; i++) b.step(DT, "run", Math.PI / 2, 250, dur);
    const period = 0.5 / slideFree("run_right", 250);
    expect(b.phase).toBeCloseTo((30 * DT / period) % 1, 6);
    const none = new LegBlend();
    none.step(DT, "run", Math.PI / 2, 250, (n) => (n === "run" ? 0.5 : 0));
    expect(none.w).toEqual([1, 0, 0, 0]);
  });

  it("a reversal eases through the strafe instead of popping (rule 7); a reset takes the new angle at once", () => {
    const dur = () => 0.5, b = new LegBlend();
    b.step(DT, "run", 0, 250, dur);
    b.step(DT, "run", Math.PI - 0.01, 250, dur);
    expect(b.w[0]).toBeGreaterThan(0.5); // still mostly forward a frame later
    let side = 0;
    for (let i = 0; i < 30; i++) { b.step(DT, "run", Math.PI - 0.01, 250, dur); side = Math.max(side, b.w[1] + b.w[3]); }
    expect(side).toBeGreaterThan(0.9); // went through a strafe
    expect(b.w[2]).toBeGreaterThan(0.9);
    b.reset();
    b.step(DT, "run", 0, 250, dur);
    expect(b.w[0]).toBe(1);
  });
});

// A tiny Gunner rig with every clip the game plays (directional loops included).
function rig(): GunnerArt {
  const bone = (n: string) => Object.assign(new THREE.Bone(), { name: `mixamorig${n}` });
  const hips = bone("Hips"), spine = bone("Spine"), arm = bone("LeftArm"), leg = bone("LeftUpLeg"), cloak = bone("Cloak1");
  hips.add(spine, leg); spine.add(arm, cloak);
  const root = new THREE.Group(); root.add(hips);
  const len: Record<string, number> = { idle: 1, aim: 1, attack: 0.5, hit: 0.4, die: 1.2, jump_up: 0.13, jump_air: 1, jump_land: 0.27 };
  for (const n of DIR_CLIPS.run) len[n] = 0.5;
  for (const n of DIR_CLIPS.walk) len[n] = 1;
  const clips = new Map(Object.entries(len).map(([n, d]) => [n, new THREE.AnimationClip(n, d,
    ["Hips", "Spine", "LeftArm", "LeftUpLeg", "Cloak1"].map((b) => new THREE.QuaternionKeyframeTrack(`mixamorig${b}.quaternion`,
      [0, d], [0, 0, 0, 1, 0, 0, 0, 1])))]));
  return { body: root, clips: withLayers(clips), gun: null as any, mats: [[], []] as any };
}

const frameOf = (o: Partial<Parameters<Gunner["update"]>[2]> = {}) => ({ x: 0, y: 0, z: 0, a: 0, speed: 0, rel: 0, air: false,
  input: false, cranking: false, shield: false, shieldLeft: 0, ...o });

describe("the legs on the mixer (FW1, AD5)", () => {
  it("strafing while firing: run_right@legs carries the legs, attack@upper fires; no action made per frame", () => {
    const spy = vi.spyOn(THREE.AnimationMixer.prototype, "clipAction");
    const g = new Gunner(rig(), 0, new THREE.Group());
    const made = spy.mock.calls.length;
    const acts = (g as any).acts as Map<string, THREE.AnimationAction>;
    const w = (n: string) => acts.get(n)!.getEffectiveWeight();
    let now = 0;
    const go = (n: number, o: Partial<Parameters<Gunner["update"]>[2]>) => { for (let i = 0; i < n; i++) { now += 1000 * DT; g.update(now, DT, frameOf(o)); } };
    go(30, { speed: 250, rel: Math.PI / 2 });
    expect(w("run_right")).toBeCloseTo(1);
    expect(w("run")).toBeCloseTo(0);
    g.pulse("attack", now);
    go(15, { speed: 250, rel: Math.PI / 2 });
    expect(w("run_right@legs")).toBeCloseTo(1);
    expect(w("attack@upper")).toBeCloseTo(1);
    expect(acts.get("attack")!.isRunning()).toBe(false); // never the full-body attack while moving
    go(40, { speed: 250, rel: Math.PI });
    expect(w("run_back")).toBeGreaterThan(0.95);
    go(40, { speed: 125, rel: Math.PI / 4, cranking: true });
    expect(w("walk") + w("walk_right")).toBeCloseTo(1);
    expect(w("walk")).toBeCloseTo(0.5, 1); // the diagonal: half forward, half strafe
    expect(spy.mock.calls.length).toBe(made); // FW1: nothing made per frame
    spy.mockRestore();
    g.dispose();
  });

  it("all four loops sit on one phase: each loop's time is (phase + contact) x its length", () => {
    const g = new Gunner(rig(), 0, new THREE.Group());
    const acts = (g as any).acts as Map<string, THREE.AnimationAction>, legs = (g as any).legs as LegBlend;
    for (let i = 0; i < 20; i++) g.update(i * 16, DT, frameOf({ speed: 250, rel: Math.PI / 3 }));
    for (const n of DIR_CLIPS.run) expect(acts.get(n)!.time, n).toBeCloseTo(legs.time(n, 0.5), 6);
    g.dispose();
  });
});

describe("bodies lie until the respawn (d09785f7, FD4, FD5, AD7)", () => {
  it("a Gunner seen falling plays die once, holds the last frame, then its mixer stops", () => {
    const g = new Gunner(rig(), 1, new THREE.Group());
    const acts = (g as any).acts as Map<string, THREE.AnimationAction>, mixer = (g as any).mixer as THREE.AnimationMixer;
    g.update(0, DT, frameOf({ speed: 250 }));
    const die = acts.get("die")!;
    expect(die.loop).toBe(THREE.LoopOnce);
    expect(die.clampWhenFinished).toBe(true);
    const upd = vi.spyOn(mixer, "update");
    let frames = 0;
    for (let t = 0; t < 1.2 + FADE + 0.1; t += DT) { g.lie(DT, { x: 5, y: 5, z: 0, a: 0 }, false); frames++; }
    expect(die.time).toBeCloseTo(1.2);
    expect(die.getEffectiveWeight()).toBeCloseTo(1);
    expect(g.still).toBe(true);
    const calls = upd.mock.calls.length;
    expect(calls).toBeLessThan(frames);
    for (let i = 0; i < 60; i++) g.lie(DT, { x: 5, y: 5, z: 0, a: 0 }, false);
    expect(upd.mock.calls.length).toBe(calls); // held: no skinning work per idle body
    g.dispose();
  });

  it("a body first seen already dead lies in the final frame at once, the gun flat beside it, no replayed fall", () => {
    const g = new Gunner(rig(), 0, new THREE.Group());
    const die = ((g as any).acts as Map<string, THREE.AnimationAction>).get("die")!;
    gunUpdates.length = 0;
    g.lie(DT, { x: 100, y: 200, z: 64, a: 1 }, true);
    expect(die.time).toBeCloseTo(1.2);
    expect(die.getEffectiveWeight()).toBe(1);
    expect(g.still).toBe(true);
    expect(gunUpdates.map(([dt, c, dead]) => [dt, c.name, c.time, dead])).toEqual([[0, "die", 1.2, true], [1, "die", 1.2, true]]);
    const y = g.root.position.y;
    g.lie(DT, { x: 100, y: 200, z: 90, a: 2 }, false); // a later eased ground never moves a lying body (no sink, no pop)
    expect(g.root.position.y).toBe(y);
    g.dispose();
  });

  it("AD7: a death seen live crossfades from the run into die over FADE (~0.15 s), never a one-frame pop", () => {
    const g = new Gunner(rig(), 0, new THREE.Group());
    const acts = (g as any).acts as Map<string, THREE.AnimationAction>;
    for (let i = 0; i < 30; i++) g.update(i * 16, DT, frameOf({ speed: 250 }));
    const ws: number[] = [];
    for (let t = 0; t < FADE + DT; t += DT) { g.lie(DT, { x: 0, y: 0, z: 0, a: 0 }, false); ws.push(acts.get("die")!.getEffectiveWeight()); }
    expect(ws[0]).toBeLessThan(0.35); // the first frame is still mostly the run
    expect(ws.some((w) => w > 0.4 && w < 0.6)).toBe(true); // halfway through
    expect(ws[ws.length - 1]).toBeCloseTo(1);
    expect(FADE).toBeCloseTo(0.15);
    g.dispose();
  });

  it("FD4: dead -> alive snaps to the spawn on the standing clip at full weight, no blend from the body", () => {
    const g = new Gunner(rig(), 0, new THREE.Group());
    const acts = (g as any).acts as Map<string, THREE.AnimationAction>;
    g.lie(DT, { x: 0, y: 0, z: 0, a: 0 }, true);
    g.update(1000, DT, frameOf({ x: 2000, y: 900 }));
    expect(g.dead).toBe(false);
    expect(g.root.position.x).toBeCloseTo(2000 / UNITS_PER_M);
    expect(acts.get("aim")!.getEffectiveWeight()).toBe(1);
    expect(acts.get("die")!.isScheduled()).toBe(false);
    g.dispose();
  });

  it("the spawn event alone (death never seen) also snaps the clips", () => {
    const g = new Gunner(rig(), 0, new THREE.Group());
    const acts = (g as any).acts as Map<string, THREE.AnimationAction>;
    for (let i = 0; i < 10; i++) g.update(i * 16, DT, frameOf({ speed: 250 }));
    g.update(200, DT, frameOf({ snap: true }));
    expect(acts.get("aim")!.getEffectiveWeight()).toBe(1);
    expect(acts.get("run")!.isScheduled()).toBe(false);
    g.dispose();
  });
});

describe("the muzzle flash leaves the animated gun (AD8)", () => {
  it("a shot flashes once, after the frame's pose, at the gun's muzzle anchor", () => {
    const g = new Gunner(rig(), 0, new THREE.Group());
    const gun = (g as any).gun;
    g.muzzle();
    expect(g.flashes).toBe(0); // waits for this frame's pose
    gun.position.set(1, 2, 3);
    g.update(0, DT, frameOf({ speed: 250 }));
    expect(g.flashes).toBe(1);
    expect(g.muzzleAt.toArray()).toEqual([1, 2, 4]); // the anchor (0, 0, 1) on the gun at (1, 2, 3)
    g.update(16, DT, frameOf({ speed: 250 }));
    expect(g.flashes).toBe(1);
    g.lie(DT, { x: 0, y: 0, z: 0, a: 0 }, true);
    g.muzzle(); // a body never fires
    g.lie(DT, { x: 0, y: 0, z: 0, a: 0 }, false);
    expect(g.flashes).toBe(1);
    g.dispose();
  });
});
