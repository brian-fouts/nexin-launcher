// Flintlock Flags bug fix (level-art step 5 live review, round 2): the Gunner's cloak stood out as one long flat stiff
// slab when a run started. Mixamo's run/aim/idle/attack/hit/kneel leave the Cloak1..7 chain rigid on Spine2, so the
// run's ~40 deg chest lean stood the whole cloak out behind. flintlockCloak.ts hangs it from the pelvis instead. Guards:
// which clips count as rigid, the hang on a 40 deg lean (hem near hanging, behind the legs), the blend by weight (no
// pop), the mixer's own values put back before each update, and a Gunner's idle -> run start frame by frame.
import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { CLOAK_BONES, CloakHang, GAIT, rigidCloak } from "./flintlockCloak";

vi.mock("../art/longGuns", () => ({
  LongGun: class { template = null; dropped = false; calibrate() {} setGun() {} update() {} dispose() {} },
  loadGun: () => Promise.resolve(null), muzzleFx: () => ({ emit() {} }),
}));
import { Gunner, withLayers, type GunnerArt } from "./flintlockGunner";

const LEAN = THREE.MathUtils.degToRad(40); // the run's chest lean (Spine2), measured on the shipped run clip
const R = (deg: number) => THREE.MathUtils.degToRad(deg);

/** A Gunner-shaped rig in metres facing +Z: hips -> Spine2 -> Cloak1..7 (hanging down at rest), hips -> legs. */
function rig() {
  const bones = new Map<string, THREE.Bone>();
  const bone = (n: string, x: number, y: number, z: number, parent?: THREE.Object3D) => {
    const b = Object.assign(new THREE.Bone(), { name: `mixamorig${n}` });
    b.position.set(x, y, z);
    parent?.add(b);
    bones.set(n, b);
    return b;
  };
  const root = new THREE.Group();
  const hips = bone("Hips", 0, 0.9, 0, root), spine = bone("Spine2", 0, 0.35, 0, hips);
  let p: THREE.Object3D = bone("Cloak1", 0, 0.05, -0.14, spine);
  (p as THREE.Bone).quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI); // the chain runs down its +Y
  for (let i = 2; i <= CLOAK_BONES; i++) p = bone(`Cloak${i}`, 0, 0.18, 0, p);
  for (const [s, x] of [["Left", 0.1], ["Right", -0.1]] as const) {
    const up = bone(`${s}UpLeg`, x, -0.05, 0, hips), leg = bone(`${s}Leg`, 0, -0.42, 0, up);
    const foot = bone(`${s}Foot`, 0, -0.4, 0, leg);
    bone(`${s}ToeBase`, 0, -0.05, 0.12, foot);
  }
  root.updateMatrixWorld(true);
  return { root, bones, get: (n: string) => bones.get(n) ?? null };
}

const _a = new THREE.Vector3(), _b = new THREE.Vector3();
/** Hem angle from hanging straight down (deg), from the bones (Cloak1 -> Cloak7). */
function hem(r: ReturnType<typeof rig>): number {
  r.root.updateMatrixWorld(true);
  r.bones.get("Cloak1")!.getWorldPosition(_a); r.bones.get(`Cloak${CLOAK_BONES}`)!.getWorldPosition(_b);
  _b.sub(_a);
  return THREE.MathUtils.radToDeg(Math.acos(-_b.y / _b.length()));
}

describe("which clips leave the cloak rigid", () => {
  const clip = (bones: string[]) => new THREE.AnimationClip("c", 1, bones.map((b) =>
    new THREE.QuaternionKeyframeTrack(`mixamorig${b}.quaternion`, [0, 1], [0, 0, 0, 1, 0, 0, 0, 1])));
  it("Mixamo's clips (only the hem Cloak7 keyed, or no cloak track) are rigid; a baked chain is not", () => {
    expect(rigidCloak(clip(["Hips", "Spine2", "Cloak7"]))).toBe(true); // run, aim, idle as shipped
    expect(rigidCloak(clip(["Hips"]))).toBe(true);
    expect(rigidCloak(clip(["Hips", "Cloak1", "Cloak2", "Cloak7"]))).toBe(false); // die, jump_*, the baked walks
  });
});

describe("the pin: the upper-body layer's chest lean never carries the cloak (fix round 2, AD: slab over the shoulders)", () => {
  it("leaning Spine2 40 deg for a shot leaves the cloak hanging as the legs' chest has it; off again with the layer", () => {
    const r = rig(), c = new CloakHang(r.root, r.get);
    const rest = hem(r);
    const spine = r.bones.get("Spine2")!;
    spine.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), LEAN); // attack@upper leans the chest to aim
    r.root.updateMatrixWorld(true);
    const carried = hem(r);
    expect(carried - rest).toBeGreaterThan(30); // without the pin the whole cloak swings out with the chest
    c.apply(0, 0.02, null, 0, 1); // baked legs clip (w 0), the upper layer at full weight
    expect(Math.abs(hem(r) - rest)).toBeLessThan(1);
    c.restore(); // the next frame starts from the mixer's own values
    c.apply(0, 0.02, null, 0, 0.5); // the layer fading: half way
    expect(hem(r)).toBeGreaterThan(rest + 10);
    expect(hem(r)).toBeLessThan(carried - 10);
    c.restore();
    c.apply(0, 0.02, null, 0, 0); // the layer off: the mixer's pose untouched
    expect(hem(r)).toBeCloseTo(carried, 5);
  });

  it("pins to the legs' own chest when given (a run's lean stays on the cloak, only the shot's extra lean is taken out)", () => {
    const r = rig(), c = new CloakHang(r.root, r.get);
    const spine = r.bones.get("Spine2")!, runLean = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), R(15));
    spine.quaternion.copy(runLean);
    r.root.updateMatrixWorld(true);
    const run = hem(r);
    spine.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), R(15) + LEAN); // the shot leans further
    r.root.updateMatrixWorld(true);
    // the legs' chest on the pelvis: Hips -> Spine2 (here Spine2 sits right on the Hips)
    c.apply(0, 0.02, null, 0, 1, runLean);
    expect(Math.abs(hem(r) - run)).toBeLessThan(1);
  });
});

describe("the hang (40 deg chest lean, the run)", () => {
  it("rigid, the cloak stands out with the chest (the bug); hung, the hem is near hanging and behind the legs", () => {
    const r = rig();
    r.bones.get("Spine2")!.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), LEAN);
    expect(hem(r)).toBeGreaterThan(38); // the slab
    const h = new CloakHang(r.root, r.get);
    expect(h.ok).toBe(true);
    r.root.updateMatrixWorld(true);
    for (let i = 0; i < 30; i++) { h.restore(); h.apply(1, 0.02, GAIT.run, i / 25); }
    expect(hem(r)).toBeLessThan(22);
    expect(h.clearance()).toBeGreaterThanOrEqual(0);
  });

  it("a leg kicked back behind the cloak pushes it out (never through the leg)", () => {
    const r = rig();
    r.bones.get("RightUpLeg")!.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), R(-35)); // thigh swung back
    r.bones.get("RightLeg")!.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), R(-60)); // heel up behind
    const h = new CloakHang(r.root, r.get);
    r.root.updateMatrixWorld(true);
    h.apply(1, 0.02, GAIT.run, 0);
    expect(h.clearance()).toBeGreaterThanOrEqual(-0.005);
  });

  it("blends from the mixer's pose by the rigid clips' weight: no step as w goes 0 -> 1", () => {
    const tilt = (w: number) => {
      const r = rig();
      r.bones.get("Spine2")!.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), LEAN);
      r.root.updateMatrixWorld(true);
      new CloakHang(r.root, r.get).apply(w, 0.02, null, 0);
      return hem(r);
    };
    let prev = tilt(0);
    expect(prev).toBeGreaterThan(38); // w 0: the mixer's pose untouched
    for (let w = 0.05; w <= 1.0001; w += 0.05) {
      const t = tilt(w);
      expect(Math.abs(t - prev), `w ${w.toFixed(2)}`).toBeLessThan(3.5);
      prev = t;
    }
  });

  it("restore() puts back the mixer's values (the mixer only rewrites a bone whose blended value changed)", () => {
    const r = rig();
    r.bones.get("Spine2")!.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), LEAN);
    const h = new CloakHang(r.root, r.get);
    const before = [...Array(CLOAK_BONES)].map((_, i) => r.bones.get(`Cloak${i + 1}`)!.quaternion.clone());
    r.root.updateMatrixWorld(true);
    h.apply(1, 0.02, GAIT.run, 0.3);
    expect(r.bones.get("Cloak1")!.quaternion.angleTo(before[0])).toBeGreaterThan(0.1);
    h.restore();
    before.forEach((q, i) => expect(r.bones.get(`Cloak${i + 1}`)!.quaternion.angleTo(q)).toBeLessThan(1e-6));
  });
});

/** The rig as GunnerArt: aim and run Mixamo-style (cloak rigid, chest leaned in the run), jump_air with a baked cloak. */
function art(): { art: GunnerArt; r: ReturnType<typeof rig> } {
  const r = rig();
  const q = (deg: number) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), R(deg)).toArray();
  const spine = (d: number, deg: number) => new THREE.QuaternionKeyframeTrack("mixamorigSpine2.quaternion", [0, d], [...q(deg), ...q(deg)]);
  const hemKey = (d: number) => new THREE.QuaternionKeyframeTrack("mixamorigCloak7.quaternion", [0, d], [0, 0, 0, 1, 0, 0, 0, 1]);
  const clips = new Map<string, THREE.AnimationClip>();
  for (const [n, d, deg] of [["idle", 1, 2], ["aim", 1, 10], ["run", 0.53, 40], ["walk", 1, 15], ["attack", 0.5, 10], ["hit", 0.4, 5],
    ["die", 1.2, 0], ["jump_up", 0.13, 20], ["jump_land", 0.27, 20]] as const)
    clips.set(n, new THREE.AnimationClip(n, d, [spine(d, deg), hemKey(d)]));
  clips.set("jump_air", new THREE.AnimationClip("jump_air", 1, [spine(1, 20), ...[1, 2, 3, 4, 5, 6, 7].map((i) =>
    new THREE.QuaternionKeyframeTrack(`mixamorigCloak${i}.quaternion`, [0, 1], i === 1 ? [...q(150), ...q(150)] : [0, 0, 0, 1, 0, 0, 0, 1]))]));
  return { art: { body: r.root, clips: withLayers(clips), gun: null as any, mats: [[], []] as any }, r };
}

describe("a Gunner's idle -> run start (the live FAIL, 50 fps)", () => {
  it("the hem never stands out like the rigid run (<= 25 deg) and never jumps more than 4 deg a frame", () => {
    const { art: a } = art();
    const g = new Gunner(a, 0, new THREE.Group());
    const names = new Map<string, THREE.Object3D>();
    (g.root as THREE.Object3D).traverse((o) => names.set(o.name.replace(/^mixamorig/, ""), o));
    const tilt = () => {
      g.root.updateMatrixWorld(true);
      names.get("Cloak1")!.getWorldPosition(_a); names.get("Cloak7")!.getWorldPosition(_b);
      return THREE.MathUtils.radToDeg(Math.acos(-_b.sub(_a).y / _b.length()));
    };
    let now = 0, prev = -1;
    const frame = (speed: number, air = false) => {
      now += 20;
      g.update(now, 0.02, { x: 0, y: 0, z: air ? 30 : 0, a: 0, speed, air, input: speed > 0, cranking: false, shield: false, shieldLeft: 0 });
      const t = tilt();
      if (prev >= 0) expect(Math.abs(t - prev), `frame at ${now} ms`).toBeLessThan(4);
      expect(t).toBeLessThan(25);
      prev = t;
    };
    for (let i = 0; i < 25; i++) frame(0); // stand
    for (let i = 0; i < 40; i++) frame(250); // run off
    for (let i = 0; i < 25; i++) frame(0); // stop
    for (let i = 0; i < 20; i++) frame(250); // and again
    g.dispose();
  });
});
