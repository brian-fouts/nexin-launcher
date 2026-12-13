// The march clip's mesh check (art step 3 live review r1: strands from the Orc Grunt's belt to the ground and the
// Archer's arrow left lying on the ground while airborne). A vertex that rides with its body keeps about the same
// distance to the bone it hangs on most in every pose; a vertex left behind by the march (weighted to a bone the march
// doesn't carry) moves away from it. For each vertex: the most it ever moves away from that bone in `march`, less the
// most it does in `run` (the clip the march is built from), in heights; and `sag`: how much lower than in the run
// anything but the legs hangs under the hips. Pure apart from posing `root` (restored).
import * as THREE from "three";

export type Stretch = { worst: number; count: number; bones: Record<string, number>;
  /** what hangs lower under the hips in the march than ever in the run (heights; legs and feet excluded): gear left
   *  hanging straight down while the body flies over the ground */
  sag: number; sagBone: string };
const SAMPLES = 24;

type Skin = { mesh: THREE.SkinnedMesh; index: number; bone: THREE.Object3D };
const LEG = /UpLeg|Leg|Foot|Toe|Ankle|Pezuna/i;

/** Each sampled vertex's largest distance to its main bone over `clip`, and its lowest height under the hips (model
 *  units). */
function reach(root: THREE.Object3D, clip: THREE.AnimationClip, skins: Skin[], hips: THREE.Object3D): { far: Float32Array; low: Float32Array } {
  const mixer = new THREE.AnimationMixer(root);
  mixer.clipAction(clip).play();
  const out = new Float32Array(skins.length), low = new Float32Array(skins.length).fill(Infinity);
  const v = new THREE.Vector3(), b = new THREE.Vector3(), h = new THREE.Vector3();
  for (let s = 0; s < SAMPLES; s++) {
    mixer.setTime((clip.duration * s) / SAMPLES);
    root.updateMatrixWorld(true);
    hips.getWorldPosition(h);
    skins.forEach((k, i) => {
      k.mesh.getVertexPosition(k.index, v).applyMatrix4(k.mesh.matrixWorld);
      const d = v.distanceTo(k.bone.getWorldPosition(b));
      if (d > out[i]) out[i] = d;
      if (v.y - h.y < low[i]) low[i] = v.y - h.y;
    });
  }
  mixer.stopAllAction(); mixer.uncacheRoot(root);
  return { far: out, low };
}

/** How far `march` tears vertices from their bones beyond what `run` does (heights; `unit` = model units a height):
 *  the worst, the count over `limit`, and per bone how many of those hang on it. Samples every `step`-th vertex. */
export function marchStretch(root: THREE.Object3D, run: THREE.AnimationClip, march: THREE.AnimationClip, unit: number, limit = 0.1, step = 1): Stretch {
  const skins: Skin[] = [];
  root.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (!m.isSkinnedMesh) return;
    const idx = m.geometry.attributes.skinIndex, w = m.geometry.attributes.skinWeight;
    for (let i = 0; i < m.geometry.attributes.position.count; i += step) {
      let best = -1, bi = 0;
      for (let k = 0; k < 4; k++) if (w.getComponent(i, k) > best) { best = w.getComponent(i, k); bi = idx.getComponent(i, k); }
      const bone = m.skeleton.bones[bi];
      if (bone) skins.push({ mesh: m, index: i, bone });
    }
  });
  const keep: [THREE.Object3D, THREE.Vector3, THREE.Quaternion][] = [];
  root.traverse((o) => keep.push([o, o.position.clone(), o.quaternion.clone()]));
  let hips: THREE.Object3D = root;
  root.traverse((o) => { if (hips === root && /Hips(_\d+)?$|^CATRigHub001/.test(o.name)) hips = o; });
  const A = reach(root, run, skins, hips), B = reach(root, march, skins, hips);
  for (const [o, p, q] of keep) { o.position.copy(p); o.quaternion.copy(q); }
  root.updateMatrixWorld(true);
  const res: Stretch = { worst: 0, count: 0, bones: {}, sag: 0, sagBone: "" };
  skins.forEach((k, i) => {
    const s = (B.far[i] - A.far[i]) / unit;
    if (s > res.worst) res.worst = s;
    if (s > limit) { res.count++; res.bones[k.bone.name] = (res.bones[k.bone.name] ?? 0) + 1; }
    const sag = (A.low[i] - B.low[i]) / unit;
    if (!LEG.test(k.bone.name) && sag > res.sag) { res.sag = sag; res.sagBone = k.bone.name; }
  });
  return res;
}
