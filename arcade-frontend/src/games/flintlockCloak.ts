// Flintlock Flags: the Gunner's cloak in the clips that leave it rigid (bug fix, level-art step 5 live review round 2).
// Mixamo carries the Cloak1..7 chain rigid on Spine2. Only the clips the art pipeline re-baked (die, the jump clips, and
// from the directional-legs step on the walks) move it; in run, aim, idle, attack, hit and kneel the 1.26 m cloak keeps
// the chest's angle, so a run's forward lean (Spine2 ~40 deg) stands the whole cloak out behind as one flat stiff
// board, worst side-on and on the first frames of a run. The brief (docs/art/flintlock-flags.md "Gunner in motion")
// wants the cloak to follow the pelvis, swing and lag, and never cut through the legs. Here, after the mixer, for the
// share of the body pose that comes from such rigid clips:
//   1. Cloak1 takes the pelvis's orientation (its rest offset to the Hips), lagging a little behind turns;
//   2. each bone, top down, hangs: eased toward a slight trail behind straight down (more in a run), so the cloth
//      curves instead of keeping the chest's angle; on a loop (run, walk) it sways once per stride and bobs twice,
//      like the baked clips;
//   3. and is then pitched back just enough to stay MARGIN behind the legs (the bake's leg capsules); that push eases
//      off over ~0.3 s, so a back-kick shoves the hem and it settles.
// The mixer only writes a bone when its blended value changes, so the chain is put back to the mixer's own values
// before every mixer update (restore), never left with this pass's changes. No allocation per frame (module scratch).
import * as THREE from "three";

export const CLOAK_BONES = 7;
export const MARGIN = 0.035; // m the cloak stays behind the legs (the bake's value)
export const LAG_RATE = 14; // 1/s: Cloak1 catches up with the pelvis (63% in 70 ms)
export const MAX_LAG = 0.45; // rad: never further behind the pelvis than this (a respawn or a 180 snaps)
export const PUSH_EASE = 9; // 1/s: a leg's push on the cloak eases off (63% in 0.11 s: it lets go between kicks, so the hem flaps with each step)
/** Per stride loop: [side sway, pitch bob] deg at the hem (the bake's run/walk values), and each bone's trail behind
 *  straight down (deg, the air on the cloth). */
export const GAIT: Record<string, readonly [number, number, number]> = { run: [18, 14, 8], walk: [4, 3, 6] };
export const TRAIL = 3; // deg each bone trails when standing
export const HANG = 0.85; // share of each bone's angle off the trail taken out per frame (the rest stays with the body)
export const MAX_PUSH = 0.6; // rad a leg's push on one bone may build up to
export const GAIT_EASE = 6; // 1/s: the sway and trail ease between standing and a gait
/** Leg capsules (bone head -> child head, radius m), the bake's (gunner-legs clips.py LEGSEG). */
const LEGS: [string, string, number][] = [];
for (const s of ["Left", "Right"]) LEGS.push([`${s}UpLeg`, `${s}Leg`, 0.085], [`${s}Leg`, `${s}Foot`, 0.065], [`${s}Foot`, `${s}ToeBase`, 0.05]);

/** True when a clip leaves the cloak rigid: no track drives Cloak1..Cloak6 (Mixamo's own clips). */
export function rigidCloak(clip: THREE.AnimationClip): boolean {
  return !clip.tracks.some((t) => /Cloak[1-6]\.(quaternion|rotation)$/.test(t.name));
}

// module scratch
const SAMPLES = [0.35, 0.7, 1];
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _pq = new THREE.Quaternion();
const _rq = new THREE.Quaternion(), _ax = new THREE.Vector3();
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _h = new THREE.Vector3(), _t = new THREE.Vector3();
const _legA: THREE.Vector3[] = LEGS.map(() => new THREE.Vector3()), _legB: THREE.Vector3[] = LEGS.map(() => new THREE.Vector3());

/** The hang for one Gunner. `root`: the Gunner's root (faces +Z, metres); `bone`: a bone by its Mixamo name. */
export class CloakHang {
  readonly ok: boolean;
  private chain: THREE.Object3D[] = [];
  private legs: [THREE.Object3D, THREE.Object3D, number][] = [];
  private hips: THREE.Object3D | null;
  private rel = new THREE.Quaternion(); // Cloak1's world orientation in the Hips' frame, at rest
  private spineRel = new THREE.Quaternion(); // Cloak1's parent (Spine2) in the Hips' frame, at rest (the pin)
  private base: THREE.Quaternion[] = []; // the chain the hang blends from: the mixer's values, pinned
  private lag = new THREE.Quaternion(); // where Cloak1 is heading (world), lagging the pelvis
  private has = false;
  private saved: THREE.Quaternion[] = [];
  private savedOn = false;
  private push = new Float32Array(CLOAK_BONES);
  private gait = [0, 0, TRAIL]; // the eased [side, bob, trail]
  private rootInv = new THREE.Matrix4();
  private root: THREE.Object3D;

  constructor(root: THREE.Object3D, bone: (n: string) => THREE.Object3D | null) {
    this.root = root;
    this.hips = bone("Hips");
    for (let i = 1; i <= CLOAK_BONES; i++) { const b = bone(`Cloak${i}`); if (b) this.chain.push(b); }
    for (const [a, b, r] of LEGS) { const x = bone(a), y = bone(b); if (x && y) this.legs.push([x, y, r]); }
    this.ok = !!this.hips && this.chain.length === CLOAK_BONES && !!this.chain[0].parent && this.legs.length === LEGS.length;
    if (!this.ok) return;
    this.saved = this.chain.map((b) => b.quaternion.clone());
    this.base = this.chain.map((b) => b.quaternion.clone());
    root.updateMatrixWorld(true);
    this.hips!.getWorldQuaternion(_q);
    this.chain[0].getWorldQuaternion(_q2);
    this.rel.copy(_q).invert().multiply(_q2);
    this.chain[0].parent!.getWorldQuaternion(_q2);
    this.spineRel.copy(_q).invert().multiply(_q2);
  }

  /** Before each mixer update: the chain back to the mixer's last values (it skips bones whose value did not change). */
  restore() {
    if (!this.savedOn) return;
    for (let i = 0; i < CLOAK_BONES; i++) this.chain[i].quaternion.copy(this.saved[i]);
    this.savedOn = false;
  }

  /** After the mixer and root.updateMatrixWorld: `upper` 0..1 the weight of the upper-body layer (attack, hit: the
   *  pin below) and `chest` the legs' chest on the pelvis to pin to, `w` 0..1 the share of the body pose from rigid-cloak clips, `gait`
   *  the stride loop's GAIT entry (or null) and `phase` its 0..1 progress. The hang is worked out in full, then each
   *  bone is blended from the mixer's value by w, so a cross-fade from a baked clip moves the cloak smoothly. */
  apply(w: number, dt: number, gait: readonly [number, number, number] | null, phase: number, upper = 0,
    chest: THREE.Quaternion | null = null) {
    if (!this.ok) return;
    const pin = upper > 1e-3;
    if (w <= 1e-3 && !pin) { this.has = false; this.push.fill(0); return; }
    const c = this.chain;
    for (let i = 0; i < CLOAK_BONES; i++) this.saved[i].copy(c[i].quaternion);
    this.savedOn = true;
    // 0. the pin: Cloak1 hangs from Spine2, which the upper-body layer (a shot, a hit) leans to aim; by that layer's
    //    weight, Cloak1 is re-hung from the chest the legs' clip gives (`chest`: Hips -> Spine2; else where Spine2 sits
    //    on the pelvis at rest), so the cloak keeps the legs' clip (its baked sway, or the hang below) instead of
    //    standing out behind or bunching over the shoulders
    if (pin) {
      this.hips!.getWorldQuaternion(_q).multiply(chest ?? this.spineRel); // the chest the cloak hangs from, on the pelvis
      c[0].parent!.getWorldQuaternion(_pq);
      _q2.copy(_pq).invert().multiply(_q).multiply(c[0].quaternion);
      c[0].quaternion.slerp(_q2, Math.min(1, upper));
      c[0].updateMatrixWorld(true);
    }
    if (w <= 1e-3) { this.has = false; this.push.fill(0); return; }
    for (let i = 0; i < CLOAK_BONES; i++) this.base[i].copy(c[i].quaternion);
    this.rootInv.copy(this.root.matrixWorld).invert();
    this.root.getWorldQuaternion(_rq);
    // the gait's sway and trail ease in and out (a run start or stop never jumps the cloak)
    const k0 = !this.has || dt <= 0 ? 1 : 1 - Math.exp(-dt * GAIT_EASE);
    for (let i = 0; i < 3; i++) this.gait[i] += ((gait ? gait[i] : i === 2 ? TRAIL : 0) - this.gait[i]) * k0;
    // 1. Cloak1 follows the pelvis, lagging
    this.hips!.getWorldQuaternion(_q).multiply(this.rel); // target, world
    if (!this.has || dt <= 0) this.lag.copy(_q);
    else {
      this.lag.slerp(_q, 1 - Math.exp(-dt * LAG_RATE));
      const off = this.lag.angleTo(_q);
      if (off > MAX_LAG) this.lag.slerp(_q, off > 2 * MAX_LAG ? 1 : 1 - MAX_LAG / off);
    }
    this.has = true;
    c[0].parent!.getWorldQuaternion(_pq);
    c[0].quaternion.copy(_pq.invert().multiply(this.lag));
    c[0].updateMatrixWorld(true);
    // 2. per bone, top down: hang (eased toward a slight trail behind straight down, so the cloth curves instead of
    //    keeping the chest's angle), stride sway, then stay behind the legs (the push eases off)
    for (let i = 0; i < this.legs.length; i++) { this.local(this.legs[i][0], _legA[i]); this.local(this.legs[i][1], _legB[i]); }
    const ease = Math.exp(-Math.max(0, dt) * PUSH_EASE), ph = 2 * Math.PI * phase;
    const [side, bob] = this.gait, trail = THREE.MathUtils.degToRad(this.gait[2]);
    for (let k = 0; k < CLOAK_BONES; k++) {
      this.ends(k, _h, _t);
      const pitch = Math.atan2(_h.z - _t.z, _h.y - _t.y); // + = the bone's tail behind its head
      this.turn(c[k], 1, 0, 0, (trail - pitch) * HANG);
      const u = k / (CLOAK_BONES - 1), lag = 1.1 * u, share = (0.5 + u) / CLOAK_BONES;
      this.turn(c[k], 0, 0, 1, THREE.MathUtils.degToRad(side * Math.sin(ph - lag)) * share);
      this.turn(c[k], 1, 0, 0, THREE.MathUtils.degToRad(bob * Math.sin(2 * ph - lag)) * share);
      const p = this.push[k] * ease;
      if (p > 1e-4) this.turn(c[k], 1, 0, 0, p);
      const r = Math.min(this.need(k), MAX_PUSH - p);
      if (r > 0) this.turn(c[k], 1, 0, 0, r);
      this.push[k] = p + Math.max(0, r);
    }
    // 3. blend from the mixer's pose by w
    if (w < 0.999) {
      for (let k = 0; k < CLOAK_BONES; k++) { _q.copy(c[k].quaternion); c[k].quaternion.copy(this.base[k]).slerp(_q, w); }
      c[0].updateMatrixWorld(true);
    }
  }

  /** The cloak's hem angle from hanging straight down (deg, in the root's frame): for tests and the review report. */
  hemTilt(): number {
    if (!this.ok) return 0;
    this.local(this.chain[0], _a); this.local(this.chain[CLOAK_BONES - 1], _b);
    _b.sub(_a);
    return THREE.MathUtils.radToDeg(Math.acos(THREE.MathUtils.clamp(-_b.y / (_b.length() || 1), -1, 1)));
  }

  /** The least clearance (m) from any cloak bone point to the back of the legs (negative: inside). */
  clearance(): number {
    if (!this.ok) return 0;
    for (let i = 0; i < this.legs.length; i++) { this.local(this.legs[i][0], _legA[i]); this.local(this.legs[i][1], _legB[i]); }
    let best = Infinity;
    for (let k = 2; k < CLOAK_BONES; k++) {
      this.ends(k, _h, _t);
      const back = this.legBack(_t.y, _t.x);
      if (back !== null) best = Math.min(best, back - _t.z);
    }
    return best;
  }

  private local(o: THREE.Object3D, out: THREE.Vector3) { return o.getWorldPosition(out).applyMatrix4(this.rootInv); }

  /** Bone k's head and tail in the root's frame (the hem bone's tail: its head + its direction x the last length). */
  private ends(k: number, h: THREE.Vector3, t: THREE.Vector3) {
    this.local(this.chain[k], h);
    if (k + 1 < CLOAK_BONES) { this.local(this.chain[k + 1], t); return; }
    this.local(this.chain[k - 1], _c);
    t.copy(h).sub(_c).multiplyScalar(0.8).add(h);
  }

  /** Root-frame z of the back of the legs at height y near lateral x (the body faces +Z, so back = smaller z). */
  private legBack(y: number, x: number): number | null {
    let best: number | null = null;
    for (let i = 0; i < this.legs.length; i++) {
      const p = _legA[i], q = _legB[i], r = this.legs[i][2];
      if (y < Math.min(p.y, q.y) - r || y > Math.max(p.y, q.y) + r) continue;
      const s = Math.abs(q.y - p.y) < 1e-6 ? 0.5 : THREE.MathUtils.clamp((y - p.y) / (q.y - p.y), 0, 1);
      const cx = p.x + (q.x - p.x) * s, cz = p.z + (q.z - p.z) * s;
      if (Math.abs(cx - x) > 0.3) continue;
      const z = cz - r;
      best = best === null ? z : Math.min(best, z);
    }
    return best;
  }

  /** Extra pitch back (rad) bone k needs so its points stay MARGIN behind the legs. */
  private need(k: number): number {
    this.ends(k, _h, _t);
    const L = _h.distanceTo(_t);
    let need = 0;
    for (const s of SAMPLES) {
      _c.copy(_h).lerp(_t, s);
      const back = this.legBack(_c.y, _c.x);
      if (back === null) continue;
      const deficit = _c.z - (back - MARGIN);
      if (deficit > 0) need = Math.max(need, Math.atan2(deficit, Math.max(0.05, L * s)));
    }
    return need;
  }

  /** Turn bone b by `ang` rad about an axis given in the root's frame (x, y, z), about its head; children follow.
   *  About +X, a positive angle swings the hem back (-Z). */
  private turn(b: THREE.Object3D, x: number, y: number, z: number, ang: number) {
    if (Math.abs(ang) < 1e-6) return;
    _ax.set(x, y, z).applyQuaternion(_rq); // the root's axis in world
    _q.setFromAxisAngle(_ax, ang);
    b.parent!.getWorldQuaternion(_pq);
    // local' = parent^-1 * R * parent * local
    _q2.copy(_pq).invert().multiply(_q).multiply(_pq);
    b.quaternion.premultiply(_q2);
    b.updateMatrixWorld(true);
  }
}
