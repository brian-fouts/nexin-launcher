import { describe, expect, it } from 'vitest';
import * as THREE from "three";
import { HIT_SECONDS, airborneClips, fallHeight, rakeCurve, windCurve } from "./airborne";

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
  it("no dead start: a wind-up moves the legs from the first frames, then the strike takes over (owner 2026-12-11)", () => {
    const leg = (t: number) => quat(at(get("attack"), "mixamorigLeftUpLeg.quaternion", t)).angleTo(quat(at(hover, "mixamorigLeftUpLeg.quaternion", t)));
    expect(leg(0.15), "drawn back 0.15 s in").toBeGreaterThan(0.1);
    expect(windCurve(0.1)).toBeCloseTo(1);
    expect(windCurve(0.2)).toBe(0);
    expect(rakeCurve(0.1)).toBe(0);
    for (let u = 0; u <= 1.0001; u += 0.01) expect(rakeCurve(u) * windCurve(u), `u ${u}`).toBeLessThan(0.25); // one or the other
  });
  it("a model with no Mixamo hips (the dragons) is left as it is", () => {
    const dragon = [new THREE.AnimationClip("fly", 1, [rotX("DEF-spine.quaternion", [0])]), ground("sit")];
    expect(airborneClips(dragon)).toBe(dragon);
  });
});

// The Harpy as three's GLTFLoader loads it: its export has a same-named helper node under every bone, so the loader
// suffixes the animated bones ("mixamorigLeftUpLeg_1", "mixamorigHead_2"). The rake matched none of them and the attack
// was the plain hover (owner 2026-12-11: "it just doesnt have an attack animation anymore"). Measured on a prone rig
// shaped like the Harpy's (legs about 0.9 m, the bone's y down the leg as Mixamo has it, the model facing +z).
describe("the talon rake moves the talons on a Harpy-like rig (suffixed bone names)", () => {
  const BEAK_MIN = 0.15; // the head's lunge, m (was 0.04 m live: "weak in motion", 2026-12-11)
  const X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1);
  const rig = () => {
    const mk = (name: string, parent: THREE.Object3D | null, pos: [number, number, number], q = new THREE.Quaternion()) => {
      const b = new THREE.Bone(); b.name = name; b.position.set(...pos); b.quaternion.copy(q); parent?.add(b); return b;
    };
    const hips = mk("mixamorigHips", null, [0, 1, 0]);
    const spine2 = mk("mixamorigSpine2_2", hips, [0, 0.3, 0]);
    const neck = mk("mixamorigNeck_2", spine2, [0, 0.25, 0]);
    const head = mk("mixamorigHead_2", neck, [0, 0.15, 0]);
    const beak = mk("beak", head, [0, 0.1, 0.12]);
    const upLeg = mk("mixamorigLeftUpLeg_1", hips, [0.09, -0.06, 0], new THREE.Quaternion().setFromAxisAngle(Z, Math.PI));
    const leg = mk("mixamorigLeftLeg_1", upLeg, [0, 0.43, 0]);
    const foot = mk("mixamorigLeftFoot_1", leg, [0, 0.42, 0]);
    const toe = mk("mixamorigLeftToeBase_1", foot, [0, 0.1, 0.08]);
    const root = new THREE.Group(); root.add(hips);
    const still = (b: THREE.Bone) => new THREE.QuaternionKeyframeTrack(`${b.name}.quaternion`, [0, 2], [...b.quaternion.toArray(), ...b.quaternion.toArray()]);
    const prone = new THREE.Quaternion().setFromAxisAngle(X, 1.3).toArray(); // the hover lies the body flat, head forward
    const fly = new THREE.AnimationClip("fly", 2, [new THREE.VectorKeyframeTrack("mixamorigHips.position", [0, 2], [0, 1, 0, 0, 1, 0]),
      new THREE.QuaternionKeyframeTrack("mixamorigHips.quaternion", [0, 2], [...prone, ...prone]), ...[spine2, neck, head, upLeg, leg, foot, toe].map(still)]);
    return { root, toe, beak, fly };
  };
  const pose = (r: ReturnType<typeof rig>, clip: THREE.AnimationClip, t: number) => {
    const mixer = new THREE.AnimationMixer(r.root);
    mixer.clipAction(clip).play(); mixer.setTime(t); r.root.updateMatrixWorld(true);
    return { toe: r.toe.getWorldPosition(new THREE.Vector3()), beak: r.beak.getWorldPosition(new THREE.Vector3()) };
  };
  it("at the peak the talons swing well forward and down from the hover, the beak lunges, then both come back", () => {
    const r = rig();
    const clips = airborneClips([r.fly, new THREE.AnimationClip("attack", 3, [])]);
    const attack = clips.find((c) => c.name === "attack")!;
    const peak = 0.38 * r.fly.duration;
    const hover = pose(r, r.fly, peak), strike = pose(r, attack, peak);
    const toe = strike.toe.clone().sub(hover.toe), beak = strike.beak.clone().sub(hover.beak);
    expect(toe.z, "talons forward (m)").toBeGreaterThan(0.5);
    expect(toe.y, "talons down (m)").toBeLessThan(-0.3);
    expect(beak.length(), "beak lunge (m)").toBeGreaterThan(BEAK_MIN);
    const wound = pose(r, attack, 0.1 * r.fly.duration), atWind = pose(r, r.fly, 0.1 * r.fly.duration);
    expect(wound.beak.y - atWind.beak.y, "the head rears up in the wind-up (m)").toBeGreaterThan(0.03);
    expect(wound.beak.y - strike.beak.y, "then the beak drives down from the rear (m)").toBeGreaterThan(BEAK_MIN);
    expect(strike.toe.y, "still airborne: the talons stay off the ground").toBeGreaterThan(0.1);
    const end = pose(r, attack, r.fly.duration * 0.99), endHover = pose(r, r.fly, r.fly.duration * 0.99);
    expect(end.toe.distanceTo(endHover.toe)).toBeLessThan(1e-3);
  });
  it("the hit's jolt reaches suffixed bones too", () => {
    const r = rig();
    const hit = airborneClips([r.fly, new THREE.AnimationClip("hit", 1, [])]).find((c) => c.name === "hit")!;
    const head = (c: THREE.AnimationClip) => c.tracks.find((t) => t.name === "mixamorigHead_2.quaternion")!;
    const mid = new THREE.QuaternionLinearInterpolant(head(hit).times, head(hit).values, 4, new Float32Array(4)).evaluate(HIT_SECONDS / 4);
    expect(new THREE.Quaternion().fromArray(Array.from(mid)).angleTo(new THREE.Quaternion())).toBeGreaterThan(0.1);
  });
});
