import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { ATTACK_S, CONTACT_S, HOVER_PITCH, RAKE_BONES, TAIL, WING_DEG, airborneClips, beatFor, curve, fallHeight, isHover, pinTail, stroke, tailShare } from "./airborne";
import { BEAT_S, BODY, SHRIEK_AT, SHRIEK_FLARE, SHRIEK_S, TAIL_BONE, adoptPinnedTail } from "./airborne";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import characterSrc from "./menagerieCharacter.ts?raw";

// A rig shaped like the Harpy's as three's GLTFLoader loads it: Mixamo names with the "_1"/"_2" suffix on the animated
// bones, legs about 1 m, arms out to the sides, the model facing +z. Its Mixamo "fly" is a still glide: the hips lie
// the body 69 deg forward, everything else at rest (the real clip barely moves either).
const X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1);
const rig = () => {
  const mk = (name: string, parent: THREE.Object3D | null, pos: [number, number, number], q = new THREE.Quaternion()) => {
    const b = new THREE.Bone(); b.name = name; b.position.set(...pos); b.quaternion.copy(q); parent?.add(b); return b;
  };
  const hips = mk("mixamorigHips", null, [0, 1, 0]);
  const spine = mk("mixamorigSpine", hips, [0, 0.1, 0]);
  const spine1 = mk("mixamorigSpine1_1", spine, [0, 0.12, 0]);
  const spine2 = mk("mixamorigSpine2_2", spine1, [0, 0.14, 0]);
  const neck = mk("mixamorigNeck_2", spine2, [0, 0.15, 0]);
  const head = mk("mixamorigHead_2", neck, [0, 0.15, 0]);
  const beak = mk("beak", head, [0, 0.1, 0.12]);
  const arm = (side: "Left" | "Right", s: number) => {
    const sh = mk(`mixamorig${side}Shoulder_1`, spine2, [0.05 * s, 0.12, 0], new THREE.Quaternion().setFromAxisAngle(Z, -s * Math.PI / 2));
    const up = mk(`mixamorig${side}Arm_1`, sh, [0, 0.15, 0], new THREE.Quaternion().setFromAxisAngle(Z, s * 0.5)); // drooping
    const fore = mk(`mixamorig${side}ForeArm_1`, up, [0, 0.29, 0]);
    return mk(`mixamorig${side}Hand`, fore, [0, 0.21, 0]);
  };
  const hand = arm("Left", 1); arm("Right", -1);
  const leg = (side: "Left" | "Right", s: number) => {
    const up = mk(`mixamorig${side}UpLeg_1`, hips, [0.09 * s, -0.06, 0], new THREE.Quaternion().setFromAxisAngle(Z, Math.PI));
    const knee = mk(`mixamorig${side}Leg_1`, up, [0, 0.43, 0]);
    const foot = mk(`mixamorig${side}Foot_1`, knee, [0, 0.34, 0]);
    return mk(`mixamorig${side}ToeBase_1`, foot, [0, 0.22, 0]);
  };
  const toe = leg("Left", 1); leg("Right", -1);
  const root = new THREE.Group(); root.add(hips);
  const bones: THREE.Bone[] = [];
  root.traverse((o) => { if ((o as THREE.Bone).isBone && o.name !== "beak" && o !== hips && !/Hand$|ToeBase_1$/.test(o.name)) bones.push(o as THREE.Bone); });
  const still = (b: THREE.Bone) => new THREE.QuaternionKeyframeTrack(`${b.name}.quaternion`, [0, 2.63], [...b.quaternion.toArray(), ...b.quaternion.toArray()]);
  const prone = new THREE.Quaternion().setFromAxisAngle(X, 1.2).toArray();
  const fly = new THREE.AnimationClip("fly", 2.63, [new THREE.VectorKeyframeTrack("mixamorigHips.position", [0, 2.63], [0, 1, 0, 0, 1, 0]),
    new THREE.QuaternionKeyframeTrack("mixamorigHips.quaternion", [0, 2.63], [...prone, ...prone]), ...bones.map(still)]);
  return { root, hips, spine2, toe, beak, hand, fly };
};
type Rig = ReturnType<typeof rig>;
const ground = (name: string, d = 3) => new THREE.AnimationClip(name, d, [new THREE.VectorKeyframeTrack("mixamorigHips.position", [0, d], [0, 0.9, 0, 0, 0.85, 0])]);
const build = (r: Rig) => airborneClips([r.fly, ground("idle"), ground("attack"), ground("hit"), ground("die"), ground("walk")]);
const get = (clips: THREE.AnimationClip[], n: string) => clips.find((c) => c.name === n)!;
/** The rig posed by `clip` at time t. */
const pose = (r: Rig, clip: THREE.AnimationClip, t: number) => {
  const mixer = new THREE.AnimationMixer(r.root);
  mixer.clipAction(clip).play(); mixer.setTime(Math.min(t, clip.duration - 1e-6)); r.root.updateMatrixWorld(true);
  const at = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3());
  const chest = r.spine2.getWorldQuaternion(new THREE.Quaternion());
  const back = new THREE.Vector3(0, 0, -1).applyQuaternion(chest);
  const shoulder = at(r.hand.parent!.parent!.parent!);
  const out = { hips: at(r.hips), toe: at(r.toe), beak: at(r.beak), chest, hand: at(r.hand),
    /** the wing's stroke: how far the hand is toward the back, -1..1 (sin of the angle off the body's side plane) */
    wing: at(r.hand).sub(shoulder).normalize().dot(back) };
  mixer.stopAllAction(); mixer.uncacheRoot(r.root);
  return out;
};
const frames = (d: number, fps = 15) => Array.from({ length: Math.round(d * fps) + 1 }, (_, i) => Math.min(i / fps, d));
const deg = (a: THREE.Quaternion, b: THREE.Quaternion) => THREE.MathUtils.radToDeg(a.angleTo(b));

describe("hand-keyed curves", () => {
  it("curve passes through its keys, never overshoots them and is flat at both ends", () => {
    const c = curve([[0, 0], [0.3, 1], [0.45, -1], [1, 0]]);
    expect(c(0)).toBe(0); expect(c(0.3)).toBeCloseTo(1); expect(c(0.45)).toBeCloseTo(-1); expect(c(1)).toBe(0);
    for (let t = 0; t <= 1; t += 0.01) expect(Math.abs(c(t))).toBeLessThanOrEqual(1 + 1e-9);
    expect(c(0.001)).toBeCloseTo(0, 4); expect(c(1.2)).toBe(0);
  });
  it("the stroke is -1 at the bottom (phase 0), +1 at the top, one beat per phase unit, downstroke the quicker", () => {
    expect(stroke(0)).toBeCloseTo(-1); expect(stroke(1)).toBeCloseTo(-1); expect(stroke(0.55)).toBeCloseTo(1);
    expect(stroke(0.3)).toBeCloseTo(stroke(1.3));
    expect(beatFor(2.63) * 6).toBeCloseTo(2.63); // six beats a glide loop, ~2.3 a second
  });
});

describe("fliers never land, fight flying and never stop flapping (owner 2026-12-10 / 2026-12-11, the Harpy)", () => {
  const r = rig(), clips = build(r);
  const idle0 = pose(r, get(clips, "idle"), 0);
  it("clip lengths: attack = the 1.2 s attack cycle, hit = one beat, fly and hover = the glide's loop; the death is its own", () => {
    expect(get(clips, "attack").duration).toBeCloseTo(ATTACK_S);
    expect(ATTACK_S).toBeCloseTo(1.2);
    expect(CONTACT_S).toBeCloseTo(0.45);
    expect(get(clips, "hit").duration).toBeCloseTo(beatFor(2.63));
    for (const n of ["fly", "idle", "walk"]) expect(get(clips, n).duration, n).toBeCloseTo(2.63);
    expect(get(clips, "die").duration).toBe(3);
    for (const c of clips) for (const t of c.tracks) expect(t.times[t.times.length - 1], c.name).toBeLessThanOrEqual(c.duration + 1e-6);
    expect(isHover(get(clips, "idle"))).toBe(true);
    expect(isHover(get(clips, "fly"))).toBe(false);
  });
  it("the root never drops below the hover's height in fly / hover / attack / hit; only the death comes down", () => {
    for (const n of ["fly", "idle", "attack", "hit", "shriek"]) for (const t of frames(get(clips, n).duration)) {
      expect(pose(r, get(clips, n), t).hips.y, `${n} ${t}`).toBeGreaterThanOrEqual(1 - 1e-6);
    }
    expect(fallHeight(80, 0, 2)).toBe(80);
    expect(fallHeight(80, 1, 2)).toBeLessThan(80);
    expect(fallHeight(80, 2, 2)).toBe(0);
  });
  it("the hover is more upright than the glide; attack and hit keep within 20 deg of the hover's chest every frame", () => {
    // (both at the stroke's bottom, where the body's own pitch with the beat differs a little between them)
    expect(Math.abs(deg(idle0.chest, pose(r, get(clips, "fly"), 0).chest) + THREE.MathUtils.radToDeg(HOVER_PITCH))).toBeLessThan(4);
    const hoverChests = frames(get(clips, "idle").duration).map((t) => pose(r, get(clips, "idle"), t).chest);
    for (const n of ["attack", "hit", "shriek"]) for (const t of frames(get(clips, n).duration)) {
      // (the rake's rear: 12 deg + the chest's 6; the beat's own pitch and the slow roll on top)
      const c = pose(r, get(clips, n), t).chest; // against the nearest of the hover's own (beating) poses
      expect(Math.min(...hoverChests.map((h) => deg(c, h))), `${n} ${t}`).toBeLessThan(20);
    }
  });
  it("no snaps: body, neck and head move < 15 deg per 1/15 s frame, the attack's first frame included", () => {
    const body = /Hips|Spine|Neck|Head/;
    for (const n of ["fly", "idle", "attack", "hit", "shriek"]) {
      const c = get(clips, n);
      for (const tr of c.tracks.filter((x) => x.name.endsWith(".quaternion") && body.test(x.name))) {
        const it = new THREE.QuaternionLinearInterpolant(tr.times, tr.values, 4, new Float32Array(4));
        const ts = frames(c.duration);
        for (let i = 1; i < ts.length; i++) {
          const a = new THREE.Quaternion().fromArray(it.evaluate(ts[i - 1])), b = new THREE.Quaternion().fromArray(it.evaluate(ts[i]));
          expect(deg(a, b), `${n} ${tr.name} ${ts[i]}`).toBeLessThan(15);
        }
      }
    }
  });
  it("every airborne clip beats its wings the whole clip: big strokes, at least one full down + up", () => {
    for (const n of ["fly", "idle", "attack", "hit", "shriek"]) {
      const w = frames(get(clips, n).duration, 30).map((t) => pose(r, get(clips, n), t).wing);
      const amp = THREE.MathUtils.radToDeg(Math.asin(Math.max(...w)) - Math.asin(Math.min(...w)));
      expect(amp, `${n} stroke (deg)`).toBeGreaterThan(1.5 * WING_DEG);
      let flips = 0, side = Math.sign(w[0]);
      for (const x of w) if (Math.abs(x) > 0.3 && Math.sign(x) !== side) { flips++; side = Math.sign(x); }
      expect(flips, `${n} strokes`).toBeGreaterThanOrEqual(2);
    }
    // the attack's strike is a downstroke: wings at the top in the wind-up, down by contact
    expect(pose(r, get(clips, "attack"), 0.3).wing).toBeGreaterThan(0.6);
    expect(pose(r, get(clips, "attack"), CONTACT_S).wing).toBeLessThan(-0.4);
  });
  it("loop seams: attack and hit start and end on the hover's first frame; fly and hover loop clean", () => {
    const same = (a: THREE.AnimationClip, ta: number, b: THREE.AnimationClip, tb: number) => {
      for (const tr of a.tracks) {
        const o = b.tracks.find((x) => x.name === tr.name)!, n = tr.getValueSize();
        const va = Array.from(tr.values.slice(tr.values.length - n)), vb = Array.from(o.values.slice(0, n));
        const pa = ta === 0 ? Array.from(tr.values.slice(0, n)) : va, pb = tb === 0 ? vb : Array.from(o.values.slice(o.values.length - n));
        const d = n === 4 ? deg(new THREE.Quaternion().fromArray(pa), new THREE.Quaternion().fromArray(pb)) : Math.max(...pa.map((x, i) => Math.abs(x - pb[i])));
        expect(d, `${a.name}@${ta} vs ${b.name}@${tb} ${tr.name}`).toBeLessThan(0.05);
      }
    };
    const idle = get(clips, "idle");
    for (const n of ["attack", "hit", "shriek"]) { same(get(clips, n), 0, idle, 0); same(get(clips, n), 1, idle, 0); }
    for (const n of ["fly", "idle"]) same(get(clips, n), 1, get(clips, n), 0);
  });
});

/** The lag (s, 0..maxLag) at which `b` best follows `a` (both sampled every `dt` over a loop: wraps). */
const lagOf = (a: number[], b: number[], dt: number, maxLag: number) => {
  const n = a.length, ma = a.reduce((x, y) => x + y) / n, mb = b.reduce((x, y) => x + y) / n;
  let best = 0, bestC = -Infinity;
  for (let k = 0; k * dt <= maxLag; k++) {
    let c = 0;
    for (let i = 0; i < n; i++) c += (a[i] - ma) * (b[(i + k) % n] - mb);
    if (c > bestC) { bestC = c; best = k; }
  }
  return best * dt;
};
const corr = (a: number[], b: number[]) => {
  const n = a.length, ma = a.reduce((x, y) => x + y) / n, mb = b.reduce((x, y) => x + y) / n;
  let ab = 0, aa = 0, bb = 0;
  for (let i = 0; i < n; i++) { ab += (a[i] - ma) * (b[i] - mb); aa += (a[i] - ma) ** 2; bb += (b[i] - mb) ** 2; }
  return ab / Math.sqrt(aa * bb);
};
const span = (xs: number[]) => Math.max(...xs) - Math.min(...xs);

describe("the wings move the whole body (owner 2026-12-11: 'un-naturally still when the wings flap', round 3)", () => {
  const r = rig(), clips = build(r), dt = 1 / 30;
  const loop = (n: string) => { const c = get(clips, n), ts = frames(c.duration, 30).slice(0, -1); return ts.map((t) => ({ t, ...pose(r, c, t) })); };
  const idle = loop("idle"), fly = loop("fly");
  const HEIGHT = 0.81; // the Harpy, m (BODY's bob is sized on her)
  it("root bob locked to the beat: up through each downstroke, down through the upstroke; 4-8% of her height in the hover, less in fly", () => {
    const bob = (f: typeof idle) => span(f.map((p) => p.hips.y));
    expect(bob(idle) / HEIGHT, "hover").toBeGreaterThan(0.04);
    expect(bob(idle) / HEIGHT, "hover").toBeLessThan(0.08);
    expect(bob(fly)).toBeLessThan(bob(idle));
    expect(bob(fly) / HEIGHT, "fly").toBeGreaterThan(0.035);
    for (const f of [idle, fly]) {
      // highest at the bottom of the stroke (wing toward the belly: -), lowest at the top
      expect(corr(f.map((p) => p.hips.y), f.map((p) => -p.wing)), "in phase with the stroke").toBeGreaterThan(0.8);
      expect(lagOf(f.map((p) => -p.wing), f.map((p) => p.hips.y), dt, BEAT_S / 2), "no lag").toBeLessThanOrEqual(dt);
    }
  });
  it("the torso pitches with the stroke (a few deg at the chest; more would pin the head, round 3) and the chest flexes over the hips", () => {
    const pitch = (q: THREE.Quaternion) => THREE.MathUtils.radToDeg(Math.atan2(new THREE.Vector3(0, 1, 0).applyQuaternion(q).z, new THREE.Vector3(0, 1, 0).applyQuaternion(q).y));
    const chest = idle.map((p) => pitch(p.chest)), hipsQ = idle.map((p) => pitch(r.hips.parent ? p.chest : p.chest));
    expect(span(chest), "chest pitch, peak to peak (deg)").toBeGreaterThan(4);
    expect(span(chest)).toBeLessThan(16);
    expect(corr(chest, idle.map((p) => p.hips.y)), "nose-down as the body rises").toBeGreaterThan(0.8);
    expect(hipsQ.length).toBe(chest.length);
    expect(BODY.flex).toBeGreaterThan(0); // part of it in the spine
  });
  it("the lift carries the head: it rises and sinks with the root, by 25-60% of the root's bob (level, not pinned: round 3)", () => {
    for (const f of [idle, fly]) {
      const head = f.map((p) => p.beak.y), hips = f.map((p) => p.hips.y);
      expect(span(head) / span(hips), "head / root bob").toBeGreaterThan(0.25);
      expect(span(head) / span(hips)).toBeLessThan(0.6);
      expect(corr(head, hips), "in step with the root").toBeGreaterThan(0.6);
    }
  });
  it("the legs follow through about a quarter beat behind the hips, not rigid", () => {
    // the thigh's pitch in the world against the hips': the legs keep the hips' pose from ~1/4 beat ago
    const c = get(clips, "idle"), ts = frames(c.duration, 30).slice(0, -1);
    const up = r.root.getObjectByName("mixamorigLeftUpLeg_1")!, knee = r.root.getObjectByName("mixamorigLeftLeg_1")!;
    const at = (t: number) => {
      const m = new THREE.AnimationMixer(r.root); m.clipAction(c).play(); m.setTime(t); r.root.updateMatrixWorld(true);
      const hipQ = r.hips.getWorldQuaternion(new THREE.Quaternion()), d = knee.getWorldPosition(new THREE.Vector3()).sub(up.getWorldPosition(new THREE.Vector3()));
      m.stopAllAction(); m.uncacheRoot(r.root);
      return { hips: Math.atan2(new THREE.Vector3(0, 1, 0).applyQuaternion(hipQ).z, new THREE.Vector3(0, 1, 0).applyQuaternion(hipQ).y), leg: Math.atan2(d.z, -d.y) };
    };
    const s = ts.map(at);
    const lag = lagOf(s.map((x) => -x.hips), s.map((x) => x.leg), dt, BEAT_S / 2);
    expect(lag, "leg lag (s)").toBeGreaterThan(0.1 * BEAT_S);
    expect(lag).toBeLessThan(0.45 * BEAT_S);
    expect(THREE.MathUtils.radToDeg(span(s.map((x) => x.leg))), "the legs swing (deg)").toBeGreaterThan(4);
  });
  it("a slow roll (+-3-4 deg), side drift and fore-aft sway (5-8 cm) over the loop, longer than the beat; seams clean", () => {
    for (const [n, f] of [["idle", idle], ["fly", fly]] as const) {
      const roll = f.map((p) => THREE.MathUtils.radToDeg(Math.asin(new THREE.Vector3(1, 0, 0).applyQuaternion(r.hips.parent ? p.chest : p.chest).y)));
      const most = Math.max(...roll.map(Math.abs));
      expect(most, `${n} roll (deg)`).toBeGreaterThan(n === "idle" ? 3 : 2.4);
      expect(most).toBeLessThan(5);
      expect(span(f.map((p) => p.hips.x)), `${n} side drift (m)`).toBeGreaterThan(0.05);
      expect(span(f.map((p) => p.hips.z)), `${n} fore-aft sway (m)`).toBeGreaterThan(0.05);
      // slower than the beat: the roll's sign changes far fewer times than the stroke's
      const flips = (xs: number[]) => xs.slice(1).filter((x, i) => Math.sign(x) !== Math.sign(xs[i])).length;
      expect(flips(roll)).toBeLessThan(flips(f.map((p) => p.wing)) / 2);
    }
  });
});

describe("the talon rake (docs/art/harpy-attack.md)", () => {
  const r = rig(), clips = build(r), attack = get(clips, "attack");
  const at = (t: number) => pose(r, attack, t);
  it("wind-up ~0.25 s: body nose-up, legs drawn up and forward from the trailing hover, off the ground", () => {
    const hover = at(0), wind = at(0.27);
    expect(wind.toe.z - hover.toe.z, "talons come forward (m)").toBeGreaterThan(0.3);
    expect(wind.toe.y, "drawn up, not hanging plumb").toBeGreaterThan(wind.hips.y - 0.6);
    const nose = (p: ReturnType<typeof at>) => new THREE.Vector3(0, 1, 0).applyQuaternion(p.chest).y;
    expect(nose(wind)).toBeGreaterThan(nose(hover)); // reared up
  });
  const part = (n: string, t: number) => {
    const mixer = new THREE.AnimationMixer(r.root); mixer.clipAction(attack).play(); mixer.setTime(Math.min(t, ATTACK_S - 1e-6)); r.root.updateMatrixWorld(true);
    const o = r.root.getObjectByName(n)!, out = { at: o.getWorldPosition(new THREE.Vector3()), q: o.getWorldQuaternion(new THREE.Quaternion()) };
    mixer.stopAllAction(); mixer.uncacheRoot(r.root);
    return out;
  };
  const feet = (t: number) => ["Left", "Right"].flatMap((s) => ["Foot_1", "ToeBase_1"].map((b) => part(`mixamorig${s}${b}`, t).at));
  it("no frame puts a foot more than half a body length below the hips, nor lower than the hover's own feet (no stomp)", () => {
    const half = 0.5 * (r.beak.getWorldPosition(new THREE.Vector3()).y - r.root.getObjectByName("mixamorigLeftToeBase_1")!.getWorldPosition(new THREE.Vector3()).y);
    const low = (t: number) => Math.min(...feet(t).map((f) => f.y)) - at(t).hips.y;
    const idleClip = get(clips, "idle"), hover = Math.min(...frames(idleClip.duration, 30).map((t) => { // the hover's lowest foot, its legs swinging
      const m = new THREE.AnimationMixer(r.root); m.clipAction(idleClip).play(); m.setTime(t); r.root.updateMatrixWorld(true);
      const y = Math.min(...["Left", "Right"].map((sd) => r.root.getObjectByName(`mixamorig${sd}ToeBase_1`)!.getWorldPosition(new THREE.Vector3()).y)) - r.hips.getWorldPosition(new THREE.Vector3()).y;
      m.stopAllAction(); m.uncacheRoot(r.root);
      return y;
    }));
    for (const t of frames(ATTACK_S, 30)) {
      expect(low(t), `foot below the hips at ${t.toFixed(2)} s (half a body: ${half.toFixed(2)})`).toBeGreaterThan(-half);
      expect(low(t), `below the hover's feet at ${t.toFixed(2)} s`).toBeGreaterThan(hover - 0.02);
    }
  });
  it("the strike is one forward whip: from the wind-up to contact the talons only rise and come forward", () => {
    let prev = at(0.28).toe;
    for (let t = 0.3; t <= CONTACT_S + 1e-9; t += 1 / 30) {
      const toe = at(t).toe;
      expect(toe.y, `no dip at ${t.toFixed(2)}`).toBeGreaterThan(prev.y - 0.05);
      expect(toe.z, `forward at ${t.toFixed(2)}`).toBeGreaterThan(prev.z - 0.02);
      prev = toe;
    }
  });
  it("contact: talons level with the head, spread wider than the shoulders (framing it); they travelled 30+ units", () => {
    const c = at(CONTACT_S), wind = at(0.28);
    expect(Math.abs(c.toe.y - c.beak.y), "talons at the head's height (m)").toBeLessThan(0.3);
    expect(c.toe.z, "level with the head or ahead of it").toBeGreaterThan(c.beak.z - 0.15);
    const [l, rt] = [part("mixamorigLeftToeBase_1", CONTACT_S).at, part("mixamorigRightToeBase_1", CONTACT_S).at];
    const shoulders = Math.abs(part("mixamorigLeftArm_1", CONTACT_S).at.x - part("mixamorigRightArm_1", CONTACT_S).at.x);
    expect(Math.abs(l.x - rt.x), "talons spread past the shoulders").toBeGreaterThan(shoulders);
    expect(c.toe.z - wind.toe.z, "talon travel (m; 30 game units = 0.32 m)").toBeGreaterThan(0.32);
  });
  it("the head stays up through the strike (face no more downturned than in the hover); the body surges forward and up", () => {
    const start = at(0), c = at(CONTACT_S);
    const face = (t: number) => new THREE.Vector3(0, 0, 1).applyQuaternion(part("mixamorigHead_2", t).q).y;
    for (const t of [0.4, CONTACT_S, 0.5]) expect(face(t), `face at ${t}`).toBeGreaterThan(face(0) - 0.02);
    expect(c.beak.z - start.beak.z, "head forward (m)").toBeGreaterThan(0.15);
    expect(c.hips.z - start.hips.z, "surge forward (m)").toBeGreaterThan(0.15);
    expect(c.hips.y - start.hips.y, "surge up (m; 5-10 game units = 0.05-0.11)").toBeGreaterThan(0.05);
  });
  it("the legs rake back only after contact, and are back in the hover by 1.1 s", () => {
    const hip = curve(RAKE_BONES.find(([r]) => r.test("mixamorigLeftUpLeg_1"))![1]);
    for (let t = 0; t < 0.54; t += 0.01) expect(hip(t + 0.01), `hip swings forward only, ${t}`).toBeGreaterThanOrEqual(hip(t) - 1e-9);
    expect(hip(0.8)).toBeLessThan(hip(CONTACT_S) - 0.5); // then rakes back
    expect(at(0.75).toe.z).toBeLessThan(at(CONTACT_S).toe.z - 0.3);
    for (const [rx, k] of RAKE_BONES) expect(curve(k)(1.1), `${rx} back in the hover`).toBe(0);
    expect(at(ATTACK_S).toe.distanceTo(at(0).toe)).toBeLessThan(0.02);
  });
  it("a model with no Mixamo hips (the dragons) is left as it is", () => {
    const dragon = [new THREE.AnimationClip("fly", 1, [new THREE.QuaternionKeyframeTrack("DEF-spine.quaternion", [0], [0, 0, 0, 1])]), ground("sit")];
    expect(airborneClips(dragon)).toBe(dragon);
  });
});

describe("the shriek (docs/art/castle-squabble.md step 9: rear, scream, recover; not the talon rake)", () => {
  const r = rig(), clips = build(r), shriek = get(clips, "shriek");
  const at = (t: number) => pose(r, shriek, t);
  const nose = (p: ReturnType<typeof at>) => new THREE.Vector3(0, 1, 0).applyQuaternion(p.chest).y;
  it("is its own 1.2 s clip, added to every Mixamo flier; the scream frame at 0.4 s", () => {
    expect(shriek.duration).toBeCloseTo(SHRIEK_S);
    expect(SHRIEK_S).toBeCloseTo(1.2);
    expect(SHRIEK_AT).toBeCloseTo(0.4);
    expect(clips.filter((c) => c.name === "shriek")).toHaveLength(1);
  });
  it("rear ~0.35 s: chest up and back, head drawn back, wings up in a flare wider than the hover's", () => {
    const hover = at(0), rear = at(0.35);
    expect(nose(rear), "reared up").toBeGreaterThan(nose(hover));
    expect(rear.beak.z - rear.hips.z, "head drawn back toward the body").toBeLessThan(hover.beak.z - hover.hips.z);
    const top = Math.max(...frames(get(clips, "idle").duration, 30).map((t) => pose(r, get(clips, "idle"), t).wing));
    expect(rear.wing, "flared past the hover's top").toBeGreaterThan(top);
  });
  it("scream: the head thrusts forward of the body and of the hover's, wings driving down; feet stay behind the hips", () => {
    const hover = at(0), s = at(0.55);
    expect(s.beak.z - hover.beak.z, "head forward of where the hover holds it (m)").toBeGreaterThan(0.1);
    expect(s.beak.z - at(0.35).beak.z, "the thrust (m)").toBeGreaterThan(0.2);
    expect(at(0.42).wing, "downstroke under way at the scream frame").toBeLessThan(at(0.35).wing - 0.3);
    for (const t of frames(SHRIEK_S, 30)) {
      const p = at(t);
      expect(p.toe.z, `talons behind the hips at ${t.toFixed(2)} (the rake brings them ahead)`).toBeLessThan(p.hips.z);
      expect(p.toe.z, `talons never ahead of the hover's at ${t.toFixed(2)}`).toBeLessThan(hover.toe.z + 0.05);
      expect(p.toe.y, `feet never kicked up over the back at ${t.toFixed(2)} (try 1)`).toBeLessThan(p.hips.y + 0.1);
    }
  });
  it("wings beat 1.3x the hover's stroke through the scream: two full down + up strokes in 0.35-0.8 s", () => {
    const w = frames(SHRIEK_S, 30).filter((t) => t >= 0.3 && t <= 0.85).map((t) => at(t).wing);
    const amp = THREE.MathUtils.radToDeg(Math.asin(Math.max(...w)) - Math.asin(Math.min(...w)));
    const idleW = frames(get(clips, "idle").duration, 30).map((t) => pose(r, get(clips, "idle"), t).wing);
    const hoverAmp = THREE.MathUtils.radToDeg(Math.asin(Math.max(...idleW)) - Math.asin(Math.min(...idleW)));
    expect(amp / hoverAmp).toBeGreaterThan(0.85 * SHRIEK_FLARE);
    let flips = 0, side = Math.sign(w[0]);
    for (const x of w) if (Math.abs(x) > 0.3 && Math.sign(x) !== side) { flips++; side = Math.sign(x); }
    expect(flips).toBeGreaterThanOrEqual(3);
  });
  it("the body rises on the scream's downstrokes (lift + bob) and is back on the hover's first frame at the end", () => {
    expect(at(0.5).hips.y - at(0).hips.y).toBeGreaterThan(0.08);
    expect(at(SHRIEK_S).beak.distanceTo(at(0).beak)).toBeLessThan(0.02);
    expect(at(SHRIEK_S).toe.distanceTo(at(0).toe)).toBeLessThan(0.02);
  });
});

describe("the tail trails with the body (pinTail, docs/art/harpy-attack.md fault 7)", () => {
  it("tail vertices move to the hips, keep their hover shape, and no longer swing with the legs", () => {
    const r = rig();
    const bones: THREE.Bone[] = [];
    r.root.traverse((o) => { if ((o as THREE.Bone).isBone) bones.push(o as THREE.Bone); });
    const hipsI = bones.indexOf(r.hips), legI = bones.findIndex((b) => b.name === "mixamorigLeftUpLeg_1");
    // three vertices (bind space): the tail's tip (behind and below the rump), its root, and one on the thigh
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute([0, 0.55, -0.35, 0, 0.6, 0.05, 0.12, 0.6, 0], 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute([0, 0, -1, 0, 0, -1, 1, 0, 0], 3));
    g.setAttribute("skinIndex", new THREE.Uint16BufferAttribute([legI, hipsI, 0, 0, legI, hipsI, 0, 0, legI, 0, 0, 0], 4));
    g.setAttribute("skinWeight", new THREE.Float32BufferAttribute([0.8, 0.2, 0, 0, 0.6, 0.4, 0, 0, 1, 0, 0, 0], 4));
    const mesh = new THREE.SkinnedMesh(g, new THREE.MeshBasicMaterial());
    r.root.updateMatrixWorld(true);
    mesh.bind(new THREE.Skeleton(bones));
    r.root.add(mesh);
    expect(tailShare(new THREE.Vector3(0, 0.55, -0.35))).toBe(1);
    expect(tailShare(new THREE.Vector3(0, 0.6, 0.05))).toBe(0);
    expect(tailShare(new THREE.Vector3(0, 0.6, -0.04)), "the whole strand behind the rump rides with the hips").toBe(1);
    expect(tailShare(new THREE.Vector3(TAIL.halfWidth + 0.01, 0.55, -0.35))).toBe(0);
    const clips = build(r), idle = get(clips, "idle"), attack = get(clips, "attack");
    const posed = (clip: THREE.AnimationClip, t: number) => {
      const mixer = new THREE.AnimationMixer(r.root); mixer.clipAction(clip).play(); mixer.setTime(t); r.root.updateMatrixWorld(true);
      mesh.skeleton.update();
      const out = [0, 1, 2].map((i) => mesh.getVertexPosition(i, new THREE.Vector3()));
      mixer.stopAllAction(); mixer.uncacheRoot(r.root);
      return out;
    };
    const before = posed(idle, 0), legsForward = posed(attack, CONTACT_S);
    pinTail(r.root, clips);
    pinTail(r.root, clips); // once per geometry
    const after = posed(idle, 0);
    // the tip only by the tail's own lagging turn, the rest exactly
    for (let i = 0; i < 3; i++) expect(after[i].distanceTo(before[i]), `vertex ${i} keeps its hover place`).toBeLessThan(i === 0 ? 0.1 : 1e-4);
    expect(Array.from(g.attributes.skinWeight.array.slice(0, 4))).toEqual([1, 0, 0, 0]);
    const tailI = mesh.skeleton.bones.findIndex((b) => b.name === TAIL_BONE);
    expect(tailI).toBe(bones.length); // added after the rig's bones, bound like the hips
    expect(g.attributes.skinIndex.getX(0)).toBe(tailI);
    expect(clips.filter((c) => c.name !== "die").every((c) => c.tracks.filter((t) => t.name === `${TAIL_BONE}.quaternion`).length === 1)).toBe(true);
    // the tail's turn: seams clean (loops into itself; the one-shots start and end on the hover's first frame)
    const tq = (c: THREE.AnimationClip, end: boolean) => { const v = c.tracks.find((t) => t.name === `${TAIL_BONE}.quaternion`)!.values; return new THREE.Quaternion().fromArray(v, end ? v.length - 4 : 0); };
    expect(deg(tq(idle, true), tq(idle, false))).toBeLessThan(0.05);
    for (const c of [attack, get(clips, "hit")]) { expect(deg(tq(c, false), tq(idle, false)), c.name).toBeLessThan(0.5); expect(deg(tq(c, true), tq(idle, false)), c.name).toBeLessThan(0.5); }
    // and it lags the hips: its pitch in the world follows theirs about a quarter beat late, damped (not rigid)
    const tailBone = r.hips.children.find((c) => c.name === TAIL_BONE)!;
    const ts = frames(idle.duration, 30).slice(0, -1), pitchOf = (o: THREE.Object3D) => { const u = new THREE.Vector3(0, 1, 0).applyQuaternion(o.getWorldQuaternion(new THREE.Quaternion())); return Math.atan2(u.z, u.y); };
    const series = ts.map((t) => { const m = new THREE.AnimationMixer(r.root); m.clipAction(idle).play(); m.setTime(t); r.root.updateMatrixWorld(true); const o = [pitchOf(r.hips), pitchOf(tailBone)]; m.stopAllAction(); m.uncacheRoot(r.root); return o; });
    const lag = lagOf(series.map((x) => x[0]), series.map((x) => x[1]), 1 / 30, BEAT_S / 2);
    expect(lag, "tail lag (s)").toBeGreaterThan(0.1 * BEAT_S);
    expect(lag).toBeLessThan(0.45 * BEAT_S);
    expect(span(series.map((x) => x[1] - x[0])), "not rigid").toBeGreaterThan(0.02);
    // in the strike the legs swing ~180 deg forward: the tip now rides with the hips, the thigh vertex still follows the leg
    const strike = posed(attack, CONTACT_S);
    const hipsMoved = pose(r, attack, CONTACT_S).hips.clone().sub(pose(r, idle, 0).hips);
    expect(legsForward[0].distanceTo(after[0]), "unpinned it swung with the legs").toBeGreaterThan(0.3);
    expect(strike[0].distanceTo(after[0].clone().add(hipsMoved)), "pinned it stays by the rump (lagging a little)").toBeLessThan(0.25);
    expect(strike[2].distanceTo(legsForward[2])).toBeLessThan(1e-4);
    // and all through the rake (wind-up to recovery) the tip keeps its place on the hips: no drop, no kink at the root
    const hover = pose(r, idle, 0).hips, hoverTip = after[0].clone().sub(hover);
    for (const t of frames(0.67).filter((t) => t >= 0.13)) {
      const p = pose(r, attack, t), tip = posed(attack, t)[0].sub(p.hips);
      expect(tip.y, `tip not hanging below the hover's at ${t}`).toBeGreaterThan(hoverTip.y - 0.12);
    }
  });
});

describe("a second clone of a pinned flier (live bug 2026-12-12: Harpy in the Menagerie levels row)", () => {
  it("binds the tail bone before skinning: the shared geometry already points at it", () => {
    const r = rig();
    const bones: THREE.Bone[] = [];
    r.root.traverse((o) => { if ((o as THREE.Bone).isBone) bones.push(o as THREE.Bone); });
    const hipsI = bones.indexOf(r.hips);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute([0, 0.55, -0.35, 0, 0.6, 0.05], 3));
    g.setAttribute("skinIndex", new THREE.Uint16BufferAttribute([hipsI, 0, 0, 0, hipsI, 0, 0, 0], 4));
    g.setAttribute("skinWeight", new THREE.Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0], 4));
    const mesh = new THREE.SkinnedMesh(g, new THREE.MeshBasicMaterial());
    r.root.updateMatrixWorld(true);
    mesh.bind(new THREE.Skeleton(bones));
    r.root.add(mesh);
    const template = SkeletonUtils.clone(r.root); // the cached GLB every actor clones
    const first = SkeletonUtils.clone(template);
    pinTail(first, build(r)); // the first actor pins the tail: the geometry (shared by clones) now skins on bone #n
    const second = SkeletonUtils.clone(template);
    second.updateMatrixWorld(true);
    expect(() => new THREE.Box3().setFromObject(second, true), "unbound: the tail bone is missing").toThrow(/matrixWorld/);
    adoptPinnedTail(second);
    second.updateMatrixWorld(true);
    expect(() => new THREE.Box3().setFromObject(second, true)).not.toThrow();
    let sk: THREE.Skeleton | undefined;
    second.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) sk = (o as THREE.SkinnedMesh).skeleton; });
    expect(sk!.bones.map((b) => b.name)).toContain(TAIL_BONE);
    adoptPinnedTail(second); // idempotent
    expect(sk!.bones.filter((b) => b.name === TAIL_BONE).length).toBe(1);
  });
  it("CharacterActor adopts the tail right after cloning, before the precise bounding box", () => {
    const i = characterSrc.indexOf("adoptPinnedTail(body)"), j = characterSrc.indexOf("setFromObject(body, true)");
    expect(i).toBeGreaterThan(0);
    expect(i).toBeLessThan(j);
  });
});
