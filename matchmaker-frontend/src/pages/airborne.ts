// Fliers never land except to die (owner 2026-12-10, the Harpy: "this is supposed to be a class that never lands. the
// animation lands in order to attack. the only time it should try to touch the ground is when it dies"), they fight
// flying (owner, same day: "it shouldn't attack with its wings - it should attack with its beak or its feet") and their
// wings never stop while airborne (owner 2026-12-11: "if a flying creature stops flapping their wings they probably fall
// out of the air"). So a Mixamo flier's airborne clips are rebuilt here from its Mixamo "fly" (a near-still glide), once
// per clip at load, hand-keyed (docs/art/harpy-attack.md):
//   fly    = the glide with a continuous wingbeat, flapped from the shoulders and upper arms (the feather cape follows them)
//   idle   = the hover: the same beat, the body more upright
//   attack = the talon rake over the hover: wind-up, a wing-driven strike with the talons ahead of the head, contact at
//            CONTACT_S, rake back and recovery into the hover's beat; ATTACK_S long (Castle Squabble's 1.2 s cooldown)
//   hit    = a knock of the chest and head over the hover, one wingbeat long
// The death is its own clip (it falls). Kept in step with arcade-frontend/src/td/render/airborne.ts (Castle Squabble).
import * as THREE from 'three';

const M = "^mixamorig\\d*:?";
// three's GLTFLoader makes node names unique with a "_1", "_2" suffix, and the Harpy's export has a same-named helper
// node under every bone, so its animated bones are "mixamorigLeftUpLeg_1" etc. (owner 2026-12-11: "it just doesnt have
// an attack animation anymore" when the names did not match).
const END = "(?:_\\d+)?$";
const re = (b: string) => new RegExp(M + b + END);
const bone = (t: THREE.KeyframeTrack) => t.name.slice(0, t.name.lastIndexOf("."));
const prop = (t: THREE.KeyframeTrack) => t.name.slice(t.name.lastIndexOf(".") + 1);
const D = Math.PI / 180;

type Keys = [number, number][];
/** A smooth curve through keys [time, value]: monotone cubic (no overshoot past a key, flat at every turn and at both
 *  ends), held at the end values outside the keys. */
export function curve(keys: Keys): (t: number) => number {
  const n = keys.length, x = keys.map((k) => k[0]), y = keys.map((k) => k[1]);
  const d = x.slice(1).map((_, i) => (y[i + 1] - y[i]) / (x[i + 1] - x[i]));
  const m = x.map((_, i) => {
    if (i === 0 || i === n - 1 || d[i - 1] * d[i] <= 0) return 0;
    const h0 = x[i] - x[i - 1], h1 = x[i + 1] - x[i], w1 = 2 * h1 + h0, w2 = h1 + 2 * h0;
    return (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]);
  });
  return (t: number) => {
    if (t <= x[0]) return y[0];
    if (t >= x[n - 1]) return y[n - 1];
    let i = 0;
    while (t > x[i + 1]) i++;
    const h = x[i + 1] - x[i], s = (t - x[i]) / h, s2 = s * s, s3 = s2 * s;
    return (2 * s3 - 3 * s2 + 1) * y[i] + (s3 - 2 * s2 + s) * h * m[i] + (-2 * s3 + 3 * s2) * y[i + 1] + (s3 - s2) * h * m[i + 1];
  };
}

/** One wingbeat, s (about 2.3 beats a second: reads at the game camera); fitted to a whole number per loop. */
export const BEAT_S = 0.44;
/** Wing stroke, degrees either side of the Mixamo glide's arms (shoulders + upper arms together). */
export const WING_DEG = 45;
/** The upstroke's share of a beat: the downstroke (the power stroke) is the quicker. */
const UP = 0.55;
/** The wing's stroke at `p` beats (0 = the bottom of the downstroke): -1 at the bottom, +1 at the top. */
export function stroke(p: number): number {
  const f = p - Math.floor(p);
  return f < UP ? -Math.cos((Math.PI * f) / UP) : Math.cos((Math.PI * (f - UP)) / (1 - UP));
}
/** The beat that fits a loop of `duration` a whole number of times. */
export const beatFor = (duration: number) => duration / Math.max(1, Math.round(duration / BEAT_S));
/** The hover's body pitch over the glide's, rad (+ = nose down): more upright. */
export const HOVER_PITCH = -24 * D;
/** The body rises this far (m) as the wings come down: highest at the bottom of the stroke, never below the glide. */
export const BOB = 0.012;

/** The attack's cycle (s) and its contact frame (the damage tick), docs/art/harpy-attack.md. */
export const ATTACK_S = 1.2;
export const CONTACT_S = 0.45;
/** The talon rake, keyed over the hover (t in s). Wings: degrees, absolute (the hover's beat is -WING_DEG at t = 0 and
 *  ATTACK_S): rise to the top in the wind-up, the hard downstroke drives the strike, then two beats back into the hover. */
export const RAKE_WING: Keys = [[0, -WING_DEG], [0.3, 50], [0.45, -40], [0.64, WING_DEG], [0.83, -WING_DEG], [1.0, WING_DEG], [ATTACK_S, -WING_DEG]];
/** Body pitch over the hover (deg, + nose down): rears 12 in the wind-up, levels a little into the strike (head stays up). */
export const RAKE_PITCH: Keys = [[0, 0], [0.3, -12], [0.47, 4], [0.56, 3], [0.9, 0], [ATTACK_S, 0]];
/** The hips forward (m): back in the wind-up, a surge into the strike, a little recoil at contact. */
export const RAKE_SURGE: Keys = [[0, 0], [0.3, -0.08], [0.46, 0.21], [0.56, 0.17], [0.95, 0], [ATTACK_S, 0]];
/** The hips up (m) with the surge, so it reads up-screen from the game's camera (never below the hover). */
export const RAKE_LIFT: Keys = [[0, 0], [0.3, 0], [0.45, 0.08], [0.56, 0.06], [0.95, 0], [ATTACK_S, 0]];
/** Per bone, its own x (rad; or z, the legs' spread) over the hover: the legs drawn up under the chest, knees forward and
 *  up first (0.33), then the shins whip the talons forward at chest height (0.37) to the head's height, spread past the
 *  shoulders to frame it at contact; raked back after it (knees folding) and back in the hover by ~1.06. No frame puts a
 *  foot lower under the hips than the hover does (review 2026-12-11: no stomp). The head tips back and stays up. */
export const RAKE_BONES: [RegExp, Keys, Axis?][] = [
  [re("(Left|Right)UpLeg"), [[0, 0], [0.12, 1.5], [0.28, 2.9], [0.33, 3.4], [0.37, 3.5], [0.45, 3.5], [0.52, 3.5], [0.62, 3.5], [0.72, 3.0], [0.84, 1.4], [0.96, 0.4], [1.06, 0], [ATTACK_S, 0]]],
  [re("LeftUpLeg"), [[0, 0], [0.3, 0.1], [0.45, 0.35], [0.56, 0.35], [0.75, 0.1], [0.95, 0], [ATTACK_S, 0]], "z"],
  [re("RightUpLeg"), [[0, 0], [0.3, -0.15], [0.45, -0.55], [0.56, -0.55], [0.75, -0.15], [0.95, 0], [ATTACK_S, 0]], "z"],
  [re("(Left|Right)Leg"), [[0, 0], [0.12, -2.2], [0.28, -2.6], [0.33, -2.1], [0.37, -1.1], [0.45, -0.3], [0.52, -0.3], [0.6, -1.1], [0.7, -2.3], [0.78, -2.6], [0.84, -2.2], [0.96, -1.0], [1.06, 0], [ATTACK_S, 0]]],
  [re("(Left|Right)Foot"), [[0, 0], [0.28, -0.4], [0.45, 0.1], [0.72, 0.2], [0.9, 0], [ATTACK_S, 0]]],
  [re("(Left|Right)ToeBase"), [[0, 0], [0.28, -0.3], [0.4, -0.1], [0.56, 0.7], [0.75, 0.6], [0.92, 0], [ATTACK_S, 0]]],
  [re("Spine2"), [[0, 0], [0.28, -0.1], [0.45, 0.05], [0.9, 0], [ATTACK_S, 0]]],
  [re("Neck"), [[0, 0], [0.25, -0.3], [0.45, 0.05], [0.55, 0.05], [0.9, 0], [ATTACK_S, 0]]],
  [re("Head"), [[0, 0], [0.28, -0.25], [0.45, -0.3], [0.55, -0.3], [0.9, 0], [ATTACK_S, 0]]],
];
/** The hit: the chest and head knocked back (small: the body keeps its flying pitch), rad at the knock's peak. */
export const JOLT: [RegExp, number][] = [[re("Spine1"), -0.18], [re("Spine2"), -0.12], [re("Head"), -0.25]];
/** The hit's knock, 0..1 over its length. */
export const joltCurve = (u: number) => (u <= 0 || u >= 1 ? 0 : Math.sin(Math.PI * Math.sqrt(u)));
/** The hover's legs, own x (rad): drawn back a little so the tail trails behind the more upright body. */
const HOVER_LEGS: [RegExp, number][] = [[re("(Left|Right)UpLeg"), -0.15]];

type Axis = "x" | "z";
const AXES: Record<Axis, THREE.Vector3> = { x: new THREE.Vector3(1, 0, 0), z: new THREE.Vector3(0, 0, 1) };

/** What a rebuilt clip does over its base (the glide), at clip time t. */
interface Layer {
  /** the glide's time to take the body from */
  at: (t: number) => number;
  /** wing angle, degrees (+ = up); asked a little before and after the clip too (the forearm's lag, the stroke's speed) */
  wing: (t: number) => number;
  /** body pitch, rad (+ = nose down), about the rig's x at the hips */
  pitch: (t: number) => number;
  /** hips forward, m */
  surge: (t: number) => number;
  /** hips up, m (>= 0) */
  lift?: (t: number) => number;
  /** per bone, rad about its own x (or z) */
  bones: [RegExp, (t: number) => number, Axis?][];
}

const FPS = 30;
const ARM: [string, number][] = [["Shoulder", 0.3], ["Arm", 0.7]]; // the stroke's share per bone, root first
const FOREARM_LAG = 0.06; // s: the wingtip trails the stroke (a little elbow flex)
const FOREARM = 0.5;
/** The wings spread out sideways on the downstroke (degrees at full speed) and fold back in on the upstroke. */
const SPREAD_DEG = 25;
const SPREAD_SPEED = 500; // deg/s of downstroke for about three quarters of the spread

/** Builds `name` from `base` over `duration` s with `layer` on top: every track resampled at 30 fps. */
function build(name: string, base: THREE.AnimationClip, duration: number, layer: Layer): THREE.AnimationClip {
  const n = Math.max(2, Math.round(duration * FPS) + 1);
  const quats = base.tracks.filter((t) => prop(t) === "quaternion");
  const find = (r: RegExp) => quats.findIndex((t) => r.test(bone(t)));
  const offs = quats.map((t) => layer.bones.filter(([r]) => r.test(bone(t))).map(([, f, a]) => [f, AXES[a ?? "x"]] as const));
  const chain = ["Hips", "Spine", "Spine1", "Spine2"].map((b) => find(re(b)));
  const arms = ([["Left", 1], ["Right", -1]] as const).map(([name, side]) =>
    [side, [...ARM.map(([b, s]) => [find(re(name + b)), s] as const), [find(re(name + "ForeArm")), 0] as const]] as const);
  const hips = chain[0];
  const qi = quats.map((t) => new THREE.QuaternionLinearInterpolant(t.times, t.values, 4, new Float32Array(4)));
  const others = base.tracks.filter((t) => prop(t) !== "quaternion");
  const vi = others.map((t) => new THREE.LinearInterpolant(t.times, t.values, t.getValueSize(), new Float32Array(t.getValueSize())));
  const times = Float32Array.from({ length: n }, (_, i) => (i / (n - 1)) * duration);
  const qv = quats.map(() => new Float32Array(n * 4)), ov = others.map((t) => new Float32Array(n * t.getValueSize()));
  const X = new THREE.Vector3(1, 0, 0), axis = new THREE.Vector3(), back = new THREE.Vector3(), out = new THREE.Vector3(), wide = new THREE.Vector3(), q = new THREE.Quaternion(), r = new THREE.Quaternion();
  const w = new THREE.Quaternion(), wi = new THREE.Quaternion(), prev = quats.map(() => new THREE.Quaternion());
  const local = quats.map(() => new THREE.Quaternion());
  for (let i = 0; i < n; i++) {
    const t = times[i], tb = Math.min(Math.max(layer.at(t), 0), base.duration);
    quats.forEach((_, k) => {
      local[k].fromArray(qi[k].evaluate(tb));
      for (const [f, a] of offs[k]) local[k].multiply(q.setFromAxisAngle(a, f(t)));
    });
    if (hips >= 0) local[hips].premultiply(q.setFromAxisAngle(X, layer.pitch(t)));
    // the wings: each arm swings toward the back (the upstroke) and away from it (the downstroke), about the axis
    // across the arm and the back's normal, in the rig's frame: shoulder first, then the upper arm, the forearm trailing
    w.identity();
    for (const k of chain) if (k >= 0) w.multiply(local[k]);
    back.set(0, 0, -1).applyQuaternion(w);
    const deg = layer.wing(t), lag = layer.wing(t - FOREARM_LAG) - deg;
    const down = Math.max(0, (layer.wing(t - 0.01) - layer.wing(t + 0.01)) / 0.02);
    const spread = SPREAD_DEG * Math.tanh(down / SPREAD_SPEED) * Math.min(1, Math.max(0, (deg + WING_DEG) / 15)) * D; // none at the bottom
    for (const [side, bones] of arms) {
      const pw = w.clone();
      const [sh, arm] = [bones[0][0], bones[1][0]];
      if (sh < 0 || arm < 0) continue;
      q.copy(w).multiply(local[sh]).multiply(local[arm]);
      const along = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
      axis.copy(along).cross(back).normalize();
      out.set(side, 0, 0).applyQuaternion(w);
      wide.copy(along).cross(out).normalize();
      for (const [k, share] of bones) {
        if (k < 0) continue;
        r.setFromAxisAngle(axis, (share > 0 ? share * deg : FOREARM * lag) * D);
        if (share > 0) r.premultiply(q.setFromAxisAngle(wide, share * spread));
        wi.copy(pw).invert();
        local[k].premultiply(pw).premultiply(r).premultiply(wi); // L' = P^-1 R P L
        pw.multiply(local[k]);
      }
    }
    quats.forEach((_, k) => {
      if (i > 0 && prev[k].dot(local[k]) < 0) local[k].set(-local[k].x, -local[k].y, -local[k].z, -local[k].w); // no flips
      prev[k].copy(local[k]);
      local[k].toArray(qv[k], i * 4);
    });
    others.forEach((tr, k) => {
      const v = vi[k].evaluate(tb), s = tr.getValueSize();
      if (bone(tr) === bone(quats[hips] ?? tr) && prop(tr) === "position") {
        v[1] += BOB * Math.max(0, (WING_DEG - deg) / (2 * WING_DEG)); // rides up on the downstroke, never below the glide
        v[1] += layer.lift?.(t) ?? 0;
        v[2] += layer.surge(t);
      }
      ov[k].set(v.subarray(0, s), i * s);
    });
  }
  const tracks = [...quats.map((t, k) => new THREE.QuaternionKeyframeTrack(t.name, times as unknown as number[], qv[k] as unknown as number[])),
    ...others.map((t, k) => new (t.constructor as typeof THREE.VectorKeyframeTrack)(t.name, times as unknown as number[], ov[k] as unknown as number[]))];
  return new THREE.AnimationClip(name, duration, tracks);
}

const still = () => 0;
/** The hover's layer pieces: upright pitch, legs back, the beat at `beat` s. */
const hoverBones = (): [RegExp, (t: number) => number][] => HOVER_LEGS.map(([r, a]) => [r, () => a]);

/** The airborne clips rebuilt from the glide `fly`: fly, hover (idle), attack, hit. */
function airborneSet(fly: THREE.AnimationClip): Record<string, THREE.AnimationClip> {
  const beat = beatFor(fly.duration);
  const beating = (t: number) => WING_DEG * stroke(t / beat);
  const out: Record<string, THREE.AnimationClip> = {
    fly: build("fly", fly, fly.duration, { at: (t) => t, wing: beating, pitch: still, surge: still, bones: [] }),
    idle: build("idle", fly, fly.duration, { at: (t) => t, wing: beating, pitch: () => HOVER_PITCH, surge: still, bones: hoverBones() }),
  };
  // before the clip and over its last downstroke the wings are the hover's own beat, so both seams (forearm lag included) match
  const pitch = curve(RAKE_PITCH), rake = curve(RAKE_WING), last = ATTACK_S - (1 - UP) * beat;
  const wing = (t: number) => (t < 0 ? beating(t) : t >= last ? beating(t - ATTACK_S) : rake(t));
  out.attack = build("attack", fly, ATTACK_S, { at: still, wing, pitch: (t) => HOVER_PITCH + pitch(t) * D,
    surge: curve(RAKE_SURGE), lift: curve(RAKE_LIFT),
    bones: [...hoverBones(), ...RAKE_BONES.map(([r, k, a]) => [r, curve(k), a] as [RegExp, (t: number) => number, Axis?])] });
  out.hit = build("hit", fly, hitSeconds(fly), { at: still, wing: beating, pitch: () => HOVER_PITCH, surge: still,
    bones: [...hoverBones(), ...JOLT.map(([r, a]) => [r, (t: number) => a * joltCurve(t / hitSeconds(fly))] as [RegExp, (t: number) => number])] });
  HOVERS.add(out.idle);
  return out;
}
/** The hit's length: one wingbeat (it ends on the hover's first frame). */
export const hitSeconds = (fly: THREE.AnimationClip) => beatFor(fly.duration);

const HOVERS = new WeakSet<THREE.AnimationClip>();
/** True for a flier's rebuilt hover ("idle"): the Menagerie plays it on Stand still. */
export const isHover = (clip: THREE.AnimationClip | undefined) => !!clip && HOVERS.has(clip);

/** A flier's clips: fly, idle (hover; added if missing), attack and hit rebuilt (above), other ground clips = the hover,
 *  the death its own (it falls). Unchanged if the "fly" clip has no Mixamo hips (the dragons). */
export function airborneClips(clips: THREE.AnimationClip[], hover = "fly"): THREE.AnimationClip[] {
  const fly = clips.find((c) => c.name === hover);
  if (!fly || !fly.tracks.some((t) => re("Hips").test(bone(t)))) return clips;
  const set = airborneSet(fly);
  const out = clips.map((c) => {
    if (c.name === "die") return c;
    if (c === fly) return Object.assign(set.fly, { name: c.name });
    return set[c.name] ?? Object.assign(set.idle.clone(), { name: c.name });
  });
  return out.some((c) => c.name === "idle") ? out : [...out, set.idle]; // every Mixamo flier gets its hover
}

/** The Harpy's tail (bind space, m): a short spur behind the rump, skinned ~80% to the thighs, so it swung down with the
 *  legs whenever they came forward (docs/art/harpy-attack.md fault 7). Pinned to the hips from `root` behind the rump
 *  (none) to `tip` (all). The blend sits where the strand leaves the rump (already ~85% hips), so the whole strand moves
 *  with the hips: a longer blend let the tucked thighs drag its root down into a right-angle kink (review 2026-12-11). */
export const TAIL = { halfWidth: 0.07, low: 0.4, high: 0.85, root: 0.03, tip: -0.03 };
/** How much of a bind-space vertex goes to the hips (0..1). */
export function tailShare(v: THREE.Vector3): number {
  if (Math.abs(v.x) >= TAIL.halfWidth || v.y <= TAIL.low || v.y >= TAIL.high) return 0;
  const u = Math.min(1, Math.max(0, (v.z - TAIL.root) / (TAIL.tip - TAIL.root)));
  return u * u * (3 - 2 * u);
}

/** Reweights a Mixamo flier's tail toward the hips (tailShare), keeping the shape it has in the hover's first frame: from
 *  then on it trails with the body and no longer follows the legs. Once per geometry (clones share it); no-op without a
 *  hover. */
export function pinTail(model: THREE.Object3D, clips: THREE.AnimationClip[]): void {
  const hover = clips.find((c) => isHover(c));
  if (!hover) return;
  const meshes: THREE.SkinnedMesh[] = [];
  model.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) meshes.push(o as THREE.SkinnedMesh); });
  if (!meshes.some((m) => !m.geometry.userData.tailPinned)) return;
  const mixer = new THREE.AnimationMixer(model);
  mixer.clipAction(hover).play();
  mixer.setTime(0);
  model.updateMatrixWorld(true);
  const v = new THREE.Vector3(), posed = new THREE.Vector3(), n = new THREE.Vector3(), sum = new THREE.Vector3();
  const m = new THREE.Matrix4(), skin = new THREE.Matrix4(), nm = new THREE.Matrix3();
  for (const mesh of meshes) {
    const g = mesh.geometry, pos = g.attributes.position, nor = g.attributes.normal, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
    const hips = mesh.skeleton.bones.findIndex((b) => re("Hips").test(b.name));
    if (hips < 0 || !si || !sw || g.userData.tailPinned) continue;
    g.userData.tailPinned = true;
    mesh.skeleton.update();
    // bone j's skinning in mesh space: bindMatrixInverse * boneMatrix(j) * bindMatrix
    const S = (j: number) => new THREE.Matrix4().copy(mesh.bindMatrixInverse).multiply(m.fromArray(mesh.skeleton.boneMatrices!, j * 16)).multiply(mesh.bindMatrix);
    const Sj = mesh.skeleton.bones.map((_, j) => S(j));
    for (let i = 0; i < pos.count; i++) {
      const f = tailShare(v.fromBufferAttribute(pos, i));
      if (f <= 0) continue;
      mesh.getVertexPosition(i, posed); // where the hover puts it (legs and all)
      const w: [number, number][] = [];
      for (let k = 0; k < 4; k++) if (sw.getComponent(i, k) > 0) w.push([si.getComponent(i, k), sw.getComponent(i, k) * (1 - f)]);
      const h = w.find(([j]) => j === hips);
      if (h) h[1] += f; else w.push([hips, f]);
      w.sort((a, b) => b[1] - a[1]).splice(4);
      const total = w.reduce((a, [, x]) => a + x, 0);
      skin.set(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
      for (const [j, x] of w) for (let e = 0; e < 16; e++) skin.elements[e] += (Sj[j].elements[e] * x) / total;
      if (nor) { // the normal as the hover skins it, then back through the new blend
        n.fromBufferAttribute(nor, i);
        sum.set(0, 0, 0);
        for (let k = 0; k < 4; k++) {
          const x = sw.getComponent(i, k);
          if (x > 0) sum.addScaledVector(v.copy(n).applyMatrix3(nm.setFromMatrix4(Sj[si.getComponent(i, k)])), x);
        }
      }
      skin.invert();
      v.copy(posed).applyMatrix4(skin);
      pos.setXYZ(i, v.x, v.y, v.z);
      if (nor) { sum.applyMatrix3(nm.setFromMatrix4(skin)).normalize(); nor.setXYZ(i, sum.x, sum.y, sum.z); }
      si.setXYZW(i, w[0]?.[0] ?? 0, w[1]?.[0] ?? 0, w[2]?.[0] ?? 0, w[3]?.[0] ?? 0);
      sw.setXYZW(i, (w[0]?.[1] ?? 0) / total, (w[1]?.[1] ?? 0) / total, (w[2]?.[1] ?? 0) / total, (w[3]?.[1] ?? 0) / total);
    }
    pos.needsUpdate = true; si.needsUpdate = true; sw.needsUpdate = true;
    if (nor) nor.needsUpdate = true;
    g.computeBoundingSphere();
  }
  mixer.stopAllAction();
  mixer.uncacheRoot(model);
}

/** Height above the ground of a flier falling dead: `altitude` at t = 0, down to 0 (accelerating) at `dur`. */
export function fallHeight(altitude: number, t: number, dur: number): number {
  const f = Math.min(1, Math.max(0, t / Math.max(dur, 1e-3)));
  return altitude * (1 - f * f);
}
