// Castle Squabble's march gait (docs/art/castle-squabble.md "Step 3 brief: march gait", README "Fast travel gaits"):
// each walking kind marches at ~15x its fight speed, so it gets a second gait clip, `march`, whose planted foot sweeps
// back exactly as far as the body travels (feet planted, never skating). The source is the character's own Mixamo
// "Running" clip (private art: never in git), reshaped in code at load:
//   - phase 0 = the left foot's contact (every gait clip is measured from there, so a crossfade can phase-match),
//   - the leg swing widened (fore and aft spread) and the arms pump harder, opposite the legs,
//   - the torso leans into the run (the head keeps part of its own pose: steadier than the hips),
//   - the body is fitted to the floor: the planted foot on the ground, the hips drop on each contact and rise in the
//     flight (bob),
//   - time-warped: the stance played faster and the flight slower, same pose order, until the clip's own stride (the
//     planted foot's backward speed x the cycle) is the kind's march stride.
// Shared with the Menagerie (matchmaker-frontend/src/castle/marchClips.ts is the copy). Pure three.js, no WebGL.
import * as THREE from "three";

/** One planted-foot measure of a gait clip, in the character's heights (h). */
export type GaitProfile = {
  /** ground covered a cycle with the feet planted (planted-foot backward speed x the clip's length) */
  strideH: number;
  /** share of the cycle one foot is planted */
  stance: number;
  /** how far a planted foot sweeps back while planted */
  sweepH: number;
  /** where in the clip (0..1) the left foot touches down */
  contact: number;
  /** the worst planted foot's drift on the ground while the body moves at the clip's own speed */
  driftH: number;
  /** the widest fore-aft spread of the two feet */
  spreadH: number;
  /** the spine's mean forward lean (degrees from upright, hips to neck) */
  leanDeg: number;
  /** the hips' rise and fall over the cycle (max - min) */
  bobH: number;
};

/** The look of one kind's march (brief table: heavy run, bounding scurry, charge, lumbering run...). */
export type MarchLook = {
  /** the stride, heights a cycle (Castle Squabble: MARCH_STRIDE / the unit's drawn height) */
  strideH: number;
  /** leg swing gain (hips and knees, around the run's own mean pose) */
  swing: number;
  /** knee fold gain (1 = the run's) */
  knee: number;
  /** arm pump gain (shoulders and elbows) */
  arms: number;
  /** forward lean of the torso at the waist (degrees, total, from upright) */
  lean: number;
  /** hips' rise in the flight over the floor-fitted pose (heights) */
  bob: number;
  /** how much of its own swing the head keeps (0 = held level, 1 = the run's) */
  head: number;
  /** crouch: hips lowered through the whole cycle (heights; the Raider's scurry) */
  crouch?: number;
  /** how far what hangs from the hips (loincloths, chains) streams back at the sprint (degrees; default TRAIL_DEG) */
  trail?: number;
};

/** Hanging gear streams back this far at the march (degrees): live review r1, the Orc Grunt's loincloth kept the run's
 *  small swing under legs swung twice as wide and read as strands hanging to the ground. */
export const TRAIL_DEG = 30;

/** Bones parented to the hips that are neither legs nor spine: loincloths, belts' chains (they swing with the legs). */
export function hangingBones(hips: THREE.Object3D): THREE.Object3D[] {
  return hips.children.filter((c) => (c as THREE.Bone).isBone && !/UpLeg|Spine|arrow/i.test(c.name));
}

/** A spare arrow some archer rigs park at their feet on its own bone (Erika: `mixamorigarrow`, 1 m below the hips,
 *  never animated; the Menagerie and the game draw their own arrows): folded into the hips so it never lies on the ground
 *  under her (live review r1). Returns whether there was one. */
export function stowSpareArrow(root: THREE.Object3D): boolean {
  let hit = false;
  const arrow = (o: THREE.Object3D | null) => !!o && /^mixamorigarrow/.test(o.name);
  // folded into a point at its parent (the hips): its chain goes with it
  root.traverse((o) => { if (arrow(o) && !arrow(o.parent)) { o.position.set(0, 0, 0); o.scale.setScalar(1e-4); hit = true; } });
  return hit;
}

/** The march look per character model (Castle Squabble's walking kinds; brief table). Strides: bipeds 4 heights a cycle,
 *  the Goblin Raider bounding 6 (3 a step). */
export const MARCH_LOOKS: Record<string, MarchLook> = {
  warrok: { strideH: 4, swing: 2.0, knee: 1.15, arms: 1.5, lean: 18, bob: 0.02, head: 0.5, trail: 65 }, // Orc Grunt: heavy forward run, axe pumping low, loincloth flying back
  goblin: { strideH: 6, swing: 1.7, knee: 1.35, arms: 1.2, lean: 24, bob: 0.08, head: 0.4, crouch: 0.05 }, // Raider: crouched leaping scurry
  minotaur: { strideH: 4, swing: 1.45, knee: 1.15, arms: 1.3, lean: 22, bob: 0.02, head: 0.4 }, // charging run, head down
  troll: { strideH: 4, swing: 1.8, knee: 0.95, arms: 1.7, lean: 14, bob: 0.03, head: 0.6, crouch: 0.02 }, // lumbering, arms wide
  archer: { strideH: 4, swing: 1.5, knee: 1.15, arms: 1.35, lean: 16, bob: 0.02, head: 0.5 }, // Archer: sprint, bow low
  nightshade: { strideH: 4, swing: 1.4, knee: 1.1, arms: 1.3, lean: 15, bob: 0.02, head: 0.5 }, // Dark Shaman: run, robe follows
};

/** Samples a cycle is built from. */
const N = 120;
/** A foot within this share of the character's height of its lowest is planted (as the Horde's measure). */
export const PLANT_TOL = 0.02;

/** First object whose name is a Mixamo bone `part` (mixamorig:LeftUpLeg, mixamorigLeftUpLeg, mixamorig1LeftUpLeg...). */
export function mixamoBone(root: THREE.Object3D, part: string): THREE.Object3D | null {
  const re = new RegExp(`^mixamorig\\d*:?${part}(_\\d+)?$`);
  let hit: THREE.Object3D | null = null;
  root.traverse((o) => { if (!hit && re.test(o.name)) hit = o; });
  return hit;
}

/** The two feet a gait is measured on: Mixamo toes (else ankles), or the centaur's hind hooves. */
export function feet(root: THREE.Object3D): [THREE.Object3D, THREE.Object3D] | null {
  const cat = (s: string) => { let hit: THREE.Object3D | null = null; root.traverse((o) => { if (!hit && o.name.startsWith(`CATRig${s}LegDigit12_`)) hit = o; }); return hit as THREE.Object3D | null; };
  const l = mixamoBone(root, "LeftToeBase") ?? mixamoBone(root, "LeftFoot") ?? cat("L");
  const r = mixamoBone(root, "RightToeBase") ?? mixamoBone(root, "RightFoot") ?? cat("R");
  return l && r ? [l, r] : null;
}

/** Puts every object back where it was (a mixer leaves the last pose set). */
function snapshot(root: THREE.Object3D): () => void {
  const keep: [THREE.Object3D, THREE.Vector3, THREE.Quaternion][] = [];
  root.traverse((o) => keep.push([o, o.position.clone(), o.quaternion.clone()]));
  return () => { for (const [o, p, q] of keep) { o.position.copy(p); o.quaternion.copy(q); } root.updateMatrixWorld(true); };
}

/** The forward axis the model faces (+z) and up (+y), in world space at rest: the game LODs and Menagerie models face +z. */
const UP = new THREE.Vector3(0, 1, 0), SIDE = new THREE.Vector3(1, 0, 0);

/** Measures a gait clip's planted feet (in heights: `unit` = the character's height in model units). Null without feet. */
export function gaitProfile(root: THREE.Object3D, clip: THREE.AnimationClip, unit: number, n = N): GaitProfile | null {
  const f = feet(root);
  if (!f || unit <= 0) return null;
  const restore = snapshot(root);
  const hips = mixamoBone(root, "Hips") ?? (() => { let h: THREE.Object3D | null = null; root.traverse((o) => { if (!h && o.name.startsWith("CATRigHub001")) h = o; }); return h as THREE.Object3D | null; })();
  const neck = mixamoBone(root, "Neck");
  const mixer = new THREE.AnimationMixer(root);
  mixer.clipAction(clip).play();
  const L: { y: number; z: number }[] = [], R: { y: number; z: number }[] = [], hy: number[] = [], lean: number[] = [];
  const v = new THREE.Vector3(), w = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    mixer.setTime((clip.duration * i) / n);
    root.updateMatrixWorld(true);
    f[0].getWorldPosition(v); L.push({ y: v.y, z: v.z });
    f[1].getWorldPosition(v); R.push({ y: v.y, z: v.z });
    if (hips) { hips.getWorldPosition(v); hy.push(v.y); if (neck) { neck.getWorldPosition(w); const d = w.sub(v); lean.push(THREE.MathUtils.radToDeg(Math.atan2(d.z, d.y))); } }
  }
  mixer.stopAllAction(); mixer.uncacheRoot(root);
  restore();
  const dt = clip.duration / n, tol = PLANT_TOL * unit;
  const one = (S: { y: number; z: number }[]) => {
    const minY = Math.min(...S.map((s) => s.y));
    const planted = S.map((s) => s.y <= minY + tol);
    const speeds: number[] = [];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      if (planted[i] && planted[j] && S[i].z > S[j].z) speeds.push((S[i].z - S[j].z) / dt);
    }
    speeds.sort((a, b) => a - b);
    const speed = speeds.length ? speeds[Math.floor(speeds.length / 2)] : 0;
    // contact: the first planted frame after a lifted one
    let contact = 0;
    for (let i = 0; i < n; i++) if (planted[i] && !planted[(i + n - 1) % n]) { contact = i / n; break; }
    // per planted window: sweep and drift against the body moving at `speed`
    let sweep = 0, drift = 0;
    const start = planted.findIndex((p, i) => !p && planted[(i + 1) % n]);
    if (start >= 0) {
      for (let k = 1; k <= n; k++) {
        const i0 = (start + k) % n;
        if (!planted[i0] || planted[(i0 + n - 1) % n]) continue;
        let i = i0, m = 0;
        while (planted[(i0 + m + 1) % n] && m < n - 1) m++;
        const z0 = S[i0].z;
        for (let q = 0; q <= m; q++) { i = (i0 + q) % n; drift = Math.max(drift, Math.abs((S[i].z - z0) + speed * dt * q)); }
        sweep = Math.max(sweep, z0 - S[i].z);
      }
    }
    return { speed, stance: planted.filter(Boolean).length / n, contact, sweep, drift };
  };
  const a = one(L), b = one(R);
  const sp = [a.speed, b.speed].filter((x) => x > 0);
  const speed = sp.length ? sp.reduce((s, x) => s + x, 0) / sp.length : 0;
  let spread = 0;
  for (let i = 0; i < n; i++) spread = Math.max(spread, Math.abs(L[i].z - R[i].z));
  return {
    strideH: (speed * clip.duration) / unit, stance: (a.stance + b.stance) / 2, sweepH: Math.max(a.sweep, b.sweep) / unit,
    contact: a.contact, driftH: Math.max(a.drift, b.drift) / unit, spreadH: spread / unit,
    leanDeg: lean.length ? lean.reduce((s, x) => s + x, 0) / lean.length : 0,
    bobH: hy.length ? (Math.max(...hy) - Math.min(...hy)) / unit : 0,
  };
}

/** `q` with its rotation away from `mean` scaled by `k` (k > 1 widens a swing). */
export function amplify(q: THREE.Quaternion, mean: THREE.Quaternion, k: number, out = new THREE.Quaternion()): THREE.Quaternion {
  const d = mean.clone().invert().multiply(q);
  if (d.w < 0) { d.x = -d.x; d.y = -d.y; d.z = -d.z; d.w = -d.w; }
  const ang = 2 * Math.acos(Math.min(1, d.w)), s = Math.sqrt(Math.max(0, 1 - d.w * d.w));
  if (s < 1e-6) return out.copy(q);
  const axis = new THREE.Vector3(d.x / s, d.y / s, d.z / s);
  return out.copy(mean).multiply(new THREE.Quaternion().setFromAxisAngle(axis, ang * k));
}

/** The mean of unit quaternions (same hemisphere as the first), normalised. */
function meanQ(qs: THREE.Quaternion[]): THREE.Quaternion {
  const m = new THREE.Quaternion(0, 0, 0, 0), q0 = qs[0];
  for (const q of qs) { const s = q.dot(q0) < 0 ? -1 : 1; m.x += s * q.x; m.y += s * q.y; m.z += s * q.z; m.w += s * q.w; }
  return m.normalize();
}

/** Circular box smoothing over `r` samples each side. */
function smooth(a: number[], r: number): number[] {
  const n = a.length;
  return a.map((_, i) => { let s = 0; for (let k = -r; k <= r; k++) s += a[(i + k + n) % n]; return s / (2 * r + 1); });
}

/** Time warp of a cycle: source phase for output phase u (0..1), where source samples weighted `w` (stance < flight)
 *  take output time in proportion to their weight. */
export function warpTable(w: number[]): (u: number) => number {
  const n = w.length, cum = [0];
  for (let i = 0; i < n; i++) cum.push(cum[i] + w[i]);
  const total = cum[n];
  return (u: number) => {
    const t = ((u % 1) + 1) % 1 * total;
    let lo = 0, hi = n;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (cum[mid] <= t) lo = mid; else hi = mid; }
    return (lo + (t - cum[lo]) / (cum[lo + 1] - cum[lo] || 1)) / n;
  };
}

/** The pose of each animated bone at N samples of one cycle. */
type Cycle = { bones: THREE.Object3D[]; q: THREE.Quaternion[][]; hipsP: THREE.Vector3[] | null };

/** Builds the `march` clip from the character's run (see the file header). `unit` = the character's height in model
 *  units. The clip's length is chosen so the stance has >= 3 frames at 30 fps (its VAT bake). Returns null when the
 *  rig has no Mixamo legs or the run has no planted feet. */
export function marchClip(root: THREE.Object3D, run: THREE.AnimationClip, unit: number, look: MarchLook): THREE.AnimationClip | null {
  const hips = mixamoBone(root, "Hips"), f = feet(root);
  const upL = mixamoBone(root, "LeftUpLeg"), upR = mixamoBone(root, "RightUpLeg");
  if (!hips || !f || !upL || !upR) return null;
  const prof = gaitProfile(root, run, unit);
  if (!prof || prof.strideH <= 0) return null;
  const restore = snapshot(root);
  root.updateMatrixWorld(true);
  const named = (p: string) => mixamoBone(root, p);
  const legs = ["LeftUpLeg", "RightUpLeg"].map(named).filter(Boolean) as THREE.Object3D[];
  const knees = ["LeftLeg", "RightLeg"].map(named).filter(Boolean) as THREE.Object3D[];
  const arms = ["LeftArm", "RightArm", "LeftForeArm", "RightForeArm"].map(named).filter(Boolean) as THREE.Object3D[];
  const spine = named("Spine");
  const headBones = ["Neck", "Head"].map(named).filter(Boolean) as THREE.Object3D[];
  // the bones the run moves
  const animated = new Set<string>();
  for (const t of run.tracks) animated.add(THREE.PropertyBinding.parseTrackName(t.name).nodeName);
  const bones: THREE.Object3D[] = [];
  root.traverse((o) => { if (animated.has(o.name)) bones.push(o); });
  for (const b of [spine, ...headBones]) if (b && !bones.includes(b)) bones.push(b);
  // sample the run from the left foot's contact
  const mixer = new THREE.AnimationMixer(root);
  mixer.clipAction(run).play();
  const cyc: Cycle = { bones, q: bones.map(() => []), hipsP: [] };
  const runL: number[] = [], runR: number[] = [], tv = new THREE.Vector3();
  for (let i = 0; i < N; i++) {
    mixer.setTime(run.duration * ((prof.contact + i / N) % 1));
    root.updateMatrixWorld(true);
    bones.forEach((b, k) => cyc.q[k].push(b.quaternion.clone()));
    cyc.hipsP!.push(hips.position.clone());
    runL.push(f[0].getWorldPosition(tv).y); runR.push(f[1].getWorldPosition(tv).y);
  }
  mixer.stopAllAction(); mixer.uncacheRoot(root);
  // reshape the poses: legs, knees, arms widened about their mean; the head keeps `head` of its swing
  const idx = (o: THREE.Object3D | null) => (o ? bones.indexOf(o) : -1);
  const gain = (list: THREE.Object3D[], k: number) => {
    for (const o of list) {
      const j = idx(o);
      if (j < 0) continue;
      const m = meanQ(cyc.q[j]);
      cyc.q[j] = cyc.q[j].map((q) => amplify(q, m, k));
    }
  };
  gain(legs, look.swing); gain(knees, look.knee); gain(arms, look.arms); gain(headBones, look.head);
  // the lean: the spine turned forward about the model's side axis (its parent's frame at rest), by what the run lacks;
  // the neck takes back a third of it so the eyes stay on the way ahead
  const leanAdd = THREE.MathUtils.degToRad(Math.max(0, look.lean - prof.leanDeg));
  const turnAbout = (o: THREE.Object3D, ang: number) => {
    const j = idx(o);
    if (j < 0 || !o.parent) return;
    const pw = o.parent.getWorldQuaternion(new THREE.Quaternion());
    const axis = SIDE.clone().applyQuaternion(pw.invert()).normalize();
    const d = new THREE.Quaternion().setFromAxisAngle(axis, ang);
    cyc.q[j] = cyc.q[j].map((q) => d.clone().multiply(q));
  };
  if (spine) turnAbout(spine, leanAdd);
  // what hangs from the hips swings with the legs and streams back (turned like the lean: a hanging bone's tip goes back)
  const hang = hangingBones(hips).filter((b) => bones.includes(b));
  gain(hang, look.swing);
  for (const b of hang) turnAbout(b, THREE.MathUtils.degToRad(look.trail ?? TRAIL_DEG));
  const neck = named("Neck");
  if (neck) turnAbout(neck, -leanAdd / 3);
  // fit to the floor: pose each sample, find the feet, move the hips so the planted foot stands on the ground, and lift
  // the body in the flight by `bob`
  const hipsParentInv = new THREE.Matrix4().copy(hips.parent!.matrixWorld).invert();
  const worldUpInHipsParent = UP.clone().transformDirection(hipsParentInv).normalize();
  const upScale = new THREE.Vector3().setFromMatrixScale(hips.parent!.matrixWorld).y || 1;
  const pose = (i: number) => {
    bones.forEach((b, k) => b.quaternion.copy(cyc.q[k][i]));
    hips.position.copy(cyc.hipsP![i]);
    root.updateMatrixWorld(true);
  };
  const v = new THREE.Vector3();
  const lowL: number[] = [], lowR: number[] = [], zL: number[] = [], zR: number[] = [];
  for (let i = 0; i < N; i++) {
    pose(i);
    f[0].getWorldPosition(v); lowL.push(v.y); zL.push(v.z);
    f[1].getWorldPosition(v); lowR.push(v.y); zR.push(v.z);
  }
  restore();
  // the floor: the run's planted toe height; the stance windows: the run's planted samples (either foot)
  const runFloorL = Math.min(...runL), runFloorR = Math.min(...runR), ground = Math.min(runFloorL, runFloorR);
  const tol = PLANT_TOL * unit;
  const plantedAt = (i: number) => runL[i] <= runFloorL + tol || runR[i] <= runFloorR + tol;
  const low = lowL.map((l, i) => Math.min(l, lowR[i]));
  const lift: number[] = [];
  for (let i = 0; i < N; i++) {
    const gap = ground - low[i]; // > 0: a foot is under the floor
    lift.push(plantedAt(i) ? gap : Math.max(gap, 0) + look.bob * unit * Math.sin(Math.PI * flightPhase(plantedAt, i)));
  }
  const lifted = smooth(lift, 2).map((x) => x - (look.crouch ?? 0) * unit);
  for (let i = 0; i < N; i++) cyc.hipsP![i] = cyc.hipsP![i].clone().addScaledVector(worldUpInHipsParent, lifted[i] / upScale);
  // the reshaped cycle as a clip on the run's own clock, then its stride
  const shaped = toClip("march", cyc, run.duration, (u) => u);
  const p0 = gaitProfile(root, shaped, unit);
  if (!p0 || p0.strideH <= 0) return null;
  // time warp: stance samples get weight c, flight samples e, so the planted foot's stance share (and the stride)
  // scales by 1/c: c = (stride now) / (target), clamped to a believable range; one correction pass
  const want = look.strideH;
  const stanceIdx = Array.from({ length: N }, (_, i) => plantedAt(i));
  const share = stanceIdx.filter(Boolean).length / N;
  // inside the stance, each sample's time in proportion to how far the planted (lower) foot moves back over it, so it
  // moves back at one steady speed: planted on the ground while the body moves at a steady speed
  const dz = stanceIdx.map((st, i) => {
    if (!st) return 0;
    const j = (i + 1) % N, z = low[i] === lowL[i] ? zL : zR;
    return Math.abs(z[j] - z[i]);
  });
  const meanDz = dz.reduce((a, b) => a + b, 0) / Math.max(1, stanceIdx.filter(Boolean).length) || 1;
  const pace = dz.map((d, i) => (stanceIdx[i] ? Math.max(0.2, d / meanDz) : 1));
  let c = Math.min(1.6, Math.max(0.15, p0.strideH / want));
  let out = shaped, prof2 = p0;
  for (let pass = 0; pass < 3; pass++) {
    const e = Math.max(0.05, (1 - share * c) / Math.max(1e-3, 1 - share));
    const w = smooth(stanceIdx.map((s, i) => (s ? c * pace[i] : e)), 1);
    const map = warpTable(w);
    // length: one foot's stance at least 3 frames at 30 fps (VAT bake), never shorter than the run
    const stanceShare = (p0.stance * c) / (share * c + (1 - share) * e);
    const dur = Math.max(run.duration, 3 / (30 * Math.max(0.02, stanceShare)));
    out = toClip("march", cyc, Math.min(1.6, dur), map);
    prof2 = gaitProfile(root, out, unit)!;
    if (!prof2 || prof2.strideH <= 0) return null;
    const err = prof2.strideH / want;
    if (Math.abs(err - 1) < 0.02) break;
    c = Math.min(1.6, Math.max(0.1, c * err));
  }
  return out;
}

/** 0..1 through the flight that sample i is in (0 at lift-off, 1 at touch-down), 0 if planted. */
function flightPhase(planted: (i: number) => boolean, i: number): number {
  if (planted(i)) return 0;
  let a = 0, b = 0;
  while (a < N && !planted((i - a - 1 + N * 2) % N)) a++;
  while (b < N && !planted((i + b + 1) % N)) b++;
  return (a + 0.5) / (a + b + 1);
}

/** The cycle's poses as a clip `length` s long; output phase u samples source phase map(u). */
function toClip(name: string, cyc: Cycle, length: number, map: (u: number) => number): THREE.AnimationClip {
  const frames = Math.max(8, Math.round(length * 60));
  const times: number[] = [];
  const qv: number[][] = cyc.bones.map(() => []), pv: number[] = [];
  const q = new THREE.Quaternion(), p = new THREE.Vector3();
  for (let j = 0; j <= frames; j++) {
    const u = j / frames;
    times.push(length * u);
    const s = (j === frames ? 1 : map(u)) * N, i0 = Math.floor(s) % N, i1 = (i0 + 1) % N, a = s - Math.floor(s);
    cyc.bones.forEach((_, k) => { q.copy(cyc.q[k][i0]).slerp(cyc.q[k][i1], a); qv[k].push(q.x, q.y, q.z, q.w); });
    if (cyc.hipsP) { p.copy(cyc.hipsP[i0]).lerp(cyc.hipsP[i1], a); pv.push(p.x, p.y, p.z); }
  }
  const tracks: THREE.KeyframeTrack[] = cyc.bones.map((b, k) => new THREE.QuaternionKeyframeTrack(`${b.name}.quaternion`, times, qv[k]));
  const hips = cyc.bones.find((b) => /Hips(_\d+)?$/.test(b.name));
  if (hips && pv.length) tracks.push(new THREE.VectorKeyframeTrack(`${hips.name}.position`, times, pv));
  return new THREE.AnimationClip(name, length, tracks);
}
