// Plan docs/arcade/flintlock-flags.md "Owner feedback: jump, not roll" step 5: the jump clips wired to jz, the A5 clip
// order (die > hit > jump_* > attack > run > aim, a shot or hit in the air on the upper body only), the A4 landing
// hand-off to run within 0.08 s, and J9 (clip actions made once per Gunner, never per jump).
import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { FADE, HANDOFF_FADE, JumpAnim, LAND_HANDOFF, fadeFor, pickClips, upperTrack, type ClipPick, type JumpPhase } from "./flintlockAnim";

vi.mock("../art/longGuns", () => ({
  LongGun: class { template = null; dropped = false; calibrate() {} setGun() {} update() {} dispose() {} },
  loadGun: () => Promise.resolve(null), muzzleFx: () => ({ emit() {} }),
}));
import { Gunner, withLayers, type GunnerArt } from "./flintlockGunner";

const DT = 1 / 60;
const pick = (): ClipPick => ({ body: "", upper: null, scale: 1, fade: FADE });
const S = (o: Partial<{ dead: boolean; hit: boolean; attack: boolean; jump: JumpPhase; speed: number }> = {}) =>
  ({ dead: false, hit: false, attack: false, jump: "ground" as JumpPhase, speed: 0, ...o });

/** Frames of (seconds, airborne, moving) through JumpAnim + pickClips: the body clip at each frame. */
function run(frames: [number, boolean, boolean][]) {
  const j = new JumpAnim(0.13, 0.27), out = pick(), seq: { t: number; body: string }[] = [];
  let t = 0;
  for (const [secs, air, moving] of frames)
    for (let i = 0; i < Math.round(secs / DT); i++) {
      t += DT;
      seq.push({ t, body: pickClips(S({ jump: j.step(DT, air, moving), speed: moving ? 250 : 0 }), out).body });
    }
  return seq;
}

describe("jump clips follow jz", () => {
  it("jump_up on the rise, jump_air while jz > 0, jump_land on touchdown, then aim when standing", () => {
    const seq = run([[0.2, false, false], [0.55, true, false], [0.5, false, false]]);
    const at = (t: number) => seq.find((f) => f.t >= t - 1e-9)!.body;
    expect(at(0.1)).toBe("aim");
    expect(at(0.22)).toBe("jump_up");
    expect(at(0.2 + 0.13 + 0.03)).toBe("jump_air");
    expect(at(0.74)).toBe("jump_air");
    expect(at(0.77)).toBe("jump_land");
    expect(at(0.75 + 0.25)).toBe("jump_land"); // the full 0.27 s land when standing
    expect(at(0.75 + 0.3)).toBe("aim");
    // each clip comes in once: no restarts frame to frame
    const changes = seq.filter((f, i) => i && f.body !== seq[i - 1].body).map((f) => f.body);
    expect(changes).toEqual(["jump_up", "jump_air", "jump_land", "aim"]);
  });

  it("A4: landing with move input held hands jump_land to run within 0.08 s", () => {
    const seq = run([[0.1, false, true], [0.55, true, true], [0.3, false, true]]);
    const land = seq.find((f) => f.body === "jump_land")!;
    const runAt = seq.find((f) => f.t > land.t && f.body === "run")!;
    const handoff = runAt.t - land.t + fadeFor("jump_land", "run"); // switch time + the fade to full run
    expect(handoff).toBeLessThanOrEqual(0.08 + 1e-9);
    expect(LAND_HANDOFF + HANDOFF_FADE).toBeLessThanOrEqual(0.08);
    expect(fadeFor("jump_air", "jump_land")).toBe(FADE); // every other change keeps the plan's 0.15 s
    expect(fadeFor("aim", "run")).toBe(FADE);
  });

  it("a new jump straight out of a landing starts at jump_up again", () => {
    const seq = run([[0.3, true, false], [0.05, false, false], [0.05, true, false]]);
    expect(seq.at(-1)!.body).toBe("jump_up");
  });
});

describe("A5 clip order: die > hit > jump_* > attack > run > aim", () => {
  it("on the ground, one full-body clip in order", () => {
    const p = pick();
    expect(pickClips(S({ dead: true, hit: true, attack: true, speed: 250, jump: "air" }), p)).toMatchObject({ body: "die", upper: null });
    expect(pickClips(S({ hit: true, attack: true, speed: 250 }), p)).toMatchObject({ body: "hit", upper: null });
    expect(pickClips(S({ attack: true, speed: 250 }), p)).toMatchObject({ body: "attack", upper: null });
    expect(pickClips(S({ speed: 250 }), p)).toMatchObject({ body: "run", upper: null, scale: 1 });
    expect(pickClips(S({ speed: 350 }), p).scale).toBe(1.4);
    expect(pickClips(S(), p)).toMatchObject({ body: "aim", upper: null });
  });

  it("in the air the legs keep the jump clip; firing or a hit plays on the upper body only (hit over attack)", () => {
    const p = pick();
    for (const ph of ["up", "air", "land"] as const) {
      expect(pickClips(S({ jump: ph, speed: 250 }), p)).toMatchObject({ body: `jump_${ph}`, upper: null });
      expect(pickClips(S({ jump: ph, attack: true }), p)).toMatchObject({ body: `jump_${ph}@legs`, upper: "attack@upper" });
      expect(pickClips(S({ jump: ph, hit: true, attack: true }), p)).toMatchObject({ body: `jump_${ph}@legs`, upper: "hit@upper" });
    }
  });

  it("the upper body is spine up, arms and head; hips, legs and the Cloak* chain stay with the legs", () => {
    for (const n of ["mixamorigSpine", "mixamorigSpine2", "mixamorigNeck", "mixamorigHead", "mixamorigLeftShoulder",
      "mixamorigRightForeArm", "mixamorigLeftHandIndex1", "mixamorig:RightHand"]) expect(upperTrack(`${n}.quaternion`), n).toBe(true);
    for (const n of ["mixamorigHips", "mixamorigCloak1", "mixamorigCloak7", "mixamorigLeftUpLeg", "mixamorigRightFoot",
      "mixamorigLeftToeBase"]) expect(upperTrack(`${n}.quaternion`), n).toBe(false);
  });
});

// A tiny Gunner rig: hips -> spine -> arm, hips -> leg, spine -> cloak; one quaternion track per bone in every clip.
function rig(): GunnerArt {
  const bone = (n: string) => Object.assign(new THREE.Bone(), { name: `mixamorig${n}` });
  const hips = bone("Hips"), spine = bone("Spine"), arm = bone("LeftArm"), leg = bone("LeftUpLeg"), cloak = bone("Cloak1");
  hips.add(spine, leg); spine.add(arm, cloak);
  const root = new THREE.Group(); root.add(hips);
  const len: Record<string, number> = { idle: 1, aim: 1, run: 0.7, walk: 1, attack: 0.5, hit: 0.4, die: 1.2,
    jump_up: 0.13, jump_air: 1, jump_land: 0.27 };
  const clips = new Map(Object.entries(len).map(([n, d]) => [n, new THREE.AnimationClip(n, d,
    ["Hips", "Spine", "LeftArm", "LeftUpLeg", "Cloak1"].map((b) => new THREE.QuaternionKeyframeTrack(`mixamorig${b}.quaternion`,
      [0, d], [0, 0, 0, 1, 0, 0, 0, 1])))]));
  return { body: root, clips: withLayers(clips), gun: null as any, mats: [[], []] as any };
}

describe("the Gunner on the mixer (J9, A5 masking)", () => {
  it("withLayers: the jump clips lose the upper body, hit and attack keep only it", () => {
    const c = rig().clips;
    const bones = (n: string) => c.get(n)!.tracks.map((t) => t.name.replace(/^mixamorig|\.quaternion$/g, "")).sort();
    expect(bones("jump_air@legs")).toEqual(["Cloak1", "Hips", "LeftUpLeg"]);
    expect(bones("attack@upper")).toEqual(["LeftArm", "Spine"]);
    expect(bones("hit@upper")).toEqual(["LeftArm", "Spine"]);
    expect(bones("jump_air")).toHaveLength(5); // the full clip is untouched
  });

  it("makes every clip action once at load, none per jump; fire in the air layers attack on the upper body", () => {
    const spy = vi.spyOn(THREE.AnimationMixer.prototype, "clipAction");
    const g = new Gunner(rig(), 0, new THREE.Group());
    const made = spy.mock.calls.length;
    expect(made).toBe(15); // 10 clips + 5 layers
    const acts = (g as any).acts as Map<string, THREE.AnimationAction>;
    const on = (n: string) => acts.get(n)!.isRunning() && acts.get(n)!.getEffectiveWeight() > 0.99;
    let now = 0;
    const frame = (air: boolean, speed = 0) => { now += 1000 * DT; g.update(now, DT, { x: 0, y: 0, z: air ? 30 : 0, a: 0, speed, air,
      cranking: false, shield: false, shieldLeft: 0 }); };
    for (let jump = 0; jump < 3; jump++) {
      for (let i = 0; i < 20; i++) frame(false);
      for (let i = 0; i < 20; i++) frame(true);
      expect(on("jump_air")).toBe(true);
      g.pulse("attack", now);
      for (let i = 0; i < 12; i++) frame(true);
      expect(on("jump_air@legs")).toBe(true);
      expect(on("attack@upper")).toBe(true);
      expect(acts.get("attack")!.isRunning()).toBe(false); // never the full-body attack in the air
      g.pulse("hit", now);
      for (let i = 0; i < 12; i++) frame(true);
      expect(on("hit@upper")).toBe(true);
      expect(on("jump_air@legs")).toBe(true);
      for (let i = 0; i < 40; i++) frame(true);
      expect(on("jump_air")).toBe(true); // the overlay is over: the full air loop again
      frame(false, 250);
      expect(acts.get("jump_land")!.isRunning()).toBe(true);
      for (let i = 0; i < 6; i++) frame(false, 250); // 0.1 s after touchdown, moving: full run (A4)
      expect(on("run")).toBe(true);
    }
    expect(spy.mock.calls.length).toBe(made); // J9: nothing made per jump
    spy.mockRestore();
    g.dispose();
  });
});
