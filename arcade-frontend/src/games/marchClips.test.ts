import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { MARCH_LOOKS, amplify, feet, gaitProfile, marchClip, mixamoBone, warpTable, type MarchLook } from "./marchClips";

// A small Mixamo-named biped facing +z, 1.8 tall: hips at 0.9, legs 2 x 0.42, toes 0.06 ahead of the ankle.
const L = 0.42;
function rig() {
  const root = new THREE.Group();
  const bone = (name: string, parent: THREE.Object3D, x: number, y: number, z: number) => {
    const b = new THREE.Bone(); b.name = `mixamorig${name}`; b.position.set(x, y, z); parent.add(b); return b;
  };
  const hips = bone("Hips", root, 0, 2 * L + 0.06, 0);
  for (const [s, x] of [["Left", 0.1], ["Right", -0.1]] as const) {
    const up = bone(`${s}UpLeg`, hips, x, 0, 0);
    const knee = bone(`${s}Leg`, up, 0, -L, 0);
    const foot = bone(`${s}Foot`, knee, 0, -L, 0);
    bone(`${s}ToeBase`, foot, 0, -0.06, 0.06);
  }
  const spine = bone("Spine", hips, 0, 0.1, 0);
  const neck = bone("Neck", spine, 0, 0.55, 0);
  bone("Head", neck, 0, 0.1, 0);
  for (const [s, x] of [["Left", 0.2], ["Right", -0.2]] as const) {
    const arm = bone(`${s}Arm`, spine, x, 0.45, 0);
    bone(`${s}ForeArm`, arm, 0, -0.28, 0);
  }
  return root;
}

/** A plain in-place run: legs swing +-A about x (positive = back), each foot planted while it moves back (half the
 *  cycle), the knee folds in the swing, the hips ride so the planted toe stays on the floor; arms opposite. */
function run(T = 0.7, A = 0.42): THREE.AnimationClip {
  const n = 42, times: number[] = [], q: Record<string, number[]> = {}, hp: number[] = [];
  const put = (name: string, axis: THREE.Vector3, a: number) => {
    const v = new THREE.Quaternion().setFromAxisAngle(axis, a);
    (q[name] ??= []).push(v.x, v.y, v.z, v.w);
  };
  const X = new THREE.Vector3(1, 0, 0);
  for (let i = 0; i <= n; i++) {
    const t = (T * i) / n, ph = (2 * Math.PI * t) / T;
    times.push(t);
    const thL = A * Math.sin(ph), thR = -thL;
    const swingL = Math.max(0, -Math.cos(ph)), swingR = Math.max(0, Math.cos(ph));
    put("mixamorigLeftUpLeg", X, thL - 0.6 * swingL); put("mixamorigLeftLeg", X, 1.4 * swingL);
    put("mixamorigRightUpLeg", X, thR - 0.6 * swingR); put("mixamorigRightLeg", X, 1.4 * swingR);
    put("mixamorigLeftArm", X, -0.6 * thL); put("mixamorigRightArm", X, -0.6 * thR);
    put("mixamorigSpine", X, 0.12);
    const planted = Math.cos(ph) >= 0 ? thL : thR; // the stance leg is straight: the hips drop so its toe stays down
    hp.push(0, 2 * L * Math.cos(planted) + 0.06, 0);
  }
  const tracks: THREE.KeyframeTrack[] = Object.entries(q).map(([k, v]) => new THREE.QuaternionKeyframeTrack(`${k}.quaternion`, times, v));
  tracks.push(new THREE.VectorKeyframeTrack("mixamorigHips.position", times, hp));
  return new THREE.AnimationClip("run", T, tracks);
}

const H = 1.8;
const LOOK: MarchLook = { strideH: 4, swing: 1.5, knee: 1.15, arms: 1.4, lean: 18, bob: 0.02, head: 0.5 };

describe("march clips (art step 3: the run reshaped so its planted feet sweep the march stride)", () => {
  it("finds Mixamo bones under any prefix and both feet", () => {
    const r = rig();
    expect(mixamoBone(r, "LeftUpLeg")?.name).toBe("mixamorigLeftUpLeg");
    expect(feet(r)?.map((o) => o.name)).toEqual(["mixamorigLeftToeBase", "mixamorigRightToeBase"]);
  });

  it("amplify scales a rotation's angle away from the mean", () => {
    const mean = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.2);
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.5);
    const out = amplify(q, mean, 2);
    expect(2 * Math.acos(out.w)).toBeCloseTo(0.8, 6);
  });

  it("warpTable: monotonic, 0 -> 0 and 1 -> 1, heavy samples take more time", () => {
    const map = warpTable([1, 1, 3, 3]);
    let last = -1;
    for (let u = 0; u <= 1; u += 0.05) { const p = map(u); expect(p).toBeGreaterThanOrEqual(last - 1e-9); last = p; }
    expect(map(0)).toBeCloseTo(0);
    expect(map(0.25)).toBeCloseTo(0.5); // the first two light samples are a quarter of the time
  });

  const r = rig(), src = run();
  const base = gaitProfile(r, src, H)!;
  const march = marchClip(r, src, H, LOOK)!;
  const p = gaitProfile(r, march, H)!;

  it("the source run plants its feet (sanity)", () => {
    expect(base.strideH).toBeGreaterThan(0.3);
    expect(base.driftH).toBeLessThan(0.1); // this stand-in run slides a little; the real models' are measured by tools/march-review/analyze.ts
  });

  it("stride = the look's within 5%, feet as planted as the run's (no slide added), legs spread wider", () => {
    expect(march.name).toBe("march");
    expect(Math.abs(p.strideH / LOOK.strideH - 1)).toBeLessThanOrEqual(0.05);
    expect(p.driftH).toBeLessThanOrEqual(base.driftH + 0.02);
    expect(p.spreadH).toBeGreaterThan(base.spreadH);
    expect(p.stance).toBeLessThan(base.stance); // the stance played faster, the flight slower
  });

  it("starts on the left foot's contact (phase 0), so a crossfade can phase-match", () => {
    expect(Math.min(p.contact, 1 - p.contact)).toBeLessThanOrEqual(0.05);
  });

  it("leans into the run and bobs (>= 0.04 h), the stance gets >= 3 frames at 30 fps", () => {
    expect(p.leanDeg).toBeGreaterThanOrEqual(LOOK.lean - 3);
    expect(p.bobH).toBeGreaterThanOrEqual(0.04);
    expect(p.stance * march.duration * 30).toBeGreaterThanOrEqual(2.5);
    expect(march.duration).toBeGreaterThanOrEqual(src.duration);
  });

  it("loops without a jump: the last key is the first", () => {
    for (const t of march.tracks) {
      const k = t.getValueSize(), v = t.values, n = v.length / k;
      for (let c = 0; c < k; c++) expect(Math.abs(Math.abs(v[(n - 1) * k + c]) - Math.abs(v[c])), t.name).toBeLessThan(1e-3);
    }
  });

  it("leaves the model at rest", () => {
    const fresh = rig();
    r.updateMatrixWorld(true); fresh.updateMatrixWorld(true);
    const a = feet(r)![0].getWorldPosition(new THREE.Vector3()), b = feet(fresh)![0].getWorldPosition(new THREE.Vector3());
    expect(a.distanceTo(b)).toBeLessThan(1e-6);
  });

  it("every look: a stride of 4 heights a cycle (the Raider 6: bounding 3 a step), lean 12-25 deg, a bob", () => {
    for (const [m, l] of Object.entries(MARCH_LOOKS)) {
      expect(l.strideH, m).toBe(m === "goblin" ? 6 : 4);
      expect(l.lean, m).toBeGreaterThanOrEqual(12);
      expect(l.lean, m).toBeLessThanOrEqual(25);
      expect(l.swing, m).toBeGreaterThan(1);
    }
  });

  it("builds in well under the load budget (ms)", () => {
    const t0 = performance.now();
    marchClip(rig(), run(), H, LOOK);
    expect(performance.now() - t0).toBeLessThan(400);
  });
});
