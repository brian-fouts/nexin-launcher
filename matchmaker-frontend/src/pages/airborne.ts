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
//   shriek = rear, scream, recover over the hover (Castle Squabble's Harpy shriek, docs/art/castle-squabble.md step 9):
//            wings flared and beating 1.3x the hover's stroke, head and neck thrust forward, feet kept back; SHRIEK_S long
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
export const RAKE_PITCH: Keys = [[0, 0], [0.3, -8], [0.47, 0], [0.56, 0], [0.9, 0], [ATTACK_S, 0]];
/** The hips forward (m): back in the wind-up, a surge into the strike, a little recoil at contact. */
export const RAKE_SURGE: Keys = [[0, 0], [0.3, -0.08], [0.46, 0.21], [0.56, 0.17], [0.95, 0], [ATTACK_S, 0]];
/** The hips up (m) with the surge, so it reads up-screen from the game's camera (never below the hover). */
export const RAKE_LIFT: Keys = [[0, 0], [0.3, 0], [0.45, 0.12], [0.56, 0.1], [0.95, 0], [ATTACK_S, 0]];
/** Per bone, its own x (rad; or z, the legs' spread) over the hover: the legs drawn up under the chest, knees forward and
 *  up first (0.33), then the shins whip the talons forward at chest height (0.37) to the head's height, spread past the
 *  shoulders to frame it at contact; raked back after it (knees folding) and back in the hover by ~1.06. No frame puts a
 *  foot lower under the hips than the hover does (review 2026-12-11: no stomp). The head tips back and stays up. */
export const RAKE_BONES: [RegExp, Keys, Axis?][] = [
  [re("(Left|Right)UpLeg"), [[0, 0], [0.06, 0.2], [0.13, 1.6], [0.2, 3.0], [0.27, 3.5], [0.33, 3.5], [0.45, 3.5], [0.52, 3.5], [0.62, 3.5], [0.73, 3.4], [0.84, 2.0], [0.96, 0.6], [1.06, 0], [ATTACK_S, 0]]],
  [re("LeftUpLeg"), [[0, 0], [0.3, 0.1], [0.45, 0.35], [0.56, 0.35], [0.75, 0.1], [0.95, 0], [ATTACK_S, 0]], "z"],
  [re("RightUpLeg"), [[0, 0], [0.3, -0.15], [0.45, -0.55], [0.56, -0.55], [0.75, -0.15], [0.95, 0], [ATTACK_S, 0]], "z"],
  [re("(Left|Right)Leg"), [[0, 0], [0.06, -1.6], [0.13, -2.5], [0.2, -2.3], [0.27, -2.0], [0.33, -1.9], [0.37, -1.1], [0.45, -0.3], [0.52, -0.3], [0.6, -1.4], [0.66, -1.9], [0.73, -2.2], [0.84, -2.5], [0.96, -1.6], [1.06, 0], [ATTACK_S, 0]]],
  [re("(Left|Right)Foot"), [[0, 0], [0.15, -0.5], [0.28, -0.5], [0.45, 0.1], [0.6, 0], [0.7, -0.4], [0.85, -0.2], [1.0, 0], [ATTACK_S, 0]]],
  [re("(Left|Right)ToeBase"), [[0, 0], [0.28, -0.3], [0.4, -0.1], [0.56, 0.7], [0.75, 0.6], [0.92, 0], [ATTACK_S, 0]]],
  [re("Spine2"), [[0, 0], [0.28, -0.1], [0.45, 0.05], [0.9, 0], [ATTACK_S, 0]]],
  [re("Neck"), [[0, 0], [0.25, -0.3], [0.45, 0.05], [0.55, 0.05], [0.9, 0], [ATTACK_S, 0]]],
  [re("Head"), [[0, 0], [0.28, -0.25], [0.45, -0.3], [0.55, -0.3], [0.9, 0], [ATTACK_S, 0]]],
];
/** The shriek (docs/art/castle-squabble.md step 9): ~1.2 s rear / shriek / recover at hover height, the scream frame
 *  (where the game starts the ripple) at SHRIEK_AT. Not the talon rake: the legs stay tucked and trail, the head leads. */
export const SHRIEK_S = 1.2;
export const SHRIEK_AT = 0.4;
/** The shriek's wing stroke over the hover's (1.3x): the flared rear and every beat of the scream. */
export const SHRIEK_FLARE = 1.3;
const SW = SHRIEK_FLARE * WING_DEG;
/** Wings, degrees, absolute (the hover's beat is -WING_DEG at t = 0 and SHRIEK_S): a slow rise into a big flared upstroke
 *  (rear), a hard downstroke on the scream, a second 1.3x beat holding it, then back into the hover's own beat. */
export const SHRIEK_WING: Keys = [[0, -WING_DEG], [0.35, SW], [0.47, -SW], [0.65, SW], [0.8, -SW], [1.0, WING_DEG], [SHRIEK_S, -WING_DEG]];
/** Body pitch over the hover (deg, + nose down): the chest lifts and rears back, then comes forward into the scream. */
export const SHRIEK_PITCH: Keys = [[0, 0], [0.35, -12], [0.55, 6], [0.8, 5], [1.05, 0], [SHRIEK_S, 0]];
/** The hips forward (m): drawn back in the rear, thrown forward with the scream. */
export const SHRIEK_SURGE: Keys = [[0, 0], [0.35, -0.06], [0.55, 0.13], [0.8, 0.1], [1.08, 0], [SHRIEK_S, 0]];
/** The hips up (m, >= 0: never below the hover): the rear lifts, the scream's downstrokes carry it higher. */
export const SHRIEK_LIFT: Keys = [[0, 0], [0.35, 0.05], [0.52, 0.1], [0.8, 0.08], [1.08, 0], [SHRIEK_S, 0]];
/** Per bone, its own x (rad; y: the head's shake) over the hover. Rear: chest up, neck and head drawn back and up. Scream:
 *  the chest and neck thrust forward and down at the front, the face lifted toward the enemy, a small shake of the head while it holds. Legs: thighs
 *  a little back so the feet trail behind the body the whole clip (never forward: that is the rake; folded knees kicked
 *  the feet up over the back, try 1). */
export const SHRIEK_BONES: [RegExp, Keys, Axis?][] = [
  [re("Spine2"), [[0, 0], [0.32, -0.08], [0.55, 0.14], [0.8, 0.1], [1.05, 0], [SHRIEK_S, 0]]],
  [re("Neck"), [[0, 0], [0.32, -0.2], [0.56, 0.28], [0.8, 0.24], [1.06, 0], [SHRIEK_S, 0]]],
  [re("Head"), [[0, 0], [0.32, -0.22], [0.56, -0.12], [0.8, -0.1], [1.06, 0], [SHRIEK_S, 0]]],
  [re("Head"), [[0, 0], [0.5, 0], [0.56, 0.08], [0.63, -0.08], [0.7, 0.07], [0.77, -0.05], [0.85, 0], [SHRIEK_S, 0]], "y"],
  [re("(Left|Right)UpLeg"), [[0, 0], [0.35, -0.2], [0.55, -0.12], [0.8, -0.1], [1.08, 0], [SHRIEK_S, 0]]],
  [re("(Left|Right)Leg"), [[0, 0], [0.35, -0.15], [0.55, 0], [0.8, 0], [1.08, 0], [SHRIEK_S, 0]]],
];
/** How much the legs follow the body in the attack (0..1): not while they strike and rake (the round-2 path). */
export const ATTACK_FOLLOW: Keys = [[0, 1], [0.1, 0], [0.85, 0], [1.05, 1], [ATTACK_S, 1]];
/** The hit: the chest and head knocked back (small: the body keeps its flying pitch), rad at the knock's peak. */
export const JOLT: [RegExp, number][] = [[re("Spine1"), -0.18], [re("Spine2"), -0.12], [re("Head"), -0.25]];
/** The hit's knock, 0..1 over its length. */
export const joltCurve = (u: number) => (u <= 0 || u >= 1 ? 0 : Math.sin(Math.PI * Math.sqrt(u)));
/** The hover's legs, own x (rad): drawn back a little so the tail trails behind the more upright body. */
const HOVER_LEGS: [RegExp, number][] = [[re("(Left|Right)UpLeg"), -0.15]];

/** The wings move the whole body (owner 2026-12-11: "the whole harpy body seems un-naturally still when the wings
 *  flap"; docs/art/README.md). Per wingbeat the whole skeleton (root translation: head, chest and hips together) rises
 *  through each downstroke and sinks through the upstroke (`bob`, m peak to peak: 4-8% of the Harpy's ~0.81 m); the torso
 *  pitches nose-down a little as it rises (`gain` x the bob over the head's reach is how much of the bob that takes back
 *  off the head: it keeps ~0.3 of it; round 3's full cancel pinned the head, a body hung from it), the chest flexing
 *  (`flex` of the pitch in the spine), the neck and head turning back so the head stays level; the legs keep the hips'
 *  pose from `lag` beats ago and trail the bob (`droop`, rad per m); in fly a forward push on each downstroke (`push`, m).
 *  Slower, over the whole loop in two staggered waves so it isn't machine-perfect: a roll (`roll`, rad), a side drift
 *  (`drift`) and a fore-aft sway (`sway`, m). */
export const BODY = { hover: 0.055, fly: 0.045, gain: 0.85, flex: 0.35, lag: 0.25, droop: 4, roll: 3.2 * D, drift: 0.035, sway: 0.03, push: 0.03 };
/** The head from the hips in the Mixamo glide (m, up and forward; the Harpy), turned with the clip's pitch. */
export const HEAD_REACH = { y: 0.22, z: 0.62 };
/** A slow roll / drift over a loop of `T` s, `amp` at most ~1.15x: zero at 0, periodic in T. */
export const sway = (amp: number, T: number, phase: number) => (t: number) =>
  amp * (0.8 * Math.sin((2 * Math.PI * t) / T + phase) - 0.8 * Math.sin(phase) + 0.35 * Math.sin((4 * Math.PI * t) / T + 0.9 + phase) - 0.35 * Math.sin(0.9 + phase));
/** The same for a one-shot of `d` s: zero at both ends (it starts and ends on the hover's first frame). */
export const swayOnce = (amp: number, d: number, phase: number) => (t: number) => amp * 0.7 * Math.sin((Math.PI * t) / d) * Math.cos((Math.PI * t) / d + phase);

type Axis = "x" | "y" | "z";
const AXES: Record<Axis, THREE.Vector3> = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };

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
  /** the body's reaction to the wings (BODY): bob peak to peak (m), roll (rad) and side drift (m) over time, and how much
   *  the legs follow (0..1; the attack keeps its strike path) */
  body?: { bob: number; roll: (t: number) => number; drift: (t: number) => number; sway?: (t: number) => number; push?: boolean; follow?: (t: number) => number };
}

/** The body's wing-driven motion at t (see BODY): root up/forward/side (m), torso pitch (rad, + nose down). */
function bodyAt(layer: Layer, t: number) {
  const b = layer.body;
  if (!b) return { up: 0, back: 0, side: 0, pitch: 0, roll: 0 };
  const n = Math.min(1, Math.max(0, (WING_DEG - layer.wing(t)) / (2 * WING_DEG))); // 0 at the top of the stroke, 1 at the bottom
  const p = layer.pitch(t), reachZ = HEAD_REACH.z * Math.cos(p) + HEAD_REACH.y * Math.sin(p);
  const up = b.bob * n, pitch = (BODY.gain * up) / reachZ;
  return { up, back: (b.sway?.(t) ?? 0) + (b.push ? BODY.push * n : 0), side: b.drift(t), pitch, roll: b.roll(t) };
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
  const lag = (t: number) => t - BODY.lag * BEAT_S;
  const follow = (t: number) => (layer.body?.follow?.(t) ?? 1);
  const legs = (t: number) => { // the legs keep the hips' pitch from a quarter beat ago and trail the bob
    const now = bodyAt(layer, t), then = bodyAt(layer, lag(t));
    return follow(t) * ((1 - BODY.flex) * (now.pitch - then.pitch) + BODY.droop * (now.up - then.up));
  };
  const reacts: [RegExp, (t: number) => number, Axis?][] = layer.body ? [
    [re("Spine1"), (t) => (BODY.flex / 2) * bodyAt(layer, t).pitch], [re("Spine2"), (t) => (BODY.flex / 2) * bodyAt(layer, t).pitch],
    [re("Neck"), (t) => -0.5 * bodyAt(layer, t).pitch], [re("Head"), (t) => -0.5 * bodyAt(layer, t).pitch],
    [re("(Left|Right)UpLeg"), legs], [re("(Left|Right)Leg"), (t) => -0.6 * legs(t)], [re("(Left|Right)Foot"), (t) => 0.5 * legs(t)],
  ] : [];
  const offs = quats.map((t) => [...layer.bones, ...reacts].filter(([r]) => r.test(bone(t))).map(([, f, a]) => [f, AXES[a ?? "x"]] as const));
  const chain = ["Hips", "Spine", "Spine1", "Spine2"].map((b) => find(re(b)));
  const arms = ([["Left", 1], ["Right", -1]] as const).map(([name, side]) =>
    [side, [...ARM.map(([b, s]) => [find(re(name + b)), s] as const), [find(re(name + "ForeArm")), 0] as const]] as const);
  const hips = chain[0];
  const qi = quats.map((t) => new THREE.QuaternionLinearInterpolant(t.times, t.values, 4, new Float32Array(4)));
  const others = base.tracks.filter((t) => prop(t) !== "quaternion");
  const vi = others.map((t) => new THREE.LinearInterpolant(t.times, t.values, t.getValueSize(), new Float32Array(t.getValueSize())));
  const times = Float32Array.from({ length: n }, (_, i) => (i / (n - 1)) * duration);
  const qv = quats.map(() => new Float32Array(n * 4)), ov = others.map((t) => new Float32Array(n * t.getValueSize()));
  const X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1), axis = new THREE.Vector3(), back = new THREE.Vector3(), out = new THREE.Vector3(), wide = new THREE.Vector3(), q = new THREE.Quaternion(), r = new THREE.Quaternion();
  const w = new THREE.Quaternion(), wi = new THREE.Quaternion(), prev = quats.map(() => new THREE.Quaternion());
  const local = quats.map(() => new THREE.Quaternion());
  for (let i = 0; i < n; i++) {
    const t = times[i], tb = Math.min(Math.max(layer.at(t), 0), base.duration);
    quats.forEach((_, k) => {
      local[k].fromArray(qi[k].evaluate(tb));
      for (const [f, a] of offs[k]) local[k].multiply(q.setFromAxisAngle(a, f(t)));
    });
    const body = bodyAt(layer, t);
    if (hips >= 0) local[hips].premultiply(q.setFromAxisAngle(X, layer.pitch(t) + (1 - BODY.flex) * body.pitch)).premultiply(q.setFromAxisAngle(Z, body.roll));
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
        v[0] += body.side;
        v[1] += (layer.body ? 0 : BOB * Math.max(0, (WING_DEG - deg) / (2 * WING_DEG))) + body.up; // up on the downstroke, never below the glide
        v[1] += layer.lift?.(t) ?? 0;
        v[2] += layer.surge(t) + body.back;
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
    fly: build("fly", fly, fly.duration, { at: (t) => t, wing: beating, pitch: still, surge: still, bones: [],
      body: { bob: BODY.fly, roll: sway(0.8 * BODY.roll, fly.duration, 0.6), drift: sway(BODY.drift, fly.duration, 2.2), sway: sway(BODY.sway, fly.duration, 4.1), push: true } }),
    idle: build("idle", fly, fly.duration, { at: (t) => t, wing: beating, pitch: () => HOVER_PITCH, surge: still, bones: hoverBones(),
      body: { bob: BODY.hover, roll: sway(BODY.roll, fly.duration, 0), drift: sway(BODY.drift, fly.duration, 1.9), sway: sway(BODY.sway, fly.duration, 3.6) } }),
  };
  // before the clip and over its last downstroke the wings are the hover's own beat, so both seams (forearm lag included) match
  const pitch = curve(RAKE_PITCH), rake = curve(RAKE_WING), last = ATTACK_S - (1 - UP) * beat;
  const wing = (t: number) => (t < 0 ? beating(t) : t >= last ? beating(t - ATTACK_S) : rake(t));
  out.attack = build("attack", fly, ATTACK_S, { at: still, wing, pitch: (t) => HOVER_PITCH + pitch(t) * D,
    surge: curve(RAKE_SURGE), lift: curve(RAKE_LIFT),
    body: { bob: BODY.hover, roll: swayOnce(BODY.roll, ATTACK_S, 0.4), drift: swayOnce(BODY.drift, ATTACK_S, 1.2), follow: curve(ATTACK_FOLLOW) },
    bones: [...hoverBones(), ...RAKE_BONES.map(([r, k, a]) => [r, curve(k), a] as [RegExp, (t: number) => number, Axis?])] });
  out.hit = build("hit", fly, hitSeconds(fly), { at: still, wing: beating, pitch: () => HOVER_PITCH, surge: still,
    body: { bob: BODY.hover, roll: swayOnce(BODY.roll, hitSeconds(fly), -0.5), drift: swayOnce(BODY.drift, hitSeconds(fly), 0) },
    bones: [...hoverBones(), ...JOLT.map(([r, a]) => [r, (t: number) => a * joltCurve(t / hitSeconds(fly))] as [RegExp, (t: number) => number])] });
  // the shriek: same seams as the attack (the hover's own beat before it and over its last downstroke)
  const sPitch = curve(SHRIEK_PITCH), sWing = curve(SHRIEK_WING), sLast = SHRIEK_S - (1 - UP) * beat;
  out.shriek = build("shriek", fly, SHRIEK_S, { at: still,
    wing: (t) => (t < 0 ? beating(t) : t >= sLast ? beating(t - SHRIEK_S) : sWing(t)),
    pitch: (t) => HOVER_PITCH + sPitch(t) * D, surge: curve(SHRIEK_SURGE), lift: curve(SHRIEK_LIFT),
    body: { bob: BODY.hover, roll: swayOnce(BODY.roll, SHRIEK_S, 0.9), drift: swayOnce(BODY.drift, SHRIEK_S, -0.7) },
    bones: [...hoverBones(), ...SHRIEK_BONES.map(([r, k, a]) => [r, curve(k), a] as [RegExp, (t: number) => number, Axis?])] });
  HOVERS.add(out.idle);
  return out;
}
/** The hit's length: one wingbeat (it ends on the hover's first frame). */
export const hitSeconds = (fly: THREE.AnimationClip) => beatFor(fly.duration);

const HOVERS = new WeakSet<THREE.AnimationClip>();
/** True for a flier's rebuilt hover ("idle"): the Menagerie plays it on Stand still. */
export const isHover = (clip: THREE.AnimationClip | undefined) => !!clip && HOVERS.has(clip);

/** A flier's clips: fly, idle (hover; added if missing), attack and hit rebuilt (above), shriek added, other ground clips
 *  = the hover, the death its own (it falls). Unchanged if the "fly" clip has no Mixamo hips (the dragons). */
export function airborneClips(clips: THREE.AnimationClip[], hover = "fly"): THREE.AnimationClip[] {
  const fly = clips.find((c) => c.name === hover);
  if (!fly || !fly.tracks.some((t) => re("Hips").test(bone(t)))) return clips;
  const set = airborneSet(fly);
  const out = clips.map((c) => {
    if (c.name === "die") return c;
    if (c === fly) return Object.assign(set.fly, { name: c.name });
    return set[c.name] ?? Object.assign(set.idle.clone(), { name: c.name });
  });
  const extra = [set.idle, set.shriek].filter((s) => !out.some((c) => c.name === s.name)); // every Mixamo flier gets its hover and shriek
  return [...out, ...extra];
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

/** The bone the tail rides on: a child of the hips at its origin (bound like the hips), keyed to keep the hips' pose from
 *  TAIL_LAG s ago and to droop as the body rises (TAIL_DROOP, rad per m): it follows the body, never rigid. */
export const TAIL_BONE = "mixamorigTail";
export const TAIL_LAG = 0.25 * BEAT_S;
export const TAIL_DROOP = 4;
/** ...at most this far (rad): the strike's surge must not swing it down. */
export const TAIL_DROOP_MAX = 0.15;
/** How much of the hips' turn since TAIL_LAG ago the tail holds back (0..1): a damped follow. */
export const TAIL_FOLLOW = 0.6;

/** Adds the tail bone under the hips to every skeleton in `model` that lacks it (after the existing bones). */
function addTailBone(model: THREE.Object3D): void {
  const done = new Map<THREE.Skeleton, THREE.Skeleton>();
  model.traverse((o) => {
    const mesh = o as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    const sk = mesh.skeleton, hi = sk.bones.findIndex((b) => re("Hips").test(b.name));
    if (hi < 0 || sk.bones.some((b) => b.name === TAIL_BONE)) return;
    let next = done.get(sk);
    if (!next) {
      const hipsBone = sk.bones[hi];
      let tail = hipsBone.children.find((c) => c.name === TAIL_BONE) as THREE.Bone | undefined;
      if (!tail) { tail = new THREE.Bone(); tail.name = TAIL_BONE; hipsBone.add(tail); }
      next = new THREE.Skeleton([...sk.bones, tail], [...sk.boneInverses, sk.boneInverses[hi].clone()]);
      done.set(sk, next);
    }
    mesh.bind(next, mesh.bindMatrix);
  });
}

/** A clone of a model whose shared geometry pinTail already reweighted (every clone after the first: a second Harpy,
 *  the Menagerie levels row): binds the tail bone now, before anything skins it, or the shared skinIndex points past
 *  the clone's skeleton ("reading 'matrixWorld'" of an undefined bone in Box3.setFromObject). */
export function adoptPinnedTail(model: THREE.Object3D): void {
  let pinned = false;
  model.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh && (o as THREE.SkinnedMesh).geometry.userData.tailPinned) pinned = true; });
  if (pinned) addTailBone(model);
}

/** The tail bone's track for `clip`: its local turn under the hips (the hips' pose TAIL_LAG ago, drooping as the root
 *  rises). Before a one-shot's start it looks back into the hover (`hover`); a loop looks back into itself. */
export function tailTrack(clip: THREE.AnimationClip, hover: THREE.AnimationClip): THREE.QuaternionKeyframeTrack | undefined {
  const find = (c: THREE.AnimationClip, p: string) => c.tracks.find((t) => re("Hips").test(bone(t)) && prop(t) === p);
  const sample = (c: THREE.AnimationClip, t: number) => {
    const q = find(c, "quaternion"), v = find(c, "position");
    const tt = Math.min(Math.max(t, 0), c.duration);
    return {
      q: q ? new THREE.Quaternion().fromArray(new THREE.QuaternionLinearInterpolant(q.times, q.values, 4, new Float32Array(4)).evaluate(tt)) : new THREE.Quaternion(),
      y: v ? new THREE.LinearInterpolant(v.times, v.values, 3, new Float32Array(3)).evaluate(tt)[1] : 0,
    };
  };
  const qt = find(clip, "quaternion");
  if (!qt) return undefined;
  const loops = clip === hover || clip.name === "fly";
  const back = (t: number) => (t >= 0 ? sample(clip, t) : loops ? sample(clip, t + clip.duration) : sample(hover, t + hover.duration));
  const X = new THREE.Vector3(1, 0, 0), values: number[] = [], prev = new THREE.Quaternion();
  for (const t of qt.times) {
    const now = sample(clip, t), then = back(t - TAIL_LAG);
    const q = now.q.clone().invert().multiply(new THREE.Quaternion().setFromAxisAngle(X, -TAIL_DROOP_MAX * Math.tanh((TAIL_DROOP * (now.y - then.y)) / TAIL_DROOP_MAX)).multiply(then.q));
    q.slerp(new THREE.Quaternion(), 1 - TAIL_FOLLOW);
    if (prev.dot(q) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
    prev.copy(q);
    values.push(...q.toArray());
  }
  return new THREE.QuaternionKeyframeTrack(`${TAIL_BONE}.quaternion`, Array.from(qt.times), values);
}

/** Moves a Mixamo flier's tail onto the tail bone (tailShare; the bone sits on the hips), keeping the shape it has in the
 *  hover's first frame: from then on it trails the body with a lag and no longer follows the legs. Every rebuilt clip
 *  gets the tail bone's track. Weights once per geometry (clones share it); no-op without a hover. */
export function pinTail(model: THREE.Object3D, clips: THREE.AnimationClip[]): void {
  const hover = clips.find((c) => isHover(c));
  if (!hover) return;
  addTailBone(model);
  for (const c of clips) {
    if (c.name === "die" || c.tracks.some((t) => bone(t) === TAIL_BONE)) continue;
    const tr = tailTrack(c, hover);
    if (tr) c.tracks.push(tr);
  }
  const meshes: THREE.SkinnedMesh[] = [];
  model.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) meshes.push(o as THREE.SkinnedMesh); });
  if (!meshes.some((m) => !m.geometry.userData.tailPinned)) return;
  // posed by the hover without the tail's own turn: the tail bone then skins exactly like the hips
  const mixer = new THREE.AnimationMixer(model);
  mixer.clipAction(new THREE.AnimationClip("pose", hover.duration, hover.tracks.filter((t) => bone(t) !== TAIL_BONE))).play();
  mixer.setTime(0);
  model.updateMatrixWorld(true);
  const v = new THREE.Vector3(), posed = new THREE.Vector3(), n = new THREE.Vector3(), sum = new THREE.Vector3();
  const m = new THREE.Matrix4(), skin = new THREE.Matrix4(), nm = new THREE.Matrix3();
  for (const mesh of meshes) {
    const g = mesh.geometry, pos = g.attributes.position, nor = g.attributes.normal, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
    const hips = mesh.skeleton.bones.findIndex((b) => re("Hips").test(b.name)), tailI = mesh.skeleton.bones.findIndex((b) => b.name === TAIL_BONE);
    if (hips < 0 || tailI < 0 || !si || !sw || g.userData.tailPinned) continue;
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
      for (const x of w) if (x[0] === hips) x[0] = tailI; // the hips' share rides the tail bone (bound like the hips)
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
